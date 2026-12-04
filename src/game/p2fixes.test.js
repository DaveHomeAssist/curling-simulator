import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { PHYSICS, SHEET } from '../physics/constants.js';
import { stepPhysics } from '../physics/stone.js';
import { applyHogRule, clearedHogLine } from '../physics/bounds.js';
import { simulateTrajectory } from '../physics/trajectory.js';
import { calcScore } from '../physics/scoring.js';
import { createDelivery, RELEASE_Y } from './delivery.js';
import { SHOT_PRESETS } from './shotPresets.js';
import { CHALLENGES } from './challenges.js';
import { createGameState, releaseShot, startMode } from './state.js';
import { createLoop } from './loop.js';
import { applyExecutionNoise, findBestShot } from '../ai/shotSearch.js';
import { planAiShot } from '../ai/planner.js';
import { createAiPlanner } from '../ai/aiPlanner.js';
import { watchContextLoss } from '../render/contextLoss.js';
import { setHtmlIfChanged } from '../render/ui.js';
import { sheetLinePositions } from '../render/models/sheet.js';
import { buildStone } from '../test/buildStone.js';

const AI_CHARGE = 0.9375; // default 45% charge, also the AI's weight multiplier

function throwFresh(preset, spin = 1, wear = 0) {
  const stone = createDelivery(0, SHOT_PRESETS[preset].velocity * AI_CHARGE, spin, 'red', 0);
  return simulateTrajectory(stone, [], { dt: 1 / 120, pebbleWear: wear });
}

describe('P2 #5: WCF sheet geometry', () => {
  it('places every line at the World Curling distance', () => {
    expect(SHEET.TEE_Y - SHEET.HOG_LINE_Y).toBeCloseTo(6.401, 3);
    expect(SHEET.BACK_LINE_Y - SHEET.TEE_Y).toBeCloseTo(1.829, 3);
    expect(SHEET.TEE_Y - SHEET.NEAR_TEE_Y).toBeCloseTo(34.747, 3);
    expect(SHEET.HOG_LINE_Y - SHEET.NEAR_HOG_LINE_Y).toBeCloseTo(21.945, 3);
    expect(SHEET.NEAR_TEE_Y - SHEET.HACK_Y).toBeCloseTo(3.658, 3);
    expect(SHEET.LENGTH + SHEET.NEAR_TEE_Y - SHEET.NEAR_BACK_LINE_Y).toBeCloseTo(45.72, 2);
  });

  it('releases at the near hog line and draws to the tee in a real hog to hog time', () => {
    expect(RELEASE_Y + PHYSICS.STONE_RADIUS).toBeCloseTo(SHEET.NEAR_HOG_LINE_Y, 6);
    const run = throwFresh('draw');
    const stone = run.stones[0];
    expect(stone.removed).toBe(false);
    expect(Math.abs(stone.y - SHEET.TEE_Y)).toBeLessThan(0.6);
    const near = run.trajectory.find((p) => p.y >= SHEET.NEAR_HOG_LINE_Y).t;
    const far = run.trajectory.find((p) => p.y >= SHEET.HOG_LINE_Y).t;
    expect(far - near).toBeGreaterThan(12);
    expect(far - near).toBeLessThan(16);
  });

  it('lands default guard weight in the free guard zone, not 15 m short of the house', () => {
    const stone = throwFresh('guard').stones[0];
    expect(stone.removed).toBe(false);
    expect(stone.y - stone.radius).toBeGreaterThanOrEqual(SHEET.HOG_LINE_Y);
    expect(stone.y).toBeLessThan(SHEET.TEE_Y - SHEET.HOUSE_RADIUS);
  });

  it('removes a throw that stops where the old sheet kept it as a guard', () => {
    // On the old sheet a stone resting at y 9.6 cleared the 6.4 m hog line.
    const run = throwFresh('guard');
    const short = buildStone({ y: SHEET.HOG_LINE_Y - 3, moving: false });
    expect(applyHogRule(short, false)).toBe(true);
    expect(run.stones[0].y).toBeGreaterThan(SHEET.HOG_LINE_Y);
  });

  it('draws only the lines the rules use, with no stray lines past the back line', () => {
    const { red, blue } = sheetLinePositions();
    expect(red).toEqual([SHEET.NEAR_HOG_LINE_Y, SHEET.HOG_LINE_Y]);
    for (const y of [...red, ...blue]) expect(y).toBeLessThanOrEqual(SHEET.BACK_LINE_Y);
    expect(blue).toContain(SHEET.TEE_Y);
    expect(blue).toContain(SHEET.BACK_LINE_Y);
  });

  it('keeps every challenge stone and target past the far hog line', () => {
    for (const challenge of CHALLENGES) {
      for (const spot of [challenge.target, ...challenge.setupStones]) {
        expect(spot.y - PHYSICS.STONE_RADIUS, challenge.id).toBeGreaterThan(SHEET.HOG_LINE_Y);
        expect(spot.y, challenge.id).toBeLessThan(SHEET.BACK_LINE_Y);
      }
    }
  });

  it('scores a stone biting the back of the house even with its center past the back line', () => {
    const biter = buildStone({ team: 'red', y: SHEET.BACK_LINE_Y + 0.1, moving: false });
    expect(calcScore([biter])).toEqual({ team: 'red', points: 1 });
  });
});

describe('P2 #6: hog rule needs the whole stone past the line', () => {
  it('removes a stone whose center is past the hog line but whose back edge is not', () => {
    const stone = buildStone({ y: SHEET.HOG_LINE_Y + PHYSICS.STONE_RADIUS / 2, moving: false });
    expect(clearedHogLine(stone)).toBe(false);
    expect(applyHogRule(stone, false)).toBe(true);
    expect(stone.removed).toBe(true);
  });

  it('keeps a stone that is fully past the hog line', () => {
    const stone = buildStone({ y: SHEET.HOG_LINE_Y + PHYSICS.STONE_RADIUS + 0.01, moving: false });
    expect(applyHogRule(stone, false)).toBe(false);
    expect(stone.removed).toBe(false);
  });

  it('keeps a short stone that struck another stone in play', () => {
    const stone = buildStone({ y: SHEET.HOG_LINE_Y - 1, moving: false });
    expect(applyHogRule(stone, true)).toBe(false);
    expect(stone.removed).toBe(false);
  });

  it('applies the rule inside simulateTrajectory so the AI sees a hogged stone as removed', () => {
    const run = simulateTrajectory(createDelivery(0, 1.6, 1, 'yel', 0), [], { dt: 1 / 120 });
    expect(run.stones[0].y).toBeLessThan(SHEET.HOG_LINE_Y);
    expect(run.hogged).toBe(true);
    expect(run.stones[0].removed).toBe(true);
  });

  it('applies the rule in the live game', () => {
    const state = createGameState();
    startMode(state, 'practice');
    state.selectedWeight = 'guard';
    state.powerCharge = 0.08;
    releaseShot(state, 0);
    createLoop(state, {}).step(60000);
    const stone = state.stones[0];
    expect(stone.removed).toBe(true);
    expect(state.stats.hogViolations).toBe(1);
  });
});

describe('P2 #7: curl acts across the direction of travel', () => {
  it('bends a stone sliding sideways instead of speeding it up', () => {
    const stone = buildStone({ x: 0, y: 36, vx: 1.2, vy: 0, omega: 2 });
    const speed0 = Math.hypot(stone.vx, stone.vy);
    let maxSpeed = 0;
    for (let i = 0; i < 120; i += 1) {
      stepPhysics(stone, 1 / 120);
      maxSpeed = Math.max(maxSpeed, Math.hypot(stone.vx, stone.vy));
    }
    expect(maxSpeed).toBeLessThanOrEqual(speed0);
    // Positive spin curls to the right of travel: for +x travel that is -y.
    expect(stone.vy).toBeLessThan(0);
  });

  it('never adds energy: a spinning stone slows exactly like a non spinning one', () => {
    const spinning = buildStone({ y: 12, vy: 2.2, omega: 2.2 });
    const plain = buildStone({ y: 12, vy: 2.2, omega: 0 });
    for (let i = 0; i < 600; i += 1) {
      stepPhysics(spinning, 1 / 120);
      stepPhysics(plain, 1 / 120);
    }
    expect(Math.hypot(spinning.vx, spinning.vy)).toBeCloseTo(Math.hypot(plain.vx, plain.vy), 6);
    expect(spinning.x).toBeGreaterThan(0);
  });

  it('still curls a draw about a metre on the real sheet', () => {
    const curl = Math.abs(throwFresh('draw').stones[0].x);
    expect(curl).toBeGreaterThan(0.5);
    expect(curl).toBeLessThan(1.5);
  });
});

describe('P2 #8: AI difficulty is execution error at release', () => {
  const evaluate = (_, aimX, velocity, spin) => ({ value: -Math.abs(aimX - 0.3) * 100 - Math.abs(velocity - 2.17) * 10 + spin, type: 'draw' });

  it('searches a clean grid and plans the true best grid shot', () => {
    const seen = [];
    const shot = findBestShot([], 'yel', 'club', (s, aimX, velocity, spin, team) => {
      seen.push({ aimX, velocity });
      return evaluate(s, aimX, velocity, spin, team);
    });
    const grid = new Set(seen.map((entry) => entry.aimX.toFixed(6)));
    expect(grid.size).toBe(20);
    expect(grid.has(shot.planned.aimX.toFixed(6))).toBe(true);
    const velocities = new Set(seen.map((entry) => entry.velocity.toFixed(6)));
    expect(velocities.size).toBe(Object.keys(SHOT_PRESETS).length);
  });

  it('misses the planned shot by more at club level than at olympic level', () => {
    let clubMiss = 0;
    let olympicMiss = 0;
    for (let seed = 0; seed < 200; seed += 1) {
      const random = mulberry(seed);
      const random2 = mulberry(seed);
      const base = { aimX: 0.2, velocity: 2.2, spin: 1 };
      const club = applyExecutionNoise(base, 'club', random);
      const olympic = applyExecutionNoise(base, 'olympic', random2);
      clubMiss += Math.abs(club.aimX - base.aimX) + Math.abs(club.velocity - base.velocity);
      olympicMiss += Math.abs(olympic.aimX - base.aimX) + Math.abs(olympic.velocity - base.velocity);
      expect(club.planned).toEqual({ aimX: 0.2, velocity: 2.2 });
    }
    expect(clubMiss).toBeGreaterThan(olympicMiss * 5);
  });
});

describe('P2 #9: AI search runs off the main thread', () => {
  const request = { stones: [], team: 'yel', difficulty: 'club', pebbleWear: 0 };

  it('plans the same shot in a worker payload as inline', () => {
    const viaClone = planAiShot(structuredClone(request));
    const inline = planAiShot(request);
    expect(viaClone).toEqual(inline);
  });

  it('waits for the worker instead of searching on the main thread', () => {
    const posted = [];
    const fakeWorker = { postMessage: (msg) => posted.push(msg), terminate() {} };
    const planner = createAiPlanner({ createWorker: () => fakeWorker });
    const job = planner.start(request);
    expect(posted).toHaveLength(1);
    expect(job.take()).toBeNull();
    const shot = { aimX: 0, velocity: 2.1, spin: 1, weightPreset: 'draw', expectedScore: 1, shotType: 'draw' };
    fakeWorker.onmessage({ data: { id: posted[0].id, shot } });
    expect(job.take()).toEqual(shot);
  });

  it('falls back to an inline search when the worker fails', () => {
    const fakeWorker = { postMessage() {}, terminate() {} };
    const planner = createAiPlanner({ createWorker: () => fakeWorker });
    const job = planner.start(request);
    fakeWorker.onerror({ message: 'boom', preventDefault() {} });
    expect(job.take()).toEqual(planAiShot(request));
  });

  it('keeps the game loop running while the AI thinks and releases once the shot arrives', () => {
    let job = null;
    const shot = { aimX: 0, velocity: 2.1, spin: 1, weightPreset: 'draw', expectedScore: 1, shotType: 'draw' };
    const aiPlanner = {
      start() {
        job = { ready: false, take: () => (job.ready ? shot : null), cancel() {} };
        return job;
      },
    };
    const state = createGameState();
    startMode(state, 'exhibition');
    state.currentTeam = 'yel';
    const loop = createLoop(state, { aiPlanner });
    loop.step(2000);
    expect(state.ai.thinking).toBe(true);
    expect(state.mode).not.toBe('travel');
    job.ready = true;
    loop.step(20);
    expect(state.mode).toBe('travel');
    expect(state.stones.at(-1).team).toBe('yel');
  });
});

describe('P2 #10: WebGL context loss', () => {
  it('asks the browser to restore the context and reports loss until it does', () => {
    const canvas = new EventTarget();
    let restored = 0;
    const watch = watchContextLoss(canvas, { onRestored: () => { restored += 1; } });
    const lost = new Event('webglcontextlost', { cancelable: true });
    canvas.dispatchEvent(lost);
    expect(lost.defaultPrevented).toBe(true);
    expect(watch.isLost()).toBe(true);
    canvas.dispatchEvent(new Event('webglcontextrestored'));
    expect(watch.isLost()).toBe(false);
    expect(restored).toBe(1);
    watch.dispose();
    canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
    expect(watch.isLost()).toBe(false);
  });
});

describe('P2 #11: curling pull requests get checks', () => {
  it('runs tests and the Pages build on pull requests that touch curling source', () => {
    const workflow = readFileSync(new URL('../../.github/workflows/curling-check.yml', import.meta.url), 'utf8');
    expect(workflow).toMatch(/pull_request:/);
    expect(workflow).toMatch(/- 'src\/\*\*'/);
    expect(workflow).toMatch(/- 'index\.html'/);
    expect(workflow).toMatch(/npm test/);
    expect(workflow).toMatch(/vite build --base \/curling-simulator\//);
  });
});

describe('P2 #12: UI markup is written only when it changes', () => {
  it('skips identical innerHTML writes', () => {
    let writes = 0;
    let html = '';
    const element = {
      get innerHTML() { return html; },
      set innerHTML(value) { writes += 1; html = value; },
    };
    expect(setHtmlIfChanged(element, '<p>a</p>')).toBe(true);
    for (let frame = 0; frame < 120; frame += 1) setHtmlIfChanged(element, '<p>a</p>');
    expect(writes).toBe(1);
    setHtmlIfChanged(element, '<p>b</p>');
    expect(writes).toBe(2);
  });
});

function mulberry(seed) {
  let a = seed + 1;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
