#!/bin/zsh
# bundle.sh <out>: the rules as they are now, in one file the simulations load
cat > /private/tmp/claude-501/s/430474959644/scratchpad/sim-depth/entry-$1.ts <<X
export { Duel, Match, RULES, BITE } from '/Users/axel/Desktop/programming/fish-survival/.claude/worktrees/agent-a61943a6d20efe7b5/src/duel';
export { KINDS, TRY, Swimmer } from '/Users/axel/Desktop/programming/fish-survival/.claude/worktrees/agent-a61943a6d20efe7b5/src/swimmer';
export { covers, laneOf } from '/Users/axel/Desktop/programming/fish-survival/.claude/worktrees/agent-a61943a6d20efe7b5/src/lane';
X
/Users/axel/Desktop/programming/fish-survival/.claude/worktrees/agent-a61943a6d20efe7b5/../../../node_modules/.bin/rolldown /private/tmp/claude-501/s/430474959644/scratchpad/sim-depth/entry-$1.ts --format esm -o /private/tmp/claude-501/s/430474959644/scratchpad/sim-depth/$1.mjs
