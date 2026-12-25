# Sorry I Ate You

**[Play with a friend](https://askel-dev.github.io/fish-survival/)** · [Play alone](https://askel-dev.github.io/fish-survival/one.html) · [Alone after dark](https://askel-dev.github.io/fish-survival/one.html?hour=22) · [Benchmark](https://askel-dev.github.io/fish-survival/bench.html)

[![An orange fish swimming between a coral reef and a lighthouse above two circling sharks](docs/reef.png)](https://askel-dev.github.io/fish-survival/)

Play against a friend or a bot on one computer. One of you is the orange fish and eats as much as it can before the sun sets. The other is the hammerhead, and hungry. Then you swap, and whoever ate the most wins.

## Matches

Press anything on the title and choose **Solo**, **Couch VS** or **Online VS**. Use the arrows or stick and press dash, or click a picture.

In **Couch VS**, press your dash to join, and pick the hammerhead on the left or the orange fish on the right.

- **Bot** — Press W, I or up on your controller, or click the robot on the empty side. Up and down, or a click on the robot, go round the three bots; the bars show how strong each is. Press dash to start.
- **Friend** — Each press your dash again when you’re ready.

In **Online VS**, send a friend the invite link or read them the room code. Online matches are always in the home bay.

A short film opens the match. Hold your dash to skip it.

Then the jaws open on one of seven spots round the island, from the wreck to the lighthouse. You both get your turn there, and a rematch goes somewhere else.

| Action | Left half of the keyboard | Right half | Controller |
| --- | --- | --- | --- |
| Swim | WASD | IJKL | Left stick or D-pad |
| Dash or lunge | Space | Right Shift | A / ✕, right bumper or trigger |
| Back | Q | U | B / ○ |
| Pause | P or Escape | P or Escape | Start |

M turns the sound off and on. If a controller comes loose, the game waits until you plug it in or pick up something else.

As the hammerhead, the right trigger works like a gun’s: a light pull winds up a lunge and shows how far it would go, and squeezing past the edge does it. Ease back to aim again, or let go to cancel. What you feel depends on the controller and browser: plain rumble on most, the triggers too on an Xbox controller, and on a DualSense in Chrome or Edge a waveform in each grip and a trigger that pushes back. The fish’s trigger gets stiffer with every bubble you spend. The hammerhead shakes harder the further you wind it up, and its trigger has a wall that snaps as you break through it. For that, click the shaking controller on the joining screen once and pick yours; the browser remembers it. Its light then has your colour, and beats red with the fish’s heart. To turn what you feel down or off, pause and press Y / △.

Catch five ordinary fish in one spot and the schools scatter and avoid it for the rest of the turn. The hammerhead can swim and lunge right over the coral.

One gold fish at a time swims in, worth five. It is slow to swallow: a dash lets go of it, and a bite knocks it loose. It shies from the hammerhead, who can chase it off or lie in wait by it.

With a button or key, hold to aim and release to attack. The longer you hold, for up to a second, the further the lunge goes, and the outline shows how far. A miss leaves you slow for a while. As the jaws open, push to either side to curl the lunge that way. It is fixed once it goes. Press Back, the left trigger or the left bumper while aiming to cancel, or to bluff. Both players can see the outline. When the ripples start, dash sideways to escape the pull.

## Alone

You start at 22 cm. Eat enough smaller fish and you can turn the tables on most of the reef. Outgrow even the hammerhead and you can eat that too, which wins the run. This is also what opens on a phone.

You’re the orange fish. Your first movement starts the clock. Aim your nose at smaller fish to eat them automatically.

| Action | Keyboard | Mouse or touch | Controller |
| --- | --- | --- | --- |
| Swim | WASD or arrow keys | Hold and point, or put a thumb down anywhere and push | Left stick or D-pad |
| Dash | Space or Shift | The fish button on touchscreens | A / ✕, right bumper or trigger |
| Pause | P or Escape | | Start |
| Restart | R or Enter | Select **Swim again** | Start |
| Back to mode selection | Q or Backspace | Select the arrow | B / ○ |

The game also pauses when you switch away or your controller disconnects.

Each dash bursts one of the four bubbles in your wake. Hold to sprint, then release to recharge. Before a hunter strikes, all the water it can bite in turns into a red mouth with teeth. Be out of it when the teeth are fully grown. Slip across a narrow path or sprint beyond a wide one. Against the hammerhead, dodge sideways up close and sprint away from farther out.

<details>
<summary>See the reef at night</summary>

[![Moonlight on the reef and a beam from the lighthouse](docs/night.png)](https://askel-dev.github.io/fish-survival/one.html?hour=22)

</details>

## Run locally

Sorry I Ate You is a standalone TypeScript game built from Nibblet’s top-down ocean. It runs entirely in the browser. Use Node.js 22.12+ and npm.

```sh
npm ci
npm run dev
```

Open the address Vite prints for the game for two. The game for one is at `/one.html`. Add `?hour=22` to that to start after dark. Open `/bench.html` on any device to measure its average FPS.

## Inside the game

For two (`index.html`):

- `src/two.ts` holds it together: the title, mode selection, joining, two turns, the result, pausing and lost controllers.
- `src/title.ts` is the title’s one big button. The name over it and the two animals are drawn in the reef behind it, which is also that of the joining screen: `src/backdrop.ts`. `src/logo.ts` has the outlines of the name, which `src/name.ts` cuts out in pixels, and `src/shark-large.ts` draws the hammerhead close by. `src/antics.ts` has what the two get up to: the opening, where the fish slips away and the hammerhead hits the glass and then eats the U, and after that one little act after another out of a shuffled deck. An act only says where somebody wants to be, and `src/swims.ts` has them swim there. In a development build, `two.backdrop.perform('bonks')` in the console plays one of them at once. `src/modes.ts` draws the two game choices. `/index.html#modes` opens them directly and `/index.html#join` goes straight to joining.
- `src/seats.ts` keeps the two players’ controls apart, and `src/lobby.ts` is the joining screen.
- `src/bot.ts` steers the computer opponent in both roles.
- `src/duel.ts` has the rules of a turn and a match, and `src/swimmer.ts` moves both animals.
- `src/spots.ts` lists the spots a match can be played at: the middle, where both begin, where the signs lie, and `wide` where land stands in the middle and it takes a bigger view to have as much room. To add one, add it there, and the tests tell whether it is fair. It also needs a line for the announcer in `src/voice`. In a development build, `/?spot=light#join` has every match at the lighthouse.
- `src/sweep.ts` has the rules of the light that goes round the lighthouse during a turn: where it points, which schools swim along in it and when the hammerhead is blinded. `src/lens.ts` turns it while the island is seen from above and makes the fish in it glitter, `src/shaders-light.ts` draws it, and `tools/sounds/dazzle.mjs` makes the noise it blinds with.
- `src/balloon.ts` makes the orange fish a balloon: how round it gets on what it has eaten, and how it whizzes off when a bite lets that out. `src/balloon-art.ts` draws it, with what it has eaten showing through its skin, and `tools/sounds/balloon.mjs` makes its noises.
- `src/prize.ts` brings in the gold fish both are after, and moves it about.
- `src/lane.ts` shows where a lunge will go before it does, and the white water it leaves.
- `src/bonk.ts` has what happens when a lunge hits the shore or the glass the sea ends at, and `src/dazed.ts` draws it, at any size: on the title it is larger.
- `src/film.ts` plays the opening film, which is drawn as it plays: `src/film-shots.ts` says what happens at each second, `src/film-sculpt.ts` models its cast, in a worker while the players join, and `src/film-stage.ts` draws them as an inked comic. `tools/sounds/film.mjs` makes its score. Scrub through it at `/mockups/film.html`. `tools/film.mjs` records it as a video. Where it can’t be drawn, the match opens without it.
- `src/round.ts` shows the players everything during a match, and `src/rivalry.ts` the board between two: the score so far, the crown of whoever leads, and both players’ votes. `src/signs.ts` has the numbers and names both are told in. `src/cast.ts` draws the fish and the hammerhead for both games, and `src/goggle.ts` the fish’s eyes: they follow what it wants to eat, and give away when it is scared or delighted. `src/lips.ts` gives it a mouth in the game for two, but only for the big moments: food, fear, a lunge and a miss.
- `src/rumble.ts` has everything a controller lets its player feel, and plays it on any that rumbles. `src/dualsense.ts` speaks to a DualSense directly (WebHID), for its triggers, its light and, wireless, its grips. `src/phone.ts` plays the same on an Android phone, and `src/knock.ts` tells of running into the reef and scraping along it. `src/touch.ts` keeps how strong it all is. No two of them may feel alike to one player, which the tests measure. Tune them at `/mockups/feel.html`, and let the browser speak to a DualSense there or on the joining screen.
- `src/highlights.ts` keeps the last second of play at hand, and shows the best moment of a couch match once more in slow motion before the score.
- `src/announcer.ts` picks what the announcer says about a play, and `src/quip.ts` cuts the words in pixels, like the title’s.
- `src/sound.ts` plays the sounds and the music. [Who made them and where they are from](public/sounds/CREDITS.md).

For one (`one.html`), and what both share:

- `src/input.ts` turns keyboard, mouse, touch and controller input into one set of controls. `src/stick.ts` is the stick under a thumb, and `src/thumbs.ts` draws it, the dash button and the thumb that shows how to use them.
- `src/main.ts` handles resizing, animation timing, the HUD, pausing and restarts.
- `src/hud.css` lays the UI out in art pixels (`--u`, kept by `src/main.ts`), so its letters are as coarse as the reef. The text is set in Nibblet Line (`fonts/nibblet-line`), which has no accents, dashes or square brackets.
- `src/breath.ts` shows stamina as bubbles in the player’s wake. `src/jaw.ts` draws the jaw that closes a run, and `src/lettering.ts` the big words.
- `src/prompts.ts` draws controller buttons as they look on the make of controller in use, and `src/tips.ts` lays the controls round the fish until they have been used. Keycaps are `kbd` elements with a `data-key`.
- `src/game.ts` advances the simulation, follows the player and draws the scene.
- `src/player.ts` sets the fish’s appearance, growth, stamina, movement and collision checks.
- `src/hunt.ts` handles bite geometry, pursuit timing, line of sight and attack warnings.
- `src/shoal.ts` controls schools. `src/shark.ts` steers the hammerhead, `src/shark-above.ts` draws it and `src/gaze.ts` its eyes.
- `src/species.ts` holds just the sea creatures’ traits from seed 7. The top-down painters in `fish-above*.ts` animate them at runtime.
- `src/chunks.ts` indexes scenery in 128×128 world pixels. `src/visibility.ts` asks it which reflections and lamps are in view.
- `src/ground.ts` caches depth and material in 32×32 tiles. `src/ground-worker.ts` makes the tiles ahead of the view on another thread. A tile that is needed sooner is made on the spot, and comes out the same.
- `map.ts`, `ground.ts` and `scene*.ts` define the coast, depths and scenery, `things.ts` what is set down in it. `sea.ts`, `mist.ts`, `shade.ts` and `noise.ts` make the noise and tables that the shaders draw water, mist and shade from.
- `src/painter.ts` is what the game draws on, and `src/card.ts` the one there is. `src/screen.ts` puts it on the page. It needs WebGL2: where there is none, the page only says so.
- `src/card.ts` records what is drawn and `card-passes.ts` has the graphics card draw it. `card-art.ts` holds sprites and tables, `card-ground.ts` terrain, `card-fish.ts` fish and `card-gl.ts` WebGL helpers. The shaders are in `shaders*.ts`.

Run `npm test` for the simulation and render checks. Run `npm run build` for strict TypeScript checks and a production build. Run `npm run bench` to see how fast it runs on your computer, next to [the others](benchmarks/README.md).
