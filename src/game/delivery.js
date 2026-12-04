import { createStone } from '../physics/stone.js';
import { PHYSICS, SHEET } from '../physics/constants.js';

export const RELEASE_SPIN = 2.2;
// The stone leaves the hand just before its front edge reaches the near hog
// line, the last point a WCF delivery may be released.
export const RELEASE_Y = SHEET.NEAR_HOG_LINE_Y - PHYSICS.STONE_RADIUS;
// The skip holds the broom at the far tee line. aimX is where the broom sits
// across the sheet, measured from the center line.
export const BROOM_Y = SHEET.TEE_Y;
// Widest broom either side of the center line. The player's aim and the AI's
// shot grid share it, so neither can call a line the other cannot.
export const AIM_LIMIT = SHEET.WIDTH / 2 - PHYSICS.STONE_RADIUS * 1.15;

// The thrower pushes out of the center hack and slides straight at the
// skip's broom, so the stone is released on the hack to broom line and
// travels along it until the curl bends it off. That line, not a sideways
// offset at release, is what lets an in-turn or out-turn draw curl onto the
// button from a broom held about a metre off center.
export function deliveryLine(aimX) {
  const run = BROOM_Y - SHEET.HACK_Y;
  const length = Math.hypot(aimX, run);
  return {
    releaseX: aimX * ((RELEASE_Y - SHEET.HACK_Y) / run),
    ux: aimX / length,
    uy: run / length,
  };
}

// Single source for how a delivery is released. The live throw, the aim
// preview and the AI planner all build their stone here, so the AI plans the
// same shot it throws.
export function createDelivery(aimX, velocity, spin, team, idx) {
  const line = deliveryLine(aimX);
  const stone = createStone(line.releaseX, velocity, spin * RELEASE_SPIN, team, idx);
  stone.y = RELEASE_Y;
  stone.vx = velocity * line.ux;
  stone.vy = velocity * line.uy;
  return stone;
}
