"""Sound for the stickman short. Every time comes from sims/stickman/timeline.json.

    python3 -m sfx sims/stickman/cues.py
"""

import random

from sfx.synth import blip, chime, click, envelope, impact, pad, pop, scratch, whoosh

TIMELINE = "sims/stickman/timeline.json"
OUT = "out/sims/stickman.wav"
TARGET_LUFS = -14.0

# D minor, open and dusty for 10,000 BC; a flat, lonely Bb for 2026.
ANCIENT = [73.42, 110.0, 146.83, 220.0, 293.66]
MODERN = [116.54, 174.61, 233.08, 293.66, 349.23]
SAD = [392.0, 369.99, 349.23, 329.63]


def score(mix, tl):
    s1, s2, fl, s3, s4, s5 = tl["s1"], tl["s2"], tl["flip"], tl["s3"], tl["s4"], tl["s5"]
    dur = tl["duration"]
    put = mix.put

    vol = envelope([(0, 0), (0.6, 1), (s4["ding"] - 0.05, 1), (s4["ding"], 0.3),
                    (s5["noSauce"], 0.3), (s5["noSauce"] + 0.4, 0.9), (dur - 0.5, 0.9), (dur, 0)])
    mix.put_stereo(0, *pad(dur, [(0, ANCIENT), (fl["end"], MODERN)], volume=vol), gain=0.03)

    # scene 1: the hunt
    put(0, whoosh(2.4, 300, 900, peak=0.5, q=0.4), 0.06, -0.3)
    t, k = 0.1, 0
    while t < s1["throw"] - 0.35:
        put(t, blip(95, dur=0.12, tau=0.04), 0.35, -0.4)
        put(t, click(700, dur=0.03), 0.08, -0.4)
        t += 0.286
    t = 0.05
    while t < s1["hit"]:
        put(t, blip(48, dur=0.3, tau=0.1), 0.45, 0.4)
        t += 0.45
    put(s1["throw"] - 0.3, whoosh(0.3, 400, 200, peak=0.6), 0.12)
    put(s1["throw"], whoosh(0.55, 700, 3200, peak=0.3), 0.25, 0.2)
    put(s1["hit"], pop(900, 300, dur=0.18), 0.35, 0.4)
    put(s1["hit"] + 0.35, impact(1.4), 0.6, 0.3)
    put(s1["cheer"] + 0.05, chime([587.33, 880.0, 1174.66], dur=1.4, tau=0.5), 0.14)
    for i, tt in enumerate([0, 0.14, 0.28]):
        put(s1["cheer"] + 0.2 + tt, blip([587.33, 698.46, 880.0][i], dur=0.25), 0.12)

    # scene 2: fire and the feast
    rnd = random.Random(4)
    t = s2["start"]
    while t < fl["end"]:
        put(t, click(rnd.uniform(1800, 4200), dur=0.02), rnd.uniform(0.04, 0.12), rnd.uniform(0.0, 0.6))
        t += rnd.uniform(0.05, 0.22)
    for b in s2["bites"]:
        put(b, scratch(0.18), 0.35)
        put(b, blip(160, dur=0.1, tau=0.03), 0.25)
        for c in range(4):
            put(b + 0.15 + c * 0.14, click(500 + 80 * c, dur=0.05), 0.12)

    # whip pan to 2026
    put(fl["start"] - 0.05, whoosh(fl["end"] - fl["start"] + 0.15, 300, 4500, peak=0.55, q=0.6), 0.3)
    put(fl["end"] - 0.02, pop(700, 1400, dur=0.12), 0.25)

    # scene 3: doom scroll, order
    t = s3["start"] + 0.2
    while t < s3["order"] - 0.1:
        put(t, click(3200, dur=0.02), 0.07, 0.3)
        t += 0.17
    put(s3["order"], pop(800, 1600), 0.3, 0.3)
    put(s3["order"] + 0.03, chime([880.0, 1318.5], dur=1.0, tau=0.35), 0.12, 0.3)

    # scene 4: the doorbell
    put(s4["ding"], chime([659.25, 1318.5], dur=1.0, tau=0.5), 0.55, 0.5)
    put(s4["ding"] + 0.45, chime([523.25, 1046.5], dur=1.4, tau=0.6), 0.55, 0.5)
    put(s4["ding"] + 0.02, pop(500, 1500, dur=0.2), 0.3, -0.2)
    put(s4["ding"] + 0.9, click(900, dur=0.05), 0.25, -0.6)
    put(s4["ding"] + 0.98, click(1300, dur=0.04), 0.15, -0.6)
    put(s4["drop"], whoosh(0.3, 1500, 300, peak=0.7), 0.2)
    put(s4["drop"] + 0.28, blip(70, dur=0.25, tau=0.08), 0.5)
    t = s4["drop"] + 0.35
    while t < s4["crawlEnd"]:
        put(t, scratch(0.14), 0.12, -0.2 + 0.3 * ((t - s4["drop"]) / 2.4))
        t += 0.35

    # scene 5: crack, snatch, slam, no sauce, collapse
    put(s5["crack"], whoosh(0.35, 250, 420, peak=0.3, q=4), 0.25, 0.5)
    put(s5["grab"] - 0.15, whoosh(0.2, 600, 5000, peak=0.5), 0.3, 0.4)
    put(s5["grab"] + 0.05, scratch(0.12), 0.3, 0.4)
    put(s5["slam"], blip(55, dur=0.6, tau=0.18), 0.9, 0.4)
    put(s5["slam"], click(250, dur=0.08), 0.5, 0.4)
    put(s5["peek"], scratch(0.4), 0.22)
    put(s5["peek"] + 0.35, chime([783.99, 1174.66], dur=0.8, tau=0.3), 0.12)
    put(s5["noSauce"], pop(600, 220, dur=0.25), 0.3)
    for i, f in enumerate(SAD):
        last = i == len(SAD) - 1
        put(s5["noSauce"] + 0.15 + i * 0.22, blip(f / 2, dur=1.4 if last else 0.3, tau=0.6 if last else 0.12), 0.3)
        put(s5["noSauce"] + 0.15 + i * 0.22, blip(f, dur=1.4 if last else 0.3, tau=0.6 if last else 0.12), 0.12)
    put(s5["collapse"], whoosh(0.35, 2000, 300, peak=0.7), 0.25)
    put(s5["collapse"] + 0.32, blip(60, dur=0.4, tau=0.1), 0.6)
    t = s5["collapse"] + 0.5
    while t < dur - 0.6:
        for j in range(3):
            put(t + j * 0.11, blip(520 - j * 40, dur=0.12, tau=0.05), 0.08, rnd.uniform(-0.3, 0.3))
        t += 0.6
