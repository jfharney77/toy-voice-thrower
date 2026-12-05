import { defineConfig } from "@playwright/test";
import { fileURLToPath } from "node:url";
import { vowel } from "./tests/helpers/signals.js";
import { writeWav } from "./tests/helpers/wav.js";

// The "microphone" in these tests is a steady 150 Hz vowel, generated here.
// Two seconds is a whole number of pitch periods, so it loops without a click.
const MIC_WAV = fileURLToPath(new URL("./tests/e2e/.tmp/mic.wav", import.meta.url));
writeWav(MIC_WAV, vowel(150, 2, [700, 1200, 2600], 0.3, 48000), 48000);

const PORT = 8124;

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 45000,
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    // Uses the Chrome already on this machine. To use Playwright's own
    // browser instead, remove `channel` and run `npx playwright install chromium`.
    channel: "chrome",
    headless: true,
    viewport: { width: 400, height: 820 },
    // A pulsing tile never counts as "stable" for a click; this also covers the reduced-motion styles.
    reducedMotion: "reduce",
    launchOptions: {
      args: [
        "--use-fake-ui-for-media-stream",
        "--use-fake-device-for-media-stream",
        `--use-file-for-fake-audio-capture=${MIC_WAV}`,
        "--autoplay-policy=no-user-gesture-required",
      ],
    },
  },
  webServer: {
    command: `node scripts/serve.js ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: true,
  },
});
