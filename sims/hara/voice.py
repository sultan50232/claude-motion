"""Places the voice-over phrases on the timeline.

Reads vo/take.mp3 + vo/take.json (ElevenLabs character alignment) and the
phrases in timeline.json, writes:
  words.json          every word with its start/end on the video timeline
  out/sims/hara/vo.wav the phrases cut from the take and placed at their beats

  python3 sims/hara/voice.py
"""
import json
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
OUT = os.path.join(ROOT, 'out', 'sims', 'hara')
SR = 48000
# shown instead of the spoken spelling
DISPLAY = {'كلود': 'Claude'}


def words(al):
    out, cur, s, e = [], '', 0.0, 0.0
    for c, a0, a1 in zip(al['characters'], al['character_start_times_seconds'], al['character_end_times_seconds']):
        if c.isspace():
            if cur:
                out.append((cur, s, e))
            cur = ''
            continue
        if not cur:
            s = a0
        cur += c
        e = a1
    if cur:
        out.append((cur, s, e))
    return out


def main():
    tl = json.load(open(os.path.join(HERE, 'timeline.json')))
    al = json.load(open(os.path.join(HERE, 'vo', 'take.json')))
    ws = words(al)
    placed = []
    for i, ph in enumerate(tl['phrases']):
        a, b = ph['src']
        hi = ph.get('hi', [])
        for w, s, e in ws:
            if s >= a - 0.02 and e <= b + 0.02:
                placed.append({
                    'w': DISPLAY.get(w, w),
                    't0': round(ph['at'] + s - a, 3),
                    't1': round(ph['at'] + e - a, 3),
                    'hi': '*' in hi or w in hi,
                    'p': i,
                })
    json.dump(placed, open(os.path.join(HERE, 'words.json'), 'w'), ensure_ascii=False, indent=1)

    os.makedirs(OUT, exist_ok=True)
    pad = 0.06
    parts, labels = [], []
    for i, ph in enumerate(tl['phrases']):
        a, b = ph['src']
        d = int(round((ph['at'] - pad) * 1000))
        parts.append(
            f"[0:a]atrim={max(0, a - pad):.3f}:{b + 0.12:.3f},asetpts=PTS-STARTPTS,"
            f"afade=t=in:d=0.03,afade=t=out:st={b + 0.12 - max(0, a - pad) - 0.06:.3f}:d=0.06,"
            f"adelay={d}|{d}[p{i}]")
        labels.append(f'[p{i}]')
    graph = ';'.join(parts) + ';' + ''.join(labels) + \
        f"amix=inputs={len(labels)}:normalize=0,apad,atrim=0:{tl['duration']}[out]"
    dst = os.path.join(OUT, 'vo.wav')
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', os.path.join(HERE, 'vo', 'take.mp3'),
                    '-filter_complex', graph, '-map', '[out]', '-ar', str(SR), '-ac', '2', dst], check=True)
    print(f'{len(placed)} words → words.json, voice → {os.path.relpath(dst, ROOT)}', file=sys.stderr)


if __name__ == '__main__':
    main()
