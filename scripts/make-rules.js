// Builds database.rules.json. Run from the project folder: node scripts/make-rules.js
const fs = require("fs");
const CREATOR = "root.child('rooms/' + $code + '/meta/hostUid').val() === auth.uid";
const CLAIM = "(root.child('hostClaims/' + $code + '/' + auth.uid).exists() && root.child('hostClaims/' + $code + '/' + auth.uid).val() === root.child('roomSecrets/' + $code + '/key').val())";
const HOST = `(${CREATOR} || ${CLAIM})`;
// ---- Game library ----
// Editors are stored by email key: lower-case email with "." replaced by ",".
const EMAIL_OK = "auth.token.email != null && auth.token.email_verified === true";
const MYKEY = "auth.token.email.toLowerCase().replace('.', ',')";
const EDITOR_OF = (g) => `(${EMAIL_OK} && ${g}.child('editors/' + ${MYKEY}).exists())`;
const OWNER_OF = (g) => `${g}.child('meta/ownerUid').val() === auth.uid`;
const GAME = "root.child('games/' + $gameId)";
const rules = {
  rules: {
    ".read": false,
    ".write": false,
    rooms: {
      $code: {
        ".read": "auth != null",
        ".write": `auth != null && ${HOST}`,
        meta: {
          ".write": "auth != null && !data.exists() && newData.child('hostUid').val() === auth.uid"
        },
        players: {
          $uid: {
            ".write": "auth != null && auth.uid === $uid",
            ".validate": "newData.hasChild('name')",
            name: { ".validate": "newData.isString() && newData.val().length > 0 && newData.val().length <= 24" },
            score: {
              ".validate": `newData.isNumber() && (${HOST} || (!data.exists() && newData.val() === 0) || newData.val() === data.val())`
            }
          }
        },
        answers: {
          $round: { $item: { $uid: {
            ".write": "auth != null && auth.uid === $uid && newData.exists() && (data.exists() ? (newData.child('awarded').val() === data.child('awarded').val() && newData.child('graded').val() === data.child('graded').val()) : (newData.child('awarded').val() === 0 && newData.child('graded').val() === false))"
          } } }
        },
        buzzes: { $tid: { $uid: { ".write": "auth != null && auth.uid === $uid" } } },
        drawings: {
          $id: {
            ".write": "auth != null && !data.exists() && newData.child('artistUid').val() === auth.uid",
            imageDataUrl: { ".validate": "newData.isString() && newData.val().length < 600000" },
            guesses: { $uid: {
              ".write": "auth != null && auth.uid === $uid && !data.exists() && newData.child('graded').val() === false && newData.child('correct').val() === false"
            } }
          }
        },
        votes: { $key: { $uid: { ".write": "auth != null && auth.uid === $uid" } } },
        connections: { $uid: { ".write": "auth != null && auth.uid === $uid" } }
      }
    },
    roomSecrets: {
      $code: {
        ".read": `auth != null && ${HOST}`,
        ".write": `auth != null && (${CREATOR} || (!newData.exists() && ${CLAIM}))`,
        ".validate": "newData.hasChildren(['key']) && newData.child('key').isString() && newData.child('key').val().length >= 6"
      }
    },
    // Kept from the previous rules (not used by the current app code).
    hostOnly: {
      $roomCode: {
        ".read": "auth != null && root.child('rooms/' + $roomCode + '/meta/hostUid').val() === auth.uid",
        ".write": "auth != null && (!root.child('rooms/' + $roomCode + '/meta/hostUid').exists() || root.child('rooms/' + $roomCode + '/meta/hostUid').val() === auth.uid)"
      }
    },
    // Game builder library. Owner: everything. Editors: the game's content and
    // title, but not its editor list, owner or deletion.
    games: {
      $gameId: {
        ".read": `auth != null && (${OWNER_OF("data")} || ${EDITOR_OF("data")})`,
        ".write": `auth != null && ((!data.exists() && newData.child('meta/ownerUid').val() === auth.uid) || ${OWNER_OF("data")})`,
        meta: {
          ".write": `auth != null && data.exists() && ${EDITOR_OF(GAME)}`,
          ".validate": "newData.hasChildren(['ownerUid', 'title'])",
          ownerUid: { ".validate": "newData.isString() && (!data.exists() || newData.val() === data.val())" },
          title: { ".validate": "newData.isString() && newData.val().length <= 80" }
        },
        cartridge: { ".write": `auth != null && ${EDITOR_OF(GAME)}` },
        editors: {
          $ek: {
            ".write": `auth != null && !newData.exists() && ${EMAIL_OK} && ${MYKEY} === $ek`,
            ".validate": "newData.hasChildren(['email'])"
          }
        },
        presence: {
          $uid: { ".write": `auth != null && auth.uid === $uid && (${OWNER_OF(GAME)} || ${EDITOR_OF(GAME)})` }
        }
      }
    },
    userGames: {
      $uid: { ".read": "auth != null && auth.uid === $uid", ".write": "auth != null && auth.uid === $uid" }
    },
    sharedWith: {
      $ek: {
        ".read": `auth != null && ${EMAIL_OK} && ${MYKEY} === $ek`,
        $gameId: {
          ".write": `auth != null && (${OWNER_OF(GAME)} || (!newData.exists() && ${EMAIL_OK} && ${MYKEY} === $ek))`
        }
      }
    },
    // "Send a copy" links: anyone signed in who has the code can read it until it
    // expires (at most 8 days out). The maker or the game's owner can turn it off.
    shareCopies: {
      $code: {
        ".read": "auth != null && data.child('expiresAt').isNumber() && data.child('expiresAt').val() > now",
        ".write": "auth != null && (data.exists() ? (data.child('fromUid').val() === auth.uid || (!newData.exists() && root.child('games/' + data.child('gameId').val() + '/meta/ownerUid').val() === auth.uid)) : newData.child('fromUid').val() === auth.uid)",
        ".validate": "newData.hasChildren(['fromUid', 'cartridge', 'expiresAt']) && newData.child('expiresAt').isNumber() && newData.child('expiresAt').val() <= now + 691200000"
      }
    },
    hostClaims: {
      $code: {
        ".write": `auth != null && !newData.exists() && ${HOST}`,
        $uid: {
          ".read": `auth != null && (auth.uid === $uid || ${HOST})`,
          ".write": `auth != null && ((auth.uid === $uid && (!newData.exists() || newData.val() === root.child('roomSecrets/' + $code + '/key').val())) || (!newData.exists() && ${HOST}))`,
          ".validate": "newData.isString()"
        }
      }
    }
  }
};
fs.writeFileSync("database.rules.json", JSON.stringify(rules, null, 2) + "\n");
console.log("written");
