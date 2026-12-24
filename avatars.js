// ==========================================================
// AVATARS
// Two kinds, stored on the player as a short string id:
//   "e:🎅"                    an emoji from a theme set
//   "c:family/reindeer.png"   a custom image from the repo's avatars/ folder
// Custom images live in avatars/family/ (shown in every game) or
// avatars/friends/ (hidden in Family mode). avatars/manifest.json lists them
// grouped into ordered sections; a GitHub Action keeps it synced on push
// without overwriting your section order (see scripts/build-avatar-manifest.js).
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

let customSections = []; // [{ title: "Christmas", avatars: [{ id, src, name, familySafe }] }]
let customList = [];     // flat list of all custom avatars in section order
let customLoaded = false;

function parseCustomEntry(entry, defaultGroup) {
  let file = "";
  let customName = "";
  let explicitSafe;

  if (typeof entry === "string") {
    file = entry.trim();
  } else if (entry && typeof entry === "object") {
    file = String(entry.file || "").trim();
    customName = String(entry.name || "").trim();
    if (typeof entry.familySafe === "boolean") explicitSafe = entry.familySafe;
  }
  if (!file) return null;

  // Allow either "family/Santa.jpeg" or just "Santa.jpeg" when defaultGroup is given
  if (!/^(family|friends)\//i.test(file) && defaultGroup) {
    file = `${defaultGroup}/${file}`;
  }

  const id = `c:${file}`;
  if (!CUSTOM_RE.test(id)) return null;

  const isFamilyFolder = file.toLowerCase().startsWith("family/");
  const familySafe = typeof explicitSafe === "boolean" ? explicitSafe : isFamilyFolder;
  const baseFile = file.split("/").pop();

  return {
    id,
    src: avatarSrc(id),
    name: customName || prettyName(baseFile),
    familySafe
  };
}

// Loads avatars/manifest.json once. Missing or broken file = no custom avatars.
export async function loadCustomAvatars() {
  if (customLoaded) return customList;
  try {
    const res = await fetch(`avatars/manifest.json?v=${Math.floor(Date.now() / 600000)}`, { cache: "no-cache" });
    if (res.ok) {
      const data = await res.json();
      const sections = [];

      if (Array.isArray(data.sections)) {
        for (const sec of data.sections) {
          if (!sec || !Array.isArray(sec.avatars)) continue;
          const title = String(sec.title || "Custom").trim() || "Custom";
          const parsed = sec.avatars
            .map(entry => parseCustomEntry(entry))
            .filter(Boolean);
          if (parsed.length) sections.push({ title, avatars: parsed });
        }
      } else {
        // Legacy flat format fallback: { family: [...], friends: [...] }
        const rows = [];
        for (const group of ["family", "friends"]) {
          for (const file of (Array.isArray(data[group]) ? data[group] : [])) {
            const parsed = parseCustomEntry(file, group);
            if (parsed) rows.push(parsed);
          }
        }
        if (rows.length) sections.push({ title: "Custom", avatars: rows });
      }

      customSections = sections;
      customList = sections.flatMap(s => s.avatars);
    }
  } catch (e) {
    console.warn("No custom avatars loaded:", e);
  }
  customLoaded = true;
  return customList;
}

export function getCustomAvatars() { return customList; }
export function getCustomAvatarSections() { return customSections; }

function prettyName(file) {
  return String(file || "")
    .replace(/\.[a-z]+$/i, "")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[-_]+/g, " ")
    .replace(/\b\w/g, c => c.toUpperCase());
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
  if (typeof id !== "string") return true;
  const found = customList.find(c => c.id === id);
  if (found) return !!found.familySafe;
  return !id.startsWith("c:friends/");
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

// Every avatar id the picker offers in this room (allowed customs + theme set).
export function pickerOptionIds(meta) {
  const family = meta && meta.mode === "family";
  return [
    ...customList.filter(c => !family || c.familySafe).map(c => c.id),
    ...themeAvatarSet(meta && meta.themePreset).map(e => `e:${e}`)
  ];
}

function escText(s) {
  return String(s || "").replace(/[&<>"']/g, m => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
}

// Picker grid for the join and lobby screens:
// Custom sections first (in manifest.json order), Defaults (emojis) at the bottom.
export function avatarPickerHtml(meta, selectedId, hue) {
  const family = meta && meta.mode === "family";
  const emoji = themeAvatarSet(meta && meta.themePreset).map(e => ({ id: `e:${e}`, emoji: e, name: e }));
  const btn = (a) => `<button type="button" class="av-opt ${a.id === selectedId ? "on" : ""}" data-av="${a.id.replace(/"/g, "&quot;")}" title="${escText(a.name)}" style="--h:${hue}">${a.src ? `<img src="${a.src}" alt="${escText(a.name)}" loading="lazy" />` : a.emoji}</button>`;

  const sectionHtml = customSections.map(sec => {
    const visible = sec.avatars.filter(a => !family || a.familySafe);
    if (!visible.length) return "";
    return `<div class="av-sec"><p class="kicker av-sec-title">${escText(sec.title)}</p><div class="av-pick">${visible.map(btn).join("")}</div></div>`;
  }).join("");

  const defaultsHtml = `<div class="av-sec"><p class="kicker av-sec-title">Defaults</p><div class="av-pick">${emoji.map(btn).join("")}</div></div>`;

  return `${sectionHtml}${defaultsHtml}`;
}
