// Copies the MediaPipe wasm runtime and downloads the model files into public/,
// so the app runs fully offline on demo day.
import { access, cp, mkdir, writeFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const wasmSrc = new URL('node_modules/@mediapipe/tasks-vision/wasm/', root);
const wasmDest = new URL('public/mediapipe/wasm/', root);
const modelsDir = new URL('public/models/', root);

const MODELS = {
  'selfie_segmenter.tflite':
    'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite',
  'pose_landmarker_lite.task':
    'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task',
  'hand_landmarker.task':
    'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/latest/hand_landmarker.task',
};

const exists = (url) => access(url).then(() => true, () => false);

await cp(wasmSrc, wasmDest, { recursive: true });
console.log('mediapipe wasm → public/mediapipe/wasm');

await mkdir(modelsDir, { recursive: true });
for (const [name, url] of Object.entries(MODELS)) {
  const dest = new URL(name, modelsDir);
  if (await exists(dest)) continue;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to download ${name}: ${res.status} ${res.statusText}`);
  await writeFile(dest, Buffer.from(await res.arrayBuffer()));
  console.log(`downloaded ${name}`);
}
