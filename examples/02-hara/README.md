# 02 · حارة (Hara): "how was this made?"

32 s · 1080×1920 (9:16) · 30 fps · stereo, −14 LUFS · source: [`sims/hara/`](../../sims/hara/) · sound: [`sfx/cues/hara.py`](../../sfx/cues/hara.py)

A Hijazi alley at golden hour, built entirely in code with the `sims/` pipeline (three.js, captured frame by frame). A cartoon narrator walks up the alley and asks how it was made. The world turns to grey clay and sinks into a grid, code panels type themselves around him, and six layers rebuild the scene: world, colour, character, camera, light, finish. A review card ticks off the shots, catches one dark lantern and fixes it. The video ends on a comment bar typing the keyword «حارة».

Arabic voice-over (ElevenLabs, with character timestamps) and word-by-word Arabic captions synced to it.

## Prompt

The agent was shown a viral short in the "built in code, layer by layer" format, then asked for story ideas and picked one:

> عطني قصص وبختار نبي نفس فيد التغريدة
>
> 6

Option 6 was: "how was this made?", in our own Hijazi alley with our own character. The world, the character and the script are original, not a copy of the reference.

## Pipeline

```bash
python3 sims/hara/voice.py                 # cut the voice take into phrases, place them on timeline.json → words.json + vo.wav
python3 -m sfx sfx/cues/hara.py            # bed + cues + voice → out/sims/hara/mix.wav (−14 LUFS)
node sims/build.mjs hara
node sims/capture.mjs hara --size 1080x1920 --dpr 1 --fps 30 --crf 18 --out out/sims/hara/hara-silent.mp4
ffmpeg -y -i out/sims/hara/hara-silent.mp4 -i out/sims/hara/mix.wav -map 0:v -map 1:a -c:v copy -c:a aac -b:a 256k -movflags +faststart -shortest out/sims/hara/hara.mp4
```

Every beat lives in `sims/hara/timeline.json`: the layer times, the review, the comment bar and each voice phrase (its range in the take and where it lands). The picture, the captions and the sound all read that one file.

## Tricks worth stealing

- **One voice take, placed per phrase.** The voice is generated in one go for a natural read. `voice.py` cuts it at the word boundaries the TTS returns and drops each phrase on its beat, so the visuals get the time they need.
- **Clay mode.** Every material keeps its real colour and is lerped from a single clay grey. The colour layer is a wave front sweeping down the alley by z.
- **Pieces scale from y = 0.** Each building, palm and lantern wire is its own group, so "sink into the grid" and "rise back" are one scale per group, staggered by distance.
- **Frame 0 is the finished scene.** The "finish" state (warm grade, bloom, dust, grain) is on at the open, off for the rebuild and back on at layer 6, so the first frame works as the thumbnail.
