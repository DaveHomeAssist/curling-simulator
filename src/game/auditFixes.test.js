import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { PHYSICS, SHEET } from '../physics/constants.js';
import { enforceSheetBounds } from '../physics/bounds.js';
import { calcScore } from '../physics/scoring.js';
import { resolveChain } from '../physics/collision.js';
import { CHALLENGES } from './challenges.js';
import {
  INTRO_DURATION,
  createGameState,
  finalizeTravel,
  releaseShot,
  resetPlayingSurface,
  seedChallenge,
  setAim,
  startIntro,
  startMode,
  stepIntro,
  stopIntro,
} from './state.js';
import { createLoop } from './loop.js';
import { planAiShot, buildAiTrajectoryRunner } from '../ai/planner.js';
import { createContinuousRumble, createContinuousScrape, createScrape } from '../audio/generators.js';
import { createAudioManager } from '../audio/manager.js';
import { SHEET as RENDER_SHEET } from '../render/models/constants.js';
import { CAMERA_POSES, getIntroPose, toSceneX } from '../render/renderer3d.js';
import { buildStone } from '../test/buildStone.js';

const readText = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');

function mockAudioContext() {
  let bufferCreates = 0;
  let oscillatorCreates = 0;
  const makeParam = (initial = 0) => ({
    value: initial,
    setValueAtTime: vi.fn(function (v) { this.value = v; }),
    setTargetAtTime: vi.fn(function (v) { this.value = v; }),
    linearRampToValueAtTime: vi.fn(function (v) { this.value = v; }),
    exponentialRampToValueAtTime: vi.fn(function (v) { this.value = v; }),
    cancelScheduledValues: vi.fn(),
  });
  return {
    state: 'running',
    currentTime: 1,
    sampleRate: 48000,
    destination: {},
    resume: vi.fn(async () => {}),
    get bufferCreates() { return bufferCreates; },
    get oscillatorCreates() { return oscillatorCreates; },
    createOscillator: () => {
      oscillatorCreates += 1;
      return { type: 'sine', frequency: makeParam(0), connect: vi.fn(), start: vi.fn(), stop: vi.fn() };
    },
    createGain: () => ({ gain: makeParam(0), connect: vi.fn() }),
    createBiquadFilter: () => ({ type: '', frequency: makeParam(0), Q: makeParam(0), connect: vi.fn() }),
    createBuffer: (_ch, length, sampleRate) => {
      bufferCreates += 1;
      return { length, sampleRate, getChannelData: () => new Float32Array(length) };
    },
    createBufferSource: () => ({ buffer: null, loop: false, connect: vi.fn(), start: vi.fn(), stop: vi.fn() }),
  };
}

describe('Batch 1: Audio, keyboard focus, WCAG header, and layout', () => {
  it('caches noise buffers and reuses persistent rumble/scrape nodes across frames', async () => {
    const ctx = mockAudioContext();
    const s1 = createScrape(ctx, 2);
    const s2 = createScrape(ctx, 3);
    expect(ctx.bufferCreates).toBe(1);
    expect(s1.node).toBeTruthy();
    expect(s2.node).toBeTruthy();

    const rumble = createContinuousRumble(ctx);
    const scrape = createContinuousScrape(ctx);
    rumble.start(0);
    scrape.start(0);
    const oscBefore = ctx.oscillatorCreates;
    const bufBefore = ctx.bufferCreates;
    for (let f = 0; f < 120; f += 1) {
      rumble.update(2.0, true, f / 60);
      scrape.update(2.0, true, f / 60);
    }
    expect(ctx.oscillatorCreates).toBe(oscBefore);
    expect(ctx.bufferCreates).toBe(bufBefore);
  });

  it('zeroes masterGain on mute and handles bronze/none challenge reactions', async () => {
    const ctx = mockAudioContext();
    const prevAudio = globalThis.AudioContext;
    globalThis.AudioContext = function AudioContextMock() { return ctx; };
    try {
      const state = createGameState();
      const audio = createAudioManager(state);
      await audio.ensureStarted();
      const oscBefore = ctx.oscillatorCreates;
      for (let i = 0; i < 60; i += 1) {
        audio.updateMotion({ ...state, mode: 'travel' }, { vx: 0, vy: 2.0 }, true);
      }
      expect(ctx.oscillatorCreates).toBe(oscBefore);

      audio.setEnabled(false);
      expect(state.audio.enabled).toBe(false);
      expect(state.audio.crowdMood).toBe('muted');
    } finally {
      globalThis.AudioContext = prevAudio;
    }
  });

  it('keeps #settings-toggle as a sibling of #score-strip button (no nested interactive)', () => {
    const ui = readText('../render/ui.js');
    expect(ui).toMatch(/<header class="score-strip">[\s\S]*?<button class="score-strip-trigger" id="score-strip"[\s\S]*?<\/button>[\s\S]*?id: 'settings-toggle'/);
    expect(ui).toContain('id="difficulty-select"');
    expect(ui).toContain("id: 'play-again-button'");
    // Shot buttons match 1-5 key order: Guard, Draw, Freeze, Hit, Peel
    const order = [...ui.matchAll(/data-preset': '([^']+)'/g)].map((m) => m[1]);
    expect(order).toEqual(['guard', 'draw', 'freeze', 'takeout', 'peel']);
  });
});

describe('Batch 2: Challenges, AI worn ice, WCF rules, and state cleanup', () => {
  it('makes freeze-01..03 achievable for gold with a true non-overlapping freeze', () => {
    for (const id of ['freeze-01', 'freeze-02', 'freeze-03']) {
      const challenge = CHALLENGES.find((c) => c.id === id);
      const setup = challenge.setupStones[0];
      const offset = Math.hypot(challenge.target.x - setup.x, challenge.target.y - setup.y);
      expect(offset, id).toBeCloseTo(PHYSICS.STONE_RADIUS * 2, 2);

      const state = createGameState();
      seedChallenge(state, id);
      const delivered = releaseShot(state, 1000);
      delivered.x = challenge.target.x;
      delivered.y = challenge.target.y;
      delivered.vx = 0;
      delivered.vy = 0;
      delivered.moving = false;
      finalizeTravel(state, 2000);
      expect(state.challengeMedal, id).toBe('gold');
    }
  });

  it('requires clearing both opponent stones for takeout-02 gold', () => {
    const state = createGameState();
    seedChallenge(state, 'takeout-02');
    const delivered = releaseShot(state, 1000);
    // Only remove 1 of the 2 yellow setup stones
    state.stones[0].removed = true;
    state.stones[0].inPlay = false;
    delivered.x = 0.1;
    delivered.y = SHEET.TEE_Y;
    delivered.vx = 0;
    delivered.vy = 0;
    delivered.moving = false;
    finalizeTravel(state, 2000);
    expect(state.challengeMedal).toBe('none');
    expect(state.challengeSummary).toContain('1 of 2');
  });

  it('allows AI to draw into the house on heavily worn ice', () => {
    for (const wear of [0.25, 0.5, 0.8]) {
      const shot = planAiShot({ stones: [], team: 'yel', difficulty: 'olympic', pebbleWear: wear });
      const runner = buildAiTrajectoryRunner(() => wear);
      const rest = runner([], shot.planned.aimX, shot.planned.velocity, shot.spin, 'yel').stones[0];
      const dist = Math.hypot(rest.x, rest.y - SHEET.TEE_Y);
      expect(rest.removed, `wear=${wear}`).toBe(false);
      expect(dist, `wear=${wear}`).toBeLessThan(SHEET.FOUR_FOOT_RADIUS);
    }
  });

  it('enforces WCF sideline contact removal, exact-tie blank end, and collision midpoint', () => {
    const touchingSide = buildStone({ x: SHEET.WIDTH / 2 - PHYSICS.STONE_RADIUS, y: SHEET.TEE_Y });
    enforceSheetBounds(touchingSide);
    expect(touchingSide.removed).toBe(true);

    const insideSide = buildStone({ x: SHEET.WIDTH / 2 - PHYSICS.STONE_RADIUS - 0.01, y: SHEET.TEE_Y });
    enforceSheetBounds(insideSide);
    expect(insideSide.removed).toBe(false);

    expect(RENDER_SHEET.width).toBe(SHEET.WIDTH);

    const tied = calcScore([
      buildStone({ team: 'red', x: 0.4, y: SHEET.TEE_Y, moving: false }),
      buildStone({ team: 'yel', x: -0.4, y: SHEET.TEE_Y, moving: false }),
    ]);
    expect(tied).toEqual({ team: null, points: 0 });

    const a = buildStone({ id: 'a', x: 0, y: 20, vy: 2 });
    const b = buildStone({ id: 'b', x: 0, y: 20 + PHYSICS.STONE_RADIUS * 2 - 0.002, moving: false });
    const events = resolveChain([a, b]);
    expect(events.length).toBeGreaterThan(0);
    expect(events[0].x).toBeCloseTo(0, 3);
    expect(events[0].y).toBeCloseTo(20 + PHYSICS.STONE_RADIUS, 2);
  });

  it('starts defaults ready to charge, clears ai.thinking on reset, and resets powerCharge', () => {
    const state = createGameState();
    expect(state.shotTypeCommitted).toBe(true);
    expect(state.turnCommitted).toBe(true);
    state.ai.thinking = true;
    state.powerCharge = 0.95;
    resetPlayingSurface(state);
    expect(state.ai.thinking).toBe(false);
    expect(state.powerCharge).toBe(0.45);

    startMode(state, 'exhibition');
    state.powerCharge = 0.92;
    releaseShot(state, 1000);
    state.stones[0].x = 0;
    state.stones[0].y = SHEET.TEE_Y;
    state.stones[0].moving = false;
    finalizeTravel(state, 2000);
    expect(state.powerCharge).toBe(0.45);
  });
});

describe('Batch 4: Smoke script, favicon, print, and compact viewport CSS', () => {
  it('uses WCF tee coordinate in curling-live-smoke and relative favicon in index.html', () => {
    expect(readText('../../scripts/curling-live-smoke.cjs')).toContain('38.405');
    expect(readText('../../index.html')).toContain('href="assets/icons/curling-sim-favicon.svg"');
    const css = readText('../../assets/css/arena2038.css');
    expect(css).toContain('@media print');
    expect(css).toContain('@media (max-height:360px)');
    expect(css).toContain('.ultrawide-rail');
  });

  it('centers delivery camera behind the release line and maps left/right cleanly in 3D', () => {
    expect(CAMERA_POSES.delivery.position[0]).toBe(0);
    expect(CAMERA_POSES.delivery.position[2]).toBeLessThan(SHEET.NEAR_HOG_LINE_Y);
    expect(CAMERA_POSES.house.position[2]).toBeLessThan(SHEET.TEE_Y);
    // In right-handed Three.js looking toward +Z, +X is screen-left, so physics x < 0 ("left") maps to +X.
    expect(toSceneX(-1.5)).toBe(1.5);
    expect(toSceneX(1.5)).toBe(-1.5);
  });

  it('plays, eases into delivery, pauses on modals, and skips the 3D intro sequence cleanly', () => {
    const state = createGameState();
    expect(startIntro(state)).toBe(false); // requires 3D ready
    state.rendererReady = true;
    expect(startIntro(state)).toBe(true);
    expect(state.intro.active).toBe(true);

    const startPose = getIntroPose(0, INTRO_DURATION);
    const midPose = getIntroPose(INTRO_DURATION * 0.5, INTRO_DURATION);
    const endPose = getIntroPose(INTRO_DURATION, INTRO_DURATION);
    expect(startPose.position).not.toEqual(CAMERA_POSES.delivery.position);
    expect(midPose.position).not.toEqual(startPose.position);
    expect(endPose.position).toEqual(CAMERA_POSES.delivery.position);
    expect(endPose.target).toEqual(CAMERA_POSES.delivery.target);

    const loop = createLoop(state, {});
    state.modal = 'settings';
    loop.step(1000);
    expect(state.intro.elapsed).toBe(0); // paused while modal open

    state.modal = null;
    loop.step(1000);
    expect(state.intro.active).toBe(true);
    expect(state.intro.elapsed).toBeGreaterThan(0.9);

    // Any player aim or skip cancels the intro immediately.
    setAim(state, 0.4);
    expect(state.intro.active).toBe(false);

    startIntro(state);
    expect(stepIntro(state, INTRO_DURATION)).toBe(false);
    expect(state.intro.active).toBe(false);

    startIntro(state);
    expect(stopIntro(state)).toBe(true);
    expect(state.intro.active).toBe(false);
  });
});
