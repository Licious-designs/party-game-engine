// Rebuilds avatars/manifest.json from the files in avatars/family and avatars/friends.
// Runs automatically in GitHub (.github/workflows/avatars.yml). To run it yourself:
//   node scripts/build-avatar-manifest.js
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..", "avatars");
const ok = /^[\w.\- ]+\.(png|jpe?g|webp|gif|svg)$/i;
const MAX_BYTES = 400 * 1024;

function list(group) {
  const dir = path.join(root, group);
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir)
    .filter(f => {
      if (!ok.test(f)) {
        if (!f.startsWith(".")) console.warn(`Skipped ${group}/${f}: use letters, numbers, spaces, - or _ and a .png/.jpg/.webp/.gif/.svg ending`);
        return false;
      }
      const size = fs.statSync(path.join(dir, f)).size;
      if (size > MAX_BYTES) console.warn(`Warning: ${group}/${f} is ${Math.round(size / 1024)} KB. Under 200 KB loads faster on phones.`);
      return true;
    })
    .sort((a, b) => a.localeCompare(b));
}

const manifest = { family: list("family"), friends: list("friends") };
fs.writeFileSync(path.join(root, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
console.log(`avatars/manifest.json: ${manifest.family.length} family, ${manifest.friends.length} friends-only`);
