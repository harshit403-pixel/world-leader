import { readdir, readFile, mkdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const files = (await readdir('public/flags')).filter(f => f.endsWith('.svg')).sort();
const boxes = {};
const symbols = [];
for (const file of files) {
  const code = file.slice(0, -4);
  const source = await readFile(`public/flags/${file}`, 'utf8');
  const match = source.match(/<svg\b([^>]*)>([\s\S]*)<\/svg>\s*$/);
  if (!match) throw new Error(`Invalid flag: ${file}`);
  const box = match[1].match(/viewBox="([^"]+)"/);
  if (!box) throw new Error(`Missing viewBox: ${file}`);
  boxes[code] = box[1];
  let content = match[1] + '>' + match[2];
  const ids = [...content.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]);
  for (const id of ids) {
    const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    content = content.replace(new RegExp(`id="${escaped}"`, 'g'), `id="${code}-${id}"`)
      .replace(new RegExp(`(["'(\\s])#${escaped}(?=["')\\s;}.])`, 'g'), `$1#${code}-${id}`);
  }
  // Keep root attributes and all original geometry; slice matches object-cover.
  content = content.replace(/\s+(?:width|height|preserveAspectRatio)="[^"]*"/g, (attribute, offset) => offset < content.indexOf('>') ? '' : attribute);
  symbols.push(`<symbol id="flag-${code}" preserveAspectRatio="xMidYMid slice"${content}</symbol>`);
}
const sprite = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">${symbols.join('')}</svg>`;
const hash = createHash('sha256').update(sprite).digest('hex').slice(0, 16);
await mkdir('public/flag-sprites', { recursive: true });
await writeFile(`public/flag-sprites/flags-${hash}.svg`, sprite);
await writeFile('src/data/flag-sprite.json', JSON.stringify({ url: `/flag-sprites/flags-${hash}.svg`, boxes }, null, 2) + '\n');
console.log(`Generated ${files.length} flag symbols (${Buffer.byteLength(sprite)} bytes).`);
