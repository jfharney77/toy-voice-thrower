// Voice strip on the main screen, the full voice list, and the designer.

import { h, openSheet, bindHold, copyText } from "./dom.js";
import { RANGES, MAX_FAVOURITES, exportPreset, importPreset, validatePreset } from "../audio/voices.js";

function voiceButton(preset, selected, onPick, role = "radio") {
  return h("button", {
    class: "voice", type: "button", role, dataset: { voice: preset.id },
    "aria-checked": role === "radio" ? String(selected) : null,
    "aria-pressed": role === "radio" ? null : String(selected),
    "aria-label": `${preset.name} voice`,
    onclick: () => onPick(preset),
  }, h("span", { class: "emoji", text: preset.emoji, "aria-hidden": "true" }), h("span", { class: "name", text: preset.name }));
}

export function renderVoiceStrip(app, el, onMore) {
  const current = app.preset().id;
  const ids = [...app.library.favourites];
  if (!ids.includes(current)) ids.unshift(current);
  const key = ids.join(",") + "|" + current + "|" + ids.map((id) => app.library.get(id)?.name).join(",");
  if (el.dataset.key === key) return;
  el.dataset.key = key;
  el.replaceChildren(
    ...ids.map((id) => app.library.get(id)).filter(Boolean).map((p) => voiceButton(p, p.id === current, (v) => app.selectVoice(v.id))),
    h("button", { class: "voice more", type: "button", "aria-label": "All voices", onclick: onMore },
      h("span", { class: "emoji", text: "➕", "aria-hidden": "true" }), h("span", { class: "name", text: "More" }))
  );
}

export function openVoices(app) {
  const grid = h("div", { class: "grid" });
  const note = h("p", { class: "muted" });
  const draw = () => {
    const current = app.preset().id;
    grid.replaceChildren(...app.library.all().map((p) => {
      const btn = voiceButton(p, p.id === current, (v) => {
        app.selectVoice(v.id);
        draw();
      }, "button");
      const fav = h("button", {
        class: "fav", type: "button", "aria-pressed": String(app.library.isFavourite(p.id)),
        "aria-label": `Keep ${p.name} on the main screen`, text: "⭐",
        onclick: (e) => {
          e.stopPropagation();
          if (!app.library.toggleFavourite(p.id)) note.textContent = `The main screen holds up to ${MAX_FAVOURITES} voices. Remove a star first.`;
          else note.textContent = "";
          app.refresh();
          draw();
        },
      });
      return h("div", { style: "position:relative" }, btn, fav);
    }));
    editBtn.textContent = app.preset().builtIn ? "Make a voice from this one" : "Edit this voice";
  };
  const editBtn = h("button", { class: "pill primary", type: "button", onclick: () => openDesigner(app, app.preset(), draw) });
  const importBtn = h("button", { class: "pill quiet", type: "button", text: "Add from a code", onclick: () => openImport(app, draw) });
  draw();
  openSheet("Voices", [
    h("p", { class: "muted", text: "Tap a voice to use it. Starred voices stay on the main screen." }),
    grid, note, h("div", { class: "row" }, editBtn, importBtn),
  ], { id: "voices-sheet" });
}

function openImport(app, onDone) {
  const input = h("textarea", { "aria-label": "Voice code", placeholder: "Paste a voice code here" });
  const msg = h("p", { class: "muted" });
  const sheet = openSheet("Add a voice from a code", [
    input, msg,
    h("button", { class: "pill primary", type: "button", text: "Add voice", onclick: () => {
      try {
        const p = importPreset(input.value);
        const saved = app.library.put({ ...p, id: app.library.newId() });
        app.selectVoice(saved.id);
        onDone();
        sheet.close();
      } catch (err) {
        msg.textContent = err.message;
      }
    } }),
  ], { id: "import-sheet" });
}

const STAGES = [
  { key: "shifter", title: "Voice", always: true, fields: [
    ["pitchRatio", "Pitch", 0.01, (v) => `${v.toFixed(2)}×`],
    ["formantRatio", "Size of the creature", 0.01, (v) => (v < 0.97 ? "bigger" : v > 1.03 ? "smaller" : "same") + ` (${v.toFixed(2)})`],
  ], defaults: { pitchRatio: 1, formantRatio: 1, mode: "psola" } },
  { key: "ring", title: "Robot buzz", fields: [["hz", "Buzz speed", 1, (v) => `${v} Hz`], ["mix", "Amount", 0.01, pct]], defaults: { hz: 60, mix: 0.6 } },
  { key: "vibrato", title: "Wobble", fields: [["rateHz", "Speed", 0.1, (v) => `${v.toFixed(1)} Hz`], ["depthMs", "Depth", 0.1, (v) => `${v.toFixed(1)} ms`]], defaults: { rateHz: 5, depthMs: 1 } },
  { key: "crush", title: "Crunch", fields: [["rateHz", "Clarity", 100, (v) => `${(v / 1000).toFixed(1)} kHz`], ["bits", "Smoothness", 1, (v) => `${v} bits`], ["mix", "Amount", 0.01, pct]], defaults: { rateHz: 8000, bits: 8, mix: 1 } },
  { key: "whisper", title: "Whisper", fields: [["mix", "Amount", 0.01, pct]], defaults: { mix: 0.5 } },
  { key: "tone", title: "Tone", fields: [["lowShelfDb", "Bass", 0.5, dB], ["highShelfDb", "Treble", 0.5, dB], ["peakHz", "Middle at", 50, (v) => `${v} Hz`], ["peakDb", "Middle", 0.5, dB]], defaults: { lowShelfDb: 0, highShelfDb: 0, peakHz: 1000, peakDb: 0 } },
  { key: "space", title: "Echo", fields: [["delayMs", "Gap", 5, (v) => `${v} ms`], ["feedback", "Repeats", 0.01, pct], ["mix", "Amount", 0.01, pct]], defaults: { delayMs: 120, feedback: 0.3, mix: 0.2 } },
];
function pct(v) { return `${Math.round(v * 100)}%`; }
function dB(v) { return `${v > 0 ? "+" : ""}${v} dB`; }

const EMOJI = ["🎭", "🧸", "🐰", "🦊", "🐼", "🐸", "🦄", "🐙", "🦖", "👾", "🧚", "🤖", "👻", "🐲", "🦁", "🐧"];

export function openDesigner(app, source, onDone = () => {}) {
  const editing = !source.builtIn;
  const draft = JSON.parse(JSON.stringify(source));
  draft.builtIn = false;
  if (!editing) {
    draft.id = app.library.newId();
    draft.name = `My ${source.name}`.slice(0, 24);
  }
  const original = app.preset();
  const apply = () => app.engine.setPreset(draft);
  const msg = h("p", { class: "muted" });

  const stageCards = STAGES.map((stage) => {
    const fields = h("div", { class: "stack" });
    const drawFields = () => {
      fields.replaceChildren();
      const values = draft[stage.key];
      if (!values) return;
      for (const [key, label, step, fmt] of stage.fields) {
        const [min, max] = RANGES[stage.key][key];
        const out = h("output", { text: fmt(values[key]) });
        const input = h("input", {
          type: "range", min: String(min), max: String(max), step: String(step), value: String(values[key]),
          "aria-label": `${stage.title}: ${label}`, dataset: { field: `${stage.key}.${key}` },
          oninput: () => {
            values[key] = Math.min(max, Math.max(min, Number(input.value)));
            out.textContent = fmt(values[key]);
            apply();
          },
        });
        fields.append(h("label", { class: "field" }, h("span", {}, label, out), input));
      }
      if (stage.key === "shifter") {
        const select = h("select", { "aria-label": "Pitch method", onchange: () => { values.mode = select.value; apply(); } },
          h("option", { value: "psola", text: "Natural (keeps the creature's size separate)" }),
          h("option", { value: "granular", text: "Simple (size follows pitch)" }));
        select.value = values.mode;
        fields.append(h("label", { class: "field" }, h("span", { text: "Method" }), select));
      }
    };
    const toggle = stage.always ? null : h("input", {
      type: "checkbox", checked: !!draft[stage.key], "aria-label": `${stage.title} on`, dataset: { stage: stage.key },
      onchange: () => {
        draft[stage.key] = toggle.checked ? { ...stage.defaults } : null;
        drawFields();
        apply();
      },
    });
    drawFields();
    return h("div", { class: "card" },
      h("div", { class: "stage-head" }, h("h3", { text: stage.title }), toggle ? h("label", { class: "check" }, toggle, "On") : null),
      fields);
  });

  const name = h("input", { class: "text-input", type: "text", maxlength: "24", value: draft.name, "aria-label": "Voice name" });
  const emoji = h("select", { "aria-label": "Picture" }, ...[...new Set([draft.emoji, ...EMOJI])].map((e) => h("option", { value: e, text: e })));
  emoji.value = draft.emoji;

  const talk = h("button", { class: "mini-talk", type: "button", "aria-pressed": "false", text: "Hold to try it" });
  bindHold(talk, {
    onDown: async () => {
      if (!(await app.ensureMic())) return;
      app.engine.setTalk(true);
      talk.setAttribute("aria-pressed", "true");
    },
    onUp: () => {
      app.engine.setTalk(false);
      talk.setAttribute("aria-pressed", "false");
    },
  });

  let saved = false;
  const save = () => {
    try {
      draft.name = name.value.trim();
      draft.emoji = emoji.value;
      const clean = app.library.put(validatePreset(draft));
      saved = true;
      app.selectVoice(clean.id);
      onDone();
      sheet.close();
    } catch (err) {
      msg.textContent = err.message;
    }
  };

  const actions = h("div", { class: "row" },
    h("button", { class: "pill primary", type: "button", text: editing ? "Save" : "Save as new voice", onclick: save }),
    h("button", { class: "pill quiet", type: "button", text: "Reset", onclick: () => {
      for (const k of ["shifter", "ring", "vibrato", "crush", "whisper", "tone", "space"]) draft[k] = JSON.parse(JSON.stringify(source[k]));
      apply();
      sheet.close();
      openDesigner(app, source, onDone);
    } }),
    h("button", { class: "pill quiet", type: "button", text: "Copy code", onclick: async () => {
      try {
        const code = exportPreset({ ...draft, name: name.value.trim() || "Voice", emoji: emoji.value });
        msg.textContent = (await copyText(code)) ? "Voice code copied. Paste it on another phone under Voices, Add from a code." : code;
      } catch (err) {
        msg.textContent = err.message;
      }
    } }),
    editing ? h("button", { class: "pill quiet", type: "button", text: "Delete", onclick: () => {
      app.library.remove(draft.id);
      saved = true;
      app.selectVoice("normal");
      onDone();
      sheet.close();
    } }) : null
  );

  apply();
  const sheet = openSheet(editing ? "Edit voice" : "Make a voice", [
    h("div", { class: "row" }, h("div", { style: "flex:1" }, name), h("div", { style: "width:84px" }, emoji)),
    ...stageCards, msg, actions, talk,
  ], {
    id: "designer-sheet",
    onClose: () => {
      app.engine.setTalk(false);
      if (!saved) app.engine.setPreset(original);
    },
  });
}
