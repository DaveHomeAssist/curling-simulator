import { PHYSICS } from '../physics/constants.js';
import { SHOT_PRESETS } from '../game/shotPresets.js';
import { AIM_LIMIT } from '../game/delivery.js';
import { evaluateShot } from './evaluator.js';

const DIFFICULTY = {
  club: { samples: 20, aimNoise: 0.3, velocityNoise: 0.15 },
  regional: { samples: 28, aimNoise: 0.15, velocityNoise: 0.08 },
  national: { samples: 34, aimNoise: 0.06, velocityNoise: 0.03 },
  olympic: { samples: 40, aimNoise: 0.02, velocityNoise: 0.01 },
};

const WEIGHT_OPTIONS = Object.entries(SHOT_PRESETS).map(([preset, { velocity }]) => ({
  preset, velocity: velocity * 0.9375,
}));

function cloneValue(value) {
  if (typeof structuredClone === 'function') {
    return structuredClone(value);
  }
  return JSON.parse(JSON.stringify(value));
}

function hashString(input) {
  let hash = 2166136261;
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function createRandom(seedString) {
  let state = hashString(seedString) || 1;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 4294967296;
  };
}

function gaussian(random) {
  let u = 0;
  let v = 0;
  while (u === 0) {
    u = random();
  }
  while (v === 0) {
    v = random();
  }
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

function buildSamples(count, min, max) {
  if (count <= 1) {
    return [0];
  }
  const step = (max - min) / (count - 1);
  return Array.from({ length: count }, (_, index) => min + step * index);
}

function normalizeDifficulty(difficulty) {
  return DIFFICULTY[difficulty] ?? DIFFICULTY.regional;
}

function clampAim(aimX) {
  return Math.max(-AIM_LIMIT, Math.min(AIM_LIMIT, aimX));
}

// Difficulty is execution error, as for a human thrower: the AI reads the
// house on a clean grid and picks its best call, then misses that call by a
// seeded amount when it lets go. Searching jittered samples and then throwing
// the winner exactly would hand a weaker AI the luckiest sample instead.
export function applyExecutionNoise(shot, difficulty, random) {
  const config = normalizeDifficulty(difficulty);
  return {
    ...shot,
    aimX: clampAim(shot.aimX + gaussian(random) * config.aimNoise),
    velocity: shot.velocity * (1 + gaussian(random) * config.velocityNoise),
    planned: { aimX: shot.aimX, velocity: shot.velocity },
  };
}

export function wearVelocityScale(pebbleWear = 0) {
  const wear = Math.max(0, Math.min(1, Number.isFinite(pebbleWear) ? pebbleWear : 0));
  const wearBoost = 1 + wear * PHYSICS.PEBBLE_WEAR_MU_SCALE;
  return Math.pow(wearBoost, 1 / (2 + PHYSICS.MU_VELOCITY_EXPONENT));
}

export function findBestShot(stones, team, difficulty, evaluateFn = evaluateShot, pebbleWear = 0) {
  const config = normalizeDifficulty(difficulty);
  const random = createRandom(JSON.stringify({
    stones: cloneValue(stones),
    team,
    difficulty,
  }));
  const aimPositions = buildSamples(config.samples, -AIM_LIMIT, AIM_LIMIT);
  const spinOptions = [-1, 1];
  const wearScale = wearVelocityScale(pebbleWear);

  let best = null;

  for (const aimX of aimPositions) {
    for (const weight of WEIGHT_OPTIONS) {
      for (const spin of spinOptions) {
        const velocity = weight.velocity * wearScale;
        const result = evaluateFn(cloneValue(stones), aimX, velocity, spin, team);
        const candidate = {
          aimX,
          velocity,
          spin,
          expectedScore: result?.value ?? 0,
          shotType: result?.type ?? weight.preset,
          weightPreset: weight.preset,
        };
        if (!best || candidate.expectedScore > best.expectedScore) {
          best = candidate;
        }
      }
    }
  }

  if (!best) {
    return {
      aimX: 0,
      velocity: 0,
      spin: 1,
      expectedScore: 0,
      shotType: 'draw',
    };
  }

  return applyExecutionNoise(best, difficulty, random);
}
