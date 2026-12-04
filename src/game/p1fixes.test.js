import { describe, expect, it } from 'vitest';
import { buildAiTrajectoryRunner } from './loop.js';
import { createDelivery } from './delivery.js';
import { createGameState, releaseShot, updatePreview } from './state.js';
import { stepPhysics } from '../physics/stone.js';
import { resolveChain } from '../physics/collision.js';
import { enforceSheetBounds } from '../physics/bounds.js';
import { simulateTrajectory } from '../physics/trajectory.js';
import { calcScore } from '../physics/scoring.js';
import { evaluateShot } from '../ai/evaluator.js';
import { PHYSICS, SHEET } from '../physics/constants.js';
import { buildStone } from '../test/buildStone.js';

// Mirrors the live travel step in loop.js at its fixed 1/120 s rate.
function runLive(stones, pebbleWear = 0) {
  for (let t = 0; t < 60 && stones.some((s) => s.moving && !s.removed); t += 1 / 120) {
    for (const stone of stones) {
      stepPhysics(stone, 1 / 120, false, pebbleWear);
      enforceSheetBounds(stone);
    }
    resolveChain(stones);
  }
  return stones;
}

describe('P1 fixes', () => {
  it('AI plans the same stone it throws off center', () => {
    const runner = buildAiTrajectoryRunner();
    for (const aimX of [0.5, 1.0, 1.5]) {
      const planned = runner([], aimX, 2.0, 1, 'yel').stones[0];
      const state = createGameState();
      state.aimX = aimX;
      state.spin = 1;
      state.selectedWeight = 'draw';
      state.powerCharge = (2.0 / state.weightPresets.draw.velocity - 0.6) / 0.75;
      const thrown = releaseShot(state, 0);
      const [live] = runLive([thrown]);
      expect(Math.hypot(planned.x - live.x, planned.y - live.y)).toBeLessThan(0.05);
    }
  });

  it('delivery travels on the line from the center hack to the broom', () => {
    const stone = createDelivery(1.2, 2, -1, 'red', 0);
    // Release point and heading both sit on the hack to broom line.
    expect(stone.x / (stone.y - SHEET.HACK_Y)).toBeCloseTo(1.2 / (SHEET.TEE_Y - SHEET.HACK_Y), 9);
    expect(stone.vx / stone.vy).toBeCloseTo(1.2 / (SHEET.TEE_Y - SHEET.HACK_Y), 9);
    expect(Math.hypot(stone.vx, stone.vy)).toBeCloseTo(2, 9);
    expect(stone.omega).toBeLessThan(0);
  });

  it('simulateTrajectory removes a stone knocked past the back line', () => {
    const target = buildStone({ id: 'red-t', team: 'red', x: 0, y: SHEET.TEE_Y, moving: false });
    const shooter = createDelivery(0, 3.8, 1, 'yel', 'peel');
    const result = simulateTrajectory(shooter, [target]);
    const after = result.stones.find((stone) => stone.id === 'red-t');
    expect(after.removed).toBe(true);
    expect(after.inPlay).toBe(false);
  });

  it('AI evaluator credits a takeout', () => {
    const target = buildStone({ id: 'red-t', team: 'red', x: 0, y: SHEET.TEE_Y, moving: false });
    const result = evaluateShot([target], 0, 3.8, 1, 'yel', buildAiTrajectoryRunner());
    expect(result.stonesRemoved).toBe(1);
  });

  it('a stone biting the house scores', () => {
    const biter = buildStone({ team: 'red', x: 0, y: SHEET.TEE_Y + SHEET.HOUSE_RADIUS + 0.1, moving: false });
    expect(calcScore([biter])).toEqual({ team: 'red', points: 1 });
    const clear = buildStone({ team: 'red', x: 0, y: SHEET.TEE_Y + SHEET.HOUSE_RADIUS + PHYSICS.STONE_RADIUS + 0.01, moving: false });
    expect(calcScore([clear])).toEqual({ team: null, points: 0 });
  });

  it('aim preview matches the live throw on worn ice', () => {
    for (const wear of [PHYSICS.PEBBLE_RESET_RESIDUAL, 0.3]) {
      const state = createGameState();
      state.selectedWeight = 'draw';
      state.pebbleWear = wear;
      state.dirtyPreview = true;
      const preview = updatePreview(state);
      const end = preview.at(-1);
      const thrown = releaseShot(state, 0);
      const [live] = runLive([thrown], wear);
      expect(Math.abs(end.y - live.y)).toBeLessThan(0.05);
      expect(Math.abs(end.x - live.x)).toBeLessThan(0.05);
    }
  });
});
