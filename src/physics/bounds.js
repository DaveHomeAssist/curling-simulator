import { PHYSICS, SHEET } from './constants.js';

// A stone leaves play once it is fully over a side line or fully past the
// back line. Shared by the live loop and simulateTrajectory so previews and
// AI planning see the same removals the game applies.
export function enforceSheetBounds(stone) {
  if (!stone || stone.removed) return stone;
  const radius = stone.radius ?? PHYSICS.STONE_RADIUS;
  const outOfSide = Math.abs(stone.x) > SHEET.WIDTH / 2 + radius;
  const behindBack = stone.y > SHEET.BACK_LINE_Y + radius;
  if (outOfSide || behindBack) {
    stone.removed = true;
    stone.inPlay = false;
    stone.moving = false;
    stone.vx = 0;
    stone.vy = 0;
  }
  return stone;
}
