# Fish Survival

**[Play in your browser](https://askel-dev.github.io/fish-survival/)** · [Start after dark](https://askel-dev.github.io/fish-survival/?hour=22)

[![An orange fish swimming between a coral reef and a lighthouse above two circling sharks](docs/reef.png)](https://askel-dev.github.io/fish-survival/)

You start at 22 cm. Eat enough smaller fish and you can turn the tables on most of the reef. The hammerhead will always be bigger.

## How to play

You’re the orange fish. Your first movement starts the clock. Aim your nose at smaller fish to eat them automatically.

| Action | Keyboard | Mouse or touch |
| --- | --- | --- |
| Swim | WASD or arrow keys | Hold and point or drag |
| Dash | Shift or Space | Tap Dash on touchscreens |
| Restart | R, Space or Enter | Select **Swim again** |

Each dash costs one stamina segment. Hold to sprint, then release to recharge. When a yellow **!** appears, a hunter is lining up a strike. Turn across its path before the warning turns red.

<details>
<summary>See the reef at night</summary>

[![Moonlight on the reef and a beam from the lighthouse](docs/night.png)](https://askel-dev.github.io/fish-survival/?hour=22)

</details>

## Run locally

Fish Survival is a standalone TypeScript game built from Nibblet’s top-down ocean. It runs entirely in the browser. Use Node.js 22.12+ and npm.

```sh
npm ci
npm run dev
```

Open the address Vite prints. Add `?hour=22` to start after dark.

## Inside the game

- `src/main.ts` handles input, resizing, animation timing, the HUD and restarts.
- `src/game.ts` advances the simulation, follows the player and draws the scene.
- `src/player.ts` sets the fish’s appearance, growth, stamina, movement and collision checks.
- `src/hunt.ts` handles bite geometry, pursuit timing, line of sight and attack warnings.
- `src/shoal.ts` controls schools. `src/shark.ts` draws and steers the hammerhead.
- `src/species.ts` holds just the sea creatures’ traits from seed 7. The top-down painters in `fish-above*.ts` animate them at runtime.
- `src/chunks.ts` indexes scenery in 128×128 world pixels. `src/visibility.ts` checks the camera against sprites, shadows, reflections, foam and light separately. Animated scenery supplies all frames so the index can cover every pose.
- `src/ground.ts` caches depth and material in 32×32 tiles. Only pixels copied into the view get painted. The game prepares at most one neighbouring tile of terrain data after each frame so swimmers can still navigate offscreen.
- `map.ts`, `ground.ts` and `scene*.ts` define the coast, depths and scenery. `frame.ts` draws swimmers under the surface. `screen.ts` and `finish.ts` handle WebGL2 and software lighting.

Run `npm test` for the simulation and render checks. Run `npm run build` for strict TypeScript checks and a production build.
