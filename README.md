# The Weave — 99x interactive lobby art (POC)

See [the POC plan](docs/99x%20Interactive%20Lobby%20Art%20—%20POC%20Plan.md) for the concept.

Everything runs in the browser. Camera frames are never stored or sent anywhere, and there is no face recognition.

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

The tuning panel (G → Hands & gestures) has **Test sparks** and **Test word bloom** buttons for trying the effects without a camera.

## Content

Edit `public/content.json` to change the words without touching code: `mark` is the text the threads gather into when idle, `values` are the words that bloom (shown in order, looping). The current values are Support, Own, Learn, Initiate and Discern.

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

## Demo setup

```sh
npm run build && npm run preview
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --kiosk http://localhost:4173
```

Pick the USB webcam in the tuning panel (G → Source → Camera). Stand roughly 1–2.5 m away with even lighting, then tune **Close shoulder width** so the switch from notice to mirror happens where you want it.

## Hosting

Every push to `main` deploys to GitHub Pages via `.github/workflows/deploy.yml`: https://99x-internal.github.io/99x-interactive-art-display/ (Pages source must be set to **GitHub Actions** in the repo settings). Everything runs in the browser, so the hosted page only serves static files and no camera video leaves the visitor's machine. To update the values words, edit `public/content.json` and push.

## Code map

- `src/source.ts` — webcam / video-file input
- `src/vision.ts` — MediaPipe segmentation + pose, motion energy → `Features`
- `src/state.ts` — attract / notice / mirror / play / portrait / exit
- `src/gestures.ts` — hand tracking across frames, wave and both-hands-raised detection
- `src/choreography.ts` — maps the state to what the threads do (shape morphs, pull strength, flow speed, word blooms)
- `src/mood.ts` — time-of-day mood and turning clothing colours into thread colours
- `src/mapping.ts` — where the video sits on screen (cover fit, mirroring)
- `src/content.ts` — loads `public/content.json`
- `src/field.ts` — target fields (silhouette, the 99x mark, or a word): mask, distance field, edge normals
- `src/weave.ts` + `src/shaders/` — GPU thread simulation and trail rendering (three.js)
- `src/debug.ts` — debug overlay (video, mask, landmarks)
- `src/config.ts` — tunable parameters
- `src/main.ts` — wiring, GUI, hotkeys, loops
