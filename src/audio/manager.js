import {
  createContinuousRumble,
  createContinuousScrape,
  createCrowdAmbient,
  createCrowdReaction,
  createImpact,
} from './generators.js';

function safeConnect(playable, destination) {
  if (playable?.node && typeof playable.node.connect === 'function' && destination) {
    playable.node.connect(destination);
  }
}

export function createAudioManager(state) {
  let audioCtx = null;
  let masterGain = null;
  let crowdAmbient = null;
  let rumbleLoop = null;
  let scrapeLoop = null;
  let initialized = false;

  function syncMasterGain() {
    if (!masterGain) return;
    const target = state.audio.enabled ? state.audio.masterVolume : 0;
    if (masterGain.gain.value !== target) {
      masterGain.gain.value = target;
    }
  }

  function setCrowdMood(level, label = 'idle') {
    crowdAmbient?.setLevel?.(state.audio.enabled ? level * state.audio.masterVolume : 0.0001);
    state.audio.crowdMood = label;
  }

  async function ensureContext() {
    if (audioCtx) return audioCtx;
    const AudioContextRef = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AudioContextRef) return null;
    audioCtx = new AudioContextRef();
    masterGain = audioCtx.createGain();
    masterGain.gain.value = state.audio.enabled ? state.audio.masterVolume : 0;
    masterGain.connect(audioCtx.destination);
    crowdAmbient = createCrowdAmbient(audioCtx);
    safeConnect(crowdAmbient, masterGain);
    crowdAmbient.start(audioCtx.currentTime);
    rumbleLoop = createContinuousRumble(audioCtx);
    safeConnect(rumbleLoop, masterGain);
    rumbleLoop.start(audioCtx.currentTime);
    scrapeLoop = createContinuousScrape(audioCtx);
    safeConnect(scrapeLoop, masterGain);
    scrapeLoop.start(audioCtx.currentTime);
    setCrowdMood(0.035, 'idle');
    initialized = true;
    return audioCtx;
  }

  async function prime() {
    const ctx = await ensureContext();
    if (ctx?.state === 'suspended') {
      await ctx.resume();
    }
  }

  return {
    async ensureStarted() {
      await prime();
    },
    async onCollision(events) {
      if (!state.audio.enabled) return;
      await prime();
      if (!audioCtx || !masterGain || events.length === 0) return;
      syncMasterGain();
      const strongest = events.reduce((max, event) => Math.max(max, Math.abs(event.impulse ?? 0)), 0);
      const playable = createImpact(audioCtx, strongest);
      safeConnect(playable, masterGain);
      playable.start();
      playable.stop(audioCtx.currentTime + 0.35);
      state.audio.lastImpact = strongest;
    },
    async onSkipCall(type = 'hard') {
      if (!state.audio.enabled) return;
      await prime();
      if (!audioCtx || !masterGain) return;
      syncMasterGain();
      // Procedural blip: short sine tone — higher for 'whoa', lower for 'hard'.
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.value = type === 'whoa' ? 880 : 523;
      gain.gain.setValueAtTime(0.25, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.18);
      osc.connect(gain);
      gain.connect(masterGain);
      osc.start(audioCtx.currentTime);
      osc.stop(audioCtx.currentTime + 0.18);
    },
    async onShotComplete(gameState) {
      if (!state.audio.enabled) return;
      await prime();
      if (!audioCtx || !masterGain) return;
      syncMasterGain();
      const title = gameState.resultChip?.title ?? '';
      const positive = gameState.challengeMedal === 'gold'
        || gameState.challengeMedal === 'silver'
        || gameState.challengeMedal === 'bronze'
        || /SCORES/.test(title);
      const groan = gameState.challengeMedal === 'none'
        || gameState.challengeMedal === 'miss'
        || title === 'Removed';
      if (!positive && !groan) return;
      const reaction = createCrowdReaction(audioCtx, positive);
      safeConnect(reaction, masterGain);
      reaction.start();
    },
    updateMotion(gameState, movingStone, sweeping) {
      syncMasterGain();
      if (!state.audio.enabled) {
        setCrowdMood(0, 'muted');
        rumbleLoop?.update(0, false, audioCtx?.currentTime ?? 0);
        scrapeLoop?.update(0, false, audioCtx?.currentTime ?? 0);
        return;
      }
      // Only the explicit gesture handler may unlock audio. Avoid queuing a
      // suspended resume promise on every animation frame before interaction.
      if (!initialized || audioCtx?.state !== 'running') return;
      const clutchStone = gameState.currentTeam === gameState.hammerTeam && gameState.shotNumber >= 15;
      if (gameState.mode === 'travel' && movingStone) {
        setCrowdMood(clutchStone ? 0.085 : 0.06, clutchStone ? 'clutch' : 'travel');
      } else if (gameState.mode === 'result') {
        setCrowdMood(0.05, 'result');
      } else {
        setCrowdMood(gameState.gameMode === 'tournament' ? 0.05 : 0.035, gameState.gameMode === 'tournament' ? 'tournament' : 'idle');
      }
      const velocity = movingStone ? Math.hypot(movingStone.vx ?? 0, movingStone.vy ?? 0) : 0;
      const sliding = Boolean(movingStone && gameState.mode === 'travel' && velocity >= 0.3);
      const now = audioCtx.currentTime ?? 0;
      rumbleLoop?.update(velocity, sliding, now);
      scrapeLoop?.update(velocity, sliding && Boolean(sweeping), now);
    },
    setEnabled(enabled) {
      state.audio.enabled = enabled;
      syncMasterGain();
      if (!enabled) {
        rumbleLoop?.update(0, false, audioCtx?.currentTime ?? 0);
        scrapeLoop?.update(0, false, audioCtx?.currentTime ?? 0);
      }
      setCrowdMood(enabled ? 0.035 : 0, enabled ? 'idle' : 'muted');
    },
    isReady() {
      return initialized;
    },
  };
}
