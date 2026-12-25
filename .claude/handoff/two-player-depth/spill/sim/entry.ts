import { Duel as Base } from '/private/tmp/claude-501/s/932431196098/scratchpad/spill/src/duel';
import { KINDS, Swimmer } from '/private/tmp/claude-501/s/932431196098/scratchpad/spill/src/swimmer';
export { covers, laneOf } from '/private/tmp/claude-501/s/932431196098/scratchpad/spill/src/lane';
export { KINDS, Swimmer };
/** The rule as it is in the copy; it only adds up what was spilled, for the bots that go by that. */
export class Duel extends Base {
  spilled = 0; free: Set<unknown> = new Set(); again = 0; biteAt = [];
  tick(dt, a, b) {
    const before = [...(this as any).pile];
    super.tick(dt, a, b);
    for (const e of this.events) {
      if (e.kind === 'spilt') { this.spilled += e.out.length; for (const f of before) this.free.add(f); }
      if (e.kind === 'eat' && this.free.delete((this as any).pile.at(-1))) this.again++;
    }
  }
}
