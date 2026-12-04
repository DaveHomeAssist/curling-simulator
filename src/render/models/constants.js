import { PHYSICS, SHEET as PLAYING_SHEET } from '../../physics/constants.js';

// Render dimensions follow the physics sheet so the drawn lines are the lines
// the rules use.
export const SHEET = Object.freeze({
  length: PLAYING_SHEET.LENGTH,
  width: PLAYING_SHEET.WIDTH,
  iceWidth: PLAYING_SHEET.WIDTH,
  hackToTee: PLAYING_SHEET.TEE_Y,
  houseRadii: [
    PLAYING_SHEET.BUTTON_RADIUS,
    PLAYING_SHEET.FOUR_FOOT_RADIUS,
    PLAYING_SHEET.EIGHT_FOOT_RADIUS,
    PLAYING_SHEET.HOUSE_RADIUS,
  ],
  boardHeight: 0.35,
  boardThickness: 0.12,
  boardInset: 0.06,
  centerLineWidth: 0.03,
});

export const STONE = Object.freeze({
  radius: PHYSICS.STONE_RADIUS,
  height: 0.114,
  runningBandRadius: 0.065,
  runningBandInset: 0.013,
  handleRadius: 0.052,
  handleTube: 0.018,
  numberRadius: 0.05,
});

export const COLORS = Object.freeze({
  redStone: 0xb53a35,
  yellowStone: 0xd8b04c,
  ice: 0xe7ecf4,
  iceEdge: 0x248aa0,
  sheetLine: 0x248aa0,
  sheetRed: 0xc93e52,
  sheetBlue: 0x248aa0,
  boardWood: 0x1a1c22,
  boardDark: 0x090a0f,
  arenaDark: 0x526773,
  arenaLight: 0x9bb1bb,
});
