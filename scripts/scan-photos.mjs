// Finds photos in public/leaders (in.jpg, us.webp, ...) and lists them for the app.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
const known = new Set(JSON.parse(readFileSync("src/data/leaders.json", "utf8")).map((l) => l.code));
const photos = {};
for (const file of readdirSync("public/leaders")) {
  const m = file.match(/^([a-z]{2})\.(jpe?g|png|webp|avif)$/i);
  if (!m) continue;
  const code = m[1].toLowerCase();
  if (known.has(code)) photos[code] = `/leaders/${file}`;
  else console.warn(`Skipped ${file}: no country with code "${code}"`);
}
writeFileSync("src/data/photos.json", JSON.stringify(photos, null, 2) + "\n");
console.log(`${Object.keys(photos).length} leader photos found`);
