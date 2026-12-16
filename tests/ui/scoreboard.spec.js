import { test, expect } from "@playwright/test";

async function touchHold(page, selector, duration = 1650) {
  const locator = page.locator(selector);
  await expect(locator).toBeVisible();
  const box = await locator.boundingBox();
  if (!box) throw new Error(`No bounding box for ${selector}`);
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  const session = await page.context().newCDPSession(page);
  await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  await page.waitForTimeout(duration);
  await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await session.detach();
}

async function enterA(page, team = "red") {
  const plus = page.locator(`#${team}-plus`);
  for (let index = 0; index < 12; index += 1) await plus.tap();
  await expect(page.locator(`#${team}-score`)).toHaveText("A");
  await expect(page.locator("#entry-overlay")).toBeVisible();
  await expect(page.locator("#entry-overlay")).toBeHidden();
}

async function reachCap(page, team = "red", cap = 3) {
  await enterA(page, team);
  for (let attempt = 1; attempt < cap; attempt += 1) {
    await page.locator(`#${team}-plus`).tap();
    await expect(page.locator("#entry-overlay")).toBeHidden();
  }
  await expect(page.locator(`#${team}-plus .button-label`)).toHaveText("回到原点");
}

test.beforeEach(async ({ page }) => {
  page.on("dialog", dialog => {
    throw new Error(`Unexpected native dialog: ${dialog.message()}`);
  });
  await page.goto("/");
});

test("Chinese UI has thirteen levels and consistent basic elements", async ({ page }) => {
  await expect(page.getByRole("heading", { name: "掼蛋记分板", exact: true })).toBeVisible();
  await expect(page.locator("meta[name='apple-mobile-web-app-status-bar-style']")).toHaveAttribute("content", "black");
  await expect(page.locator("meta[name='viewport']")).toHaveAttribute("content", /maximum-scale=1\.0, user-scalable=no/);
  await expect(page.locator("body")).toHaveCSS("touch-action", "none");
  const gesturesBlocked = await page.evaluate(() => {
    const gesture = new Event("gesturestart", { cancelable: true });
    const doubleClick = new Event("dblclick", { cancelable: true });
    document.dispatchEvent(gesture);
    document.dispatchEvent(doubleClick);
    return gesture.defaultPrevented && doubleClick.defaultPrevented;
  });
  expect(gesturesBlocked).toBe(true);
  await expect(page.locator(".brand-mark")).toBeVisible();
  await expect(page.locator("#red-card .score-kicker")).toHaveText("当前级数");
  await expect(page.locator(".ladder-wrap")).toHaveCount(0);
  await expect(page.locator("#red-victory")).toBeVisible();
  await expect(page.locator("#red-victory")).toBeDisabled();
  await expect(page.locator(".versus")).toBeVisible();
  const resetWrap = await page.locator(".reset-ring-wrap").boundingBox();
  const resetIcon = await page.locator(".reset-icon").boundingBox();
  expect(Math.abs(resetWrap.x + resetWrap.width / 2 - resetIcon.x - resetIcon.width / 2)).toBeLessThanOrEqual(.1);
  expect(Math.abs(resetWrap.y + resetWrap.height / 2 - resetIcon.y - resetIcon.height / 2)).toBeLessThanOrEqual(.1);
  await expect(page.locator("#red-dealer")).toHaveText("庄");
  await expect(page.locator("#red-dealer")).toBeDisabled();
  await expect(page.locator("#blue-dealer")).toHaveText("切换庄");
  const text = await page.locator("body").innerText();
  for (const removed of ["THE LEVEL RACE", "RED TEAM", "BLUE TEAM", "GUAN DAN", "下一级", "长按右上角", "A1", "A2", "A3"]) {
    expect(text).not.toContain(removed);
  }
});

test("advance changes dealer while correction leaves it unchanged", async ({ page }) => {
  await page.locator("#blue-plus").tap();
  await expect(page.locator("#blue-score")).toHaveText("3");
  await expect(page.locator("#blue-dealer")).toHaveText("庄");
  await expect(page.locator("#red-card")).not.toHaveClass(/is-dealer/);
  await expect(page.locator("#blue-card")).toHaveClass(/is-dealer/);
  await expect(page.locator("#red-card")).toHaveCSS("filter", "none");
  await expect(page.locator("#blue-card")).toHaveCSS("filter", "none");
  const dealerAnimation = await page.locator("#blue-card .dealer-frame").evaluate(element => getComputedStyle(element).animationName);
  expect(dealerAnimation).toBe("dealerPulse");
  await page.locator("#blue-minus").tap();
  await expect(page.locator("#blue-score")).toHaveText("2");
  await expect(page.locator("#blue-dealer")).toHaveText("庄");
  await page.locator("#red-minus").tap();
  await expect(page.locator("#blue-dealer")).toHaveText("庄");
  await page.locator("#red-dealer").tap();
  await expect(page.locator("#red-dealer")).toHaveText("庄");
});

test("A entry, next attempt, previous attempt and return to K", async ({ page }) => {
  await enterA(page);
  await expect(page.locator("#red-attempt")).toHaveText("第 1 次尖刀");
  await expect(page.locator("#red-victory")).toBeVisible();
  await expect(page.locator("#red-plus .button-label")).toHaveText("下一次尖刀");
  await expect(page.locator("#red-plus .origin-icon")).toBeVisible();
  await expect(page.locator("#red-plus .button-symbol")).not.toContainText("↗");
  await expect(page.locator("#red-minus .button-label")).toHaveText("回到 K");
  await page.locator("#red-plus").tap();
  await expect(page.locator("#entry-team")).toHaveText("红队");
  await expect(page.locator("#entry-attempt")).toHaveText("第 2 次尖刀");
  await expect(page.locator("#entry-overlay")).toBeHidden();
  await page.locator("#red-minus").tap();
  await expect(page.locator("#red-attempt")).toHaveText("第 1 次尖刀");
  await expect(page.locator("#entry-overlay")).toBeHidden();
  await page.locator("#red-minus").tap();
  await expect(page.locator("#red-score")).toHaveText("K");
  await expect(page.locator("#red-attempt")).toBeHidden();
});

test("cap morphs into hold-to-return and failure resets only that team", async ({ page }) => {
  await page.locator("#blue-plus").tap();
  await reachCap(page, "red");
  await expect(page.locator("#blue-score")).toHaveText("3");
  const plusBox = await page.locator("#red-plus").boundingBox();
  const originSymbol = await page.locator("#red-plus .button-symbol").boundingBox();
  const originIcon = await page.locator("#red-plus .origin-icon").boundingBox();
  expect(Math.abs(originSymbol.x + originSymbol.width / 2 - originIcon.x - originIcon.width / 2)).toBeLessThanOrEqual(.1);
  expect(Math.abs(originSymbol.y + originSymbol.height / 2 - originIcon.y - originIcon.height / 2)).toBeLessThanOrEqual(.1);
  const session = await page.context().newCDPSession(page);
  await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: plusBox.x + plusBox.width / 2, y: plusBox.y + plusBox.height / 2 }] });
  await page.waitForTimeout(400);
  await expect(page.locator("#red-plus")).toHaveClass(/hold-button is-holding/);
  await expect(page.locator("#red-plus .hold-mini-ring")).toHaveCSS("opacity", "1");
  await expect(page.locator("#red-plus")).toHaveCSS("animation-name", "holdShake");
  await expect(page.locator("#red-plus .button-label")).toHaveCSS("animation-name", "holdLabelShake");
  await expect(page.locator("#red-plus .button-symbol")).toHaveCSS("animation-name", "holdIconShake");
  const progressBox = await page.locator("#red-plus .hold-mini-ring").boundingBox();
  expect(progressBox.x).toBeGreaterThanOrEqual(plusBox.x);
  expect(progressBox.y).toBeGreaterThanOrEqual(plusBox.y);
  expect(progressBox.y + progressBox.height).toBeLessThanOrEqual(plusBox.y + plusBox.height);
  await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await session.detach();
  await touchHold(page, "#red-plus", 1100);
  await expect(page.locator("#red-score")).toHaveText("2");
  await expect(page.locator("#red-attempt")).toBeHidden();
  await expect(page.locator("#blue-score")).toHaveText("3");
  await expect(page.locator("#red-plus .button-label")).toHaveText("加分");
});

test("dealer confirmation cancel is inert and accept completes opposing advance", async ({ page }) => {
  await reachCap(page);
  await page.locator("#blue-plus").tap();
  await expect(page.locator("#dealer-confirm")).toBeVisible();
  await expect(page.locator("#confirm-message")).toHaveText("当前红队已经来到尖刀次数上限，切换庄家会导致红队回到 2 分，是否继续？");
  await page.locator("#confirm-cancel").tap();
  await expect(page.locator("#red-score")).toHaveText("A");
  await expect(page.locator("#blue-score")).toHaveText("2");
  await expect(page.locator("#red-dealer")).toHaveText("庄");
  await page.locator("#blue-plus").tap();
  await page.locator("#confirm-accept").tap();
  await expect(page.locator("#red-score")).toHaveText("2");
  await expect(page.locator("#blue-score")).toHaveText("3");
  await expect(page.locator("#blue-dealer")).toHaveText("庄");
});

test("manual dealer switch uses the same confirmation", async ({ page }) => {
  await reachCap(page);
  await page.locator("#blue-dealer").tap();
  await expect(page.locator("#dealer-confirm")).toBeVisible();
  await page.locator("#confirm-accept").tap();
  await expect(page.locator("#red-score")).toHaveText("2");
  await expect(page.locator("#blue-score")).toHaveText("2");
  await expect(page.locator("#blue-dealer")).toHaveText("庄");
});

test("real long touch victory starts a fresh game", async ({ page }) => {
  await enterA(page, "blue");
  await touchHold(page, "#blue-victory", 1100);
  await expect(page.locator("#victory-overlay")).toBeVisible();
  await expect(page.locator("#victory-team")).toHaveText("蓝队获胜");
  await page.waitForTimeout(1100);
  await expect(page.locator("#victory-overlay")).toBeVisible();
  await page.locator("#new-game-button").tap();
  await expect(page.locator("#victory-overlay")).toBeHidden();
  await expect(page.locator("#red-score")).toHaveText("2");
  await expect(page.locator("#blue-score")).toHaveText("2");
  await expect(page.locator("#red-dealer")).toHaveText("庄");
});

test("short reset is inert and real long touch resets all match state", async ({ page }) => {
  await page.locator("#blue-plus").tap();
  await page.locator("#reset-button").tap();
  await expect(page.locator("#blue-score")).toHaveText("3");
  await touchHold(page, "#reset-button", 1100);
  await expect(page.locator("#blue-score")).toHaveText("2");
  await expect(page.locator("#red-dealer")).toHaveText("庄");
});

test("interrupted hold does not reset", async ({ page }) => {
  await page.locator("#blue-plus").tap();
  const box = await page.locator("#reset-button").boundingBox();
  const session = await page.context().newCDPSession(page);
  await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }] });
  await page.waitForTimeout(500);
  await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await session.detach();
  await expect(page.locator("#blue-score")).toHaveText("3");
});

test("settings validate input, save and reset, and apply a lower cap", async ({ page }) => {
  await page.locator("#blue-plus").tap();
  await page.locator("#settings-button").tap();
  await expect(page.locator("#settings-screen")).toBeVisible();
  await page.locator("#attempt-input").fill("2");
  await expect(page.locator("#save-settings")).toBeVisible();
  await page.locator("#attempt-input").fill("0");
  await expect(page.locator("#save-settings")).toBeDisabled();
  await page.locator("#attempt-input").fill("2");
  await page.locator("#save-settings").tap();
  await expect(page.locator("#save-settings")).toBeHidden();
  await page.locator("#settings-back").tap();
  await expect(page.locator("#blue-score")).toHaveText("2");
  await reachCap(page, "red", 2);
});

test("settings controls and dirty save button stay on one row", async ({ page }, testInfo) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const [width, height] of [[844, 390], [390, 844], [320, 568]]) {
    await page.setViewportSize({ width, height });
    const desired = width > height ? "landscape" : "portrait";
    if (await page.locator("#app-shell").getAttribute("data-orientation") !== desired) {
      await page.locator("#orientation-button").tap();
      await page.waitForTimeout(500);
    }
    await page.locator("#settings-button").tap();
    await page.locator("#attempt-input").fill("4");
    await expect(page.locator(".setting-row")).toHaveCount(1);
    await expect(page.locator("#save-settings")).toBeVisible();
    const row = await page.locator(".game-logic-row").boundingBox();
    const card = await page.locator(".setting-card").boundingBox();
    for (const selector of ["label[for='attempt-input']", ".number-stepper", ".unlimited-control", "#save-settings"]) {
      const box = await page.locator(selector).boundingBox();
      expect(Math.abs(box.y + box.height / 2 - (row.y + row.height / 2))).toBeLessThanOrEqual(2);
      expect(box.x).toBeGreaterThanOrEqual(card.x - 1);
      expect(box.x + box.width).toBeLessThanOrEqual(card.x + card.width + 1);
    }
    await page.screenshot({ path: testInfo.outputPath(`settings-${width}x${height}.png`) });
    await page.locator("#settings-back").tap();
  }
});

test("unlimited disables stepper and removes the cap", async ({ page }) => {
  await page.locator("#settings-button").tap();
  await page.locator("#unlimited-input").check();
  await expect(page.locator("#attempt-input")).toBeDisabled();
  await expect(page.locator("#attempt-plus")).toBeDisabled();
  await page.locator("#save-settings").tap();
  await page.locator("#settings-back").tap();
  await enterA(page);
  for (let index = 0; index < 4; index += 1) {
    await page.locator("#red-plus").tap();
    await expect(page.locator("#entry-overlay")).toBeHidden();
  }
  await expect(page.locator("#red-attempt")).toHaveText("第 5 次尖刀");
  await expect(page.locator("#red-plus .button-label")).toHaveText("下一次尖刀");
  await page.locator("#blue-dealer").tap();
  await expect(page.locator("#dealer-confirm")).toBeHidden();
});

test("manual visual orientation survives viewport rotation and reload", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator("#app-shell")).toHaveAttribute("data-orientation", "landscape");
  await expect(page.locator("#orientation-label")).toHaveText("切换竖屏");
  await expect(page.locator("#app-shell")).toHaveCSS("transform", /matrix\(0, 1, -1, 0/);
  await page.locator("#safe-area-probe").evaluate(element => {
    element.style.padding = "20px 20px 10px 30px";
    window.dispatchEvent(new Event("resize"));
  });
  const safeLayout = await page.locator("#app-shell").evaluate(element => ({
    left: parseFloat(element.style.left),
    top: parseFloat(element.style.top),
    width: parseFloat(element.style.width),
    height: parseFloat(element.style.height)
  }));
  expect(safeLayout).toEqual({ left: 200, top: 427, width: 814, height: 340 });
  await page.locator("#safe-area-probe").evaluate(element => {
    element.style.padding = "0px";
    window.dispatchEvent(new Event("resize"));
  });
  await page.locator("#orientation-button").tap();
  await expect(page.locator("#app-shell")).toHaveAttribute("data-orientation", "portrait");
  await expect(page.locator("#orientation-label")).toHaveText("切换横屏");
  await page.waitForTimeout(500);
  await expect(page.locator("#app-shell")).toHaveCSS("transform", /matrix\(1, 0, 0, 1/);
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(page.locator("#app-shell")).toHaveCSS("transform", /matrix\(0, 1, -1, 0/);
  await page.reload();
  await expect(page.locator("#app-shell")).toHaveAttribute("data-orientation", "portrait");
});

test("native bridge receives initial and manual orientation", async ({ page }) => {
  await page.addInitScript(() => {
    window.orientationCalls = [];
    window.AndroidOrientation = { setOrientation: value => window.orientationCalls.push(value) };
  });
  await page.reload();
  const initial = await page.evaluate(() => window.orientationCalls.at(-1));
  expect(initial).toBe("landscape");
  await page.locator("#orientation-button").tap();
  const selected = await page.evaluate(() => window.orientationCalls.at(-1));
  expect(selected).toBe("portrait");
  await expect(page.locator("#app-shell")).toHaveCSS("transform", "none");
});

test("score, dealer, settings and orientation persist", async ({ page }) => {
  await page.locator("#blue-plus").tap();
  await page.locator("#orientation-button").tap();
  await page.reload();
  await expect(page.locator("#blue-score")).toHaveText("3");
  await expect(page.locator("#blue-dealer")).toHaveText("庄");
  await expect(page.locator("#app-shell")).toHaveAttribute("data-orientation", "portrait");
});

test("legacy A values migrate without entry animation", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.removeItem("guandan-scoreboard:v2");
    localStorage.setItem("guandan-scoreboard:pwa:v1", JSON.stringify({ red: 12, blue: 14 }));
  });
  await page.reload();
  await expect(page.locator("#red-score")).toHaveText("A");
  await expect(page.locator("#red-attempt")).toHaveText("第 1 次尖刀");
  await expect(page.locator("#blue-attempt")).toHaveText("第 3 次尖刀");
  await expect(page.locator("#entry-overlay")).toBeHidden();
});

test("PWA reloads offline after installation of the app shell", async ({ page }) => {
  await page.waitForFunction(() => navigator.serviceWorker?.controller || false);
  await page.reload();
  await page.context().setOffline(true);
  await page.reload();
  await expect(page.getByRole("heading", { name: "掼蛋记分板", exact: true })).toBeVisible();
  await expect(page.locator("#red-score")).toHaveText("2");
  await page.context().setOffline(false);
});

test("A controls fit the smallest portrait and landscape cards", async ({ page }, testInfo) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const [width, height] of [[320, 568], [568, 320]]) {
    await page.setViewportSize({ width, height });
    const desired = width > height ? "landscape" : "portrait";
    if (await page.locator("#app-shell").getAttribute("data-orientation") !== desired) {
      await page.locator("#orientation-button").tap();
      await page.waitForTimeout(500);
    }
    await enterA(page);
    const redScore = await page.locator("#red-score").boundingBox();
    const blueScore = await page.locator("#blue-score").boundingBox();
    expect(Math.abs(redScore.y - blueScore.y)).toBeLessThanOrEqual(1);
    expect(Math.abs(redScore.height - blueScore.height)).toBeLessThanOrEqual(1);
    if (desired === "portrait") {
      const entrySize = await page.locator("#entry-attempt").evaluate(element => parseFloat(getComputedStyle(element).fontSize));
      const iconSize = await page.locator(".entry-card-icon").evaluate(element => parseFloat(getComputedStyle(element).fontSize));
      expect(entrySize).toBeLessThanOrEqual(40);
      expect(iconSize).toBeLessThanOrEqual(180);
    }
    const card = await page.locator("#red-card").boundingBox();
    const controlBoxes = [];
    for (const selector of ["#red-victory", "#red-plus", "#red-minus"]) {
      const control = await page.locator(selector).boundingBox();
      controlBoxes.push(control);
      expect(control.x).toBeGreaterThanOrEqual(card.x - 1);
      expect(control.x + control.width).toBeLessThanOrEqual(card.x + card.width + 1);
      expect(control.y + control.height).toBeLessThanOrEqual(card.y + card.height + 1);
    }
    expect(controlBoxes[0].width).toBeCloseTo(controlBoxes[1].width, 1);
    expect(controlBoxes[0].width).toBeCloseTo(controlBoxes[2].width, 1);
    expect(controlBoxes[0].height).toBeCloseTo(controlBoxes[1].height, 1);
    expect(controlBoxes[0].height).toBeCloseTo(controlBoxes[2].height, 1);
    if (desired === "landscape") {
      expect(controlBoxes[0].y).toBeCloseTo(controlBoxes[1].y, 1);
      expect(controlBoxes[0].y).toBeCloseTo(controlBoxes[2].y, 1);
    }
    await page.screenshot({ path: testInfo.outputPath(`a-layout-${width}x${height}.png`) });
    await touchHold(page, "#reset-button", 1100);
  }
});

test("eight phone layouts stay within their cards and capture visual reviews", async ({ page }, testInfo) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const sizes = [[390,844],[844,390],[430,932],[932,430],[375,667],[667,375],[320,568],[568,320]];
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    const desired = width > height ? "landscape" : "portrait";
    if (await page.locator("#app-shell").getAttribute("data-orientation") !== desired) {
      await page.locator("#orientation-button").tap();
      await page.waitForTimeout(500);
    }
    await expect(page.locator("#app-shell")).toHaveAttribute("data-orientation", desired);
    for (const team of ["red", "blue"]) {
      await expect(page.locator(`#${team}-victory`)).toBeVisible();
      await expect(page.locator(`#${team}-victory`)).toBeDisabled();
      const card = await page.locator(`#${team}-card`).boundingBox();
      const plus = await page.locator(`#${team}-plus`).boundingBox();
      expect(plus.x).toBeGreaterThanOrEqual(card.x - 1);
      expect(plus.x + plus.width).toBeLessThanOrEqual(card.x + card.width + 1);
      expect(plus.y + plus.height).toBeLessThanOrEqual(card.y + card.height + 1);
    }
    const redCard = await page.locator("#red-card").boundingBox();
    const blueCard = await page.locator("#blue-card").boundingBox();
    expect(Math.abs(redCard.x + redCard.width - blueCard.x)).toBeLessThanOrEqual(1);
    await page.screenshot({ path: testInfo.outputPath(`layout-${width}x${height}.png`) });
  }
});
