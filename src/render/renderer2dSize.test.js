import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createRenderer2D } from './renderer2d.js';
import { createGameState, startMode } from '../game/state.js';
import { buildStone } from '../test/buildStone.js';
import { SHEET } from '../physics/constants.js';

// A 2D context that keeps the one rule that matters here: arc() throws an
// IndexSizeError for a negative radius, as browsers do.
function strictContext() {
  const target = {};
  return new Proxy(target, {
    get(obj, key) {
      if (key === 'arc') {
        return (x, y, radius) => {
          if (radius < 0) throw new RangeError(`IndexSizeError: negative radius ${radius}`);
        };
      }
      if (key in obj) return obj[key];
      return () => ({ addColorStop() {} });
    },
    set(obj, key, value) {
      obj[key] = value;
      return true;
    },
  });
}

describe('edge case: 2D sheet on a short or narrow surface', () => {
  let savedWindow;
  beforeEach(() => {
    savedWindow = globalThis.window;
    globalThis.window = { devicePixelRatio: 1 };
  });
  afterEach(() => {
    globalThis.window = savedWindow;
  });

  for (const [width, height] of [[800, 60], [50, 400], [0, 0]]) {
    it(`draws without throwing at ${width}x${height}`, () => {
      const canvas = { clientWidth: width, clientHeight: height, style: {}, width: 0, height: 0, getContext: () => strictContext() };
      const renderer = createRenderer2D(canvas);
      const state = createGameState();
      startMode(state, 'exhibition');
      state.stones = [
        buildStone({ id: 'red-0', x: 0.2, y: SHEET.TEE_Y, moving: false }),
        buildStone({ id: 'yel-0', team: 'yel', x: 3, y: SHEET.TEE_Y, moving: false, removed: true, inPlay: false }),
      ];
      renderer.resize(width, height);
      renderer.sync(state);
      expect(() => renderer.render()).not.toThrow();
    });
  }
});
