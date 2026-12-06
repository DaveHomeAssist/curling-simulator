import { PHYSICS } from '../physics/constants.js';
import { SHOT_PRESETS } from './shotPresets.js';

export const STORAGE_KEY = 'curling-simulator:session';
// Version 2: stone positions are on the WCF length sheet (tee at 38.405 m).
// Version 1 saves used the old 23.47 m sheet and are not resumed.
export const SNAPSHOT_VERSION = 2;

const RESUMABLE_MODES = ['exhibition', 'practice', 'challenge', 'tournament'];
const TEAM_IDS = ['red', 'yel'];
const CAMERA_MODES = ['delivery', 'follow', 'house', 'broadcast', 'free'];
const DIFFICULTIES = ['club', 'regional', 'national', 'olympic'];

const isNumber = (value) => typeof value === 'number' && Number.isFinite(value);
const isCount = (value) => Number.isInteger(value) && value >= 0;
const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const isTeam = (value) => TEAM_IDS.includes(value);

function isValidStoneEntry(entry) {
  return isObject(entry) && typeof entry.id === 'string' && isTeam(entry.team) && isNumber(entry.x) && isNumber(entry.y);
}

function isValidTournament(bracket) {
  return isObject(bracket)
    && Array.isArray(bracket.teams) && bracket.teams.length === 4
    && bracket.teams.every((name) => typeof name === 'string')
    && typeof bracket.playerTeam === 'string'
    && typeof bracket.opponent === 'string'
    && isObject(bracket.wins)
    && Array.isArray(bracket.eliminated)
    && (bracket.round === 1 || bracket.round === 2);
}

/**
 * Every field the game reads straight after a restore must be present and
 * sane. A save that fails is dropped: applying it used to leave undefined
 * teams, ends or shot weights that crashed the first frame, and the broken
 * save was written back every few seconds, so each reload crashed again.
 */
export function isValidSnapshot(snapshot) {
  if (!isObject(snapshot)) return false;
  if (snapshot.version !== SNAPSHOT_VERSION) return false;
  if (!RESUMABLE_MODES.includes(snapshot.gameMode)) return false;
  if (!Array.isArray(snapshot.stones) || !snapshot.stones.every(isValidStoneEntry)) return false;
  if (!isCount(snapshot.end) || snapshot.end < 1) return false;
  if (!isCount(snapshot.maxEnds) || snapshot.maxEnds < 1) return false;
  if (!isCount(snapshot.shotNumber)) return false;
  if (!isTeam(snapshot.hammerTeam) || !isTeam(snapshot.currentTeam)) return false;
  if (typeof snapshot.selectedWeight !== 'string' || !Object.hasOwn(SHOT_PRESETS, snapshot.selectedWeight)) return false;
  if (!isNumber(snapshot.aimX) || (snapshot.spin !== 1 && snapshot.spin !== -1)) return false;
  const remaining = snapshot.stonesRemainingByTeam;
  if (!isObject(remaining) || !isCount(remaining.red) || !isCount(remaining.yel)) return false;
  const total = snapshot.totalScore;
  if (!isObject(total) || !isNumber(total.red) || !isNumber(total.yel)) return false;
  const ends = snapshot.scoreByEnd;
  if (!isObject(ends) || !Array.isArray(ends.red) || !Array.isArray(ends.yel)) return false;
  if (!isObject(snapshot.teams) || !TEAM_IDS.every((team) => typeof snapshot.teams[team]?.name === 'string')) return false;
  if (snapshot.gameMode === 'tournament' && !isValidTournament(snapshot.tournament)) return false;
  return true;
}

function serializeStone(stone) {
  return {
    id: stone.id,
    idx: stone.idx,
    team: stone.team,
    x: stone.x,
    y: stone.y,
    removed: stone.removed === true,
    inPlay: stone.inPlay !== false,
  };
}

function reviveStone(entry) {
  return {
    id: entry.id,
    idx: entry.idx,
    team: entry.team,
    x: entry.x,
    y: entry.y,
    vx: 0,
    vy: 0,
    omega: 0,
    radius: PHYSICS.STONE_RADIUS,
    moving: false,
    removed: entry.removed === true,
    inPlay: entry.inPlay !== false,
  };
}

/**
 * Build a plain-data snapshot of the resumable game state, or null when the
 * current state should not be persisted (mid-travel, or a transient mode).
 */
export function buildSnapshot(state) {
  if (state.mode === 'travel') return null;
  if (!RESUMABLE_MODES.includes(state.gameMode)) return null;
  return {
    version: SNAPSHOT_VERSION,
    savedAt: Date.now(),
    gameMode: state.gameMode,
    mode: state.mode === 'game-over' ? 'game-over' : 'aim',
    end: state.end,
    maxEnds: state.maxEnds,
    scoreByEnd: structuredClone(state.scoreByEnd),
    totalScore: { ...state.totalScore },
    hammerTeam: state.hammerTeam,
    currentTeam: state.currentTeam,
    shotNumber: state.shotNumber,
    stonesRemainingByTeam: { ...state.stonesRemainingByTeam },
    stones: state.stones.map(serializeStone),
    teams: structuredClone(state.teams),
    selectedWeight: state.selectedWeight,
    spin: state.spin,
    aimX: state.aimX,
    pebbleWear: state.pebbleWear,
    selectedChallengeId: state.selectedChallengeId,
    challengeResult: state.challengeResult,
    challengeSummary: state.challengeSummary,
    challengeMedal: state.challengeMedal,
    tournament: structuredClone(state.tournament),
    exhibitionDifficulty: state.exhibitionDifficulty,
    aiDifficulty: state.ai.difficulty,
    audioEnabled: state.audio.enabled,
    audioMasterVolume: state.audio.masterVolume,
    preferredCameraMode: state.preferredCameraMode,
    stats: structuredClone(state.stats),
  };
}

/**
 * Apply a snapshot produced by buildSnapshot onto a freshly created state.
 */
export function applySnapshot(state, snapshot) {
  state.gameMode = snapshot.gameMode;
  state.end = snapshot.end;
  state.maxEnds = snapshot.maxEnds;
  state.scoreByEnd = snapshot.scoreByEnd;
  state.totalScore = snapshot.totalScore;
  state.hammerTeam = snapshot.hammerTeam;
  state.currentTeam = snapshot.currentTeam;
  state.shotNumber = snapshot.shotNumber;
  state.stonesRemainingByTeam = snapshot.stonesRemainingByTeam;
  state.stones = snapshot.stones.map(reviveStone);
  state.teams = snapshot.teams;
  state.selectedWeight = snapshot.selectedWeight;
  state.spin = snapshot.spin;
  state.aimX = snapshot.aimX;
  // Saves made before wear was stored resume on freshly pebbled ice.
  if (Number.isFinite(snapshot.pebbleWear)) {
    state.pebbleWear = Math.max(0, Math.min(1, snapshot.pebbleWear));
  }
  state.selectedChallengeId = snapshot.selectedChallengeId ?? state.selectedChallengeId;
  state.challengeResult = snapshot.challengeResult ?? null;
  state.challengeSummary = snapshot.challengeSummary ?? '';
  state.challengeMedal = snapshot.challengeMedal ?? null;
  // Optional fields keep the fresh state's value when a save lacks them.
  if (isValidTournament(snapshot.tournament)) state.tournament = snapshot.tournament;
  if (DIFFICULTIES.includes(snapshot.exhibitionDifficulty)) state.exhibitionDifficulty = snapshot.exhibitionDifficulty;
  if (DIFFICULTIES.includes(snapshot.aiDifficulty)) state.ai.difficulty = snapshot.aiDifficulty;
  state.ai.enabled = !['practice', 'challenge', 'multiplayer'].includes(snapshot.gameMode);
  state.ai.thinking = false;
  state.ai.thinkUntil = 0;
  if (typeof snapshot.audioEnabled === 'boolean') state.audio.enabled = snapshot.audioEnabled;
  if (isNumber(snapshot.audioMasterVolume)) state.audio.masterVolume = Math.max(0, Math.min(1, snapshot.audioMasterVolume));
  if (CAMERA_MODES.includes(snapshot.preferredCameraMode)) state.preferredCameraMode = snapshot.preferredCameraMode;
  state.cameraMode = state.preferredCameraMode;
  if (isObject(snapshot.stats)) {
    state.stats = {
      ...state.stats,
      ...snapshot.stats,
      bestChallenge: isObject(snapshot.stats.bestChallenge) ? snapshot.stats.bestChallenge : {},
    };
  }
  state.multiplayer.enabled = false;
  state.multiplayer.status = 'offline';
  const finished = snapshot.mode === 'game-over';
  const challengeThrown = snapshot.gameMode === 'challenge' && snapshot.stonesRemainingByTeam.red === 0;
  state.mode = finished ? 'game-over' : 'aim';
  state.canThrow = !finished && !challengeThrown;
  state.movingStoneId = null;
  state.lastReleased = null;
  state.shotTypeCommitted = true;
  state.turnCommitted = true;
  state.preview = [];
  state.dirtyPreview = true;
  state.needsRenderSync = true;
  return state;
}

export function saveSnapshot(state, storage = globalThis.localStorage) {
  if (!RESUMABLE_MODES.includes(state.gameMode)) {
    // Hot seat is not resumable. Drop the older save, or the next reload
    // brings back the match the player left instead of what they played.
    clearSnapshot(storage);
    return false;
  }
  const snapshot = buildSnapshot(state);
  if (!snapshot || !storage) return false;
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
    return true;
  } catch {
    return false;
  }
}

export function loadSnapshot(storage = globalThis.localStorage) {
  if (!storage) return null;
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const snapshot = JSON.parse(raw);
    if (isValidSnapshot(snapshot)) return snapshot;
  } catch {
    // unreadable JSON is dropped below like any other bad save
  }
  clearSnapshot(storage);
  return null;
}

export function clearSnapshot(storage = globalThis.localStorage) {
  try {
    storage?.removeItem(STORAGE_KEY);
  } catch {
    // ignore storage failures
  }
}

/**
 * Persist the session on tab hide/close and on a slow interval so a crash,
 * reload, or mobile tab eviction no longer loses the match, bracket, or
 * challenge record.
 */
export function bindPersistence(state, { intervalMs = 5000 } = {}) {
  const save = () => saveSnapshot(state);
  window.addEventListener('pagehide', save);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') save();
  });
  const timer = setInterval(save, intervalMs);
  return () => {
    clearInterval(timer);
    window.removeEventListener('pagehide', save);
  };
}
