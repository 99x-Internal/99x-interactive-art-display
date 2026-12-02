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

## Hotkeys

| Key | Action |
| --- | --- |
| F | Fullscreen |
| D | Debug HUD + FPS meter |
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

## Code map

- `src/source.ts` — webcam / video-file input
- `src/vision.ts` — MediaPipe segmentation + pose, motion energy → `Features`
- `src/state.ts` — attract / notice / mirror / play / portrait / exit
- `src/debug.ts` — debug view (video, mask, landmarks)
- `src/config.ts` — tunable parameters
- `src/main.ts` — wiring, GUI, hotkeys, loops
