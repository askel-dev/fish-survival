/*
 * Renders the pictures of the Steam page and puts them where marketing/steam/store-page.md says they are.
 *
 *   node tools/steam/pictures.mjs <folder>
 *
 * The pictures are in mockups/art-steam.ts. It needs ffmpeg, and a Chrome or Edge (CHROME names another).
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { root } from './play.mjs';

const [to] = process.argv.slice(2);
if (!to) throw new Error('Say which folder the pictures go to.');
/** Each as Steam wants it: only the logo may be seen through, and the app icon has to be a JPG. */
const FILES = {
  'capsules/header-capsule.png': 'header-capsule', 'capsules/small-capsule.png': 'small-capsule', 'capsules/main-capsule.png': 'main-capsule',
  'capsules/vertical-capsule.png': 'vertical-capsule', 'capsules/page-background.png': 'page-background',
  'library/library-capsule.png': 'library-capsule', 'library/library-header.png': 'header-capsule', 'library/library-hero.png': 'library-hero',
  'library/library-logo.png': 'library-logo', 'library/shortcut-icon.png': 'shortcut-icon', 'library/app-icon.jpg': 'app-icon',
};
const run = (what, args) => { if (spawnSync(what, args, { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] }).status !== 0) throw new Error(`${what} ${args[0]} failed`); };
const temp = mkdtempSync(join(tmpdir(), 'fish-steam-'));
try {
  run('node', ['tools/art.mjs', temp, '1', 'steam']);
  for (const folder of ['capsules', 'library']) mkdirSync(join(resolve(to), folder), { recursive: true });
  for (const [file, piece] of Object.entries(FILES)) {
    const how = file.endsWith('.jpg') ? ['-q:v', '1', '-pix_fmt', 'yuvj444p'] : ['-pix_fmt', piece === 'library-logo' ? 'rgba' : 'rgb24'];
    run('ffmpeg', ['-v', 'error', '-y', '-i', join(temp, `${piece}.png`), ...how, join(resolve(to), file)]);
  }
} finally { rmSync(temp, { recursive: true, force: true }); }
console.log(Object.keys(FILES).join('\n'));
