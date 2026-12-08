// ==========================================================
// AVATARS
// Two kinds, stored on the player as a short string id:
//   "e:🎅"                    an emoji from a theme set
//   "c:family/reindeer.png"   a custom image from the repo's avatars/ folder
// Custom images live in avatars/family/ (shown in every game) or
// avatars/friends/ (hidden in Family mode). avatars/manifest.json lists them;
// a GitHub Action rebuilds it on every push (see .github/workflows/avatars.yml).
// ==========================================================

export const THEME_AVATARS = {
  christmas: ["🎅", "🤶", "🦌", "⛄", "🧝", "🎄", "🍪", "🐧", "🎁", "🔔", "🕯️", "🧦"],
  nye:       ["🥂", "🎆", "🕺", "💃", "🪩", "⏰", "🎩", "✨", "🍾", "🎉", "🌟", "🎊"],
  retro_tv:  ["🎤", "🎲", "🏆", "💰", "🎯", "🎡", "⭐", "🔔", "📺", "🎰", "🎬", "💎"],
  neon:      ["👾", "🕹️", "🤖", "🚀", "⚡", "🛸", "🎮", "💾", "🦾", "🌌", "🔮", "🧬"],
  birthday:  ["🎂", "🎈", "🧁", "🎁", "🥳", "🍭", "🦄", "🎉", "🍩", "🌈", "🐶", "🐱"],
  halloween: ["🎃", "👻", "🦇", "🕷️", "🧙", "🧛", "🧟", "🍬", "🐈‍⬛", "🌕", "🕸️", "💀"],
  general:   ["🦊", "🐼", "🐸", "🦁", "🐙", "🦉", "🐢", "🐝", "🦄", "🐨", "🐯", "🐳"],
  studio:    ["🦊", "🐼", "🦉", "🐢", "🚀", "⭐", "🎯", "💡", "🧠", "📈", "☕", "🏆"]
};

const CUSTOM_RE = /^c:(family|friends)\/[\w.\- ]+\.(png|jpe?g|webp|gif|svg)$/i;

let customList = [];
let customLoaded = false;

// Loads avatars/manifest.json once. Missing or broken file = no custom avatars.
export async function loadCustomAvatars() {
  if (customLoaded) return customList;
  try {
    const res = await fetch(`avatars/manifest.json?v=${Math.floor(Date.now() / 600000)}`, { cache: "no-cache" });
    if (res.ok) {
      const data = await res.json();
      const rows = [];
      for (const group of ["family", "friends"]) {
        for (const file of (Array.isArray(data[group]) ? data[group] : [])) {
          const id = `c:${group}/${file}`;
          if (CUSTOM_RE.test(id)) rows.push({ id, src: avatarSrc(id), name: prettyName(file), familySafe: group === "family" });
        }
      }
      customList = rows;
    }
  } catch (e) { console.warn("No custom avatars loaded:", e); }
  customLoaded = true;
  return customList;
}

export function getCustomAvatars() { return customList; }

function prettyName(file) {
  return file.replace(/\.[a-z]+$/i, "").replace(/[-_]+/g, " ").replace(/\b\w/g, c => c.toUpperCase());
}

function avatarSrc(id) {
  return "avatars/" + id.slice(2).split("/").map(encodeURIComponent).join("/");
}

function isValidId(id) {
  if (typeof id !== "string") return false;
  if (id.startsWith("e:")) return id.length > 2 && id.length <= 18 && !/[<>"'&]/.test(id);
  return CUSTOM_RE.test(id);
}

export function isFamilySafeAvatar(id) {
  return !(typeof id === "string" && id.startsWith("c:friends/"));
}

// A stable color per player, so two people with the same avatar still look different.
export function avatarHue(uid) {
  let h = 0;
  for (const ch of String(uid || "x")) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h % 360;
}

export function themeAvatarSet(themePreset) {
  return THEME_AVATARS[themePreset] || THEME_AVATARS.general;
}

// The avatar a player actually shows. Invalid ids, missing picks, and
// friends-only avatars in a Family game fall back to a theme emoji picked
// from the player's id. Nothing is written back, so switching to Friends
// brings the player's real pick back.
export function resolveAvatar(player, uid, meta = {}) {
  const raw = player && player.avatar;
  const family = meta.mode === "family";
  if (isValidId(raw) && !(family && !isFamilySafeAvatar(raw))) return raw;
  const set = themeAvatarSet(meta.themePreset);
  return `e:${set[avatarHue(uid) % set.length]}`;
}

// size: xs | sm | md | lg | xl | xxl
export function avatarHtml(player, uid, meta, size = "md", extraClass = "") {
  const id = resolveAvatar(player, uid, meta);
  const hue = avatarHue(uid);
  const name = (player && player.name) || "Player";
  const label = String(name).replace(/[<>"'&]/g, "");
  if (id.startsWith("c:")) {
    return `<span class="av av-img ${size} ${extraClass}" style="--h:${hue}" title="${label}"><img src="${avatarSrc(id)}" alt="" loading="lazy" onerror="this.parentNode.classList.add('av-broken');this.remove();" /></span>`;
  }
  return `<span class="av ${size} ${extraClass}" style="--h:${hue}" title="${label}">${id.slice(2)}</span>`;
}

// Every avatar id the picker offers in this room (theme set + allowed customs).
export function pickerOptionIds(meta) {
  const family = meta && meta.mode === "family";
  return [
    ...themeAvatarSet(meta && meta.themePreset).map(e => `e:${e}`),
    ...customList.filter(c => !family || c.familySafe).map(c => c.id)
  ];
}

// Picker grid for the join and lobby screens.
export function avatarPickerHtml(meta, selectedId, hue) {
  const family = meta && meta.mode === "family";
  const emoji = themeAvatarSet(meta && meta.themePreset).map(e => ({ id: `e:${e}`, emoji: e, name: e }));
  const custom = customList.filter(c => !family || c.familySafe);
  const btn = (a) => `<button type="button" class="av-opt ${a.id === selectedId ? "on" : ""}" data-av="${a.id.replace(/"/g, "&quot;")}" title="${a.name}" style="--h:${hue}">${a.src ? `<img src="${a.src}" alt="${a.name}" loading="lazy" />` : a.emoji}</button>`;
  return `
    <div class="av-pick">${emoji.map(btn).join("")}</div>
    ${custom.length ? `<p class="kicker" style="margin: 12px 0 6px;">Custom</p><div class="av-pick">${custom.map(btn).join("")}</div>` : ""}`;
}
