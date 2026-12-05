// Soundboard sheet: three tabs of large tiles.

import { h, openSheet } from "./dom.js";
import { GROUPS } from "../audio/soundboard.js";

let lastTab = "animals";

export function openSoundboard(app) {
  const board = app.soundboard;
  const grid = h("div", { class: "grid" });
  const tabs = h("div", { class: "tabs", role: "tablist" });

  const draw = () => {
    const group = GROUPS.find((g) => g.id === lastTab) || GROUPS[0];
    tabs.replaceChildren(...GROUPS.map((g) => h("button", {
      class: "tab", type: "button", role: "tab", "aria-selected": String(g.id === group.id), text: g.name, dataset: { tab: g.id },
      onclick: () => {
        lastTab = g.id;
        draw();
      },
    })));
    grid.replaceChildren(...group.sounds.map((s) => h("button", {
      class: "tile" + (board.isPlaying(s.id) ? " playing" : ""), type: "button", dataset: { sound: s.id },
      "aria-label": s.name,
      onclick: () => {
        if (group.id === "songs") board.toggleMelody(s);
        else board.play(s);
      },
    }, h("span", { class: "emoji", text: s.emoji, "aria-hidden": "true" }), h("span", { class: "name", text: s.name }))));
  };

  board.onChange = () => {
    for (const tile of grid.children) tile.classList.toggle("playing", board.isPlaying(tile.dataset.sound));
  };
  draw();
  openSheet("Sounds", [
    tabs, grid,
    h("p", { class: "muted", text: "These play through the toy without the microphone. Tap a song again to stop it." }),
  ], { id: "sounds-sheet", onClose: () => { board.onChange = null; } });
}
