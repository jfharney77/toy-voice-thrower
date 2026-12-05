// Shared helpers for browser tests. They read the app through the test hook
// (window.__vt), which only exists when the page is opened with ?test=1.

export const CEILING = Math.pow(10, -12 / 20);

export async function open(page, { query = "", settings = { setupDone: true }, init = null } = {}) {
  await page.addInitScript((s) => {
    if (s && !localStorage.getItem("vt.settings.v1")) localStorage.setItem("vt.settings.v1", JSON.stringify(s));
  }, settings);
  if (init) await page.addInitScript(init);
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto(`/?test=1${query}`);
  await page.waitForFunction(() => !!window.__vt);
  return errors;
}

// First press of Talk turns the microphone on.
export async function micOn(page) {
  await page.locator("#talk").click();
  await page.waitForFunction(() => window.__vt.engine.micOn && window.__vt.engine.running);
  await page.evaluate(() => (window.__vt.engine.output.tap.fftSize = 8192));
}

export const peak = (page) => page.evaluate(() => window.__vt.engine.output.peak());

// Largest output peak seen over a period, sampled every 40 ms.
export async function peakOver(page, ms) {
  return page.evaluate(async (ms) => {
    const out = window.__vt.engine.output;
    let p = 0;
    const end = performance.now() + ms;
    while (performance.now() < end) {
      p = Math.max(p, out.peak());
      await new Promise((r) => setTimeout(r, 40));
    }
    return p;
  }, ms);
}

// Fundamental of what is going to the speaker, by autocorrelation.
export async function outputPitch(page) {
  return page.evaluate(() => {
    const tap = window.__vt.engine.output.tap;
    const sr = window.__vt.engine.ctx.sampleRate;
    const x = new Float32Array(tap.fftSize);
    tap.getFloatTimeDomainData(x);
    const n = x.length >> 1;
    const lo = Math.floor(sr / 500), hi = Math.ceil(sr / 60);
    const acf = [];
    let best = 0;
    for (let tau = lo - 1; tau <= hi + 1; tau++) {
      let s = 0, e0 = 0, e1 = 0;
      for (let i = 0; i < n; i++) { s += x[i] * x[i + tau]; e0 += x[i] * x[i]; e1 += x[i + tau] * x[i + tau]; }
      acf[tau] = (2 * s) / (e0 + e1 + 1e-20);
      if (tau >= lo && tau <= hi) best = Math.max(best, acf[tau]);
    }
    for (let tau = lo; tau <= hi; tau++) {
      if (acf[tau] >= 0.9 * best && acf[tau] >= acf[tau - 1] && acf[tau] > acf[tau + 1]) return sr / tau;
    }
    return 0;
  });
}

export async function holdTalk(page) {
  const box = await page.locator("#talk").boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForFunction(() => window.__vt.engine.talking);
}

export async function releaseTalk(page) {
  await page.mouse.up();
}
