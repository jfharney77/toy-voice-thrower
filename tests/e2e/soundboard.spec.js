import { test, expect } from "@playwright/test";
import { open, peak } from "./helpers.js";

// Renders every sound offline in the page and returns measurements.
async function renderAll(page) {
  return page.evaluate(async () => {
    const { renderSound, ALL_SOUNDS, SOUND_PEAK_MAX } = await import("/src/audio/soundboard.js");
    const { MELODIES } = await import("/src/audio/sounds/melodies.js");
    const { scheduleTune } = await import("/src/audio/synth/sequencer.js");
    const sr = 48000;
    const measure = (data, declared) => {
      let pk = 0, sq = 0, early = 0, late = 0, bad = false;
      const e = Math.round(0.005 * sr);
      const tailFrom = Math.round((declared + 0.15) * sr);
      for (let i = 0; i < data.length; i++) {
        const a = Math.abs(data[i]);
        if (!Number.isFinite(a)) bad = true;
        if (a > pk) pk = a;
        sq += a * a;
        if (i < e && a > early) early = a;
        if (i >= tailFrom && a > late) late = a;
      }
      return { peak: pk, rms: Math.sqrt(sq / data.length), early, late, bad };
    };
    const out = { limit: SOUND_PEAK_MAX, sounds: [], tunes: [] };
    for (const s of ALL_SOUNDS) {
      // Slowest and fastest variation the app can pick, to bound duration and level.
      for (const r of [0, 0.5, 0.999]) {
        const ctx = new OfflineAudioContext(1, Math.round(sr * (s.dur * 1.1 + 0.6)), sr);
        let started = 0, ended = 0;
        const kit = renderSound(ctx, ctx.destination, s, 0, { rand: () => r, onStart: () => started++, onEnd: () => ended++ });
        const buf = await ctx.startRendering();
        out.sounds.push({ id: s.id, r, declared: s.dur, end: kit.end, started, ended, ...measure(buf.getChannelData(0), s.dur) });
      }
    }
    for (const t of MELODIES.slice(0, 2)) {
      const ctx = new OfflineAudioContext(1, sr * 12, sr);
      scheduleTune(ctx, ctx.destination, t, 0);
      const buf = await ctx.startRendering();
      out.tunes.push({ id: t.id, ...measure(buf.getChannelData(0), 100) });
    }
    return out;
  });
}

test("every sound renders, is audible, soft-starting, within its level and its duration", async ({ page }) => {
  await open(page);
  const { limit, sounds, tunes } = await renderAll(page);
  expect(sounds.length).toBe(24 * 3);
  const report = sounds.filter((s) => s.r === 0.5).map((s) => `${s.id.padEnd(10)} peak ${s.peak.toFixed(3)} rms ${s.rms.toFixed(3)}`);
  console.log(report.join("\n"));
  for (const s of sounds) {
    const tag = `${s.id} (variation ${s.r})`;
    expect(s.bad, tag).toBe(false);
    expect(s.peak, `${tag} is nearly silent`).toBeGreaterThan(0.08);
    expect(s.peak, `${tag} is too loud`).toBeLessThanOrEqual(limit);
    expect(s.early, `${tag} starts too hard`).toBeLessThanOrEqual(0.25 * s.peak);
    expect(s.late, `${tag} runs past its declared duration`).toBeLessThan(0.002);
    expect(s.started, tag).toBeGreaterThan(0);
  }
  for (const t of tunes) {
    expect(t.bad).toBe(false);
    expect(t.peak).toBeGreaterThan(0.05);
    expect(t.peak).toBeLessThanOrEqual(limit);
    expect(t.early).toBeLessThanOrEqual(0.25 * t.peak);
  }
});

test("tapping tiles plays through the output, and rapid taps leave nothing running", async ({ page }) => {
  const errors = await open(page);
  await page.locator("#sounds-btn").click();
  await expect(page.locator("#sounds-sheet .tile")).toHaveCount(12);
  await page.locator('[data-sound="dog"]').click();
  await expect(page.locator('[data-sound="dog"]')).toHaveClass(/playing/);
  await expect.poll(() => peak(page)).toBeGreaterThan(0.005);

  const ids = ["cat", "dog", "duck", "cow", "sheep", "owl", "bird", "frog", "bee", "mouse"];
  for (const id of ids) await page.locator(`[data-sound="${id}"]`).click({ delay: 0 });
  expect(await page.evaluate(() => window.__vt.soundboard.active)).toBeGreaterThan(0);
  await expect.poll(() => page.evaluate(() => window.__vt.soundboard.active), { timeout: 5000 }).toBe(0);
  await expect(page.locator("#sounds-sheet .tile.playing")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("a song plays the right notes and stops when tapped again", async ({ page }) => {
  await open(page);
  await page.locator("#sounds-btn").click();
  await page.locator('[data-tab="songs"]').click();
  await expect(page.locator("#sounds-sheet .tile")).toHaveCount(6);
  await page.locator('[data-sound="twinkle"]').click();
  await expect(page.locator('[data-sound="twinkle"]')).toHaveClass(/playing/);
  await page.waitForTimeout(2600);
  const hz = await page.evaluate(() => window.__vt.soundboard.sequencer.scheduled.slice(0, 4).map((n) => Math.round(n.hz)));
  expect(hz).toEqual([262, 262, 392, 392]);
  expect(await peak(page)).toBeGreaterThan(0.003);

  await page.locator('[data-sound="twinkle"]').click();
  await expect(page.locator('[data-sound="twinkle"]')).not.toHaveClass(/playing/);
  await page.waitForTimeout(400);
  expect(await peak(page)).toBe(0);
  await expect.poll(() => page.evaluate(() => window.__vt.soundboard.active), { timeout: 5000 }).toBe(0);
});

test("Talk takes priority over a playing sound", async ({ page }) => {
  await open(page);
  await page.locator("#talk").click();
  await page.waitForFunction(() => window.__vt.engine.micOn);
  await page.locator("#sounds-btn").click();
  await page.locator('[data-tab="songs"]').click();
  await page.locator('[data-sound="lullaby"]').click();
  await page.waitForTimeout(500);
  await page.keyboard.press("Escape");
  const box = await page.locator("#talk").boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForFunction(() => window.__vt.engine.talking);
  expect(await page.evaluate(() => window.__vt.soundboard.sequencer.playingId)).toBe(null);
  await page.mouse.up();
});

test("the project contains no audio files", async () => {
  const { execSync } = await import("node:child_process");
  const found = execSync(
    "find . -type f \\( -name '*.mp3' -o -name '*.wav' -o -name '*.ogg' -o -name '*.m4a' -o -name '*.aac' -o -name '*.flac' \\) -not -path './node_modules/*' -not -path './tests/e2e/.tmp/*'",
    { encoding: "utf8" }
  ).trim();
  expect(found).toBe("");
});
