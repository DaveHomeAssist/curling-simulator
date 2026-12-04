import { addMessage, createGameState, resetPlayingSurface, seedChallenge, setCameraMode, setRenderer, startIntro, startMode } from './game/state.js';
import { applySnapshot, bindPersistence, loadSnapshot } from './game/persistence.js';
import { createLoop } from './game/loop.js';
import { bindInput } from './game/input.js';
import { createRenderer2D } from './render/renderer2d.js';
import { createRenderer3D } from './render/renderer3d.js';
import { createUI } from './render/ui.js';
import { createAudioManager } from './audio/manager.js';
import { SHEET } from './physics/constants.js';

function parseRuntimeOptions() {
  const params = new URLSearchParams(window.location.search);
  const renderer = params.get('renderer');
  return {
    requestedRenderer: ['2d', '3d'].includes(renderer) ? renderer : null,
    diagnostics: params.get('diagnostics') === '1',
  };
}

function createEffectsService() {
  return {
    updateWake(state, dt, now) {
      const moving = state.stones.filter((stone) => stone.moving && !stone.removed);
      for (const stone of moving) {
        state.effects.wakeTrail.push({ id: stone.id, x: stone.x, y: stone.y, createdAt: now });
      }
      state.effects.wakeTrail = state.effects.wakeTrail.slice(-120);
      if (state.sweeping) {
        const lead = moving.find((stone) => stone.id === state.movingStoneId) ?? moving[0];
        if (lead) {
          const speed = Math.hypot(lead.vx ?? 0, lead.vy ?? 0);
          const dx = speed > 0.05 ? (lead.vx / speed) * 0.35 : 0;
          const dy = speed > 0.05 ? (lead.vy / speed) * 0.35 : 0.35;
          state.effects.sweepTrail.push({ x: lead.x + dx, y: lead.y + dy, createdAt: now });
        }
      }
      state.effects.sweepTrail = state.effects.sweepTrail.slice(-80);
    },
    tick(state, dt, now) {
      state.effects.wakeTrail = state.effects.wakeTrail.filter((entry) => now - entry.createdAt < 10000);
      state.effects.sweepTrail = state.effects.sweepTrail.filter((entry) => now - entry.createdAt < 1400);
      state.effects.impacts = state.effects.impacts.filter((entry) => now - entry.createdAt < 900);
    },
  };
}

function buildTextState(state) {
  const moving = state.stones.filter((stone) => stone.moving && !stone.removed).map((stone) => ({
    id: stone.id,
    x: Number(stone.x.toFixed(3)),
    y: Number(stone.y.toFixed(3)),
    vx: Number((stone.vx ?? 0).toFixed(3)),
    vy: Number((stone.vy ?? 0).toFixed(3)),
  }));

  return JSON.stringify({
    coordinateSystem: 'x centered across the sheet, y from the near hack line toward the far house (WCF distances, tee at 38.405 m)',
    mode: state.mode,
    gameMode: state.gameMode,
    renderer: state.renderer,
    webglContextLost: Boolean(state.webglContextLost),
    cameraMode: state.cameraMode,
    introActive: Boolean(state.intro?.active),
    introElapsed: Number((state.intro?.elapsed ?? 0).toFixed(3)),
    orbit: state.orbit ?? null,
    sweeping: state.sweeping,
    currentTeam: state.currentTeam,
    hammerTeam: state.hammerTeam,
    end: state.end,
    score: state.totalScore,
    shotNumber: state.shotNumber,
    aimX: Number(state.aimX.toFixed(3)),
    powerCharge: Number(state.powerCharge.toFixed(3)),
    powerArmed: state.powerArmed,
    spin: state.spin,
    moving,
    stones: state.stones.filter((stone) => !stone.removed).map((stone) => ({
      id: stone.id,
      team: stone.team,
      x: Number(stone.x.toFixed(3)),
      y: Number(stone.y.toFixed(3)),
      moving: stone.moving,
    })),
    challenge: state.selectedChallengeId,
    multiplayer: state.multiplayer.status,
    messages: state.messages.slice(0, 4),
  });
}

function hasWebGL() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch { return false; }
}

function mount() {
  const runtime = parseRuntimeOptions();
  const root = document.querySelector('#app');
  const ui = createUI(root);
  const state = createGameState();

  const webglOk = hasWebGL();
  if (!webglOk) {
    state.renderer = '2d';
    state.rendererReady = false;
    state.rendererMessage = 'WebGL unavailable in this browser session. Running in fallback mode.';
    if (runtime.diagnostics) console.warn('WebGL not available — using fallback renderer');
  }

  const renderer2d = createRenderer2D(ui.elements.surface2d);
  let renderer3d;
  try {
    renderer3d = webglOk ? createRenderer3D(ui.elements.surface3d) : { resize() {}, sync() {}, render() {}, setVisible() {}, dispose() {} };
    if (webglOk) {
      state.rendererReady = true;
      state.renderer = '3d';
      state.rendererMessage = '3D arena renderer active.';
    }
  } catch (err) {
    if (runtime.diagnostics) console.error('3D renderer failed to initialize:', err);
    state.renderer = '2d';
    state.rendererReady = false;
    state.rendererMessage = '3D init error: ' + (err.message || String(err));
    renderer3d = { resize() {}, sync() {}, render() {}, setVisible() {}, dispose() {} };
  }
  const audio = createAudioManager(state);
  const effects = createEffectsService();

  const renderBridge = {
    resize() {
      const rect = ui.elements.surface3d.getBoundingClientRect();
      renderer2d.resize(rect.width, rect.height);
      renderer3d.resize(rect.width, rect.height);
    },
    // While the WebGL context is lost the 2D sheet stands in, so the game stays
    // visible and playable until the browser restores the 3D context.
    uses3d(currentState) {
      return currentState.renderer === '3d' && currentState.rendererReady && !renderer3d.isContextLost?.();
    },
    sync(currentState, movingStone) {
      const use3d = renderBridge.uses3d(currentState);
      currentState.webglContextLost = Boolean(renderer3d.isContextLost?.());
      renderer2d.setVisible(!use3d);
      renderer3d.setVisible(use3d);
      renderer2d.sync(currentState);
      if (use3d) renderer3d.sync(currentState, movingStone);
      audio.updateMotion(currentState, movingStone, currentState.sweeping);
    },
    render() {
      if (renderBridge.uses3d(state)) renderer3d.render();
      else renderer2d.render();
    },
  };

  const actions = {
    resetSurface() {
      if (state.gameMode === 'challenge') {
        seedChallenge(state);
      } else {
        resetPlayingSurface(state);
      }
    },
    loadChallenge(challengeId) {
      seedChallenge(state, challengeId);
    },
  };

  const loop = createLoop(state, {
    render: renderBridge,
    ui,
    audio,
    effects,
  });

  bindInput(state, {
    surface: ui.elements.overlay,
    overlay: ui.elements.overlay,
    scoreStrip: ui.elements.scoreStrip,
    settingsToggle: ui.elements.settingsToggle,
    cameraSelect: ui.elements.cameraSelect,
    modeSelect: ui.elements.modeSelect,
    shotButtons: ui.elements.shotButtons,
    turnButtons: ui.elements.turnButtons,
    chargeButton: ui.elements.chargeButton,
    sweepButton: ui.elements.sweepButton,
    audioToggle: ui.elements.audioToggle,
    rendererToggle: ui.elements.rendererToggle,
    replayIntroButton: ui.elements.replayIntroButton,
    skipIntroButton: ui.elements.skipIntroButton,
    difficultySelect: ui.elements.difficultySelect,
    resultChip: ui.elements.resultChip,
    playAgainButton: ui.elements.playAgainButton,
    historyModal: ui.elements.historyModal,
    settingsModal: ui.elements.settingsModal,
    challengeSelect: ui.elements.challengeSelect,
    resetButton: ui.elements.resetButton,
    challengeMeta: ui.elements.challengeMeta,
  }, {
    actions,
    audio,
  });

  ui.elements.orbitToggle.addEventListener('click', () => setCameraMode(state, state.preferredCameraMode === 'free' ? 'delivery' : 'free'));

  ui.elements.overlay.addEventListener('pointerdown', () => {
    audio.ensureStarted();
  }, { once: true });

  function resize() {
    renderBridge.resize();
    renderBridge.render();
  }

  const resizeTarget = ui.elements.surface3d || ui.elements.overlay;
  if (typeof ResizeObserver !== 'undefined' && resizeTarget) {
    new ResizeObserver(() => resize()).observe(resizeTarget);
  } else {
    window.addEventListener('resize', resize);
  }
  resize();
  startMode(state, 'exhibition');
  const savedSession = loadSnapshot();
  if (savedSession) {
    applySnapshot(state, savedSession);
    addMessage(state, 'Restored your saved game.');
  }
  bindPersistence(state);
  if (runtime.requestedRenderer === '3d') {
    if (state.rendererReady) {
      setRenderer(state, '3d');
      state.rendererMessage = '3D renderer forced by URL parameter.';
    } else {
      state.renderer = '2d';
      state.rendererMessage = '3D renderer was requested by URL parameter, but this session stayed in fallback mode.';
    }
  } else if (runtime.requestedRenderer === '2d') {
    setRenderer(state, '2d');
    state.rendererMessage = '2D renderer forced by URL parameter.';
  } else if (state.rendererReady) {
    setRenderer(state, '3d');
    state.rendererMessage = '3D delivery view active. Switch to 2D only when you want the tactical sheet.';
  } else {
    setRenderer(state, '2d');
  }
  const prefersReducedMotion = typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const hasSavedProgress = Boolean(
    savedSession && (savedSession.shotNumber > 0 || savedSession.end > 1 || savedSession.stones?.length > 0),
  );
  if (state.renderer === '3d' && state.rendererReady && !hasSavedProgress && !prefersReducedMotion) {
    startIntro(state);
  }
  ui.render(state);
  loop.start();

  if (runtime.diagnostics) {
    window.pauseRendering = () => loop.stop();
    window.render_game_to_text = () => buildTextState(state);
    window.advanceTime = (ms = 16) => { loop.step(ms); return buildTextState(state); };
    window.forceRenderer = (renderer) => {
      if (renderer === '2d') { setRenderer(state, '2d'); ui.render(state); return state.renderer; }
      if (renderer === '3d' && state.rendererReady) { setRenderer(state, '3d'); ui.render(state); return state.renderer; }
      return state.renderer;
    };
    window.__curlingDiagnostics = {
      rendererReady: state.rendererReady,
      renderer: state.renderer,
      rendererMessage: state.rendererMessage,
      webglOk,
    };
  }

  return {
    state,
    ui,
    loop,
    renderBridge,
    audio,
  };
}

try {
  mount();
} catch (err) {
  const app = document.getElementById('app');
  if (app) {
    app.innerHTML = `<pre style="color:#ff6666;padding:24px;font-family:monospace;white-space:pre-wrap;max-width:100vw;overflow-x:auto">${err.stack || err.message || err}</pre>`;
  }
  console.error('Mount failed:', err);
}
