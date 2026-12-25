import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { browserPath, openBrowser } from './browser.mjs';

const sleep = ms => new Promise(r => setTimeout(r, ms));

const BENIGN_ERROR = /favicon\.ico|AudioContext was not allowed|play\(\) failed because the user didn't interact|ERR_FAILED.*favicon|\[vite\]/i;

function filterErrors(errors) {
  const benign = [];
  const fatal = [];
  for (const e of errors) {
    if (BENIGN_ERROR.test(e)) benign.push(e);
    else fatal.push(e);
  }
  return { benign, fatal };
}

async function waitFor(fn, label, timeoutMs = 8000, intervalMs = 50) {
  const deadline = Date.now() + timeoutMs;
  let last;
  while (Date.now() < deadline) {
    last = await fn();
    if (last) return last;
    await sleep(intervalMs);
  }
  throw new Error(`Timed out after ${timeoutMs}ms waiting for: ${label}`);
}

async function tapKey(page, code, holdMs = 80) {
  await page.run(c => {
    window.dispatchEvent(new KeyboardEvent('keydown', { code: c, key: c, bubbles: true, cancelable: true }));
  }, code);
  await sleep(holdMs);
  await page.run(c => {
    window.dispatchEvent(new KeyboardEvent('keyup', { code: c, key: c, bubbles: true, cancelable: true }));
  }, code);
}

async function holdKeys(page, codes, down) {
  await page.run((list, isDown) => {
    const type = isDown ? 'keydown' : 'keyup';
    for (const c of list) {
      window.dispatchEvent(new KeyboardEvent(type, { code: c, key: c, bubbles: true, cancelable: true }));
    }
  }, codes, down);
}

async function checkModesBounds(page, width, height) {
  await page.say('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await sleep(120);
  const info = await page.run((w, h) => {
    const modes = document.querySelector('#modes');
    if (!modes || modes.hidden) return { ok: false, reason: '#modes hidden' };
    const buttons = [...modes.querySelectorAll('button')];
    const rects = buttons.map(b => {
      const r = b.getBoundingClientRect();
      return {
        label: b.textContent?.trim() ?? '',
        left: Math.round(r.left * 10) / 10,
        top: Math.round(r.top * 10) / 10,
        right: Math.round(r.right * 10) / 10,
        bottom: Math.round(r.bottom * 10) / 10,
        inBounds: r.left >= 0 && r.right <= w && r.top >= 0 && r.bottom <= h,
      };
    });
    return {
      ok: buttons.length === 3 && rects.every(r => r.inBounds) && document.documentElement.scrollWidth <= w,
      scrollWidth: document.documentElement.scrollWidth,
      viewportWidth: w,
      viewportHeight: h,
      labels: rects.map(r => r.label),
      rects,
    };
  }, width, height);
  assert.equal(info.ok, true, `#modes bounds failed at ${width}x${height}: ${JSON.stringify(info)}`);
  return info;
}

async function main() {
  if (!browserPath) {
    console.log('Skipped online browser test (no Chrome/Edge).');
    return;
  }

  const vite = await createServer({ server: { host: '127.0.0.1', port: 0, strictPort: false }, logLevel: 'silent' });
  await vite.listen();
  const address = vite.httpServer.address();
  const port = typeof address === 'object' && address ? address.port : 5173;
  const modesUrl = `http://127.0.0.1:${port}/index.html?signal=local#modes`;

  let browser;
  let page1;
  let page2;
  let page2Closed = false;

  try {
    browser = await openBrowser();

    // 1. Open Page 1 on #modes with ?signal=local and check 960x540 + 1280x720 bounds.
    page1 = await browser.page(modesUrl);
    await page1.say('Emulation.setFocusEmulationEnabled', { enabled: true });
    await waitFor(
      () => page1.run(() => {
        const m = document.querySelector('#modes');
        return !!m && !m.hidden && m.querySelectorAll('button').length === 3;
      }),
      '#modes visible with 3 buttons',
    );
    const modeLabels = await page1.run(() => [...document.querySelectorAll('#modes button')].map(b => b.querySelector('span')?.textContent?.trim()));
    assert.deepEqual(modeLabels, ['Solo', 'Couch VS', 'Online VS'], `unexpected mode labels: ${JSON.stringify(modeLabels)}`);

    const b960 = await checkModesBounds(page1, 960, 540);
    const b1280 = await checkModesBounds(page1, 1280, 720);
    await page1.say('Emulation.setDeviceMetricsOverride', { width: 960, height: 540, deviceScaleFactor: 1, mobile: false });
    await sleep(80);
    console.log(`PASS modes bounds: 960x540 scrollWidth=${b960.scrollWidth}, 1280x720 scrollWidth=${b1280.scrollWidth}`);

    // 2. Click Online VS on Page 1.
    await page1.run(() => {
      const buttons = [...document.querySelectorAll('#modes button')];
      const online = buttons.find(b => b.querySelector('span')?.textContent?.trim() === 'Online VS');
      if (!online) throw new Error('Online VS button not found');
      online.click();
    });

    const hostLobby = await waitFor(
      () => page1.run(() => {
        const t = window.two;
        const el = document.querySelector('.lobby.online');
        const invite = el?.querySelector('.invite-btn');
        const p1 = el?.querySelector('.token .who');
        if (t?.phase !== 'online-lobby' || !el || el.hidden || !invite || !p1) return null;
        return {
          phase: t.phase,
          inviteUrl: t.online?.transport?.inviteUrl ?? null,
          roomId: t.online?.transport?.roomId ?? null,
          p1Text: p1.textContent?.trim(),
          linkState: t.online?.transport?.state ?? null,
        };
      }),
      'Page 1 online-lobby with P1 token and invite button',
    );
    assert.equal(hostLobby.phase, 'online-lobby');
    assert.equal(hostLobby.p1Text, 'P1');
    assert.ok(hostLobby.inviteUrl && hostLobby.inviteUrl.includes('join=') && hostLobby.inviteUrl.includes('signal=local'), `bad inviteUrl: ${hostLobby.inviteUrl}`);
    console.log(`PASS host lobby: room=${hostLobby.roomId} inviteUrl=${hostLobby.inviteUrl}`);

    // 3. Open Page 2 on #modes -> click Online VS -> test hotkey isolation in code input -> join by typing Page 1's room code.
    page2 = await browser.page(modesUrl);
    await page2.say('Emulation.setFocusEmulationEnabled', { enabled: true });
    await waitFor(
      () => page2.run(() => {
        const m = document.querySelector('#modes');
        return !!m && !m.hidden && m.querySelectorAll('button').length === 3;
      }),
      'Page 2 #modes visible',
    );
    await page2.run(() => {
      const online = [...document.querySelectorAll('#modes button')].find(b => b.querySelector('span')?.textContent?.trim() === 'Online VS');
      if (!online) throw new Error('Online VS button not found on Page 2');
      online.click();
    });
    await waitFor(
      () => page2.run(() => {
        const input = document.querySelector('.lobby.online .code-input');
        return !!input && input.getBoundingClientRect().width > 0;
      }),
      'Page 2 code input visible',
    );

    // Focus input, type WASDMC + Backspace x6 -> must NOT mute audio or move P1 token off center.
    await page2.run(() => {
      const input = document.querySelector('.lobby.online .code-input');
      input.focus();
      input.value = '';
    });
    for (const [key, code, vk] of [['w', 'KeyW', 87], ['a', 'KeyA', 65], ['s', 'KeyS', 83], ['d', 'KeyD', 68], ['m', 'KeyM', 77], ['c', 'KeyC', 67]]) {
      await page2.say('Input.dispatchKeyEvent', { type: 'keyDown', key, code, text: key, windowsVirtualKeyCode: vk });
      await page2.say('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk });
    }
    const hotkeyCheck = await page2.run(() => ({
      value: document.querySelector('.lobby.online .code-input')?.value,
      side: window.two?.online?.players?.find(p => p.n === 1)?.side,
      muted: document.querySelector('.round .sound')?.ariaPressed,
    }));
    assert.equal(hotkeyCheck.value, 'WASDMC', `typing in code input corrupted value: ${JSON.stringify(hotkeyCheck)}`);
    assert.equal(hotkeyCheck.side, 0, `typing A/D moved P1 side: ${JSON.stringify(hotkeyCheck)}`);
    assert.equal(hotkeyCheck.muted, 'false', `typing M muted sound: ${JSON.stringify(hotkeyCheck)}`);
    for (let i = 0; i < 6; i++) {
      await page2.say('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Backspace', code: 'Backspace', windowsVirtualKeyCode: 8 });
      await page2.say('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Backspace', code: 'Backspace', windowsVirtualKeyCode: 8 });
    }
    for (const ch of hostLobby.roomId) {
      const vk = ch.charCodeAt(0);
      const code = /[A-Z]/.test(ch) ? `Key${ch}` : `Digit${ch}`;
      await page2.say('Input.dispatchKeyEvent', { type: 'keyDown', key: ch, code, text: ch, windowsVirtualKeyCode: vk });
      await page2.say('Input.dispatchKeyEvent', { type: 'keyUp', key: ch, code, windowsVirtualKeyCode: vk });
    }
    const typedCheck = await page2.run(() => document.querySelector('.lobby.online .code-input')?.value);
    assert.equal(typedCheck, hostLobby.roomId, `code input value mismatch: ${typedCheck} vs ${hostLobby.roomId}`);
    await page2.say('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', text: '\r', windowsVirtualKeyCode: 13 });
    await page2.say('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
    console.log(`PASS join-by-code input: hotkeys isolated, submitted ${hostLobby.roomId}`);

    await waitFor(async () => {
      const [s1, s2] = await Promise.all([
        page1.run(() => ({
          state: window.two?.online?.transport?.state,
          players: window.two?.online?.players?.length ?? 0,
        })),
        page2.run(() => ({
          state: window.two?.online?.transport?.state,
          players: window.two?.online?.players?.length ?? 0,
        })),
      ]);
      return s1.state === 'connected' && s1.players === 2 && s2.state === 'connected' && s2.players === 2;
    }, 'both pages connected with 2 players', 8000, 100);

    const connectedDom = await waitFor(async () => {
      const pair = await Promise.all([page1, page2].map(p => p.run(() => {
        const el = document.querySelector('.lobby.online');
        const tokens = [...(el?.querySelectorAll('.token .who') ?? [])].map(n => n.textContent?.trim()).sort();
        const inviteBtn = el?.querySelector('.invite-btn');
        return { tokens, inviteGone: !inviteBtn };
      })));
      if (pair.every(d => d.tokens.length === 2 && d.tokens[0] === 'P1' && d.tokens[1] === 'P2' && d.inviteGone)) return pair;
      return null;
    }, 'both pages render P1 & P2 tokens and hide invite button', 2000, 50);
    for (const [i, dom] of connectedDom.entries()) {
      assert.deepEqual(dom.tokens, ['P1', 'P2'], `Page ${i + 1} missing P1/P2 tokens: ${JSON.stringify(dom)}`);
      assert.equal(dom.inviteGone, true, `Page ${i + 1} invite button should be gone once connected`);
    }
    console.log('PASS WebRTC connect: both pages connected, P1 & P2 shown, invite button removed');

    // 4. Lobby selection & start.
    await tapKey(page1, 'KeyA');
    await sleep(120);
    await tapKey(page1, 'Space');
    await waitFor(
      () => page1.run(() => {
        const p1 = window.two?.online?.players?.find(p => p.n === 1);
        return !!p1 && p1.side === -1 && p1.ready === true;
      }),
      'Page 1 P1 side=-1 ready=true',
    );

    await tapKey(page2, 'KeyD');
    await sleep(120);
    await tapKey(page2, 'Space');

    const started = await waitFor(async () => {
      const [ph1, ph2] = await Promise.all([
        page1.run(() => window.two?.phase),
        page2.run(() => window.two?.phase),
      ]);
      if ((ph1 === 'film' || ph1 === 'meet') && (ph2 === 'film' || ph2 === 'meet')) return { ph1, ph2 };
      return null;
    }, 'both pages transition past online-lobby', 8000, 100);
    console.log(`PASS lobby start: host=${started.ph1} guest=${started.ph2}`);

    if (started.ph1 === 'film' || started.ph2 === 'film') {
      await tapKey(page1, 'Escape');
      await waitFor(async () => {
        const [ph1, ph2] = await Promise.all([
          page1.run(() => window.two?.phase),
          page2.run(() => window.two?.phase),
        ]);
        return ph1 === 'meet' && ph2 === 'meet';
      }, 'both pages reach meet after skipping film', 8000, 100);
      console.log('PASS film skip: both pages reached meet');
    }

    // 5. Meet -> Play.
    await sleep(1100);
    await holdKeys(page1, ['KeyD'], true);
    await holdKeys(page2, ['KeyW'], true);
    try {
      await waitFor(async () => {
        const [ph1, ph2] = await Promise.all([
          page1.run(() => window.two?.phase),
          page2.run(() => window.two?.phase),
        ]);
        return ph1 === 'play' && ph2 === 'play';
      }, 'both pages reach play', 8000, 100);
    } finally {
      await holdKeys(page1, ['KeyD'], false);
      await holdKeys(page2, ['KeyW'], false);
    }
    console.log('PASS meet -> play');

    const before = await Promise.all([page1, page2].map(p => p.run(() => {
      const d = window.two?.match?.duel;
      return d ? { fx: d.fish.x, fy: d.fish.y, hx: d.hunter.x, hy: d.hunter.y } : null;
    })));
    assert.ok(before[0] && before[1], 'missing match.duel at start of play');

    await holdKeys(page1, ['KeyD', 'KeyS'], true);
    await holdKeys(page2, ['KeyA', 'KeyW'], true);
    await sleep(1500);
    await holdKeys(page1, ['KeyD', 'KeyS'], false);
    await holdKeys(page2, ['KeyA', 'KeyW'], false);
    await sleep(200);

    const after = await Promise.all([page1, page2].map(p => p.run(() => {
      const d = window.two?.match?.duel;
      return d ? {
        fx: d.fish.x, fy: d.fish.y,
        hx: d.hunter.x, hy: d.hunter.y,
        schools: d.shoals?.schools?.length ?? 0,
      } : null;
    })));
    const [h0, g0] = before;
    const [h1, g1] = after;
    const fishMoved = Math.hypot(h1.fx - h0.fx, h1.fy - h0.fy);
    const hunterMoved = Math.hypot(h1.hx - h0.hx, h1.hy - h0.hy);
    const fishDelta = Math.hypot(h1.fx - g1.fx, h1.fy - g1.fy);
    const hunterDelta = Math.hypot(h1.hx - g1.hx, h1.hy - g1.hy);
    assert.ok(fishMoved > 5, `fish did not move enough: ${fishMoved.toFixed(1)}`);
    assert.ok(hunterMoved > 5, `hunter did not move enough: ${hunterMoved.toFixed(1)}`);
    assert.ok(Math.abs(h1.fx - g1.fx) <= 40 && fishDelta <= 40, `fish out of sync: host=(${h1.fx.toFixed(1)},${h1.fy.toFixed(1)}) guest=(${g1.fx.toFixed(1)},${g1.fy.toFixed(1)}) d=${fishDelta.toFixed(1)}`);
    assert.ok(Math.abs(h1.hx - g1.hx) <= 40 && hunterDelta <= 40, `hunter out of sync: host=(${h1.hx.toFixed(1)},${h1.hy.toFixed(1)}) guest=(${g1.hx.toFixed(1)},${g1.hy.toFixed(1)}) d=${hunterDelta.toFixed(1)}`);
    assert.ok(g1.schools > 0, `guest shoals.schools empty: ${g1.schools}`);
    console.log(`PASS synced play: fishMoved=${fishMoved.toFixed(1)}px hunterMoved=${hunterMoved.toFixed(1)}px fishDelta=${fishDelta.toFixed(1)}px hunterDelta=${hunterDelta.toFixed(1)}px guestSchools=${g1.schools}`);

    // 6. Pause / Resume sync.
    await tapKey(page1, 'KeyP');
    await waitFor(async () => {
      const [p1, p2] = await Promise.all([
        page1.run(() => window.two?.paused),
        page2.run(() => window.two?.paused),
      ]);
      return p1 === true && p2 === true;
    }, 'both pages paused after P on Page 1', 5000, 50);

    await tapKey(page2, 'KeyP');
    await waitFor(async () => {
      const [p1, p2] = await Promise.all([
        page1.run(() => window.two?.paused),
        page2.run(() => window.two?.paused),
      ]);
      return p1 === false && p2 === false;
    }, 'both pages resumed after P on Page 2', 5000, 50);
    console.log('PASS pause/resume sync');

    // 7. Disconnect handling.
    const err2 = filterErrors(page2.errors);
    await page2.close();
    page2Closed = true;

    const disc = await waitFor(
      () => page1.run(() => {
        const lost = window.two?.peerDisconnected === true;
        const news = document.querySelector('.news.disconnected');
        if (!lost || !news || news.hidden) return null;
        const icon = news.querySelector('canvas[aria-label="Connection lost"]');
        const backBtn = news.querySelector('button.back');
        if (!icon || !backBtn) return null;
        return { lost, hasIcon: true, hasBack: true, ariaBack: backBtn.ariaLabel };
      }),
      'Page 1 peerDisconnected and .news.disconnected with icon + back button',
      10000,
      100,
    );
    assert.equal(disc.lost, true);
    assert.equal(disc.hasIcon, true);
    assert.equal(disc.hasBack, true);
    console.log(`PASS disconnect handling: ${JSON.stringify(disc)}`);

    // 8. Console/runtime errors check.
    const err1 = filterErrors(page1.errors);
    if (err1.benign.length) console.log(`INFO page1 benign warnings (${err1.benign.length}): ${err1.benign.join(' | ')}`);
    if (err2.benign.length) console.log(`INFO page2 benign warnings (${err2.benign.length}): ${err2.benign.join(' | ')}`);
    assert.deepEqual(err1.fatal, [], `page1 errors: ${err1.fatal.join('\n')}`);
    assert.deepEqual(err2.fatal, [], `page2 errors: ${err2.fatal.join('\n')}`);
    console.log('PASS online browser E2E test (0 fatal errors).');
  } catch (err) {
    if (page1) {
      const diag = await page1.run(() => ({
        url: location.href,
        visibility: document.visibilityState,
        two: window.two ? { phase: window.two.phase, peerDisconnected: window.two.peerDisconnected, paused: window.two.paused, state: window.two.online?.transport?.state, players: window.two.online?.players } : null,
        modesHidden: document.querySelector('#modes')?.hidden,
        modesBtns: document.querySelectorAll('#modes button').length,
        tokens: [...document.querySelectorAll('.lobby.online .token .who')].map(n => n.textContent?.trim()),
        inviteBtn: !!document.querySelector('.lobby.online .invite-btn'),
        newsClass: document.querySelector('.news')?.className,
        newsHidden: document.querySelector('.news')?.hidden,
        newsHtml: document.querySelector('.news')?.innerHTML?.slice(0, 400),
      })).catch(() => null);
      console.error('DIAG page1:', JSON.stringify(diag), 'errors:', page1.errors);
    }
    if (page2 && !page2Closed) {
      const diag = await page2.run(() => ({
        url: location.href,
        visibility: document.visibilityState,
        two: window.two ? { phase: window.two.phase, peerDisconnected: window.two.peerDisconnected, paused: window.two.paused, state: window.two.online?.transport?.state, players: window.two.online?.players } : null,
        tokens: [...document.querySelectorAll('.lobby.online .token .who')].map(n => n.textContent?.trim()),
        inviteBtn: !!document.querySelector('.lobby.online .invite-btn'),
        newsClass: document.querySelector('.news')?.className,
        newsHidden: document.querySelector('.news')?.hidden,
        newsHtml: document.querySelector('.news')?.innerHTML?.slice(0, 400),
      })).catch(() => null);
      console.error('DIAG page2:', JSON.stringify(diag), 'errors:', page2.errors);
    }
    throw err;
  } finally {
    if (page2 && !page2Closed) await page2.close().catch(() => {});
    if (page1) await page1.close().catch(() => {});
    if (browser) await browser.close().catch(() => {});
    await vite.close().catch(() => {});
  }
}

await main();
