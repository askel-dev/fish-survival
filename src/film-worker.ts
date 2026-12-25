import { MODELS, type Model } from './film-sculpt';
import type { Mesh } from './film-mesh';

/* Sculpts the cast of the opening film away from the game's own thread, while the players are still joining. Null is the end of it. */
const post = postMessage as (message: [Model, Mesh] | null, transfer?: Transferable[]) => void;
for (const [name, make] of Object.entries(MODELS) as [Model, () => Mesh][]) { const m = make(); post([name, m], [m.corners.buffer, m.faces.buffer]); }
post(null);
close();
