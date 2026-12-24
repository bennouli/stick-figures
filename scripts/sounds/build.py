"""Builds the app's built-in sound set out of Big Rusty Drums by Karoryfer Samples (CC0).

Usage: python3 -I scripts/sounds/build.py <work folder>

Downloads the recordings it needs at the pinned commit into <work folder>/source (about 40 MB; files already there are kept),
renders the samples into <work folder>/samples, and packs them with their description and the licence into
src/sounds/files/big-rusty-drums.zip, with the licence beside it. The work folder is best kept outside the repo.

Needs ffmpeg and numpy. The same ffmpeg gives the same bytes; the committed file was built with ffmpeg 9.1. Another version may
encode differently, so a rebuild without a change to this script is no reason to commit the file again.
"""
import json, math, pathlib, subprocess, sys, urllib.request, zipfile
from concurrent.futures import ThreadPoolExecutor
import numpy as np

SOURCE = 'https://raw.githubusercontent.com/sfzinstruments/karoryfer.big-rusty-drums/f07ce00df34a46b6b08375be56fe116cf15782bc'
OUT = pathlib.Path(__file__).resolve().parents[2] / 'src/sounds/files'
RATE = 44100
# The service worker keeps no file above this for use without a network (pwa.config.ts).
MOST_BYTES = 4 * 1024 * 1024

# --- What the set is made of -------------------------------------------------------------------------------------------------
#
# Every gain of a microphone is the maker's own default: the amplitude and the controller value in the library's
# Programs/01-full.sfz and *_map*.sfz files, except where a comment says otherwise. Nothing is levelled by ear or by loudness.

def fader(amplitude, value):
    """The gain of a microphone as the library writes it: an amplitude and a controller from 0 to 127."""
    return amplitude * value / 127

def mic(folder, prefix, gain, pan=0, highpass=0, rate=1):
    """One microphone of a stroke. pan: -1 (left) to 1. highpass: in Hz, 0 for none. rate: 2 plays it an octave up."""
    return dict(folder=folder, prefix=prefix, gain=gain, pan=pan, highpass=highpass, rate=rate)

def snare(stroke, prefix):
    return [mic(f'snare_14/{stroke}/btm', prefix, fader(1, 100)), mic(f'snare_14/{stroke}/top', prefix, fader(1, 40)), mic(f'snare_14/{stroke}/oh', prefix, fader(1, 60))]

def hihat(stroke):
    return [mic(f'hihat_14/{stroke}/cl', f'ht_{stroke}', fader(.7, 100)), mic(f'hihat_14/{stroke}/oh', f'ht_{stroke}', fader(.7, 100))]

def tom(inches, pan):
    return [mic(f'tom_{inches}/center/cl', f't{inches}', fader(1, 100), pan), mic(f'tom_{inches}/center/oh', f't{inches}', fader(1, 70))]

def cymbal(folder, prefix, amplitude, pan):
    return [mic(f'{folder}/cl', prefix, fader(amplitude, 40), pan), mic(f'{folder}/oh', prefix, fader(amplitude, 100))]

def drum(mics, layers, takes, seconds, fade, semitones=0, channels=2):
    """layers: which of the library's layers are used, each with the highest velocity it plays for here. fade: when the fade-out begins, in seconds."""
    return dict(mics=mics, layers=layers, takes=takes, seconds=seconds, fade=fade, semitones=semitones, channels=channels)

CRASH = cymbal('crash_17/cr', 'cr', .7, -.52)

DRUMS = {
    # Not the maker's default, which is the kick microphone alone: nearly all of that is below 100 Hz, which a tablet's speakers
    # hardly play. The overheads and the octave-up "punch", both controls of the library, are mixed in.
    'kick': drum([mic('kick_24/kick/kick', 'k', fader(1, 100)), mic('kick_24/kick/oh', 'k', fader(1, 100), highpass=300),
                  mic('kick_24/kick/kick', 'k', fader(1, 40), rate=2)], {5: 45, 10: 91, 14: 127}, 3, .7, .35, channels=1),
    'hihatPedal': drum(hihat('chik'), {3: 76, 5: 127}, 3, .6, .3),
    'snare': drum(snare('center', 'sn_center'), {2: 25, 5: 64, 8: 102, 10: 127}, 4, .9, .45),
    'snareRim': drum(snare('rimshot', 'sn_rims'), {3: 64, 6: 127}, 3, .9, .45),
    'snareCrossStick': drum(snare('sidestick', 'sn_ss'), {2: 64, 4: 127}, 3, .6, .3),
    'hihat': drum(hihat('tc'), {2: 32, 5: 79, 8: 127}, 4, .5, .25),
    'hihatHalf': drum(hihat('ho'), {2: 64, 4: 127}, 3, 1.8, .6),
    'hihatOpen': drum(hihat('open'), {3: 64, 6: 127}, 2, 3.0, 1.0),
    # The 14" and 15" toms sound at 95 and 91 Hz. Tuned up, they stand apart from each other and from the floor tom (63 Hz).
    'tomHigh': drum(tom(14, -.68), {2: 42, 4: 85, 6: 127}, 2, 1.5, .5, semitones=6),
    'tomMid': drum(tom(15, -.37), {2: 36, 5: 91, 7: 127}, 2, 1.6, .5, semitones=2),
    'tomFloor': drum(tom(18, .38), {3: 48, 6: 95, 8: 127}, 2, 1.6, .5),
    'ride': drum(cymbal('ride_22/rd', 'rd', .6, .53), {3: 38, 6: 76, 10: 127}, 3, 3.5, 1.2),
    'rideBell': drum(cymbal('ride_22/bl', 'rd_bl', .6, .53), {2: 64, 4: 127}, 2, 3.0, 1.0),
    'crash': drum(CRASH, {2: 51, 5: 127}, 2, 5.0, 1.5),
    'crash2': drum(cymbal('crash_sizzle_17/cr', 'crs', .6, -.16), {3: 64, 6: 127}, 2, 4.0, 1.2),
    # The library has no splash: the 17" crash 8 semitones up, about as high as a 10.7" cymbal, and cut short.
    'splash': drum(CRASH, {3: 76, 5: 127}, 2, 1.6, .25, semitones=8),
    'china': drum(cymbal('china_18/cn', 'cn', .7, -.21), {2: 51, 5: 127}, 2, 3.5, 1.0),
}

# What the maker's balance needs beside notation, in dB (rule S7). Starting values, not yet judged by ear. All strokes on the
# hi-hat have the same trim, and so do both on the ride, so that each cymbal stays as balanced in itself as it was recorded.
TRIMS = {'snareRim': 6, 'snareCrossStick': 4, 'hihatPedal': 3, 'hihat': 3, 'hihatHalf': 3, 'hihatOpen': 3, 'ride': 4, 'rideBell': 4}

# --- Downloading ---------------------------------------------------------------------------------------------------------------

def recording(microphone, layer, take):
    return f"Samples/{microphone['folder']}/{microphone['prefix']}_vl{layer}_rr{take}.flac"

def takes_of(sounds):
    return range(1, sounds['takes'] + 1)

def download(source):
    wanted = {recording(m, layer, take) for d in DRUMS.values() for m in d['mics'] for layer in d['layers'] for take in takes_of(d)} | {'LICENSE'}
    missing = [path for path in sorted(wanted) if not (source / path).exists()]

    def fetch(path):
        with urllib.request.urlopen(f'{SOURCE}/{path}', timeout=60) as answer:
            content = answer.read()
        target = source / path
        target.parent.mkdir(parents=True, exist_ok=True)
        # Under another name first, so that a download that was cut off is not taken for the file next time.
        part = target.with_name(target.name + '.part')
        part.write_bytes(content)
        part.rename(target)

    with ThreadPoolExecutor(8) as pool:
        list(pool.map(fetch, missing))
    print(len(wanted), 'source files,', len(missing), 'of them downloaded')

# --- Rendering -----------------------------------------------------------------------------------------------------------------

def ffmpeg(*args, given=None):
    return subprocess.run(['ffmpeg', '-v', 'error', '-y', *args], input=given, capture_output=True, check=True).stdout

def load(path):
    channels = int(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'stream=channels', '-of', 'csv=p=0', str(path)], capture_output=True, text=True, check=True).stdout)
    sound = np.frombuffer(ffmpeg('-i', str(path), '-f', 'f32le', '-ar', str(RATE), '-'), np.float32).reshape(-1, channels).astype(np.float64)
    return np.repeat(sound, 2, 1) if channels == 1 else sound

def filtered(sound, effect):
    raw = ['-f', 'f64le', '-ar', str(RATE), '-ac', '2']
    return np.frombuffer(ffmpeg(*raw, '-i', '-', '-af', effect, *raw, '-', given=sound.tobytes()), np.float64).reshape(-1, 2)

def render(source, d, layer, take):
    """One stroke: its microphones mixed, at the pitch it is to have, cut to length with a cosine fade."""
    length = round(d['seconds'] * RATE)
    mix = np.zeros((length, 2))
    for m in d['mics']:
        sound = load(source / recording(m, layer, take))
        if m['highpass']:
            sound = filtered(sound, f"highpass=f={m['highpass']}")
        rate = m['rate'] * 2 ** (d['semitones'] / 12)
        if rate != 1:
            sound = filtered(sound, f'asetrate={round(RATE * rate)},aresample={RATE}:filter_size=64')
        sound = sound[:length]
        angle = (m['pan'] + 1) * math.pi / 4
        mix[:len(sound)] += sound * m['gain'] * math.sqrt(2) * np.array([math.cos(angle), math.sin(angle)])
    fade = round(d['fade'] * RATE)
    mix[fade:] *= (np.cos(np.linspace(0, math.pi, length - fade)) / 2 + .5)[:, None]
    return mix.mean(1, keepdims=True) if d['channels'] == 1 else mix

def encode(sound, path):
    # -f mp4 and not what ffmpeg makes of ".m4a": the file then names a brand that starts with "mp4", without which some versions
    # of Safari 27 cannot decode it (https://bugs.webkit.org/show_bug.cgi?id=320198).
    ffmpeg('-f', 'f64le', '-ar', str(RATE), '-ac', str(sound.shape[1]), '-i', '-', '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:a', '+bitexact',
           '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', '-f', 'mp4', str(path), given=sound.tobytes())

def build(source, samples):
    """Writes the samples and gives back the description: a SoundSet of src/sounds/model.ts, without its licence."""
    samples.mkdir(parents=True, exist_ok=True)
    strokes = [(name, index, top, take, render(source, d, layer, take))
               for name, d in DRUMS.items() for index, (layer, top) in enumerate(d['layers'].items(), 1) for take in takes_of(d)]
    peaks = [np.abs(sound).max() for *_, sound in strokes]
    drums = {}
    for (name, index, top, take, sound), peak in zip(strokes, peaks):
        file = f'{name}-{index}-{take}.m4a'
        # Every sample is stored at the same peak, -1 dBFS, because an encoder treats quiet sound badly. Its gain puts it back to
        # where it was recorded, with one common offset for the whole set: the loudest stroke of all peaks at full level.
        stored = 10 ** (-1 / 20)
        encode(sound / peak * stored, samples / file)
        gain = peak / max(peaks) / stored * 10 ** (TRIMS.get(name, 0) / 20)
        layers = drums.setdefault(name, {'layers': []})['layers']
        if len(layers) < index:
            layers.append({'upTo': top, 'takes': []})
        layers[-1]['takes'].append({'sample': file, 'gain': round(float(gain), 4), 'seconds': DRUMS[name]['seconds'], 'channels': DRUMS[name]['channels']})
    return {'id': 'built-in', 'name': 'Big Rusty Drums', 'drums': drums}

# --- Packing -------------------------------------------------------------------------------------------------------------------

LICENCE = """Big Rusty Drums by Karoryfer Samples
https://github.com/sfzinstruments/karoryfer.big-rusty-drums

The makers gave up their rights to the recordings (CC0 1.0, the text below). big-rusty-drums.zip holds a selection of them. They
were changed: microphones mixed together, cut to length with a fade, some tuned, encoded as AAC. What was done to each is in
scripts/sounds/build.py.

"""

def pack(description, samples, licence):
    OUT.mkdir(parents=True, exist_ok=True)
    target = OUT / 'big-rusty-drums.zip'
    files = [('sound-set.json', json.dumps(description, separators=(',', ':')).encode()), ('LICENCE.txt', licence.encode())]
    files += [(take['sample'], (samples / take['sample']).read_bytes()) for d in description['drums'].values() for layer in d['layers'] for take in layer['takes']]
    # Stored, not compressed: AAC does not get smaller. ZipInfo's own date is a fixed one, so the same samples give the same file.
    with zipfile.ZipFile(target, 'w', zipfile.ZIP_STORED) as archive:
        for name, content in files:
            archive.writestr(zipfile.ZipInfo(name), content)
    (OUT / 'big-rusty-drums-licence.txt').write_text(licence)
    size = target.stat().st_size
    print(len(files) - 2, 'samples,', size, 'bytes')
    if size >= MOST_BYTES:
        sys.exit(f'{target} is too large: {size} bytes, and it has to stay under {MOST_BYTES}')

if __name__ == '__main__':
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    work = pathlib.Path(sys.argv[1]).resolve()
    download(work / 'source')
    pack(build(work / 'source', work / 'samples'), work / 'samples', LICENCE + (work / 'source/LICENSE').read_text())
