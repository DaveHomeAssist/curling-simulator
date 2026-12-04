import { simulateTrajectory } from '../physics/trajectory.js';
import { createDelivery } from '../game/delivery.js';
import { evaluateShot } from './evaluator.js';
import { findBestShot } from './shotSearch.js';

export function buildAiTrajectoryRunner(getPebbleWear = () => 0) {
  return (stones, aimX, velocity, spin, team) => {
    const delivered = createDelivery(aimX, velocity, spin, team, 'ai');
    return simulateTrajectory(delivered, stones, { pebbleWear: getPebbleWear() });
  };
}

// The whole AI turn as one pure call on plain data, so it can run in a Web
// Worker or inline and give the same shot either way.
export function planAiShot({ stones, team, difficulty, pebbleWear = 0 }) {
  const runner = buildAiTrajectoryRunner(() => pebbleWear);
  const evaluate = (list, aimX, velocity, spin, side) => evaluateShot(list, aimX, velocity, spin, side, runner);
  return findBestShot(stones, team, difficulty, evaluate, pebbleWear);
}
