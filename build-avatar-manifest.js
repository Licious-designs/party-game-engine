// Keeps avatars/manifest.json in sync with the files in avatars/family and avatars/friends
// WITHOUT overwriting your custom section headers, section order, or avatar order.
// Runs automatically in GitHub (.github/workflows/avatars.yml). To run it yourself:
//   node scripts/build-avatar-manifest.js
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..", "avatars");
const manifestPath = path.join(root, "manifest.json");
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
    .sort((a, b) => a.localeCompare(b))
    .map(f => `${group}/${f}`);
}

const onDisk = [...list("family"), ...list("friends")];
const onDiskSet = new Set(onDisk);

let existing = null;
if (fs.existsSync(manifestPath)) {
  try { existing = JSON.parse(fs.readFileSync(manifestPath, "utf8")); }
  catch (e) { console.warn("Could not parse existing manifest.json, rebuilding:", e.message); }
}

const seen = new Set();
const sections = [];

if (existing && Array.isArray(existing.sections)) {
  for (const sec of existing.sections) {
    if (!sec || !Array.isArray(sec.avatars)) continue;
    const kept = [];
    for (const entry of sec.avatars) {
      const file = typeof entry === "string" ? entry : (entry && entry.file);
      if (!file || !onDiskSet.has(file) || seen.has(file)) continue;
      seen.add(file);
      kept.push(entry);
    }
    if (kept.length) sections.push({ title: String(sec.title || "Custom"), avatars: kept });
  }
}

const added = onDisk.filter(f => !seen.has(f));
if (added.length) {
  const targetTitle = sections.length ? "New" : "Custom";
  const existingTarget = sections.find(s => s.title.toLowerCase() === targetTitle.toLowerCase());
  if (existingTarget) existingTarget.avatars.push(...added);
  else sections.push({ title: targetTitle, avatars: added });
}

const manifest = { sections };
fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n");
console.log(`avatars/manifest.json: ${sections.length} section(s), ${onDisk.length} avatar(s) (${added.length} newly added)`);
