import { expect, test } from 'vitest'
import { type Instrument, KIT } from '@/exercise/model'
import { libraryOf, librarySound } from '@/test/library'
import type { LibrarySound } from '../library'
import { guess, missingFrom, playedWith } from '../match'

/** Sounds written as "36 Kick", the note and the name. A third part after " | " is the path of a file. */
const soundsOf = (...lines: string[]): LibrarySound[] =>
  lines.map((line) => {
    const [, note, name, path] = /^(\d+) (.*?)(?: \| (.*))?$/.exec(line)!
    return librarySound(name, { id: `${note} ${name}`, note: Number(note), ...(path && { otherNames: [path] }) })
  })
const named = (...names: string[]) => names.map((name) => librarySound(name))
const mappingOf = (sounds: LibrarySound[]) => guess(libraryOf(sounds)).mapping

/** The notes that were chosen, which is how the research lists where real kits have their sounds. */
const notesOf = (sounds: LibrarySound[]) => Object.fromEntries(Object.entries(mappingOf(sounds)).map(([drum, id]) => [drum, Number(id.split(' ')[0])]))

// The names and notes of real kits. What is expected is the table "Where real kits put the sounds" of the research.

test('AVL Black Pearl: a hi-hat on a tom\'s note, toms by their size and not by their note (rule I5)', () => {
  const sounds = soundsOf(
    '36 Pearl22Kick', '37 Sidestick2', '38 PearlSnare2', '39 HandClap', '40 PearlSnare2Edge', '41 Pearl16FloorTom', '42 SabianRockHatClosed', '43 Pearl16FloorTomEdge',
    '44 SabianRockHatPedal', '45 Pearl12Tom', '46 SabianRockHatSemiOpen', '47 Pearl13Tom2', '48 SabianRockHatSwish', '49 SabianAA16Crash', '50 SabianAA16CrashChoke',
    '51 SabianAAX20Ride', '52 SabianAAX20RideChoke', '53 SabianAAX20RideBell', '54 Tambourine', '55 ZildjianA10Splash', '56 Cowbell', '57 SabianAAX17Crash',
    '58 SabianAAX17CrashChoke', '59 SabianAAX20RideShank', '60 Paiste2002-22', '61 RotoTomHi', '62 RotoTomMid', '63 RotoTomLo', '64 Maraca',
  )
  expect(notesOf(sounds)).toEqual({
    kick: 36, hihatPedal: 44, snare: 38, snareCrossStick: 37, hihat: 42, hihatHalf: 46, hihatOpen: 48,
    tomHigh: 45, tomMid: 47, tomFloor: 41, ride: 51, rideBell: 53, crash: 49, crash2: 57, splash: 55,
  })
})

test('Sam\'s Sonor: a rimshot on the cross-stick\'s note, two toms, and one crash struck in two ways (rule I5)', () => {
  const sounds = soundsOf(
    '36 Kick', '37 Snare Rimshot', '38 Snare Left Hand', '39 Snare Center', '40 Snare Right Hand', '42 Hihat Closed', '43 Tom Low', '44 Hihat Pedal', '45 Tom High',
    '46 Hihat Open Clang', '47 Tom High Clicks', '48 Snare Off Left', '49 Crash Clang', '50 Snare Off Right', '51 Ride Tip', '52 Crash Tip', '53 Ride Bell',
    '56 Hihat Half Open', '58 Hihat Open Tip',
  )
  expect(notesOf(sounds)).toEqual({
    kick: 36, hihatPedal: 44, snare: 38, snareRim: 37, hihat: 42, hihatHalf: 56, hihatOpen: 46, tomHigh: 45, tomFloor: 43, ride: 51, rideBell: 53, crash: 49,
  })
})

test('SM Drums: hi-hats on the cymbals\' notes and the cymbals above them (rule I5)', () => {
  const sounds = soundsOf(
    '36 Kik_Stereo', '37 SideStick_Stereo', '38 Snr_HyB3', '39 RimShot_Str_HyB1', '40 Snr_HyB2', '41 Snr65NR_Ster_HB', '42 Hat_Tight_Cnt', '43 Tom4_Stereo',
    '44 Hat_Loose_Cnt', '45 Tom3_Stereo', '46 Hat_Open', '47 Tom2_Stereo', '48 Tom1_Stereo', '49 Hat_Foot_Open', '50 Hat_Foot', '51 Hat_Clsd_Opn', '52 Snare65_NR_Stereo',
    '53 Snare67_NR_Stereo', '54 Crash_13in_R_edge', '55 Crash_15in_L_edge', '56 Crash_16in_R_edge', '57 Crash_17in_L_edge', '58 China', '60 Ride_17in_L_Cnt_Tip',
    '61 Ride_Bell_17in_L_Tip', '62 Ride_20in_R_Cnt_Tip', '63 Ride_Bell_20in_R_Tip', '64 Snare65_Reg_Stereo', '65 RimShot_Stereo',
  )
  // The table has both 51 and 44 for the half-open one. "Loose" comes first in the library.
  expect(notesOf(sounds)).toEqual({
    kick: 36, hihatPedal: 50, snare: 38, snareRim: 39, snareCrossStick: 37, hihat: 42, hihatHalf: 44, hihatOpen: 46,
    tomHigh: 48, tomMid: 47, tomFloor: 43, ride: 60, rideBell: 61, crash: 54, crash2: 55, china: 58,
  })
})

test('Salamander: a cowbell among the toms, "OH" for the microphones, and cymbals by their numbers (rule I5)', () => {
  const sounds = soundsOf(
    '35 kick_OH', '36 kick2_OH', '37 snare2OFF_OH', '38 snare2_OH', '39 snareOFF_OH', '40 snare_OH', '41 snareStick_OH', '42 hihatClosed_OH', '43 loTom_OH', '44 hihatFoot_OH',
    '45 hiTom_OH', '46 hihatOpen_OH', '47 cowbell', '48 ride2_OH', '49 ride2Bell_OH', '50 ride2Crash_OH', '51 ride2CrashChoke_OH', '52 ride1_OH', '53 ride1Bell_OH',
    '54 crash1Choke_OH', '55 crash1_OH', '56 crash2Choke_OH', '57 crash2_OH', '58 china1Choke_OH', '59 china1_OH', '60 china2_OH', '61 china2Choke_OH', '62 crash3_OH',
    '63 splash1_OH', '64 bellchime',
  )
  // The table has both 48 and 52 for the ride. The first ride goes with the first ride's bell.
  expect(notesOf(sounds)).toEqual({
    kick: 36, hihatPedal: 44, snare: 38, snareCrossStick: 41, hihat: 42, hihatOpen: 46, tomHigh: 45, tomFloor: 43,
    ride: 52, rideBell: 53, crash: 55, crash2: 57, splash: 63, china: 59,
  })
})

test('Virtuosity: names that begin with a microphone (rule I5)', () => {
  const sounds = soundsOf(
    '35 kickmic_kick_snoff', '36 kickmic_kick_snon', '37 kickmic_snare_stickshot1', '38 kickmic_snare_center', '39 kickmic_snare_offcenter', '40 kickmic_snare_rimshot',
    '41 kickmic_ltom_center', '42 kickmic_hh_closed', '43 kickmic_ltom_offcenter', '44 kickmic_hh_pedal', '45 kickmic_ltom_rimshot', '46 kickmic_hh_open',
    '47 kickmic_ltom_crossstick', '48 kickmic_htom_center', '49 kickmic_crash_crash', '50 kickmic_htom_offcenter', '51 kickmic_ride_ride', '53 kickmic_ride_bell',
    '54 Tamb1_Shake', '55 kickmic_flatride_crash', '56 Cowbell1_Normal', '57 kickmic_crash_sizzle', '58 Vibraslap1', '59 kickmic_flatride_ride', '60 BongoH_Hit1',
  )
  expect(notesOf(sounds)).toEqual({
    kick: 36, hihatPedal: 44, snare: 38, snareRim: 40, snareCrossStick: 37, hihat: 42, hihatOpen: 46, tomHigh: 48, tomFloor: 41, ride: 51, rideBell: 53, crash: 49, crash2: 57,
  })
})

test('Big Rusty Drums: short names explained by their folders, and five hi-hats on one note (rule I5)', () => {
  const sounds = soundsOf(
    '36 k | kick_24/kick/kick/k_vl1_rr1.flac', '37 sn_ss | snare_14/sidestick/btm/sn_ss_vl1_rr1.flac', '38 sn_center | snare_14/center/btm/sn_center_vl1_rr1.flac',
    '39 sn_edge | snare_14/edge/btm/sn_edge_vl1_rr1.flac', '40 sn_rims | snare_14/rimshot/btm/sn_rims_vl1_rr1.flac', '42 ht_tc | hihat_14/tc/cl/ht_tc_vl1_rr1.flac',
    '43 t18 | tom_18/center/cl/t18_vl1_rr1.flac', '44 ht_chik | hihat_14/chik/cl/ht_chik_vl1_rr1.flac', '45 t15 | tom_15/center/cl/t15_vl1_rr1.flac',
    '46 ht_cl | hihat_14/cl/cl/ht_cl_vl1_rr1.flac', '46 ht_open | hihat_14/open/cl/ht_open_vl1_rr1.flac', '46 ht_lc | hihat_14/lc/cl/ht_lc_vl1_rr1.flac',
    '46 ht_qo | hihat_14/qo/cl/ht_qo_vl1_rr1.flac', '46 ht_ho | hihat_14/ho/cl/ht_ho_vl1_rr1.flac', '47 t14 | tom_14/center/cl/t14_vl1_rr1.flac', '49 cr | crash_17/cr/cl/cr_vl1_rr1.flac',
    '50 cr_choke | crash_17/choke/cl/cr_choke_rr1.flac', '51 rd | ride_22/rd/cl/rd_vl1_rr1.flac', '52 rd_ed | ride_22/ed/cl/rd_ed_vl1_rr1.flac', '53 rd_bl | ride_22/bl/cl/rd_bl_vl1_rr1.flac',
    '54 ht_tc_s | hihat_14/tc_s/cl/ht_tc_s_vl1_rr1.flac', '56 ht_footspl | hihat_14/footspl/cl/ht_footspl_vl1_rr1.flac',
  )
  expect(mappingOf(sounds)).toEqual({
    kick: '36 k', hihatPedal: '44 ht_chik', snare: '38 sn_center', snareRim: '40 sn_rims', snareCrossStick: '37 sn_ss', hihat: '42 ht_tc', hihatHalf: '46 ht_ho', hihatOpen: '46 ht_open',
    tomHigh: '47 t14', tomMid: '45 t15', tomFloor: '43 t18', ride: '51 rd', rideBell: '53 rd_bl', crash: '49 cr',
  })
})

test('DRSKit: a rim on the cross-stick\'s note is a cross-stick, and brushes are no plain strokes (rule I5)', () => {
  const sounds = soundsOf(
    '26 Hihat_open', '35 Kdrum_without_contact', '36 Kdrum_with_contact', '37 Snare_rim', '38 Snare', '40 Snare_rest', '41 Tom3', '42 Hihat_closed_shank', '43 Tom2', '44 Hihat_foot',
    '46 Hihat_semi_open', '47 Tom1', '49 Crash_left_shank', '51 Ride_tip', '53 Ride_shank_bell', '54 Crash_left_tip', '55 Crash_right_tip', '56 Hihat_closed', '57 Crash_right_shank',
    '58 Hihat_open', '60 Crash_left_whisker', '61 Hihat_open_tip', '63 Ride_rest', '66 Ride_shank', '68 Ride_tip_bell', '71 Snare_whisker', '72 Tom1_whisker', '76 Tom3_whisker',
  )
  expect(notesOf(sounds)).toEqual({
    kick: 36, hihatPedal: 44, snare: 38, snareCrossStick: 37, hihat: 42, hihatHalf: 46, hihatOpen: 26, tomHigh: 47, tomMid: 43, tomFloor: 41, ride: 51, rideBell: 53, crash: 49, crash2: 57,
  })
})

test('MuldjordKit as SFZ: four toms, of which the second is the middle one (rule I5)', () => {
  const sounds = soundsOf(
    '35 KdrumL', '36 KdrumR', '37 SnareRest', '38 Snare', '41 Tom4', '42 HihatClosed', '45 Tom3', '46 HihatOpen', '47 Tom2', '48 Tom1', '49 CrashL', '51 RideR', '52 China', '53 RideRBell',
    '55 RideLBell', '57 CrashR', '59 RideL',
  )
  expect(notesOf(sounds)).toEqual({
    kick: 36, snare: 38, hihat: 42, hihatOpen: 46, tomHigh: 48, tomMid: 47, tomFloor: 41, ride: 51, rideBell: 53, crash: 49, crash2: 57, china: 52,
  })
})

test('MuldjordKit as Hydrogen: notes that only count up are not used (rule I5)', () => {
  const sounds = soundsOf(
    '60 Kick drum left', '37 Kick drum right', '38 Snare 1', '39 Snare 2', '40 Hi-hat closed', '41 Hi-hat open', '42 Ride left', '43 Ride bell left', '44 Ride right', '45 Ride bell right',
    '46 Crash left', '47 Crash right', '48 China', '49 Tom 1', '50 Tom 2', '51 Tom 3', '52 Tom 4', '53 Snare rest 1', '54 Snare rest 2',
  )
  expect(mappingOf(sounds)).toEqual({
    kick: '60 Kick drum left', snare: '38 Snare 1', hihat: '40 Hi-hat closed', hihatOpen: '41 Hi-hat open', tomHigh: '49 Tom 1', tomMid: '50 Tom 2', tomFloor: '52 Tom 4',
    ride: '42 Ride left', rideBell: '43 Ride bell left', crash: '46 Crash left', crash2: '47 Crash right', china: '48 China',
  })
})

test('GMRockKit: the type comes before the name, and "Tom Mid" is the highest of its three (rule I5)', () => {
  const sounds = [
    [36, 'Kick', 'Kick'], [37, 'Stick', 'Stick'], [38, 'Snare', 'Snare'], [39, 'Hand Clap', 'Hand Clap'], [40, 'Snare Rimshot', 'Snare Rimshot'], [41, 'Tom Floor', 'Floor Tom'],
    [42, 'Hi-hat Closed', 'Hat Closed'], [43, 'Tom Low', 'Tom 2'], [44, 'Hi-hat Pedal', 'Hat Pedal'], [45, 'Tom Mid', 'Tom 1'], [46, 'Hi-hat Open', 'Hat Open'], [56, 'Cowbell', 'Cowbell'],
    [51, 'Ride Bow', 'Ride'], [49, 'Crash', 'Crash'], [59, 'Ride Bow 2', 'Ride 2'], [55, 'Splash', 'Splash'], [82, 'Hi-hat Semi-Open', 'Hat Semi-Open'], [53, 'Ride Bell', 'Bell'],
  ].map(([note, type, name]) => librarySound(String(name), { id: `${note} ${name}`, note: Number(note), type: String(type) }))
  expect(notesOf(sounds)).toEqual({
    kick: 36, hihatPedal: 44, snare: 38, snareRim: 40, snareCrossStick: 37, hihat: 42, hihatHalf: 82, hihatOpen: 46, tomHigh: 45, tomMid: 43, tomFloor: 41, ride: 51, rideBell: 53, crash: 49, splash: 55,
  })
  expect(mappingOf([librarySound('Snare'), librarySound('Snare', { id: 'typed', type: 'Kick' })])).toEqual({ snare: 'Snare', kick: 'typed' })
})

test('Forzee: makers and sizes in brackets, and a cymbal that is a crash and a ride (rule I5)', () => {
  const sounds = soundsOf(
    '35 Kick (Tama Superstar 22")', '41 Tom Low (Tama Superstar 16")', '45 Tom Mid (Tama Superstar 13")', '50 Tom High (Tama Superstar 12")', '40 Snare (Pearl Maple 14x3.5)',
    '38 Snare Rimshot (Pearl Maple 14x3.5)', '47 Snare 2 (Pearl Maple 14x3.5)', '48 Snare 2 Rimshot (Pearl Maple 14x3.5)', '37 Rim Click (Pearl Maple 14x3.5)', '42 Hi-Hat Closed (Paiste 14")',
    '46 Hi-Hat Open (Paiste 14")', '81 Hi-Hat Semiopen (Paiste 14")', '44 Hi-Hat Pedal (Paiste 14")', '56 Ride (Custom, Zagrebin 22")', '53 Ride Bell (Custom, Zagrebin 22")',
    '51 Ride Bow (Custom, Zagrebin 22")', '52 China (Paiste Alpha 18")', '57 Crash/Ride (Paiste Rude Crash/Ride 18")', '56 Crash/Ride Bell (Paiste Rude Crash/Ride 18")',
    '59 Crash/Ride Bow (Paiste Rude Crash/Ride 18")', '49 Crash (Paiste Rude Thin 18")', '55 Splash (Paiste Rude 10")', '54 Tambourine (Pearl)', '39 Stick',
  )
  expect(notesOf(sounds)).toEqual({
    kick: 35, hihatPedal: 44, snare: 40, snareRim: 38, snareCrossStick: 37, hihat: 42, hihatHalf: 81, hihatOpen: 46, tomHigh: 50, tomMid: 45, tomFloor: 41, ride: 51, rideBell: 53,
    crash: 49, crash2: 57, splash: 55, china: 52,
  })
})

test('FluidR3: a snare whose name says nothing is found by its note (rule I5)', () => {
  const sounds = soundsOf(
    '33 Metronome Click', '35 Power Kick 3(L)', '36 Power Kick 3(L)', '37 Rim Tap(L)', '38 RmPwr 2-1(L)', '39 Clap(L)', '40 RmPwr 2-2(L)', '41 Tom Floor(L)', '42 Hi-Hat Closed(L)',
    '43 Tom Floor(L)', '44 Hi-Hat Foot(L)', '45 Tom Low(L)', '46 Hi-Hat Half-Open(L)', '47 Tom Med(L)', '48 Tom Hi(L)', '49 Crsh 1(L)', '50 Tom Hi(L)', '51 Ride1(L)', '52 China Crash(L)',
    '53 BellRide(L)', '54 Tambourine(L)', '55 Splash(L)', '56 Cow Bell(L)', '57 Crsh 2(L)', '58 Vibra Slap', '59 Ride2(L)', '60 Bongo Rim(L)', '61 Low Bongo(L)',
  )
  expect(notesOf(sounds)).toEqual({
    kick: 36, hihatPedal: 44, snare: 38, snareCrossStick: 37, hihat: 42, hihatHalf: 46, tomHigh: 48, tomMid: 47, tomFloor: 41, ride: 51, rideBell: 53, crash: 49, crash2: 57, splash: 55, china: 52,
  })
})

test('Naked Drums: names that only tell the microphone leave it to the notes (rule I5)', () => {
  const sounds = soundsOf(
    '36 Bottom_Black_D2', '37 TopOne_Black_D2', '38 TopOne_Black_D2', '40 TopOne_Black_D2', '41 TopOne_D3', '42 HatMic_D2', '43 TopOne_D3', '44 HatMic_E2', '45 TopOne_D3', '46 HatMic_A2',
    '47 TopOne_D3', '48 TopOne_D3', '49 OH_D3', '51 RideMic_D3', '52 OH_D3', '53 RideMic_E3', '55 OH_D3', '57 OH_D3',
  )
  expect(notesOf(sounds)).toEqual({
    kick: 36, hihatPedal: 44, snare: 38, snareCrossStick: 37, hihat: 42, hihatOpen: 46, tomHigh: 48, tomMid: 45, tomFloor: 41, ride: 51, rideBell: 53, crash: 49, crash2: 57, splash: 55, china: 52,
  })
})

test('Naked Drums: the edge of a crash comes before its bell, and the ride\'s bell stays a drum (rule I5)', () => {
  const sounds = soundsOf(
    '36 Kick Center', '38 Snare1 Center', '50 China1 Edge', '51 Ride Bow', '52 China2 Edge', '53 Ride Bell', '54 Splash1 Edge', '55 Crash1 Edge', '56 Splash2 Edge', '57 Crash2 Edge', '58 Crash1 Bell', '59 Crash2 Bell',
  )
  expect(notesOf(sounds)).toMatchObject({ ride: 51, rideBell: 53, crash: 55, crash2: 57 })
  // The program for an electronic kit has the bells on the usual notes.
  expect(notesOf(soundsOf('49 Crash1 Bell', '51 Ride Bow', '52 Crash2 Edge', '53 Ride Bell', '55 Crash1 Edge', '57 Crash2 Bell'))).toMatchObject({ ride: 51, rideBell: 53, crash: 55, crash2: 52 })
  expect(mappingOf(named('Crash Bell'))).toEqual({ crash: 'Crash Bell' })
})

test('Big Rusty Drums: the plain crash comes before the one with a sizzle, which is not struck like a ride (rule I5)', () => {
  const sounds = soundsOf(
    '36 kick k', '38 sn center', '49 crash_17 cr', '50 crash_17 cr choke', '51 ride_22 rd', '52 ride_22 rd ed', '53 ride_22 rd bl', '57 china_18 cn', '60 ride_sizzle_19 rds', '62 ride_sizzle_19 rds bl',
    '64 crash_sizzle_17 crs rd', '65 crash_sizzle_17 crs', '67 crash_sizzle_17 crs bl', '69 crash_sizzle_17 crs ed choke',
  )
  expect(notesOf(sounds)).toMatchObject({ ride: 51, rideBell: 53, crash: 49, crash2: 65, china: 57 })
})

test('a crash without a size comes after the others when it is not on a usual note (rule I5)', () => {
  expect(notesOf(soundsOf('36 Kick', '38 Snare', '49 Crash 18', '60 Crash dark'))).toMatchObject({ crash: 49, crash2: 60 })
  // Numbers say more.
  expect(notesOf(soundsOf('36 Kick', '38 Snare', '55 Crash 1', '57 Crash 2'))).toMatchObject({ crash: 55, crash2: 57 })
})

test('Audiophob: the same note on every sound says nothing (rule I5)', () => {
  const names = ['Kick', 'Stick', 'Snare Jazz', 'Hand Clap', 'Snare Rock', 'Tom Low', 'Closed HH', 'Tom Mid', 'Pedal HH', 'Tom Hi', 'Open HH', 'Cowbell', 'Ride Jazz', 'Crash']
  expect(mappingOf(names.map((name) => librarySound(name, { note: 60 })))).toEqual({
    kick: 'Kick', hihatPedal: 'Pedal HH', snare: 'Snare Jazz', snareCrossStick: 'Stick', hihat: 'Closed HH', hihatOpen: 'Open HH', tomHigh: 'Tom Hi', tomMid: 'Tom Mid', tomFloor: 'Tom Low',
    ride: 'Ride Jazz', crash: 'Crash',
  })
})

test('GSCW: flams, rolls and chokes are left out, and shortened names are understood (rule I5)', () => {
  const kit = named(
    'Kick', 'Snare off', 'Snare R', 'snare L', 'Roll', 'Rimshot', 'Snare Flam', 'SIde Stick', 'HH1 closed', 'HH1 open', 'HH1 pedal', 'Hats2 crash', 'Hats2 bell', 'Tom 10"', 'Tom 10" flam', 'Tom 13"',
    'Tom 13" flams', 'Ride 22"', 'Ride 22" bell', 'Splash 6"', 'Splash 6" choke', 'Crash 14"', 'Crash 18" choke', 'Crash 18"',
  )
  expect(mappingOf(kit)).toEqual({
    kick: 'Kick', hihatPedal: 'HH1 pedal', snare: 'Snare R', snareRim: 'Rimshot', snareCrossStick: 'SIde Stick', hihat: 'HH1 closed', hihatOpen: 'HH1 open', tomHigh: 'Tom 10"', tomFloor: 'Tom 13"',
    ride: 'Ride 22"', rideBell: 'Ride 22" bell', crash: 'Crash 14"', crash2: 'Crash 18"', splash: 'Splash 6"',
  })
  expect(mappingOf(named('Rbell', 'Ride-22', 'HHats-CLD', 'HHats-PDL', 'SStick'))).toEqual({
    rideBell: 'Rbell', ride: 'Ride-22', hihat: 'HHats-CLD', hihatPedal: 'HHats-PDL', snareCrossStick: 'SStick',
  })
})

test('GSCW as WAV files: a number at both ends of a name is the size of the cymbal (rule I5)', () => {
  const kit = named('14-Crash-SABIAN-14', '18-Crash-SABIAN-18', '18-CrshCHOKE-SABIAN-18', '6-Splash-SABIAN-HH-6', 'HHats-Crash-SABIAN-AAX')
  expect(mappingOf(kit)).toMatchObject({ crash: '14-Crash-SABIAN-14', crash2: '18-Crash-SABIAN-18', splash: '6-Splash-SABIAN-HH-6' })
})

test('GMRockKit as WAV files: of two that are as likely the one with layers comes before a single recording (rule I5)', () => {
  const layered = librarySound('Ride', { regions: ['Ride-Soft.wav', 'Ride-Hard.wav'].map((sample) => ({ sample })) })
  expect(mappingOf([...named('24Ride-1', '24Ride-2', '24Ride-3'), layered])).toEqual({ ride: 'Ride' })
  // What the name says counts more.
  expect(mappingOf([...named('Snare'), { ...layered, id: 'Snare edge', name: 'Snare edge' }])).toMatchObject({ snare: 'Snare' })
})

test('drum machines: the codes at the end of a folder (rule I5)', () => {
  const codes = ['bd', 'sd', 'hh', 'oh', 'ht', 'mt', 'lt', 'cr', 'rd', 'cp']
  const sounds = codes.map((code) => librarySound(code, { otherNames: [`rolandtr909-${code}/${code}01.wav`] }))
  expect(mappingOf(sounds)).toEqual({ kick: 'bd', snare: 'sd', hihat: 'hh', hihatOpen: 'oh', tomHigh: 'ht', tomMid: 'mt', tomFloor: 'lt', crash: 'cr', ride: 'rd' })
})

test('packs of WAV files: the drum in the folder and the name (rule I5)', () => {
  const sounds = [
    librarySound('chh', { otherNames: ['hihat/closed-hihat/chh25.wav'] }), librarySound('small-tom', { otherNames: ['toms/small-tom33.wav'] }), librarySound('01', { otherNames: ['kick/01.wav'] }),
    librarySound('lowfloor', { otherNames: ['toms/lowfloor.wav'] }), librarySound('high', { otherNames: ['toms/high.wav'] }),
  ]
  expect(mappingOf([sounds[0], sounds[1], sounds[2]])).toEqual({ hihat: 'chh', tomHigh: 'small-tom', kick: '01' })
  expect(mappingOf([sounds[3], sounds[4]])).toEqual({ tomHigh: 'high', tomFloor: 'lowfloor' })
})

test('a tom that is alone goes where its name puts it', () => {
  expect(mappingOf(named('Floor Tom'))).toEqual({ tomFloor: 'Floor Tom' })
  expect(mappingOf(named('Mid Tom'))).toEqual({ tomMid: 'Mid Tom' })
  expect(mappingOf(named('Tom'))).toEqual({ tomHigh: 'Tom' })
})

test('nothing is guessed from names that mean nothing', () => {
  const things = named('Aaah', 'Descarga', 'Estilete vai', 'Moedas', 'Spray', 'custom', 'bottom', 'constructor')
  expect(mappingOf(things.map((sound) => ({ ...sound, note: 60 })))).toEqual({})
  expect(mappingOf([])).toEqual({})
})

test('the likeliest sounds are offered for a drum, its relatives after them, and nothing twice (rule I6)', () => {
  const { candidates } = guess(libraryOf(named('Kick', 'Snare', 'Snare Rimshot', 'Snare flam', 'Tom 1', 'Tom 2', 'Tom 3', 'Tom 1 rim', 'Crash 1', 'Crash 2', 'Ride', 'Cowbell')))
  expect(candidates.snare).toEqual(['Snare', 'Snare flam', 'Snare Rimshot'])
  expect(candidates.snareRim).toEqual(['Snare Rimshot', 'Snare', 'Snare flam'])
  expect(candidates.kick).toEqual(['Kick'])
  expect(candidates.tomFloor).toEqual(['Tom 3', 'Tom 2', 'Tom 1', 'Tom 1 rim'])
  expect(candidates.crash2.slice(0, 2)).toEqual(['Crash 2', 'Crash 1'])
  expect(candidates.china).toEqual(['Ride', 'Crash 1', 'Crash 2'])
})

test('what is missing gets its stand-in, and a missing kick or snare is reported (rules I6, S8)', () => {
  const mapping = mappingOf(named('Snare', 'Hat closed', 'Crash'))
  expect(missingFrom(mapping)).toEqual(['kick'])
  expect(missingFrom({})).toEqual(['kick', 'snare'])
  expect(missingFrom({ kick: 'a', snare: 'b' })).toEqual([])
  const played = playedWith(mapping)
  expect(Object.keys(played)).toEqual(Object.keys(KIT) as Instrument[])
  expect(played).toMatchObject({ kick: null, snare: 'snare', snareRim: 'snare', hihatPedal: 'hihat', hihatHalf: 'hihat', ride: 'crash', tomHigh: null })
})
