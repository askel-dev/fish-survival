# Fish Survival

**[Play with a friend](https://askel-dev.github.io/fish-survival/)** · [Play alone](https://askel-dev.github.io/fish-survival/one.html) · [Alone after dark](https://askel-dev.github.io/fish-survival/one.html?hour=22)

[![An orange fish swimming between a coral reef and a lighthouse above two circling sharks](docs/reef.png)](https://askel-dev.github.io/fish-survival/)

Two players, one computer. One is the orange fish and eats as much as it can before the sun sets. The other is the hammerhead, and hungry. Then you swap, and whoever ate the most wins.

## Two players

Press your dash to join, pick a side and press it again when you’re ready. Nobody to play with? Press down instead of picking a side.

| Action | Left half of the keyboard | Right half | Controller |
| --- | --- | --- | --- |
| Swim | WASD | Arrow keys | Left stick or D-pad |
| Dash or lunge | Space | Enter | A / ✕, right bumper or trigger |
| Back | Q | Backspace | B / ○ |
| Pause | P or Escape | P or Escape | Start |

M turns the sound off and on. If a controller comes loose, the game waits until you plug it in or pick up something else.

As the hammerhead, squeeze the analog right trigger lightly to aim. Squeeze through the pulse to attack, or ease off to cancel. What you feel depends on the controller and browser: plain rumble on most, the triggers too on an Xbox controller, and on a DualSense in Chrome or Edge a waveform in each grip and a trigger that pushes back. That trigger gets stiffer with every bubble you spend. The hammerhead’s has a wall to break through only while the fish is in the outline. For that, click the shaking controller on the joining screen once and pick yours; the browser remembers it. Its light then has your colour, and beats red with the fish’s heart. To turn what you feel down or off, pause and press Y / △.

With a button or key, hold to aim and release to attack. Press Back, the left trigger or the left bumper while aiming to cancel and keep your bubble. Both players can see the outline. When the ripples start, dash sideways to escape the pull.

## Alone

You start at 22 cm. Eat enough smaller fish and you can turn the tables on most of the reef. Outgrow even the hammerhead and you can eat that too, which wins the run. This is also what opens on a phone.

You’re the orange fish. Your first movement starts the clock. Aim your nose at smaller fish to eat them automatically.

| Action | Keyboard | Mouse or touch | Controller |
| --- | --- | --- | --- |
| Swim | WASD or arrow keys | Hold and point, or put a thumb down anywhere and push | Left stick or D-pad |
| Dash | Space or Shift | The fish button on touchscreens | A / ✕, right bumper or trigger |
| Pause | P or Escape | | Start |
| Restart | R or Enter | Select **Swim again** | Start |
| Back to the start | Q or Backspace | Select the arrow | B / ○ |

The game also pauses when you switch away or your controller disconnects.

Each dash bursts one of the four bubbles in your wake. Hold to sprint, then release to recharge. Ripples pull into a hunter’s jaws before it strikes. Slip across a narrow path or sprint beyond a wide one. Against the hammerhead, dodge sideways up close and sprint away from farther out.

<details>
<summary>See the reef at night</summary>

[![Moonlight on the reef and a beam from the lighthouse](docs/night.png)](https://askel-dev.github.io/fish-survival/one.html?hour=22)

</details>

## Run locally

Fish Survival is a standalone TypeScript game built from Nibblet’s top-down ocean. It runs entirely in the browser. Use Node.js 22.12+ and npm.

```sh
npm ci
npm run dev
```

Open the address Vite prints for the game for two. The game for one is at `/one.html`. Add `?hour=22` to that to start after dark.

## Inside the game

For two (`index.html`):

- `src/two.ts` holds a match together: joining, two turns, the result, pausing and lost controllers.
- `src/seats.ts` keeps the two players’ controls apart, and `src/lobby.ts` is the joining screen.
- `src/duel.ts` has the rules of a turn and a match, and `src/swimmer.ts` moves both animals.
- `src/lane.ts` shows where a lunge will go before it does, and the white water it leaves.
- `src/round.ts` shows the players everything during a match. `src/cast.ts` draws the fish and the hammerhead for both games.
- `src/rumble.ts` has everything a controller lets its player feel, and plays it on any that rumbles. `src/dualsense.ts` speaks to a DualSense directly (WebHID), for its triggers, its light and, wireless, its grips. `src/phone.ts` plays the same on an Android phone, and `src/knock.ts` tells of running into the reef and scraping along it. `src/touch.ts` keeps how strong it all is. No two of them may feel alike to one player, which the tests measure. Tune them at `/mockups/feel.html`, and let the browser speak to a DualSense there or on the joining screen.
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
- `src/shoal.ts` controls schools. `src/shark.ts` steers the hammerhead and `src/shark-above.ts` draws it.
- `src/species.ts` holds just the sea creatures’ traits from seed 7. The top-down painters in `fish-above*.ts` animate them at runtime.
- `src/chunks.ts` indexes scenery in 128×128 world pixels. `src/visibility.ts` asks it which reflections and lamps are in view.
- `src/ground.ts` caches depth and material in 32×32 tiles. `src/ground-worker.ts` makes the tiles ahead of the view on another thread. A tile that is needed sooner is made on the spot, and comes out the same.
- `map.ts`, `ground.ts` and `scene*.ts` define the coast, depths and scenery, `things.ts` what is set down in it. `sea.ts`, `mist.ts`, `shade.ts` and `noise.ts` make the noise and tables that the shaders draw water, mist and shade from.
- `src/painter.ts` is what the game draws on, and `src/card.ts` the one there is. `src/screen.ts` puts it on the page. It needs WebGL2: where there is none, the page only says so.
- `src/card.ts` records what is drawn and `card-passes.ts` has the graphics card draw it. `card-art.ts` holds sprites and tables, `card-ground.ts` terrain, `card-fish.ts` fish and `card-gl.ts` WebGL helpers. The shaders are in `shaders*.ts`.

Run `npm test` for the simulation and render checks. Run `npm run build` for strict TypeScript checks and a production build. Run `npm run bench` to see how fast it runs on your computer, next to [the others](benchmarks/README.md).
