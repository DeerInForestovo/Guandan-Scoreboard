export const LEVELS = Object.freeze(["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"]);
export const TEAMS = Object.freeze(["red", "blue"]);
export const STATE_STORAGE_KEY = "guandan-scoreboard:v2";
export const LEGACY_STORAGE_KEY = "guandan-scoreboard:pwa:v1";
export const A_INDEX = LEVELS.length - 1;

const clone = value => structuredClone(value);
const otherTeam = team => team === "red" ? "blue" : "red";
const validTeam = team => TEAMS.includes(team);
const positiveInteger = value => Number.isSafeInteger(value) && value > 0;

export function createInitialState(settings = {}, orientation = "landscape") {
  return {
    version: 2,
    red: { level: 0, attempt: 0 },
    blue: { level: 0, attempt: 0 },
    dealer: "red",
    settings: {
      maxAttempts: positiveInteger(settings.maxAttempts) ? settings.maxAttempts : 3,
      unlimited: settings.unlimited === true
    },
    orientation: orientation === "portrait" ? "portrait" : "landscape"
  };
}

export function normalizeState(value) {
  if (!value || typeof value !== "object") return createInitialState();
  const normalized = createInitialState(value.settings, value.orientation);
  normalized.dealer = validTeam(value.dealer) ? value.dealer : "red";
  for (const team of TEAMS) {
    const saved = value[team];
    if (!saved || !Number.isInteger(saved.level) || saved.level < 0 || saved.level > A_INDEX) continue;
    normalized[team].level = saved.level;
    normalized[team].attempt = saved.level === A_INDEX
      ? positiveInteger(saved.attempt) ? saved.attempt : 1
      : 0;
  }
  return normalized;
}

export function migrateLegacyState(value) {
  const migrated = createInitialState();
  if (!value || typeof value !== "object") return migrated;
  for (const team of TEAMS) {
    const oldIndex = value[team];
    if (!Number.isInteger(oldIndex) || oldIndex < 0 || oldIndex > 14) continue;
    migrated[team].level = Math.min(oldIndex, A_INDEX);
    migrated[team].attempt = oldIndex >= A_INDEX ? oldIndex - A_INDEX + 1 : 0;
  }
  return migrated;
}

export function parseStoredState(currentText, legacyText = null) {
  try {
    const current = JSON.parse(currentText);
    if (current) return normalizeState(current);
  } catch {}
  try {
    const legacy = JSON.parse(legacyText);
    if (legacy) return migrateLegacyState(legacy);
  } catch {}
  return createInitialState();
}

export function isAtCap(state, team) {
  return state[team].level === A_INDEX
    && !state.settings.unlimited
    && state[team].attempt >= state.settings.maxAttempts;
}

export function needsDealerConfirmation(state, targetDealer) {
  return validTeam(targetDealer)
    && targetDealer !== state.dealer
    && isAtCap(state, state.dealer);
}

function resetTeam(next, team) {
  next[team] = { level: 0, attempt: 0 };
}

function applyAction(state, action) {
  const next = clone(state);
  const effect = {
    type: action.type,
    team: action.team ?? null,
    enteredA: false,
    changed: false,
    denied: false
  };

  if (action.type === "reset") {
    return {
      state: createInitialState(state.settings, state.orientation),
      effect: { ...effect, changed: true }
    };
  }

  if (action.type === "orientation") {
    next.orientation = action.orientation === "portrait" ? "portrait" : "landscape";
    effect.changed = next.orientation !== state.orientation;
    return { state: next, effect };
  }

  if (action.type === "settings") {
    if (!validSettings(action.settings)) {
      effect.denied = true;
      return { state, effect };
    }
    next.settings = { maxAttempts: action.settings.maxAttempts, unlimited: action.settings.unlimited };
    return {
      state: createInitialState(next.settings, state.orientation),
      effect: { ...effect, changed: true }
    };
  }

  if (!validTeam(action.team)) {
    effect.denied = true;
    return { state, effect };
  }

  if (action.type === "switch-dealer") {
    effect.changed = state.dealer !== action.team;
    next.dealer = action.team;
    return { state: next, effect };
  }

  if (action.type === "advance") {
    const team = next[action.team];
    if (isAtCap(next, action.team)) {
      effect.denied = true;
      return { state, effect };
    }
    next.dealer = action.team;
    effect.changed = true;
    if (team.level < A_INDEX) {
      team.level += 1;
      if (team.level === A_INDEX) {
        team.attempt = 1;
        effect.enteredA = true;
      }
    } else {
      team.attempt += 1;
    }
    return { state: next, effect };
  }

  if (action.type === "previous") {
    const team = next[action.team];
    if (team.level === A_INDEX) {
      if (team.attempt > 1) team.attempt -= 1;
      else {
        team.level = A_INDEX - 1;
        team.attempt = 0;
      }
      effect.changed = true;
    } else if (team.level > 0) {
      team.level -= 1;
      effect.changed = true;
    } else {
      effect.denied = true;
      return { state, effect };
    }
    return { state: next, effect };
  }

  if (action.type === "return-origin") {
    if (!isAtCap(next, action.team)) {
      effect.denied = true;
      return { state, effect };
    }
    resetTeam(next, action.team);
    effect.changed = true;
    return { state: next, effect };
  }

  if (action.type === "victory") {
    if (next[action.team].level !== A_INDEX) {
      effect.denied = true;
      return { state, effect };
    }
    return {
      state: createInitialState(state.settings, state.orientation),
      effect: { ...effect, changed: true }
    };
  }

  effect.denied = true;
  return { state, effect };
}

export function requestAction(state, action) {
  if ((action.type === "advance" || action.type === "switch-dealer")
      && needsDealerConfirmation(state, action.team)) {
    return {
      status: "confirm",
      state,
      pendingAction: clone(action),
      resetTeam: state.dealer,
      otherTeam: otherTeam(state.dealer)
    };
  }
  return { status: "applied", ...applyAction(state, action) };
}

export function confirmAction(state, pendingAction) {
  if (!needsDealerConfirmation(state, pendingAction.team)) {
    return { status: "applied", ...applyAction(state, pendingAction) };
  }
  const failedTeam = state.dealer;
  const intermediate = clone(state);
  resetTeam(intermediate, failedTeam);
  const result = applyAction(intermediate, pendingAction);
  return {
    status: "applied",
    state: result.state,
    effect: { ...result.effect, failedTeam }
  };
}

export function validSettings(settings) {
  return settings
    && positiveInteger(settings.maxAttempts)
    && typeof settings.unlimited === "boolean";
}

export function settingsEqual(a, b) {
  return a.maxAttempts === b.maxAttempts && a.unlimited === b.unlimited;
}
