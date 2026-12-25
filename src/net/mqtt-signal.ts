import type { Role } from './protocol';

export interface SignalEnvelope {
  mid: string;
  from: Role;
  peerId: string;
  kind: 'hello' | 'offer' | 'answer' | 'ice' | 'full';
  data?: unknown;
}

export interface SignalChannel {
  send(payload: SignalEnvelope): void;
  onMessage(fn: (payload: SignalEnvelope) => void): () => void;
  close(): void;
}

export const DEFAULT_MQTT_BROKERS: readonly string[] = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
];

const encoder = new TextEncoder();
const decoder = new TextDecoder();

const PING_INTERVAL_MS = 20_000;
const MAX_QUEUE = 64;

function encodeRemainingLength(length: number): Uint8Array {
  const bytes: number[] = [];
  let x = length;
  do {
    let digit = x % 128;
    x = Math.floor(x / 128);
    if (x > 0) digit |= 0x80;
    bytes.push(digit);
  } while (x > 0);
  return Uint8Array.from(bytes);
}

function encodeUtf8Field(str: string): Uint8Array {
  const raw = encoder.encode(str);
  const out = new Uint8Array(2 + raw.length);
  out[0] = (raw.length >>> 8) & 0xff;
  out[1] = raw.length & 0xff;
  out.set(raw, 2);
  return out;
}

function concatBytes(parts: readonly Uint8Array[]): Uint8Array {
  let total = 0;
  for (const part of parts) total += part.length;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function framePacket(firstByte: number, body: readonly Uint8Array[]): Uint8Array {
  let bodyLen = 0;
  for (const part of body) bodyLen += part.length;
  const rem = encodeRemainingLength(bodyLen);
  const head = new Uint8Array(1 + rem.length);
  head[0] = firstByte;
  head.set(rem, 1);
  return concatBytes([head, ...body]);
}

/** Encodes an MQTT 3.1.1 CONNECT packet (Clean Session, keep-alive 60s). */
export function encodeMqttConnect(clientId: string): Uint8Array {
  const header = new Uint8Array([
    0x00, 0x04, 0x4d, 0x51, 0x54, 0x54, // "MQTT"
    0x04, // Protocol level 4 (3.1.1)
    0x02, // Connect flags: Clean Session
    0x00, 0x3c, // Keep Alive: 60s
  ]);
  return framePacket(0x10, [header, encodeUtf8Field(clientId)]);
}

/** Encodes an MQTT 3.1.1 SUBSCRIBE packet requesting QoS 0. */
export function encodeMqttSubscribe(packetId: number, topic: string): Uint8Array {
  const id = new Uint8Array([(packetId >>> 8) & 0xff, packetId & 0xff]);
  const qos = new Uint8Array([0x00]);
  return framePacket(0x82, [id, encodeUtf8Field(topic), qos]);
}

/** Encodes an MQTT 3.1.1 QoS 0 PUBLISH packet. */
export function encodeMqttPublish(topic: string, payload: Uint8Array): Uint8Array {
  return framePacket(0x30, [encodeUtf8Field(topic), payload]);
}

/** Encodes an MQTT 3.1.1 PINGREQ packet. */
export function encodeMqttPingreq(): Uint8Array {
  return new Uint8Array([0xc0, 0x00]);
}

/** Encodes an MQTT 3.1.1 DISCONNECT packet. */
export function encodeMqttDisconnect(): Uint8Array {
  return new Uint8Array([0xe0, 0x00]);
}

export interface DecodedMqttPacket {
  type: number;
  topic?: string;
  payload?: Uint8Array;
}

/** Decodes as many complete MQTT 3.1.1 packets as available in `buf`. */
export function decodeMqttPackets(buf: Uint8Array): { packets: DecodedMqttPacket[]; rest: Uint8Array } {
  const packets: DecodedMqttPacket[] = [];
  let offset = 0;

  while (offset < buf.length) {
    if (offset + 1 >= buf.length) break;

    const firstByte = buf[offset];
    const type = firstByte >>> 4;

    let multiplier = 1;
    let remLen = 0;
    let pos = offset + 1;
    let incomplete = false;
    let malformed = false;

    while (true) {
      if (pos >= buf.length) {
        incomplete = true;
        break;
      }
      const byte = buf[pos++];
      remLen += (byte & 0x7f) * multiplier;
      if ((byte & 0x80) === 0) break;
      multiplier *= 128;
      if (multiplier > 128 * 128 * 128) {
        malformed = true;
        break;
      }
    }

    if (malformed) {
      return { packets, rest: new Uint8Array(0) };
    }
    if (incomplete || pos + remLen > buf.length) {
      break;
    }

    const bodyEnd = pos + remLen;

    if (type === 3) {
      // PUBLISH
      const qos = (firstByte >>> 1) & 0x03;
      if (pos + 2 <= bodyEnd) {
        const topicLen = (buf[pos] << 8) | buf[pos + 1];
        pos += 2;
        if (pos + topicLen <= bodyEnd) {
          const topic = decoder.decode(buf.subarray(pos, pos + topicLen));
          pos += topicLen;
          if (qos > 0) pos = Math.min(pos + 2, bodyEnd);
          const payload = buf.slice(pos, bodyEnd);
          packets.push({ type, topic, payload });
        }
      }
    } else if (bodyEnd > pos) {
      packets.push({ type, payload: buf.slice(pos, bodyEnd) });
    } else {
      packets.push({ type });
    }

    offset = bodyEnd;
  }

  return { packets, rest: offset === 0 ? buf : buf.slice(offset) };
}

function isEnvelope(value: unknown): value is SignalEnvelope {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.mid === 'string' &&
    (v.from === 'host' || v.from === 'guest') &&
    typeof v.peerId === 'string' &&
    (v.kind === 'hello' || v.kind === 'offer' || v.kind === 'answer' || v.kind === 'ice' || v.kind === 'full')
  );
}

function randomClientId(): string {
  const bytes = new Uint8Array(6);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  let hex = '';
  for (let i = 0; i < bytes.length; i++) hex += bytes[i].toString(16).padStart(2, '0');
  return 'siae_' + hex;
}

interface BrokerLink {
  ws: WebSocket;
  subscribed: boolean;
  rxBuf: Uint8Array;
  queue: Uint8Array[];
  pingTimer: ReturnType<typeof setInterval> | null;
}

/** Creates a redundant pure-TS MQTT 3.1.1 over WSS signaling channel. */
export function createMqttSignal(
  roomId: string,
  role: Role,
  brokers: readonly string[] = DEFAULT_MQTT_BROKERS,
): SignalChannel {
  const listeners = new Set<(payload: SignalEnvelope) => void>();
  let closed = false;

  if (typeof WebSocket === 'undefined' || brokers.length === 0) {
    return {
      send() {},
      onMessage(fn) {
        listeners.add(fn);
        return () => listeners.delete(fn);
      },
      close() {
        closed = true;
        listeners.clear();
      },
    };
  }

  const subTopic = `siae/v1/${roomId}/to-${role}`;
  const pubTopic = `siae/v1/${roomId}/to-${role === 'host' ? 'guest' : 'host'}`;
  const links: BrokerLink[] = [];

  const safeSend = (ws: WebSocket, bytes: Uint8Array) => {
    try {
      if (ws.readyState === WebSocket.OPEN) ws.send(bytes);
    } catch {
      // Ignore individual broker send failures.
    }
  };

  for (const url of brokers) {
    let ws: WebSocket;
    try {
      ws = new WebSocket(url, 'mqtt');
    } catch {
      continue;
    }
    ws.binaryType = 'arraybuffer';

    const link: BrokerLink = {
      ws,
      subscribed: false,
      rxBuf: new Uint8Array(0),
      queue: [],
      pingTimer: null,
    };
    links.push(link);

    const stopPing = () => {
      if (link.pingTimer !== null) {
        clearInterval(link.pingTimer);
        link.pingTimer = null;
      }
    };

    const flushQueue = () => {
      if (!link.subscribed || ws.readyState !== WebSocket.OPEN) return;
      while (link.queue.length > 0) {
        const packet = link.queue.shift()!;
        safeSend(ws, packet);
      }
    };

    ws.addEventListener('open', () => {
      if (closed) {
        try {
          ws.close();
        } catch {}
        return;
      }
      safeSend(ws, encodeMqttConnect(randomClientId()));
      stopPing();
      link.pingTimer = setInterval(() => {
        if (closed || ws.readyState !== WebSocket.OPEN) {
          stopPing();
          return;
        }
        safeSend(ws, encodeMqttPingreq());
      }, PING_INTERVAL_MS);
    });

    ws.addEventListener('message', event => {
      if (closed) return;
      let chunk: Uint8Array;
      if (event.data instanceof ArrayBuffer) {
        chunk = new Uint8Array(event.data);
      } else if (ArrayBuffer.isView(event.data)) {
        chunk = new Uint8Array(event.data.buffer, event.data.byteOffset, event.data.byteLength);
      } else {
        return;
      }

      link.rxBuf = link.rxBuf.length === 0 ? chunk : concatBytes([link.rxBuf, chunk]);
      const decoded = decodeMqttPackets(link.rxBuf);
      link.rxBuf = decoded.rest;

      for (const packet of decoded.packets) {
        if (packet.type === 2) {
          // CONNACK: verify return code 0 (Connection Accepted) when present
          if (packet.payload && packet.payload.length >= 2 && packet.payload[1] !== 0) {
            stopPing();
            try {
              ws.close();
            } catch {}
            return;
          }
          safeSend(ws, encodeMqttSubscribe(1, subTopic));
          link.subscribed = true;
          flushQueue();
        } else if (packet.type === 9) {
          // SUBACK
          link.subscribed = true;
          flushQueue();
        } else if (packet.type === 3 && packet.payload) {
          let parsed: unknown;
          try {
            parsed = JSON.parse(decoder.decode(packet.payload));
          } catch {
            continue;
          }
          if (isEnvelope(parsed) && parsed.from !== role) {
            for (const fn of listeners) fn(parsed);
          }
        }
      }
    });

    ws.addEventListener('error', () => {
      // Fail silently; redundant brokers + BroadcastChannel run in parallel.
    });

    ws.addEventListener('close', () => {
      link.subscribed = false;
      stopPing();
    });
  }

  return {
    send(payload) {
      if (closed) return;
      const bytes = encodeMqttPublish(pubTopic, encoder.encode(JSON.stringify(payload)));
      for (const link of links) {
        if (link.subscribed && link.ws.readyState === WebSocket.OPEN) {
          safeSend(link.ws, bytes);
        } else if (link.ws.readyState === WebSocket.CONNECTING || link.ws.readyState === WebSocket.OPEN) {
          if (link.queue.length >= MAX_QUEUE) link.queue.shift();
          link.queue.push(bytes);
        }
      }
    },
    onMessage(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    close() {
      if (closed) return;
      closed = true;
      for (const link of links) {
        if (link.pingTimer !== null) {
          clearInterval(link.pingTimer);
          link.pingTimer = null;
        }
        link.subscribed = false;
        link.queue.length = 0;
        if (link.ws.readyState === WebSocket.OPEN) {
          safeSend(link.ws, encodeMqttDisconnect());
        }
        try {
          link.ws.close();
        } catch {
          // Ignore close errors.
        }
      }
      listeners.clear();
    },
  };
}
