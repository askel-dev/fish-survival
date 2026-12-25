import assert from 'node:assert/strict';

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

export async function testNet(load) {
  const {
    encodeMqttConnect,
    encodeMqttSubscribe,
    encodeMqttPublish,
    encodeMqttPingreq,
    encodeMqttDisconnect,
    decodeMqttPackets,
  } = await load('net/mqtt-signal');
  const { makeRoomId, sanitizeRoomId, parseInviteFromUrl, buildInviteUrl } = await load('net/protocol');
  const { createMemoryPair } = await load('net/memory');

  const enc = new TextEncoder();
  const dec = new TextDecoder();

  // --- MQTT packet codecs ---
  const connectPkt = encodeMqttConnect('siae_test123');
  assert.equal(connectPkt[0], 0x10, 'CONNECT fixed header byte');
  const decodedConnect = decodeMqttPackets(connectPkt);
  assert.equal(decodedConnect.packets.length, 1);
  assert.equal(decodedConnect.packets[0].type, 1);
  assert.equal(decodedConnect.rest.length, 0);

  const subPkt = encodeMqttSubscribe(0x0102, 'siae/v1/ABCDEF/to-host');
  assert.equal(subPkt[0], 0x82, 'SUBSCRIBE fixed header byte');
  assert.equal(subPkt[subPkt.length - 1], 0x00, 'SUBSCRIBE requests QoS 0');
  const decodedSub = decodeMqttPackets(subPkt);
  assert.equal(decodedSub.packets.length, 1);
  assert.equal(decodedSub.packets[0].type, 8);
  assert.equal(decodedSub.rest.length, 0);

  assert.deepEqual([...encodeMqttPingreq()], [0xc0, 0x00]);
  assert.deepEqual([...encodeMqttDisconnect()], [0xe0, 0x00]);

  // Tiny payload (< 127 bytes)
  const tiny = enc.encode('{"ok":true}');
  const tinyPkt = encodeMqttPublish('siae/v1/ROOM1/to-guest', tiny);
  const tinyDecoded = decodeMqttPackets(tinyPkt);
  assert.equal(tinyDecoded.packets.length, 1);
  assert.equal(tinyDecoded.packets[0].type, 3);
  assert.equal(tinyDecoded.packets[0].topic, 'siae/v1/ROOM1/to-guest');
  assert.deepEqual(tinyDecoded.packets[0].payload, tiny);
  assert.equal(tinyDecoded.rest.length, 0);

  // 2 KB SDP-like payload (2-byte remaining length)
  const sdpStr = 'v=0\r\n' + 'a=candidate:'.padEnd(2048, 'x');
  const sdpBytes = enc.encode(sdpStr);
  const sdpPkt = encodeMqttPublish('siae/v1/ROOM2/to-host', sdpBytes);
  const sdpDecoded = decodeMqttPackets(sdpPkt);
  assert.equal(sdpDecoded.packets.length, 1);
  assert.equal(sdpDecoded.packets[0].topic, 'siae/v1/ROOM2/to-host');
  assert.equal(dec.decode(sdpDecoded.packets[0].payload), sdpStr);
  assert.equal(sdpDecoded.rest.length, 0);

  // 20 KB multi-byte payload (3-byte remaining length, > 16383 bytes)
  const bigStr = '🐟'.repeat(5500); // 4 bytes UTF-8 each = 22,000 bytes
  const bigBytes = enc.encode(bigStr);
  assert.ok(bigBytes.length > 16383, `expected > 16383 bytes, got ${bigBytes.length}`);
  const bigPkt = encodeMqttPublish('siae/v1/BIG/to-guest', bigBytes);
  const bigDecoded = decodeMqttPackets(bigPkt);
  assert.equal(bigDecoded.packets.length, 1);
  assert.equal(bigDecoded.packets[0].topic, 'siae/v1/BIG/to-guest');
  assert.equal(dec.decode(bigDecoded.packets[0].payload), bigStr);
  assert.equal(bigDecoded.rest.length, 0);

  // QoS 1 PUBLISH decoding skips the 2-byte packet identifier
  const qos1Topic = enc.encode('t/q1');
  const qos1Body = enc.encode('hi');
  const qos1Rem = 2 + qos1Topic.length + 2 + qos1Body.length;
  const qos1Pkt = new Uint8Array([
    0x32, qos1Rem, 0x00, qos1Topic.length, ...qos1Topic, 0x00, 0x07, ...qos1Body,
  ]);
  const qos1Decoded = decodeMqttPackets(qos1Pkt);
  assert.equal(qos1Decoded.packets.length, 1);
  assert.equal(qos1Decoded.packets[0].topic, 't/q1');
  assert.equal(dec.decode(qos1Decoded.packets[0].payload), 'hi');

  // Split chunks across frames + concatenated packets in one buffer
  const stream = new Uint8Array(tinyPkt.length + sdpPkt.length + bigPkt.length);
  stream.set(tinyPkt, 0);
  stream.set(sdpPkt, tinyPkt.length);
  stream.set(bigPkt, tinyPkt.length + sdpPkt.length);

  // All at once
  const allAtOnce = decodeMqttPackets(stream);
  assert.equal(allAtOnce.packets.length, 3);
  assert.equal(allAtOnce.rest.length, 0);
  assert.equal(allAtOnce.packets[0].topic, 'siae/v1/ROOM1/to-guest');
  assert.equal(allAtOnce.packets[1].topic, 'siae/v1/ROOM2/to-host');
  assert.equal(allAtOnce.packets[2].topic, 'siae/v1/BIG/to-guest');

  // Fragmented chunk-by-chunk
  let rest = new Uint8Array(0);
  const reassembled = [];
  const step = 17;
  for (let i = 0; i < stream.length; i += step) {
    const chunk = stream.subarray(i, Math.min(stream.length, i + step));
    const merged = new Uint8Array(rest.length + chunk.length);
    merged.set(rest, 0);
    merged.set(chunk, rest.length);
    const out = decodeMqttPackets(merged);
    reassembled.push(...out.packets);
    rest = out.rest;
  }
  assert.equal(rest.length, 0);
  assert.equal(reassembled.length, 3);
  assert.equal(dec.decode(reassembled[0].payload), '{"ok":true}');
  assert.equal(dec.decode(reassembled[1].payload), sdpStr);
  assert.equal(dec.decode(reassembled[2].payload), bigStr);

  // --- Protocol room ID & invite URL helpers ---
  for (let i = 0; i < 20; i++) {
    const id = makeRoomId();
    assert.match(id, /^[A-HJ-NP-Z2-9]{6}$/, `unexpected roomId: ${id}`);
    assert.equal(sanitizeRoomId(id), id);
  }
  assert.equal(sanitizeRoomId('ab-cd_12'), 'ABCD12');
  assert.equal(sanitizeRoomId('abc'), null);
  assert.equal(sanitizeRoomId('ABCDEFGHIJKLM'), null);
  assert.equal(sanitizeRoomId(null), null);

  assert.equal(parseInviteFromUrl('?join=ab23cd', ''), 'AB23CD');
  assert.equal(parseInviteFromUrl('', '#join=xy78zz'), 'XY78ZZ');
  assert.equal(parseInviteFromUrl('', '#invite=k9m2p4'), 'K9M2P4');
  assert.equal(parseInviteFromUrl('?foo=bar', '#other=1&invite=q2w3e4'), 'Q2W3E4');
  assert.equal(parseInviteFromUrl('?join=bad', ''), null);

  const plainUrl = buildInviteUrl('ABCDEF', 'https://game.example/play/?foo=1#old');
  assert.equal(plainUrl, 'https://game.example/play/?join=ABCDEF');
  const localUrl = buildInviteUrl('ABCDEF', 'https://game.example/play/?signal=local&other=2#join=ZZZ999');
  assert.equal(localUrl, 'https://game.example/play/?join=ABCDEF&signal=local');

  // --- Memory pair transport ---
  const syncPair = createMemoryPair('MEM123');
  assert.equal(syncPair.host.state, 'waiting');
  assert.equal(syncPair.guest.state, 'connecting');
  assert.ok(syncPair.host.inviteUrl?.includes('join=MEM123'));
  assert.equal(syncPair.guest.inviteUrl, null);

  const states = [];
  syncPair.host.onState((s, reason) => states.push(`host:${s}:${reason ?? ''}`));
  syncPair.guest.onState((s, reason) => states.push(`guest:${s}:${reason ?? ''}`));
  syncPair.connect();
  assert.equal(syncPair.host.state, 'connected');
  assert.equal(syncPair.guest.state, 'connected');
  assert.deepEqual(states, ['host:connected:', 'guest:connected:']);

  const received = [];
  syncPair.guest.onMessage(m => received.push(m.seq));
  for (let i = 0; i < 20; i++) {
    syncPair.host.sendReliable({ type: 'input', seq: i, x: 0, y: 0, fast: false, cancel: false });
  }
  assert.deepEqual(
    received,
    Array.from({ length: 20 }, (_, i) => i),
    'reliable messages must arrive in strict order',
  );

  // Unreliable dropRate (deterministic PRNG)
  const dropPair = createMemoryPair('DROP01', { dropRate: 0.5, seed: 42 });
  dropPair.connect();
  let kept = 0;
  dropPair.guest.onMessage(() => kept++);
  for (let i = 0; i < 200; i++) {
    dropPair.host.sendUnreliable({ type: 'input', seq: i, x: 1, y: 0, fast: false, cancel: false });
  }
  assert.ok(kept > 60 && kept < 140, `expected ~100/200 unreliable packets kept, got ${kept}`);
  dropPair.host.close();
  dropPair.guest.close();

  // dropPeer emits 'disconnected' to the other side
  const dropHostStates = [];
  syncPair.host.onState((s, r) => dropHostStates.push(`${s}:${r ?? ''}`));
  syncPair.dropPeer('guest');
  assert.equal(syncPair.host.state, 'disconnected');
  assert.equal(syncPair.guest.state, 'disconnected');
  assert.equal(dropHostStates[0], 'disconnected:peer-dropped');

  // close() emits 'disconnected' on peer
  const closePair = createMemoryPair('CLOSE1');
  closePair.connect();
  const guestCloseStates = [];
  closePair.guest.onState((s, r) => guestCloseStates.push(`${s}:${r ?? ''}`));
  closePair.host.close();
  assert.equal(closePair.guest.state, 'disconnected');
  assert.equal(guestCloseStates[0], 'disconnected:closed');

  // Latency, reliable ordering under jitter, and RTT measurement
  const latPair = createMemoryPair('LAT001', { latencyMs: 15, jitterMs: 8, seed: 99 });
  const orderedSeqs = [];
  latPair.guest.onMessage(m => orderedSeqs.push(m.seq));
  latPair.connect();
  for (let i = 0; i < 10; i++) {
    latPair.host.sendReliable({ type: 'input', seq: i, x: 0, y: 0, fast: false, cancel: false });
  }
  await sleep(160);
  assert.deepEqual(
    orderedSeqs,
    Array.from({ length: 10 }, (_, i) => i),
    'reliable messages must stay ordered even with latency jitter',
  );
  assert.ok(latPair.host.rttMs >= 10, `expected host rttMs >= 10, got ${latPair.host.rttMs}`);
  assert.ok(latPair.guest.rttMs >= 10, `expected guest rttMs >= 10, got ${latPair.guest.rttMs}`);
  latPair.host.close();
  latPair.guest.close();

  console.log('Passed MQTT signaling codecs, invite helpers, and memory transport.');
}
