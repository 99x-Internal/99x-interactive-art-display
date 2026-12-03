# 99x Interactive Lobby Art — POC Plan

Dec 1, 2026 · @Kalana · Updated Dec 3, 2026 (all four phases built, see [Progress](#progress) and the [demo script](Demo%20script.md))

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
      MediaPipe: selfie segmentation (mask) + pose + hands (hands only when someone is close)
      + cheap frame-difference "motion energy"
  → features: mask texture, keypoints, hand positions,
              distance (from shoulder width), people count, clothing palette
  → state machine (attract → notice → mirror → play → portrait → exit)
  → gestures: tracked hands, wave → sparks, both hands up → word bloom
  → choreography: state → target shape (morphing), pull strength, flow speed (eased)
  → renderer @ 60 fps (WebGL): GPU particles in a curl-noise flow field,
      pulled into a target field (silhouette or 99x mark),
      drawn into a fading feedback buffer = thread trails
  → tapestry store (abstract strand data only: colours, energy, time spent, timestamp; on this device, today only)
      drawn as a woven band (2D canvas, screen-blended over the threads)
  → captions, ambient audio (Web Audio), theme packs (content.json)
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

1. ✅ **Skeleton:** camera, segmentation and pose, a debug overlay with landmarks, FPS and current state, plus fullscreen and the video-file input mode.
2. ✅ **Hero visual:** the thread particle system shaped by the silhouette mask, with the attract-mode drift.
3. ✅ **Interaction:** the state machine, hand and gesture effects, words blooming from `content.json`, and the clothing palette.
4. ✅ **Polish:** the tapestry and visitor counter, transitions, ambient audio, one theme pack, and a 2-minute demo script.

Phase 1 plus a rough version of phase 2 is already enough to show the idea to stakeholders.

## Progress

### Phase 1: skeleton (done)

- Webcam input with a camera picker, so a USB webcam can be chosen. Video-file input works by pressing V, dropping a file on the page, or opening `?video=<url>`.
- On-device MediaPipe selfie segmentation and pose for up to 4 people. The models and wasm are served locally (`npm install` fetches them), so the demo works offline.
- Motion energy is measured only inside the silhouette, so background movement doesn't count as the visitor moving.
- Distance is estimated from shoulder width as a fraction of frame height. The close threshold is tunable; about 0.2 corresponds to roughly 1.5 m from a laptop camera.
- The state machine implements attract, notice, mirror, play, portrait and exit, with hysteresis and timings. Each exit adds one to a visitor counter, ready for the tapestry.
- **Play is triggered by a wrist raised above the nose**, using the pose model. The dedicated hand model is still planned for phase 3.
- Debug tools:
  - D shows the HUD, FPS meter and overlay.
  - G opens the lil-gui tuning panel, and its values are saved in the browser.
  - F is fullscreen and M mirrors the image.

### Phase 2: hero visual (done)

- **Threads:** GPU particles (65k by default, adjustable from 16k to 1M) move through a curl-noise flow. Each frame they draw short segments into a buffer that fades, which leaves the trails. The page opens showing only the art.
- **Target field:** the silhouette or the 99x mark is turned into one small texture that holds three things:
  - the mask itself
  - a distance field that pulls each thread toward the nearest point of the shape
  - edge normals for containment
- **The edge is a wall, not a push.** Earlier versions pushed threads inward across a blurred band. That squeezed narrow shapes (torsos, legs, letter strokes) into single lines, and particle read-backs confirmed it. The fix is to cancel outward velocity only at the moment a thread is about to leave the shape.
- **Filling the figure:** while threads are being pulled into a shape, half of the threads that reach the end of their life are reborn directly inside it. The figure therefore fills evenly instead of only from the hands and head.
- **Choreography** (`src/choreography.ts`) sets how strongly threads are pulled to the target and how fast they flow in each state:

  | State | Pull to target | Flow speed |
  | --- | --- | --- |
  | Attract | None (free drift) | Normal |
  | Notice | Gentle (0.25), threads lean toward the visitor | Normal |
  | Mirror | Full | Normal |
  | Play | Full | Faster (1.6×) |
  | Portrait | Full | Slowed (0.35×), settles |
  | Exit | Released | Faster (1.4×) |

  - Changes ease in and out between states.
  - Attract mode gathers the threads into the 99x mark for about 9 s out of every 24 s.
  - The threads are released before they switch between the mark and a person, so they never snap from one shape to the other.

### Phase 3: interaction (done)

- **Hands:** MediaPipe HandLandmarker finds up to 4 hands. It's the most expensive model, so it only runs when someone is close (mirror, play or portrait). Palms are tracked across frames to get their velocity.
  - Threads near a palm are pushed aside and swept along with the hand's movement. Hands can pull threads out through the silhouette's edge.
- **Wave → sparks:** a wave is detected when a hand reverses direction twice within 1.2 s, with each swing covering at least 4% of the frame width. It throws threads outward from the hand, and they flash warm white.
- **Both hands up → a values word blooms:** both wrists above the nose for 0.4 s morphs the figure into the next word from `content.json` for 5 s, then it morphs back. There's a cooldown before the next word.
  - The renderer now blends two target shapes, so every change of shape (mark, person or word) is a smooth morph rather than a release-and-regather.
- **Raised hand → play:** play now triggers on any wrist above the shoulders (previously above the nose).
- **Clothing palette:**
  - Every 0.5 s, the torso of the nearest person (between shoulders and hips, inside the silhouette) is sampled from a 64×36 copy of the frame and grouped into its 3 main colours.
  - Each hue is kept but made vivid, so the threads glow.
  - Black, white and grey clothing has no usable hue, so it falls back to the mood palette.
  - Only those colour values are kept; no image data is stored.
  - When the visitor leaves, their strand keeps their colours as it dissolves.
- **Movement style:** energetic movement speeds up the flow (up to 1.8×) and makes threads inside the body flicker. Calm movement keeps it smooth.
- **Time of day:** the background and default palette blend between dawn, day, dusk and night keyframes. The panel can lock it to a specific hour for demos.
- **Content:** `public/content.json` holds the mark text and the values words. The values are Support, Own, Learn, Initiate and Discern.
- **Test buttons:** the tuning panel has **Test sparks** and **Test word bloom**, so the effects can be shown without a camera.

### Phase 4: polish (done)

- **Tapestry and visitor counter:**
  - When a visitor leaves, a strand is added with their thread colours, how energetic their movement was, and how long they stayed. Strands are kept in the browser's local storage for today only and reset each morning. Nothing else is stored.
  - The strands are drawn as a woven band along the bottom of the screen. Neighbouring strands sway in opposite directions so they keep crossing, which makes X's. Calm visitors give long gentle waves; energetic ones give tighter, wilder ones. Longer visits give bolder strands.
  - The band is at full strength when nobody's there and dims while someone is in front of the screen.
  - Attract mode now takes turns gathering into the 99x mark, **today's count** (with the caption "people woven in today"), and the theme greeting when a theme is on. This is the "data vignette" idea from Wonderwall.
- **Transitions:**
  - The art fades in when the page loads.
  - On exit, the released threads drift down into the tapestry while the new strand weaves in from where the visitor stood, with a brief glow. The visitor's colours are held through the exit so the strand gets them.
  - Captions fade in and out: "Step closer" while someone is far away, gesture hints for a close visitor, each shown until they've done it ("Wave hello" is on by default; "Raise both hands" is off by default and can be switched on in the panel), and "Woven in · N today" as they leave.
  - Theme and mood colours crossfade instead of snapping.
- **Ambient audio:** a generative pad in D major made with Web Audio (no samples, no new dependency). It's quiet and dark when idle, swells when someone is present, and brightens as they move. There are chimes for sparks, word blooms and new strands. Sound is **off by default**; **A** or the panel turns it on. Browsers need a click before sound can play, unless Chrome is started with `--autoplay-policy=no-user-gesture-required`.
- **Theme packs:** `content.json` holds themes with a date range, greeting, caption, background, palette and optional values. They switch on by date, or from the panel or `?theme=<id>`.
  - **Avurudu** (Apr 10–16): gold, red and green threads, with the threads gathering into "Avurudu" and the caption "Happy Sinhala & Tamil New Year from 99x".
  - **Year end** (Dec 20–Jan 2): a second example, with the threads gathering into "Thank you".
- **Demo script:** [Demo script.md](Demo%20script.md) has a setup checklist, a 2-minute walkthrough with talking points, fallbacks, and an optional theme finale.
- **Tested** in headless Chrome with the yoga photo as a fake camera: the vignette rotation and captions, a full visit (notice, play hints, word bloom, exit, strand weave-in, count from 6 to 7, exit caption), and the Avurudu theme. A full tapestry of 600 strands didn't change the frame time.

### Not yet verified

- All testing used still photos in headless Chrome with software rendering:
  - Verified: hands are found and the threads part in the right places, the clothing palette came out correct for a black-and-yellow top, and the word bloom morphs in and out.
  - Not verified: real waving, real raised hands, movement energy, and performance on the demo laptop with three models running.
  - Not verified: how the ambient audio actually sounds through the lobby speakers (it was only checked to start without errors), and how the captions read from across the room.
- The defaults (close threshold, motion threshold, hand radius and push, wave sensitivity) need tuning on site, using the panel.

### Not built yet

- Threads linking two or more people (collaboration).
- A shared tapestry across screens: today each browser keeps its own. A shared one would need a small backend.
