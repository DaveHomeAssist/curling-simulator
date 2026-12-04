const deepFreeze = (value) => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value)) {
      deepFreeze(value[key]);
    }
  }
  return value;
};

// World Curling sheet, measured down the sheet from the near hack line
// (y = 0). Line positions are the WCF distances: tee to inside edge of the hog
// line 6.401 m, tee to outside edge of the back line 1.829 m, hack line to tee
// 3.658 m, tee to tee 34.747 m. The delivered stone is released at the near hog
// line and plays to the far house.
const HACK_TO_TEE = 3.658;
const TEE_TO_TEE = 34.747;
const TEE_TO_HOG = 6.401;
const TEE_TO_BACK = 1.829;
const TEE_TO_END = 5.486;

export const SHEET = deepFreeze({
  WIDTH: 4.75,
  // Hack line to the far end board. The 1.829 m of ice behind the near hack is
  // never played on and is not modelled.
  LENGTH: HACK_TO_TEE + TEE_TO_TEE + TEE_TO_END,
  HACK_Y: 0,
  NEAR_BACK_LINE_Y: HACK_TO_TEE - TEE_TO_BACK,
  NEAR_TEE_Y: HACK_TO_TEE,
  NEAR_HOG_LINE_Y: HACK_TO_TEE + TEE_TO_HOG,
  // Far (playing end) hog line, inside edge. A delivered stone must clear it.
  HOG_LINE_Y: HACK_TO_TEE + TEE_TO_TEE - TEE_TO_HOG,
  TEE_Y: HACK_TO_TEE + TEE_TO_TEE,
  BACK_LINE_Y: HACK_TO_TEE + TEE_TO_TEE + TEE_TO_BACK,
  FAR_HACK_Y: HACK_TO_TEE + TEE_TO_TEE + HACK_TO_TEE,
  // WCF ring radii, outside edge: 12 foot (the house), 8 foot, 4 foot, button.
  HOUSE_RADIUS: 1.829,
  EIGHT_FOOT_RADIUS: 1.219,
  FOUR_FOOT_RADIUS: 0.61,
  BUTTON_RADIUS: 0.152,
});

export const PHYSICS = deepFreeze({
  TIME_STEP: 1 / 60,
  MAX_SIM_TIME: 35,
  STONE_RADIUS: 0.145,
  STONE_MASS: 19.96,
  RESTITUTION: 0.92,
  MU_BASE: 0.009,
  MU_VELOCITY_EXPONENT: 0.25,
  CURL_K: 0.0035,
  SWEEP_FRICTION_MULTIPLIER: 0.78,
  SWEEP_CURL_MULTIPLIER: 0.45,
  STOP_SPEED: 0.008,
  STOP_SPIN: 0.01,
  COLLISION_EPSILON: 0.01,
  // Pebble wear: friction increases as ice is worn by stone traffic
  PEBBLE_WEAR_RATE: 0.0003,    // wear per metre of stone travel
  PEBBLE_WEAR_MU_SCALE: 0.25,  // max μ increase at full wear
  PEBBLE_RESET_RESIDUAL: 0.05, // residual wear after between-end re-pebble
});
