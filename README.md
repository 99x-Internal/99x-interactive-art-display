# The Weave — 99x interactive lobby art (POC)

## Overview

*A lobby wall made of light that weaves the people who walk past it.*

The Weave is a living tapestry for the 99x lobby. Tens of thousands of threads of light drift through a curl-noise current on the screen. When someone walks in, the threads notice: they lean toward the visitor, then gather into their silhouette, so the person is woven out of light and moves with them. When the visitor leaves, their thread doesn't disappear. It flows down and becomes one strand in a tapestry that grows through the day, a record of everyone who came through, kept without recording anyone.

The motif is the **x** in 99x: threads crossing make an X, and many people's threads crossing make the fabric.

https://github.com/user-attachments/assets/043a1486-4541-4cb7-82fe-cb85900609a8



### What it does

| When | The threads… |
| --- | --- |
| **Nobody's there** | drift in a slow flow field, then gather into the 99x mark, today's visitor count, or a seasonal greeting. |
| **Someone appears far away** | lean toward them. A caption invites them to step closer. |
| **They come close** | weave their silhouette, coloured by the visitor's clothing and shifting with the time of day. |
| **They move their hands** | part around their palms and get swept along. A wave throws sparks. |
| **They raise both hands** | morph their figure into one of the 99x values: Support, Own, Learn, Initiate, Discern. |
| **They stand still** | settle into a calm woven portrait. |
| **They leave** | flow down into the tapestry. A new strand in their colours weaves in: calm movement makes a long gentle wave, energetic movement a wild one. |

A generative ambient soundscape breathes with the room. It swells when someone arrives, brightens as they move, and chimes when sparks fly, words bloom and strands are woven in. Seasonal theme packs (Avurudu, year end) recolour the piece and add greetings, so the wall stays fresh.

### How it works

It's a single static web page. A webcam feeds on-device **MediaPipe** models (selfie segmentation, pose, hands). Their output is turned into a *target field*: a mask, a distance field and edge normals. The field steers a GPU particle simulation (**three.js** + `GPUComputationRenderer`), and the particles are drawn as line segments into a fading feedback buffer, which is what makes them look like threads. A small state machine and choreography layer decide what the threads are drawn toward and how they flow. All words, captions and themes live in `public/content.json`.

**Privacy:** everything runs in the browser. Camera frames are never stored or sent anywhere, and there is no face recognition. The only thing kept is each strand's colours and energy, on that device, for that day.

### Inspirations

- **[Intel's Wonderwall](https://www.informationisbeautifulawards.com/showcase/4263-the-wonderwall-digital-generative-content-installation-at-intel-hq):** a permanent generative installation in Intel's HQ lobby that takes on "data vignettes" for events. This is where The Weave gets its attract-mode vignettes and theme packs.
- **[Uber's The Stream](https://www.electrosonic.com/projects/the-stream-ubers-mission-bay-san-francisco-hq-lobby):** beams of light that carry Uber's activity across the lobby ceiling to an LED wall, with [interactive zones](https://mostyng.github.io/work/uber/) that respond as visitors approach. This is where The Weave gets its distance-based states.

From both: look beautiful when nobody's there, react when someone shows up, and carry the company's story rather than being decoration. The full concept and plan are in [the POC plan](docs/99x%20Interactive%20Lobby%20Art%20—%20POC%20Plan.md), and the walkthrough is in the [demo script](docs/Demo%20script.md).

## Run

```sh
npm install        # also copies the MediaPipe wasm and downloads models into public/
npm run dev        # http://localhost:5173
```

The camera only works on `localhost` or over HTTPS. If the models are missing, run `npm run setup-assets`.

To use a recording instead of the webcam, press **V**, drop a video file on the page, or open `/?video=/clips/demo.mp4` (files in `public/` are served from `/`).

## Interacting

- **Walk up:** the threads lean toward you, then weave your silhouette once you're close (about 1.5 m).
- **Move your hands:** threads part around your palms and get swept along.
- **Wave:** sparks burst from your hand.
- **Raise both hands above your head:** your figure morphs into a values word for a few seconds.
- **Stand still for about 3 s:** the figure settles.
- **Colours:** threads take colour from your clothing; with nobody there, the palette follows the time of day.
- **Walk away:** your threads flow down into the **tapestry** along the bottom of the screen, and your strand (your colours; calm or energetic depending on how you moved) weaves in. The tapestry grows through the day and starts fresh each morning.
- **Nobody there:** the threads drift, then take turns gathering into the 99x mark, today's visitor count, and the theme greeting (if a theme is on). Short captions guide visitors ("Step closer", "Hello"). The "Raise both hands" hint is off by default; switch it on in the panel (G → Content & theme).

The tuning panel (G) has **Test sparks** and **Test word bloom** (Hands & gestures) and **Add test strand** / **Clear tapestry** (Tapestry) for trying things without a camera.

### Sound

A generative ambient pad that swells when someone's there and brightens as they move, with chimes for sparks, word blooms and new strands. **Off by default**: turn it on with **A** or in the panel (G → Audio), which also has the volume. Browsers only start sound after a click or key press, so kiosk Chrome should be started with `--autoplay-policy=no-user-gesture-required` (see [Demo setup](#demo-setup)).

## Content

Edit `public/content.json` to change the words without touching code:

- `mark`: the text the threads gather into when idle.
- `values`: the words that bloom (shown in order, looping). Currently Support, Own, Learn, Initiate and Discern.
- `captions`: the guiding captions. `{n}` in `exit` is today's count. `waveHint` and `bloomHint` are shown to a close visitor until they've done that gesture; each can be switched on or off in the panel.
- `themes`: theme packs. Each has an `id`, a date range (`from`/`to` as `MM-DD`, may wrap over new year), a `greeting` the threads gather into, a `caption`, a `background` and a 3-colour `palette`, and optionally its own `values`. Included: **Avurudu** (Apr 10–16) and **Year end** (Dec 20–Jan 2).

Themes switch on automatically by date. To show one any day, pick it in the panel (G → Content & theme) or open `/?theme=avurudu` (`?theme=none` turns themes off).

## Hotkeys

The page opens showing only the art. Use these to bring up the tools:

| Key | Action |
| --- | --- |
| F | Fullscreen |
| D | Debug HUD, FPS meter and overlay (landmarks; video and mask can be switched on in the panel) |
| G | Tuning panel (values persist in this browser) |
| M | Mirror video |
| V | Load a video file |
| W | Switch back to webcam |
| A | Sound on/off |

## Demo setup

```sh
npm run build && npm run preview
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --kiosk --autoplay-policy=no-user-gesture-required http://localhost:4173
```

For the walkthrough, see the [2-minute demo script](docs/Demo%20script.md).

Pick the USB webcam in the tuning panel (G → Source → Camera). Stand roughly 1–2.5 m away with even lighting, then tune **Close shoulder width** so the switch from notice to mirror happens where you want it.

## Hosting

Every push to `main` deploys to GitHub Pages via `.github/workflows/deploy.yml`: https://99x-internal.github.io/99x-interactive-art-display/ (Pages source must be set to **GitHub Actions** in the repo settings). Everything runs in the browser, so the hosted page only serves static files and no camera video leaves the visitor's machine. The tapestry is kept in each browser's local storage, so every screen has its own. To update the values words, edit `public/content.json` and push.

## Code map

- `src/source.ts` — webcam / video-file input
- `src/vision.ts` — MediaPipe segmentation + pose, motion energy → `Features`
- `src/state.ts` — attract / notice / mirror / play / portrait / exit
- `src/gestures.ts` — hand tracking across frames, wave and both-hands-raised detection
- `src/choreography.ts` — maps the state to what the threads do (shape morphs, pull strength, flow speed, word blooms, attract vignettes, exit drift)
- `src/mood.ts` — time-of-day mood and turning clothing colours into thread colours
- `src/mapping.ts` — where the video sits on screen (cover fit, mirroring)
- `src/content.ts` — loads `public/content.json` (values, captions, theme packs) and picks the active theme
- `src/tapestry.ts` — today's strands (stored on this device) and the woven band they're drawn into
- `src/audio.ts` — generative ambient sound (Web Audio)
- `src/field.ts` — target fields (silhouette, or text: the mark, a word, the count): mask, distance field, edge normals
- `src/weave.ts` + `src/shaders/` — GPU thread simulation and trail rendering (three.js)
- `src/debug.ts` — debug overlay (video, mask, landmarks)
- `src/config.ts` — tunable parameters
- `src/main.ts` — wiring, GUI, hotkeys, loops
