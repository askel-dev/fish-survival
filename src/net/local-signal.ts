import type { SignalChannel, SignalEnvelope } from './mqtt-signal';
import type { Role } from './protocol';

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

/** Creates a same-origin signaling channel backed by BroadcastChannel. */
export function createLocalSignal(roomId: string, role: Role): SignalChannel {
  const listeners = new Set<(payload: SignalEnvelope) => void>();
  let closed = false;

  if (typeof BroadcastChannel === 'undefined') {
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

  const channel = new BroadcastChannel('siae-signal-v1-' + roomId);

  channel.addEventListener('message', (event: MessageEvent) => {
    if (closed) return;
    if (isEnvelope(event.data) && event.data.from !== role) {
      for (const fn of listeners) fn(event.data);
    }
  });

  return {
    send(payload) {
      if (closed) return;
      try {
        channel.postMessage(payload);
      } catch {
        // Ignore postMessage failures after close.
      }
    },
    onMessage(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    close() {
      if (closed) return;
      closed = true;
      try {
        channel.close();
      } catch {
        // Ignore close errors.
      }
      listeners.clear();
    },
  };
}
