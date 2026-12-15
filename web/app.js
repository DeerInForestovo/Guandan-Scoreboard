import {
  A_INDEX,
  LEGACY_STORAGE_KEY,
  LEVELS,
  STATE_STORAGE_KEY,
  TEAMS,
  confirmAction,
  isAtCap,
  parseStoredState,
  requestAction,
  settingsEqual,
  validSettings
} from "./game.js";

const HOLD_DURATION = 1000;
const RESET_HOLD_DURATION = 1500;
const RING_LENGTH = 113.1;
const shell = document.getElementById("app-shell");
const board = document.getElementById("board");
const particleLayer = document.getElementById("particle-layer");
const announcer = document.getElementById("announcer");
const resetButton = document.getElementById("reset-button");
const resetRing = document.getElementById("reset-ring-progress");
const orientationButton = document.getElementById("orientation-button");
const confirmLayer = document.getElementById("dealer-confirm");
const confirmMessage = document.getElementById("confirm-message");
const entryOverlay = document.getElementById("entry-overlay");
const victoryOverlay = document.getElementById("victory-overlay");
const settingsScreen = document.getElementById("settings-screen");
const scoreScreen = document.getElementById("score-screen");
const attemptInput = document.getElementById("attempt-input");
const unlimitedInput = document.getElementById("unlimited-input");
const saveSettingsButton = document.getElementById("save-settings");
const nativeOrientation = window.AndroidOrientation && typeof window.AndroidOrientation.setOrientation === "function"
  ? window.AndroidOrientation
  : null;

const ui = Object.fromEntries(TEAMS.map(team => [team, {
  card: document.getElementById(`${team}-card`),
  score: document.getElementById(`${team}-score`),
  attempt: document.getElementById(`${team}-attempt`),
  dealer: document.getElementById(`${team}-dealer`),
  victory: document.getElementById(`${team}-victory`),
  plus: document.getElementById(`${team}-plus`),
  minus: document.getElementById(`${team}-minus`),
  ladder: document.getElementById(`${team}-ladder`),
  progress: document.getElementById(`${team}-progress`),
  effects: document.getElementById(`${team}-effects`)
}]));

let state = loadState();
let hold = null;
let pendingAction = null;
let entryTimer = 0;
let entryLeaveTimer = 0;
const suppressClickUntil = new WeakMap();

function loadState() {
  try {
    return parseStoredState(localStorage.getItem(STATE_STORAGE_KEY), localStorage.getItem(LEGACY_STORAGE_KEY));
  } catch {
    return parseStoredState(null);
  }
}

function saveState() {
  try {
    localStorage.setItem(STATE_STORAGE_KEY, JSON.stringify(state));
  } catch {}
}

function teamName(team) {
  return team === "red" ? "红队" : "蓝队";
}

function announce(message) {
  announcer.textContent = "";
  window.setTimeout(() => { announcer.textContent = message; }, 20);
}

function buildLadders() {
  for (const team of TEAMS) {
    const fragment = document.createDocumentFragment();
    LEVELS.forEach((level, index) => {
      const chip = document.createElement("span");
      chip.className = "level-chip";
      chip.textContent = level;
      chip.dataset.index = String(index);
      fragment.appendChild(chip);
    });
    ui[team].ladder.appendChild(fragment);
  }
}

function render() {
  shell.dataset.orientation = state.orientation;
  const nextOrientation = state.orientation === "landscape" ? "竖屏" : "横屏";
  orientationButton.setAttribute("aria-label", `切换${nextOrientation}`);
  orientationButton.title = `切换${nextOrientation}`;

  for (const team of TEAMS) {
    const elements = ui[team];
    const teamState = state[team];
    const atA = teamState.level === A_INDEX;
    const atCap = isAtCap(state, team);
    const isDealer = state.dealer === team;
    const label = elements.plus.querySelector(".button-label");
    const symbol = elements.plus.querySelector(".button-symbol");

    elements.score.textContent = LEVELS[teamState.level];
    elements.score.setAttribute("aria-label", `${teamName(team)}当前 ${LEVELS[teamState.level]}${atA ? `，第 ${teamState.attempt} 次尖刀` : ""}`);
    elements.attempt.style.visibility = atA ? "visible" : "hidden";
    elements.attempt.setAttribute("aria-hidden", String(!atA));
    elements.attempt.textContent = `第 ${teamState.attempt} 次尖刀`;
    elements.card.classList.toggle("is-dealer", isDealer);
    elements.dealer.disabled = isDealer;
    elements.dealer.textContent = isDealer ? "庄" : "切换庄";
    elements.dealer.setAttribute("aria-label", isDealer ? `${teamName(team)}是庄家` : `切换${teamName(team)}为庄家`);
    elements.victory.style.visibility = atA ? "visible" : "hidden";
    elements.victory.setAttribute("aria-hidden", String(!atA));
    elements.victory.disabled = !atA;
    elements.plus.classList.toggle("is-origin", atCap);
    elements.plus.classList.toggle("hold-button", atCap);

    if (atCap) {
      label.textContent = "回到原点";
      symbol.textContent = "↺";
      elements.plus.dataset.holdAction = "return-origin";
      elements.plus.setAttribute("aria-label", `长按让${teamName(team)}回到 2`);
    } else {
      delete elements.plus.dataset.holdAction;
      label.textContent = atA ? "下一次尖刀" : "加分";
      symbol.textContent = atA ? "↗" : "+";
      elements.plus.setAttribute("aria-label", atA ? `${teamName(team)}下一次尖刀` : `${teamName(team)}加分`);
    }
    const previousLabel = atA ? teamState.attempt === 1 ? "回到 K" : "上一次尖刀" : "减分";
    elements.minus.querySelector(".button-label").textContent = previousLabel;
    elements.minus.setAttribute("aria-label", `${teamName(team)}${previousLabel}`);
    elements.progress.textContent = `${String(teamState.level + 1).padStart(2, "0")} / ${LEVELS.length}`;
    elements.ladder.querySelectorAll(".level-chip").forEach((chip, index) => {
      chip.classList.toggle("complete", index < teamState.level);
      chip.classList.toggle("current", index === teamState.level);
      if (index === teamState.level) chip.setAttribute("aria-current", "step");
      else chip.removeAttribute("aria-current");
    });
  }
}

function restartAnimation(element, className, duration = 550) {
  element.classList.remove("pop-up", "drop-down", "denied", "flash-up", "flash-down", "failure", "reset-wave");
  void element.offsetWidth;
  element.classList.add(className);
  window.setTimeout(() => element.classList.remove(className), duration);
}

function localCenter(element, container) {
  let x = element.offsetWidth / 2;
  let y = element.offsetHeight / 2;
  let node = element;
  while (node && node !== container) {
    x += node.offsetLeft;
    y += node.offsetTop;
    node = node.offsetParent;
  }
  return { x, y };
}

function spawnParticles(origin, team, direction = 1, amount = 13, container = particleLayer) {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const color = team === "red" ? "255,73,103" : team === "blue" ? "57,135,255" : "242,207,133";
  for (let i = 0; i < amount; i += 1) {
    const particle = document.createElement("i");
    const spread = amount > 20 ? Math.min(280, shell.clientWidth * .5) : 145;
    particle.className = `particle${i % 4 === 0 ? " diamond" : ""}`;
    particle.style.left = `${origin.x + (Math.random() - .5) * 42}px`;
    particle.style.top = `${origin.y + (Math.random() - .5) * 18}px`;
    particle.style.setProperty("--team-rgb", color);
    particle.style.setProperty("--size", `${5 + Math.random() * 10}px`);
    particle.style.setProperty("--tx", `${(Math.random() - .5) * spread}px`);
    particle.style.setProperty("--ty", `${direction >= 0 ? -(55 + Math.random() * 125) : (35 + Math.random() * 80)}px`);
    particle.style.setProperty("--spin", `${(Math.random() - .5) * 500}deg`);
    particle.style.setProperty("--duration", `${.62 + Math.random() * .5}s`);
    particle.style.setProperty("--delay", `${Math.random() * .1}s`);
    container.appendChild(particle);
    window.setTimeout(() => particle.remove(), 1300);
  }
}

function showDelta(team, direction) {
  const elements = ui[team];
  const delta = document.createElement("span");
  const origin = localCenter(elements.score, elements.effects);
  delta.className = "floating-delta";
  delta.textContent = direction > 0 ? "+1" : "−1";
  delta.style.left = `${origin.x + 45}px`;
  delta.style.top = `${origin.y}px`;
  delta.style.setProperty("--team-bright", team === "red" ? "#ff879a" : "#82bcff");
  delta.style.setProperty("--team-rgb", team === "red" ? "255,73,103" : "57,135,255");
  elements.effects.appendChild(delta);
  window.setTimeout(() => delta.remove(), 800);
}

function animateScore(team, direction, sourceButton) {
  const elements = ui[team];
  restartAnimation(elements.score, direction > 0 ? "pop-up" : "drop-down");
  restartAnimation(elements.card, direction > 0 ? "flash-up" : "flash-down");
  if (sourceButton) spawnParticles(localCenter(sourceButton, particleLayer), team, direction);
  showDelta(team, direction);
}

function animateFailure(team) {
  const elements = ui[team];
  restartAnimation(elements.card, "failure", 900);
  restartAnimation(elements.score, "drop-down");
  spawnParticles(localCenter(elements.score, elements.effects), team, -1, 25, elements.effects);
  announce(`${teamName(team)}回到 2`);
}

function showEntry(team) {
  window.clearTimeout(entryTimer);
  window.clearTimeout(entryLeaveTimer);
  entryOverlay.hidden = true;
  entryOverlay.classList.remove("is-leaving");
  entryOverlay.dataset.team = team;
  document.getElementById("entry-team").textContent = teamName(team);
  document.getElementById("entry-attempt").textContent = `第 ${state[team].attempt} 次尖刀`;
  entryOverlay.querySelector(".entry-card-icon").textContent = team === "red" ? "♥" : "♠";
  void entryOverlay.offsetWidth;
  entryOverlay.hidden = false;
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const duration = reducedMotion ? 180 : 1350;
  const fadeDuration = reducedMotion ? 20 : 350;
  entryLeaveTimer = window.setTimeout(() => entryOverlay.classList.add("is-leaving"), duration - fadeDuration);
  entryTimer = window.setTimeout(() => {
    entryOverlay.hidden = true;
    entryOverlay.classList.remove("is-leaving");
  }, duration);
  announce(`${teamName(team)}第 ${state[team].attempt} 次尖刀`);
}

function showVictory(team) {
  victoryOverlay.hidden = true;
  victoryOverlay.classList.remove("is-leaving");
  victoryOverlay.dataset.team = team;
  document.getElementById("victory-team").textContent = `${teamName(team)}获胜`;
  void victoryOverlay.offsetWidth;
  victoryOverlay.hidden = false;
  spawnParticles({ x: shell.clientWidth / 2, y: shell.clientHeight * .4 }, team, 1, 36);
  announce(`${teamName(team)}获得胜利，点击开始新一局`);
}

function applyResult(result, sourceButton) {
  if (result.effect.denied) {
    if (result.effect.team) restartAnimation(ui[result.effect.team].score, "denied", 380);
    return;
  }
  const previous = state;
  state = result.state;
  saveState();
  render();

  if (result.effect.failedTeam) animateFailure(result.effect.failedTeam);
  if (result.effect.type === "orientation") applyOrientationLayout(true);
  if (["reset", "settings", "victory"].includes(result.effect.type)) restartAnimation(board, "reset-wave", 700);
  if (result.effect.type === "advance" && result.effect.changed) {
    if (state[result.effect.team].level === A_INDEX) showEntry(result.effect.team);
    else animateScore(result.effect.team, 1, sourceButton);
  }
  if (result.effect.type === "previous" && result.effect.changed) animateScore(result.effect.team, -1, sourceButton);
  if (result.effect.type === "return-origin" && result.effect.changed) animateFailure(result.effect.team);
  if (result.effect.type === "victory" && result.effect.changed) showVictory(result.effect.team);
  if (result.effect.type === "reset") announce("记分板已重置，红队为庄家");
  if (result.effect.type === "settings") syncSettingsDraft();
  if (previous.dealer !== state.dealer && !result.effect.type.includes("advance")) announce(`${teamName(state.dealer)}成为庄家`);
}

function perform(action, sourceButton = null) {
  const result = requestAction(state, action);
  if (result.status === "confirm") {
    pendingAction = result.pendingAction;
    const name = teamName(result.resetTeam);
    confirmMessage.textContent = `当前${name}已经来到尖刀次数上限，切换庄家会导致${name}回到 2 分，是否继续？`;
    confirmLayer.hidden = false;
    document.getElementById("confirm-accept").focus();
    return;
  }
  applyResult(result, sourceButton);
}

function closeConfirmation() {
  pendingAction = null;
  confirmLayer.hidden = true;
}

function updateHoldProgress(button, progress) {
  button.style.setProperty("--hold-progress", String(progress));
  if (button === resetButton) resetRing.style.strokeDashoffset = String(RING_LENGTH * (1 - progress));
}

function cancelHold() {
  if (!hold) return;
  cancelAnimationFrame(hold.frame);
  updateHoldProgress(hold.button, 0);
  hold.button.classList.remove("is-holding");
  hold = null;
}

function completeHold() {
  if (!hold) return;
  const button = hold.button;
  const action = { type: button.dataset.holdAction };
  if (button.dataset.team) action.team = button.dataset.team;
  suppressClickUntil.set(button, performance.now() + 600);
  cancelHold();
  perform(action, button);
}

function startHold(button, event) {
  if (hold || !button.dataset.holdAction || button.disabled || !confirmLayer.hidden || !entryOverlay.hidden || !victoryOverlay.hidden) return;
  if (event.pointerType === "mouse" && event.button !== 0) return;
  event.preventDefault();
  hold = { button, pointerId: event.pointerId, start: performance.now(), frame: 0 };
  try { button.setPointerCapture(event.pointerId); } catch {}
  button.classList.add("is-holding");
  updateHoldProgress(button, 0);
  const tick = now => {
    if (!hold) return;
    const duration = button === resetButton ? RESET_HOLD_DURATION : HOLD_DURATION;
    const progress = Math.min(1, (now - hold.start) / duration);
    updateHoldProgress(button, progress);
    if (progress >= 1) completeHold();
    else hold.frame = requestAnimationFrame(tick);
  };
  hold.frame = requestAnimationFrame(tick);
}

function applyOrientationLayout(animate = false) {
  shell.classList.toggle("is-pwa", !nativeOrientation);
  shell.classList.toggle("orientation-animated", animate);
  if (nativeOrientation) {
    shell.style.width = "100%";
    shell.style.height = "100%";
    shell.style.left = "0";
    shell.style.top = "0";
    shell.style.transform = "none";
    nativeOrientation.setOrientation(state.orientation);
  } else {
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const physicalLandscape = viewportWidth >= viewportHeight;
    const desiredLandscape = state.orientation === "landscape";
    const rotate = physicalLandscape !== desiredLandscape;
    const logicalWidth = rotate ? viewportHeight : viewportWidth;
    const logicalHeight = rotate ? viewportWidth : viewportHeight;
    shell.style.width = `${logicalWidth}px`;
    shell.style.height = `${logicalHeight}px`;
    shell.style.left = "50%";
    shell.style.top = "50%";
    shell.style.transform = `translate(-50%, -50%) rotate(${rotate ? 90 : 0}deg)`;
  }
  if (animate) window.setTimeout(() => shell.classList.remove("orientation-animated"), 460);
}

function syncSettingsDraft() {
  attemptInput.value = String(state.settings.maxAttempts);
  unlimitedInput.checked = state.settings.unlimited;
  updateSettingsControls();
}

function updateSettingsControls() {
  const raw = attemptInput.value;
  const draft = { maxAttempts: Number(raw), unlimited: unlimitedInput.checked };
  const valid = raw.trim() !== "" && validSettings(draft);
  const dirty = raw !== String(state.settings.maxAttempts) || unlimitedInput.checked !== state.settings.unlimited;
  attemptInput.disabled = draft.unlimited;
  document.getElementById("attempt-minus").disabled = draft.unlimited || (valid && draft.maxAttempts <= 1);
  document.getElementById("attempt-plus").disabled = draft.unlimited;
  attemptInput.setAttribute("aria-invalid", String(!valid));
  saveSettingsButton.hidden = !dirty;
  saveSettingsButton.disabled = !valid;
}

function openSettings() {
  cancelHold();
  syncSettingsDraft();
  scoreScreen.hidden = true;
  settingsScreen.hidden = false;
  document.getElementById("settings-back").focus();
}

function closeSettings() {
  settingsScreen.hidden = true;
  scoreScreen.hidden = false;
  document.getElementById("settings-button").focus();
}

for (const team of TEAMS) {
  ui[team].plus.addEventListener("click", event => {
    if (ui[team].plus.dataset.holdAction || performance.now() < (suppressClickUntil.get(ui[team].plus) || 0)) return;
    perform({ type: "advance", team }, event.currentTarget);
  });
  ui[team].minus.addEventListener("click", event => perform({ type: "previous", team }, event.currentTarget));
  ui[team].dealer.addEventListener("click", () => perform({ type: "switch-dealer", team }));
  ui[team].victory.addEventListener("click", event => {
    if (performance.now() < (suppressClickUntil.get(event.currentTarget) || 0)) return;
    event.preventDefault();
  });
}

shell.addEventListener("pointerdown", event => {
  const button = event.target.closest("[data-hold-action]");
  if (button) startHold(button, event);
});
shell.addEventListener("pointerup", event => {
  if (hold && hold.pointerId === event.pointerId) {
    suppressClickUntil.set(hold.button, performance.now() + 250);
    cancelHold();
  }
});
shell.addEventListener("pointercancel", cancelHold);
shell.addEventListener("lostpointercapture", event => {
  if (hold && hold.pointerId === event.pointerId) cancelHold();
});
shell.addEventListener("pointermove", event => {
  if (!hold || hold.pointerId !== event.pointerId) return;
  const rect = hold.button.getBoundingClientRect();
  const margin = 14;
  if (event.clientX < rect.left - margin || event.clientX > rect.right + margin || event.clientY < rect.top - margin || event.clientY > rect.bottom + margin) cancelHold();
});
shell.addEventListener("contextmenu", event => {
  if (event.target.closest("button")) event.preventDefault();
});
resetButton.addEventListener("click", event => event.preventDefault());

orientationButton.addEventListener("click", () => {
  perform({ type: "orientation", orientation: state.orientation === "landscape" ? "portrait" : "landscape" });
});

document.getElementById("new-game-button").addEventListener("click", () => {
  victoryOverlay.classList.add("is-leaving");
  const delay = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 20 : 350;
  window.setTimeout(() => {
    victoryOverlay.hidden = true;
    victoryOverlay.classList.remove("is-leaving");
    restartAnimation(board, "reset-wave", 700);
  }, delay);
});

document.getElementById("settings-button").addEventListener("click", openSettings);
document.getElementById("settings-back").addEventListener("click", closeSettings);
document.getElementById("confirm-cancel").addEventListener("click", closeConfirmation);
document.getElementById("confirm-accept").addEventListener("click", () => {
  if (!pendingAction) return closeConfirmation();
  const action = pendingAction;
  closeConfirmation();
  applyResult(confirmAction(state, action), action.team ? ui[action.team].plus : null);
});
confirmLayer.addEventListener("click", event => {
  if (event.target === confirmLayer) closeConfirmation();
});

attemptInput.addEventListener("input", () => {
  attemptInput.value = attemptInput.value.replace(/[^0-9]/g, "");
  updateSettingsControls();
});
unlimitedInput.addEventListener("change", updateSettingsControls);
document.getElementById("attempt-minus").addEventListener("click", () => {
  const value = Number(attemptInput.value);
  attemptInput.value = String(Number.isSafeInteger(value) && value > 1 ? value - 1 : 1);
  updateSettingsControls();
});
document.getElementById("attempt-plus").addEventListener("click", () => {
  const value = Number(attemptInput.value);
  attemptInput.value = String(Number.isSafeInteger(value) && value > 0 ? value + 1 : 1);
  updateSettingsControls();
});
saveSettingsButton.addEventListener("click", () => {
  const settings = { maxAttempts: Number(attemptInput.value), unlimited: unlimitedInput.checked };
  if (!validSettings(settings) || settingsEqual(settings, state.settings)) return;
  perform({ type: "settings", settings });
});

window.addEventListener("blur", cancelHold);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) cancelHold();
});
window.addEventListener("pagehide", saveState);
window.addEventListener("resize", () => applyOrientationLayout(false));
window.addEventListener("orientationchange", () => window.setTimeout(() => applyOrientationLayout(false), 80));
window.visualViewport?.addEventListener("resize", () => applyOrientationLayout(false));
document.addEventListener("keydown", event => {
  if (event.key !== "Escape") return;
  if (!confirmLayer.hidden) closeConfirmation();
  else if (!settingsScreen.hidden) closeSettings();
});

buildLadders();
render();
applyOrientationLayout(false);
saveState();

if (!nativeOrientation && "serviceWorker" in navigator && location.protocol.startsWith("http")) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(error => console.warn("离线缓存未能启用", error));
  });
}
