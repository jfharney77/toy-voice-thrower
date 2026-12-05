# Toy Voice Thrower: project brief

This brief describes an app idea so that a new Claude session can pick it up and build it. Nothing has been built yet.

## The idea

I want to be a ventriloquist for my child's stuffed animals and toys. I talk into my phone, and my voice comes out of the toy, optionally disguised as a character voice (a squeaky mouse, a growly bear).

Think of it as a walkie-talkie where the other end is hidden inside a stuffed animal, and the phone can change my voice on the way there.

## The pieces

- **A tiny Bluetooth speaker** (about $10–15, the size of a golf ball) tucked inside the toy. This is the toy's "mouth." It is an ordinary off-the-shelf speaker paired with the phone. No custom hardware.
- **An app on my phone.** I talk into it, and the sound plays through the paired speaker instead of the phone.

## How it works

1. The phone's microphone picks up my voice.
2. The app changes the pitch: higher for a mouse, deeper for a bear. This is called pitch shifting.
3. The phone sends the changed sound over Bluetooth, the same way it sends music to wireless earbuds.
4. The speaker in the toy plays it.

This should happen in about a quarter of a second so it feels live.

## What I want built

A web page that works like an app, rather than an app-store app. I open it in my phone's browser and can add it to my home screen. It should work on both iPhone and Android.

### Screen

- A big **Talk** button: hold it down and speak, and the toy talks. Release it and the mic goes silent.
- A row of **voice buttons**: Mouse, Bear, Robot, Normal.
- A **volume slider**, with a conservative maximum so the toy stays quiet enough for a baby's ears.

### Technical notes for the builder

- Use the browser's microphone access (`getUserMedia`) and the Web Audio API. Microphone access requires the page to be served over HTTPS (or localhost).
- Pitch shifting needs to run live with low delay. An `AudioWorklet` or an existing library such as Tone.js or SoundTouch are reasonable starting points.
- Ask for a low-latency audio context (`latencyHint: "interactive"`).
- Hold-to-talk matters for more than convenience: if the mic stays open while the speaker is nearby, the speaker's sound feeds back into the mic and howls.
- The app does not handle Bluetooth itself. The phone's own Bluetooth settings pair with the speaker, and the page just plays audio to the current output.
- Keep it to a single page with no accounts, no server-side storage, and no recording. Audio should never leave the phone except to the speaker.

### Things to test early, because they may not work as hoped

- **iPhone audio routing.** When a web page uses the microphone on an iPhone, the phone may switch Bluetooth into its phone-call mode, which sounds worse, or may try to use the speaker's own microphone instead of the phone's. Check this on a real iPhone with a real Bluetooth speaker before building much else.
- **Total delay.** Bluetooth alone adds roughly 100–300 ms. Measure the full mic-to-speaker delay on a real phone.

## Known catches

- **The delay.** If the child can hear my real voice as well, they hear me first and the toy a moment later. I will need to speak quietly close to the phone or stand out of sight.
- **My real voice.** The app cannot hide my voice in the room. It only adds the toy's voice.

## Safety for a baby

- Use a speaker with a sealed rechargeable battery, never button cells, and keep it zipped or sewn inside the toy.
- Keep the volume at about normal conversation level. The toy is often right next to the child's head.
- Do not leave the toy with electronics in the crib during unsupervised sleep.
- No dangling charging cords or small detachable parts.

## Not decided yet

- Which phone I will mainly use (iPhone or Android).
- Where the page will be hosted so my phone can reach it over HTTPS.
- Whether I want extra voices beyond the four listed.

## Possible later upgrade

If Bluetooth turns out to be too slow or awkward, the speaker could be replaced with a small Wi-Fi board (an ESP32 with a small amplifier and speaker, about $15 in parts) that the page streams to directly. This needs soldering and firmware, so it is only worth doing if the simple version falls short.
