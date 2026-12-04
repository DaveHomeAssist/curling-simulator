# Changelog

Grouped by development day. See `git log` for the full commit-level history.

## 2026-12-04 — Audit P2 fixes: real sheet, hog rule, curl, AI worker

- The sheet now uses World Curling distances (tee at 38.405 m from the hack, hog line 6.401 m and back line 1.829 m from the tee). Stones are released at the near hog line, weight presets were recalibrated (default draw reaches the tee, 13.3 s hog to hog) and challenge spots moved onto the real sheet. Saved sessions from the old sheet are not resumed.
- Hog rule: the whole stone must clear the far hog line, unless it struck another stone in play. Applied in the live game and in the AI's simulator.
- Curl turns the velocity across the direction of travel and no longer adds or removes speed.
- AI difficulty is execution error at release: the search runs on a clean grid and the chosen shot is then jittered by difficulty.
- The AI shot search runs in a Web Worker, overlapping the think pause instead of freezing the frame. Falls back inline when workers are unavailable.
- WebGL context loss: the 3D renderer stops drawing while the context is lost, the 2D sheet stands in, and the 3D view resumes on restore.
- New pull request workflow runs tests and the Pages build for curling changes.
- Message list and score table are rewritten only when their content changes.

## 2026-08-26 — Audit remediation: challenge flow, real tournament bracket, CI test gate, session persistence

- Shot Challenge no longer scores/advances an end after its single delivery: the drill, stones, medal, and summary stay on screen, the result chip shows the medal, and a working Try Again (plus Reset) reseeds the drill (audit H-1).
- Tournament is a real 4-team single-elimination bracket: named semifinal vs a bracket opponent, the other semifinal is simulated, winning advances you into the final, losing eliminates you and resolves a champion, and tied matches play an extra end. The bracket card renders the actual bracket state — round, wins, eliminations, champion (audit H-2).
- The Pages deploy workflow now runs `npm test` before the Vite build, so a broken physics/scoring/challenge/mode change can no longer publish green (audit M-1).
- Session persistence (`src/game/persistence.js`): match score, ends, hammer, stones, mode, challenge medals, bracket progress, and audio preference survive reloads, crashes, and mobile tab eviction via localStorage snapshots saved on hide/close and a 5s interval (audit M-2).
- New Vitest coverage for the challenge flow, tournament bracket, and persistence round-trip (13 new tests; 53 total).

## 2026-03-20 — Core build: physics, 3D renderer, mobile shell

- Phase 0–2 build-out: modular physics engine + test harnesses, then the Three.js 3D renderer, camera system, and `main.js` wiring.
- Full mount system: audio manager, effects service, dual (2D/3D) renderer bridge, and a multiplayer stub.
- GitHub Pages deploy workflow added (Vite build + `deploy-pages`).
- v2 physics model shipped: velocity-dependent friction, curl model calibrated against published benchmarks (15/15 validation).
- Renderer hardening: WebGL detection with 2D fallback, error boundary on mount, fixes for blank/init-failure states, diagnostic wrappers to trace 3D init errors.
- `t27` glitch palette theme applied across the app.
- Mobile gameplay shell: sequential shot-setup flow (shot type → turn → charge), touch-friendly menus, fixes for menus covering the screen on small viewports.
- "How to Play" guide added to the settings panel; curling favicon added.
- Full-stack polish pass consolidating the physics stack and fixing 9 outstanding issues.

## 2026-03-21 — Audio, ice shader, presentation polish

- Procedural audio system: rumble/scrape/impact effects plus crowd ambience that swells during travel and clutch moments.
- Custom ice-surface shader: Fresnel reflection, procedural pebble texture, and visible ice wear.
- 3D scenery improvements: house fills, scratches, vignette, and an in-scene scoreboard.
- Arena feedback and match-presentation polish; pebble intensity tuned down (scale 180→80, bump 4x→2x, highlight 0.15→0.06).
- Navigation/control UI polish pass; production-hardening pass.

## 2026-03-22 — Ice texture fix

- Fixed the Voronoi hemisphere pebble pattern on the ice shader.

## 2026-07-06 — Licensing

- Added an explicit all-rights-reserved `LICENSE`.
