import { PHYSICS, SHEET } from './constants.js';

export function distToTee(stone) {
  return Math.hypot(stone.x, stone.y - SHEET.TEE_Y);
}

// A stone counts when any part of it is over the house, so its edge rather
// than its center decides.
export function isInHouse(stone) {
  return distToTee(stone) <= SHEET.HOUSE_RADIUS + (stone.radius ?? PHYSICS.STONE_RADIUS);
}

export function isInPlay(stone) {
  if (!stone || stone.removed) {
    return false;
  }

  // Same limits enforceSheetBounds uses: a stone still touching the back line
  // is in play, so a stone biting the back of the house counts.
  const radius = stone.radius ?? PHYSICS.STONE_RADIUS;
  return stone.y >= SHEET.HOG_LINE_Y && stone.y <= SHEET.BACK_LINE_Y + radius;
}

export function calcScore(stones) {
  const inPlay = stones.filter(isInPlay);
  const inHouse = inPlay.filter(isInHouse);

  if (inHouse.length === 0) {
    return { team: null, points: 0 };
  }

  const sorted = [...inHouse].sort((a, b) => distToTee(a) - distToTee(b));
  const leadingTeam = sorted[0].team;
  const opponentBest = sorted.find((stone) => stone.team !== leadingTeam);
  const threshold = opponentBest ? distToTee(opponentBest) : Infinity;
  const points = sorted.filter((stone) => stone.team === leadingTeam && distToTee(stone) < threshold).length;

  if (points === 0) {
    return { team: null, points: 0 };
  }

  return {
    team: leadingTeam,
    points,
  };
}

export { PHYSICS, SHEET };
