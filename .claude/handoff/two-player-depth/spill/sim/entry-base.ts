import { Duel as Base } from '/private/tmp/claude-501/s/932431196098/scratchpad/base/src/duel';
export { KINDS, Swimmer } from '/private/tmp/claude-501/s/932431196098/scratchpad/base/src/swimmer';
export { covers, laneOf } from '/private/tmp/claude-501/s/932431196098/scratchpad/base/src/lane';
export const TRY = {};
/** The game as it is in the project: a belly that empties a fish at a time, and a bite that takes sun. */
export class Duel extends Base { get loose() { return this.fish.belly; } spilled = 0; free = new Set(); }
