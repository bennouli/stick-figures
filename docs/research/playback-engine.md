# Playback engine: alphaTab's player or our own

Date: 2026-12-24

Question: which engine plays an exercise and moves the cursor? (A) alphaTab 1.9.0's own player, (B) our own Web Audio sampler with alphaTab only drawing, or (C) our own sampler with alphaTab's cursor driven through its external-media mode.

References of the form `core:123` are lines of `node_modules/@coderline/alphatab/dist/alphaTab.core.mjs`, version 1.9.0 (build 37). `d.ts:123` is `alphaTab.d.ts` beside it. "Measured" means a throwaway page or Node script outside the repo, described under Measurements.

## Summary

**Recommendation: B.** Our own sampler plays from the `Exercise` model on one `AudioContext` shared with the metronome, and our own cursor is placed from `boundsLookup`. alphaTab's player stays disabled, as today. **Runner-up: C**, which also works and is the fallback if we want alphaTab's scrolling and note highlighting for free. **A is ruled out.**

What decides it:

1. **A cannot share a clock with the metronome.** It opens its own `AudioContext`, takes none from outside, and has no "start at time t".
2. **A loads only SF2 and SF3, and skips every stereo sample in them.** The sound is then silent, with one console warning. It has no round robin.
3. **A merges sounds we draw apart.** Rimshot plays as snare, half-open hi-hat plays as open hi-hat.
4. **A's default output makes no sound in a plain Vite build.** Its worklet needs alphaTab's Vite plugin or wiring of our own; only the legacy ScriptProcessor output works without. Both always need a Worker, whatever `core.useWorkers` says.
5. **The cursor does not need the synth.** Both B and C moved a correct cursor through repeats and a tempo change in Chromium, Firefox and WebKit, with no Worker and no `AudioContext` made by alphaTab.
6. **B over C:** in C a second timeline (alphaTab's MIDI) has to agree with ours, its play/pause/seek state machine has to be answered, and its cursor runs about 50 ms behind the position it is given. B's cursor needs one small function over `boundsLookup`, which the editor's sheet already uses.

| | A: alphaSynth | B: own sampler, own cursor | C: own sampler, alphaTab's cursor |
|---|---|---|---|
| Clock shared with the metronome | no | yes | yes |
| Sample formats | SF2, SF3, mono samples only | whatever we parse and `decodeAudioData` decodes | as B |
| Velocity layers | yes | ours to build | as B |
| Round robin | no | ours to build | as B |
| Hi-hat choke | yes, if the file sets an exclusive class | ours to build | as B |
| Every `KIT` entry its own sound | no (2 pairs merge) | yes | yes |
| Worker / worklet needed | yes / yes | only the metronome's ticker worker | as B |
| Cursor, scroll, highlight | included | ours to build | included |
| Extra download, minified | 2.5 MB of scripts (0.6 MB gzip) + a 1 MB SoundFont | our code only | our code only |

## A: alphaTab's player

### Player modes and output modes

- `PlayerMode`: Disabled 0, EnabledAutomatic 1, EnabledSynthesizer 2, EnabledBackingTrack 3, EnabledExternalMedia 4 (d.ts:14128).
- `PlayerOutputMode`: WebAudioAudioWorklets 0 (default, falls back to ScriptProcessor), WebAudioScriptProcessor 1 (d.ts:14159).
- **`core.useWorkers=false` does not remove the worker.** `createWorkerPlayer` creates the synth Worker in both output modes and never reads the setting (core:45863). Measured: one Worker with `useWorkers=false`, in both modes. The Vite docs say that without a worker alphaTab "synthesizes on the main thread" (<https://alphatab.net/docs/getting-started/installation-vite>); in the 1.9.0 code there is no such path in `createWorkerPlayer`.
- The worklet output needs a secure context and `AudioWorkletNode` (core:45863 ff.). It loads the worklet module again on every `play()` (core:46254 ff.).

### Vite and the service worker

- alphaTab.mjs loads its worklet as `new URL("./alphaTab.worklet.mjs", import.meta.url)`. Plain Vite 8.4.4 treats that small file as an asset and inlines it as a `data:` URL. Its relative import of the core then cannot resolve. Measured in Chromium: `Failed to resolve module specifier "./alphaTab.core.mjs"`; the player reports state "playing", no beat is reported, no sound comes out. The error is only logged to the console. With the ScriptProcessor output the same build did play.
- `@coderline/alphatab-vite` solves this by emitting worker and worklet as chunks that share the core with the page (<https://alphatab.net/docs/getting-started/installation-vite>). It is not installed here, and was not run for this research. Wiring worker and worklet by hand through Vite's `?worker` imports worked in all three browsers.
- Precache would have to change: `pwa.config.ts` leaves out `alphaTab.worker-*` and lists no `sf2`/`sf3`. Both files are under the 4 MiB limit there.
- Sizes, minified, wired by hand (each entry holds its own copy of the core): worker 1,253,716 bytes (302 kB gzip), worklet 1,253,722 bytes (302 kB gzip), `sonivox.sf3` 977,208 bytes, `sonivox.sf2` 1,351,896 bytes. The plugin's shared chunk should avoid the copies; not measured.
- The player code is in the page's bundle already, whether used or not. B and C add nothing there.

### Sample formats and kits

The loader accepts a RIFF file of type `sfbk` and nothing else (core:42051 ff.). SFZ text and WAV gave "Soundfont is not a valid Soundfont2 file". Measured with a small SF2 built for the purpose, rendered offline through alphaSynth:

| Feature | Result |
|---|---|
| SF2 and SF3 (Vorbis) | both work; the shipped Sonivox files rendered |
| Velocity layers | work (`noteOn`, core:43170 ff.) |
| Hi-hat choke | works through the SF2 exclusive class; where a zone has none, the open hi-hat rings on through the stroke (seen with a pedal zone without the class) |
| **Stereo samples** | **skipped**, with "Skipping load of unsupported sample"; the key is silent. `loadPresets` takes only samples whose type has the mono bit |
| Round robin | none: every matching region plays on every hit |
| Several kits | presets in bank 128, chosen by program number; a second file can be appended, and for the same bank and program the last one loaded wins |
| Cymbal tails | a note is released at the end of its written value. With SF2's default release a 1 s ride written as a sixteenth stopped after about 0.25 s; with a long release in the file it rang out |
| Modulators, chorus and reverb sends | not implemented (comment above `TinySoundFont`, core:43160 ff.) |

### Clock, latency, drift

- The output calls `new AudioContext()` without options (core:26526 ff., 26579 ff.). There is no setting or constructor argument for a context. With the existing metronome the app would run two contexts.
- Samples pass through a 500 ms buffer (`bufferTimeInMilliseconds`, core:30827) that a Worker fills by messages. `play()` takes no start time, so a click and a stroke cannot be put on the same instant.
- Time from `play()` to the first sound, measured on a desktop without real audio hardware: worklet 21 to 55 ms in Chromium, 21 to 91 ms in Firefox, 47 to 100 ms in WebKit; ScriptProcessor 181 to 206 ms. The measurement resolves about 20 ms, so small differences mean nothing; what matters is that the start cannot be scheduled, and so neither can the offset to the metronome.
- Once running, both contexts normally follow the same output device, so the offset, not drift, is the main problem. Drift between two contexts was not measured.
- Events are quantised to blocks of 64 samples (`MicroBufferSize`, core:3829 ff.), 1.5 ms at 44.1 kHz.
- The reported position counts samples handed to the output. The core never reads `outputLatency`, so over Bluetooth the cursor should run ahead of the sound (not tried).
- Its own `metronomeVolume` and `countInVolume` stay in sync with it, but play one SoundFont key (33) at one velocity (core:43170 ff.). They have no accents, muted beats or subdivisions as our metronome has.

### Tempo change while playing

`playbackSpeed` (0.125 to 8, core:3836) re-seeks and drops what is buffered (core:44056 ff.). Measured from 120 to 180 BPM: the strokes went from 0.500 s to 0.333 s apart, and the first one after the change came late, by about 10 to 50 ms with the worklet and 130 to 145 ms with ScriptProcessor. Handing over changed notation (`api.tex`) stops playback, because `loadMidiFile` calls `stop()`.

### iPadOS

- `activate()` resumes a `suspended` or `interrupted` context, but only on `play()` or, once, on the first touch (core:26579 ff.). The core has no `statechange`, `visibilitychange` or `audioSession` handling at all.

## How alphaTab plays our notation

This is what A sounds like, and the timeline that C's cursor follows. Taken from the MIDI alphaTab generates for the output of `toAlphaTex`. alphaTab counts 960 ticks per quarter, our model 3360.

### Every KIT entry

| `KIT` | alphaTex | Articulation id | MIDI note played | Remark |
|---|---|---|---|---|
| kick | kickhit | 35 | 35 | a kit that has its kick only on 36 stays silent |
| hihatPedal | pedalhihathit | 44 | 44 | |
| snare | snarehit | 38 | 38 | |
| **snareRim** | snarerimshot | 91 | **38** | same as snare |
| snareCrossStick | snaresidestick | 37 | 37 | |
| hihat | hihatclosed | 42 | 42 | |
| **hihatHalf** | hihathalf | 92 | **46** | same as open |
| hihatOpen | hihatopen | 46 | 46 | |
| tomHigh | hightomhit | 48 | 48 | |
| tomMid | midtomhit | 47 | 47 | |
| tomFloor | lowtomhit | 45 | 45 | General MIDI's floor toms are 41 and 43 |
| ride | ridemiddle | 51 | 51 | |
| rideBell | ridebell | 53 | 53 | |
| crash | crashhighhit | 49 | 49 | |
| crash2 | crashmediumhit | 57 | 57 | |
| splash | splashhit | 55 | 55 | |
| china | chinahit | 52 | 52 | |

Articulation table: `PercussionMapper`, core:5515 ff.; the note played is `outputMidiNumber` (`_generateNote`, core:48232). For our own import mapping this means: map `KIT` to a list of candidate notes with fallbacks (kick 36 then 35, floor tom 43, 41, then 45), not to alphaTab's single number.

### Notation

| Notation | What alphaTab plays |
|---|---|
| Repeats | play counts are followed: `repeatEnd: 3` gives three passes. A `repeatEnd` without a start goes back to **bar 1**, also when an earlier repeat has closed: with bars 1 and 2 repeated and a second repeat end on bar 4, it plays 1 2 1 2 3 4 1 2 1 2 3 4. A start without an end plays once. Nested repeats play nested |
| Flam | one grace note, 1/32 before the beat |
| Drag | two, 1/64 each, before the beat |
| Ruff | three, 1/128 each, before the beat |
| Grace notes in general | same velocity as the main note. Their time is a note value, so it stretches with the tempo: a flam is 75 ms wide at 100 BPM and 125 ms at 60. On the first beat of the exercise everything is shifted back to make room (`midiTickShift`) |
| Tremolo 1, 2, 3 | even strokes, all at the note's velocity; no buzz. The number halves the **beat's own** value: on a quarter 8ths, 16ths, 32nds; on an eighth 16ths, 32nds, 64ths; on a half **quarters, 8ths, 16ths**. `Beat.tremolo`'s comment in `model.ts` is right for quarters only |
| Tremolo on a chord | all notes of the chord are repeated, the kick too |
| Accent, marcato, ghost | velocity +16, +32, -16 |
| Dynamics | ppp to fff = 15, 31, 47, 63, 79, 95, 111, 127. Without one: f (95). A dynamic lasts until the next one, and in alphaTex's writing order: `toAlphaTex` writes all bars of the hands before the feet, so the feet start with the hands' **last** dynamic: with pp in bar 1 and ff in bar 2, separate voices, the kick of bar 1 plays ff |
| Staccato | shorter note, same velocity |
| Tuplets | right, rounded down to whole ticks: a 7-tuplet's notes are 274 ticks instead of 274.29. Under 1.5 ms at 100 BPM, and gone at the next bar |
| Two voices | both play; the hidden filler notes for feet rests (`kickhit{hide}`) are silent. Merged and separate voices sound the same |
| Bar too long | the next bar starts on time; the extra notes sound **on top of it** |
| Bar too short | silence up to the bar's full length |

## Cursor

### alphaTab's own

- Drawn as HTML over the score, not in the SVG: `.at-cursors` holds `.at-selection`, `.at-cursor-bar` and `.at-cursor-beat` (3 px wide), all unstyled until CSS gives them a background (core:45942). Played notes get the class `at-highlight`. Example styles: <https://alphatab.net/docs/tutorial-web/player>.
- It moves by a CSS transition from beat to beat (`ToNextBeatAnimatingCursorHandler`, core:49145). `api.customCursorHandler` replaces the placing (d.ts:9725), `customScrollHandler` the scrolling.
- API: `tickPosition`, `timePosition`, `playbackRange` (start and end tick), `isLooping`, `playbackSpeed`, `countInVolume`, `metronomeVolume`, `playedBeatChanged`, `activeBeatsChanged`, `playerPositionChanged`, `scrollToCursor()`. `ScrollMode`: Off, Continuous, OffScreen, Smooth (d.ts:15989).
- It exists whenever `playerMode` is not Disabled (`_hasCursor`, core:52545), so it does need a player, **but not the synth**.

### Driven from our clock (option C)

`PlayerMode.EnabledExternalMedia` is documented for this: set a handler on `api.player.output`, then call `updatePosition(ms)` (<https://alphatab.net/docs/guides/audio-video-sync>, d.ts:9808). Measured with an `AudioContext` clock and `useWorkers=false`:

- alphaTab made no Worker, no `AudioContext`, no worklet, and needed no SoundFont. No Vite plugin needed.
- Beats came in the right order through a repeat with a grace note, in Chromium, Firefox and WebKit.
- `playbackSpeed = 1.5` while playing kept the cursor right; alphaTab calls `seekTo` with the new position, on which our clock must be set anew.
- Looping bar 2 by wrapping the position ourselves, with `isLooping` on, worked for all passes watched (Chromium only).
- `api.tex()` while playing stops and calls the handler's `pause` and `seekTo(0)`.
- `playedBeatChanged` came 25 to 50 ms after the position it belongs to, and the line stood about 50 ms behind (up to three animation frames are chained, core:51800 to 52340, 53586). Feeding the position that much ahead would hide it.
- The cursor followed the notes over line breaks and back in a repeat (Chromium, WebKit).
- The mode must be set only on the instance that plays. `alphaTabSettings()` is shared by `Score`, `SheetSurface` and `measureNotation`, and each of them makes its own `AlphaTabApi`.
- Its metronome and count-in are silent in this mode (`BackingTrackAudioSynthesizer`, core:44676): both would be ours.

### Our own (option B)

`boundsLookup` is filled with the player disabled; this is what `src/editor/SheetSurface.tsx` already relies on. It offers:

- `findBeat(beat)`: `onNotesX`, documented as "where the cursor should be at the time when this beat is played" (core:39119), plus `visualBounds` and `realBounds`.
- from there `barBounds.masterBarBounds` (top and height of the staff, bar index) and `staffSystemBounds` (the line of music, for scrolling); also `findMasterBarByIndex` and `getBeatAtPos` for tapping to a position.

Tried and working in all three browsers: per bar, collect `(beat.displayStart, onNotesX)` of all beats that are not grace notes, over both voices, add the bar's end, and interpolate linearly. It reads alphaTab's own score, so it needs no mapping from model beats to drawn beats. That matters because `Score` merges the feet into the hands and splits beats, so the indices differ. Positions within a bar convert with 3360 / 960 = 3.5. The anchors are right over line breaks, and have to be collected again after every render (`postRenderFinished`), since a new width moves bars to other lines.

## B: what we have to build

1. **Timeline**: a pure function from `Exercise` to strokes (tick, instrument, velocity) and the order of bars played. It covers repeats, grace notes, tremolo, dynamics, and bars too long or too short. Easy to test without sound.
2. **Scheduler**: the metronome's lookahead pattern (`src/audio/metronome.ts`: 25 ms worker tick, 120 ms ahead) on the **same** context and tick clock. A tempo change sets a new anchor (tick, time) at the next unscheduled stroke.
3. **Sampler**: one `AudioBufferSourceNode` per stroke with a gain; velocity layers, round robin, choke groups with a short fade, tails that ring out.
4. **Cursor**: a `div` moved by `transform` each animation frame, at `currentTime - outputLatency`, with the interpolation above.
5. **Scrolling, loop range, count-in, highlight if wanted.** `SheetSurface` has a keep-in-view helper to start from.
6. **One owner for the `AudioContext`.** Today `Metronome` creates and closes it privately; it has to move out so both use it.

Measured with a prototype of 2 and 4, on a hard-coded list of quarter notes: 17 strokes over a repeat with a change from 120 to 180 BPM. In all three browsers every stroke was where it was planned, within the detector's resolution of 1.3 to 1.5 ms (64 samples).

### Why not play from alphaTab's generated MIDI

Our sampler could take its strokes from alphaTab's `MidiFile` and skip step 1. Against it: the events carry only the MIDI note, so rimshot and half-open hi-hat are lost there too; grace notes, tremolo, dynamics and too long bars would come out as in the table above; and it ties the sound to a drawn score.

### Points where our timeline should differ from alphaTab's

These are judgements, not findings:

- **Grace notes in milliseconds**, not note values (about 30 ms per stroke, limited by the gap before the beat), and softer than the main note.
- **Repeat end without a start** goes back to the bar after the last closed repeat, not to bar 1.
- **Tremolo** as strokes by the slashes as written (on a half note 8ths, 16ths, 32nds). Whether 3 slashes play as a buzz is a decision to take.
- **Dynamics** per voice, as the model stores them.
- **Bars too long**: cut at the bar line, so nothing sounds over the next bar. The bar's length must stay the time signature's in any case.

## Safari and iPadOS

For B and C; A has the same browser under it but handles less of it.

- `navigator.audioSession` exists from Safari 16.4 (<https://github.com/mdn/browser-compat-data/blob/main/api/Navigator.json>). With type `playback`, Web Audio is not muted by the silent switch (<https://bugs.webkit.org/show_bug.cgi?id=237322>, last comment: from iOS 17). The metronome sets this already.
- `outputLatency` exists only from Safari 18.4 (<https://github.com/mdn/browser-compat-data/blob/main/api/AudioContext.json>), so the `|| 0` the metronome uses is needed.
- `interrupted` is a state in the spec (<https://webaudio.github.io/web-audio-api/>, `AudioContextState`). `resume()` during an interruption is rejected with `InvalidStateError`. So: listen to `statechange`, pause playback when the state is not `running`, and resume on the next tap.
- Sound in installed web apps in the background was fixed in iOS 15.4 (<https://bugs.webkit.org/show_bug.cgi?id=198277>), and for `playback` sessions with Web Audio in iOS 17.5 (<https://bugs.webkit.org/show_bug.cgi?id=261554>; marked fixed, the version is from a user's comment there).
- **Still open:** after returning to the foreground a context can say `running` while `currentTime` stands still; `suspend()` then `resume()` brings it back (<https://bugs.webkit.org/show_bug.cgi?id=263627>, status NEW, last changed 2026-12-02). The scheduler should watch for a clock that does not advance.

## Attribution

alphaTab asks that its "alphaTab.net" mark in the score is not hidden, covered or cropped without permission. Scores of up to 10 bars and at most 2 tracks do not show it; longer ones show it above the end of the first line (<https://alphatab.net/docs/attribution>). Playback controls must not be laid over that spot. The same page announces a later licence with an attribution clause; 1.9.0 is MPL-2.0.

## Measurements

- Vite 8.4.4 production builds served over HTTP on localhost, not the dev server. Browsers from Playwright 1.66.1: Chromium 161 and Firefox 162 headless on Linux, WebKit 27.2 in Playwright's Linux image.
- The page wrapped `Worker`, `AudioContext`, `AudioWorkletNode` and `createScriptProcessor` to count what alphaTab creates, and recorded the output to find the strokes.
- MIDI: `toAlphaTex` from this repo, then alphaTab's importer and `MidiFileGenerator`, in Node 24.
- SoundFont features: a self-made SF2 with sine waves of different pitch per zone, rendered with `AlphaSynth.exportAudio`.

## Not verified

- **Anything on a real iPad.** WebKit on Linux says nothing about the audio session, interruptions, the silent switch, background behaviour, real latency or Bluetooth. This needs a device test before release.
- Real output latency on any audio hardware; all timings are from machines without a sound device.
- Drift between two `AudioContext`s over a long session.
- `@coderline/alphatab-vite` in this app's build, and the sizes with it.
- alphaSynth with a third-party stereo drum SoundFont. The skipping was seen with a self-made file and matches the code.
- CPU and memory use of alphaSynth or of our sampler with large kits on an iPad.
- Mode 4 with a count-in, with `playbackRange`, and looping in Firefox and WebKit.
