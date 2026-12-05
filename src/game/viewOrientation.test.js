import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { SHEET } from '../physics/constants.js';
import { simulateTrajectory } from '../physics/trajectory.js';
import { createDelivery } from './delivery.js';
import { SHOT_PRESETS } from './shotPresets.js';
import { sheetToScreen2D } from '../render/renderer2d.js';
import { toSceneX } from '../render/renderer3d.js';
import { shouldShowTutorial } from '../render/ui.js';

const metrics = { scale: 10, left: 0, top: 0 };
const readText = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');

describe('2D and 3D views agree on left and right', () => {
  it('puts physics +x (the thrower\'s right) below the center line in the 2D plan view', () => {
    const center = sheetToScreen2D(0, SHEET.TEE_Y, metrics);
    const right = sheetToScreen2D(1, SHEET.TEE_Y, metrics);
    const left = sheetToScreen2D(-1, SHEET.TEE_Y, metrics);
    // Facing screen right (downsheet), the thrower's right hand is screen down.
    expect(right.y).toBeGreaterThan(center.y);
    expect(left.y).toBeLessThan(center.y);
    expect(center.y).toBe((SHEET.WIDTH / 2) * metrics.scale);
    // Downsheet still runs left to right.
    expect(sheetToScreen2D(0, SHEET.TEE_Y + 1, metrics).x).toBeGreaterThan(center.x);
  });

  it('draws an in-turn curl toward the thrower\'s right in both views', () => {
    const sim = simulateTrajectory(createDelivery(0, SHOT_PRESETS.draw.velocity, 1, 'red', 0), []);
    const last = sim.trajectory.at(-1);
    expect(last.x).toBeGreaterThan(0);
    // 2D: lower on screen than the center line.
    expect(sheetToScreen2D(last.x, last.y, metrics).y).toBeGreaterThan(sheetToScreen2D(0, last.y, metrics).y);
    // 3D: negative scene x, which a camera looking downsheet shows on screen right.
    expect(toSceneX(last.x)).toBeLessThan(0);
  });
});

describe('Shot setup copy and first visit tutorial', () => {
  it('drops the pick shot and turn first wording now that setup starts ready to charge', () => {
    const ui = readText('../render/ui.js');
    expect(ui).not.toContain('Choose the shot type and turn before charging.');
    expect(ui).not.toContain('Pick shot and turn, then tap CHARGE.');
  });

  it('holds the tutorial until the 3D intro ends', () => {
    expect(shouldShowTutorial(true, { intro: { active: true } })).toBe(false);
    expect(shouldShowTutorial(true, { intro: { active: false } })).toBe(true);
    expect(shouldShowTutorial(false, { intro: { active: false } })).toBe(false);
    expect(shouldShowTutorial(true, {})).toBe(true);
  });
});
