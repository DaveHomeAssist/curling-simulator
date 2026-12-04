import { createStone } from '../physics/stone.js';
import { PHYSICS, SHEET } from '../physics/constants.js';

export const RELEASE_SPIN = 2.2;
export const RELEASE_Y = SHEET.HACK_Y + PHYSICS.STONE_RADIUS * 3.2;
export const AIM_TO_RELEASE_X = 0.24;

// Single source for how a delivery leaves the hack. The live throw, the aim
// preview and the AI planner all build their stone here, so the AI plans the
// same shot it throws.
export function createDelivery(aimX, velocity, spin, team, idx) {
  const stone = createStone(aimX * AIM_TO_RELEASE_X, velocity, spin * RELEASE_SPIN, team, idx);
  stone.y = RELEASE_Y;
  stone.vx = 0;
  return stone;
}
