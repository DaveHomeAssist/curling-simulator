import { CHALLENGES } from '../game/challenges.js';
import { getShotCall, getWeightDisplay } from '../game/state.js';

function button(label, className = '', attrs = {}) {
  const attrString = Object.entries(attrs)
    .map(([key, value]) => ` ${key}="${String(value)}"`)
    .join('');
  return `<button class="${className}"${attrString}>${label}</button>`;
}

function option(value, label) {
  return `<option value="${value}">${label}</option>`;
}

// Messages, challenge text and team names can come from saved local data, so
// anything that is not fixed markup is escaped before it goes into innerHTML.
const HTML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => HTML_ESCAPES[char]);
}

// What a screen reader hears: the result chip while it shows, otherwise the
// newest play message, and the score line whenever the totals change.
export function buildAnnouncement(state, activeResult, messages) {
  if (activeResult && state.resultChip) {
    return `${state.resultChip.title}. ${state.resultChip.detail}`;
  }
  return messages[0] ?? '';
}

export function buildScoreAnnouncement(state) {
  return `Score: ${state.teams?.red?.name ?? 'Red'} ${state.totalScore.red}, ${state.teams?.yel?.name ?? 'Yellow'} ${state.totalScore.yel}.`;
}

// The UI renders every frame. Rewriting innerHTML each time rebuilds the DOM,
// drops text selection and would re-announce any live region, so markup is
// only written when it changed.
const lastHtml = new WeakMap();
export function setHtmlIfChanged(element, html) {
  if (!element || lastHtml.get(element) === html) return false;
  element.innerHTML = html;
  lastHtml.set(element, html);
  return true;
}

export function buildScoreTableHtml(state) {
  const endCount = Math.max(state.scoreByEnd.red.length, state.scoreByEnd.yel.length, 1);
  const endHeaders = Array.from({ length: endCount }, (_, index) => `<th>${index + 1}</th>`).join('');
  return `
    <thead>
      <tr><th>Team</th>${endHeaders}<th>T</th></tr>
    </thead>
    <tbody>
      <tr><td>RED</td>${Array.from({ length: endCount }, (_, index) => `<td>${state.scoreByEnd.red[index] ?? ''}</td>`).join('')}<td>${state.totalScore.red}</td></tr>
      <tr><td>YEL</td>${Array.from({ length: endCount }, (_, index) => `<td>${state.scoreByEnd.yel[index] ?? ''}</td>`).join('')}<td>${state.totalScore.yel}</td></tr>
    </tbody>
  `;
}

function renderScoreTable(table, state) {
  setHtmlIfChanged(table, buildScoreTableHtml(state));
}

function broomPercent(aimX) {
  const percent = ((aimX + 2.2) / 4.4) * 100;
  return Math.max(10, Math.min(90, percent));
}

function formatStoneCounter(state) {
  if (state.mode === 'game-over') return 'MATCH COMPLETE';
  if (state.gameMode === 'practice') return `SHOT ${state.shotNumber + 1} · PRACTICE`;
  if (state.gameMode === 'challenge') return state.canThrow ? 'SHOT 1 / 1' : 'DRILL COMPLETE';
  const current = Math.min(16, state.shotNumber + 1);
  return `STONE ${current} / 16`;
}

export function shouldShowTutorial(pending, state) {
  return Boolean(pending) && !state?.intro?.active;
}

export function createUI(root) {
  root.innerHTML = `
    <div class="mobile-shell" data-phase="setup">
      <header class="score-strip">
        <button class="score-strip-trigger" id="score-strip" type="button" aria-label="Open end-by-end scoring">
          <div class="score-team score-team-red" id="team-red"><span class="team-dot"></span><span>RED</span></div>
          <div class="score-core">
            <div class="score-values"><span id="score-red">0</span><span class="score-sep">·</span><span id="score-yel">0</span></div>
            <div class="score-meta"><span id="score-end">END 1 / 10</span><span id="score-hammer">🔨 YELLOW</span></div>
          </div>
          <div class="score-team score-team-yel" id="team-yel"><span>YELLOW</span><span class="team-dot"></span></div>
        </button>
        ${button('☰', 'icon-button score-settings', { id: 'settings-toggle', type: 'button', 'aria-label': 'Open settings' })}
      </header>

      <main class="viewport-shell">
        <div class="arena-toolbar"><div class="arena-brand">CURLING <span>2038 / ICE LAB</span></div><div class="arena-tools"><button id="orbit-toggle" type="button" aria-pressed="false">Orbit</button><button id="theme-toggle" type="button">Dark mode</button></div></div>
        <div class="arena-workspace">
          <div class="surface-stack">
            <canvas id="surface-2d" class="render-surface"></canvas>
            <div id="surface-3d" class="render-surface"></div>
            <div id="input-overlay" class="input-overlay">
              <div class="broom-marker" id="broom-marker" aria-label="Aim marker">⌖</div>
              <div class="power-arc" id="power-arc" hidden>
                <div class="power-arc-ring" id="power-ring"></div>
                <div class="power-arc-content">
                  <div class="power-value" id="power-value">45%</div>
                  <div class="power-label" id="power-label">DRAW</div>
                </div>
              </div>
            </div>
            <div id="challenge-meta"></div>
            <div class="orbit-controls" id="orbit-controls" hidden><span>Drag to orbit · scroll to zoom</span><button id="zoom-in" type="button" aria-label="Zoom in">+</button><button id="zoom-out" type="button" aria-label="Zoom out">−</button></div>
            <div class="intro-banner" id="intro-banner" hidden>
              <span class="intro-kicker">ICE LAB · WCF 45.72 M</span>
              <strong class="intro-title">Curling 2038</strong>
            </div>
            <button class="intro-skip" id="skip-intro" type="button" hidden>Skip intro</button>
            <div class="surface-summary-chip" id="shot-summary">DRAW · IN-TURN · 45% · STONE 1/16</div>
            <div class="sr-only" id="live-region" role="status" aria-live="polite" aria-atomic="true"></div>
            <div class="sr-only" id="score-live-region" role="status" aria-live="polite" aria-atomic="true"></div>
            <button class="result-chip" id="result-chip" type="button" hidden>
              <div class="result-chip-title" id="result-title"></div>
              <div class="result-chip-detail" id="result-detail"></div>
            </button>
            <div class="tutorial-card" id="tutorial-panel" hidden>
              <div class="tutorial-step"><span>1</span><strong>Drag to place the broom.</strong></div>
              <div class="tutorial-step"><span>2</span><strong>Change the shot or turn if you like, then tap CHARGE.</strong></div>
              <div class="tutorial-step"><span>3</span><strong>Hold and release to throw. Sweep while the stone runs.</strong></div>
              ${button('Got it', 'drawer-button drawer-button-primary', { id: 'tutorial-dismiss', type: 'button' })}
            </div>
          </div>
          <aside class="ultrawide-rail" aria-label="Live match telemetry">
            <div class="ultrawide-card">
              <div class="drawer-kicker">END-BY-END</div>
              <table class="scoreboard-table" id="rail-scoreboard-table"></table>
            </div>
            <div class="ultrawide-card ultrawide-log-card">
              <div class="drawer-kicker">PLAY-BY-PLAY</div>
              <div class="play-list" id="rail-message-list"></div>
            </div>
          </aside>
        </div>
      </main>

      <footer class="shot-drawer" id="shot-drawer">
        <div class="drawer-phase drawer-setup" id="drawer-setup">
          <div class="drawer-header">
            <div>
              <div class="drawer-kicker" id="drawer-stone">STONE 1 / 16</div>
              <div class="drawer-caption" id="drawer-caption">Select the shot call, then charge.</div>
            </div>
            <div class="drawer-header-actions">
              ${button('Play Again', 'drawer-chip-button drawer-chip-primary', { id: 'play-again-button', type: 'button', hidden: '' })}
              ${button('Reset', 'drawer-chip-button', { id: 'reset-button', type: 'button' })}
            </div>
          </div>

          <div class="drawer-steps">
            <section class="step-card">
              <div class="step-label">STEP 1 · SHOT TYPE</div>
              <div class="shot-grid">
                ${button('Guard', 'step-pill shot-button', { type: 'button', 'data-preset': 'guard' })}
                ${button('Draw', 'step-pill shot-button', { type: 'button', 'data-preset': 'draw' })}
                ${button('Freeze', 'step-pill shot-button', { type: 'button', 'data-preset': 'freeze' })}
                ${button('Hit', 'step-pill shot-button', { type: 'button', 'data-preset': 'takeout' })}
                ${button('Peel', 'step-pill shot-button', { type: 'button', 'data-preset': 'peel' })}
              </div>
            </section>

            <section class="step-card">
              <div class="step-label">STEP 2 · TURN</div>
              <div class="turn-grid">
                ${button('In ↻', 'step-pill turn-button', { id: 'turn-in', type: 'button', 'data-spin': '1' })}
                ${button('Out ↺', 'step-pill turn-button', { id: 'turn-out', type: 'button', 'data-spin': '-1' })}
              </div>
            </section>

            <section class="step-card step-card-ready">
              <div class="step-label">STEP 3 · READY</div>
              ${button('CHARGE', 'drawer-button drawer-button-primary', { id: 'charge-button', type: 'button' })}
            </section>
          </div>

          <div class="drawer-call-row">
            <div class="call-chip"><span>Intent</span><strong id="call-intent">Draw</strong></div>
            <div class="call-chip"><span>Broom</span><strong id="call-line">Center line</strong></div>
            <div class="call-chip"><span>Handle</span><strong id="call-handle">In-turn</strong></div>
            <div class="call-chip"><span>Weight</span><strong id="call-weight">Draw · Board</strong></div>
          </div>

          <div class="drawer-detail" id="challenge-detail"></div>

        </div>

        <div class="drawer-phase drawer-travel" id="drawer-travel" hidden>
          <div class="travel-summary" id="travel-summary">DRAW · IN-TURN · 74% · STONE 3/16</div>
          <div class="sweep-call" id="sweep-call">HARD!</div>
          ${button('SWEEP', 'sweep-button', { id: 'sweep-button', type: 'button' })}
        </div>
      </footer>

      <div class="sheet-modal" id="history-modal" role="dialog" aria-modal="true" aria-label="Score history" hidden>
        <div class="sheet-backdrop" data-close-modal="history"></div>
        <div class="sheet-panel">
          <div class="sheet-panel-header">
            <div>
              <div class="drawer-kicker">END-BY-END</div>
              <div class="sheet-panel-title">Score history</div>
            </div>
            ${button('Close', 'drawer-chip-button', { type: 'button', 'data-close-modal': 'history' })}
          </div>
          <table class="scoreboard-table" id="scoreboard-table"></table>
          <div class="play-list" id="message-list"></div>
        </div>
      </div>

      <div class="sheet-modal" id="settings-modal" role="dialog" aria-modal="true" aria-label="Match options" hidden>
        <div class="sheet-backdrop" data-close-modal="settings"></div>
        <div class="sheet-panel">
          <div class="sheet-panel-header">
            <div>
              <div class="drawer-kicker">SETTINGS</div>
              <div class="sheet-panel-title">Match options</div>
            </div>
            ${button('Close', 'drawer-chip-button', { type: 'button', 'data-close-modal': 'settings' })}
          </div>

          <div class="settings-grid">
            <label class="settings-field">
              <span>Game Mode</span>
              <select id="mode-select">
                ${option('exhibition', 'Exhibition')}
                ${option('practice', 'Practice')}
                ${option('challenge', 'Shot Challenge')}
                ${option('tournament', 'Tournament')}
                ${option('multiplayer', 'Multiplayer')}
              </select>
            </label>

            <label class="settings-field" id="challenge-group">
              <span>Challenge Sheet</span>
              <select id="challenge-select">
                ${CHALLENGES.map((challenge) => option(challenge.id, challenge.name)).join('')}
              </select>
            </label>

            <label class="settings-field" id="difficulty-group">
              <span>AI Difficulty</span>
              <select id="difficulty-select">
                ${option('club', 'Club')}
                ${option('regional', 'Regional')}
                ${option('national', 'National')}
                ${option('olympic', 'Olympic')}
              </select>
            </label>

            <label class="settings-field" id="camera-group">
              <span>Camera</span>
              <select id="camera-select">
                ${option('delivery', 'Delivery')}
                ${option('follow', 'Follow')}
                ${option('house', 'House')}
                ${option('broadcast', 'Broadcast')}
                ${option('free', 'Free')}
              </select>
            </label>

            <div class="settings-actions">
              ${button('Toggle Audio', 'drawer-chip-button', { id: 'audio-toggle', type: 'button' })}
              ${button('2D / 3D', 'drawer-chip-button', { id: 'renderer-toggle', type: 'button' })}
              ${button('Replay Intro', 'drawer-chip-button', { id: 'replay-intro', type: 'button' })}
            </div>
          </div>

          <div class="drawer-detail" id="settings-detail"></div>

          <details class="help-section">
            <summary class="help-heading">How to Play</summary>

            <div class="help-block">
              <div class="help-subhead">The Basics</div>
              <p>Curling is played in <strong>ends</strong> (like innings). Each end, two teams alternate throwing 8 stones each (16 total) toward the <strong>house</strong> — the target circles at the far end of the sheet. The team with the stone closest to the center (<strong>button</strong>) scores points for every stone closer than the opponent's best.</p>
            </div>

            <div class="help-block">
              <div class="help-subhead">Throwing a Stone</div>
              <ol class="help-steps">
                <li><strong>Aim</strong> — Drag on the ice to place your broom (target line). Use <kbd>←</kbd> <kbd>→</kbd> or <kbd>A</kbd> <kbd>D</kbd> for fine adjustment.</li>
                <li><strong>Shot type</strong> — Pick from Draw, Guard, Hit, Freeze, or Peel. Each sets a default weight (speed). Keys <kbd>1</kbd>–<kbd>5</kbd> also work.</li>
                <li><strong>Turn</strong> — Choose In-turn (clockwise) or Out-turn (counter-clockwise). This controls the curl direction. <kbd>Q</kbd> = In, <kbd>E</kbd> = Out.</li>
                <li><strong>Charge</strong> — Tap CHARGE (or <kbd>Space</kbd>), then hold. A power meter oscillates — release when the fill matches your desired weight.</li>
                <li><strong>Sweep</strong> — While the stone travels, hold the SWEEP button or <kbd>Space</kbd>. Sweeping reduces friction, making the stone travel farther and curl less.</li>
              </ol>
            </div>

            <div class="help-block">
              <div class="help-subhead">Shot Types</div>
              <dl class="help-dl">
                <dt>Draw</dt><dd>A soft shot that stops in or near the house. The most common shot.</dd>
                <dt>Guard</dt><dd>A stone placed in front of the house to protect a scoring stone behind it.</dd>
                <dt>Takeout / Hit</dt><dd>A firm shot aimed to knock an opponent's stone out of play.</dd>
                <dt>Freeze</dt><dd>A draw that stops in direct contact with another stone, making it hard to remove.</dd>
                <dt>Peel</dt><dd>A hard hit on a guard stone, clearing it and rolling out of play yourself.</dd>
                <dt>Hit &amp; Roll</dt><dd>Remove the target stone and roll your shooter behind cover.</dd>
              </dl>
            </div>

            <div class="help-block">
              <div class="help-subhead">When Stones Disappear</div>
              <p>A stone is removed from play when it:</p>
              <ul class="help-ul">
                <li>Slides past the <strong>back line</strong> behind the house</li>
                <li>Goes off the <strong>side walls</strong> of the sheet</li>
                <li>Fails to reach the <strong>hog line</strong> (front of scoring zone) — a violation</li>
              </ul>
              <p>Removed stones stay in memory for scoring but are no longer visible on the sheet.</p>
            </div>

            <div class="help-block">
              <div class="help-subhead">Scoring</div>
              <p>Only <strong>one team scores per end</strong>. The team with the closest stone to the button scores 1 point for each of their stones that is closer than the opponent's closest stone. A <strong>blank end</strong> (no stones in the house) means no points and the hammer stays.</p>
              <p>The team that did <strong>not</strong> score gets the <strong>hammer</strong> (last stone advantage) in the next end.</p>
            </div>

            <div class="help-block">
              <div class="help-subhead">Game Modes</div>
              <dl class="help-dl">
                <dt>Exhibition</dt><dd>Full 10-end match against the AI. Standard rules.</dd>
                <dt>Practice</dt><dd>Unlimited stones, no turns, no scoring. Experiment freely.</dd>
                <dt>Shot Challenge</dt><dd>Single-shot drills — draws, takeouts, guards, freezes, peels. Earn gold, silver, or bronze medals.</dd>
                <dt>Tournament</dt><dd>6-end bracket games against AI teams. Win to advance.</dd>
                <dt>Multiplayer</dt><dd>Local two-player mode (share a device).</dd>
              </dl>
            </div>

            <div class="help-block">
              <div class="help-subhead">Keyboard Shortcuts</div>
              <table class="help-keys">
                <tr><td><kbd>←</kbd> <kbd>→</kbd> / <kbd>A</kbd> <kbd>D</kbd></td><td>Adjust broom aim</td></tr>
                <tr><td><kbd>1</kbd>–<kbd>5</kbd></td><td>Shot type (Guard, Draw, Freeze, Takeout, Peel)</td></tr>
                <tr><td><kbd>Q</kbd> / <kbd>E</kbd></td><td>In-turn / Out-turn</td></tr>
                <tr><td><kbd>Space</kbd></td><td>Arm charge · hold to charge · release to throw · sweep while moving</td></tr>
                <tr><td><kbd>F</kbd></td><td>Toggle fullscreen</td></tr>
                <tr><td><kbd>Esc</kbd></td><td>Close modal</td></tr>
              </table>
            </div>

            <div class="help-block">
              <div class="help-subhead">Camera Views (3D mode)</div>
              <dl class="help-dl">
                <dt>Delivery</dt><dd>Elevated view of the delivery line and house.</dd>
                <dt>Follow</dt><dd>Tracks the moving stone down the sheet.</dd>
                <dt>House</dt><dd>Overhead view of the scoring area.</dd>
                <dt>Broadcast</dt><dd>Classic TV camera angle from the side.</dd>
                <dt>Free</dt><dd>Drag to orbit 360°. Scroll to zoom. On touch, use the zoom buttons. Switch Orbit off to aim.</dd>
              </dl>
            </div>
          </details>
        </div>
      </div>
    </div>
  `;

  const elements = {
    shell: root.querySelector('.mobile-shell'),
    orbitToggle: root.querySelector('#orbit-toggle'),
    orbitControls: root.querySelector('#orbit-controls'),
    surface2d: root.querySelector('#surface-2d'),
    surface3d: root.querySelector('#surface-3d'),
    overlay: root.querySelector('#input-overlay'),
    scoreStrip: root.querySelector('#score-strip'),
    teamRed: root.querySelector('#team-red'),
    teamYel: root.querySelector('#team-yel'),
    settingsToggle: root.querySelector('#settings-toggle'),
    scoreRed: root.querySelector('#score-red'),
    scoreYel: root.querySelector('#score-yel'),
    scoreEnd: root.querySelector('#score-end'),
    scoreHammer: root.querySelector('#score-hammer'),
    resetButton: root.querySelector('#reset-button'),
    playAgainButton: root.querySelector('#play-again-button'),
    modeSelect: root.querySelector('#mode-select'),
    difficultyGroup: root.querySelector('#difficulty-group'),
    difficultySelect: root.querySelector('#difficulty-select'),
    challengeGroup: root.querySelector('#challenge-group'),
    challengeSelect: root.querySelector('#challenge-select'),
    cameraGroup: root.querySelector('#camera-group'),
    cameraSelect: root.querySelector('#camera-select'),
    audioToggle: root.querySelector('#audio-toggle'),
    rendererToggle: root.querySelector('#renderer-toggle'),
    replayIntroButton: root.querySelector('#replay-intro'),
    skipIntroButton: root.querySelector('#skip-intro'),
    introBanner: root.querySelector('#intro-banner'),
    shotButtons: [...root.querySelectorAll('.shot-button')],
    turnButtons: [...root.querySelectorAll('.turn-button')],
    chargeButton: root.querySelector('#charge-button'),
    sweepButton: root.querySelector('#sweep-button'),
    sweepCall: root.querySelector('#sweep-call'),
    shotSummary: root.querySelector('#shot-summary'),
    travelSummary: root.querySelector('#travel-summary'),
    broomMarker: root.querySelector('#broom-marker'),
    powerArc: root.querySelector('#power-arc'),
    powerRing: root.querySelector('#power-ring'),
    powerValue: root.querySelector('#power-value'),
    powerLabel: root.querySelector('#power-label'),
    drawerSetup: root.querySelector('#drawer-setup'),
    drawerTravel: root.querySelector('#drawer-travel'),
    drawerStone: root.querySelector('#drawer-stone'),
    drawerCaption: root.querySelector('#drawer-caption'),
    callIntent: root.querySelector('#call-intent'),
    callLine: root.querySelector('#call-line'),
    callHandle: root.querySelector('#call-handle'),
    callWeight: root.querySelector('#call-weight'),
    challengeDetail: root.querySelector('#challenge-detail'),
    challengeMeta: root.querySelector('#challenge-meta'),
    historyModal: root.querySelector('#history-modal'),
    settingsModal: root.querySelector('#settings-modal'),
    scoreboardTable: root.querySelector('#scoreboard-table'),
    messageList: root.querySelector('#message-list'),
    railScoreboardTable: root.querySelector('#rail-scoreboard-table'),
    railMessageList: root.querySelector('#rail-message-list'),
    liveRegion: root.querySelector('#live-region'),
    scoreLiveRegion: root.querySelector('#score-live-region'),
    settingsDetail: root.querySelector('#settings-detail'),
    resultChip: root.querySelector('#result-chip'),
    resultTitle: root.querySelector('#result-title'),
    resultDetail: root.querySelector('#result-detail'),
    tutorialPanel: root.querySelector('#tutorial-panel'),
    tutorialDismiss: root.querySelector('#tutorial-dismiss'),
  };

  const themeButton = root.querySelector('#theme-toggle');
  let theme = 'light';
  try { if (localStorage.getItem('curling:theme') === 'dark') theme = 'dark'; } catch {}
  function applyTheme() {
    document.documentElement.dataset.theme = theme;
    themeButton.textContent = theme === 'light' ? 'Dark mode' : 'Light mode';
    themeButton.setAttribute('aria-pressed', String(theme === 'dark'));
  }
  applyTheme();
  themeButton.addEventListener('click', () => {
    theme = theme === 'light' ? 'dark' : 'light';
    applyTheme();
    try { localStorage.setItem('curling:theme', theme); } catch {}
  });

  const tutorialKey = 'curling-simulator:tutorial-dismissed';
  // The first visit tutorial waits until the 3D intro has finished or been
  // skipped, so the two never cover the sheet at the same time.
  let tutorialPending = false;
  try {
    tutorialPending = localStorage.getItem(tutorialKey) !== '1';
  } catch {
    tutorialPending = true;
  }

  elements.tutorialDismiss?.addEventListener('click', () => {
    tutorialPending = false;
    elements.tutorialPanel.hidden = true;
    try {
      localStorage.setItem(tutorialKey, '1');
    } catch {
      // ignore storage failures
    }
  });

  let lastMetaHtml = '';
  let lastAnnouncement = null;
  let lastScoreAnnouncement = null;
  let lastModal = null;
  let modalReturnFocus = null;

  return {
    elements,
    render(state) {
      const shotCall = getShotCall(state);
      const chargeReady = state.shotTypeCommitted && state.turnCommitted;
      const travelPhase = state.mode === 'travel';
      const introActive = Boolean(state.intro?.active && state.renderer === '3d');
      const activeResult = state.resultChip && state.resultChip.until > (state.clock ?? performance.now());
      const activeDelivery = ['aim', 'charge-ready', 'power', 'travel'].includes(state.mode);
      const clutchStone = state.currentTeam === state.hammerTeam && state.shotNumber >= 15;

      elements.orbitToggle.setAttribute('aria-pressed', String(state.preferredCameraMode === 'free'));
      elements.orbitControls.hidden = state.preferredCameraMode !== 'free';
      elements.orbitToggle.hidden = state.renderer !== '3d';
      elements.introBanner.hidden = !introActive;
      elements.tutorialPanel.hidden = !shouldShowTutorial(tutorialPending, state);
      elements.skipIntroButton.hidden = !introActive;
      elements.replayIntroButton.hidden = state.renderer !== '3d';
      elements.shell.dataset.phase = travelPhase ? 'travel' : 'setup';
      elements.shell.dataset.intro = introActive ? 'true' : 'false';
      elements.shell.dataset.clutch = clutchStone ? 'true' : 'false';
      elements.drawerSetup.dataset.ready = String(chargeReady);
      elements.modeSelect.value = state.gameMode;
      elements.difficultySelect.value = ['club', 'regional', 'national', 'olympic'].includes(state.ai.difficulty)
        ? state.ai.difficulty
        : 'regional';
      elements.difficultyGroup.hidden = !['exhibition', 'tournament'].includes(state.gameMode);
      elements.challengeSelect.value = state.selectedChallengeId ?? CHALLENGES[0]?.id ?? '';
      elements.cameraSelect.value = state.preferredCameraMode;
      elements.challengeGroup.hidden = state.gameMode !== 'challenge';
      elements.cameraGroup.hidden = state.renderer !== '3d';

      elements.scoreRed.textContent = String(state.totalScore.red);
      elements.scoreYel.textContent = String(state.totalScore.yel);
      elements.scoreEnd.textContent = `END ${state.end} / ${state.maxEnds}`;
      elements.scoreHammer.textContent = `🔨 ${state.teams[state.hammerTeam].name.toUpperCase()}`;
      elements.teamRed.classList.toggle('is-active', state.currentTeam === 'red');
      elements.teamYel.classList.toggle('is-active', state.currentTeam === 'yel');
      elements.teamRed.classList.toggle('has-hammer', state.hammerTeam === 'red');
      elements.teamYel.classList.toggle('has-hammer', state.hammerTeam === 'yel');

      const stoneCounter = formatStoneCounter(state);
      const isGameOver = state.mode === 'game-over';
      elements.drawerStone.textContent = stoneCounter;
      elements.playAgainButton.hidden = !isGameOver;
      if (elements.resetButton) elements.resetButton.disabled = isGameOver;
      elements.drawerCaption.textContent = isGameOver
        ? `Final score: ${state.teams.red.name} ${state.totalScore.red} – ${state.totalScore.yel} ${state.teams.yel.name}.`
        : travelPhase
          ? 'Sweep to carry the stone farther and straighter.'
          : 'Tap CHARGE, then hold and release on the ice.';

      elements.callIntent.textContent = shotCall.intent;
      elements.callLine.textContent = shotCall.line;
      elements.callHandle.textContent = shotCall.handle;
      elements.callWeight.textContent = shotCall.weight;

      const chargePct = Math.round(state.powerCharge * 100);
      const summary = `${shotCall.intent.toUpperCase()} · ${shotCall.handle.toUpperCase()} · ${chargePct}% · ${stoneCounter}`;
      elements.shotSummary.textContent = summary;
      elements.travelSummary.textContent = summary;
      elements.shotSummary.hidden = introActive || activeResult || !activeDelivery;

      elements.chargeButton.disabled = !chargeReady || !state.canThrow || travelPhase;
      elements.chargeButton.textContent = isGameOver ? 'GAME OVER' : state.powerArmed ? 'HOLD ON ICE' : 'CHARGE';

      elements.drawerSetup.hidden = travelPhase;
      elements.drawerTravel.hidden = !travelPhase;
      elements.sweepCall.textContent = state.sweeping ? 'HARD!' : 'WHOA!';
      elements.sweepButton.classList.toggle('is-active', state.sweeping);

      elements.shotButtons.forEach((buttonEl) => {
        const isActive = state.shotTypeCommitted && buttonEl.dataset.preset === state.selectedWeight;
        buttonEl.dataset.active = String(isActive);
      });
      elements.turnButtons.forEach((buttonEl) => {
        buttonEl.dataset.active = String(state.turnCommitted && Number(buttonEl.dataset.spin) === state.spin);
      });

      const hideBroom = introActive || travelPhase || isGameOver || state.renderer !== '3d' || state.preferredCameraMode === 'free';
      if (state.broomScreen && Number.isFinite(state.broomScreen.x) && Number.isFinite(state.broomScreen.y)) {
        elements.broomMarker.style.left = `${state.broomScreen.x}px`;
        elements.broomMarker.style.top = `${state.broomScreen.y}px`;
        elements.broomMarker.style.opacity = hideBroom || !state.broomScreen.visible ? '0' : '1';
      } else {
        elements.broomMarker.style.left = `${broomPercent(state.aimX)}%`;
        elements.broomMarker.style.top = '19%';
        elements.broomMarker.style.opacity = hideBroom ? '0' : '1';
      }

      elements.powerArc.hidden = !(state.mode === 'power' && state.chargeAnchor);
      if (state.mode === 'power' && state.chargeAnchor) {
        elements.powerArc.style.left = `${state.chargeAnchor.x}px`;
        elements.powerArc.style.top = `${state.chargeAnchor.y}px`;
        elements.powerRing.style.setProperty('--charge', `${state.powerCharge}`);
        elements.powerValue.textContent = `${chargePct}%`;
        elements.powerLabel.textContent = getWeightDisplay(state.powerCharge);
      }

      renderScoreTable(elements.scoreboardTable, state);
      renderScoreTable(elements.railScoreboardTable, state);
      const filteredMessages = state.messages
        .filter((message) => !/(renderer|audio|initialized|safe mode|webgl|override|broadcast-channel|multiplayer status|mode ready)/i.test(message))
        .slice(0, 8);
      const messageMarkup = filteredMessages
        .map((message) => `<div class="message-item">${escapeHtml(message)}</div>`)
        .join('');
      setHtmlIfChanged(elements.messageList, messageMarkup);
      setHtmlIfChanged(elements.railMessageList, messageMarkup);

      // Announce through dedicated live regions, written only on change, so the
      // per frame render never re-reads the whole message list aloud.
      const announcement = buildAnnouncement(state, activeResult, filteredMessages);
      if (announcement !== lastAnnouncement && elements.liveRegion) {
        if (lastAnnouncement !== null) elements.liveRegion.textContent = announcement;
        lastAnnouncement = announcement;
      }
      const scoreAnnouncement = buildScoreAnnouncement(state);
      if (scoreAnnouncement !== lastScoreAnnouncement && elements.scoreLiveRegion) {
        if (lastScoreAnnouncement !== null) elements.scoreLiveRegion.textContent = scoreAnnouncement;
        lastScoreAnnouncement = scoreAnnouncement;
      }

      const activeChallenge = CHALLENGES.find((challenge) => challenge.id === state.selectedChallengeId);
      elements.challengeDetail.textContent = state.gameMode === 'challenge' && activeChallenge
        ? `${activeChallenge.description}${state.challengeSummary ? ` · ${state.challengeMedal ?? 'pending'} · ${state.challengeSummary}` : ''}`
        : `${state.teams[state.currentTeam].name.toUpperCase()} TO PLAY · ${state.rendererReady ? '3D arena live' : state.rendererMessage}`;

      // --- Challenge medal display ---
      let metaHtml = '';
      if (state.gameMode === 'challenge' && state.challengeMedal != null) {
        const medalMap = {
          gold: 'gold',
          silver: 'silver',
          bronze: 'bronze',
        };
        const tier = state.challengeMedal;
        const medalClass = medalMap[tier] ?? 'miss';
        const badgeLabel = medalMap[tier] ? tier.toUpperCase() : 'MISS';
        metaHtml = `
          <div class="drawer-meta-card">
            <div class="drawer-meta-row">
              <span class="drawer-badge drawer-badge-${medalClass}">${badgeLabel}</span>
              ${state.challengeSummary ? `<span class="drawer-meta-copy">${escapeHtml(state.challengeSummary)}</span>` : ''}
            </div>
            <button class="drawer-chip-button drawer-chip-compact" id="challenge-try-again" type="button">Try Again</button>
          </div>
        `;
      } else if (state.gameMode === 'challenge' && activeChallenge) {
        metaHtml = `<div class="drawer-meta-copy">${escapeHtml(activeChallenge.description)}</div>`;
      } else if (state.gameMode === 'tournament' && state.tournament?.enabled) {
        // --- Tournament bracket display ---
        const bracket = state.tournament;
        const stageLabel = bracket.champion ? 'CHAMPION' : bracket.round === 1 ? 'SEMIFINAL' : 'FINAL';
        const teamRows = bracket.teams.map((name) => {
          const isCurrent = !bracket.champion && (name === bracket.playerTeam || name === bracket.opponent)
            && !bracket.eliminated.includes(name);
          const isOut = bracket.eliminated.includes(name);
          const isChampion = name === bracket.champion;
          return `
            <div class="tournament-row${isCurrent || isChampion ? ' is-current' : ''}${isOut ? ' is-out' : ''}">
              <span class="tournament-team">${escapeHtml(name)}${name === bracket.playerTeam ? ' (You)' : ''}${isChampion ? ' 🏆' : ''}</span>
              <span class="drawer-badge drawer-badge-neutral">${Number(bracket.wins[name] ?? 0)}W</span>
            </div>
          `;
        }).join('');
        metaHtml = `
          <div class="drawer-meta-card tournament-card">
            <div class="drawer-kicker tournament-kicker">ROUND ${bracket.round} · ${stageLabel}</div>
            ${teamRows}
          </div>
        `;
      }
      if (metaHtml !== lastMetaHtml) {
        elements.challengeMeta.innerHTML = metaHtml;
        lastMetaHtml = metaHtml;
      }

      elements.settingsDetail.textContent = `${state.rendererReady ? `Renderer ${state.renderer.toUpperCase()}` : state.rendererMessage} · Audio ${state.audio.enabled ? 'on' : 'off'} · Crowd ${state.audio.crowdMood}`;
      elements.audioToggle.textContent = state.audio.enabled ? 'Audio On' : 'Audio Off';
      elements.rendererToggle.textContent = state.renderer === '3d' ? 'Use 2D' : 'Use 3D';

      elements.historyModal.hidden = state.modal !== 'history';
      elements.settingsModal.hidden = state.modal !== 'settings';
      if (state.modal !== lastModal) {
        for (const node of root.querySelectorAll('.score-strip, .viewport-shell, .shot-drawer')) node.inert = Boolean(state.modal);
        if (state.modal) {
          modalReturnFocus = document.activeElement;
          const modal = state.modal === 'settings' ? elements.settingsModal : elements.historyModal;
          modal.querySelector('button')?.focus();
        } else modalReturnFocus?.focus();
        lastModal = state.modal;
      }

      if (activeResult) {
        elements.resultChip.hidden = false;
        const resultTone = /SCORES|GOLD|SILVER|BRONZE|SHOT/i.test(state.resultChip.title)
          ? 'good'
          : /BLANK|NO MEDAL|MISS|Removed/i.test(state.resultChip.title)
            ? 'warn'
            : 'neutral';
        elements.resultChip.dataset.tone = resultTone;
        elements.resultTitle.textContent = state.resultChip.title;
        elements.resultDetail.textContent = state.resultChip.detail + ' · TAP TO DISMISS';
      } else {
        elements.resultChip.hidden = true;
        delete elements.resultChip.dataset.tone;
      }
    },
  };
}
