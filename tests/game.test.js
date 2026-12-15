import test from "node:test";
import assert from "node:assert/strict";
import {
  A_INDEX,
  LEVELS,
  confirmAction,
  createInitialState,
  isAtCap,
  migrateLegacyState,
  needsDealerConfirmation,
  normalizeState,
  parseStoredState,
  requestAction,
  settingsEqual,
  validSettings
} from "../web/game.js";

function atA(team = "red", attempt = 1) {
  const state = createInitialState();
  state[team] = { level: A_INDEX, attempt };
  state.dealer = team;
  return state;
}

function apply(state, action) {
  const result = requestAction(state, action);
  assert.equal(result.status, "applied");
  return result;
}

test("only the thirteen real levels exist", () => {
  assert.deepEqual(LEVELS, ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"]);
  assert.equal(LEVELS.includes("A1"), false);
});

test("initial and full reset state preserve settings and orientation", () => {
  const state = createInitialState({ maxAttempts: 5, unlimited: false }, "portrait");
  state.red = { level: 8, attempt: 0 };
  state.blue = { level: A_INDEX, attempt: 2 };
  state.dealer = "blue";
  const result = apply(state, { type: "reset" });
  assert.equal(result.state.red.level, 0);
  assert.equal(result.state.blue.level, 0);
  assert.equal(result.state.dealer, "red");
  assert.equal(result.state.settings.maxAttempts, 5);
  assert.equal(result.state.orientation, "portrait");
});

test("ordinary advance changes dealer but correction does not", () => {
  const initial = createInitialState();
  const advanced = apply(initial, { type: "advance", team: "blue" });
  assert.equal(advanced.state.blue.level, 1);
  assert.equal(advanced.state.dealer, "blue");
  const corrected = apply(advanced.state, { type: "previous", team: "red" });
  assert.equal(corrected.effect.denied, true);
  const correctedBlue = apply(advanced.state, { type: "previous", team: "blue" });
  assert.equal(correctedBlue.state.blue.level, 0);
  assert.equal(correctedBlue.state.dealer, "blue");
  const switched = apply(correctedBlue.state, { type: "switch-dealer", team: "red" });
  const redCorrection = apply(switched.state, { type: "previous", team: "blue" });
  assert.equal(redCorrection.state.dealer, "red");
});

test("entering A starts the first attempt and emits the entry effect", () => {
  const state = createInitialState();
  state.red.level = A_INDEX - 1;
  const result = apply(state, { type: "advance", team: "red" });
  assert.equal(result.state.red.level, A_INDEX);
  assert.equal(result.state.red.attempt, 1);
  assert.equal(result.effect.enteredA, true);
  assert.equal(result.state.dealer, "red");
});

test("next and previous attempts have the correct boundaries", () => {
  let state = atA();
  state = apply(state, { type: "advance", team: "red" }).state;
  assert.equal(state.red.attempt, 2);
  state = apply(state, { type: "previous", team: "red" }).state;
  assert.equal(state.red.attempt, 1);
  state = apply(state, { type: "previous", team: "red" }).state;
  assert.equal(state.red.level, A_INDEX - 1);
  assert.equal(state.red.attempt, 0);
  assert.equal(state.dealer, "red");
});

test("finite cap blocks another advance and return-origin resets only that team", () => {
  const state = atA("red", 3);
  state.blue.level = 5;
  assert.equal(isAtCap(state, "red"), true);
  const denied = apply(state, { type: "advance", team: "red" });
  assert.equal(denied.effect.denied, true);
  const failed = apply(state, { type: "return-origin", team: "red" });
  assert.equal(failed.state.red.level, 0);
  assert.equal(failed.state.red.attempt, 0);
  assert.equal(failed.state.blue.level, 5);
  assert.equal(failed.state.dealer, "red");
});

test("return-origin cannot be triggered before the cap or in unlimited mode", () => {
  assert.equal(apply(atA("red", 2), { type: "return-origin", team: "red" }).effect.denied, true);
  const unlimited = atA("red", 3);
  unlimited.settings.unlimited = true;
  const next = apply(unlimited, { type: "advance", team: "red" });
  assert.equal(next.state.red.attempt, 4);
  assert.equal(apply(next.state, { type: "return-origin", team: "red" }).effect.denied, true);
});

test("switching away from a capped dealer requires confirmation and cancel is a no-op", () => {
  const state = atA("red", 3);
  state.blue.level = 4;
  const result = requestAction(state, { type: "switch-dealer", team: "blue" });
  assert.equal(result.status, "confirm");
  assert.equal(result.resetTeam, "red");
  assert.equal(result.state, state);
  assert.equal(result.state.dealer, "red");
  assert.equal(result.state.red.attempt, 3);
  assert.equal(result.state.blue.level, 4);
});

test("confirmed manual switch resets the old dealer and switches dealer", () => {
  const state = atA("red", 3);
  const result = confirmAction(state, { type: "switch-dealer", team: "blue" });
  assert.equal(result.effect.failedTeam, "red");
  assert.equal(result.state.red.level, 0);
  assert.equal(result.state.dealer, "blue");
});

test("confirmed opposing advance resets old dealer and completes the advance", () => {
  const state = atA("red", 3);
  const result = requestAction(state, { type: "advance", team: "blue" });
  assert.equal(result.status, "confirm");
  const confirmed = confirmAction(result.state, result.pendingAction);
  assert.equal(confirmed.state.red.level, 0);
  assert.equal(confirmed.state.blue.level, 1);
  assert.equal(confirmed.state.dealer, "blue");
  assert.equal(confirmed.effect.failedTeam, "red");
});

test("confirmed opposing entry into A performs reset and entry together", () => {
  const state = atA("red", 3);
  state.blue.level = A_INDEX - 1;
  const result = confirmAction(state, { type: "advance", team: "blue" });
  assert.equal(result.state.red.level, 0);
  assert.equal(result.state.blue.level, A_INDEX);
  assert.equal(result.state.blue.attempt, 1);
  assert.equal(result.effect.enteredA, true);
  assert.equal(result.effect.failedTeam, "red");
});

test("capped dealer advancing itself does not open a dealer confirmation", () => {
  const state = atA("red", 2);
  const result = requestAction(state, { type: "advance", team: "red" });
  assert.equal(result.status, "applied");
  assert.equal(result.state.red.attempt, 3);
});

test("unlimited mode never requests cap confirmation", () => {
  const state = atA("red", 99);
  state.settings.unlimited = true;
  assert.equal(needsDealerConfirmation(state, "blue"), false);
  assert.equal(requestAction(state, { type: "switch-dealer", team: "blue" }).status, "applied");
});

test("victory is only valid at A and starts a fresh game", () => {
  assert.equal(apply(createInitialState(), { type: "victory", team: "red" }).effect.denied, true);
  const state = atA("blue", 2);
  state.settings.maxAttempts = 7;
  state.orientation = "portrait";
  const result = apply(state, { type: "victory", team: "blue" });
  assert.equal(result.state.red.level, 0);
  assert.equal(result.state.blue.level, 0);
  assert.equal(result.state.dealer, "red");
  assert.equal(result.state.settings.maxAttempts, 7);
  assert.equal(result.state.orientation, "portrait");
});

test("settings validation requires a safe positive integer and boolean", () => {
  assert.equal(validSettings({ maxAttempts: 3, unlimited: false }), true);
  for (const value of [0, -1, 1.5, NaN, Infinity, "3", null]) {
    assert.equal(validSettings({ maxAttempts: value, unlimited: false }), false);
  }
  assert.equal(validSettings({ maxAttempts: 3, unlimited: "false" }), false);
  assert.equal(settingsEqual({ maxAttempts: 3, unlimited: false }, { maxAttempts: 3, unlimited: false }), true);
});

test("saving changed settings applies them and resets the score", () => {
  const state = atA("red", 2);
  state.orientation = "portrait";
  const result = apply(state, { type: "settings", settings: { maxAttempts: 4, unlimited: true } });
  assert.equal(result.state.settings.maxAttempts, 4);
  assert.equal(result.state.settings.unlimited, true);
  assert.equal(result.state.red.level, 0);
  assert.equal(result.state.dealer, "red");
  assert.equal(result.state.orientation, "portrait");
});

test("legacy A1/A2/A3 migrate to A attempts", () => {
  const migrated = migrateLegacyState({ red: 12, blue: 14 });
  assert.deepEqual(migrated.red, { level: A_INDEX, attempt: 1 });
  assert.deepEqual(migrated.blue, { level: A_INDEX, attempt: 3 });
  assert.equal(migrated.dealer, "red");
});

test("stored state parsing prefers v2 and falls back safely", () => {
  const current = createInitialState({ maxAttempts: 6, unlimited: false }, "portrait");
  current.dealer = "blue";
  const parsed = parseStoredState(JSON.stringify(current), JSON.stringify({ red: 13, blue: 0 }));
  assert.equal(parsed.settings.maxAttempts, 6);
  assert.equal(parsed.dealer, "blue");
  assert.equal(parsed.orientation, "portrait");
  const legacy = parseStoredState("broken", JSON.stringify({ red: 13, blue: 0 }));
  assert.equal(legacy.red.attempt, 2);
  const fallback = parseStoredState("broken", "broken");
  assert.deepEqual(fallback, createInitialState());
});

test("normalization repairs invalid team and attempt data", () => {
  const state = normalizeState({
    red: { level: 99, attempt: -2 },
    blue: { level: A_INDEX, attempt: 0 },
    dealer: "nobody",
    settings: { maxAttempts: -5, unlimited: true },
    orientation: "diagonal"
  });
  assert.equal(state.red.level, 0);
  assert.equal(state.blue.attempt, 1);
  assert.equal(state.dealer, "red");
  assert.equal(state.settings.maxAttempts, 3);
  assert.equal(state.orientation, "landscape");
});
