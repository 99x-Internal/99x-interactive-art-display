# 99x Interactive Lobby Art — POC Plan

Dec 1, 2026 · @Kalana

The POC is a web page that turns a laptop webcam and a screen into a lobby art piece. It's modelled on Intel's Wonderwall and Uber's The Stream, but made personal to 99x.

## What the two references do

- **Intel's Wonderwall** is a permanent generative installation in the HQ lobby. Because it's generative, Intel can use it for "data vignettes" around topical events, such as a Pride takeover and the 50th anniversary ([source](https://www.informationisbeautifulawards.com/showcase/4263-the-wonderwall-digital-generative-content-installation-at-intel-hq)).
- **Uber's The Stream** turns Uber's activity into beams of moving light. They flow down from the upper floors, across the ceiling, and end at a large LED wall ([source](https://www.electrosonic.com/projects/the-stream-ubers-mission-bay-san-francisco-hq-lobby)). Visitors walk towards it, which triggers interactive panels, and what they see depends on where they stand ([source](https://mostyng.github.io/work/uber/)).

Both share three ideas worth copying:

1. They look beautiful even when nobody is around.
2. They react when someone shows up.
3. The visuals carry the company's story, so they aren't decoration only.

## Concept: "The Weave" (recommended)

The display is made of thousands of threads of light, and a visitor's body becomes woven out of them. When the visitor leaves, their thread joins a **tapestry that grows through the day**: everyone who passes adds a strand.

The "x" in 99x works as the visual motif, because threads crossing make an X. It gives a lobby a people-centric message without needing any words.

### Interaction states

This borrows The Stream's idea of zones.

| State | Trigger | What happens |
| --- | --- | --- |
| Attract | Nobody in frame | Threads drift slowly and sometimes gather into the 99x mark or a data vignette |
| Notice | Person far away (small in frame) | Threads lean toward where they're standing |
| Mirror | Person close | Their silhouette forms out of threads and follows their movement |
| Play | Hands detected | Hands pull threads aside. A wave sends out sparks. Raising both hands makes a word bloom |
| Portrait | Standing still for about 3 s | Their woven figure sets into a personal pattern |
| Exit | Person leaves | Their strand flows off and is woven into the tapestry, and the counter goes up |

### Personalization without identifying anyone

- The palette comes from the colours of their clothing.
- The thread style comes from how they move: calm movement gives smooth threads, energetic movement gives sparks.
- Two or more people get threads linking them, which shows collaboration.
- Time of day changes the mood.

### Content layer

The words that bloom can be 99x's values. Since the values are being refreshed, the installation could become a way to launch the new ones.

Add **theme packs** in the Wonderwall style, such as Avurudu, the company anniversary or year-end, so it stays fresh.

### Backup directions

- **Code Mirror:** the visitor's reflection is drawn in live code glyphs or commit messages. It's very "engineering company" but a bit less warm.
- **Values in Motion:** poses and gestures unlock values words. It's simpler, and it can be folded into The Weave as the Play state anyway.

## Tech setup for the POC

Everything runs in the browser and on the device. No camera frames are stored or sent anywhere, and there's no face recognition. That keeps privacy simple in a lobby, and it's a good point to make out loud in the demo.

### Pipeline

```
webcam (getUserMedia)
  → vision loop @ ~15–30 fps (requestVideoFrameCallback)
      MediaPipe: selfie segmentation (mask) + pose + hands
      + cheap frame-difference "motion energy"
  → features: mask texture, keypoints, hand positions,
              distance (from shoulder width), people count, clothing palette
  → state machine (attract → notice → mirror → play → portrait → exit)
  → renderer @ 60 fps (WebGL): GPU particles in a curl-noise flow field,
      attracted to the mask, drawn into a fading feedback buffer = thread trails
  → tapestry store (abstract strand data only: colours, energy, timestamp)
```

### Stack

- **Vite + TypeScript:** a single static page.
- **`@mediapipe/tasks-vision`:** ImageSegmenter (selfie), PoseLandmarker, and HandLandmarker or GestureRecognizer. Run segmentation at low resolution so it stays fast.
- **three.js + GPUComputationRenderer:** for the particle simulation. Expect tens of thousands of particles on a laptop's built-in GPU, and far more on a dedicated GPU.
- **lil-gui + stats.js:** live tuning panel and FPS meter, toggled with a hotkey. Very useful for tuning on demo day.
- **Tone.js (optional):** generative ambient sound that reacts to movement.
- **`content.json`:** values words, vignettes and theme packs, so content changes need no code.
- **Video-file input mode:** feed a recorded clip in place of the webcam. You can develop without standing up, and it's a backup if the camera fails during the demo.

### Running it

- The camera only works on `localhost` or over HTTPS.
- For the demo, run Chrome in `--kiosk` mode, mirror the video, and connect a TV over HDMI. A cheap USB webcam on top of the TV gives a better angle than the laptop's own camera.
- Hosting can be any static host. Azure Static Web Apps fits since the team already uses Azure.
- Laptop cameras have a narrow view, so plan for people standing roughly 1–2.5 m away, with even lighting on them.

### Moving to a real installation

The same web code can run on a mini PC with a dedicated GPU, a wide-angle or depth camera, and a large display or LED wall. The camera input is the only part that changes.

## Build phases

1. **Skeleton:** camera, segmentation and pose, a debug overlay with landmarks, FPS and current state, plus fullscreen and the video-file input mode.
2. **Hero visual:** the thread particle system shaped by the silhouette mask, with the attract-mode drift.
3. **Interaction:** the state machine, hand and gesture effects, words blooming from `content.json`, and the clothing palette.
4. **Polish:** the tapestry and visitor counter, transitions, ambient audio, one theme pack, and a 2-minute demo script.

Phase 1 plus a rough version of phase 2 is already enough to show the idea to stakeholders.
