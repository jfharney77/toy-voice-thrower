// Animal sounds, synthesised. Gentle versions: nothing here should startle.

export const ANIMALS = [
  {
    id: "cat", name: "Cat", emoji: "🐱", dur: 0.8, gain: 1.03,
    play: (k) => k.voice({
      f0: [[0, 480], [0.18, 700], [0.7, 430]], dur: 0.75,
      formants: [[[[0, 320], [0.2, 850], [0.7, 480]], 6, 1], [[[0, 2300], [0.25, 1400], [0.7, 900]], 8, 0.5], [3000, 9, 0.15]],
      gain: [[0.08, 0.5], [0.3, 0.6], [0.75, 0]], vibrato: { rate: 6, depth: 8 }, breath: 0.03,
    }),
  },
  {
    id: "dog", name: "Dog", emoji: "🐶", dur: 0.7, gain: 1.32,
    play: (k) => {
      for (const at of [0, 0.32]) {
        k.voice({ at, dur: 0.2, f0: [[0, 260], [0.05, 300], [0.2, 150]], formants: "a", gain: [[0.03, 0.7], [0.2, 0]], breath: 0.15 });
        k.noise({ at, dur: 0.12, gain: [[0.03, 0.25], [0.12, 0]], filter: { type: "bandpass", freq: 900, Q: 0.8 } });
      }
    },
  },
  {
    id: "duck", name: "Duck", emoji: "🦆", dur: 0.7, gain: 1.06,
    play: (k) => {
      for (const at of [0, 0.3]) {
        k.voice({
          at, dur: 0.22, f0: [[0, 330], [0.22, 260]], type: "sawtooth",
          formants: [[1000, 4, 1], [1800, 6, 0.8], [2900, 8, 0.3]],
          gain: [[0.03, 0.55], [0.15, 0.5], [0.22, 0]], tremolo: { rate: 55, depth: 0.5 },
        });
      }
    },
  },
  {
    id: "cow", name: "Cow", emoji: "🐮", dur: 1.6, gain: 1.41,
    play: (k) => k.voice({
      f0: [[0, 105], [0.5, 95], [1.4, 125]], dur: 1.5,
      formants: [[[[0, 280], [0.4, 330], [1.3, 480]], 5, 1], [[[0, 700], [1.3, 850]], 7, 0.5], [2500, 8, 0.08]],
      gain: [[0.2, 0.55], [1.1, 0.6], [1.5, 0]], breath: 0.02,
    }),
  },
  {
    id: "sheep", name: "Sheep", emoji: "🐑", dur: 1.0, gain: 1.41,
    play: (k) => k.voice({
      f0: [[0, 310], [0.9, 280]], dur: 0.9,
      formants: [[650, 5, 1], [1750, 7, 0.55], [2600, 8, 0.2]],
      gain: [[0.06, 0.55], [0.7, 0.5], [0.9, 0]], tremolo: { rate: 9, depth: 0.7 }, vibrato: { rate: 9, depth: 10 },
    }),
  },
  {
    id: "owl", name: "Owl", emoji: "🦉", dur: 1.5, gain: 1.49,
    play: (k) => {
      const hoot = (at, dur) => {
        k.tone({ at, dur, freq: [[0, 400], [0.05, 390], [dur, 360]], gain: [[0.06, 0.5], [dur * 0.7, 0.4], [dur, 0]] });
        k.noise({ at, dur, gain: [[0.06, 0.03], [dur, 0]], filter: { type: "bandpass", freq: 500, Q: 2 } });
      };
      hoot(0, 0.5);
      hoot(0.7, 0.22);
      hoot(0.98, 0.45);
    },
  },
  {
    id: "bird", name: "Bird", emoji: "🐦", dur: 1.0, gain: 2.14,
    play: (k) => {
      let at = 0;
      for (let i = 0; i < 5; i++) {
        const base = k.between(2300, 3000);
        const dur = k.between(0.09, 0.14);
        k.tone({ at, dur, freq: [[0, base], [dur * 0.5, base * 1.5], [dur, base * 1.1]], gain: [[0.03, 0.35], [dur, 0]] });
        at += dur + k.between(0.04, 0.09);
      }
    },
  },
  {
    id: "frog", name: "Frog", emoji: "🐸", dur: 0.8, gain: 1.47,
    play: (k) => {
      const croak = (at, dur, lo, hi) => k.voice({
        at, dur, f0: [[0, 80], [dur, 95]], formants: [[[[0, lo], [dur, hi]], 5, 1], [[[0, lo * 2.4], [dur, hi * 2.4]], 6, 0.6], [2800, 8, 0.1]],
        gain: [[0.03, 0.6], [dur * 0.8, 0.55], [dur, 0]], tremolo: { rate: 32, depth: 0.8 },
      });
      croak(0, 0.22, 500, 650);
      croak(0.3, 0.3, 600, 1000);
    },
  },
  {
    id: "lion", name: "Lion", emoji: "🦁", dur: 1.7, gain: 0.8,
    play: (k) => {
      k.voice({
        f0: [[0, 85], [0.4, 95], [1.6, 60]], dur: 1.6, formants: [[550, 3, 1], [1000, 4, 0.5], [2400, 6, 0.1]],
        gain: [[0.35, 0.5], [1.0, 0.45], [1.6, 0]], tremolo: { rate: 24, depth: 0.5 }, breath: 0.2,
      });
      k.noise({ dur: 1.6, gain: [[0.4, 0.12], [1.6, 0]], filter: { type: "lowpass", freq: [[0, 500], [0.5, 700], [1.6, 300]], Q: 0.7 } });
    },
  },
  {
    id: "bee", name: "Bee", emoji: "🐝", dur: 1.4, gain: 1.66,
    play: (k) => k.tone({
      type: "sawtooth", freq: [[0, 180], [0.4, 215], [0.9, 190], [1.3, 225]], dur: 1.3,
      gain: [[0.15, 0.3], [0.7, 0.22], [1.0, 0.3], [1.3, 0]],
      vibrato: { rate: 23, depth: 9 }, filter: { type: "lowpass", freq: 1400, Q: 1 },
    }),
  },
  {
    id: "horse", name: "Horse", emoji: "🐴", dur: 1.4, gain: 1.05,
    play: (k) => k.voice({
      f0: [[0, 700], [0.15, 1250], [0.5, 1000], [1.3, 420]], dur: 1.3,
      formants: [[900, 4, 1], [1800, 5, 0.7], [3000, 7, 0.3]],
      gain: [[0.08, 0.5], [0.6, 0.45], [1.3, 0]], vibrato: { rate: 13, depth: 70 }, tremolo: { rate: 13, depth: 0.5 }, breath: 0.08,
    }),
  },
  {
    id: "mouse", name: "Mouse", emoji: "🐭", dur: 0.7, gain: 2.31,
    play: (k) => {
      for (const at of [0, 0.2, 0.42]) {
        const f = k.between(2800, 3400);
        k.tone({ type: "triangle", at, dur: 0.12, freq: [[0, f], [0.05, f * 1.3], [0.12, f * 0.95]], gain: [[0.03, 0.35], [0.12, 0]] });
      }
    },
  },
];
