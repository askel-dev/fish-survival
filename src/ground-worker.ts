import { finished } from './ground';

/* Makes tiles of ground ahead of the view, away from the game's own thread. `warmTerrain` in ground.ts orders them. */
const post = postMessage as (message: ArrayBuffer, transfer: Transferable[]) => void;
onmessage = ({ data: [x, y] }: MessageEvent<[number, number]>) => { const made = finished(x, y); post(made, [made]); };
