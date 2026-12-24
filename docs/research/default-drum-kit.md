# A drum kit to ship with the app

Date: 2026-12-24

## Summary

- **Ship a cut-down Big Rusty Drums** (Karoryfer Samples, CC0 1.0). It is a real kit from one recording session, covers 16 of the 17 `KIT` sounds with sticks, keeps its natural dynamics in the files, and asks for nothing in return: no credit, no share-alike, no limit on a paid part. The missing splash is made from its own 17" crash.
- **Trial build, measured: 112 files, 3,114,930 bytes (2.97 MiB)** as AAC-LC 128 kbit/s in MP4. 2 to 4 velocity layers, 2 to 4 round robins, 0.5 to 5 s, stereo except the kick.
- **Codec: AAC-LC in MP4, with an `mp4*` brand in the file header.** In every engine tested the attack is where it was (0 to 1 sample off). **Not MP3**: WebKit's Linux build returned it 1105 samples (25 ms) late, Chromium and Firefox did not.
- **Runner-up: Naked Drums** (CC BY 4.0). A conventional studio kit with a real splash and properly stepped toms. It has no rimshot, only one velocity layer for cross-stick, ride bell and hi-hat pedal, and it needs a credit.
- **Nobody has listened to the trial.** Everything here is measured. The balance, the two retuned toms and the made-up splash need ears before release.

## What was compared

"Covers" counts the 17 entries of `KIT` in `src/exercise/model.ts`, played with sticks. Layers and round robins (RR) are what the source offers.

| Kit | Licence | Covers | Layers / RR | Source size | Character | Verdict |
|---|---|---|---|---|---|---|
| Big Rusty Drums | CC0 1.0 | 16, no splash | 4 to 14 / 3 to 4 | 603 MB repository | Large 1980s Polish kit (24" kick, 14", 15", 18" toms), modern Sabian cymbals, close mics and overheads | **Recommended** |
| Naked Drums | CC BY 4.0 | 16, no rimshot | 1 to 5 / 10 | 1.28 GB | Yamaha Recording Custom, 22" kick, 10" to 16" toms, Sabian/Zildjian, up to 16 mic channels | **Runner-up** |
| Virtuosity Drums | CC0 1.0 | 14: no mid tom, splash, china; sizzle crash as second crash | 3 to 16 / 1 to 4 | 1.2 GB repository | Contemporary jazz kit, recorded like a live club | Too few sounds |
| Swirly Drums | CC0 1.0 | Most cymbals and toms, a splash | up to 12 / 4 | 840 MB repository | Played with brushes; cajon and marching kicks | Wrong strokes |
| Unruly Drums | CC0 1.0 | Few | many / 4 | 659 MB repository | Every drum has snare wires | No |
| VCSL | CC0 1.0 | No kit | 1 to 3 / few | large | Orchestral percussion, single hits | No |
| SM Drums | None found | 16, no splash | 5 to 64 / 4 or more | 2.35 GB repository | Deeply sampled rock kit | No licence text, so no |
| MuldjordKit | CC BY 4.0 | 12: no splash, cross-stick, rimshot, hi-hat pedal, half-open hi-hat | many | 337 MB (SFZ port) | Tama Superstar, "a metal or rock kit" | Gaps |
| DRSKit | CC BY 4.0 | 14: no splash, china, cross-stick (taking "Snare_rim" for a rimshot) | many | 736 MB (SFZ port) | Jazz to rock, one rack and two floor toms | Gaps |
| CrocellKit | CC BY 4.0 | Has splash and china; strokes not verified | many | 5.5 GB | "a metal or rock kit" | Large, not verified |
| Aasimonster | CC BY 4.0 | Its list names no snare, hi-hat or splash | not verified | not verified | "a large deathmetal drumkit" | Gaps |
| AVL Drumkits (Black Pearl checked) | CC BY-SA 3.0 with an exception | 14: no rimshot, china, second rack tom (taking "HatSwish" for open) | 5 / 1 | 19 MB SF2 | Four-piece kit, small and practical | Share-alike |
| Salamander Drumkit | CC BY-SA 3.0 | 15: no rimshot, mid tom (taking "snareStick" for cross-stick) | 1 to 4 / many | 263 MB (mirror) | Home-made birch kit, two chinas | Share-alike |
| Sam's Sonor | CC BY-SA 4.0 | not checked | 4 or more | 36 MB | Sonor Force 3001 | Share-alike |
| FreePats "Acoustic Drum Kit" | CC BY 4.0 | as MuldjordKit | yes | 53 MB SF2 | Stereo mix of MuldjordKit | Gaps |
| Hydrogen GMRockKit | "GPL" | 15: no china, second crash | 86 layers in all | 11.4 MB | Pearl DX Series | GPL on samples |
| FluidR3 GM | MIT | GM set | not checked | not checked | General MIDI | Origin of samples |
| GeneralUser GS | Own licence | GM set | not checked | not checked | General MIDI | Origin of samples |
| alphaTab's sonivox.sf2 / .sf3 | Apache 2.0 | GM keys, but shared samples | 1 / 1 | 1.35 MB / 0.98 MB | 1990s ROM set, 16 to 22 kHz | Sounds poor, origin unclear |

Coverage comes from the file trees and mapping files of the repositories (GitHub API, 2026-12-24), from the kits' own pages, and for the SoundFonts from their sample headers.

## Licences

### CC0 1.0: Big Rusty, Swirly, Unruly, Virtuosity, VCSL

[Big Rusty Drums, LICENSE](https://github.com/sfzinstruments/karoryfer.big-rusty-drums/blob/f07ce00df34a46b6b08375be56fe116cf15782bc/LICENSE), section 2:

> Affirmer hereby overtly, fully, permanently, irrevocably and unconditionally waives, abandons, and surrenders all of Affirmer's Copyright and Related Rights [...] in the Work [...] (iv) for any purpose whatsoever, including without limitation commercial, advertising or promotional purposes

No credit, notice or share-alike is asked for. One limit, section 4 c: "Affirmer disclaims responsibility for clearing rights of other persons that may apply to the Work". Here the makers recorded the drums themselves ([user guide](https://github.com/sfzinstruments/karoryfer.big-rusty-drums/blob/f07ce00df34a46b6b08375be56fe116cf15782bc/Big_Rusty_Drums_user_guide_1.000.pdf), Introduction), so that risk is low. A voluntary credit is still good manners.

[Virtuosity Drums](https://github.com/sfzinstruments/virtuosity_drums/blob/9f04cf9a734527edfbb0a4eee1f674e45bbf71bc/LICENSE) has the same text. [VCSL](https://github.com/sgossner/VCSL) adds in its README: "you can do whatever you want with these sounds (even make commercial software), no royalties, no credit, no special terms."

### CC BY 4.0: Naked Drums, the DrumGizmo kits, FreePats

[Naked Drums, LICENSE](https://github.com/sfzinstruments/WilkinsonAudio.NakedDrums/blob/407732a548606ac715ad8f3fbac63d9f4df77c0d/LICENSE), section 3 a 1: whoever shares the material must keep the "identification of the creator(s)", the copyright and licence notices and a link, "indicate if You modified the Licensed Material", and "include the text of, or the URI or hyperlink to, this Public License". Section 2 a 5: "You may not offer or impose any additional or different terms or conditions on, or apply any Effective Technological Measures to, the Licensed Material if doing so restricts exercise of the Licensed Rights". So a credits page is needed, and the samples themselves may not be locked away. Commercial use is allowed.

DrumGizmo adds its own wording on attribution:

- [MuldjordKit](https://drumgizmo.org/wiki/doku.php?id=kits:muldjordkit): "When used in compositions, attribution must be made in the album credits (or similar album liner notes) as “Drum samples provided by DrumGizmo.org”."
- [DRSKit](https://drumgizmo.org/wiki/doku.php?id=kits:drskit) and [CrocellKit](https://drumgizmo.org/wiki/doku.php?id=kits:crocellkit): "When the samples are used in a composition, any context in which other credits (e.g. to performers) are presented must include an attribution."

### CC BY-SA: AVL, Salamander, Sam's Sonor

- [AVL Drumkits, README](https://github.com/x42/avldrums.lv2/blob/master/sf2/README): "The by-sa condition is imperative if you modify the samples themselves or create new sample libraries with this licensed product."
- [Salamander, README](https://github.com/endolith/Salamander-Drumkit): "The "share-alike" condition in the license only applies if you modify the samples themselves or create new sample libraries with them."
- [Sam's Sonor](https://github.com/sfzinstruments/SamsSonor): "This work is licensed under a Creative Commons Attribution-ShareAlike 4.0 International License."

A trimmed, mixed and re-encoded kit is exactly a modified sample library, so the built files would have to be CC BY-SA as well. That is possible beside code under another licence, but CC0 and CC BY kits make it unnecessary.

### The rest

- **SM Drums**: no licence file in the [repository](https://github.com/sfzinstruments/SMDrums), none in its manual, and no licence statement on [the makers' page](https://smmdrums.wordpress.com/about/). Only a third-party [list](https://github.com/sfzinstruments/sfzinstruments.github.io/blob/master/data/sfz/instruments.yml) says "Public Domain". Not enough to ship on.
- **Hydrogen GMRockKit**: [drumkit.xml](https://github.com/hydrogen-music/hydrogen/blob/main/data/drumkits/GMRockKit/drumkit.xml) says only `<license>GPL</license>`. What GPL means for samples inside a web app is unclear.
- **FluidR3**: "I hereby release Fluid under the MIT license", but "constructed in part from samples found in the public domain that I edited/cleaned/remixed/programmed" ([Debian copyright file](https://metadata.ftp-master.debian.org/changelogs/main/f/fluid-soundfont/stable_copyright)).
- **GeneralUser GS**: "I cannot be 100% sure where all of the samples originated [...] This uncertainty may concern you if you intend to use GeneralUser GS in a commercial software product." ([licence](https://github.com/mrbumpy409/GeneralUser-GS/blob/main/documentation/LICENSE.txt)).
- **sonivox** (`@coderline/alphatab` 1.9.0, `dist/soundfont/LICENSE`): "Copyright (c) 2004-2006 Sonic Network Inc. Licensed under the Apache License, Version 2.0". Apache 2.0 asks for the licence text and notices to go along. The README beside it muddies the origin: "Using a Creative Sound Blaster GM bank" and "All Rights Reserved".
  Read from the file: every tom key plays one 0.062 s sample, closed, pedal and open hi-hat share one 0.34 s sample, ride and bell share one, crash, splash and china share one. One velocity layer. It cannot tell apart what an exercise distinguishes.

## Why Big Rusty and not Naked Drums

| | Big Rusty Drums | Naked Drums |
|---|---|---|
| Duty | none | credit, link, note of changes |
| Missing | splash | rimshot |
| Dynamics | in the files: snare layers rise from about -37 to -10 dBFS (top mic) | kick and snare are levelled out: their five layers peak within 2 dB of each other, so the player has to add the dynamics |
| Snare layers | 10 | 5 |
| Cross-stick, bell, pedal layers | 4, 4, 5 | 1, 1, 1 |
| Tom pitches (measured fundamental) | 95, 91, 63 Hz | 131, 103, 96, 82, 53 Hz |

A practice app lives on ghost notes, accents and rimshots, and Big Rusty is better there. Its weak point is the toms: the 14" and the 15" are only 4 Hz apart and would sound like the same drum. The build tunes them up by 6 and 2 semitones, to about 134 and 102 Hz, which is where Naked Drums' first two toms are. The kit's own mapping offers the same control, an octave each way.

If the kit sounds too old-fashioned to someone who listens, switch to Naked Drums and make the rimshot from a layered snare and cross-stick.

**The splash.** Swirly Drums has a CC0 splash, but it is brushed: it reaches 10% of its peak only after 14 to 32 ms, so it would sound late and soft. The build plays the 17" crash 8 semitones higher (about the size of a 10.7" cymbal) and fades it within 1.6 s. Measured against the two stick-played splashes of Naked Drums at full velocity:

| | Spectral centroid | Time to -40 dB |
|---|---|---|
| Made from the crash | 5.3 kHz | 1.26 s |
| Naked Drums splash 1 | 7.0 kHz | 1.02 s |
| Naked Drums splash 2 | 7.3 kHz | 1.52 s |

It is darker than a real one. Taking only the splash from Naked Drums is the way out, at the price of one credit.

## The proposed kit

Source: [karoryfer.big-rusty-drums](https://github.com/sfzinstruments/karoryfer.big-rusty-drums) at commit `f07ce00df3`, 44.1 kHz 16-bit FLAC, one file per microphone. Folders are under `Samples/`. "Layers" are the source layers used, with the highest MIDI velocity each one plays for, taken from the kit's own velocity ranges.

| Sound | Folder | Layers (up to velocity) | RR | Files | Length | Bytes |
|---|---|---|---|---|---|---|
| kick | kick_24/kick | 5 (45), 10 (91), 14 (127) | 3 | 9 | 0.7 s, mono | 100,961 |
| hihatPedal | hihat_14/chik | 3 (76), 5 (127) | 3 | 6 | 0.6 s | 62,503 |
| snare | snare_14/center | 2 (25), 5 (64), 8 (102), 10 (127) | 4 | 16 | 0.9 s | 243,499 |
| snareRim | snare_14/rimshot | 3 (64), 6 (127) | 3 | 6 | 0.9 s | 90,136 |
| snareCrossStick | snare_14/sidestick | 2 (64), 4 (127) | 3 | 6 | 0.6 s | 61,827 |
| hihat | hihat_14/tc | 2 (32), 5 (79), 8 (127) | 4 | 12 | 0.5 s | 106,103 |
| hihatHalf | hihat_14/ho | 2 (64), 4 (127) | 3 | 6 | 1.8 s | 178,448 |
| hihatOpen | hihat_14/open | 3 (64), 6 (127) | 2 | 4 | 3.0 s | 196,212 |
| tomHigh | tom_14/center, +6 semitones | 2 (42), 4 (85), 6 (127) | 2 | 6 | 1.5 s | 144,662 |
| tomMid | tom_15/center, +2 semitones | 2 (36), 5 (91), 7 (127) | 2 | 6 | 1.6 s | 155,744 |
| tomFloor | tom_18/center | 3 (48), 6 (95), 8 (127) | 2 | 6 | 1.6 s | 155,602 |
| ride | ride_22/rd | 3 (38), 6 (76), 10 (127) | 3 | 9 | 3.5 s | 508,064 |
| rideBell | ride_22/bl | 2 (64), 4 (127) | 2 | 4 | 3.0 s | 192,790 |
| crash | crash_17/cr | 2 (51), 5 (127) | 2 | 4 | 5.0 s | 322,853 |
| crash2 | crash_sizzle_17/cr | 3 (64), 6 (127) | 2 | 4 | 4.0 s | 261,721 |
| splash | crash_17/cr, +8 semitones | 3 (76), 5 (127) | 2 | 4 | 1.6 s | 106,430 |
| china | china_18/cn | 2 (51), 5 (127) | 2 | 4 | 3.5 s | 227,375 |
| **Total** | | | | **112** | | **3,114,930** |

Each file is a mix of that hit's microphones, cut to length with a cosine fade. The same 112 files in other codecs:

| Codec (ffmpeg) | Total bytes |
|---|---|
| Opus 96 kbit/s, Ogg | 2,179,741 |
| MP3, LAME -q:a 4 | 2,908,683 |
| Vorbis -q:a 4, Ogg | 3,111,189 |
| **AAC-LC 128 kbit/s, MP4** | **3,114,930** |
| FLAC 16-bit | 13,404,820 |
| WAV 16-bit | 33,004,356 |

**Memory.** Decoded to 32-bit floats the whole kit takes about 66 MB at 44.1 kHz and 72 MB at 48 kHz (twice the WAV size). Decode only the drums an exercise uses.

**Cutting further.** The ride and the two crashes are a third of the bytes; shorter fades there save the most.

## Loudness: keeping the natural balance

Do not normalise the sounds against each other. The kit was recorded at fixed levels: its mapping files hold no gain per sample (checked in all mappings of the sticks kit), so the level differences between layers and drums are the drummer's.

1. **Mix with the maker's own faders.** The gains and pans come from the default controller values in [Programs/01-full.sfz](https://github.com/sfzinstruments/karoryfer.big-rusty-drums/blob/f07ce00df34a46b6b08375be56fe116cf15782bc/Programs/01-full.sfz) and the `*_map*.sfz` files, as amplitude x value / 127. Close microphone / overheads: snare bottom 0.79, top 0.31 / 0.47; hi-hat 0.55 / 0.55; toms 0.79 / 0.55; ride 0.19 / 0.47; crash and china 0.22 / 0.55; sizzle crash 0.19 / 0.47. The close microphones of the toms are panned -0.68, -0.37 and 0.38, ride 0.53, crash -0.52, sizzle crash -0.16, china -0.21; the overheads are left as recorded.
2. **Store at full level, play back at the natural one.** Each file is stored at a -1 dBFS peak, because a lossy encoder treats very quiet input badly. `kit.json` holds the gain in dB that undoes it, with one common offset for the whole kit.
3. **Between layers, fade the gain, not only the layer.** The gain of a layer is right at its top velocity. Interpolate in dB towards the next lower layer below that. The original mapping also reaches full gain only at the top of each layer.
4. **Leave headroom.** The loudest hits reach full scale on their own, so several at once need a lower master gain, a limiter, or both.

One deliberate departure: the maker's default kick is the kick microphone alone, nearly all of it below 100 Hz, which a tablet's speakers barely play. The build adds the overheads (high-passed at 300 Hz) and the kit's own octave-up "punch" control. That raises the kick above 200 Hz by about 9 dB and leaves its overall level within 1.2 dB.

Loudness of the loudest 100 ms, roughly K-weighted, relative numbers only:

| Sound | Normal hit | Hardest hit |
|---|---|---|
| kick | -18.1 | -12.1 |
| snare | -13.8 | -10.8 |
| snareRim | -21.6 | -17.6 |
| snareCrossStick | -30.1 | -23.7 |
| hihat | -29.1 | -22.6 |
| tomHigh / tomMid / tomFloor | -20.7 / -16.6 / -14.2 | -14.9 / -12.9 / -10.2 |
| ride | -32.6 | -24.8 |
| crash | -33.5 | -24.0 |

"Normal hit" is the second-highest layer. Two things to check by ear: the **rimshot is about 7 dB quieter than the hardest snare hit**, which is the wrong way round for a rimshot, and **hi-hat and ride sit 15 to 19 dB below the snare**. Give `kit.json` a separate trim per sound for that, so the measured gains stay untouched. Starting points, not tested by ear: rimshot +6 dB, cross-stick +4 dB, hi-hats +3 dB, ride +4 dB.

## Codecs

The Web Audio specification leaves the formats to the browser: "Audio file data can be in any of the formats supported by the audio element" ([decodeAudioData](https://webaudio.github.io/web-audio-api/#dom-baseaudiocontext-decodeaudiodata)).

| Format | Chrome | Firefox | Safari / iPadOS |
|---|---|---|---|
| WAV | yes | yes | yes |
| MP3 | yes | yes | yes |
| AAC in MP4 | yes | "only when the operating system already has the codecs installed" | yes |
| FLAC | 56 | 51 | 11 |
| Vorbis in Ogg | yes | yes | 18.4 |
| Opus in Ogg | 33 | 15 | 18.4 |

Sources: caniuse data for [AAC](https://caniuse.com/aac), [MP3](https://caniuse.com/mp3), [FLAC](https://caniuse.com/flac), [Ogg Vorbis](https://caniuse.com/ogg-vorbis), [Opus](https://caniuse.com/opus); WebKit on [Safari 18.4](https://webkit.org/blog/16574/webkit-features-in-safari-18-4/): "adding Ogg container support for both Opus and Vorbis audio on macOS Sequoia 15.4, iOS 18.4, iPadOS 18.4". These tables are about the audio element; WAV was only measured, not looked up.

### Measured

All 112 files in each of the six formats decoded without an error in Playwright 1.66.1's Chromium 161, Firefox 162 and WebKit 27.2 (WebKit in Playwright's Docker image). Shift of the decoded audio against the WAV, by cross-correlation of six files at 44.1 kHz:

| Format | Chromium | Firefox | WebKit (Linux) |
|---|---|---|---|
| FLAC, Vorbis, Opus | 0 | 0 | 0 |
| AAC in MP4 | 0 | 0 | 1 sample |
| **MP3** | 0 | 0 | **1105 samples = 25 ms** |

25 ms is clearly audible as a late drum. Playwright's WebKit on Linux decodes with GStreamer, Safari with Apple's frameworks, so this does **not** show that Safari does the same. It does show that MP3's delay is up to the decoder.

### What Safari does

- Current WebKit reads the file with `AVAssetReader` and drops the padding the system reports (`TrimDurationAtStart`, `TrimDurationAtEnd`): [AudioFileReaderCocoa.mm, lines 429 to 484](https://github.com/WebKit/WebKit/blob/f8669f254c6db4abd3c677444a093f6ae0d548d2/Source/WebCore/platform/audio/cocoa/AudioFileReaderCocoa.mm#L429-L484). That came with a [change of 2026-03-12](https://github.com/WebKit/WebKit/commit/2cfd74cacf), whose message says that before it raw AAC (ADTS) began with "several silent audio frame[s]". So: AAC in MP4, never bare `.aac`.
- That change broke some valid M4A files: ["REGRESSION (iOS 27 beta): AudioContext.decodeAudioData() fails with EncodingError on valid AAC/M4A file"](https://github.com/WebKit/WebKit/commit/c3244cf76d), fixed on 2026-07-27. It hit files whose header lists no brand starting with "mp4". **ffmpeg's default `.m4a` output is such a file** (`M4A `, `isom`, `iso2`). With `-f mp4` it writes `isom`, `iso2`, `mp41` and is safe either way. The build does that.

### Recommendation

AAC-LC in MP4: Safari has always had it, it is on time in all three engines, and it is as small as the others. Runner-up is Opus in Ogg, 30% smaller, once iPadOS older than 18.4 no longer matters. Firefox on a Linux system without AAC codecs would get no sound; if that matters, FLAC is the fallback that needs no delay handling, at 13.4 MB.

A safety net is cheap: store in `kit.json` where each source first passes 5% of its peak, compare that with the decoded file, and skip the difference if it is more than 5 ms. With AAC the measured difference was at most 0.43 ms in all three engines, so the net never acts there.

## The precaching service worker

`pwa.config.ts` today has `globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}']` and a limit of 4 MiB per file.

- **Add `m4a` to `globPatterns`.** Without it the kit is not there offline. Import `kit.json` in the code rather than adding `json`.
- **The limit is per file**, and the largest file is 81,028 bytes, so it stays as it is. A file over the limit fails the build by default (`vite-plugin-pwa` 2.0.0, `throwMaximumFileSizeToCacheInBytes`, `dist/index.js:965`).
- **It is all or nothing.** Workbox throws when a precached file cannot be fetched (`workbox-precaching` 7.4.1, `PrecacheStrategy.js:150`), and the new version is then not installed. 112 more requests are 112 more chances for that on a weak connection.
- **Two ways around it.** Pack the kit into one file (2.97 MiB, just inside the limit; any change then downloads all of it), or leave it out of the precache and store it in a cache of its own on first use, with a visible "ready offline" state. I would start with plain precaching, because it is one word in the config and offline works from the first visit.
- Changed files only are downloaded again on an update, since the precache compares revisions per file.

## Not verified

- How the kit **sounds**: balance, retuned toms, the made-up splash, how natural the fades are, the kick on an iPad's speakers.
- **Real Safari and iPadOS.** No Apple device was available. To test there: the shift of AAC and MP3 against WAV, and that all 112 files decode.
- Which released Safari 27 versions have the M4A fix; WebKit's history gives commit dates only.
- Firefox on Windows, macOS and Android with AAC; only Linux was run.
- Whether the mix matches Sforzando's exactly. The gains are the maker's, but the pan law is assumed (constant power) and the maker's limiter is left out.
- The makers' own shop page for Big Rusty Drums, which blocks automated reading. The licence is taken from the repository.
- The strokes in CrocellKit and Aasimonster, the sounds matched by name only (marked "taking" in the table), the sounds in Sam's Sonor, and the drum sets of FluidR3 and GeneralUser GS; these were ruled out or ranked on licence, size or listed pieces.
- The size of today's precache, and so by what share the kit makes it grow.
