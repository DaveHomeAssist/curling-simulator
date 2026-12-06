import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createGameState,
  prepareNextEnd,
  releaseShot,
  resetCurrentEnd,
  setAim,
  setPowerCharge,
  setWeightPreset,
  startMode,
} from './state.js';
import { createLoop } from './loop.js';
import { STORAGE_KEY, applySnapshot, buildSnapshot, loadSnapshot, saveSnapshot } from './persistence.js';
import { createAiPlanner } from '../ai/aiPlanner.js';
import { enforceSheetBounds } from '../physics/bounds.js';
import { buildStone } from '../test/buildStone.js';

function fakeStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
    map,
  };
}

function settle(state, loop, limitMs = 120000) {
  let elapsed = 0;
  while (state.mode === 'travel' && elapsed < limitMs) {
    loop.step(1000);
    elapsed += 1000;
  }
}

// Plays every stone of every end with both sides driven by the test, so the
// match reaches game over without the AI.
function playToGameOver(state, loop) {
  state.ai.enabled = false;
  let guard = 0;
  while (state.mode !== 'game-over' && guard < 400) {
    guard += 1;
    setWeightPreset(state, 'draw');
    setAim(state, ((state.shotNumber % 3) - 1) * 0.9);
    setPowerCharge(state, 0.4 + (state.shotNumber % 4) * 0.05);
    releaseShot(state, state.clock ?? 0);
    settle(state, loop);
  }
}

describe('edge case: Reset after the match is over', () => {
  it('does not reopen a finished hot seat game or change its score', () => {
    const state = createGameState();
    const loop = createLoop(state, {});
    startMode(state, 'multiplayer');
    playToGameOver(state, loop);
    expect(state.mode).toBe('game-over');
    const finalScore = { ...state.totalScore };
    const endsPlayed = state.scoreByEnd.red.length;

    resetCurrentEnd(state);

    expect(state.mode).toBe('game-over');
    expect(state.canThrow).toBe(false);
    expect(releaseShot(state, state.clock)).toBeNull();
    expect(state.totalScore).toEqual(finalScore);
    expect(state.scoreByEnd.red.length).toBe(endsPlayed);
  });

  it('does not rerun a finished tournament bracket', () => {
    const state = createGameState();
    const loop = createLoop(state, {});
    startMode(state, 'tournament');
    playToGameOver(state, loop);
    const bracket = structuredClone(state.tournament);

    resetCurrentEnd(state);
    releaseShot(state, state.clock);
    settle(state, loop);

    expect(state.tournament).toEqual(bracket);
  });
});

describe('edge case: Reset in the middle of an end', () => {
  it('restarts the end with full stones for the team without hammer', () => {
    const state = createGameState();
    const loop = createLoop(state, {});
    startMode(state, 'multiplayer');
    for (let shot = 0; shot < 5; shot += 1) {
      setWeightPreset(state, 'draw');
      releaseShot(state, state.clock ?? 0);
      settle(state, loop);
    }
    releaseShot(state, state.clock);
    loop.step(500);
    expect(state.mode).toBe('travel');

    resetCurrentEnd(state);

    expect(state.stones).toEqual([]);
    expect(state.shotNumber).toBe(0);
    expect(state.stonesRemainingByTeam).toEqual({ red: 8, yel: 8 });
    expect(state.currentTeam).toBe(state.hammerTeam === 'red' ? 'yel' : 'red');
    expect(state.sweeping).toBe(false);
  });
});

describe('edge case: tied match after the last end', () => {
  for (const mode of ['exhibition', 'multiplayer']) {
    it(`plays an extra end in ${mode} instead of ending tied`, () => {
      const state = createGameState();
      startMode(state, mode);
      state.end = state.maxEnds;
      state.totalScore = { red: 4, yel: 4 };
      prepareNextEnd(state);
      expect(state.mode).not.toBe('game-over');
      expect(state.end).toBe(11);
      expect(state.maxEnds).toBe(11);
    });
  }
});

describe('edge case: non-finite aim', () => {
  it('ignores a NaN aim instead of throwing a stone that never stops', () => {
    const state = createGameState();
    const loop = createLoop(state, {});
    startMode(state, 'multiplayer');
    setAim(state, 0.5);
    setAim(state, Number.NaN);
    expect(state.aimX).toBe(0.5);
    releaseShot(state, 0);
    settle(state, loop, 90000);
    expect(state.mode).not.toBe('travel');
  });

  it('removes a stone whose position goes non-finite so travel can end', () => {
    const stone = buildStone({ x: Number.NaN, y: 20, vy: 2 });
    enforceSheetBounds(stone);
    expect(stone.removed).toBe(true);
    expect(stone.moving).toBe(false);
  });
});

describe('edge case: corrupt or partial saves', () => {
  it('rejects and clears a save with missing core fields', () => {
    const storage = fakeStorage();
    storage.setItem(STORAGE_KEY, JSON.stringify({ version: 2, gameMode: 'exhibition', stones: [] }));
    expect(loadSnapshot(storage)).toBeNull();
    expect(storage.getItem(STORAGE_KEY)).toBeNull();
  });

  it('rejects a save with an unknown shot weight', () => {
    const storage = fakeStorage();
    const state = createGameState();
    startMode(state, 'exhibition');
    const snapshot = buildSnapshot(state);
    snapshot.selectedWeight = 'hit';
    storage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
    expect(loadSnapshot(storage)).toBeNull();
  });

  it('rejects a save with a stone off the numbers', () => {
    const storage = fakeStorage();
    const state = createGameState();
    startMode(state, 'exhibition');
    const snapshot = buildSnapshot(state);
    snapshot.stones = [{ id: 'red-0', idx: 0, team: 'red', x: null, y: 38, removed: false, inPlay: true }];
    storage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
    expect(loadSnapshot(storage)).toBeNull();
  });

  it('still restores a good save, and a tournament field is optional outside tournaments', () => {
    const storage = fakeStorage();
    const state = createGameState();
    startMode(state, 'exhibition');
    state.end = 3;
    const snapshot = buildSnapshot(state);
    delete snapshot.tournament;
    storage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
    const loaded = loadSnapshot(storage);
    expect(loaded).not.toBeNull();
    const restored = applySnapshot(createGameState(), loaded);
    expect(restored.end).toBe(3);
    expect(() => startMode(restored, 'exhibition')).not.toThrow();
  });

  it('clears the old save when the player switches to hot seat', () => {
    const storage = fakeStorage();
    const state = createGameState();
    startMode(state, 'exhibition');
    state.end = 4;
    expect(saveSnapshot(state, storage)).toBe(true);
    startMode(state, 'multiplayer');
    saveSnapshot(state, storage);
    expect(loadSnapshot(storage)).toBeNull();
  });
});

describe('edge case: one bad frame', () => {
  const realRaf = globalThis.requestAnimationFrame;
  const realCancel = globalThis.cancelAnimationFrame;
  afterEach(() => {
    globalThis.requestAnimationFrame = realRaf;
    globalThis.cancelAnimationFrame = realCancel;
  });

  it('keeps the game loop running after a frame throws', () => {
    const queued = [];
    globalThis.requestAnimationFrame = (callback) => {
      queued.push(callback);
      return queued.length;
    };
    globalThis.cancelAnimationFrame = () => {};
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const state = createGameState();
    let fail = true;
    const loop = createLoop(state, {
      ui: {
        render() {
          if (fail) {
            fail = false;
            throw new Error('bad frame');
          }
        },
      },
    });
    loop.start();
    const first = queued.shift();
    expect(() => first(performance.now() + 16)).not.toThrow();
    expect(queued.length).toBe(1);
    errors.mockRestore();
  });
});

describe('edge case: AI worker that never answers', () => {
  it('falls back to planning inline after the timeout', () => {
    let clock = 0;
    const planner = createAiPlanner({
      createWorker: () => ({ postMessage() {}, terminate() {} }),
      timeoutMs: 5000,
      now: () => clock,
    });
    const job = planner.start({ stones: [], team: 'yel', difficulty: 'club', pebbleWear: 0 });
    expect(job.take()).toBeNull();
    clock = 6000;
    const shot = job.take();
    expect(shot).not.toBeNull();
    expect(Number.isFinite(shot.aimX)).toBe(true);
  });
});
