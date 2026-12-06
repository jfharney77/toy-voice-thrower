import { test, expect } from "@playwright/test";
import { open, micOn, peakOver, holdTalk, releaseTalk } from "./helpers.js";

// Sound energy that has arrived at the speaker page so far.
const received = (page) => page.evaluate(async () => {
  const pc = window.__vtSpeaker.link.pc;
  if (!pc) return 0;
  let energy = 0;
  (await pc.getStats()).forEach((s) => {
    if (s.type === "inbound-rtp" && s.kind === "audio") energy = s.totalAudioEnergy || 0;
  });
  return energy;
});

async function turnOnRemote(page) {
  await page.locator("#settings-btn").click();
  await page.locator("#open-remote").click();
  await page.locator("#remote-toggle").click();
  await expect(page.locator("#remote-code")).toHaveText(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  return page.locator("#remote-link").inputValue();
}

test("remote speaker: the voice from one page plays on another", async ({ context, page }) => {
  const errors = await open(page);
  await micOn(page);
  const link = await turnOnRemote(page);
  expect(link).toContain("?speaker=");
  await expect(page.locator("#remote-status")).toContainText("Waiting for the speaker device");

  const speaker = await context.newPage();
  const speakerErrors = [];
  speaker.on("pageerror", (e) => speakerErrors.push(String(e)));
  await speaker.goto(link + "&test=1");
  await expect(speaker.locator("#speaker-view")).toBeVisible();
  await expect(speaker.locator("#app")).toBeHidden();
  await speaker.locator("#speaker-start").click();
  await expect(speaker.locator("#speaker-status")).toContainText("Connected", { timeout: 15000 });
  await expect(page.locator("#remote-status")).toContainText("Connected");
  // The speaker page never asks for a microphone.
  expect(await speaker.evaluate(() => !!window.__vt.engine.ready)).toBe(false);

  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(page.locator("#hint")).toContainText("remote speaker");

  // Silent until Talk is held, then sound arrives, and this device stays quiet.
  await speaker.waitForTimeout(600);
  const before = await received(speaker);
  expect(before).toBeLessThan(1e-6);
  await holdTalk(page);
  await page.waitForTimeout(1200);
  const during = await received(speaker);
  expect(during).toBeGreaterThan(1e-4);
  expect(await page.evaluate(() => window.__vt.engine.output.local.gain.value)).toBeLessThan(0.01);
  expect(await peakOver(page, 200)).toBeGreaterThan(0.02);
  await releaseTalk(page);
  expect(await speaker.evaluate(() => !window.__vtSpeaker.audio.paused && !!window.__vtSpeaker.audio.srcObject)).toBe(true);

  // The speaker page reloads and comes back with the same code.
  await speaker.reload();
  await speaker.locator("#speaker-start").click();
  await expect(speaker.locator("#speaker-status")).toContainText("Connected", { timeout: 15000 });
  await holdTalk(page);
  await page.waitForTimeout(1000);
  expect(await received(speaker)).toBeGreaterThan(1e-4);
  await releaseTalk(page);

  // Stopping on the speaker returns it to the normal app and tells the talker.
  await speaker.locator("#speaker-stop").click();
  await expect(speaker.locator("#app")).toBeVisible();
  expect(speaker.url()).not.toContain("speaker=");
  await expect(page.locator("#hint")).toContainText("Waiting for the speaker device");

  expect(errors).toEqual([]);
  expect(speakerErrors).toEqual([]);
});

test("remote speaker: turning it off brings the sound back to this device", async ({ page }) => {
  await open(page);
  await micOn(page);
  await turnOnRemote(page);
  expect(await page.evaluate(() => window.__vt.settings.remoteOn)).toBe(true);
  await page.locator("#remote-toggle").click();
  await expect(page.locator("#remote-status")).toContainText("Off");
  await page.waitForTimeout(150);
  expect(await page.evaluate(() => window.__vt.engine.output.local.gain.value)).toBeGreaterThan(0.99);
  expect(await page.evaluate(() => window.__vt.settings.remoteOn)).toBe(false);
});

test("remote speaker: hands-free is refused while it is on, and a typed code opens speaker mode", async ({ page }) => {
  await open(page);
  await micOn(page);
  await turnOnRemote(page);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await page.locator("#handsfree").click();
  await expect(page.locator("#banner-text")).toContainText("Hands-free does not work with a remote speaker");

  await page.locator("#settings-btn").click();
  await page.locator("#open-remote").click();
  await page.locator("#speaker-code-input").fill("nope");
  await page.locator("#speaker-code-go").click();
  await expect(page.locator("#remote-sheet .notice")).toBeVisible();
  await page.locator("#speaker-code-input").fill("abcd-2345");
  await page.locator("#speaker-code-go").click();
  await expect(page.locator("#speaker-view")).toContainText("ABCD-2345");
  expect(await page.evaluate(() => window.__vt.engine.micOn)).toBe(false);
  expect(await page.evaluate(() => window.__vt.remote.on)).toBe(false);
});
