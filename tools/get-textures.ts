// Fetches REFI Textures (MysticTempest, CC BY-SA 4.0) and copies the images Cairnwild uses.
import { execFileSync } from 'node:child_process';
import { appendFileSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { BLOCKS } from '../shared/src/blocks.ts';
import { tileSpecs } from '../client/src/engine/pack.ts';

const source = 'https://github.com/MysticTempest/REFI_Textures';
let dir = process.env.PACK_DIR;
if (!dir) {
  dir = mkdtempSync(join(tmpdir(), 'refi-'));
  execFileSync('git', ['clone', '--depth', '1', source, dir], { stdio: 'inherit' });
}
const files = new Map<string, string>();
for (const path of readdirSync(dir, { recursive: true, encoding: 'utf8' }).sort())
  if (path.endsWith('.png') && !path.includes('alternate') && !files.has(basename(path, '.png')))
    files.set(basename(path, '.png'), join(dir, path));

const out = 'client/public/pack';
mkdirSync(out, { recursive: true });
const copied = new Set<string>();
const missing: string[] = [];
for (const [, id, spec] of tileSpecs()) {
  const layers = spec.split('+').map((layer) => layer.split('|').map((n) => n.replace('~', '')).find((n) => files.has(n)));
  if (!layers[0]) missing.push(`${BLOCKS[id].name} (${spec})`);
  for (const name of layers) if (name) {
    copyFileSync(files.get(name)!, join(out, `${name}.png`));
    copied.add(name);
  }
}
if (!copied.size) throw new Error('No matching images found. Send this message back.');
writeFileSync(join(out, 'list.json'), JSON.stringify([...copied]));
const license = join(dir, 'License.txt');
if (existsSync(license)) copyFileSync(license, join(out, 'License.txt'));
if (!readFileSync('README.md', 'utf8').includes(source))
  appendFileSync('README.md', `\n## Texture credit\n\nMany block textures come from [REFI Textures](${source}) by MysticTempest,\nlicensed [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Changes: some are recoloured or layered.\nThose adapted textures are shared under the same license.\n`);
console.log(`Copied ${copied.size} images. Kept the built-in texture for ${missing.length} tiles:\n${missing.join('\n')}`);
