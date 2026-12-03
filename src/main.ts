import GUI from 'lil-gui';
import Stats from 'stats.js';
import { Choreography, type FieldKey } from './choreography';
import { config, defaults, loadConfig, saveConfig } from './config';
import { loadContent, type Content } from './content';
import { DebugView, stateColor } from './debug';
import { Field, createTextField } from './field';
import { Gestures, type GestureEvent } from './gestures';
import { VideoMapping } from './mapping';
import { currentHour, lerpRgb, moodAt, vividPalette } from './mood';
import { VideoSource } from './source';
import { StateMachine, type State } from './state';
import { Vision, emptyFeatures, type Features, type Rgb } from './vision';
import { MAX_HANDS, Weave, type HandForce } from './weave';

const weaveCanvas = document.querySelector<HTMLCanvasElement>('#weave')!;
const debugCanvas = document.querySelector<HTMLCanvasElement>('#debug')!;
const hud = document.querySelector<HTMLDivElement>('#hud')!;
const message = document.querySelector<HTMLDivElement>('#message')!;
const fileInput = document.querySelector<HTMLInputElement>('#file-input')!;

loadConfig();

const source = new VideoSource();
const debugView = new DebugView(debugCanvas);
const machine = new StateMachine();
const choreography = new Choreography();
const gestures = new Gestures();
const mapping = new VideoMapping();
const personField = new Field(192, 192);
const textFields = new Map<string, Field>();
let textFieldAspect = 0;
let content: Content = { mark: '99x', values: [] };
let wordIndex = 0;
let lastGesture = '';
let weave: Weave | null = null;
try {
  weave = new Weave(weaveCanvas);
} catch (err) {
  console.error(err);
  message.textContent = 'WebGL threads unavailable on this machine.\nShowing the debug view only.';
}
let features: Features = emptyFeatures();
let vision: Vision | null = null;
let visionFps = 0;

// --- Debug UI -------------------------------------------------------------

const stats = new Stats();
stats.dom.style.cssText = 'position:fixed;top:0;left:0;z-index:10';
document.body.appendChild(stats.dom);

const gui = new GUI({ title: 'The Weave · tuning' });
const sourceFolder = gui.addFolder('Source');
const cameraOptions: Record<string, string> = { Default: '' };
const sourceParams = {
  camera: '',
  loadVideo: () => fileInput.click(),
  useWebcam: () => startWebcam(sourceParams.camera || undefined),
};
const cameraCtrl = sourceFolder.add(sourceParams, 'camera', cameraOptions).name('Camera');
cameraCtrl.onChange((id: string) => startWebcam(id || undefined));
sourceFolder.add(sourceParams, 'useWebcam').name('Use webcam');
sourceFolder.add(sourceParams, 'loadVideo').name('Load video file…');
sourceFolder.add(config, 'mirror').name('Mirror (M)');

const visionFolder = gui.addFolder('Vision');
visionFolder.add(config, 'visionFps', 5, 60, 1).name('Target FPS');

const threadsFolder = gui.addFolder('Threads');
const particleOptions = { '16k': 128, '65k': 256, '147k': 384, '262k': 512, '1M': 1024 };
threadsFolder
  .add(config, 'particleTextureSize', particleOptions)
  .name('Particles')
  .onChange((size: number) => weave?.setParticleTextureSize(size));
threadsFolder.add(config, 'flowSpeed', 0, 0.3, 0.005).name('Flow speed');
threadsFolder.add(config, 'flowScale', 0.2, 6, 0.1).name('Flow scale');
threadsFolder.add(config, 'flowEvolve', 0, 0.5, 0.01).name('Flow evolve');
threadsFolder.add(config, 'pull', 0, 2, 0.05).name('Pull to target');
threadsFolder.add(config, 'reach', 0.02, 1, 0.01).name('Pull reach');
threadsFolder.add(config, 'edge', 0, 1, 0.05).name('Edge hold');
threadsFolder.add(config, 'insideFlow', 0, 2, 0.05).name('Flow inside body');
threadsFolder.add(config, 'spawnInside', 0, 1, 0.05).name('Spawn inside body');
threadsFolder.add(config, 'response', 0.2, 10, 0.1).name('Response');
threadsFolder.add(config, 'lifeMin', 0.5, 20, 0.5).name('Life min (s)');
threadsFolder.add(config, 'lifeMax', 0.5, 30, 0.5).name('Life max (s)');
threadsFolder.add(config, 'trailSeconds', 0.05, 3, 0.05).name('Trail length (s)');
threadsFolder.add(config, 'threadAlpha', 0.005, 0.5, 0.005).name('Thread brightness');
threadsFolder.add(config, 'bodyBoost', 1, 8, 0.1).name('Body brightness');
threadsFolder.add(config, 'exposure', 0.2, 5, 0.1).name('Exposure');
threadsFolder.add(config, 'maxPixelRatio', 0.5, 3, 0.25).name('Max pixel ratio');

const handsFolder = gui.addFolder('Hands & gestures');
handsFolder.add(config, 'handRadius', 0.02, 0.5, 0.01).name('Hand radius');
handsFolder.add(config, 'handPush', 0, 3, 0.05).name('Hand push');
handsFolder.add(config, 'handSweep', 0, 3, 0.05).name('Hand sweep');
handsFolder.add(config, 'sparkRadius', 0.05, 1, 0.01).name('Spark radius');
handsFolder.add(config, 'sparkForce', 0, 20, 0.5).name('Spark force');
handsFolder.add(config, 'bloomSec', 1, 15, 0.5).name('Word stays (s)');
handsFolder.add(config, 'bloomCooldownSec', 0, 20, 0.5).name('Word cooldown (s)');
handsFolder.add({ sparks: () => handleGesture({ type: 'wave', hand: null }, performance.now()) }, 'sparks').name('Test sparks');
handsFolder.add({ bloom: () => handleGesture({ type: 'bloom' }, performance.now(), true) }, 'bloom').name('Test word bloom');

const colourFolder = gui.addFolder('Colour');
colourFolder.add(config, 'clothingPalette').name('From clothing');
colourFolder.add(config, 'moodHour', -1, 24, 0.25).name('Mood hour (-1 = clock)');

const attractFolder = gui.addFolder('Attract mode');
attractFolder.add(config, 'gatherEverySec', 5, 120, 1).name('99x mark every (s)');
attractFolder.add(config, 'gatherForSec', 1, 60, 1).name('99x mark for (s)');

const debugFolder = gui.addFolder('Debug overlay');
debugFolder.add(config, 'showVideo').name('Video');
debugFolder.add(config, 'showMask').name('Mask');
debugFolder.add(config, 'showLandmarks').name('Landmarks');

const stateFolder = gui.addFolder('State machine');
stateFolder.add(config, 'closeShoulderWidth', 0.05, 0.6, 0.01).name('Close shoulder width');
stateFolder.add(config, 'presenceEnterMs', 0, 2000, 50).name('Enter after (ms)');
stateFolder.add(config, 'presenceExitMs', 200, 5000, 100).name('Leave after (ms)');
stateFolder.add(config, 'exitDurationMs', 500, 10000, 100).name('Exit duration (ms)');
stateFolder.add(config, 'stillMotion', 0, 0.05, 0.001).name('Still below motion');
stateFolder.add(config, 'portraitStillMs', 500, 10000, 100).name('Portrait after (ms)');

function resetConfig() {
  const particlesChanged = config.particleTextureSize !== defaults.particleTextureSize;
  Object.assign(config, defaults);
  gui.controllersRecursive().forEach((c) => c.updateDisplay());
  if (particlesChanged) weave?.setParticleTextureSize(config.particleTextureSize);
  saveConfig();
}
gui.add({ reset: resetConfig }, 'reset').name('Reset to defaults');
gui.onFinishChange(saveConfig);

function setDebugVisible(visible: boolean) {
  hud.hidden = !visible;
  stats.dom.style.display = visible ? '' : 'none';
  if (!visible) debugView.clear();
}
// Start clean: the art only. D shows the HUD and overlay, G the tuning panel.
setDebugVisible(false);
gui.hide();

async function refreshCameraList() {
  const cameras = await VideoSource.listCameras();
  for (const key of Object.keys(cameraOptions)) if (key !== 'Default') delete cameraOptions[key];
  cameras.forEach((cam, i) => (cameraOptions[cam.label || `Camera ${i + 1}`] = cam.deviceId));
  cameraCtrl.options(cameraOptions).onChange((id: string) => startWebcam(id || undefined));
}

// --- Sources --------------------------------------------------------------

async function startWebcam(deviceId?: string) {
  try {
    await source.useWebcam(deviceId);
    message.textContent = '';
    await refreshCameraList();
  } catch (err) {
    console.error(err);
    message.textContent =
      'Camera unavailable.\nAllow camera access, or press V / drop a video file to use a recording instead.';
  }
}

async function startFile(file: File | string) {
  try {
    await source.useFile(file);
    message.textContent = '';
  } catch (err) {
    console.error(err);
    message.textContent = `Could not play ${typeof file === 'string' ? file : file.name}.`;
  }
}

fileInput.addEventListener('change', () => {
  const file = fileInput.files?.[0];
  if (file) startFile(file);
  fileInput.value = '';
});

window.addEventListener('dragover', (e) => {
  e.preventDefault();
  document.body.classList.add('dragging');
});
window.addEventListener('dragleave', () => document.body.classList.remove('dragging'));
window.addEventListener('drop', (e) => {
  e.preventDefault();
  document.body.classList.remove('dragging');
  const file = e.dataTransfer?.files[0];
  if (file?.type.startsWith('video/')) startFile(file);
});

// --- Hotkeys --------------------------------------------------------------

window.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement || e.metaKey || e.ctrlKey || e.altKey) return;
  switch (e.key.toLowerCase()) {
    case 'f':
      if (document.fullscreenElement) document.exitFullscreen();
      else document.documentElement.requestFullscreen();
      break;
    case 'd':
      setDebugVisible(hud.hidden !== false);
      break;
    case 'g':
      gui.show(gui._hidden);
      break;
    case 'm':
      config.mirror = !config.mirror;
      gui.controllersRecursive().forEach((c) => c.updateDisplay());
      saveConfig();
      break;
    case 'v':
      fileInput.click();
      break;
    case 'w':
      startWebcam(sourceParams.camera || undefined);
      break;
  }
});

// --- Loops ----------------------------------------------------------------

/** Vision runs per decoded video frame, throttled to the target FPS. */
function startVisionLoop(v: Vision) {
  const video = source.video;
  let lastRun = 0;
  let frames = 0;
  let fpsWindowStart = performance.now();

  const hasRvfc = 'requestVideoFrameCallback' in video;
  let pending: number | null = null;

  const schedule = () => {
    if (!hasRvfc) {
      requestAnimationFrame(tick);
      return;
    }
    if (pending !== null) video.cancelVideoFrameCallback(pending);
    pending = video.requestVideoFrameCallback(tick);
  };

  const tick = () => {
    pending = null;
    const now = performance.now();
    if (source.ready && now - lastRun >= 1000 / config.visionFps - 2) {
      lastRun = now;
      try {
        features = v.process(video, now, CLOSE.has(machine.state));
        machine.update(features, now);
        if (features.mask) personField.setMask(features.mask.data, features.mask.width, features.mask.height);
        for (const event of gestures.update(features, now)) handleGesture(event, now);
      } catch (err) {
        console.error('vision frame failed', err);
      }
      frames++;
    }
    if (now - fpsWindowStart >= 1000) {
      visionFps = (frames * 1000) / (now - fpsWindowStart);
      frames = 0;
      fpsWindowStart = now;
    }
    schedule();
  };

  // rVFC callbacks only fire while frames are presented; re-arm when a new source starts playing.
  if (hasRvfc) video.addEventListener('playing', schedule);
  schedule();
}

const CLOSE: ReadonlySet<State> = new Set(['mirror', 'play', 'portrait']);
const ENGAGED: ReadonlySet<State> = new Set(['notice', 'mirror', 'play', 'portrait']);

/** `hand: null` (from the test button) means the centre of the screen. `force` skips the closeness check. */
function handleGesture(event: GestureEvent | { type: 'wave'; hand: null }, now: number, force = false) {
  if (event.type === 'wave') {
    const [x, y] = event.hand ? mapping.toWorld(event.hand.x, event.hand.y) : [mapping.aspect / 2, 0.5];
    weave?.sparks(x, y);
    lastGesture = 'wave → sparks';
  } else if (force || CLOSE.has(machine.state)) {
    if (!content.values.length) return;
    const word = content.values[wordIndex++ % content.values.length];
    choreography.bloom(word, now);
    lastGesture = `both hands up → "${word}"`;
  }
}

let lastFrame = performance.now();
const palette: [Rgb, Rgb, Rgb] = [...moodAt(12).palette];
const smoothedHands = new Map<number, { x: number; y: number }>();

function render() {
  stats.begin();
  const now = performance.now();
  const dt = (now - lastFrame) / 1000;
  lastFrame = now;

  // Keep exit → attract timing moving even when no new frames arrive (e.g. paused video).
  if (!source.ready) machine.update(emptyFeatures(), now);

  if (weave) {
    const { clientWidth: w, clientHeight: h } = weaveCanvas;
    const video = source.video;
    if (video.videoWidth) {
      mapping.update(video.videoWidth, video.videoHeight, w, h, config.mirror);
      personField.fitVideo(mapping);
    }
    const scene = choreography.update(machine.state, machine.enteredAt, now, dt, features.motionEnergy);
    const mood = moodAt(config.moodHour >= 0 ? config.moodHour : currentHour());
    updatePalette(mood.palette, dt);

    weave.render(dt, {
      fieldA: fieldFor(scene.from, w / h),
      fieldB: fieldFor(scene.to, w / h),
      mix: scene.mix,
      attract: scene.attract,
      flow: scene.flow,
      sparkle: scene.sparkle,
      hands: handForces(dt),
      palette,
      background: mood.background,
    });
  }

  if (!hud.hidden) {
    debugView.draw(source.video, features, machine.state);
    updateHud();
  }
  stats.end();
  requestAnimationFrame(render);
}

/** Ease the thread colours toward the visitor's clothing palette while they're engaged, else the time-of-day mood. */
function updatePalette(moodPalette: [Rgb, Rgb, Rgb], dt: number) {
  let target = moodPalette;
  if (ENGAGED.has(machine.state) && config.clothingPalette && features.palette) {
    target = vividPalette(features.palette, moodPalette);
  } else if (machine.state === 'exit') {
    return; // the leaving visitor's strand keeps their colours
  }
  const k = 1 - Math.exp(-1.5 * dt);
  for (let i = 0; i < 3; i++) palette[i] = lerpRgb(palette[i], target[i], k);
}

/** Tracked hands in world space, smoothed between vision frames. */
function handForces(dt: number): HandForce[] {
  const k = 1 - Math.exp(-15 * dt);
  const live = new Set<number>();
  const out: HandForce[] = [];
  for (const hand of gestures.hands.slice(0, MAX_HANDS)) {
    live.add(hand.id);
    const s = smoothedHands.get(hand.id) ?? { x: hand.x, y: hand.y };
    s.x += (hand.x - s.x) * k;
    s.y += (hand.y - s.y) * k;
    smoothedHands.set(hand.id, s);
    const [x, y] = mapping.toWorld(s.x, s.y);
    const [vx, vy] = mapping.velocityToWorld(hand.vx, hand.vy);
    out.push({ x, y, vx, vy });
  }
  for (const id of smoothedHands.keys()) if (!live.has(id)) smoothedHands.delete(id);
  return out;
}

/** The silhouette, or a text field (the mark or a word), rebuilt when the screen's aspect ratio changes. */
function fieldFor(key: FieldKey, aspect: number): Field {
  if (key === 'person') return personField;
  if (Math.abs(textFieldAspect - aspect) / aspect > 0.02) {
    textFields.forEach((f) => f.dispose());
    textFields.clear();
    textFieldAspect = aspect;
  }
  let field = textFields.get(key);
  if (!field) {
    field = createTextField(aspect, key === 'mark' ? content.mark : key.slice('word:'.length));
    textFields.set(key, field);
  }
  return field;
}

function swatch([r, g, b]: Rgb) {
  return `<span style="color:rgb(${[r, g, b].map((c) => Math.round(c * 255)).join(',')})">■</span>`;
}

function updateHud() {
  const now = performance.now();
  const stateMs = now - machine.enteredAt;
  hud.innerHTML =
    `<span class="state" style="color:${stateColor(machine.state)}">${machine.state}</span>` +
    `  ${(stateMs / 1000).toFixed(1)}s\n` +
    `people     ${features.peopleCount}\n` +
    `shoulders  ${features.shoulderWidth.toFixed(3)}  (close ≥ ${config.closeShoulderWidth.toFixed(2)})\n` +
    `motion     ${features.motionEnergy.toFixed(4)}  (still < ${config.stillMotion.toFixed(3)})\n` +
    `hands      ${features.hands.length} tracked · raised ${features.handsRaised ? 'yes' : 'no'}` +
    ` · both up ${features.bothHandsRaised ? 'yes' : 'no'}\n` +
    `gesture    ${escapeHtml(lastGesture || '–')}\n` +
    `threads    ${weave ? threadsSummary() : 'off'}\n` +
    `colours    ${palette.map(swatch).join(' ')}  ${features.palette && config.clothingPalette ? 'clothing' : 'mood'}` +
    ` · hour ${(config.moodHour >= 0 ? config.moodHour : currentHour()).toFixed(1)}\n` +
    `visitors   ${machine.visitors}\n` +
    `vision     ${visionFps.toFixed(1)} fps${vision ? '' : ' (loading)'}\n` +
    `source     ${escapeHtml(source.kind ?? 'none')}: ${escapeHtml(source.label)}\n` +
    `keys       F fullscreen · D debug · G tuning · M mirror · V video · W webcam`;
}

function threadsSummary() {
  const s = choreography.scene;
  const shape = s.mix > 0.99 ? s.to : `${s.from} → ${s.to}`;
  return (
    `${escapeHtml(shape)} · attract ${s.attract.toFixed(2)} · flow ${s.flow.toFixed(2)}` +
    ` · ${(weave!.particleCount / 1000).toFixed(0)}k`
  );
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

// --- Boot -----------------------------------------------------------------

async function boot() {
  requestAnimationFrame(render);
  message.textContent = 'Loading vision models…';

  loadContent().then((c) => {
    content = c;
    textFields.forEach((f) => f.dispose());
    textFields.clear();
  });

  const videoParam = new URLSearchParams(location.search).get('video');
  const sourceReady = videoParam ? startFile(videoParam) : startWebcam();

  try {
    vision = await Vision.create();
  } catch (err) {
    console.error(err);
    message.textContent = 'Could not load the vision models.\nRun `npm run setup-assets` and reload.';
    return;
  }
  await sourceReady;
  if (message.textContent === 'Loading vision models…') message.textContent = '';
  startVisionLoop(vision);
}

boot();
