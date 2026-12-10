"""Sound for the "hara" sim: voice-over, a Hijaz-flavoured bed and one cue per
visual event. Every time comes from sims/hara/timeline.json.

    python3 sims/hara/voice.py          # places the voice-over first
    python3 -m sfx sfx/cues/hara.py
"""

import wave

from sfx.synth import SR, blip, chime, click, envelope, impact, pad, pop, riser, whoosh

TIMELINE = "sims/hara/timeline.json"
OUT = "out/sims/hara/mix.wav"
VOICE = "out/sims/hara/vo.wav"
TARGET_LUFS = -14.0

# D Hijaz: D Eb F# G A Bb C. Bed moves D → Gm → D, the drone stays on D.
D_CHORD = [73.42, 146.83, 220.0, 293.66, 369.99]
G_MIN = [73.42, 196.0, 233.08, 293.66, 392.0]
D_OPEN = [73.42, 146.83, 220.0, 293.66, 369.99, 440.0]
SCALE = [293.66, 311.13, 369.99, 392.0, 440.0, 466.16, 523.25, 587.33]
CODE_CHARS = [62, 52, 54]  # characters typed in each code panel
CODE_RATE = 42


def load_voice(path):
    with wave.open(path) as w:
        assert w.getframerate() == SR, "voice.py writes 48 kHz"
        ch = w.getnchannels()
        raw = w.readframes(w.getnframes())
    import array
    a = array.array("h", raw)
    left = [a[i] / 32768 for i in range(0, len(a), ch)]
    right = [a[i + ch - 1] / 32768 for i in range(0, len(a), ch)]
    return left, right


def score(mix, tl):
    dur = tl["duration"]
    L = {l["id"]: l["at"] for l in tl["layers"]}
    put = mix.put

    # bed: quiet under the voice, swells on the finish and the ending
    volume = envelope([
        (0, 0.6), (tl["gray"], 0.6), (tl["sink"] + 0.2, 0.15), (L["world"], 0.45),
        (L["finish"], 0.55), (L["finish"] + 0.8, 0.9), (tl["review"], 0.6), (dur - 1.0, 0.8), (dur, 0),
    ])
    mix.put_stereo(0, *pad(dur, [(0, D_CHORD), (L["world"], G_MIN), (L["finish"], D_OPEN)], volume=volume), gain=0.022)

    # opening: the scene breathes in
    put(0.0, whoosh(1.2, 300, 1600, peak=0.6), 0.08)

    # "it's code": the world drains and sinks into the grid
    put(tl["gray"], whoosh(0.6, 3000, 500, peak=0.3), 0.14)
    put(tl["sink"], impact(1.2), 0.32)

    # code panels type themselves
    for i, n in enumerate(CODE_CHARS):
        t0 = tl["code"] + i * 0.3
        put(t0, pop(700 + i * 160, 300 + i * 60), 0.2, [-0.4, 0.4, 0][i])
        start = t0 + 0.2
        mix.typing(start, min(tl["codeOut"], start + n / CODE_RATE), min(n, int((tl["codeOut"] - start) * CODE_RATE)), gain=(0.06, 0.1))
    put(tl["codeOut"], whoosh(0.35, 2400, 600, peak=0.4), 0.1)

    # the six layers: a badge pop each, plus what the layer does
    for i, l in enumerate(tl["layers"]):
        put(l["at"], pop(SCALE[i] * 2, SCALE[i]), 0.22, 0.4)
        put(l["at"] + 0.01, click(1800 + i * 200), 0.14, 0.4)
    put(L["world"], riser(0.9, f0=180, f1=1400), 0.12)
    for k in range(8):
        put(L["world"] + 0.15 + k * 0.1, blip(110 + k * 9, dur=0.25, tau=0.06), 0.1, -0.5 + k * 0.14)
    put(L["color"], whoosh(1.6, 600, 3400, peak=0.55, q=0.6), 0.12)
    put(L["color"] + 0.8, chime([587.33, 739.99, 880.0], dur=1.4, tau=0.5), 0.07)
    put(L["hero"] + 0.05, pop(400, 900, dur=0.22), 0.3)
    put(L["hero"] + 0.35, blip(880, dur=0.3), 0.1)
    put(L["camera"], whoosh(1.1, 400, 2600, peak=0.6), 0.16, -0.3)
    put(L["camera"] + 1.1, whoosh(1.3, 2600, 300, peak=0.4), 0.16, 0.3)
    for k in range(9):
        put(L["light"] + 0.3 + k * 0.08, blip(SCALE[k % len(SCALE)] * 2, dur=0.3, tau=0.08), 0.05, -0.6 + k * 0.15)
    put(L["finish"], chime([293.66, 440.0, 587.33, 739.99], dur=2.4, tau=0.9), 0.16)
    put(L["finish"], whoosh(1.4, 200, 1800, peak=0.7), 0.08)

    # review: one tick per row, the lantern row fails, then gets fixed
    put(tl["review"], pop(500, 260), 0.2, -0.3)
    for i in range(3):
        put(tl["review"] + 0.45 + i * 0.42, click(2200 + i * 150), 0.2, -0.3)
    put(tl["flag"], blip(311.13, dur=0.22, tau=0.06), 0.2, 0.3)
    put(tl["flag"] + 0.13, blip(233.08, dur=0.35, tau=0.1), 0.2, 0.3)
    put(tl["fix"], chime([880.0, 1174.66, 1479.98], dur=1.2, tau=0.4), 0.14, 0.3)
    put(tl["fix"], click(2600), 0.2, 0.3)
    put(tl["reviewOut"], whoosh(0.35, 2400, 600, peak=0.4), 0.08)

    # ending: comment bar, the keyword typed, send lights up
    put(tl["comment"], whoosh(0.45, 500, 2000, peak=0.6), 0.12)
    mix.typing(tl["comment"] + 0.5, tl["comment"] + 0.5 + 4 * 0.14, 4, gain=(0.14, 0.2))
    put(tl["comment"] + 0.5 + 4 * 0.14, pop(900, 1500), 0.2)

    vl, vr = load_voice(VOICE)
    mix.put_stereo(0, vl, vr, gain=1.0)
