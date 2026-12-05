import { test, expect } from "@playwright/test";
import { open, micOn, peak, peakOver, outputPitch, holdTalk, releaseTalk, CEILING } from "./helpers.js";

test("loads cleanly and starts no audio before the first tap", async ({ page }) => {
  const errors = await open(page);
  await expect(page.locator("#talk-label")).toHaveText("Turn on microphone");
  expect(await page.evaluate(() => window.__vt.engine.ready)).toBe(false);
  await expect(page.locator("#voice-strip [role=radio]")).toHaveCount(4);
  await expect(page.locator("#voice-strip [role=radio] .name")).toHaveText(["Normal", "Mouse", "Bear", "Robot"]);
  expect(errors).toEqual([]);
});

test("holding Talk sends the voice out; releasing silences it", async ({ page }) => {
  const errors = await open(page);
  await micOn(page);
  await expect(page.locator("#talk-label")).toHaveText("Hold to talk");
  expect(await peakOver(page, 300)).toBe(0);

  await holdTalk(page);
  await expect(page.locator("#talk-label")).toHaveText("Talking");
  await expect.poll(() => peak(page)).toBeGreaterThan(0.01);

  await releaseTalk(page);
  await page.waitForTimeout(250);
  expect(await peakOver(page, 300)).toBe(0);
  expect(errors).toEqual([]);
});

test("each voice moves the pitch the right way", async ({ page }) => {
  await open(page);
  await micOn(page);
  await holdTalk(page);
  const measure = async (id) => {
    await page.evaluate((id) => window.__vt.selectVoice(id), id);
    await page.waitForTimeout(700);
    return outputPitch(page);
  };
  const normal = await measure("normal");
  expect(Math.abs(normal - 150)).toBeLessThan(6);
  const mouse = await measure("mouse");
  expect(mouse).toBeGreaterThan(normal * 1.5);
  const bear = await measure("bear");
  expect(bear).toBeLessThan(normal * 0.85);
  expect(bear).toBeGreaterThan(normal * 0.6);
  await releaseTalk(page);
});

test("tapping a voice button selects it and remembers it", async ({ page }) => {
  await open(page);
  await page.locator('[data-voice="bear"]').click();
  await expect(page.locator('[data-voice="bear"]')).toHaveAttribute("aria-checked", "true");
  await page.reload();
  await page.waitForFunction(() => !!window.__vt);
  await expect(page.locator('[data-voice="bear"]')).toHaveAttribute("aria-checked", "true");
});

test("output never exceeds the limiter ceiling, even at full volume on every voice", async ({ page }) => {
  await open(page);
  await micOn(page);
  await page.locator("#volume").fill("1");
  await holdTalk(page);
  const ids = await page.evaluate(() => window.__vt.library.all().map((p) => p.id));
  let loudest = 0;
  for (const id of ids) {
    await page.evaluate((id) => window.__vt.selectVoice(id), id);
    loudest = Math.max(loudest, await peakOver(page, 350));
  }
  await releaseTalk(page);
  expect(loudest).toBeGreaterThan(0.05);
  expect(loudest).toBeLessThanOrEqual(CEILING + 1e-6);
});

test("the volume slider changes the level and is remembered", async ({ page }) => {
  await open(page);
  await micOn(page);
  await holdTalk(page);
  await page.locator("#volume").fill("0");
  await page.waitForTimeout(400);
  const quiet = await peakOver(page, 400);
  await page.locator("#volume").fill("0.6");
  await page.waitForTimeout(400);
  const louder = await peakOver(page, 400);
  await releaseTalk(page);
  expect(quiet).toBeGreaterThan(0);
  expect(louder).toBeGreaterThan(quiet * 3);
  await page.reload();
  await expect(page.locator("#volume")).toHaveValue("0.6");
});

test("a blocked microphone gets a helpful message, and sounds still work", async ({ page }) => {
  await open(page, {
    init: () => {
      navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException("denied", "NotAllowedError"));
    },
  });
  await page.locator("#talk").click();
  await expect(page.locator("#banner-text")).toContainText("microphone is blocked");
  await expect(page.locator("#talk-label")).toHaveText("Turn on microphone");
  await page.locator("#banner-close").click();

  await page.locator("#sounds-btn").click();
  await page.locator('[data-sound="cow"]').click();
  await expect.poll(() => peak(page)).toBeGreaterThan(0.005);
});

test("losing the microphone mid-talk recovers cleanly", async ({ page }) => {
  const errors = await open(page);
  await micOn(page);
  await holdTalk(page);
  await page.evaluate(() => window.__vt.engine.mic.track.dispatchEvent(new Event("ended")));
  await expect(page.locator("#banner-text")).toContainText("microphone stopped");
  await expect(page.locator("#talk-label")).toHaveText("Turn on microphone");
  expect(await page.evaluate(() => window.__vt.engine.talking)).toBe(false);
  await releaseTalk(page);
  await page.locator("#banner-action").click();
  await page.waitForFunction(() => window.__vt.engine.micOn);
  await holdTalk(page);
  await expect.poll(() => peak(page)).toBeGreaterThan(0.01);
  await releaseTalk(page);
  expect(errors).toEqual([]);
});

test("there is exactly one connection to the speaker", async ({ page }) => {
  // Count connect() calls that target the context destination.
  await open(page, {
    init: () => {
      window.__destConnections = 0;
      const orig = AudioNode.prototype.connect;
      AudioNode.prototype.connect = function (target, ...rest) {
        if (target && target === this.context.destination) window.__destConnections++;
        return orig.call(this, target, ...rest);
      };
    },
  });
  await micOn(page);
  await page.locator("#sounds-btn").click();
  await page.locator('[data-sound="cat"]').click();
  await page.locator('[data-tab="songs"]').click();
  await page.locator('[data-sound="twinkle"]').click();
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => window.__destConnections)).toBe(1);
});
