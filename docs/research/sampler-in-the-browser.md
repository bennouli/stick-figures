# A drum sampler in the browser

Research note, 2026-12-24. How to build a precise, cheap drum sampler and playback clock with plain Web Audio, how to keep imported sample libraries on the device, and how to test both.

"Measured" means measured for this note, on one Linux desktop (24 threads), with the browsers of Playwright 1.66.1: Chromium 161, Firefox 162.0.1, WebKit 27.2. That WebKit is the **Linux port** in Playwright's container. It has other audio and storage back ends than Safari and says nothing certain about an iPad. No iPad was available. Sources were read on 2026-12-24; "main" is the main branch on that day.

"Playback cursor" here is the moving position while an exercise plays. It is not the editor's **Cursor** of the glossary.

## Summary

| Question | Answer | Runner-up |
|---|---|---|
| Scheduler | Lookahead on the main thread, woken by the worker that exists, one `AudioBufferSourceNode` and one `GainNode` per hit. Horizon 200 ms, not 120 ms | A mixer in an `AudioWorklet` |
| Clock and playback cursor | `currentTime - baseLatency - outputLatency`, latency read at most once a second, smoothed with `performance.now()`. Never `getOutputTimestamp()` | The raw `currentTime` per frame |
| Contexts | One `AudioContext` for metronome and playback. During playback the click is an event of the same timeline | Two schedulers, aligned at the start |
| Limiter | Headroom and a `WaveShaperNode` soft clipper on the master | `DynamicsCompressorNode` |
| Interruptions on iPadOS | Stop playback, keep the decoded buffers, and be able to replace the context | `resume()` alone |
| Storage | IndexedDB in a database of its own, one record per sample file, bytes as `ArrayBuffer` | Origin private file system with sync access handles in a worker |
| Memory | Decode only what the exercise needs. 128 MB of decoded sound at most; a kit file of 500 MB at most | Decode the whole kit |
| Account | Kits are device-only. Sign out, "Remove from this device" and deleting the account leave them alone | Remove them with the account's data |

Two findings change existing code:

1. `src/audio/useMetronome.ts:67` reads `outputLatency` on every frame. That can freeze the tab in Firefox on Linux (§3.2).
2. The metronome's horizon of 120 ms (`src/audio/metronome.ts:37`) is too short once the main thread also draws notation (§1.1).

## 1. Engine

### 1.1 Lookahead or AudioWorklet

The metronome wakes every 25 ms from a worker and schedules 120 ms ahead (`metronome.ts:36-37`, `ticker.worker.ts`). This is the established pattern; web.dev's version uses 25 ms and 100 ms [1]. The worker only sends the tick. Scheduling still runs on the main thread, so a blocked main thread delays it.

Measured: a note every 62.5 ms for 4 s, with the main thread blocked every 300 ms. Notes scheduled too late, and by how much at worst:

| Horizon | Block | Chromium | Firefox | WebKit (Linux) |
|---|---|---|---|---|
| 120 ms | 100 ms | 1 (5 ms) | 0 | 1 (1 ms) |
| 120 ms | 150 ms | 6 (45 ms) | 2 (13 ms) | 5 (43 ms) |
| 200 ms | 150 ms | 0 | 0 | 0 |
| 200 ms | 250 ms | 9 (69 ms) | 5 (26 ms) | 7 (70 ms) |
| 300 ms | 250 ms | 0 | 0 | 0 |

alphaTab draws on the main thread here (`useWorkers = false`, `alphaTabSettings.ts:26`). Measured, drawing a score again blocks the main thread for up to 8-12 ms (4 bars), 18-25 ms (16 bars) and 47-65 ms (64 bars) of sixteenths. An iPad's figures are not verified; at two to three times these, 120 ms is used up and 200 ms mostly holds.

A note whose time has passed plays at once [2], so it sounds late and bunches up with the next. Skip a note that is more than about 30 ms late instead.

**Do not schedule the whole exercise at once.** Nodes that wait still cost time. Measured, rendering 30 s of 2 s stereo samples offline, the same graph and samples scheduled 200 ms ahead or all before the start (Firefox cannot do the first offline, §6.2):

| Hits per second | Chromium, ahead | Chromium, all | WebKit (Linux), ahead | WebKit (Linux), all | Firefox, all |
|---|---|---|---|---|---|
| 20 | 0.21 s | 1.3 s | 0.25 s | 1.2 s | 0.20 s |
| 40 | 0.52 s | 2.8 s | 0.66 s | 2.7 s | 0.41 s |
| 80 | 1.3 s | 6.1 s | 1.7 s | 5.8 s | 0.88 s |

Disconnecting finished hits or not made no difference, so it is the waiting ones that cost.

40 hits per second is three drums on every sixteenth at 200 bpm. With a lookahead it takes about 2% of one desktop core.

A mixer written as an `AudioWorkletProcessor` was cheaper still: 0.43 s in Chromium, 1.0 s in Firefox and 0.29 s in WebKit for 60 s at 40 hits per second. It is not worth it here. It needs its own copy of every sample (or `SharedArrayBuffer`, which needs cross-origin isolation), its own resampling, fades and stop messages, and worklets have bugs of their own in WebKit, such as an open one that delays all sound for good (for worklets that grow WebAssembly memory) [3]. It becomes the better choice if nodes turn out too expensive on an old iPad.

### 1.2 A hit

- `source -> gain -> bus of the run -> master`. `source.start(t)` is accurate to one frame: measured offsets of 0 or 1 frame in all three engines (they round a time between two frames differently).
- **Velocity.** SFZ defines the default gain as `(velocity / 127)^2` [4]. Use it for imported kits unless the format says otherwise, and give notes a velocity: for example ghost 40, normal 90, accent 115, marcato 127, scaled by the beat's `dynamic`. The numbers are a proposal, not from a source.
- **Round robin.** A counter per sound and layer, advanced when a hit is scheduled and reset at the start of a run, so that a run is repeatable and testable.
- **Choke.** SFZ's fast mute fades in 6 ms [5]. For the hi-hat use 20 ms, to be tried by ear. As the closing hit is scheduled ahead, the fade can be exact: `gain.setValueAtTime(g, t)`, `gain.linearRampToValueAtTime(0, t + 0.02)`, `source.stop(t + 0.021)`. Measured with 10 ms: the same envelope in all engines, no step larger than 0.001. Avoid `setValueCurveAtTime` and `cancelAndHoldAtTime`: Firefox does not cancel a curve in progress and lacks the second [6].
- **What chokes.** Closed, half open and pedal stop a sounding open or half open hi-hat. Imported groups (`off_by` in SFZ, exclusive classes in SoundFonts) map to the same mechanism.
- **Polyphony.** Cymbals are long: a ride of one free kit lasts 20 s, which at 13 hits a second is 260 voices. Allow 8 voices per sound and 64 in all, and fade the oldest out over 30 ms.
- Disconnect the gain in `source.onended`, so that nothing is left over.

### 1.3 Master

`DynamicsCompressorNode` is a poor limiter for drums:

- It delays by 6 ms; the spec builds that in [7]. Measured: 288 frames at 48 kHz in all engines.
- It adds make-up gain. With threshold -3 dB and ratio 20, a quiet signal came out 1.22 times as loud.
- Firefox differs on short sounds. Of five equal hits (0.1) the first came out at 0.043 and the rest at 0.122; Chromium and WebKit gave 0.121 for the first. For hits of 0.5 Firefox stayed at half of the others' level.

A `WaveShaperNode` with a curve that is straight up to 0.8 and bends to 1.0 above gave the same output in all three engines, no delay, and a peak of 1.0 for an input of 3.0. Its input is clamped to -1..1, so put a gain of 1/4 before it and stretch the curve by 4. Lower the kit by 6 dB so that the clipper only catches peaks. Click and samples go through the same chain either way.

### 1.4 Timeline, tempo, loop, stop, count-in

- Turn the exercise into a flat, sorted list of events in ticks (3360 per quarter, `src/exercise/model.ts:101`), with repeats unrolled. This is a pure function.
- Keep **anchors** `{ tick, time, bpm }`. A tempo change adds an anchor at the first tick that is not scheduled yet, so it is heard after at most the horizon. The cursor uses the same anchors backwards.
- **Loop**: the list starts again at an absolute time. Never add up rounded durations.
- **Stop at once**: every run has a bus of its own. Fade it out over 10 ms, then call `stop()` on every source and disconnect the bus. A source that was started for later and is stopped first makes no sound (measured in all engines). A new run gets a new bus, so it can start during the fade.
- **Count-in**: click events at negative ticks. Start about 100 ms after `currentTime`, so that grace notes before the first beat have room.
- Do not suspend the context to pause. Safari has an open bug that replays a piece of old sound on `resume()` [8], and `resume()` is what fails most often on iOS (§2).

### 1.5 One context for both

Move the context, the master and the ticker out of `Metronome` into a module that both use. Two contexts have two clocks and two unlocks.

During playback, make the click an event of the playback timeline: beats come from the bars' time signatures, and tempo, loop and stop then apply to both. `scheduleClick` stays the one place that makes the sound. The free-running metronome stops when playback starts. The runner-up, giving `Metronome` a start time and letting it run beside playback, needs both to be told of every tempo change, loop and change of time signature at the same tick.

## 2. iPadOS

- **Unlock.** A new context stays suspended until `resume()` is called in a user action [6]. Call it first in the tap handler, before awaiting any loading or decoding.
- **Mute switch.** WebKit gives a page that only uses Web Audio the category "ambient" [9], which the silent switch and the lock screen silence [10]. Setting `navigator.audioSession.type` to `"playback"` (Safari 16.4 [6]) avoids that; `metronome.ts:97` does it already. The price: "playback" is exclusive and pauses other apps' music [11], so nobody can practise to a song from another app. **This is a product decision.** Recommended: keep "playback", as a silent app looks broken. The alternative, "ambient", mixes with other apps and is silenced by the switch and the lock screen.
- **Background and lock screen.** With "playback" WebKit no longer interrupts the context in the background [12]; reported as working since iOS 17.5 [13]. That the scheduler goes on there is not verified.
- **`interrupted`.** A state in the spec [14] and in Safari, for example during a call. Compare with `!== "running"`, not with `"suspended"`.
- **Coming back often fails.** Open reports: the context stays interrupted [15]; `resume()` never settles [16]; the state says "running" and nothing is heard, in an installed app [17] and in a tab on iOS 27.2 [18]. One user reports that `suspend()` and then `resume()` helps [19].
- **Route and sample rate.** Reported and open: distortion and wrong speed after switching to a Bluetooth speaker [20], and distortion until a new context is made after switching to AirPlay [21].

What to do:

1. On `statechange` to anything but `running` during playback, stop the run and show it as stopped. Do not start again by itself.
2. At the next tap call `resume()` and wait at most 1 s. If the state is not `running` or `currentTime` stands still, close the context and make a new one.
3. Keep decoded buffers outside the context. The spec allows an `AudioBuffer` in several contexts [22], also in one of another rate: a 44.1 kHz buffer in a 48 kHz context started on the right frame, within 1 (measured).
4. "Running" without sound cannot be noticed from script. Making a new context when the user starts again after the app was in the background is cheap and may help; [18] says that it does not help there.

### Hidden tab

Chrome does not throttle a page that made a sound in the last 30 s, checks timers once a second after that, and once a minute after 5 minutes hidden [23]. Firefox does not throttle a tab with an `AudioContext` [24]. Playback therefore goes on by itself. As insurance raise the horizon to 2 s on `visibilitychange` to hidden and lower it again when shown. The cursor stops with `requestAnimationFrame` and is right at once when it returns, as it is computed from the clock. Not measured: Playwright's pages always report themselves visible.

## 3. The visual position

### 3.1 What to compute

`heard = currentTime - baseLatency - outputLatency`. The spec defines the two as separate parts [25]. `outputLatency` exists since Chrome 102, Firefox 70 and Safari 18.4 [6]; use 0 without it. Measured, this sum and `currentTime - getOutputTimestamp().contextTime`: 34.7 and 33.8 ms in Chromium, 30.5 and 30.5 ms in Firefox (whose `baseLatency` is 0).

**Do not use `getOutputTimestamp()`.** In WebKit it reports the frame being rendered, not the one being heard: 0 ms where 160 ms was right with AirPods [26]. The Linux port did the same: 2.9 ms against 58 ms.

On macOS Safari's `outputLatency` leaves out a buffer, and it can keep the value of the previous device [27][28]. On iOS it is the system's `outputLatency` [29]; Apple says that AirPlay can take 2 s [30]. Do not clamp it to a small value. A manual offset in the settings can come later.

### 3.2 The Firefox deadlock

Reading `outputLatency` takes a lock that the audio thread also needs, and the page can hang for good [31]. Bug 2096427 is a duplicate, with stacks [32].

- `getOutputTimestamp()` is just as dangerous: it calls the same function, twice [33].
- The cycle runs through the PulseAudio back end, so it is a Linux problem. The uplift request says that Android is affected too, without detail.
- Fixed on 2026-12-08 for Firefox 164, and the fix is in ESR 153. Versions 159 to 163 are marked "wontfix". Today's release is 162.
- It is a race. Reading once a second instead of once a frame makes it about 60 times less likely. That is a mitigation, not a fix. The spec suggests reading often, because the value changes with the device [25].

Read it when a run starts and then once a second.

### 3.3 Smoothing

`currentTime` moves in steps. Measured: 10.7 ms in Chromium and Firefox. From frame to frame the raw value was off by 5.3-5.8 ms (rms), at most 7.3 ms. Taking the largest `currentTime - performance.now() / 1000` of the last second as the offset, and computing the time from `performance.now()`, left at most 0.03 ms (rms) and 0.33 ms (worst), and never ran backwards. Start the window again when the context's state changes or the offset jumps by more than 50 ms.

## 4. Decoding and memory

### 4.1 Formats

Measured with a tone that starts at 10 ms, as mono files of 44.1 and 48 kHz, decoded at 48 kHz. "Exact" allows 1 frame.

| Format | Chromium | Firefox | WebKit (Linux) |
|---|---|---|---|
| WAV 8, 16, 24 bit, float | exact | exact | exact |
| FLAC 16, 24 bit | exact | exact | exact |
| Ogg Vorbis, Opus | exact | exact | exact |
| M4A (AAC) | exact | exact | exact |
| MP3 | exact | exact | 23-25 ms late |
| AIFF 16, 24 bit | no | no | exact |
| WAV with IMA ADPCM | no | no | plays, 7-8 frames late |

Real Safari differs. Open reports: Vorbis loses 128 frames at the start, and more for files of one Ogg page [34]; AAC in MP4 loses 2112 frames without an edit list [35]; an older one says that MP3 loses its start [36]. **Ship built-in sounds as FLAC or WAV.** AIFF needs a small parser of our own, or is refused.

Mono stays mono, which halves its memory. The result has the rate of the context that decodes. Decoding is fast: 20 s of 24-bit stereo took 10-99 ms as WAV and 18-39 ms as FLAC.

Decode a few files at a time. Decoding many in parallel crashed a tab on iOS; a WebKit engineer saw over 1.5 GB in use and the system end the process [37]. There is no way to ask for the limit [37]. WebKit begins to free memory at half of 3 GB or of the device's memory, whichever is less [38]; that is not the system's limit.

### 4.2 Sizes

Decoded sound is 32-bit float: 48,000 × 2 × 4 = **384 kB per second of stereo**, 23 MB per minute. That is 2.2 times a 16-bit 44.1 kHz WAV and 1.3 times a 24-bit 48 kHz one. Measured, 200 MB of decoded buffers raised the browser's memory by 210-261 MB.

Real kits, from the headers of their files, decoded to 48 kHz (sizes in MB; "own channels" keeps mono as mono):

| Kit | Files | On disk | Decoded, own channels | Decoded, all stereo | Median, longest sample |
|---|---|---|---|---|---|
| GMRockKit (Hydrogen), WAV 16 | 86 | 11 | 24 | 48 | 1.0 s, 7.9 s |
| Colombo ADK (FreePats), FLAC 16 | 85 | 10 | 52 | 52 | 1.4 s, 5.0 s |
| Two AVL kits together, FLAC 16 | 227 | 18 | 98 | 194 | 1.5 s, 12 s |
| SamsSonor, FLAC 24 | 114 | 36 | 107 | 107 | 1.5 s, 9.1 s |
| MuldjordKit (FreePats), FLAC 24 | 370 | 168 | 578 | 578 | 2.3 s, 22 s |
| DRSKit (SFZ port), first 2500 of 6019 files | 2500 | 312 | 1000 | 1999 | 1.4 s, 7.0 s |
| Big Rusty Drums, first 2500 of 4466 files | 2500 | 542 | 4308 | 5824 | 1.9 s, 21 s |

The sources are the repositories [39]. FLAC grows 3 to 8 times. By the 1.5 GB above, the large ones cannot be decoded whole on a tablet.

In MuldjordKit all files of one kick, snare, closed and open hi-hat, crash and ride are 200 MB decoded. Four files per sound and loudness (kick 4, snare 12, closed 8, others 4 each) come to about 58 MB by the average size of each drum's files, of which crash and ride are about 40 MB.

### 4.3 What to decode

1. From the timeline, list the pairs of sound and velocity that occur.
2. For each, take the layer and at most 4 round robins.
3. Decode those, 4 at a time, before the first run. Playback is ready when each pair has one sample.
4. Cut each sample at 10 s with a 0.5 s fade.
5. Keep at most **128 MB** decoded (333 s of stereo). Beyond that use fewer round robins, then fewer layers. Drop what was used longest ago when the exercise or the kit changes.

128 MB is a judgement: a twelfth of the 1.5 GB at which the tab above was ended, with room for decoding, notation and older iPads. Refuse kit files over **500 MB**, and say so before reading them; that is a judgement too. Read archives in slices (`file.slice()`), never as one buffer.

## 5. Storage

### 5.1 IndexedDB or the origin private file system

Quota, eviction and `persist()` are the same for both and are described in the note "Browser storage in an installed PWA" (branch `research/browser-storage-in-an-installed-pwa`): up to 60% of the disk in Safari and Chrome, and the smaller of 10% or 10 GiB in Firefox without persistence. Eviction takes the whole origin, so a kit and the user's exercises share one fate.

Measured: 500 files of 1 MiB written, then 40 of them read together, as when an exercise is opened.

| | Chromium | Firefox | WebKit (Linux) |
|---|---|---|---|
| IndexedDB, `ArrayBuffer`: write / read | 0.76 s / 52 ms | 1.2 s / 99 ms | 2.4 s / 23 ms |
| IndexedDB, `Blob` | 0.59 s / 29 ms | 0.50 s / 22 ms | 0.89 s / 29 ms |
| OPFS, sync handle in a worker | 0.34 s / 34 ms | 0.69 s / 25 ms | 3.0 s / 31 ms |
| OPFS, `createWritable()` | 1.3 s / 31 ms | 1.0 s / 22 ms | 0.85 s / 27 ms |

Speed does not decide it. IndexedDB with `ArrayBuffer`s needs no worker, writes a kit's metadata and its bytes to one database, and can be tested in jsdom (§6.1). Open reports against Safari point the same way. They are reports, some of them days old:

- **`createWritable()` leaks.** On iOS 27.3 each file written this way left its full size on the device, also after it was removed and after the site's data was deleted [40]. One reporter with one iPhone, filed 2026-12-23. It also needs Safari 26 [6].
- **Blobs in IndexedDB**: a slice is stored as the whole blob [41] (Technology Preview, filed 2026-12-23, a fix is proposed), a blob that was read and stored again can become unreadable [42], and a blob can come back with another's bytes after one is stored, read and deleted in one transaction [43]. An `ArrayBuffer` is no blob, so these reports do not concern it.
- Sync access handles avoid the leak, but need a worker and a second store for the metadata, without a transaction across both.

So: IndexedDB with `ArrayBuffer`s. The file system with sync handles is the runner-up, should single files of hundreds of megabytes ever have to be kept. Store the unpacked samples, not the archive.

### 5.2 A database of its own

Do not add the kits to the existing database:

- Every read and every write there loads **all** records with `getAll()` (`src/store/database.ts:53-59, 77-98`). A kit in `meta` or `records` would be read whole each time.
- A new object store means a new version, which makes every open tab with the older app give way (`database.ts:112-114`).
- "Not in this database" also means "never synced" and "not removed with the account's data", without a rule for it.

Proposal: a second database, version 1, with

- `kits`, key `id`: name, format, licence text, size, date, and the mapping from drum and velocity to files. Small, so `getAll()` is fine.
- `samples`, key `[kitId, n]`: `{ name, bytes: ArrayBuffer }`.

Import: write samples in transactions of about 10 MB, and the `kits` record **last**, so that a kit is there only when it is complete. At start delete samples without a kit, unless another tab is importing (hold a Web Lock during the import). Delete with `IDBKeyRange.bound([id], [id, []])`. Tell other tabs over a `BroadcastChannel`. Which kit is chosen is a device setting and goes to `localStorage` like the metronome's; a kit that is missing falls back to the built-in one.

- Handle `QuotaExceededError`: remove what was written, and say how much is needed. `estimate()` is a hint only: WebKit can count too much and keeps counting deleted data [45]. The Linux port did the latter too.
- Ask for `navigator.storage.persist()` at the first import; the app does not call it today. Do not wait for the answer: Firefox asks the user, and in the test it had not answered after 3 s.
- Where nothing can be stored, keep the kit in memory for the session and say so.

### 5.3 Sign out, remove from device, delete account

What these do today to what the device holds:

| Action | Step | Effect |
|---|---|---|
| Sign out | `signingOut` (`src/account/decision.ts:204`) | Removes every record |
| Remove from this device | `removingData` (`decision.ts:192`) | The same |
| Another account takes the device over | `takingOver` (`decision.ts:219`) | The same, then connects |
| Delete account | `forgettingAccount` (`src/store/device.ts:289`) | Keeps everything on the device |

They write to the one existing database, and nothing in the app deletes a database. `device.ts:263-268` says that device settings and built-in exercises stay. A kit fits there: it never was in an account and came from a file of the user. So all four leave kits alone, and their texts, which name exercises and routines, stay true. Kits get their own "Remove" in the kit list. The runner-up, removing kits when signing out, suits shared devices better but costs the user a large import.

## 6. Tests

### 6.1 Vitest and jsdom

Measured in this project's versions: jsdom has no `AudioContext`, `OfflineAudioContext`, `AudioBuffer`, `Worker` or `navigator.storage.getDirectory`. `fake-indexeddb` gives back an `ArrayBuffer` intact, but turns a jsdom `Blob` or `File` into an empty object: one more reason for `ArrayBuffer`s.

Cut the engine so that most of it needs no browser:

| Part | Test |
|---|---|
| Timeline: exercise to events (repeats, tuplets, grace notes, count-in) | Plain unit tests |
| Anchors: tick to time and back, tempo change, loop | Plain unit tests |
| Choice of sample: layer, round robin, what to decode, budget | Plain unit tests |
| Scheduler, given `now()` and a `play(event, time)` | Move the clock by hand; check horizon, late notes, stop |
| Cursor clock, given the readings | Feed steps; check that it is smooth and reads the latency at most once a second |
| Web Audio part: nodes only | Playwright |
| React around it | A silent stand-in for the engine, like `src/test/metronomeEngine.ts` |

`src/audio/__tests__/useMetronome.test.tsx` stubs `AudioContext` and `Worker` by hand; the shared audio module needs one such stand-in in `src/test/`. It should record `start(t)` and `stop(t)` instead of counting clicks.

### 6.2 OfflineAudioContext in Playwright

Give the Web Audio part a `BaseAudioContext`, so that the same code renders offline. These checks were tried for this note and work in the three engines unless noted:

- onset of each hit, within 1 frame
- the choke's envelope, and no step that would click
- a source that is stopped before it starts is silent
- the master's peak and delay
- formats: length, channels and first frame of a decoded file
- changes **during** rendering (tried with a stop), using `OfflineAudioContext.suspend(t)`: Chromium and WebKit only, as Firefox lacks it [6]

A live `AudioContext` also runs headless, so state and clock can be tested. Chromium was started with `--autoplay-policy=no-user-gesture-required` for this. Firefox with a window stayed `suspended` without a gesture, so let the test click a button first. Its latency figures say nothing about a real device. Use a persistent browser context for storage tests, because WebKit refuses blobs in IndexedDB in ephemeral ones [44]. The existing Playwright project tests screenshots of stories; sound tests should be a project of their own.

None of this covers interruptions, the mute switch, the lock screen, Bluetooth or the memory limit. They need a list to go through by hand on an iPad.

## Not verified

- Anything on a real iPad: main thread blocks, cost per voice, decoding speed, the real memory limit, storage speed, `outputLatency` against what is heard.
- Whether playback goes on, on iPadOS or in Chrome on Android, with the screen locked or the app in the background.
- Timers in a hidden tab, by measurement. In particular whether browsers treat a worker's timers like the page's.
- Whether replacing the context cures each of the reports in §2. The reports are by users, and several are from older versions.
- Whether Firefox on Android has the deadlock.
- Whether large `ArrayBuffer`s in Safari's IndexedDB have problems of their own. Only reports on blobs and on the file system were searched.
- The leak of `createWritable()` was reported for one iPhone on iOS 27.3; the reporter does not know whether the system cleans up later.
- The proposed velocities, the 20 ms choke, the voice limits, the 10 s cut, and the caps of 128 and 500 MB are judgements to be tried by ear and on a device.
- The battery cost of a context that is never suspended.

## Sources

1. web.dev, "A tale of two clocks". https://web.dev/articles/audio-scheduling
2. Web Audio API, `start(when)`. https://webaudio.github.io/web-audio-api/#dom-audiobuffersourcenode-start
3. https://bugs.webkit.org/show_bug.cgi?id=332975
4. https://sfzformat.com/opcodes/amp_veltrack/
5. https://sfzformat.com/opcodes/off_mode/
6. mdn/browser-compat-data 8.1.14 (2026-12-17): `api.AudioContext`, `api.AudioParam`, `api.OfflineAudioContext.suspend`, `api.AudioSession`, `api.FileSystemFileHandle.createWritable`. https://github.com/mdn/browser-compat-data
7. Web Audio API, `DynamicsCompressorNode`, processing (`delayTime: 0.006`). https://webaudio.github.io/web-audio-api/#DynamicsCompressorNode
8. https://bugs.webkit.org/show_bug.cgi?id=333954
9. WebKit main, `Source/WebCore/platform/audio/cocoa/MediaSessionManagerCocoa.mm:182-198`. https://github.com/WebKit/WebKit
10. Apple, `AVAudioSession.Category.ambient`. https://developer.apple.com/documentation/avfaudio/avaudiosession/category-swift.struct/ambient (and `/playback`)
11. MDN, `AudioSession.type`. https://developer.mozilla.org/en-US/docs/Web/API/AudioSession/type
12. WebKit main, `Source/WebCore/Modules/webaudio/AudioContext.cpp:1051-1070`
13. https://bugs.webkit.org/show_bug.cgi?id=261554 (comment 19)
14. Web Audio API, `AudioContextState`. https://webaudio.github.io/web-audio-api/#enumdef-audiocontextstate
15. https://bugs.webkit.org/show_bug.cgi?id=281955 and https://bugs.webkit.org/show_bug.cgi?id=263627
16. https://bugs.webkit.org/show_bug.cgi?id=281566
17. https://bugs.webkit.org/show_bug.cgi?id=291892 (a comment calls it fixed in an iOS 26.2 beta; still open)
18. https://bugs.webkit.org/show_bug.cgi?id=335814
19. https://bugs.webkit.org/show_bug.cgi?id=283419 (comment 3)
20. https://bugs.webkit.org/show_bug.cgi?id=258864
21. https://bugs.webkit.org/show_bug.cgi?id=325501
22. Web Audio API, `AudioBuffer`. https://webaudio.github.io/web-audio-api/#AudioBuffer
23. Chrome for Developers, timer throttling since Chrome 88. https://developer.chrome.com/blog/timer-throttling-in-chrome-88
24. MDN, `setTimeout()`, timeouts in inactive tabs. https://developer.mozilla.org/en-US/docs/Web/API/Window/setTimeout
25. Web Audio API, `baseLatency` and `outputLatency`. https://webaudio.github.io/web-audio-api/#dom-audiocontext-outputlatency
26. https://bugs.webkit.org/show_bug.cgi?id=332977
27. https://bugs.webkit.org/show_bug.cgi?id=332976
28. https://bugs.webkit.org/show_bug.cgi?id=332978
29. WebKit main, `Source/WebCore/platform/audio/ios/AudioSessionIOS.mm:417-421`
30. Apple, `AVAudioSession.outputLatency`. https://developer.apple.com/documentation/avfaudio/avaudiosession/outputlatency
31. https://bugzilla.mozilla.org/show_bug.cgi?id=2087988 (comments 1, 7, 16, 18 and 20)
32. https://bugzilla.mozilla.org/show_bug.cgi?id=2096427
33. Firefox main, `dom/media/webaudio/AudioContext.cpp:560-603`. https://github.com/mozilla-firefox/firefox
34. https://bugs.webkit.org/show_bug.cgi?id=328809
35. https://bugs.webkit.org/show_bug.cgi?id=337281
36. https://bugs.webkit.org/show_bug.cgi?id=223519
37. https://bugs.webkit.org/show_bug.cgi?id=227636 (comments 0, 2 and 4)
38. WebKit main, `Source/WTF/wtf/MemoryPressureHandler.cpp:47-49, 153-166, 377-383`
39. GitHub: `hydrogen-music/hydrogen` (`data/drumkits/GMRockKit`), `freepats/colomboADK`, `studiorack/avl-drumkits`, `sfzinstruments/SamsSonor`, `freepats/muldjordkit`, `sfzinstruments/DrumGizmo.DRSKit`, `sfzinstruments/karoryfer.big-rusty-drums`
40. https://bugs.webkit.org/show_bug.cgi?id=337393
41. https://bugs.webkit.org/show_bug.cgi?id=337402
42. https://bugs.webkit.org/show_bug.cgi?id=235687 and https://bugs.webkit.org/show_bug.cgi?id=240216
43. https://bugs.webkit.org/show_bug.cgi?id=333363
44. https://bugs.webkit.org/show_bug.cgi?id=286561
45. https://bugs.webkit.org/show_bug.cgi?id=330528
