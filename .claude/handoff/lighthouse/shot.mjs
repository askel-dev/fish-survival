// Plays the real page in a hidden Chrome and saves pictures. From the worktree: node .claude/handoff/lighthouse/shot.mjs <folder> [spot] [seconds left, by commas] [width height]
import { createServer } from 'vite';
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
const [to, spot = 'light', at = '46,38,30,17,12,8', wide = 1280, high = 720] = process.argv.slice(2);
const { openBrowser } = await import(pathToFileURL(process.cwd() + '/tests/browser.mjs').href);
mkdirSync(to, { recursive: true });
const vite = await createServer({ root: process.cwd(), configFile: false, logLevel: 'silent', server: { port: 0, host: '127.0.0.1', hmr: false, ws: false, watch: null }, optimizeDeps: { noDiscovery: true }, cacheDir: tmpdir() + '/light-shot' });
await vite.listen();
const b = await openBrowser(), p = await b.page(`http://127.0.0.1:${vite.httpServer.address().port}/?spot=${spot}#join`), wait = ms => new Promise(r => setTimeout(r, ms));
await p.say('Emulation.setDeviceMetricsOverride', { width: +wide, height: +high, deviceScaleFactor: 1, mobile: false });
const key = async code => { await p.run(c => { dispatchEvent(new KeyboardEvent('keydown', { code: c, key: c })); setTimeout(() => dispatchEvent(new KeyboardEvent('keyup', { code: c, key: c })), 60); }, code); await wait(500); };
const shoot = async name => { const { data } = await p.say('Page.captureScreenshot', { format: 'png' }); writeFileSync(`${to}/${name}.png`, Buffer.from(data, 'base64')); console.log(`${to}/${name}.png`); };
await wait(2500);
for (const k of ['Space', 'KeyD', 'KeyW']) await key(k); // Joins, goes left, starts against the bot.
await wait(1500); await key('Escape'); await wait(2600); await shoot('above');
for (let i = 0; i < 60 && await p.run(() => two.phase) !== 'meet'; i++) await wait(500);
await wait(1500); await shoot('meet');
// The fish goes for whatever is nearest.
await p.run(() => { const down = {}; setInterval(() => {
  const d = two.match?.duel; if (!d || !['play', 'meet'].includes(two.phase)) return;
  const s = d.fish, on = (c, v) => { if (!!down[c] === v) return; down[c] = v; dispatchEvent(new KeyboardEvent(v ? 'keydown' : 'keyup', { code: c, key: c })); };
  let gx = s.x - 50, gy = s.y, best = 1e9;
  for (const sc of d.shoals.schools) for (const f of sc.fish) { const q = Math.hypot(f.x - s.x, f.y - s.y); if (f.above.len < 22 && q < best && s.fits(f.x, f.y)) { best = q; gx = f.x; gy = f.y; } }
  on('KeyD', gx - s.x > 5); on('KeyA', gx - s.x < -5); on('KeyS', gy - s.y > 5); on('KeyW', gy - s.y < -5);
}, 60); });
for (const t of at.split(',').map(Number)) { while (await p.run(() => (['over', 'result'].includes(two.phase) ? 0 : two.match.duel.left)) > t) await wait(120); await shoot(String(t)); }
console.log('errors on the page:', p.errors.filter(e => !/vite|websocket/i.test(e)).length);
await b.close(); await vite.close(); process.exit(0);
