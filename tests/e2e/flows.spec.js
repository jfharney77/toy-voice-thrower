import { test, expect } from "@playwright/test";
import { open, micOn, peak, peakOver, outputPitch, holdTalk, releaseTalk } from "./helpers.js";

test("setup check: mic choice, chime, questions, and a clean result", async ({ page }) => {
  const errors = await open(page);
  await page.locator("#settings-btn").click();
  await page.locator("#open-setup").click();
  await expect(page.locator("#mic-select")).toBeVisible();
  expect(await page.locator("#mic-select option").count()).toBeGreaterThan(0);
  await page.locator("#setup-next").click();
  await expect(page.locator('#setup-sheet [data-answer="yes"]')).toBeVisible({ timeout: 15000 });
  await page.locator('#setup-sheet [data-answer="yes"]').click(); // came from the toy
  await page.locator('#setup-sheet [data-answer="no"]').click(); // not muffled
  await expect(page.locator("#setup-result")).toContainText("All good");
  await expect(page.locator("#setup-sheet .facts")).toContainText("contextRate");
  // The mic was given back after the mic-off chime.
  expect(await page.evaluate(() => window.__vt.engine.micOn)).toBe(true);
  expect(errors).toEqual([]);
});

test("setup check: a muffled second chime explains call mode and offers ways round it", async ({ page }) => {
  await open(page);
  await page.locator("#settings-btn").click();
  await page.locator("#open-setup").click();
  await page.locator("#setup-next").click();
  await page.locator('#setup-sheet [data-answer="yes"]').click({ timeout: 15000 });
  await page.locator('#setup-sheet [data-answer="yes"]').click(); // muffled
  await expect(page.locator('[data-warning="call-mode"]')).toContainText("phone-call quality");
  await expect(page.locator("#setup-sheet")).toContainText("soundboard");
});

test("the chosen microphone is remembered", async ({ page }) => {
  await open(page);
  await page.locator("#settings-btn").click();
  await page.locator("#open-setup").click();
  const values = await page.locator("#mic-select option").evaluateAll((o) => o.map((x) => x.value));
  test.skip(values.length < 2, "only one fake microphone on this machine");
  await page.locator("#mic-select").selectOption(values[1]);
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("vt.settings.v1")).micId)).toBe(values[1]);
});

test("delay meter measures a known 180 ms loop within 8 ms", async ({ page }) => {
  await open(page, { query: "&loop=180" });
  await micOn(page);
  const r = await page.evaluate(async () => {
    const { measureDelay } = await import("/src/audio/delay-meter.js");
    return measureDelay(window.__vt.engine);
  });
  expect(r.ok).toBe(true);
  // 180 ms loop plus the 3 ms limiter the click passes through.
  expect(Math.abs(r.pathMs - 183)).toBeLessThan(8);
  expect(r.totalMs).toBeGreaterThan(r.pathMs);
});

test("delay meter screen shows the result in plain words, or says it heard nothing", async ({ page }) => {
  await open(page, { query: "&loop=180" });
  await micOn(page);
  await page.locator("#settings-btn").click();
  await page.locator("#open-delay").click();
  await page.locator("#delay-run").click();
  await expect(page.locator("#delay-text")).toContainText(/About \d+ ms/, { timeout: 15000 });
  await expect(page.locator("#delay-result .big-number")).toBeVisible();
});

test("delay meter with no path back to the mic says it could not hear the clicks", async ({ page }) => {
  // The fake microphone is a steady vowel with no clicks in it.
  await open(page);
  await micOn(page);
  await page.locator("#settings-btn").click();
  await page.locator("#open-delay").click();
  await page.locator("#delay-run").click();
  await expect(page.locator("#delay-text")).toContainText("Could not hear the clicks", { timeout: 15000 });
});

test("loudness setup plays at the ceiling regardless of the volume slider, and stops on close", async ({ page }) => {
  await open(page);
  await page.locator("#volume").fill("0");
  await page.locator("#settings-btn").click();
  await page.locator("#open-loudness").click();
  await page.locator("#loudness-play").click();
  await page.waitForTimeout(2600);
  const p = await peakOver(page, 500);
  expect(p).toBeGreaterThan(0.1);
  expect(p).toBeLessThanOrEqual(Math.pow(10, -12 / 20) + 1e-6);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(600);
  expect(await peakOver(page, 300)).toBe(0);
});

test("designer: make a voice, hear the change, save it, and find it after a reload", async ({ page }) => {
  const errors = await open(page);
  await micOn(page);
  await page.locator(".voice.more").click();
  await expect(page.locator("#voices-sheet .grid .voice")).toHaveCount(20);
  await page.locator("#voices-sheet .pill.primary").click();
  await expect(page.locator("#designer-sheet")).toBeVisible();

  await page.locator('[data-field="shifter.pitchRatio"]').fill("1.6");
  await page.locator('[data-stage="vibrato"]').check();
  await expect(page.locator('[data-field="vibrato.depthMs"]')).toBeVisible();
  await page.locator('[data-stage="vibrato"]').uncheck();

  // Hold the designer's own Talk button and check the pitch really moved.
  const talk = page.locator("#designer-sheet .mini-talk");
  await talk.scrollIntoViewIfNeeded();
  const box = await talk.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForFunction(() => window.__vt.engine.talking);
  await page.waitForTimeout(800);
  const hz = await outputPitch(page);
  await page.mouse.up();
  expect(hz).toBeGreaterThan(215);
  expect(hz).toBeLessThan(265);

  await page.locator('#designer-sheet input[aria-label="Voice name"]').fill("Squeaky");
  await page.locator("#designer-sheet .pill.primary").click();
  await expect(page.locator("#designer-sheet")).toHaveCount(0);
  await expect(page.locator("#voices-sheet .grid .voice")).toHaveCount(21);

  await page.reload();
  await page.waitForFunction(() => !!window.__vt);
  await expect(page.locator('#voice-strip [aria-checked="true"] .name')).toHaveText("Squeaky");
  expect(await page.evaluate(() => window.__vt.preset().shifter.pitchRatio)).toBe(1.6);
  expect(errors).toEqual([]);
});

test("designer: closing without saving restores the voice in use", async ({ page }) => {
  await open(page);
  await micOn(page);
  await page.locator(".voice.more").click();
  await page.locator("#voices-sheet .pill.primary").click();
  await page.locator('[data-field="shifter.pitchRatio"]').fill("2");
  expect(await page.evaluate(() => window.__vt.engine.preset.shifter.pitchRatio)).toBe(2);
  await page.keyboard.press("Escape");
  await expect.poll(() => page.evaluate(() => window.__vt.engine.preset.id)).toBe("normal");
  expect(await page.evaluate(() => window.__vt.library.custom.length)).toBe(0);
});

test("voice codes: a good one is added, a bad one is refused with a reason", async ({ page }) => {
  await open(page);
  const code = await page.evaluate(async () => {
    const { exportPreset, BUILT_IN } = await import("/src/audio/voices.js");
    return exportPreset({ ...BUILT_IN.find((p) => p.id === "fairy"), id: "shared", name: "Pixie" });
  });
  await page.locator(".voice.more").click();
  await page.getByRole("button", { name: "Add from a code" }).click();
  await page.locator("#import-sheet textarea").fill("VT1:garbage");
  await page.locator("#import-sheet .pill.primary").click();
  await expect(page.locator("#import-sheet .muted")).toContainText("damaged");
  expect(await page.evaluate(() => window.__vt.library.custom.length)).toBe(0);
  await page.locator("#import-sheet textarea").fill(code);
  await page.locator("#import-sheet .pill.primary").click();
  await expect(page.locator("#import-sheet")).toHaveCount(0);
  expect(await page.evaluate(() => window.__vt.preset().name)).toBe("Pixie");
});

test("starring a voice puts it on the main screen, up to six", async ({ page }) => {
  await open(page);
  await page.locator(".voice.more").click();
  for (const name of ["Giant", "Fairy"]) await page.getByRole("button", { name: `Keep ${name} on the main screen` }).click();
  await page.getByRole("button", { name: "Keep Dragon on the main screen" }).click();
  await expect(page.locator("#voices-sheet")).toContainText("holds up to 6");
  await page.keyboard.press("Escape");
  await expect(page.locator("#voice-strip [role=radio] .name")).toHaveText(["Normal", "Mouse", "Bear", "Robot", "Giant", "Fairy"]);
});

// --- Hands-free --------------------------------------------------------------

// Stand in for a successful calibration; the real maths is covered by unit tests.
const fakeCalibration = (page, extra = {}) =>
  page.evaluate((extra) => {
    const vt = window.__vt;
    vt.handsFree.cal = {
      ok: true, threshold: 0.01, returnGain: 0, delaySec: 0.2, marginDb: 30,
      volume: vt.settings.volume, micId: vt.engine.mic.facts.micId, presetWasCustom: false, ...extra,
    };
  }, extra);

test("hands-free is off on load and asks for setup before it will turn on", async ({ page }) => {
  await open(page);
  await expect(page.locator("#handsfree")).toHaveAttribute("aria-checked", "false");
  await page.locator("#handsfree").click();
  await expect(page.locator("#hf-sheet")).toBeVisible();
  await expect(page.locator("#handsfree")).toHaveAttribute("aria-checked", "false");
});

test("hands-free setup runs its steps and refuses in plain words when it cannot hear speech", async ({ page }) => {
  // The fake mic is a constant vowel, so there is no quiet step to compare with.
  await open(page);
  await micOn(page);
  await page.locator("#handsfree").click();
  await page.locator("#hf-start").click();
  await expect(page.locator("#hf-status")).toContainText("test sound");
  await expect(page.locator("#hf-status")).toContainText("could not hear you", { timeout: 15000 });
  await page.keyboard.press("Escape");
  await expect(page.locator("#handsfree")).toHaveAttribute("aria-checked", "false");
  expect(await page.evaluate(() => window.__vt.engine.handsFree)).toBe(false);
});

test("hands-free talks without holding the button, and the big button mutes", async ({ page }) => {
  await open(page);
  await micOn(page);
  await fakeCalibration(page);
  await page.locator("#handsfree").click();
  await expect(page.locator("#handsfree")).toHaveAttribute("aria-checked", "true");
  await expect.poll(() => peak(page)).toBeGreaterThan(0.01);
  await expect(page.locator("#talk-label")).toHaveText("Speaking");

  await page.locator("#talk").click();
  await expect(page.locator("#talk-label")).toContainText("Muted");
  await page.waitForTimeout(500);
  expect(await peakOver(page, 300)).toBe(0);
});

test("a steady sound at the mic trips the breaker and drops back to hold-to-talk", async ({ page }) => {
  await open(page);
  await micOn(page);
  await fakeCalibration(page);
  await page.locator("#handsfree").click();
  await expect(page.locator("#banner-text")).toContainText("Hands-free turned itself off", { timeout: 8000 });
  await expect(page.locator("#handsfree")).toHaveAttribute("aria-checked", "false");
  await expect(page.locator("#talk-label")).toHaveText("Hold to talk");
  await page.waitForTimeout(300);
  expect(await peakOver(page, 300)).toBe(0);
});

test("raising the volume switches hands-free off until it is set up again", async ({ page }) => {
  await open(page);
  await micOn(page);
  await fakeCalibration(page);
  await page.locator("#handsfree").click();
  await expect(page.locator("#handsfree")).toHaveAttribute("aria-checked", "true");
  await page.locator("#volume").fill("0.2"); // lower: still fine
  await expect(page.locator("#handsfree")).toHaveAttribute("aria-checked", "true");
  await page.locator("#volume").fill("0.8"); // higher than calibrated
  await expect(page.locator("#handsfree")).toHaveAttribute("aria-checked", "false");
  await expect(page.locator("#banner-text")).toContainText("volume went up");
});

test("leaving the app releases the microphone and stops talking", async ({ page }) => {
  await open(page);
  await micOn(page);
  await holdTalk(page);
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.waitForFunction(() => !window.__vt.engine.micOn);
  expect(await page.evaluate(() => window.__vt.engine.talking)).toBe(false);
  expect(await page.evaluate(() => window.__vt.engine.ctx.state)).toBe("suspended");
  await releaseTalk(page);
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.waitForFunction(() => window.__vt.engine.micOn && window.__vt.engine.running);
  await expect(page.locator("#talk-label")).toHaveText("Hold to talk");
});
