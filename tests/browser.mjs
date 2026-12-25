import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const { env } = process, wait = ms => new Promise(r => setTimeout(r, ms));
/** An installed Chrome or Edge, or the one `CHROME` names. */
export const browserPath = env.CHROME ?? [
  ...[env.ProgramFiles, env['ProgramFiles(x86)'], env.LOCALAPPDATA].filter(Boolean).flatMap(d => [join(d, 'Google/Chrome/Application/chrome.exe'), join(d, 'Microsoft/Edge/Application/msedge.exe')]),
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/microsoft-edge',
].find(p => existsSync(p));

/** A browser of the tests' own that nobody sees, with a profile that is thrown away. It is spoken to as its own developer tools do. */
export async function openBrowser() {
  const home = mkdtempSync(join(tmpdir(), 'fish-survival-'));
  const child = spawn(browserPath, ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + home, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-background-networking', '--disable-sync', '--force-device-scale-factor=1',
    // A machine with no graphics card draws the same picture slowly.
    '--enable-unsafe-swiftshader', 'about:blank'], { stdio: 'ignore' });
  let gone = false;
  const kill = () => {
    if (gone) return;
    gone = true;
    if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' }); else child.kill('SIGKILL');
  };
  process.once('exit', kill);
  const close = async () => {
    kill();
    process.removeListener('exit', kill);
    // Windows holds on to a profile for a moment after its browser has gone.
    for (let i = 0; i < 25; i++) { try { rmSync(home, { recursive: true, force: true }); return; } catch { await wait(200); } }
  };
  let port;
  for (let i = 0; i < 200 && !port; i++) { await wait(100); try { port = readFileSync(join(home, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch {} }
  if (!port) { await close(); throw new Error('the browser did not start: ' + browserPath); }

  /** Opens a page, with `first` run before any of its own code. `errors` gathers all it complains of. */
  const page = async (url, first = '') => {
    const { webSocketDebuggerUrl } = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
    const line = new WebSocket(webSocketDebuggerUrl), asked = new Map(), errors = [];
    await new Promise((yes, no) => { line.onopen = yes; line.onerror = no; });
    let n = 0, loaded;
    const load = new Promise(r => { loaded = r; });
    const say = (method, params = {}) => new Promise((yes, no) => { asked.set(++n, [yes, no]); line.send(JSON.stringify({ id: n, method, params })); });
    line.onmessage = ({ data }) => {
      const { id, method, params, result, error } = JSON.parse(data);
      if (id) { const [yes, no] = asked.get(id); asked.delete(id); if (error) no(new Error(error.message)); else yes(result); }
      else if (method === 'Page.loadEventFired') loaded();
      else if (method === 'Runtime.exceptionThrown') errors.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text);
      else if (method === 'Runtime.consoleAPICalled' && /error|warning|assert/.test(params.type)) errors.push(params.args.map(a => a.value ?? a.description).join(' '));
    };
    await say('Runtime.enable'); await say('Page.enable');
    await say('Emulation.setDeviceMetricsOverride', { width: 960, height: 540, deviceScaleFactor: 1, mobile: false });
    // Whoever plays on this computer meanwhile has no hand in it: a browser hands a real controller to every page.
    await say('Page.addScriptToEvaluateOnNewDocument', { source: 'navigator.getGamepads = () => [];' + first });
    await say('Page.navigate', { url });
    await load;
    /** Runs a function in the page, and gives back what it does. */
    const run = async (what, ...args) => {
      const r = await say('Runtime.evaluate', { expression: `(${what})(...${JSON.stringify(args)})`, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
      return r.result.value;
    };
    return { run, say, errors, close: () => { line.close(); return fetch(`http://127.0.0.1:${port}/json/close/${webSocketDebuggerUrl.split('/').pop()}`); } };
  };
  return { page, close };
}
