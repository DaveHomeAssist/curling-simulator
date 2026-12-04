import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { PHYSICS, SHEET } from '../physics/constants.js';
import { simulateTrajectory } from '../physics/trajectory.js';
import { resolveChain } from '../physics/collision.js';
import { AIM_LIMIT, createDelivery } from './delivery.js';
import { SHOT_PRESETS } from './shotPresets.js';
import { PREVIEW_INTERVAL_MS, createGameState, setAim, startMode, updatePreview } from './state.js';
import { isLive } from './loop.js';
import { applySnapshot, buildSnapshot } from './persistence.js';
import { evaluateShot } from '../ai/evaluator.js';
import { planAiShot, buildAiTrajectoryRunner } from '../ai/planner.js';
import { SHEET as RENDER_SHEET, STONE as RENDER_STONE } from '../render/models/constants.js';
import { buildAnnouncement, buildScoreAnnouncement, escapeHtml } from '../render/ui.js';
import { buildStone } from '../test/buildStone.js';

const DRAW_VELOCITY = SHOT_PRESETS.draw.velocity * 0.9375;
const distanceToTee = (stone) => Math.hypot(stone.x, stone.y - SHEET.TEE_Y);
const readSource = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

function drawRest(aimX, spin) {
  const run = simulateTrajectory(createDelivery(aimX, DRAW_VELOCITY, spin, 'red', 0), [], { dt: 1 / 120 });
  return run.stones[0];
}

describe('Aim range: a full curl draw reaches the button', () => {
  it('both turns can draw onto the button from inside the aim range', () => {
    for (const spin of [1, -1]) {
      let best = Infinity;
      for (let aim = -AIM_LIMIT; aim <= AIM_LIMIT; aim += 0.01) {
        best = Math.min(best, distanceToTee(drawRest(aim, spin)));
      }
      expect(best).toBeLessThan(SHEET.BUTTON_RADIUS);
    }
  });

  it('the broom for a button draw sits well inside the range, on the side the stone curls from', () => {
    for (const spin of [1, -1]) {
      let bestAim = 0;
      let best = Infinity;
      for (let aim = -AIM_LIMIT; aim <= AIM_LIMIT; aim += 0.01) {
        const d = distanceToTee(drawRest(aim, spin));
        if (d < best) { best = d; bestAim = aim; }
      }
      expect(Math.sign(bestAim)).toBe(-spin);
      expect(Math.abs(bestAim)).toBeGreaterThan(0.6);
      expect(Math.abs(bestAim)).toBeLessThan(AIM_LIMIT - 0.8);
    }
  });

  it('player aim and the AI grid share one limit', () => {
    const state = createGameState();
    setAim(state, 99);
    expect(state.aimX).toBeCloseTo(AIM_LIMIT, 9);
    setAim(state, -99);
    expect(state.aimX).toBeCloseTo(-AIM_LIMIT, 9);
  });

  it('the AI draws to the button on an empty sheet', () => {
    const runner = buildAiTrajectoryRunner();
    for (const difficulty of ['national', 'olympic']) {
      const shot = planAiShot({ stones: [], team: 'yel', difficulty });
      const planned = runner([], shot.planned.aimX, shot.planned.velocity, shot.spin, 'yel').stones[0];
      expect(Math.abs(shot.planned.aimX)).toBeLessThanOrEqual(AIM_LIMIT);
      expect(distanceToTee(planned)).toBeLessThan(0.25);
    }
  });

  it('the AI prefers a stone closer to the button', () => {
    const runnerAt = (x, y) => () => ({
      releasedStoneId: 'd',
      stones: [{ id: 'd', team: 'yel', x, y, inPlay: true }],
    });
    const near = evaluateShot([], 0, 2, 1, 'yel', runnerAt(0.05, SHEET.TEE_Y));
    const far = evaluateShot([], 0, 2, 1, 'yel', runnerAt(0.5, SHEET.TEE_Y));
    expect(near.value).toBeGreaterThan(far.value);
  });
});

describe('P3 #13: constants come from physics', () => {
  it('render rings and stone size match the physics sheet', () => {
    expect(RENDER_SHEET.houseRadii).toEqual([
      SHEET.BUTTON_RADIUS, SHEET.FOUR_FOOT_RADIUS, SHEET.EIGHT_FOOT_RADIUS, SHEET.HOUSE_RADIUS,
    ]);
    expect(RENDER_STONE.radius).toBe(PHYSICS.STONE_RADIUS);
  });

  it('no copied ring, wear or hog numbers remain in the AI, loop or renderers', () => {
    expect(readSource('../ai/evaluator.js')).not.toMatch(/=\s*(0\.61|1\.22|10)\s*;|<=\s*1\.22/);
    expect(readSource('./loop.js')).not.toMatch(/0\.0003/);
    expect(readSource('../render/renderer2d.js')).not.toMatch(/r:\s*(1\.83|1\.22|0\.61|0\.15)\b/);
    expect(readSource('../render/models/constants.js')).not.toMatch(/0\.1455/);
  });
});

describe('P3 #14: preview is throttled', () => {
  it('skips the sim when inputs are unchanged and waits out the interval when they change', () => {
    const state = createGameState();
    const first = updatePreview(state, 1000);
    state.dirtyPreview = true;
    expect(updatePreview(state, 1001)).toBe(first);
    expect(state.dirtyPreview).toBe(false);

    state.powerCharge = 0.7;
    state.dirtyPreview = true;
    expect(updatePreview(state, 1000 + PREVIEW_INTERVAL_MS / 2)).toBe(first);
    expect(state.dirtyPreview).toBe(true);

    const next = updatePreview(state, 1000 + PREVIEW_INTERVAL_MS + 1);
    expect(next).not.toBe(first);
    expect(next.at(-1).y).toBeGreaterThan(first.at(-1).y);
  });
});

describe('P3 #15: no global AI runner', () => {
  it('evaluateShot ignores globalThis.simulateTrajectory', () => {
    globalThis.simulateTrajectory = () => ({ stones: [] });
    try {
      expect(() => evaluateShot([], 0, 2, 1, 'yel')).toThrow();
    } finally {
      delete globalThis.simulateTrajectory;
    }
    expect(readSource('../main.js')).not.toMatch(/globalThis\.simulateTrajectory/);
  });
});

describe('P3 #16: multiplayer is local hot seat', () => {
  it('has no dead network service and both teams throw from this device', () => {
    expect(readSource('../main.js')).not.toMatch(/BroadcastChannel|sendShot/);
    const state = createGameState();
    expect(state.multiplayer).toEqual({ enabled: false, status: 'offline' });
    startMode(state, 'multiplayer');
    expect(state.multiplayer.status).toBe('hot-seat');
    expect(state.ai.enabled).toBe(false);
  });
});

describe('P3 #17: turn ends on stone.moving', () => {
  it('a slow creeping stone is still live', () => {
    expect(isLive(buildStone({ vx: 0.006, vy: 0.006, moving: true }))).toBe(true);
    expect(isLive(buildStone({ moving: false }))).toBe(false);
    expect(isLive(buildStone({ moving: true, removed: true }))).toBe(false);
  });
});

describe('P3 #18: collisions fire at contact', () => {
  it('stones 5 mm apart do not collide', () => {
    const gap = 0.005;
    const a = buildStone({ id: 'a', y: 20, vy: 1 });
    const b = buildStone({ id: 'b', y: 20 + PHYSICS.STONE_RADIUS * 2 + gap, moving: false });
    expect(resolveChain([a, b])).toEqual([]);
    expect(b.vy).toBe(0);
  });

  it('touching stones still collide', () => {
    const a = buildStone({ id: 'a', y: 20, vy: 1 });
    const b = buildStone({ id: 'b', y: 20 + PHYSICS.STONE_RADIUS * 2 - 0.001, moving: false });
    expect(resolveChain([a, b]).length).toBeGreaterThan(0);
    expect(b.vy).toBeGreaterThan(0);
  });
});

describe('P3 #19 and #20: escaped markup and live announcements', () => {
  it('escapes saved text before it goes into innerHTML', () => {
    expect(escapeHtml('<img src=x onerror="a()">&\'')).toBe('&lt;img src=x onerror=&quot;a()&quot;&gt;&amp;&#39;');
    const ui = readSource('../render/ui.js');
    expect(ui).toMatch(/message-item">\$\{escapeHtml\(message\)\}/);
    expect(ui).toMatch(/tournament-team">\$\{escapeHtml\(name\)\}/);
  });

  it('has polite live regions for results, messages and score', () => {
    const ui = readSource('../render/ui.js');
    expect(ui.match(/aria-live="polite"/g)?.length ?? 0).toBeGreaterThanOrEqual(2);
    const state = createGameState();
    state.resultChip = { title: 'RED SCORES 2', detail: 'End 3' };
    expect(buildAnnouncement(state, true, ['Yellow calls draw.'])).toBe('RED SCORES 2. End 3');
    expect(buildAnnouncement(state, false, ['Yellow calls draw.'])).toBe('Yellow calls draw.');
    state.totalScore = { red: 3, yel: 1 };
    expect(buildScoreAnnouncement(state)).toMatch(/3.*1/);
  });
});

describe('P3 #21: saves keep ice wear', () => {
  it('round trips pebbleWear and treats old saves as fresh ice', () => {
    const state = createGameState();
    startMode(state, 'exhibition');
    state.pebbleWear = 0.42;
    const snapshot = buildSnapshot(state);
    expect(snapshot.pebbleWear).toBe(0.42);

    const restored = createGameState();
    startMode(restored, 'exhibition');
    applySnapshot(restored, JSON.parse(JSON.stringify(snapshot)));
    expect(restored.pebbleWear).toBe(0.42);

    const old = { ...snapshot };
    delete old.pebbleWear;
    const fresh = createGameState();
    startMode(fresh, 'exhibition');
    const before = fresh.pebbleWear;
    applySnapshot(fresh, old);
    expect(fresh.pebbleWear).toBe(before);
  });
});

describe('P3 #23: housekeeping', () => {
  it('ignores output/ and points the README at Horseshoes', () => {
    expect(readSource('../../.gitignore')).toMatch(/^output$/m);
    expect(readSource('../../README.md')).toMatch(/Horseshoes/);
  });
});
