// Release speeds at the near hog line for the calibrated friction model (m/s).
// At the initial 45% charge (0.9375 of preset) on fresh ice: guard stops about
// 4.4 m short of the far tee, freeze about half a metre short, draw on the tee
// (2.16 m/s, 13.3 s hog to hog). Hit weights keep their old ratio to draw.
export const SHOT_PRESETS = Object.freeze({
  guard: { label: 'Guard', velocity: 2.14 },
  draw: { label: 'Draw', velocity: 2.31 },
  freeze: { label: 'Freeze', velocity: 2.29 },
  control: { label: 'Control', velocity: 2.75 },
  takeout: { label: 'Takeout', velocity: 3.52 },
  peel: { label: 'Peel', velocity: 4.17 },
});
