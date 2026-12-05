# Starwake: notes for Claude

Starwake is an original space trading and combat game for the browser (iPad mini
and MacBook, Safari). Read `DESIGN.md` for every decision and
`docs/genre-notes.md` for the design reasoning.

## Working with the owner

- The owner has never programmed. Claude writes all code; the owner tests
  builds and gives feedback on look and feel. Explain things in plain words,
  never ask them to read or run code.
- The game is built in six playable steps (see `DESIGN.md` section 8). Finish
  and polish one step before starting the next, and only start a step when the
  owner asks.

## Originality (non-negotiable)

Starwake is inspired by the classic 1980s space-trading genre but must never
reuse anything specific from an existing game: names, ships, factions,
galaxy algorithms or data, numbers, music, logos, UI layouts, text. Genre
mechanics are fine, done our own way. No source code, manuals or assets from
other games may be added to this repository or consulted.

## Tech

- TypeScript + Three.js + Vite. `npm run dev` to develop, `npm run build` to
  type-check and build into `dist/`.
- `src/sim/` is pure simulation on a fixed 60 Hz step (no drawing code), so
  multiplayer stays possible later. `src/render/` draws; `src/ui/` is the HTML
  HUD and menus; `src/input.ts` maps mouse, keyboard and touch to `Controls`.
- Wireframe look: dark filled meshes hide lines behind them, plus antialiased
  `LineSegments2` edges; glow is an `UnrealBloomPass` with a high threshold so
  only bright lines glow. Keep the planet below the glow threshold.
- Pushing to `main` deploys to GitHub Pages via `.github/workflows/deploy.yml`.
- Check visual changes with headless Chromium screenshots (SwiftShader WebGL),
  at a MacBook size and an iPad mini landscape size (1133x744, touch).
- Combat lives in `src/sim/combat.ts` (pirate behaviour, bolts, damage) with
  tuning numbers in `COMBAT` in `src/config.ts`; effects (tracers, sparks,
  explosions) in `src/render/effects.ts`; radar and gauges in `src/ui/hud.ts`.
- `window.starwake.world` is exposed for automated checks (for example, move
  the player or set `spawnTimer` to 0.1 to make pirates appear at once).
  Headless Chromium runs the game at roughly half speed.
- See "Where we left off" in `DESIGN.md` at the start of a session.
