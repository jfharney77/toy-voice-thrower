# 10. Toy profiles and talk-button ergonomics

Size: Small.

## Goal

Two related conveniences: remember each toy's settings so switching toys is one tap, and make the Talk button comfortable to use one-handed without looking at the phone.

## Why

A household has more than one toy, and each has its own character and its own speaker loudness. Resetting voice and volume each time is friction, and a wrong volume is a safety matter. The parent is also looking at the child, not the screen, so the Talk button has to work by feel.

## Design

### Toy profiles

```js
{ id, name: "Mr. Bear", emoji: "🧸", voiceId: "bear", volume: 0.4, favouriteVoiceIds: [...] }
```

- A profile chip at the top of the main screen; tap to switch, plus to add, long-press to edit or delete.
- Selecting a profile applies its voice and volume. Changes to voice or volume while a profile is active are saved back to it.
- Volume never jumps up audibly on a switch: it applies while the talk gate is closed, and ramps over 200 ms otherwise.
- First run creates one profile, "My toy", so the feature is invisible until a second toy is added.
- Stored in `localStorage` under `vt.profiles.v1`, with a schema version for later migration.
- A profile does not select the Bluetooth speaker; the phone's settings do that. The edit screen says so, with a reminder to connect the right speaker.

### Talk button

- **Size and position**: fills the lower third of the screen, within thumb reach, with safe-area padding.
- **Pointer handling**: `pointerdown` opens, `pointerup`/`pointercancel`/`lostpointercapture` close. Use pointer capture so sliding off the button does not cut speech. `touch-action: none`, no text selection, no context menu, no double-tap zoom.
- **Lock-to-talk**: slide up while holding to latch the button on, like voice-message recording in chat apps. Tap again to release. A latched state shows a distinct colour and auto-releases after 60 s. This is still a deliberate, visible mic-open state; it differs from spec 04's hands-free mode, which opens and closes the mic automatically.
- **Feedback without looking**: a short vibration on open and close where `navigator.vibrate` exists (it does not on iPhone; there, rely on the visual state). A level ring around the button shows the mic is hearing the parent.
- **Keyboard**: holding Space talks, for desktop testing.
- **Fail closed**: the gate closes on `blur`, `visibilitychange`, incoming interruption, or any pointer anomaly. The mic is never left open by accident.

### Voice buttons

Reachable with the same thumb while holding Talk with the other hand, or switchable mid-hold with a second finger; multi-touch must not release the Talk button.

### Accessibility

- All controls have labels and work with screen readers; Talk exposes pressed state.
- Minimum 48 px targets, contrast at WCAG AA, respects reduced-motion and large-text settings.
- Light and dark themes following the system setting; a dim option for dark rooms at bedtime.

## Files

- `src/profiles.js` (model, storage, migration)
- `src/ui/profile-chips.js`, `src/ui/talk-button.js`
- `styles.css` updates

## Acceptance criteria

- Creating two profiles with different voices and volumes, then switching, applies each correctly and persists across reloads.
- Deleting the active profile falls back to another; the last profile cannot be deleted.
- Holding Talk and dragging the finger anywhere keeps the mic open; lifting closes it within 50 ms.
- A second finger tapping a voice button during a hold switches voice without releasing Talk.
- Slide-up latches; tap releases; latch auto-releases at 60 s.
- Backgrounding the app or locking the phone while holding or latched closes the mic.
- Corrupt stored profile data resets to the default profile without crashing.

## Risks

- Mobile browsers have their own long-press behaviours (callouts, selection, haptic context menus). Test the hold gesture on both platforms early.
- Slide-to-lock can trigger by accident with a wandering thumb; require a clear upward travel distance and show the lock target while holding.
