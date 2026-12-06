import { PHYSICS, SHEET } from './constants.js';

// A stone leaves play once it touches a side line/board or is fully past the
// back line (WCF R7). Shared by the live loop and simulateTrajectory so
// previews and AI planning see the same removals the game applies.
export function enforceSheetBounds(stone) {
  if (!stone || stone.removed) return stone;
  const radius = stone.radius ?? PHYSICS.STONE_RADIUS;
  // A stone whose position went non-finite can never stop or leave the sheet
  // by the tests below, which would hold the shot in travel forever.
  const broken = !Number.isFinite(stone.x) || !Number.isFinite(stone.y);
  const outOfSide = Math.abs(stone.x) + radius >= SHEET.WIDTH / 2;
  const behindBack = stone.y > SHEET.BACK_LINE_Y + radius;
  if (broken || outOfSide || behindBack) {
    stone.removed = true;
    stone.inPlay = false;
    stone.moving = false;
    stone.vx = 0;
    stone.vy = 0;
  }
  return stone;
}

// WCF hog rule: a delivered stone that comes to rest without its whole body
// past the inside edge of the far hog line is removed, unless it struck
// another stone in play on the way. Returns true when the stone was removed.
export function clearedHogLine(stone) {
  const radius = stone?.radius ?? PHYSICS.STONE_RADIUS;
  return (stone?.y ?? 0) - radius >= SHEET.HOG_LINE_Y;
}

export function applyHogRule(delivered, touchedAnotherStone = false) {
  if (!delivered || delivered.removed || touchedAnotherStone) return false;
  if (clearedHogLine(delivered)) return false;
  delivered.removed = true;
  delivered.inPlay = false;
  delivered.moving = false;
  delivered.vx = 0;
  delivered.vy = 0;
  return true;
}

export function eventsTouch(events, stoneId) {
  return events.some((event) => event.pair?.includes(stoneId));
}
