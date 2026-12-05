# 08. Setup check and mic picker

Size: Small. Build right after the baseline; it answers the brief's "test early" questions.

## Goal

A first-run check that confirms the phone is using its own microphone and the toy's speaker, lets the parent choose a different mic if the phone picked the wrong one, and warns when the phone has dropped Bluetooth into phone-call quality.

## Why

The brief's biggest unknown is iPhone audio routing: opening the mic may switch Bluetooth to call mode, or select the speaker's own microphone. A parent has no way to diagnose "the toy sounds like a bad phone line." The app should detect what it can and say what to do.

## Design

### Microphone request

Ask with processing turned off, since browser voice processing adds delay and fights the pitch shifter:

```js
{ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 } }
```

Read back `track.getSettings()` and show what was actually granted; browsers may ignore any of these.

### Mic picker

After permission is granted, `enumerateDevices()` returns labelled inputs. Show them in a list. Prefer, in order: the remembered choice, a device whose label suggests the phone's built-in mic, then the default. Flag any input whose label matches the Bluetooth speaker's name or contains "Bluetooth"/"Hands-Free" as "This is the toy's own microphone; the phone's mic will sound better." Re-run on `devicechange`.

### Route check

Three signals, none conclusive alone:

1. **Sample rate**: if the context or mic track reports 8, 16, or 24 kHz, call mode is likely.
2. **Mic label**: as above.
3. **Listening test**: play a short full-range chime with the mic closed, then again with the mic open, and ask "Did the second one sound muffled or tinny?" The parent's answer is the ground truth.

### iOS audio session

Safari has an Audio Session API (`navigator.audioSession.type`). Where it exists, try `"play-and-record"` versus the default and observe which gives better routing on the real device. Treat this as an experiment to run and record, since behaviour varies by iOS version; do not assume it fixes routing.

### Outcomes and advice

- All good: one green line, never shown again unless devices change.
- Wrong mic: offer the picker.
- Call mode suspected: explain in plain words and list options: pick the phone mic if not already; try wired headphone-mic as input; use the soundboard and type-to-talk (specs 03, 09), which do not open the mic; or, on iPhone, note that this is a limit of the phone and an Android phone may behave better.
- No Bluetooth output detected is not knowable from the web; the listening test ("Did the sound come from the toy?") covers it.

### Results record

Keep the last check's raw facts (sample rate, labels, granted constraints, user answers, user agent) in memory with a Copy button, so the brief's open questions can be answered with real data. Nothing is sent anywhere.

## Files

- `src/audio/devices.js` (constraints, enumeration, selection, persistence of chosen `deviceId`)
- `src/ui/setup-check.js`

## Acceptance criteria

- First run walks through permission → mic choice → chime test in under a minute.
- A chosen mic persists across reloads and falls back gracefully if that device disappears.
- Plugging or unplugging an input while the app is open updates the list and never leaves the engine on a dead track.
- With a fake 16 kHz input in tests, the call-mode warning appears.
- Permission denied leads to a screen explaining how to re-enable the mic, with the soundboard and type-to-talk still usable.

## Risks

- Device labels differ by browser and language; label matching is a hint, and the listening test is the fallback.
- iOS Safari may not let a page choose between built-in and Bluetooth mics in every version. If the picker cannot change the route there, say so on screen.
- This spec cannot be finished without a real iPhone, a real Android phone, and the real speaker. The user needs to run it and share the copied results.
