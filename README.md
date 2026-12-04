# Curling Simulator

A browser-based Olympic curling game with a real physics model — velocity-dependent friction, pivot-slide curl, sweeping, and stone-on-stone collisions — rendered in 3D (Three.js) with a 2D canvas fallback. Play live at **[davehomeassist.github.io/curling-simulator](https://davehomeassist.github.io/curling-simulator/)**.

## What's here

| Path | What it is |
|---|---|
| `src/physics/` | The sim core — stone dynamics (`stone.js`), trajectory integration (`trajectory.js`), collisions (`collision.js`), scoring (`scoring.js`), and the tunable constants (`constants.js`) |
| `src/game/` | Game state machine (`state.js`), fixed-step loop (`loop.js`), input bindings (`input.js`), and shot-challenge definitions (`challenges.js`) |
| `src/render/` | `renderer3d.js` (Three.js arena, camera rig, ice shader) and `renderer2d.js` (canvas fallback), plus `ui.js` for the HUD/drawers |
| `src/ai/` | AI opponent — shot evaluation (`evaluator.js`) and shot search/planning (`shotSearch.js`) |
| `src/audio/` | Procedural audio — rumble, scrape, impact, and crowd ambience, with an optional sample-based path |
| `scripts/calibrate.py`, `scripts/calibrate_v2.py` | Python scripts used to calibrate the friction/curl model against published curling physics benchmarks |
| `.github/workflows/pages.yml` | Builds with Vite and deploys `dist/` to GitHub Pages on every push to `main` |
| `.github/workflows/curling-check.yml` | Runs the tests and the Pages build on every pull request that touches curling source |
| `docs/PLAYER_GUIDE.md` | How to play — controls, shot types, scoring, game modes |
| `horseshoes.html`, `src/horseshoes/` | Horseshoes, a separate game that shares this repo, its `package.json` and its Pages deploy. The curling page loads none of its code |
| `docs/archive/` | March 2026 planning notes (2D to 3D upgrade path, Claude Code and Codex work split), kept for reference |

## How to run

```
npm install
npm run dev       # local dev server (Vite) at http://localhost:5173
npm run build      # production build to dist/
npm run preview    # preview the production build
npm test           # run the Vitest suite (physics, AI, audio, challenges)
```

## Conventions

- **Units**: the physics engine works in real-world SI units: metres for position and distance, m/s for velocity, on a 4.75 m wide sheet laid out to World Curling distances (`src/physics/constants.js`).
- **Coordinate system**: `y` runs down the sheet from the near hack line (`y = 0`) past the near tee (`3.658`) and the near hog line (`10.059`, where the stone is released), then the far hog line (`32.004`), the far tee line (button, `38.405`) and the far back line (`40.234`) to the far end board (`43.891`). `x` is centered on the sheet (`0`). Hog line to tee is 6.401 m, tee to back line 1.829 m, tee to tee 34.747 m, as on a WCF sheet.
- **Aim**: `aimX` is where the skip holds the broom across the far tee line. The thrower slides out of the center hack straight at the broom and releases at the near hog line, so the stone runs on the hack to broom line until the curl bends it off. A draw curls about 0.9 m, so the broom sits about a metre to one side to put it on the button.
- **Rules applied by the sim**: a delivered stone is removed unless its whole body clears the far hog line, except when it struck another stone in play; a stone touching the back line or the house edge is still in play and counts.
- **Calibration**: friction/curl coefficients were tuned against published curling physics benchmarks (see `VALIDATION_RESEARCH.md` and `src/physics/validation.test.js`) rather than picked arbitrarily.
