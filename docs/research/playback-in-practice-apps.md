# Playback in practice and notation apps

Date: 2026-12-24

Question: how do good practice and notation apps present playback, and how does it fit the screens of this app? Code references are to commit `93edc81` and to `@coderline/alphatab` 1.9.0 (`dist/alphaTab.core.mjs`, short: **core.mjs**).

## Summary

- **One Play button** beside Click on the Exercises and Practise screens, and an icon in the editor's header. Play starts, the same button stops, the next Play starts at the same place again: the first bar, in the editor the bar with the cursor.
- **Tempo is the BPM the screen already shows**, not a percentage. The editor shows none and uses the exercise's start tempo.
- **One beat grid for playback and click.** That presumes one audio clock for samples and click; the metronome has an `AudioContext` of its own today, so this limits the choice of engine. Click stays its own switch and is off unless the user turns it on.
- **Defaults: count-in of one bar on, loop of the whole exercise on, repeats played, playhead a smoothly moving line with a tinted bar.** Notation apps have count-in off by default; it is on here because the user sits at a kit with sticks in the hands.
- **Five things in the code decide the work:**
  1. **6/8 runs at two speeds.** At 60, alphaTab plays a 6/8 bar in 3 s, as the printed "quarter = 60" says. The metronome takes 6 s for it. This must be settled before the two can sound together.
  2. **alphaTab's tap-to-seek and auto-scroll are wrong on scaled paper**, which is what Practise uses. Measured below. alphaTab's bar tint is on the right line there.
  3. **What scrolls differs by screen and width**, so following needs its own scroll code.
  4. **"Cursor" and "kit" are taken** in the glossary and the code. Use **playhead** and **sound set**.
  5. **Two buttons that both turn into "Stop"** cannot stand side by side.

## Part 1: what other apps do

### Overview

"Off" with a star is inferred from wording such as "to activate"; the source does not state the default.

| App | Space | Starts at | Count-in | Click with playback | Loop | Speed |
|---|---|---|---|---|---|---|
| Soundslice | play/pause [S1] | tapped note [S2] | off*, 1 to 3 bars, at start or before each loop [S3] | off* [S3] | by dragging, or a Loop button on touch [S4] | % for recordings, **BPM for synthetic sound** [S5] |
| MuseScore Studio | play/pause [M1] | selected note, else where it stopped, else the start [M1] | off [M2] | off [M2] | selected range [M1] | % of the written tempo, shown as BPM [M1] |
| Guitar Pro 8 | play/pause [G1] | the editing cursor [G1] | switch, length and "between loops" can be set [G2] | switch [G2] | whole score or selection [G1] | 10 to 300 %, or a fixed BPM [G3] |
| Songsterr | play/pause [N1] | double click on a beat [N1] | switch, key C [N1] | switch, key N [N1] | switch, key L [N1] | key S [N1] |
| alphaTab demo | no shortcut in its source [A2] | tapped beat (library default) [A1] | off [A2] | off [A2] | off [A2] | factor 0.25 to 2 [A3] |
| Groove Scribe | **start/stop** [V1] | the start | off [V2] | off [V3] | **on** [V4] | BPM [V1] |
| Melodics | not verified | lesson | **heard even with the metronome off** [L1] | on or off, key M [L1] | set in a timeline [L2] | BPM slider [L2] |
| Drumeo | not verified | not verified | not verified | can be switched on [D1] | sections [D1] | can be slowed [D1] |

GarageBand for iPad has a count-in switch, a separate visual count-in and a metronome level, all in the song settings. Its count-in belongs to recording, not to playing back [P1].

### Transport

- Play and pause on one button is the rule. Rewind is a second button in MuseScore [M1] and in the alphaTab demo, where `stop()` sits behind a "back to start" icon [A2].
- Groove Scribe, the one app made for short drum grooves, has both: Space starts and stops, the media Play key starts and pauses [V1].
- Groove Scribe's Space works everywhere except in text fields, also when a button has the focus [V1].

### Speed

- Soundslice shows a percentage for recordings and BPM as soon as the sound is synthetic [S5]. This app has only synthetic sound.
- Speed trainers (faster after each loop) exist in Soundslice [S6], Guitar Pro [G3], Groove Scribe [V5] and Melodics [L2]. A good later feature.

### Playhead

- Soundslice calls it the **playhead**. Default: a vertical line, and the notes being played are coloured. A tinted bar is optional, and the line can be hidden [S7].
- The alphaTab demo shows three things at once: tinted bar, 3 px line, coloured notes [A4]. The line moves smoothly by default; `enableAnimatedBeatCursor = false` makes it jump from beat to beat [A5].
- MuseScore's default cursor type is `STEPPED` in the development source [M3].
- Groove Scribe draws no line; it highlights the current note [V6].

### Following (auto-scroll)

- Soundslice: the playhead's line stays at the top of the screen by default. "Only scroll when necessary", "middle" and "off" are options [S8].
- Songsterr: scrolls at a line change, only if needed to show **that line and the next one**. After scrolling by hand the page does not jump back at once. Following resumes at a line change when at least half of the line just left is visible, or by pause and Play [N1].
- Guitar Pro: scrolling by hand stops the following until "Resume auto-scroll" is pressed [G4].
- MuseScore: on by default, can be switched off [M1] [M2].

### Muting, mix and sounds

- Groove Scribe mutes hi-hat, toms, snare and kick one by one [V7]. Drumeo switches the recorded drums off with one tap [D1]. Soundslice and MuseScore mute and solo by instrument [S9] [M4].
- No app looked at was found to offer "hands" and "feet". This app's model has exactly these two voices.
- Volumes: click and instruments are separate everywhere a mix exists [S3] [M4] [G2].
- Guitar Pro opens a drum mix with volume and pan per drum from the sound bank's icon [G5].
- MuseScore imports a SoundFont by dropping the file on the window, which opens a dialog, or by a folder. It is then chosen in the mixer's Sound row [M5].

### Accessibility

- alphaTab does not look at `prefers-reduced-motion` (no match in core.mjs), so the app has to.
- WCAG 2.2.2 asks for a way to pause movement that starts by itself. Playback starts by a tap, so 2.3.3 (AAA) is the one that fits: motion set off by the user can be disabled unless it is essential [W1] [W2].

## Part 2: this app's screens

Looked at in Chromium at 320×640, 744×1133, 1024×768 and 1440×900, with a one-bar and a 16-bar exercise.

### Exercises (`src/components/Exercises.tsx`, `MetronomeBar.tsx`)

| Width | Today |
|---|---|
| 320 | List and controls above the notation. Click at y = 544, notation at y = 702, so **the notation is below the screen**. The metronome bar takes three rows (134 px). `main` scrolls. |
| 744 | List as a row on top. Click at y = 324, notation at y = 400. `main` scrolls with a long exercise, and **the metronome bar scrolls away**. |
| 1024 | List at the left. The paper card scrolls inside itself (460 px of 959 px visible). The bar stays. |
| 1440 | As 1024, 592 px of 745 px visible. |

- **Playback belongs here.** It is the main place.
- **Control:** first in `MetronomeBar`, before Click. Play plus a settings icon fits on the same row from 744 up. At 320 the bar grows from 134 to 172 px.
- **Tempo:** the bar's BPM. The tempo mark can say something else: the first screen showed 70 on the paper and 90 in the bar. Practise already redraws the mark with the tempo in use (`ItemScore.tsx`), and Exercises should do the same.
- **Conflict:** beats per bar are taken over only when an exercise is tapped in the list (`select()`), not when its address is opened. The click must take the bars from the exercise while it plays.

### Practise (`src/routines/Practise.tsx`, `PractiseMetronome.tsx`, `usePractice.ts`)

| Width | Today |
|---|---|
| 320 | Paper at 35 % on top, metronome in rows below, then Previous and Next. |
| 744 | Paper at 90 %. Metronome in one row (696 px), Previous and Next below it. |
| 1024 | Paper at 126 %. One row: Previous, metronome (573 px), Next. |
| 1440 | Paper at 165 %. One row, with the "Next:" line beside Next. |

- **Playback belongs here**, most of all: the paper is large and the controls never scroll away.
- **Control:** before Click in `PractiseMetronome`. Play plus a settings icon fits at all four widths without a new row; at 320 the metronome grows by 4 px.
- **Size:** these buttons are 32 px high. That is small for a stick hand; Play deserves more.
- **Tempo:** the tempo being practised at (`practice.tempo`), as for the click.
- **Scrolling:** the `PageViewer` area scrolls, and its page is scaled by a CSS transform.

### Routine read view (`ReadRoutine.tsx`)

The whole routine as one sheet, at 35 to 86 %, no metronome at any width. **No playback.** Practise is one tap away, and playing the sheet would raise questions about moving on between items, which a routine never does by itself. Runner-up: Play beside Practise.

### Editor (`src/editor/`)

| Width | Today |
|---|---|
| 320 | Header in three rows. The sheet is 192 px high. |
| 744 | Header in two rows, sheet 355 px. |
| 1024 | Header in one row, sheet 355 px. |
| 1440 | Header in one row, sheet 386 px. |

- **Playback belongs here**: hearing what was written finds mistakes.
- **Control:** an icon button in `HeaderActions`, before Save. It fits from 744 up. At 320 the row becomes 307 px wide and the page 331 px. With 8 px instead of 12 px side padding on the icon buttons it is 267 px and fits. Runner-up: the sheet's info line, which is always visible but has very small buttons.
- **Tempo:** the exercise's start tempo. The editor shows no metronome and no tempo mark, so the metronome's BPM would be a surprise.
- **Starts at the bar with the editor's cursor**, as Guitar Pro and MuseScore do.
- **Conflicts:**
  - Tapping the sheet moves the cursor. It must not seek.
  - The violet box is the cursor. The playhead needs another look, and the box should be hidden while playing.
  - The sheet scrolls to keep the cursor in view (`useKeepInView`). Only one of the two may scroll at a time.
  - The click may still be running at the metronome's BPM, started on another screen. Play then points the metronome at the exercise's start tempo and bars for as long as playback lasts, as Practise does (`pointAt`, `release`), so there is one tempo. The click restarts with the count-in. Runner-up: Play stops the click.
  - An edit stops playback. Runner-up: Groove Scribe lets notes be changed while it plays [V8].

### Everywhere else

- **Thumbnails, item list, exercise picker, routine edit state:** no playback.
- **Metronome tab:** no notation. Its volume slider stays the click's volume.
- **Account page:** not the place for sounds. Sample files are large and belong to the device.

### Keyboard

- Today the only shortcuts are undo and redo in the editor (`useSheetEditor.ts`), Shift for chords, and Escape in dialogs. Space is free as a shortcut.
- But Space activates a focused button. In Chromium a tapped button keeps the focus, so the next Space presses it again (measured). In the editor's dock Space on a note button **enters a note** (`Dock.tsx`, `onClick` with `detail === 0`).

### The shared metronome

There is one metronome for the app, and it keeps clicking when the screen changes (`MetronomeContext.tsx`). Leaving Practise stops it. It holds the wake lock (`useMetronome.ts`), which playback needs too. In an app installed on the home screen, iOS has a working wake lock from 18.4 [B2].

**The 6/8 problem.** Measured with alphaTab's MIDI generator: a 6/8 bar at `\tempo 60` has 2880 ticks at 960 per quarter, so 3 s. The metronome waits `60 / bpm` for each of its six beats (`metronome.ts`, `advance()`), so 6 s. `pointAt(bpm, beats)` knows the number of beats and not their unit. The built-in "6/8 groove" is affected.

### alphaTab on scaled paper, measured

A 24-bar score in a scrolling box of 300 px, 200 px of other content above it, tap aimed at bar 3, beat 3:

| Scale | Tap hits | Scroll to bar 5, `Continuous` | Scroll to bar 5, `OffScreen` |
|---|---|---|---|
| 1 | bar 3, beat 3 | line at the top | **not scrolled, line out of view** |
| 0.5 | **bar 1, beat 1** | **line above the view** | in view, not scrolled |
| 1.5 | **bar 7, beat 1** | line 72 px too low | **not scrolled, line out of view** |

- The tinted bar was on the right line in every case, measured by its top edge in a test box, not on the Practise screen. The line's sideways position was not measured. It is drawn inside the same scaled page, so it should fit.
- Reasons in core.mjs: mouse positions are screen pixels and bounds are layout pixels (`BrowserMouseEventArgs.getX`); `VerticalOffScreenScrollHandler` compares positions inside the notation with the box's `scrollTop` and ignores what is above the notation.
- The invisible notes that stand for feet rests (`{hide}` in `toAlphaTex.ts`) make no sound in alphaTab's MIDI, and a repeat with ×4 is written out as four passes (both measured).
- alphaTab listens to mouse events only (`mousedown`, `mousemove`, `mouseup`), so dragging a range is not made for touch.
- Consequence: turn `enableSeekToClick` and `enablePlaybackRangeSelection` off, set `ScrollMode.Off` or a `customScrollHandler`, and do taps and following in the app. `SheetSurface.tsx` already has its own hit test.

## Recommended design

| Question | Default | Runner-up, and why not |
|---|---|---|
| Transport | Play turns into Stop. Stop goes back to where it started. | Play/Pause plus Rewind: usual in notation apps, but resuming in the middle of a one-bar groove helps nobody, and it costs a button. |
| Two "Stop" buttons | Click keeps its word and becomes a pressed or not pressed switch. Only Play turns into Stop. | Leave Click as it is and name the new one Pause: less change, but it promises a pause. |
| Space | Plays and stops on Exercises and Practise, unless a text field, a control that uses Space, or a dialog has the focus. None in the editor. | Always, as in Groove Scribe: handier after a tap with the mouse, but keyboard users lose Space on every button. |
| Starts at | First bar. In the editor the cursor's bar. | Tap a bar to start there: worth adding for long exercises, needs the app's own hit test. |
| Count-in | One bar, on, only at the start, with the click's sound. | Off, as in notation apps: faster to hear, no time to get ready. |
| Click already running when Play is pressed | Playback enters at the click's next bar line. The running click is the count-in. In the editor the tempo can differ, so there the click restarts with a count-in. | Restart both: simpler, but breaks the beat the user is playing to. |
| Click with playback | Off unless Click is on. It can be switched while playing and stays in time. | Always on: hides the groove. |
| Loop | Whole exercise, on. | Off: exercises are one or a few bars. A range of bars comes later. |
| Repeats | Played as written. | Ignored. |
| Speed | The BPM shown. A change applies at once. | Percentage: a second number for the same thing. |
| What BPM counts | Quarter notes, as the tempo mark says, wherever there is notation. The click gets the beat's unit from the exercise. | Beats of the time signature, as the metronome does now: contradicts the printed mark. |
| Playhead | Line across the staff, moving smoothly, plus a faint tint on the bar. Not violet. With reduced motion the line jumps from beat to beat and scrolling does not glide. | Highlighted beat only: calmer, but looks like the editor's cursor. |
| Following | At a line change, scroll only if that line or the next is not visible. Scrolling by hand stops it until the next Play. | Line always on top, as in Soundslice: more movement. |
| Exercises at 320 and 744 | The metronome bar sticks to the top while playing. | Let it scroll away: then Stop is out of reach. |
| Muting | Two switches, Hands and Feet, both on. | One per drum: a mixer, later. |
| Settings | One popover beside Play: count-in, loop, hands, feet, drum volume, sounds. | A settings page: too far from the kit. |
| Choosing and importing sounds | "Sounds" in that popover opens a dialog: a list with the built-in set first, Import, Remove. Import shows progress, then which drums were found and which are missing. | On the Metronome tab: not seen while practising. |
| Moving to another item | Playback stops. Keep running goes on ruling the click only. | Keep running covers playback too: a new exercise would start with nobody ready. |
| Leaving | Playback stops when its notation leaves the screen. The click behaves as today. | Playback goes on, as the metronome does: sound without notation. |

If the first version has to be smaller, leave out Hands and Feet first, then playback in the editor.

**Screen readers:** the button's name changes between "Play" and "Stop". The playhead is hidden from them and nothing is announced per beat. Import results are announced once.

**Folder import on iPad:** `webkitdirectory` works from iOS 18.4 [B1]. A file or zip picker is needed for older versions.

### Proposed glossary terms

- **Playback**: the app sounding an exercise from its notation. Not the metronome's click.
- **Playhead**: the line that shows where playback is. Never "cursor": that is the editor's. "Pull cursor" belongs to sync.
- **Count-in**: the bar of clicks before playback starts.
- **Loop**: playback starting again at the beginning when it reaches the end.
- **Following**: scrolling so that the playhead stays in view.
- **Sound set**: the samples that playback uses, one or more per drum. Not "kit": `KIT` in the code is the list of drums that can be written.
- **Sample library**: a file or folder in a common format that a sound set is imported from.

## Not verified

- Touch on a real iPad. The screens were looked at in Chromium only, and alphaTab's touch behaviour is read from its source.
- Where alphaTab's moving line stands sideways on scaled paper.
- Focus after a tap in Safari: WebKit could not be started here.
- Any behaviour with a screen reader.
- Star-marked defaults in the overview, and the defaults of Songsterr and Guitar Pro.
- MuseScore's count-in and cursor type come from its development branch, not from a 4.x release. The handbook page does not mention either. No default shortcut for loop, metronome or rewind was found in `shortcuts.xml` at that commit.
- Melodics' shortcuts during a lesson: the help page's text did not contain the list.
- Drumeo beyond one blog post. Its player is behind a login.
- Logic: its count-in and metronome pages were not read closely, and nothing here rests on them.
- The widths of the new controls were measured with copies of existing buttons put into the page, not with a finished design.
- How bars that are too long sound. A bar that is too short is filled with silence to its full length (measured).

## Sources

- [S1] https://www.soundslice.com/help/en/player/tips/1/keyboard-shortcuts/
- [S2] https://www.soundslice.com/help/en/player/basic/141/navigating-playback/
- [S3] https://www.soundslice.com/help/en/player/basic/8/metronome-and-count-in/
- [S4] https://www.soundslice.com/help/en/player/basic/4/looping/
- [S5] https://www.soundslice.com/help/en/player/basic/5/playback-speed/
- [S6] https://www.soundslice.com/help/en/player/basic/286/speed-training/
- [S7] https://www.soundslice.com/help/en/player/advanced/292/playhead-style-color/
- [S8] https://www.soundslice.com/help/en/player/advanced/116/playhead-scrolling-options/
- [S9] https://www.soundslice.com/help/en/player/basic/7/synthetic-playback/
- [M1] https://handbook.musescore.org/sound-and-playback/playback-controls
- [M2] https://github.com/musescore/MuseScore/blob/39f4c6a8db064c7c9c96a3057f4346b61014ebeb/src/notation/internal/notationconfiguration.cpp#L192-L204
- [M3] https://github.com/musescore/MuseScore/blob/39f4c6a8db064c7c9c96a3057f4346b61014ebeb/src/playback/internal/playbackconfiguration.cpp#L114
- [M4] https://handbook.musescore.org/sound-and-playback/mixer
- [M5] https://handbook.musescore.org/sound-and-playback/soundfonts
- [G1] https://www.guitar-pro.com/docs/gp8/audio/playback/play and https://www.guitar-pro.com/docs/gp8/appendix/shortcuts
- [G2] https://www.guitar-pro.com/docs/gp8/audio/playback/tempo-metronome
- [G3] https://www.guitar-pro.com/docs/gp8/audio/playback/speed
- [G4] https://static.guitar-pro.com/gp8/manual/Guitar-Pro-8-user-guide.pdf, "Scrolling in playback mode"
- [G5] The same PDF, "Drum mix"
- [N1] https://www.songsterr.com/help, "Shortcuts" and "How does the tab scroll during playback on the website?"
- [A1] core.mjs lines 30669 and 30676 (`enableSeekToClick`, `enablePlaybackRangeSelection`)
- [A2] https://github.com/CoderLine/alphaTabWebsite/blob/8690cf3d1c0acee7f987d11d1b071b427ebc3cec/src/components/AlphaTabFull/player-controls-group.tsx
- [A3] The same folder, `playback-speed-slider.tsx`
- [A4] The same folder, `styles.module.scss`, and https://www.alphatab.net/docs/guides/styling-player
- [A5] https://www.alphatab.net/docs/reference/settings/player/enableanimatedbeatcursor
- [V1] https://github.com/montulli/GrooveScribe/blob/08d14fb4a7836662839d898d720e4a8864f41fb7/js/groove_utils.js#L510-L550 and `gscribe_help.html` in the same commit
- [V2] The same commit, `js/groove_writer.js` line 112
- [V3] The same commit, `js/grooveData.js` line 117
- [V4] The same commit, `js/groove_utils.js` line 148
- [V5] The same commit, `gscribe_help.html`, "Auto Speed Up"
- [V6] The same commit, `js/groove_utils.js` lines 871 to 900
- [V7] https://www.mikeslessons.com/groove/, menus of the row labels
- [V8] The same commit, `gscribe_help.html`, "Editing tips"
- [L1] https://support.melodics.com/en/articles/8051982-the-melodics-metronome
- [L2] https://support.melodics.com/en/articles/6777027-practice-mode
- [D1] https://www.drumeo.com/beat/why-drummers-should-use-drumless-tracks/
- [P1] https://support.apple.com/guide/garageband-ipad/change-song-settings-chs2a762fad/ipados
- [W1] https://www.w3.org/WAI/WCAG22/Understanding/pause-stop-hide.html
- [W2] https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html
- [B1] https://github.com/mdn/browser-compat-data/blob/main/api/HTMLInputElement.json, `webkitdirectory`
- [B2] https://github.com/mdn/browser-compat-data/blob/main/api/WakeLock.json
