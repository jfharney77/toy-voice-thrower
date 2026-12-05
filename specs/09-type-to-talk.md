# 09. Type-to-talk

Size: Small.

## Goal

Let the parent type a line, or tap a saved phrase, and have the toy say it using the phone's built-in speech synthesis, with a character-appropriate pitch and speed.

## Why

- It removes both "known catches" in the brief: there is no real voice in the room, and no delay between the parent's voice and the toy's.
- It does not open the microphone, so it should sidestep the iPhone call-mode routing problem. Confirm on a real iPhone.
- The parent can make the toy talk from across the room without being seen speaking.

## Design

### Engine

The Web Speech API: `speechSynthesis.speak(new SpeechSynthesisUtterance(text))`. Runs on the device; choose only voices with `localService === true` so no text is sent to a network speech service, keeping the brief's "nothing leaves the phone" rule. If no local voice exists, the feature is hidden.

### Character mapping

Each voice preset gains a small `speech` block:

```js
speech: { pitch: 1.8, rate: 1.1 }   // Mouse
speech: { pitch: 0.4, rate: 0.85 }  // Bear
speech: { pitch: 1.0, rate: 0.9 }   // Robot, flat
```

`pitch` ranges 0–2 and `rate` is kept within 0.7–1.3 so speech stays clear for a child. The selected character on the main screen applies to typed speech too. This will not sound identical to the live shifted voice for the same character; it is the same character type, not the same voice.

A voice picker in Settings lists local voices for the phone's language, with a preview button.

### Volume

Synthesised speech does not pass through the Web Audio graph, so the limiter in spec 07 cannot cap it. Set `utterance.volume` from the same slider, scaled so its maximum is conservative (start at 0.6 and adjust during the loudness setup step, which gains a second pass using a spoken test sentence).

### UI

- A keyboard button beside Talk opens a text field with a Speak button. Enter also speaks.
- **Quick phrases**: a row of chips above the field. Starter set such as "Hello!", "I love you", "Peekaboo!", "Time for bed", "Where's your nose?", "Yay!". Long-press to edit or delete; a plus chip adds new ones. Stored in `localStorage`.
- Optional `{name}` placeholder filled from a child's-name setting kept only on the device.
- A Stop button cancels speech (`speechSynthesis.cancel()`).
- Talk takes priority: pressing Talk cancels any speech in progress.

### Platform handling

- Voices load asynchronously; wait for `voiceschanged` before building the picker.
- `speak` must be called from a user gesture on iOS.
- Some browsers cut off long utterances; split text on sentence boundaries and queue the parts.

## Files

- `src/speech/tts.js` (voice selection, queueing, cancel)
- `src/ui/type-to-talk.js`, `src/ui/phrases.js`
- `speech` blocks added in `src/audio/voices.js`

## Acceptance criteria

- Typing a line and pressing Speak plays it with the selected character's pitch and rate.
- Quick phrases can be added, edited, deleted, and survive a reload.
- Only local voices are offered; with none available the feature is hidden without errors.
- Works with microphone permission denied.
- Pressing Talk or Stop silences speech within 100 ms.
- Text over 200 characters is spoken completely.

## Risks

- Voice quality and the effect of `pitch` vary a lot between phones and voices; some voices ignore pitch. The preview button lets the parent pick one that works.
- Volume control is weaker here than for live voice. The scaled `utterance.volume` and the loudness setup pass are the mitigation; state this limit in Settings.
