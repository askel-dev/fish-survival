import assert from 'node:assert/strict';

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

export async function testNetSync(load) {
  const { ARENA, Duel, Match } = await load('duel');
  const { Bot } = await load('bot');
  const { createMemoryPair } = await load('net/memory');
  const { OnlineSession } = await load('net/session');

  // 1. Deterministic shoal seeding: same seed produces identical fish IDs and initial poses.
  {
    const a = new Duel(42, ARENA);
    const b = new Duel(42, ARENA);
    const sa = a.shoals.captureShoals();
    const sb = b.shoals.captureShoals();
    assert.ok(sa.length > 0, 'expected live shoals after settle');
    assert.deepEqual(sa, sb, 'same seed must produce identical shoal snapshots');
  }

  // 2. Full handshake, lobby device updates, side picking, swap, ready, no-ops.
  const pair = createMemoryPair('TEST42', { latencyMs: 40, jitterMs: 5, dropRate: 0.05, seed: 1234 });
  const host = new OnlineSession(pair.host, { kind: 'left', brand: 'xbox' });
  const guest = new OnlineSession(pair.guest, { kind: 'right', brand: 'xbox' });

  const hostLobbyEvents = [];
  const guestLobbyEvents = [];
  host.onLobbyEvent(w => hostLobbyEvents.push(w));
  guest.onLobbyEvent(w => guestLobbyEvents.push(w));

  try {
    pair.connect();
    await wait(120);

    assert.equal(host.players.length, 2, 'host should see both players after hello');
    assert.equal(guest.players.length, 2, 'guest should see both players after welcome');
    assert.ok(hostLobbyEvents.includes('join'));
    assert.ok(guestLobbyEvents.includes('join'));

    // Device update propagation + deduplication.
    guest.setLocalDevice({ kind: 'pad', brand: 'ps' });
    guest.setLocalDevice({ kind: 'pad', brand: 'ps' });
    host.setLocalDevice({ kind: 'pad', brand: 'switch' });
    await wait(120);
    assert.deepEqual(host.players.find(p => p.n === 2)?.device, { kind: 'pad', brand: 'ps' });
    assert.deepEqual(guest.players.find(p => p.n === 1)?.device, { kind: 'pad', brand: 'switch' });

    // Ready at center (side 0) -> 'no'.
    assert.equal(host.actLocal('go'), 'no');
    assert.equal(host.players.find(p => p.n === 1)?.ready, false);

    // Pick sides: P1 right (fish = 1), P2 left (hunter = -1).
    assert.equal(host.actLocal('right'), 'swim');
    guest.actLocal('left');
    await wait(120);
    assert.equal(host.players.find(p => p.n === 1)?.side, 1);
    assert.equal(host.players.find(p => p.n === 2)?.side, -1);
    assert.equal(guest.players.find(p => p.n === 1)?.side, 1);
    assert.equal(guest.players.find(p => p.n === 2)?.side, -1);

    // Swap when other is NOT ready: P2 moves right from -1 -> 0 -> 1 (swaps with P1).
    guest.actLocal('right');
    await wait(100);
    guest.actLocal('right');
    await wait(120);
    assert.equal(host.players.find(p => p.n === 2)?.side, 1, 'P2 should swap to fish side');
    assert.equal(host.players.find(p => p.n === 1)?.side, -1, 'P1 should swap to hunter side');

    // Ready P1 (hunter), then P2 tries to swap onto P1 -> 'no'.
    assert.equal(host.actLocal('go'), 'ready');
    guest.actLocal('left');
    await wait(100);
    guest.actLocal('left');
    await wait(120);
    assert.equal(host.players.find(p => p.n === 1)?.side, -1, 'ready player must not be swapped');
    assert.ok(hostLobbyEvents.includes('no'));

    // Test back steps ready -> center -> null without dropping connection (before both are ready).
    assert.equal(host.actLocal('back'), 'back');
    assert.equal(host.actLocal('back'), 'back');
    assert.equal(host.actLocal('back'), null);
    assert.equal(pair.host.state, 'connected');
    assert.equal(host.actLocal('left'), 'swim');
    assert.equal(host.actLocal('go'), 'ready');

    // Back P2 to side 1, ready P2 -> lobbyStart ready (and locks further lobby acts).
    guest.actLocal('right');
    await wait(100);
    guest.actLocal('go');
    await wait(120);
    assert.deepEqual(host.lobbyStart, { fish: 2, hunter: 1 });
    assert.deepEqual(guest.lobbyStart, { fish: 2, hunter: 1 });
    assert.equal(host.actLocal('back'), null, 'lobby must lock once both players are ready');

    // 3. Match start + meet + meet-ready sync.
    const seed = 77;
    const hostMatch = new Match(1, seed, ARENA); // player 1 (index 1, P2/guest) is fish first
    const guestMatch = new Match(1, seed, ARENA);

    host.sendMatchStart({
      first: 1,
      seed,
      arena: ARENA,
      begun: 1,
      playFilm: false,
      devices: [
        host.players.find(p => p.n === 1).device,
        host.players.find(p => p.n === 2).device,
      ],
    });
    guest.sendMeetReady('fish');
    host.sendMeetReady('hunter');
    host.sendPhase({ phase: 'meet', begun: 1 });
    await wait(120);

    const starts = guest.drainMatchStarts();
    assert.equal(starts.length, 1);
    assert.equal(starts[0].seed, seed);
    assert.equal(starts[0].first, 1);
    assert.deepEqual(host.drainMeetReady(), ['fish']);
    assert.deepEqual(guest.drainMeetReady(), ['hunter']);
    assert.equal(guest.drainPhases()[0]?.phase, 'meet');

    // 4. 120 ticks of live play under 40ms latency + 5% unreliable drop.
    const dt = 1 / 60;
    const hunterBot = new Bot();
    const fishBot = new Bot();
    const hostEvents = [];
    const guestEvents = [];
    let sawLane = false;

    for (let i = 0; i < 120; i++) {
      const fishInput = fishBot.steer(dt, guestMatch.duel, 'fish');
      guest.sendInput(fishInput, dt);

      const remoteFish = host.remoteInput();
      if (remoteFish.cancel) hostMatch.duel.cancelAim();
      const hunterInput = hunterBot.steer(dt, hostMatch.duel, 'hunter');
      if (hunterInput.cancel) hostMatch.duel.cancelAim();

      hostMatch.tick(dt, [hunterInput, remoteFish]);
      const evs = hostMatch.duel.events;
      if (evs.length) {
        hostEvents.push(...evs);
        host.publishEvents(evs);
      }
      host.publishState('play', i * dt, hostMatch, dt);

      guest.stepGuest(guestMatch, dt);
      guestEvents.push(...guest.drainEvents());
      if (guestMatch.duel.lane) sawLane = true;

      if (i % 2 === 0) await wait(12);
    }

    // Force final reliable sync and let in-flight messages arrive.
    host.publishState('play', 120 * dt, hostMatch, dt, true);
    await wait(180);
    guest.stepGuest(guestMatch, dt);
    guestEvents.push(...guest.drainEvents());

    // Events arrive reliably in order.
    assert.equal(guestEvents.length, hostEvents.length, `event count mismatch: guest=${guestEvents.length} host=${hostEvents.length}`);
    for (let i = 0; i < hostEvents.length; i++) {
      assert.equal(guestEvents[i].kind, hostEvents[i].kind);
    }

    // Final synced state matches host closely (single blended step closes 65% of gap).
    const hf = hostMatch.duel.fish, gf = guestMatch.duel.fish;
    const hh = hostMatch.duel.hunter, gh = guestMatch.duel.hunter;
    const fDrift = Math.hypot(hf.x - gf.x, hf.y - gf.y);
    const hDrift = Math.hypot(hh.x - gh.x, hh.y - gh.y);
    assert.ok(fDrift < 12, `fish drift too large after blended sync: ${fDrift}`);
    assert.ok(hDrift < 12, `hunter drift too large after blended sync: ${hDrift}`);
    // Hard snap matches host exactly.
    guestMatch.applyState(hostMatch.captureState(true), 1, true);
    assert.equal(guestMatch.duel.fish.x, hf.x);
    assert.equal(guestMatch.duel.fish.y, hf.y);
    assert.equal(guestMatch.duel.hunter.x, hh.x);
    assert.equal(guestMatch.duel.hunter.y, hh.y);
    assert.equal(guestMatch.duel.eaten, hostMatch.duel.eaten, 'eaten count mismatch');
    assert.equal(guestMatch.duel.meals.length, hostMatch.duel.meals.length, 'meals count mismatch');
    assert.equal(Boolean(guestMatch.duel.lane), Boolean(hostMatch.duel.lane), 'lane presence mismatch');
    assert.ok(sawLane || !hostMatch.duel.lane, 'guest should observe hunter aim lane when active');

    const hostShoalCount = hostMatch.duel.shoals.schools.reduce((n, s) => n + s.fish.length, 0);
    const guestShoalCount = guestMatch.duel.shoals.schools.reduce((n, s) => n + s.fish.length, 0);
    assert.equal(guestShoalCount, hostShoalCount, 'live shoal fish count mismatch');

    // Verify fishById resolves every meal in belly.
    for (const m of guestMatch.duel.meals) {
      assert.equal(guestMatch.duel.shoals.fishById(m.id), m);
    }

    // 5. Pause / resume sync.
    guest.sendPause(true);
    host.sendPause(false);
    await wait(120);
    assert.deepEqual(host.drainPauses(), [{ type: 'pause', paused: true, by: 2 }]);
    assert.deepEqual(guest.drainPauses(), [{ type: 'pause', paused: false, by: 1 }]);

    // 6. Rivalry push + vote + hurry sync (spaced slightly for MemoryEndpoint timer resolution).
    guest.sendRivalryAct('push', { x: -1, y: 0 });
    await wait(15);
    guest.sendRivalryAct('vote', { choice: 'again' });
    await wait(15);
    guest.sendRivalryAct('hurry');
    host.sendRivalrySync({ who: 1, action: 'push', x: -1, y: 0 });
    await wait(15);
    host.sendRivalrySync({ who: 1, action: 'vote', choice: 'again' });
    await wait(15);
    host.sendRivalrySync({ who: 1, action: 'hurry' });
    await wait(120);
    const acts = host.drainRivalryActs();
    assert.equal(acts.length, 3);
    assert.equal(acts[0].action, 'push');
    assert.equal(acts[1].choice, 'again');
    assert.equal(acts[2].action, 'hurry');
    const syncs = guest.drainRivalrySyncs();
    assert.equal(syncs.length, 3);
    assert.equal(syncs[0].who, 1);
    assert.equal(syncs[1].choice, 'again');

    // 7. Reset lobby after match preserves sides & clears ready.
    host.resetLobbyAfterMatch();
    await wait(120);
    assert.equal(host.players.every(p => !p.ready), true);
    assert.equal(guest.players.every(p => !p.ready), true);
    assert.equal(guest.players.find(p => p.n === 2)?.side, 1);

    // 8. Mid-match disconnect handling.
    pair.dropPeer('guest');
    assert.equal(host.quality, 'lost');
    assert.equal(host.consumePeerLeft(), true);
    assert.equal(host.consumePeerLeft(), false);
  } finally {
    host.close();
    guest.close();
  }

  console.log('Passed net sync handshake, lobby, 120-tick lossy play, pause, rivalry and disconnect.');
}
