import { stepPhysics } from '../physics/stone.js';
import { resolveChain } from '../physics/collision.js';
import { getMovingStone, finalizeTravel, queueAiTurn, releaseShot, stepIntro, syncAiShot, updateCharge, updatePreview } from './state.js';
import { evaluateShot } from '../ai/evaluator.js';
import { buildAiTrajectoryRunner } from '../ai/planner.js';
import { createAiPlanner } from '../ai/aiPlanner.js';
import { applyHogRule, enforceSheetBounds, eventsTouch } from '../physics/bounds.js';
import { PHYSICS, SHEET } from '../physics/constants.js';

const FIXED_DT = 1 / 120;

// A stone is still running until physics stops it (stone.moving), the same
// test the trajectory simulator uses, so a slow creeping stone is never frozen
// early by a per axis speed check.
export function isLive(stone) {
  return Boolean(stone && stone.moving && !stone.removed && stone.inPlay !== false);
}

export { buildAiTrajectoryRunner };

export function createLoop(state, services) {
  const aiRunner = buildAiTrajectoryRunner(() => state.pebbleWear);
  const evaluateAiShot = (stones, aimX, velocity, spin, team) => evaluateShot(stones, aimX, velocity, spin, team, aiRunner);
  const aiPlanner = services.aiPlanner ?? createAiPlanner();
  let aiJob = null;
  let accumulator = 0;
  let lastTime = performance.now();
  let rafId = 0;
  let simulationTime = performance.now();

  function fixedUpdate(dt, now) {
    state.clock = now;
    if (state.intro?.active && !state.modal) {
      stepIntro(state, dt);
    }
    if (state.cameraHoldUntil && now >= state.cameraHoldUntil && state.mode !== 'travel') {
      state.cameraHoldUntil = 0;
      state.cameraMode = state.preferredCameraMode;
    }

    if (state.mode === 'power') {
      updateCharge(state, dt);
    }

    if (state.mode === 'aim' || state.mode === 'charge-ready' || state.mode === 'power') {
      updatePreview(state);
    }

    if (state.mode === 'travel') {
      const movingStone = getMovingStone(state);
      const clutchStone = state.currentTeam === state.hammerTeam && state.shotNumber >= 16;
      let hadMotion = false;

      for (const stone of state.stones) {
        const isSweeping = state.sweeping && stone.id === state.movingStoneId;
        stepPhysics(stone, dt, isSweeping, state.pebbleWear);
        // Accumulate pebble wear from stone travel
        const stoneSpeed = Math.hypot(stone.vx, stone.vy);
        if (stoneSpeed > 0.05) {
          state.pebbleWear = Math.min(1, state.pebbleWear + PHYSICS.PEBBLE_WEAR_RATE * stoneSpeed * dt);
        }
        enforceSheetBounds(stone);
        hadMotion ||= isLive(stone);
      }

      const events = resolveChain(state.stones);
      if (state.lastReleased && eventsTouch(events, state.lastReleased)) {
        state.deliveredTouched = true;
      }
      if (events.length > 0) {
        services.audio?.onCollision(events);
        state.effects.impacts.push(...events.map((event) => ({ ...event, createdAt: now })));
        if (state.preferredCameraMode !== 'free') state.cameraMode = 'broadcast';
        state.cameraHoldUntil = now + 900;
      }

      services.effects?.updateWake(state, dt, now);

      if (state.preferredCameraMode !== 'free' && state.renderer === '3d' && state.rendererReady && now >= state.cameraHoldUntil) {
        if (clutchStone && movingStone && movingStone.y >= SHEET.HOG_LINE_Y + 2) {
          state.cameraMode = 'house';
        } else if (movingStone && movingStone.y >= SHEET.TEE_Y - 3.05) {
          state.cameraMode = 'house';
        } else {
          state.cameraMode = 'follow';
        }
      }

      if (!hadMotion && !state.stones.some(isLive)) {
        const deliveredStone = state.stones.find((stone) => stone.id === state.lastReleased);
        if (applyHogRule(deliveredStone, state.deliveredTouched)) {
          state.stats.hogViolations += 1;
        }
        finalizeTravel(state, now);
        services.audio?.onShotComplete(state);
      }
    } else if (state.ai.enabled && state.currentTeam === 'yel') {
      queueAiTurn(state, now);
      if (state.ai.thinking) {
        // The search starts as soon as the AI starts thinking, so on a worker
        // it overlaps the think pause instead of freezing the frame after it.
        const turnKey = `${state.end}:${state.shotNumber}:${state.ai.thinkUntil}`;
        if (!aiJob || aiJob.turnKey !== turnKey) {
          aiJob?.cancel();
          aiJob = aiPlanner.start({
            stones: state.stones.map((stone) => ({ ...stone })),
            team: 'yel',
            difficulty: state.ai.difficulty,
            pebbleWear: state.pebbleWear,
          });
          aiJob.turnKey = turnKey;
        }
        const shot = now >= state.ai.thinkUntil ? aiJob.take() : null;
        if (shot) {
          aiJob = null;
          syncAiShot(state, shot);
          state.ai.thinking = false;
          services.audio?.onSkipCall('hard');
          releaseShot(state, now);
        }
      }
    } else if (aiJob) {
      aiJob.cancel();
      aiJob = null;
    }

    services.effects?.tick(state, dt, now);
  }

  let lastFrameError = null;

  // One thrown error used to end the game for good: the next frame was only
  // scheduled after a clean frame. The error is logged once per message and
  // the loop carries on.
  function reportFrameError(error) {
    const message = String(error?.message ?? error);
    state.frameErrors = (state.frameErrors ?? 0) + 1;
    if (message !== lastFrameError) {
      lastFrameError = message;
      console.error('Curling frame failed:', error);
    }
  }

  function frame(now) {
    try {
      const delta = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      accumulator += delta;

      while (accumulator >= FIXED_DT) {
        simulationTime += FIXED_DT * 1000;
        fixedUpdate(FIXED_DT, simulationTime);
        accumulator -= FIXED_DT;
      }

      const movingStone = getMovingStone(state);
      services.render?.sync(state, movingStone);
      services.ui?.render(state);
      services.render?.render();
    } catch (error) {
      // Drop the backlog so a failing step does not pile up time to replay.
      accumulator = 0;
      reportFrameError(error);
    }
    rafId = requestAnimationFrame(frame);
  }

  return {
    start() {
      cancelAnimationFrame(rafId);
      lastTime = performance.now();
      rafId = requestAnimationFrame(frame);
    },
    stop() {
      cancelAnimationFrame(rafId);
      rafId = 0;
    },
    dispose() {
      cancelAnimationFrame(rafId);
      rafId = 0;
      aiJob?.cancel();
      aiJob = null;
      aiPlanner.dispose?.();
    },
    step(ms = 16) {
      const steps = Math.max(1, Math.round(ms / (FIXED_DT * 1000)));
      for (let index = 0; index < steps; index += 1) {
        simulationTime += FIXED_DT * 1000;
        fixedUpdate(FIXED_DT, simulationTime);
      }
      const movingStone = getMovingStone(state);
      services.render?.sync(state, movingStone);
      services.ui?.render(state);
      services.render?.render();
    },
    previewShot() {
      const shot = evaluateAiShot(
        state.stones,
        state.aimX,
        state.weightPresets[state.selectedWeight].velocity,
        state.spin,
        state.currentTeam,
      );
      return shot;
    },
  };
}
