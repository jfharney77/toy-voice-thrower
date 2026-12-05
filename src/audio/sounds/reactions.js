// Little voice-like reactions, synthesised.

export const REACTIONS = [
  {
    id: "giggle", name: "Giggle", emoji: "😄", dur: 1.0, gain: 1.55,
    play: (k) => {
      let at = 0;
      for (let i = 0; i < 6; i++) {
        const f = 430 - i * 22 + k.between(-12, 12);
        k.voice({ at, dur: 0.1, f0: [[0, f * 1.1], [0.1, f * 0.9]], formants: i % 2 ? "e" : "a", gain: [[0.03, 0.5 - i * 0.04], [0.1, 0]], breath: 0.12 });
        at += 0.14 + i * 0.006;
      }
    },
  },
  {
    id: "yawn", name: "Yawn", emoji: "🥱", dur: 1.8, gain: 1.68,
    play: (k) => {
      k.voice({
        f0: [[0, 240], [0.5, 370], [1.7, 150]], dur: 1.7,
        formants: [[[[0, 500], [0.5, 850], [1.7, 420]], 5, 1], [[[0, 1300], [0.5, 1200], [1.7, 800]], 7, 0.4], [2800, 8, 0.1]],
        gain: [[0.4, 0.5], [1.0, 0.45], [1.7, 0]], breath: 0.2,
      });
      k.noise({ dur: 0.5, gain: [[0.2, 0.05], [0.5, 0]], filter: { type: "bandpass", freq: [[0, 900], [0.5, 1800]], Q: 1 } });
    },
  },
  {
    id: "sneeze", name: "Sneeze", emoji: "🤧", dur: 1.3, gain: 1.79,
    play: (k) => {
      k.voice({ at: 0, dur: 0.22, f0: [[0, 300], [0.22, 380]], formants: "a", gain: [[0.08, 0.3], [0.22, 0]], breath: 0.3 });
      k.voice({ at: 0.35, dur: 0.25, f0: [[0, 340], [0.25, 450]], formants: "a", gain: [[0.08, 0.35], [0.25, 0]], breath: 0.3 });
      k.noise({ at: 0.75, dur: 0.35, gain: [[0.04, 0.3], [0.35, 0]], filter: { type: "bandpass", freq: [[0, 3500], [0.35, 1500]], Q: 0.8 } });
      k.voice({ at: 0.8, dur: 0.4, f0: [[0, 520], [0.4, 260]], formants: "u", gain: [[0.05, 0.4], [0.4, 0]] });
    },
  },
  {
    id: "snore", name: "Snore", emoji: "😴", dur: 1.9, gain: 3.88,
    play: (k) => {
      k.noise({ dur: 0.9, gain: [[0.25, 0.4], [0.7, 0.35], [0.9, 0]], filter: { type: "bandpass", freq: [[0, 250], [0.9, 380]], Q: 1.5 }, tremolo: { rate: 26, depth: 0.9 } });
      k.tone({ at: 1.05, dur: 0.75, freq: [[0, 760], [0.75, 600]], gain: [[0.2, 0.12], [0.75, 0]] });
      k.noise({ at: 1.05, dur: 0.75, gain: [[0.2, 0.06], [0.75, 0]], filter: { type: "bandpass", freq: 1500, Q: 1 } });
    },
  },
  {
    id: "kiss", name: "Kiss", emoji: "😘", dur: 0.6, gain: 1.74,
    play: (k) => {
      k.voice({ dur: 0.18, f0: 230, formants: "m", gain: [[0.05, 0.4], [0.18, 0]] });
      k.noise({ at: 0.2, dur: 0.1, gain: [[0.03, 0.3], [0.1, 0]], filter: { type: "bandpass", freq: [[0, 1800], [0.1, 5000]], Q: 3 } });
      k.voice({ at: 0.27, dur: 0.28, f0: [[0, 300], [0.28, 240]], formants: "a", gain: [[0.04, 0.45], [0.28, 0]] });
    },
  },
  {
    id: "hiccup", name: "Hiccup", emoji: "🫢", dur: 0.4, gain: 1.69,
    play: (k) => k.voice({ dur: 0.14, f0: [[0, 280], [0.12, 760]], formants: "i", gain: [[0.03, 0.5], [0.1, 0.5], [0.14, 0]] }),
  },
  {
    id: "uh-oh", name: "Uh-oh", emoji: "😮", dur: 0.9, gain: 2.7,
    play: (k) => {
      k.voice({ dur: 0.2, f0: 330, formants: "a", gain: [[0.04, 0.5], [0.15, 0.45], [0.2, 0]] });
      k.voice({ at: 0.32, dur: 0.45, f0: [[0, 250], [0.45, 235]], formants: "o", gain: [[0.04, 0.5], [0.3, 0.4], [0.45, 0]] });
    },
  },
  {
    id: "wheee", name: "Wheee", emoji: "🎢", dur: 1.3, gain: 6.75,
    play: (k) => k.voice({
      f0: [[0, 480], [0.4, 900], [1.2, 560]], dur: 1.2, formants: "i",
      gain: [[0.12, 0.45], [0.8, 0.4], [1.2, 0]], vibrato: { rate: 6, depth: 12 }, breath: 0.05,
    }),
  },
  {
    id: "gasp", name: "Gasp", emoji: "😲", dur: 0.6, gain: 2.04,
    play: (k) => {
      k.noise({ dur: 0.45, gain: [[0.1, 0.3], [0.35, 0.25], [0.45, 0]], filter: { type: "bandpass", freq: [[0, 1300], [0.45, 3200]], Q: 1.2 } });
      k.voice({ dur: 0.4, f0: [[0, 380], [0.4, 540]], formants: "a", gain: [[0.1, 0.15], [0.4, 0]], breath: 0.3 });
    },
  },
  {
    id: "mm-hmm", name: "Mm-hmm", emoji: "😌", dur: 0.9, gain: 1.09,
    play: (k) => {
      k.voice({ dur: 0.22, f0: 205, formants: "m", gain: [[0.05, 0.5], [0.17, 0.45], [0.22, 0]] });
      k.voice({ at: 0.32, dur: 0.45, f0: [[0, 250], [0.3, 310], [0.45, 300]], formants: "m", gain: [[0.05, 0.5], [0.35, 0.45], [0.45, 0]] });
    },
  },
  {
    id: "sigh", name: "Sigh", emoji: "😮‍💨", dur: 1.4, gain: 2.22,
    play: (k) => {
      k.noise({ dur: 1.3, gain: [[0.15, 0.22], [1.3, 0]], filter: { type: "lowpass", freq: [[0, 2200], [1.3, 700]], Q: 0.7 } });
      k.voice({ dur: 1.2, f0: [[0, 330], [1.2, 170]], formants: "a", gain: [[0.15, 0.25], [1.2, 0]], breath: 0.25 });
    },
  },
  {
    id: "raspberry", name: "Raspberry", emoji: "😛", dur: 0.9, gain: 0.76,
    play: (k) => {
      k.voice({
        f0: [[0, 58], [0.8, 42]], dur: 0.8, formants: [[350, 2, 1], [900, 3, 0.6], [2000, 4, 0.2]],
        gain: [[0.05, 0.5], [0.6, 0.45], [0.8, 0]], tremolo: { rate: 29, depth: 0.9 },
      });
      k.noise({ dur: 0.8, gain: [[0.05, 0.1], [0.8, 0]], filter: { type: "bandpass", freq: 1200, Q: 0.8 }, tremolo: { rate: 29, depth: 1 } });
    },
  },
];
