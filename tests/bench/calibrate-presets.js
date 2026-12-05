// Prints the gainDb each built-in preset needs to match Normal on the
// reference signal. Copy the numbers into src/audio/voices.js.

import { BUILT_IN } from "../../src/audio/voices.js";
import { speechLike, SR } from "../helpers/signals.js";
import { rms, db } from "../helpers/analysis.js";
import { renderPreset } from "../helpers/preset-render.js";

const input = speechLike(6, 0.4, 3);
const ref = db(rms(renderPreset(BUILT_IN[0], input, { ignoreGain: true }), SR));
for (const p of BUILT_IN) {
  const level = db(rms(renderPreset(p, input, { ignoreGain: true }), SR));
  const need = ref - level;
  const flag = Math.abs(need - p.gainDb) > 0.5 ? "  <-- update" : "";
  console.log(`${p.id.padEnd(10)} needs gainDb ${need.toFixed(1).padStart(5)}   has ${String(p.gainDb).padStart(5)}${flag}`);
}
