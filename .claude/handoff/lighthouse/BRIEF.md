# The lighthouse: build brief

Build out one map of the couch match, the lighthouse (`light`), until it is polished, detailed and its own place. The idea, the numbers and the places in the code are settled below, so you don't need to playtest to find them or read through the whole project first. Read the files a step names, build it, check it, go on.

![From above, by day, at dusk, at night](plan.png)

These pictures are from a rough sketch that was played by two bots, never by a person. `sketch.patch` is that sketch.

## Ground rules

- Work only in the worktree `.claude/worktrees/arenas`, on branch `arenas`. The main folder has another session's uncommitted work: don't edit there. Don't merge or push until Axel says so.
- `node_modules` in the worktree is a symlink and shows as untracked. Never commit it: add files by name.
- Only the lighthouse. The other maps get their own sessions.
- The project's `CLAUDE.md` holds: **show it, don't explain it.** No text, no tutorial, no new sign on the screen for any of this. Pictures still need names for screen readers.
- It is one island, shared with the solo game and with neighbouring spots. New scenery shows up there too, and that is fine. The new *rule* must not.
- Everything that matters has to fit in the smallest window: x 1467–2013, y 1010–1310. The largest is x 1390–2090, y 970–1350.
- Four commits, one for each part below. **Stop after part 2 and let Axel play it** before going on.

## The idea: the light comes round

The great lens throws one wide beam that goes round the island like the hand of a clock, all turn long. By day it is sunlight caught in the glass, after sunset it is the lamp.

- **Little fish flock into it.** They glitter, pack together and travel along with the light: a feast on the move. It brings food even to water that has been fished out, so it matters most late in a turn.
- **The hammerhead can't stand it.** With its head in the light its eyes squeeze shut and it can't take aim. So it hunts from the dark into the light, or lies in wait where the light is heading.
- **The fish wants to ride it**, but every bite makes it slower, and the light doesn't wait.

Players get it from what they see: fish glitter and gather in the beam, and the hammerhead flinches and shuts its eyes.

## The rule, exactly

| What | Value |
|---|---|
| Where the light comes from (the glass) | x 1762, y 1107 |
| A round | 30 s, so exactly 2 rounds in the 60 s turn |
| Starts and ends pointing | south (`Math.PI / 2`), away from both starting places |
| Goes | south → east → north → west (angle falls with time) |
| Shape | one way only. Half-width `10 + .15 × distance` |
| Up and down | stretched by 1.2 before measuring, as the view is seen at a slant |
| Before the turn starts | stands still, pointing south |

The angle depends on nothing but the seconds played, so it is the same in both turns of a match, whatever anyone does.

```ts
angleAt(t) = Math.PI / 2 - TAU * t / 30
// How deep in the light: 1 in the middle, 0 at the edge, less outside.
lightAt(a, x, y): dx = x - 1762; dy = (y - 1107) * 1.2
  along = dx * cos(a) + dy * sin(a); across = dy * cos(a) - dx * sin(a)
  return along < 0 ? -1 : 1 - |across| / (10 + along * .15)
```

**The hammerhead**
- It is blind while a point on its head is in the light: `x + cos(heading) * 24, y + sin(heading) * 20`.
- Going blind while it aims breaks the aim with `cancelAim()`. It **keeps its bubble**.
- While blind its button does nothing, so pass its steering on with `fast: false`. If it keeps holding, it aims again by itself once the light has gone.
- A lunge already let go of (`warn` or `burst`) runs its course.
- It steers and swims as usual, and its body can still be in the light.

**The little fish**
- A school is drawn in when the light is at most .9 rad short of it or .3 rad past it and it is within 240 px of the glass (stretched distance). Not the gold fish (`visitor`), and not empty schools.
- Drawn in, it swims for a point .1 rad ahead of the middle of the light at `clamp(its distance × .985, 70, 210)`, fast enough to keep up: `pace = min(74, max(20, R × w × 1.25)) / (sp.speed × 1.25)`, where `w = TAU / 30`. Set `leg = 0; rest = 1` so that it doesn't wander off.
- Its fish close up to .35 of their usual places, and it ignores fished-out water, as visitors do.
- It is let go after 20 s, when the light is .6 rad past it, or when it is frightened and .42 rad behind. Then its goal is where it is (`rest .5, pace 1`), and it can't be drawn in again for 15 s.
- What is eaten **in** the light doesn't count towards fishing a place out: skip `overfish`.

**What the numbers gave**, 24 bot turns each. Stay near these:

| | score a turn | bites | lunges | hammerhead blind | fish in the light |
|---|---|---|---|---|---|
| home bay | 33 | 2.5 | 5.8 | – | – |
| coral ring | 33 | 2.5 | 5.8 | – | – |
| lighthouse today | 34 | 2.0 | 5.8 | – | – |
| **with the light**, smallest window | 37 | 2.0 | 5.2 | 7 % | 18 % |
| with the light, 600×330 | 36 | 2.8 | 5.4 | 7 % | 22 % |
| with the light, largest window | 38 | 2.3 | 5.7 | 5 % | 20 % |

About 15 of the 45 or so fish caught in a turn are caught in the light. If you have to tune, the 240 px is the best handle: at 320 the score went to 43, at 200 the light hardly mattered. Already tried and no better: 20 and 24 s a round, a wider beam, clockwise, no blinding, no flocking.

## Start from the sketch

```bash
git apply .claude/handoff/lighthouse/sketch.patch
```

It applies cleanly to 5c69752. With it the whole test suite and `tsc` pass, and the map can be played. It has the right numbers but takes shortcuts. **Replace these; none may be left at the end of part 2:**

| Shortcut in the sketch | What it should be |
|---|---|
| `OPT`, with switches and tuning numbers | plain named constants in `SWEEP`, no switches |
| `SHOWN`, a global the renderer reads | an optional field on `Frame` (`src/painter.ts`) |
| `BEAM` changed and the old beam taken out of the shader | `BEAM`, `beamAt` and the old two-way night beam exactly as in 5c69752; the new light beside it |
| `arenaOf` tests `x === 1740` | `sweep?: true` on `Spot`, set on `light`, passed on by `arenaOf` |
| a module-wide `WeakMap` of lured schools | a class `Sweep` that each `Duel` owns, plus one field on `School` that `Shoals` reads |
| `duel.stat`, `gaze` in `window.two` | gone |
| `landAt` with bare numbers in it | a named place |
| gold sparkles on fish in the light | pale ones: the prize fish already wears gold ones |

Match the style of the code round it: short doc comments that say what a thing is, names in plain words.

## Part 1: the rule, the bot and tests

- `src/sweep.ts` (new): `SWEEP`, `angleAt`, `lightAt`, class `Sweep`. No drawing in it.
- `src/duel.ts`: `beam: number | null` and `blind: boolean`, both readable from outside (`play.mjs` uses them). Set `beam` in the constructor; in `tick`, right after `this.elapsed += dt`, move the light, draw in the schools and work out `blind`. `drift` doesn't add to `elapsed`, so there the light stands still by itself.
- Add to `DuelEvent`: `{ kind: 'dazzled'; x: number; y: number; broke: boolean }`. It comes once when the light reaches its head (not again until it has been out of the light for a second), and also when it presses its button while blind, so that a press always gets an answer.
- `src/shoal.ts`: in `tick`, places closer together for a drawn-in school, and `b.bare` skipped for it, as for `visitor`.
- `src/bot.ts`: in `hunt`, when blind and not lunging, swim **against** the light, a quarter turn from where it points, so that it is over soonest: `steer(clear(h, beam + Math.PI / 2, 40))`. Swimming along with it left the bot blind half the turn. In `feed`, food in the light costs 60 less.
- `tests/sweep.mjs` (new), called from `tests/swim.mjs` next to `testSpots`:
  - only `light` has it; everywhere else `beam` is null and never `blind`
  - the same angle at the same second in both turns; whole rounds to a turn; still during `drift`
  - neither start is in the light at the start
  - it breaks an aim and keeps the bubble; a lunge under way goes on; holding on through it aims again afterwards
  - eating in the light doesn't fish the place out; eating outside it does
  - over 6 bot turns: blind under 15 % of the time, over a fifth of what is caught is caught in the light, over 1 bite a turn
  - no traps (see the rocks in part 3)

## Part 2: what you see of it

**The beam.** Add `sweep?: { a: number; by: number }` to `Frame`, where `by` is how strong it is, 0 to 1. Add `sweep: 'vec4'` to `FRAME` in `src/shaders.ts` and set it in `src/card.ts` next to `beam`: the glass in the view, then cos and sin times `by`. When a frame has a sweep, set the old beam's strength (`lights.z`) to 0. Draw it with a function of its own beside `shone` in `src/shaders-light.ts`, as `beamed` in the sketch does, with the numbers from `SWEEP`, so that **what you see is exactly what the rule uses**.
- Crisp edges, brightest in the middle, and it has to show by day as well as at night. It must also be marked as "not flat" by day, outside the `DARK > 0.` test, or the edges break up: see the end of `lightFragment` in the sketch.
- By day it comes out bluish over the water. Make it a warm, pale gold.
- Over the deep it is weak, as there is nothing there to light up. Give it more haze there.
- A glint on the glass each time it points at the viewer.

**The little fish in it.** Tiny pale twinkles, drawn in `surface` in `draw()` of `src/two.ts`. Use `P.foam`, not gold. With `calmer.matches` (reduced motion) a steady single pixel in place of the twinkle.

**The hammerhead in it.** A new mood `'dazzled'` in `src/gaze.ts` (`Mood` and `tick`): eyes squeezed shut at once, open again about .25 s after the light has gone. Set it in `stir()` in `src/two.ts`. A press while blind gives a small shake of the head. The line it was aiming along goes at once, which it does by itself when the aim is cancelled. Extend `tests/gaze.mjs`.

**From above.** While the frame hops over the island (`seek()` in `src/two.ts`) the beam turns there by day too, whichever spot is going to win: that is how you know the lighthouse. When the frame dives at the lighthouse the beam swings on the same way round and comes to rest pointing south, with no jump. When it dives anywhere else, it fades out in under half a second.

**Sound and rumble of the dazzle.** In `tell()`: `sound.dazzled(pan)`, a short glassy shimmer, and `feel('hunter', 'dazzled')`, both stronger when `broke`. How to add them is under part 4.

➡ **Commit, then stop and show Axel**: `http://localhost:5181/?spot=light#join`.

## Part 3: the place

Wind-beaten rock with turf on it, in place of the bare sand biscuit. The sketch has rough versions of the first four. Redraw them to the standard of `lighthouse()` in `src/landmarks.ts`; the rules for drawing are at the top of `src/kit.ts`, the colours in `src/palette.ts`. Sprites go in `src/light-scenery.ts`, and `setDown` in `src/scene.ts` puts them down.

| What | Where (foot) | Notes |
|---|---|---|
| Ground | x 1650–1870, y 1080–1260 | `landAt` in `src/ground.ts`: rock where `coast < 15 + beachEdge(x, y) * 8`, else grass |
| Keeper's cottage | 1722/1196 | whitewashed, red roof, chimney, lit windows (`lit()`), a lamp of reach 34 |
| Jetty | 1738/1228 | flat, weathered planks, `{ over: -40, noShadow: true }` |
| Red rowing boat | 1757/1252 | `{ rides: 1.3 }`, moored to the jetty |
| Sea rocks | below | solid, foam round them |
| Path | tower door – cottage door – jetty | trodden stones |
| Washing on a line | about 1795/1195 | striped shirts, moves in the wind |
| Lobster pots, coil of rope, oars | by the head of the jetty | |
| Bell buoy | about 1960/1262 | red, `{ rides: 2 }`, not solid |

**The rocks.** `nature.rock(k, w, 'sea')`, each solid through `block(x, y, w * .8, w * .4)`, as `[x, y, w, k]`:

```ts
[1836, 1160, 26, 2], [1832, 1190, 18, 5], [1812, 1217, 20, 7], [1687, 1202, 24, 4], [1682, 1160, 15, 6], [1702, 1134, 20, 8], // Against the shore.
[1902, 1112, 22, 3], [1612, 1098, 20, 1], // Alone in the water.
```

Use these places as they are: they are checked. The first try had rocks 10 to 40 px off the shore, and both animals got stuck behind them for up to 20 s, while every test still passed. So: **a rock touches the shore or stands at least 45 px clear of it and of any other.** The test for it: play 16 bot turns, look every 1.5 s, and count how often an animal has moved less than 6 px since the last look. It was 2 % with these rocks and with none, 4 % with bad ones. Fail above 3 %.

At most 4 lamps are drawn in a frame; the lighthouse has 2 and the cottage makes 3, so add no more. Keep the water at the signs and starts clear: sun 1530/1262, count 1622/1263, last seconds 1925/1160, fish 1900/1060, hammerhead 1510/1130, and the solo start at 1668/1262.

## Part 4: life and sound

Small things you keep noticing. Each reacts to something where it can.

- **Gulls**, three or four: on the rock at 1902/1112, on the cottage roof, one circling the tower. When the hammerhead bonks into something they all fly up, and come back after about 6 s.
- **A seal** asleep on the rock at 1612/1098. It lifts its head and squints when the light passes over, and slips into the water when the hammerhead comes within 60 px.
- **The keeper**, a few pixels tall, comes out on the gallery at dusk. **A cat** sits in the cottage window and follows the nearest fish with its head.
- **Smoke** from the chimney, leaning with the wind.
- What only moves can be scenery with `moving(frames, rate)`; the number of frames must be a power of two. What reacts belongs to the match: a file of its own with `tick` and `draw`, called from `stir()` and `draw()` in `src/two.ts`, only at this spot. None of it touches the rules or takes random numbers from the `Duel`.
- With reduced motion they sit still.

Four sounds, quieter than the bites and the music:

| Sound | When |
|---|---|
| `dazzled` | the light reaches the hammerhead (part 2) |
| `foghorn` | once, as `env.dark` first rises above 0, about 14 s before the end |
| `gulls` | now and then by day, and when they fly up |
| `bell` | the buoy, faint and to the right, every 9 s or so |

Make them with a script like `tools/sounds/bonk.mjs` (needs ffmpeg). Each needs a name in `Heard`, a line in `TAKES` and a method, all in `src/sound.ts`; the mp3 in `public/sounds`; a line in `CREDITS.md` there; and a call in `everything` in `tests/sound.mjs`. Together under 120 KB: the first takes use 660 KB of the 1100 KB the test allows. The rumble goes in `FEELS` in `src/rumble.ts`; a test checks that no two feel alike.

## Part 5: polish, together with Axel

Look at every second of a turn by day, at dusk and at night, in the smallest and the largest window, and fix what looks cheap. The south side is used least (about 10 % of the time): the jetty, the boat and the pots should make it worth looking at, but it needs no rule of its own.

## Checking

```bash
npx tsc --noEmit
```
```bash
npm test
```
```bash
node .claude/handoff/lighthouse/play.mjs 24 light 600 330
```
```bash
node .claude/handoff/lighthouse/shot.mjs /tmp/light light 46,41,30,17,12,8
```

- `npm test` takes a bit over a minute. `play.mjs` lets two bots play and prints the numbers of the table above. `shot.mjs` plays the real page in a hidden Chrome and saves pictures; add a width and height at the end for other windows.
- A server for this worktree may already run on port 5181 (5180 is the main folder). Use it and don't stop it.
- To play: `http://localhost:5181/?spot=light#join`, then Space, D, W starts against the bot, and Esc skips the film.

## Done means

- `npm test` and `tsc` pass, with `tests/spots.mjs` unchanged and `tests/sweep.mjs` added.
- `play.mjs` stays within about 4 of a score of 36, over 1.5 bites and under 10 % blind, at 545×300, 600×330 and 700×380.
- Played as the fish and as the hammerhead against the bot, through dusk to the end.
- Looked at by day, at dusk, at night and from above, in the smallest and the largest window.
- The solo game by the lighthouse, and matches at the lagoon and the home bay, look right: there the old, slow two-way beam shows after dark as before, and nothing flocks or squints.
- No text was added to the screen.
- Say plainly what you could not check. Whether it is fun is for Axel to say.
