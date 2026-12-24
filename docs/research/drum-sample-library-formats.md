# Formats of drum sample libraries

Date: 2026-12-24

## Summary

- **Support now:** SFZ (as a zip or a folder), SF2, and Hydrogen `.h2drumkit`. Add plain zips or folders of WAVs in the same step, because they need only the archive reader and the name matcher that Hydrogen needs anyway.
- **Later:** SF3 (a small addition to the SF2 reader, but no free drum kit was found in it), DecentSampler, then DrumGizmo. **Never:** GIG, Kontakt, DLS.
- **The key map cannot be trusted in any format.** General MIDI (GM) is the common ground on paper. In real kits kick, snare, closed hi-hat, ride and ride bell are mostly where GM puts them, with exceptions for each except the closed hi-hat. Toms, rimshot, half-open hi-hat and the second crash vary from kit to kit. An import needs a guess from note *and name*, and a screen where the user can correct each drum.
- **GM has no rimshot and no half-open hi-hat.** Both need a fallback, or a kit-specific note.
- **Memory is the real limit, not parsing.** Small kits decode to 4 to 100 MB. The large SFZ kits decode to 0.6 to 4.8 GB. An import has to keep a selection (our 17 drums, a few velocity layers, a few round robins), not the whole library.
- **No archive library is strictly needed.** `DecompressionStream` does gzip and raw deflate; about 40 lines read the tar and zip containers. This ran on 11 real Hydrogen kits, and on two of them repacked as zips, in Chromium and in WebKit on Linux.
- **Folders can be picked on iPadOS from 18.4 on.** Do not set `accept` on the file input on iPadOS: by WebKit's source, a list with one known type greys out every type it does not know.

How to read the numbers: "decoded" is the size as 32-bit float samples at the file's own rate, which is what an `AudioBuffer` holds. For kits over 200 samples it is extrapolated from about 140 file headers. "MB" is 10^6 bytes.

## Formats at a glance

| Format | Open spec | Container, codecs | Velocity layers | Round robin | Choke | Hi-hat openness | Verdict |
|---|---|---|---|---|---|---|---|
| **SFZ** v1, v2, ARIA | Yes, community reference: [sfzformat.com](https://sfzformat.com/) | Text file plus a tree of samples. WAV and Ogg Vorbis (v1), AIFF (v2), FLAC in practice ([sample](https://sfzformat.com/opcodes/sample/)) | `lovel`/`hivel` | `seq_length`/`seq_position`, or `lorand`/`hirand` | [`group`](https://sfzformat.com/opcodes/group/) and [`off_by`](https://sfzformat.com/opcodes/off_by/) | Own notes, or `loccN`/`hiccN` on CC4 | **Now** |
| **SF2** | Yes: [SoundFont 2.04 PDF](http://www.synthfont.com/sfspec24.pdf) | One RIFF file, 16-bit PCM (24-bit optional) | `velRange` | None | `exclusiveClass` (generator 57) | Own notes only | **Now** |
| **SF3** | Unofficial: [FluidSynth wiki](https://www.fluidsynth.org/wiki/SoundFont3Format/) | SF2 with each sample compressed, in practice as Ogg Vorbis | as SF2 | None | as SF2 | as SF2 | Later, in the SF2 reader |
| **Hydrogen** | Yes: [XSD in the source](https://github.com/hydrogen-music/hydrogen/blob/main/data/xsd/drumkit.xsd), with older versions beside it | Gzipped tar with `drumkit.xml`; WAV, FLAC, Ogg | Layer `min`/`max`, 0 to 1 | `sampleSelectionAlgo`: velocity, round robin or random | `muteGroup` (-1 is none) | Own instruments, or `isHihat` with `lower_cc`/`higher_cc` | **Now** |
| **WAV folder or zip** | None, only file names | Zip or folder | From names, if at all | From names, if at all | None: use our own hi-hat rule | From names | **Now**, simple |
| **DecentSampler** | Yes: [developer guide](https://decentsampler-developers-guide.readthedocs.io/en/stable/) | XML `.dspreset` plus samples | `loVel`/`hiVel` | `seqMode`, `seqPosition` | `silencedByTags` | Own notes or `loCCN`/`hiCCN` | Later |
| **DrumGizmo** | Yes: [wiki](https://drumgizmo.org/wiki/doku.php?id=documentation:file_formats) | XML files plus multi-channel WAVs | Measured `power` per hit | Chosen by power | `<choke instrument choketime>` | Own instruments | Later |
| **DLS** 1 and 2 | Published by the MIDI Association; registered in [RFC 4613](https://www.rfc-editor.org/rfc/rfc4613.html) | RIFF, PCM | Regions | None | Key group | Own notes | Never |
| **GIG** | None found; [libgig](https://www.linuxsampler.org/libgig/) (GPL) is the reference | RIFF | Dimensions | Dimensions | Key group | Dimensions | Never |
| **Kontakt** `.nki` | None found | Proprietary | internal | internal, scripts | internal | internal | Never |

The DLS, GIG and Kontakt cells about layers and chokes are general knowledge, not checked against a spec, because the verdict does not depend on them.

Effort to read in a browser, and usual size:

| Format | Effort | Usual size of a drum kit |
|---|---|---|
| SFZ | High: preprocessor, inheritance, controller state, many files | 2 MB to 3.6 GB |
| SF2 | Medium: one binary file, about ten fixed tables | 19 to 219 MB |
| SF3 | SF2 plus a Vorbis decoder below iPadOS 18.4 | Only a 1 MB GM bank seen |
| Hydrogen | Low: gzip, tar, XML; the mapping is the work | 0.5 to 137 MB |
| WAV folder or zip | Low to read, uncertain to map | 250 to 660 MB for the packs below |
| DecentSampler | Low to medium: XML plus files (from the docs) | 3 to 7 MB for the two repositories seen |
| DrumGizmo | Medium: XML plus multi-channel WAVs (from the docs) | 2 to 5 GB |
| DLS, GIG, Kontakt | Not assessed | Not assessed |

### How many free drum kits exist

Counted on 2026-12-24 through the JSON API of [Musical Artifacts](https://musical-artifacts.com/), tag `drumkit`: SF2 120, Hydrogen 113, SFZ 8, GIG 2, and none for SF3, DecentSampler, Kontakt, DLS. The counts say what exists, not how good it is:

- **SF2:** many entries are game rips or copies of hardware. 27 of the 120 have the licence "gray" and 12 "copyright".
- **Hydrogen:** 99 of the 113 are CC BY-SA, mostly drum machines. Hydrogen's [own kit feed](http://hydrogen-music.org/feeds/drumkit_list.php) lists 52 kits, with more recorded acoustic ones.
- **SFZ:** few entries there, but the best recorded kits are on [SFZ Instruments](https://sfzinstruments.github.io/drums/) and in its [GitHub organisation](https://github.com/sfzinstruments).

| Kit | Format | Size | Licence as stated by the source |
|---|---|---|---|
| [AVL Black Pearl, Red Zeppelin](https://github.com/studiorack/avl-drumkits) | SFZ + FLAC | 17.6 MB for both | CC BY-SA 3.0 |
| [Sam's Sonor](https://github.com/sfzinstruments/SamsSonor) | SFZ + FLAC | 36 MB | CC BY-SA 4.0 |
| [Salamander Drumkit](https://github.com/atsushieno/aap-sfz-salamander-drumkit) | SFZ + FLAC | 274 MB | CC BY-SA 3.0 |
| [MuldjordKit](https://github.com/sfzinstruments/DrumGizmo.MuldjordKit) | SFZ + FLAC | 347 MB | CC BY 4.0 |
| [DRSKit](https://github.com/sfzinstruments/DrumGizmo.DRSKit) | SFZ + FLAC | 754 MB | CC BY 4.0 |
| [Virtuosity Drums](https://github.com/sfzinstruments/virtuosity_drums) | SFZ + FLAC, WAV | 1.5 GB | CC0 |
| [Naked Drums](https://github.com/sfzinstruments/WilkinsonAudio.NakedDrums) | SFZ + FLAC | 1.3 GB | CC BY 4.0 |
| [Big Rusty Drums](https://github.com/sfzinstruments/karoryfer.big-rusty-drums) | SFZ + FLAC, WAV | 706 MB | CC0 |
| [SM Drums](https://github.com/sfzinstruments/SMDrums) | SFZ + WAV | 3.7 GB | Public domain, per the SFZ Instruments list |
| [BillieDrum](https://github.com/EwonRael/BillieDrum) | SFZ + WAV | 7.4 MB | CC0 |
| [AVL kits for LV2](https://github.com/x42/avldrums.lv2/tree/master/sf2) | SF2 | 19 to 45 MB each | CC BY-SA 3.0 |
| [MuldjordKit, FreePats edition](https://freepats.zenvoid.org/Percussion/acoustic-drum-kit.html) | SF2, SFZ, Hydrogen | 219 MB as SF2, 137 MB as Hydrogen | CC BY 4.0 |
| [GeneralUser GS](https://github.com/mrbumpy409/GeneralUser-GS) (13 drum presets) | SF2 | 32 MB | Own licence: free use, origin of some samples uncertain |
| [FluidR3 GM](https://deb.debian.org/debian/pool/main/f/fluid-soundfont/) | SF2 | 148 MB | MIT |
| [GMRockKit](https://github.com/hydrogen-music/hydrogen/tree/main/data/drumkits/GMRockKit) | Hydrogen, format 2 | in the source tree | GPL |
| [CrocellKit](https://drumgizmo.org/wiki/doku.php?id=kits%3Acrocellkit), [Aasimonster](https://drumgizmo.org/wiki/doku.php?id=kits%3Athe_aasimonster) | DrumGizmo | 5.5 GB, 2.3 GB | CC BY 4.0 |
| [PSS-470 Drums](https://github.com/sykesgabri/PSS-470-Drums), [808TK](https://github.com/sourc3array/808TK) | DecentSampler | 3 MB, 7 MB (repository) | CC0, GPL-3.0 |

Check the licence of each kit again before the app ships or links one. GSCW kit 1, for example, comes from the Hydrogen feed and says "unfree" in its own XML.

## SFZ

### What was inspected

16 programs of 13 kits. All SFZ files of each kit were downloaded, includes and defines expanded, and every sample path resolved against the repository's file list. **All sample paths resolved.** File headers were read for sizes.

| Program | Regions | Files | On disk | Decoded | `#include` / `#define` |
|---|---|---|---|---|---|
| BillieDrum | 49 | 49 | 2 MB | 4 MB | 0 / 0 |
| AVL Black Pearl 5pc | 133 | 133 | 9 MB | 43 MB | 0 / 0 |
| Sam's Sonor | 126 | 114 | 36 MB | 98 MB | 0 / 21 |
| Salamander `ALL.sfz` | 532 | 532 | 271 MB | 640 MB | 0 / 0 |
| MuldjordKit stereo | 4256 | 4048 | 347 MB | 1.6 GB | 532 / 1090 |
| Naked Drums GM | 1820 | 1380 | 359 MB | 1.1 GB | 238 / 3890 |
| Virtuosity basic | 1676 | 1659 | 442 MB | 1.3 GB | 126 / 51 |
| Big Rusty basic | 2140 | 1452 | 193 MB | 1.6 GB | 103 / 83 |
| DRSKit stereo | 9386 | 5556 | 700 MB | 2.2 GB | 2345 / 1416 |
| Tchimera full | 1719 | 1334 | 1.3 GB | 1.8 GB | 92 / 183 |
| Swirly basic | 3553 | 2980 | 1.2 GB | 2.4 GB | 89 / 138 |
| Unruly sticks | 6393 | 4003 | 393 MB | 3.1 GB | 303 / 74 |
| SM Drums | 3358 | 3358 | 3.6 GB | 4.8 GB | 30 / 113 |

### Smallest useful subset

Syntax (this, more than the opcodes, is what breaks simple parsers):

- Headers `<control>` `<global>` `<master>` `<group>` `<region>` with inheritance. Skip `<curve>`, `<effect>`, `<midi>`.
- `#include`, relative to the folder of the main file, nested. `#define $NAME value`, longest name first, usable inside other names and redefinable halfway through.
- `//` and `/* */` comments. Several opcodes on one line. Values with spaces (sample names have them).
- `default_path` is a text prefix, not always a folder. Backslashes in paths (all 3358 regions of SM Drums). File names with `#`. Match names case-insensitively as a second try; no kit needed it.
- Notes as numbers or names (`c#2`; `c4` is 60).

Opcodes:

| Purpose | Opcodes |
|---|---|
| Sample | `sample`, `default_path`, `offset`, `end` (with `sample=*silence` or `end=-1` the region is silent and only chokes), `loop_mode` |
| Key | `key`, `lokey`, `hikey`, `pitch_keycenter`, `tune`, `transpose` |
| Velocity | `lovel`, `hivel`, `amp_veltrack`, `amp_velcurve_N` |
| Round robin | `seq_length`, `seq_position`, `lorand`, `hirand` |
| Choke | `group`, `off_by`, `off_mode`, `off_time` |
| Level | `volume`, `group_volume`, `master_volume`, `global_volume`, `amplitude`, `pan` |
| Envelope | `ampeg_attack`, `ampeg_hold`, `ampeg_decay`, `ampeg_sustain`, `ampeg_release` |
| Conditions, with fixed controller values | `set_ccN`, `set_hdccN`, `loccN`, `hiccN`, and `amplitude_onccN`, `pan_onccN`, `tune_onccN`, `volume_onccN`; Unruly and Big Rusty spell them `amplitude_ccN`, `pan_ccN`, `tune_ccN` |
| Key switches | `sw_default`, `sw_last`, `sw_lolast`, `sw_hilast`: keep only the default articulation |
| Skip the region | `trigger` other than `attack`; `on_loccN`/`on_hiccN`; `sw_down` |

Everything else can be ignored: EQ, filters, bend, smoothing, curves on controllers, labels, `output`.

Checks and traps:

- **Controller defaults are required.** Most large kits gate regions with `loccN` and set the controllers in `<control>`. Without them, whole microphones or whole drums are silent.
- The subset was simulated on the 13 programs above: note-on at velocity 100, first round robin, default controllers. Every GM drum note that the kit maps started at least one region. Multi-mic kits start up to 7 regions per hit, one per microphone.
- `off_by` is directional: closed chokes open, not the other way round. AVL also writes the misspelt `offby` next to `off_by`. For `group=0` and `off_by=0`, do not choke ([reference](https://sfzformat.com/opcodes/off_by/)).
- Use one-shot playback always. 12 of the 13 programs set `loop_mode=one_shot` on every region; Tchimera has `no_loop` on 320 of its 1712.

### Bringing the size down

Simulated selection: only regions active with default controllers, only 18 GM drum notes, at most 4 velocity layers and 3 round robins per note.

| Program | Decoded, all | Decoded, selection |
|---|---|---|
| AVL Black Pearl | 43 MB | 20 MB |
| Sam's Sonor | 98 MB | 62 MB |
| Salamander | 640 MB | 196 MB |
| Swirly | 2.4 GB | 187 MB |
| Naked Drums GM | 1.1 GB | 275 MB |
| SM Drums | 4.8 GB | 307 MB |
| DRSKit | 2.2 GB | 313 MB |
| Virtuosity | 1.3 GB | 400 MB |
| Tchimera | 1.8 GB | 435 MB |
| Unruly | 3.1 GB | 481 MB |
| MuldjordKit | 1.6 GB | 501 MB |
| Big Rusty | 1.6 GB | 542 MB |

For multi-mic kits, mixing the microphones of one hit down to a single stereo buffer at import would divide this again by the number of microphones (not measured). Cutting cymbal tails helps too: the longest samples run 7 to 21 s.

## SF2 and SF3

Inspected: MuldjordKit (FreePats), AVL Black Pearl 4pc and Red Zeppelin 4pc, GeneralUser GS, FluidR3 GM, and the Sonivox bank that alphaTab ships as SF2 and SF3.

### Smallest useful subset

- RIFF chunks `phdr` `pbag` `pgen` `inst` `ibag` `igen` `shdr` `smpl`. Ignore modulators. The two AVL kits, MuldjordKit and Sonivox have none.
- A global zone (the first zone, without an instrument or a sample) gives defaults to the other zones. Preset values add to instrument values; ranges intersect.
- Generators: `keyRange` 43, `velRange` 44, `velocity` 47 (a fixed velocity; MuldjordKit sets it on every zone), `instrument` 41, `sampleID` 53, `overridingRootKey` 58, `exclusiveClass` 57, `pan` 17, `initialAttenuation` 48, `coarseTune` 51, `fineTune` 52, `scaleTuning` 56, `sampleModes` 54, the volume envelope 33 to 38, and the address offsets 0 to 4, 12, 45 and 50. `initialFilterFc` 8 is worth adding for GeneralUser and FluidR3; the recorded kits do not use it.
- Stereo is two mono samples in two zones, panned left and right. They must start together, and a choke must not make one side of a hit silence the other: in FluidR3 both sides of the closed hi-hat carry the same class. Choke only voices of earlier hits.
- Loops matter for small banks only: 22 of 30 GM notes in Sonivox loop under a decaying envelope.
- SF3: bit 0x10 of the sample type marks a compressed sample. Start and end are then byte offsets, and loop points count from the sample's start ([FluidSynth wiki](https://www.fluidsynth.org/wiki/SoundFont3Format/)).

### Traps

- **Do not look only in bank 128.** That is the place for percussion in the spec (section 7.2), and GeneralUser, FluidR3 and Sonivox use it. All three stand-alone drum kits have their single preset at bank 0, program 0. Offer every preset; choose bank 128 first, else the only preset.
- MuldjordKit is not on the GM map at all: it runs chromatically from note 48 (48 kick, 50 snare, 52 closed hi-hat). Sample names (`1-HihatClosed_L`) are the only clue.
- SF2 has no round robin. FreePats says so for its kit: the SFZ and Hydrogen versions have "randomized sounds", the SF2 has not.
- Decoded sizes: 39 MB and 53 MB for the AVL kits, 6 MB for GeneralUser "Standard 1", 22 MB for a FluidR3 kit, 438 MB for MuldjordKit. Decode only the chosen preset.

### alphaTab's own synthesizer

alphaTab 1.9.0 reads SF2 and SF3 (it has its own Vorbis decoder, `alphaTab.core.mjs` line 41789) and applies `exclusiveClass` (line 42680, choke in `noteOn` at 43399). It falls back from bank 128 to the normal bank (line 43623). That choke loop has no exception for voices of the same hit, so by reading the code a stereo hi-hat with one class would lose a side. It emits note 38 for our rimshot and 46 for half-open, so it cannot sound those two differently.

## Hydrogen

Inspected: 11 archives (Yamaha Vintage, Colombo, AVL Black Pearl 2023, Forzee Stereo, HipHop-1, John Bonham, GSCW 1, MuldjordKit, Audiophob, rumpf z01, excepcional) and the XML of the two kits in Hydrogen's source. All 11 are gzipped tars. Sizes go from 0.5 to 137 MB; decoded from 2 to 438 MB, and 15 to 220 MB for most acoustic kits.

### Smallest useful subset

- Four layouts, by age:
  1. `instrument > filename`: one sample, no layers (HipHop-1, rumpf).
  2. `instrument > layer` (Yamaha, Colombo, GSCW, Forzee, Audiophob, excepcional).
  3. `instrument > instrumentComponent > layer` with a `componentList` (Bonham, MuldjordKit, AVL 2023).
  4. `formatVersion` 2: as 3, without the list, with `type` (GMRockKit, TR808EmulationKit).
- Match elements by local name; older files have no XML namespace.
- Instrument: `id`, `name`, `type`, `volume`, `gain`, `pan_L`/`pan_R` or `pan`, `muteGroup`, `midiOutNote`, `sampleSelectionAlgo`, `Attack`, `Decay`, `Sustain`, `Release`, `isMuted`, `applyVelocity`. Layer: `filename`, `min`, `max`, `gain`, `pitch`.
- Ignore the filter, FX levels, the Rubber Band and loop fields: every kit inspected leaves them neutral. `randomPitchFactor` is set on four instruments in two kits and can be ignored too.
- Drop instruments without a sample: old kits are padded to 32. Try a second decoding of names before calling a file missing: the four "missing" files in excepcional are there, but their accents are UTF-8 encoded twice in the XML.
- `isHihat` with `lower_cc`/`higher_cc` exists, but no inspected kit uses it. All have separate instruments for closed, half-open, open and pedal.
- Only 3 of the 13 kits (GSCW, MuldjordKit, AVL 2023) set mute groups, so the app has to add the choke itself.

### Mapping: use type, then name, then note

The note in the file is close to useless: 5 of the 13 kits have none, Audiophob and excepcional give 60 to every instrument, and MuldjordKit gives 60 to the first and then counts up from 37. Order of trust:

1. `type` (format 2): "Kick", "Snare Rimshot", "Hi-hat Semi-Open", "Tom Floor".
2. The instrument's name.
3. `midiOutNote`, if the notes differ from each other and agree with the names.
4. Position: by default Hydrogen numbers instruments from 36 on ([InstrumentList.cpp](https://github.com/hydrogen-music/hydrogen/blob/main/src/core/Basics/InstrumentList.cpp), `defaultMidiOutNote`). For kits built on the GMRockKit order this is right only for the first eleven.

Hydrogen itself ships about 50 hand-made `.h2map` files that give older kits their types ([data/drumkit_maps](https://github.com/hydrogen-music/hydrogen/tree/main/data/drumkit_maps)). They are good test data for a name matcher. They are part of a GPL project, so do not copy them into the app without checking the licence.

## WAV packs

Three packs were checked by their file lists; the audio was not opened.

| Pack | WAV files | Size | Licence | How names carry the information |
|---|---|---|---|---|
| [The Open Source Drumkit](https://github.com/crabacus/the-open-source-drumkit) | 794 | 658 MB | None stated in the repository | `hihat/closed-hihat/chh25.wav`, `toms/small-tom33.wav`: drum in folder and name, then a running number. Whether it means velocity or repeat is not said. Top, bottom and under microphones are separate files |
| [GSCW kits 1 and 2](https://github.com/gregharvey/drum-samples) | 360 | 315 MB | Own terms, all rights reserved | `SNARE-V07-CustomWorks-6x13.wav`, `V05-Ride-22.wav`: velocity as `V` and a number, before or after the drum. Shortened names: `Rbell`, `CLD`, `PDL`, `SStick`, `Chk` |
| [Tidal drum machines](https://github.com/geikha/tidal-drum-machines) | 2774 | 252 MB, all machines | None stated in the README | `rolandtr909-oh/oh03.wav`: drum as a short code at the end of the folder name (`bd`, `sd`, `hh`, `oh`, `ht`, `mt`, `lt`, `cr`, `rd`). Numbers are variants, not velocity |

- The drum can be guessed from folder plus file name with a word list. Velocity can be trusted only with an explicit marker such as `V07`.
- With a bare running number, take one file per drum and let the user choose another. Do not treat the numbers as layers.
- None of the three has a clear free licence, so they are examples of what users own, not kits to ship.

## Mapping our drums to notes

GM names are from the percussion table of [GM Level 2](https://amei.or.jp/midistandardcommittee/Recommended_Practice/GM2_japanese.pdf) (Appendix B), which keeps the Level 1 notes 35 to 81 and puts 42, 44 and 46 into one exclusive class. "alphaTab" is the note its MIDI output gives for the articulation we write: `kickhit` is "Kick (hit)" without punctuation (`toArticulationId`, `alphaTab.core.mjs` line 4609), which stands for articulation 35 (lines 5613 to 5637), which sends note 35 (lines 5517 to 5541). A GM bank has a sound there; a stand-alone kit such as AVL as SF2 has none, so notes must be mapped before they reach a synthesizer.

| `KIT` entry | alphaTab | GM note | Try in this order | If the kit has none |
|---|---|---|---|---|
| `kick` | 35 | 36 Bass Drum 1 | 36, 35 | none: a kit without a kick is not accepted |
| `hihatPedal` | 44 | 44 Pedal Hi-hat | 44 | `hihat`, quieter |
| `snare` | 38 | 38 Acoustic Snare | 38, 40 | none: not accepted |
| `snareRim` | 38 | none in GM | a sound named "rimshot"; 40 only if its name says rim | `snare`, louder |
| `snareCrossStick` | 37 | 37 Side Stick | 37 | `snareRim`, quieter, then `snare`, quieter |
| `hihat` | 42 | 42 Closed Hi-hat | 42 | `hihatPedal`, then `hihatOpen` cut short |
| `hihatHalf` | 46 | none in GM | a sound named half, semi or loose; the middle CC4 range of 46 | `hihatOpen`, shortened, then `hihat` |
| `hihatOpen` | 46 | 46 Open Hi-hat | 46, 26 | `hihatHalf`, then `crash` quiet |
| `tomHigh` | 48 | 48 High Mid Tom | 50, 48, then the highest tom | the nearest tom, pitched up |
| `tomMid` | 47 | 47 Low-Mid Tom | 47, 45, then the middle tom | the nearest tom, pitched |
| `tomFloor` | 45 | 41 Low Floor Tom | 41, 43, then the lowest tom | the nearest tom, pitched down |
| `ride` | 51 | 51 Ride Cymbal 1 | 51, 59 | `crash`, quieter |
| `rideBell` | 53 | 53 Ride Bell | 53 | `ride`, louder |
| `crash` | 49 | 49 Crash Cymbal 1 | 49, 57 | `crash2`, then `ride`, louder |
| `crash2` | 57 | 57 Crash Cymbal 2 | 57, 49 | `crash`, slightly pitched |
| `splash` | 55 | 55 Splash Cymbal | 55 | `crash`, pitched up and shortened |
| `china` | 52 | 52 Chinese Cymbal | 52 | `crash` |

Rules on top of the table:

- **A name beats a number.** If the sample, region or instrument name says something else (cowbell on 47), the number is not used.
- **Toms are assigned as a set.** Collect every sound that is a tom by name, or by note if there are no names. Order them by the drum size in the name if there is one (12 before 13 before 16 inches), then by words such as high, mid, low, floor, and by note number only if the names say nothing. AVL has its 12-inch tom on 45 and its 13-inch on 47, so the note order would swap them. The first is the high tom, the last the floor tom, the middle one the mid tom. Leave out rim, edge and click articulations.
- **The hi-hat choke is ours.** Closed, half-open, open and pedal stop each other in every kit, whatever the file says.
- Pitching, shortening and level changes are proposals. They were not tried by ear.

### Where real kits put the sounds

"-" is no such sound. Bold differs from GM or has no GM note.

| Drum | AVL 5pc SFZ | Sam's Sonor | SM Drums | Salamander | Virtuosity | Big Rusty | DRSKit | Muldjord SFZ | GMRockKit H2 | Forzee H2 | FluidR3 SF2 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| kick | 36 | 36 | 36 | 36 | 36 | 36 | 36 | 36 | 36 | 35 | 36 |
| hihatPedal | 44 | 44 | **50** | 44 | 44 | 44 | 44 | - | 44 | 44 | 44 |
| snare | 38 | 38 | 38 | 38 | 38 | 38 | 38 | 38 | 38 | **40** | 38 |
| snareRim | - (40 is edge) | **37** | **39**, 65 | - | **40** | **40** | - | - | **40** | **38** | - |
| snareCrossStick | 37 | - | 37 | **41** | 37 (stickshot) | 37 | 37 (rim) | - | 37 | 37 | 37 (rim tap) |
| hihat | 42 | 42 | 42 | 42 | 42 | 42 | 42 | 42 | 42 | 42 | 42 |
| hihatHalf | **46** | **56** | **51**, 44 | - | - | **46 by CC4** | **46** | - | **82** | **81** | **46** |
| hihatOpen | **48** (swish) | 46 | 46 | 46 | 46 | 46 by CC4 | **26**, 58 | 46 | 46 | 46 | - |
| tomHigh | **45** | **45** | 48 | **45** | 48 | **47** | **47** | 48 | **45** | 50 | 48 |
| tomMid | 47 | - | 47 | - | - | **45** | **43** | 47 | **43** | **45** | 47 |
| tomFloor | 41 | 43 | 43 | 43 | 41 | 43 | 41 | 41 | 41 | 41 | 41 |
| ride | 51 | 51 | **60**, 62 | **48**, 52 | 51 | 51 | 51 | 51 | 51 | 51 | 51 |
| rideBell | 53 | 53 | **61**, 63 | 53 | 53 | 53 | 53 | 53 | 53 | 53 | 53 |
| crash | 49 | 49 | **54** to 57 | **55** | 49 | 49 | 49 | 49 | 49 | 49 | 49 |
| crash2 | 57 | - | **55** | 57 | 57 (sizzle) | - | 57 | 57 | - | 57 (crash/ride) | 57 |
| splash | 55 | - | - | **63** | - | - | - | - | 55 | 55 | 55 |
| china | - | - | **58** | **59**, 60 | - | - | - | 52 | - | 52 | 52 |

Worst collisions, where trusting the number plays the wrong instrument: note 48 is a hi-hat in AVL and a ride in Salamander; 47 is a cowbell in Salamander; 41 is a snare in SM Drums and Salamander; 49 to 51 are hi-hats in SM Drums; 50 and 52 are choked cymbals in AVL, and 51 is one in Salamander; 37 is a rimshot in Sam's Sonor and a snare "rest" in MuldjordKit. Salamander's cross-stick note is read from the sample name `snareStick`.

**CC4 has no fixed direction.** In Big Rusty, Unruly and Swirly, 0 is closed and 127 open. In Tchimera, 116 to 127 is closed and lower is open. Read the direction from the sample names; if there are none, ask the user.

## Reading files in the browser

### Getting files in on an iPad

- **One file:** `<input type="file">` opens the Files picker. This suits SF2, `.h2drumkit` and zips, and is the path to design for.
- **Folder:** `webkitdirectory` works on iPadOS from Safari 18.4. From 11.3 to 18.3 the property exists and does nothing, so feature detection gives a false yes ([compat data](https://github.com/mdn/browser-compat-data/blob/main/api/HTMLInputElement.json), [WebKit bug 271705](https://bugs.webkit.org/show_bug.cgi?id=271705), [Safari 18.4 notes](https://webkit.org/blog/16574/webkit-features-in-safari-18-4/)). Treat a pick without `webkitRelativePath` as a single file, and always offer the zip.
- **Leave out `accept`.** WebKit on iOS turns each extension into a MIME type, drops the ones it does not know, and allows only what is left; with nothing left it allows every file ([WKFileUploadPanel.mm](https://github.com/WebKit/WebKit/blob/main/Source/WebKit/UIProcess/ios/forms/WKFileUploadPanel.mm), lines 521 to 528 and 870 to 877). So `.zip,.sfz` would leave only zips selectable. Check the type by content after the pick: `PK` is a zip, `1f 8b` gzip, `RIFF…sfbk` a SoundFont.

### Archives

- `DecompressionStream` supports `gzip`, `deflate` and `deflate-raw` from Safari 16.4 ([compat data](https://github.com/mdn/browser-compat-data/blob/main/api/DecompressionStream.json)). It does not read zip or tar containers, nor bzip2, xz, 7z or RAR.
- **Prototype:** a tar reader and a zip reader without a library, plus `DOMParser` and `decodeAudioData`. All 11 Hydrogen kits opened, and so did two of them repacked as zips, and one sample of each kit decoded (WAV, FLAC, Ogg), in Chromium 161 and Playwright's WebKit 27.2 on Linux. The 137 MB MuldjordKit took 0.16 s and 0.26 s to unpack on a desktop computer.
- **Zips can be read in slices.** The directory is at the end, and each entry is `blob.slice()` plus `deflate-raw`. Only the wanted samples come into memory. This is why a zip suits large SFZ kits. A `.tar.gz` has to be unpacked from the start.
- The tar reader has to handle GNU long names and pax headers. Hydrogen writes pax ([Drumkit.cpp](https://github.com/hydrogen-music/hydrogen/blob/main/src/core/Basics/Drumkit.cpp)). The prototype handled only the first, which was enough for the 11 kits.
- Treat names as untrusted: refuse `..` and absolute paths, and limit the number of files and the unpacked size.

Libraries, if we prefer one. Sizes measured with esbuild, minified / gzipped:

| Package | Licence | Size | Note |
|---|---|---|---|
| [fflate](https://github.com/101arrowz/fflate) 0.8.4 | MIT | 11.7 / 5.3 kB | Zip and gzip. Streams, but no random access to a `Blob` |
| [@zip.js/zip.js](https://github.com/gildas-lormeau/zip.js) 2.28.1 | BSD-3-Clause | 168 / 72 kB | Reads a `Blob` by slices, Zip64 |
| [modern-tar](https://github.com/ayuhito/modern-tar) 0.8.7 | MIT | 9.7 / 4.1 kB | Tar on web streams |
| [nanotar](https://github.com/unjs/nanotar) 0.3.0 | MIT | 2.1 / 1.1 kB | Tar in memory |

### Audio codecs on iPadOS

WAV always, FLAC from iOS 11 ([caniuse](https://caniuse.com/flac)), and Ogg Vorbis only from 18.4 ([caniuse](https://caniuse.com/ogg-vorbis), [Safari 18.4 notes](https://webkit.org/blog/16574/webkit-features-in-safari-18-4/)). SF3 and Ogg kits therefore need 18.4 or a JavaScript decoder. These tables describe the media element; for `decodeAudioData` on iPadOS it still has to be tried.

### Parsers that exist

| Package | Licence | Size, minified / gzipped | Judgement |
|---|---|---|---|
| [soundfont2](https://github.com/Mrtenz/soundfont2) 0.5.0 | MIT | 37 / 8.5 kB | SF2 only. Last release October 2024. Usable, but the subset above is small enough to write ourselves |
| [spessasynth_core](https://github.com/spessasus/spessasynth_core) 4.4.16 | Apache-2.0 | 375 / 139 kB | SF2, SF3 and DLS with a whole synthesizer. Active. Too large for reading kits |
| [sfz-parser](https://www.npmjs.com/package/sfz-parser) 0.0.9 | MIT | 2.6 / 1.2 kB | Last release 2022. Returned 0 regions for BillieDrum and follows no includes. Not usable |
| [@sfz-tools/core](https://github.com/kmturley/sfz-tools-core) 1.0.0 | CC0 | not measured | Depends on Node packages such as `ffmpeg-static` and `fs-extra`. Not for the browser as it is |
| [smplr](https://github.com/danigb/smplr) 1.3.0 | MIT | 83 / 28 kB | A Web Audio sampler with an SFZ-like preset, not a reader of `.sfz` files |
| [sfizz-webaudio](https://github.com/sfztools/sfizz-webaudio) | MIT (sfizz: BSD-2-Clause) | not measured | The full SFZ engine in WebAssembly. Last push June 2024 |

No JavaScript reader for Hydrogen kits was found; `DOMParser` is enough.

## Recommendation

| Order | Format | Reason |
|---|---|---|
| Now 1 | **SFZ**, zip or folder | The best free recorded kits. An open text format. The subset above covers all 13 kits. Needs the size selection |
| Now 2 | **SF2** | One file, the easiest to handle on an iPad. The widest known standard. Small set of generators |
| Now 3 | **Hydrogen** | One file, made for drums, mostly small kits, simple XML |
| Now 4 | **WAV zip or folder** | Falls out of the archive reader and the name matcher. One sound per drum unless the names mark velocity |
| Later 1 | SF3 | A small step from SF2, but no free drum kit found, and it needs iPadOS 18.4 or a Vorbis decoder |
| Later 2 | DecentSampler | Same shape as SFZ, but few free drum kits found |
| Later 3 | DrumGizmo | Gigabytes of multi-channel WAVs. The two best kits exist as SFZ already |
| Never | GIG, Kontakt | No public spec; Kontakt is proprietary. GIG has 2 kits, both marked "copyright" |
| Never | DLS | No free drum kit found |

The runner-up for first place is SF2: one file and no includes. It loses because it has no round robin, and because many free SF2 kits have a doubtful licence.

Suggested build order, which differs from the order of value: archive reader, one internal kit model (drum, velocity layers, round robins, gain, pan, choke), then Hydrogen (the simplest reader), SF2, SFZ. AVL Black Pearl exists in all three formats and is small, so it can be the common test kit.

## Not verified

- Nothing was tested on an iPad: the folder picker, the effect of `accept`, FLAC and Ogg Vorbis in `decodeAudioData` (almost every SFZ kit above is FLAC), and how much decoded audio an iPad holds. The `accept` behaviour is read from WebKit's source.
- The WebKit run was Playwright's build on Linux. It decodes audio with other libraries than iPadOS.
- No kit was listened to. Fallbacks, levels, and which side of CC4 is open in Naked Drums and DRSKit are open.
- The MIDI Association's own GM Level 1 and DLS documents could not be fetched. The GM notes come from the Japanese edition of the GM Level 2 document; the DLS row rests on RFC 4613 and general knowledge.
- That a `.dslibrary` is a zip file is widely said, but was not found in the developer guide. No DecentSampler, DrumGizmo, GIG or Kontakt file was opened.
- Musical Artifacts blocks scripted downloads, so its SF2 and Hydrogen files were counted, not inspected. The inspected kits come from GitHub, SourceForge, Debian, FreePats and the Hydrogen feed.
- The loss of one side of a stereo hi-hat in alphaTab's synthesizer is read from its code, not heard.
- SF3 was seen in one file only, the GM bank that alphaTab ships. No SF3 drum kit was inspected.
- The zip reader ran on zips made for the test, not on a downloaded one.
- WAV packs: only file lists were read. The word list for names has not been written or tested.
- GIG and Kontakt: "none found" is the result of a short search.
