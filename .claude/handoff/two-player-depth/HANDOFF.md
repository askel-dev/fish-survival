# Handoff: making the two-player game deeper (23 December 2026)

## Goal
Axel asked for a harsh critique of the two-player mode (`index.html` → `src/two.ts`; solo is not part of this). It got 5/10: look 9, fairness 8, clarity 4, depth 4, rematch 4. Axel's own words: players find it hard to figure out what they're supposed to do, and gameplay still feels shallow.

- **Clarity: done and in the project** (the "one bubble" hammerhead, below).
- **Depth: this handoff.** The open question, promised to Axel, is **what a bite should cost**.

Axel has not yet seen or approved the depth rule. Show it playable, then ask before it goes into the project.

## What is in the project now
Branch `main` at `aa5142d`, nothing committed. Two sets of uncommitted work lie on top of each other:
1. Someone else's: the intro film (`src/film*.ts`), controller support, a benchmark. Don't change or revert it.
2. `one-bubble.patch` (in this folder), applied on Axel's OK. It touches 14 files. Types, build, `npm test` and a played match pass.

One-bubble rules: the hammerhead has 1 bubble, loaded at the start and after a bite, back 12 s after a lunge ends. No opening lock, no feeding. Its button snaps the jaws before the turn. P1 is lime. A bite still costs `BITE = 20` s of sun and puts both animals back at their starts.

Known leftovers: the snapping jaws slightly overlap the hammerhead's A and Space keys at the start; nothing was tried on a real controller; with a 20 s bite the hammerhead is probably too strong (two first-time bots: bites per turn 1.00 → 1.62, turns ended by the jaws 23% → 75%).

## The depth rule the agent built
In the worktree `.claude/worktrees/agent-a61943a6d20efe7b5` (uncommitted, based on `aa5142d`, so on the OLD hammerhead rules). Copied here as `spill.diff` and `spill-test.mjs`.

- What the fish has eaten stays loose in its belly while it goes on eating. After 2.5 s without a meal all of it goes down and is safe ("settled").
- A bite shakes out everything loose: the count drops, those fish are back in the sea and can be eaten again.
- A bite no longer takes sun, resets positions or ends the turn. The hammerhead chews for 1.2 s, as slow as after a miss.
- A dash throws out the last 2 loose fish.
- Shown by: a fat fish that slims at once, rings when it settles, fish flying from the number back into the sea. No text. Pictures in `shots/`.

## What the simulations say
Simple bots, 200 matches a row unless noted, ± is 95%. "Planner" = pauses to digest at 7 loose fish and, as hammerhead, waits for a fat fish. "Masher" = eats the nearest and lunges at once. Full tables in `sim/results.txt`.

| Rule | Planner beats masher | Good dodger (90%) beats poor (40%) | Lead changes (planner v masher) |
|---|---|---|---|
| Old game | 25 ±6% | 57 ±7% | 1.4 |
| Loaded, 6 s refill, 20 s bite | 26 ±6% | 54 ±7% | 1.3 |
| + spill, pause 2.5 s | 56 ±7% | 64 ±7% | 3.5 |
| + spill, pause 2.5 s, dash throws out 2 | 65 ±7% | 53 ±7% | 2.8 |

- **The point of the rule:** planning used to lose to mashing, and now it wins.
- **The pause matters.** With the old gradual digestion and a spill, the planner wins only 39 ±7%.
- **The dash cost is doubtful.** It adds a rule and may cancel the reward for dodging well. My suggestion is to leave it out first.
- **The second turn gets an edge,** because it can win by touching the mark with fish still loose: 61 ±7% between equal planners. If a win counts only settled fish it is 49 ±5% (400 matches). That fix ("held") is only in `sim/game4.mjs`: `if (count - loose > mark) end('won')`. It is NOT in the worktree or `spill.diff`.
- **Don't oversell it.** There is still about one best way to play each side, and reading the opponent is worth nothing measurable (fish 0.2 ±0.9, hammerhead 0.1 ±0.8 fish). The gain is in timing and risk, not in mind games.

## Not known yet
1. **Refill time.** All spill runs used a 6 s refill (or the old feeding rules). The project has 12 s, and after a spill bite there is no reset to give the bubble back. Bites will be rarer than in the table (about 3.5 a turn at 6 s). Compare 6, 8 and 12 s.
2. **A hammerhead that sits on the spilled fish.** The agent's check of this is void: `checks.mjs` ran on a bundle without `d.spilled`, so the "sits" bot played exactly like "rush" (the numbers are identical). The proper run never started. Use `game3.mjs` or `game4.mjs`.
3. **Two bites in a row.** The soonest second bite came 1.8 s after the first. Check that it doesn't feel unfair.
4. Whether people understand the belly without being told. Bots can't answer that.

## Next steps
1. Copy the project folder as it is now (`cp -Rc`, without `.git`, `.claude`, `dist`) to your scratchpad and work there. Don't edit the project yet, and don't start from `main`: it lacks all the uncommitted work.
2. Bring in `spill.diff`. In a dry run `src/round.ts` and `src/swimmer.ts` apply; 4 of 8 hunks in `src/duel.ts` and 1 of 8 in `src/two.ts` need doing by hand. Keep the one-bubble rules (`snap`, `sighted`, no feeding, no opening lock). Add "held". Leave out the dash cost (`SPITS`) at first.
3. Answer unknowns 1 and 2 with short runs, about a minute each. `sim/pool3.sh` and `mpool3.sh` have old scratchpad paths in them; `play3.mjs` explains the rule and bot names.
4. Update `tests/duel.mjs` (it still expects a bite to take sun and to end a turn), add `spill-test.mjs` to `tests/` and to `tests/swim.mjs`. Run types, `npm test` and a build.
5. Play it in the browser on a port of its own. The server on 5180 was already running and isn't ours.
6. Show Axel a playable version with one short recommendation, and ask before putting it into the project.

## Ways of working
- Axel stopped the depth agent after about an hour and a half because it took far too long. Do this directly, no long-running agents, and show something playable early.
- `CLAUDE.md`: show it, don't explain it. As little text on screen as possible.
- Commit or push only when Axel asks.
- To take the one-bubble change out again: `patch -R -p1 < .claude/handoff/two-player-depth/one-bubble.patch` from the project folder (try `--dry-run` first).
- The other worktree, `.claude/worktrees/agent-ada99fe8c3c82a5ef`, is the finished clarity work and is no longer needed. Ask Axel before removing either worktree or this folder.
