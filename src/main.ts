import GUI from 'lil-gui';
import Stats from 'stats.js';
import { Ambient } from './audio';
import { Choreography, ENERGY_FULL, type FieldKey } from './choreography';
import { config, defaults, loadConfig, saveConfig } from './config';
import { FALLBACK_CONTENT, activeTheme, loadContent, type Content, type Theme } from './content';
import { DebugView, stateColor } from './debug';
import { Field, createTextField } from './field';
import { Gestures, type GestureEvent } from './gestures';
import { VideoMapping } from './mapping';
import { currentHour, lerpRgb, moodAt, vividPalette } from './mood';
import { VideoSource } from './source';
import { StateMachine, type State } from './state';
import { Tapestry } from './tapestry';
import { Vision, emptyFeatures, type Features, type Rgb } from './vision';
import { MAX_HANDS, Weave, type HandForce } from './weave';

const weaveCanvas = document.querySelector<HTMLCanvasElement>('#weave')!;
const debugCanvas = document.querySelector<HTMLCanvasElement>('#debug')!;
const tapestryCanvas = document.querySelector<HTMLCanvasElement>('#tapestry')!;
const caption = document.querySelector<HTMLDivElement>('#caption')!;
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
const tapestry = new Tapestry(tapestryCanvas);
const ambient = new Ambient();
let content: Content = FALLBACK_CONTENT;
/** ?theme=<id|auto|none> overrides the panel setting for this page load. */
const themeParam = new URLSearchParams(location.search).get('theme');
let theme: Theme | null = null;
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
attractFolder.add(config, 'gatherEverySec', 5, 120, 1).name('Gather every (s)');
attractFolder.add(config, 'gatherForSec', 1, 60, 1).name('Gather for (s)');

const contentFolder = gui.addFolder('Content & theme');
const themeOptions: Record<string, string> = { 'Auto (by date)': 'auto', None: 'none' };
const themeCtrl = contentFolder.add(config, 'theme', themeOptions).name('Theme');
contentFolder.add(config, 'captions').name('Captions');
contentFolder.add(config, 'waveHint').name('Hint: wave');
contentFolder.add(config, 'bloomHint').name('Hint: raise both hands');

const tapestryFolder = gui.addFolder('Tapestry');
tapestryFolder.add(config, 'tapestry').name('Show tapestry');
tapestryFolder.add({ add: () => addTestStrand() }, 'add').name('Add test strand');
tapestryFolder.add({ clear: () => confirm('Clear today’s tapestry?') && tapestry.clear() }, 'clear').name('Clear tapestry');

const audioFolder = gui.addFolder('Audio');
audioFolder.add(config, 'audio').name('Sound (A)').onChange((on: boolean) => on && ambient.start());
audioFolder.add(config, 'volume', 0, 1, 0.05).name('Volume');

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
    case 'a':
      config.audio = !config.audio;
      if (config.audio) ambient.start();
      gui.controllersRecursive().forEach((c) => c.updateDisplay());
      saveConfig();
      break;
  }
});

// Browsers only start sound after a user gesture; kiosk Chrome can skip this with --autoplay-policy=no-user-gesture-required.
for (const type of ['pointerdown', 'keydown'] as const) {
  window.addEventListener(type, () => config.audio && ambient.start());
}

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
    ambient.sparks();
    if (visit) visit.waved = true;
    lastGesture = 'wave → sparks';
  } else if (force || CLOSE.has(machine.state)) {
    const values = currentValues();
    if (!values.length) return;
    const word = values[wordIndex++ % values.length];
    choreography.bloom(word, now);
    ambient.bloom();
    if (visit) visit.bloomed = true;
    lastGesture = `both hands up → "${word}"`;
  }
}

function currentValues() {
  return theme?.values ?? content.values;
}

// --- Visits and the tapestry -----------------------------------------------

interface Visit {
  start: number;
  energySum: number;
  samples: number;
  /** Where they stood, 0..1 across the screen: their strand weaves out from there. */
  x: number;
  waved: boolean;
  bloomed: boolean;
}
let visit: Visit | null = null;
/** When the last strand was woven in, so the exit caption can linger. */
let wovenAt = -Infinity;

/** Follow each visitor from arrival to exit, then weave their strand into the tapestry. */
function trackVisit(now: number) {
  if (ENGAGED.has(machine.state)) {
    visit ??= { start: now, energySum: 0, samples: 0, x: 0.5, waved: false, bloomed: false };
    visit.energySum += Math.min(1, features.motionEnergy / ENERGY_FULL);
    visit.samples++;
    visit.x = personScreenX() ?? visit.x;
  } else if (visit) {
    const energy = visit.samples ? visit.energySum / visit.samples : 0;
    tapestry.add(palette, energy, (now - visit.start) / 1000, visit.x);
    wovenAt = now;
    ambient.wovenIn();
    pruneTextFields();
    visit = null;
  }
}

function addTestStrand() {
  const p = moodAt(Math.random() * 24).palette;
  tapestry.add(p, Math.random(), 3 + Math.random() * 40, Math.random());
  ambient.wovenIn();
  pruneTextFields();
}

/** Screen x (0..1) of the nearest person: the midpoint of the widest pair of shoulders. */
function personScreenX(): number | null {
  let best: number | null = null;
  let bestWidth = 0;
  for (const pose of features.poses) {
    const [l, r] = [pose[11], pose[12]];
    if (!l || !r) continue;
    const width = Math.abs(l.x - r.x);
    if (width > bestWidth) {
      bestWidth = width;
      best = (l.x + r.x) / 2;
    }
  }
  if (best === null || !mapping.aspect) return null;
  return mapping.toWorld(best, 0.5)[0] / mapping.aspect;
}

/** Attract mode takes turns between the mark, today's count and the theme greeting. */
function updateVignettes() {
  const vignettes: FieldKey[] = ['mark'];
  if (tapestry.count > 0) vignettes.push(countKey());
  if (theme?.greeting) vignettes.push(`text:${theme.greeting}`);
  choreography.vignettes = vignettes;
}

function countKey(): FieldKey {
  return `text:${tapestry.count}`;
}

/** Drop cached text fields nothing uses any more (old counts), so they don't pile up through the day. */
function pruneTextFields() {
  const keep = new Set<string>([choreography.scene.from, choreography.scene.to, countKey()]);
  if (theme?.greeting) keep.add(`text:${theme.greeting}`);
  for (const [key, field] of textFields) {
    if (key.startsWith('text:') && /^\d+$/.test(key.slice(5)) && !keep.has(key)) {
      field.dispose();
      textFields.delete(key);
    }
  }
}

// --- Captions -------------------------------------------------------------

const EXIT_CAPTION_MS = 5000;
let captionText = '';
let captionTimer = 0;

/** Cross-fade the caption: fade the old one out, then the new one in. */
function setCaption(text: string) {
  if (text === captionText) return;
  captionText = text;
  clearTimeout(captionTimer);
  caption.classList.remove('show');
  captionTimer = window.setTimeout(
    () => {
      caption.textContent = text;
      if (text) caption.classList.add('show');
    },
    caption.classList.contains('was-shown') ? 700 : 0,
  );
  caption.classList.toggle('was-shown', text !== '');
}

function captionFor(now: number): string {
  if (!config.captions) return '';
  const c = content.captions;
  const inState = now - machine.enteredAt;
  switch (machine.state) {
    case 'attract': {
      if (now - wovenAt < EXIT_CAPTION_MS) return c.exit.replace('{n}', String(tapestry.count));
      const g = choreography.gathering;
      if (g && g === countKey()) return tapestry.count === 1 ? c.countOne : c.count;
      if (g && theme?.greeting && g === `text:${theme.greeting}`) return theme.caption;
      return '';
    }
    case 'notice':
      return inState > 1500 ? c.notice : '';
    case 'mirror':
    case 'play': {
      // Gentle hints, each until they've done that gesture.
      if (!visit || choreography.blooming) return '';
      const hints: string[] = [];
      if (config.waveHint && !visit.waved) hints.push(c.waveHint);
      if (config.bloomHint && !visit.bloomed) hints.push(c.bloomHint);
      const since = now - visit.start;
      return hints.length && since > 4000 ? hints[Math.floor((since - 4000) / 6000) % hints.length] : '';
    }
    case 'exit':
      return c.exit.replace('{n}', String(tapestry.count));
    default:
      return '';
  }
}

let lastFrame = performance.now();
const palette: [Rgb, Rgb, Rgb] = [...moodAt(12).palette];
let background: Rgb = moodAt(currentHour()).background;
const smoothedHands = new Map<number, { x: number; y: number }>();

function render() {
  stats.begin();
  const now = performance.now();
  const dt = (now - lastFrame) / 1000;
  lastFrame = now;

  // Keep exit → attract timing moving even when no new frames arrive (e.g. paused video).
  if (!source.ready) machine.update(emptyFeatures(), now);
  trackVisit(now);
  theme = activeTheme(content, themeParam ?? config.theme);
  updateVignettes();

  if (weave) {
    const { clientWidth: w, clientHeight: h } = weaveCanvas;
    const video = source.video;
    if (video.videoWidth) {
      mapping.update(video.videoWidth, video.videoHeight, w, h, config.mirror);
      personField.fitVideo(mapping);
    }
    const scene = choreography.update(machine.state, machine.enteredAt, now, dt, features.motionEnergy);
    const mood = moodAt(config.moodHour >= 0 ? config.moodHour : currentHour());
    updatePalette(theme?.palette ?? mood.palette, dt);
    background = lerpRgb(background, theme?.background ?? mood.background, 1 - Math.exp(-1.5 * dt));

    weave.render(dt, {
      fieldA: fieldFor(scene.from, w / h),
      fieldB: fieldFor(scene.to, w / h),
      mix: scene.mix,
      attract: scene.attract,
      flow: scene.flow,
      sparkle: scene.sparkle,
      drift: scene.drift,
      hands: handForces(dt),
      palette,
      background,
    });
  }

  // The tapestry is the star when nobody's there; it steps back while someone is in front of the screen.
  tapestry.draw(dt, ENGAGED.has(machine.state) ? 0.35 : 1, config.tapestry);
  setCaption(captionFor(now));
  ambient.update({
    presence: CLOSE.has(machine.state) ? 1 : machine.state === 'notice' ? 0.5 : machine.state === 'exit' ? 0.3 : 0,
    energy: CLOSE.has(machine.state) ? Math.min(1, features.motionEnergy / ENERGY_FULL) : 0,
    volume: config.volume,
    enabled: config.audio,
  });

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
  if (machine.state === 'exit' || (ENGAGED.has(machine.state) && features.peopleCount === 0)) {
    return; // the leaving (or briefly unseen) visitor keeps their colours, and their strand gets them
  } else if (ENGAGED.has(machine.state) && config.clothingPalette && features.palette) {
    target = vividPalette(features.palette, moodPalette);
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
    field = createTextField(aspect, key === 'mark' ? content.mark : key.slice('text:'.length));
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
    `tapestry   ${tapestry.count} today · theme ${escapeHtml(theme?.id ?? 'none')}` +
    ` · sound ${config.audio ? (ambient.running ? 'on' : 'waiting for a click/key') : 'off'}\n` +
    `vision     ${visionFps.toFixed(1)} fps${vision ? '' : ' (loading)'}\n` +
    `source     ${escapeHtml(source.kind ?? 'none')}: ${escapeHtml(source.label)}\n` +
    `keys       F fullscreen · D debug · G tuning · M mirror · V video · W webcam · A sound`;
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
  requestAnimationFrame(() => {
    render();
    document.body.classList.add('ready'); // fade the art in
  });
  message.textContent = 'Loading vision models…';
  if (config.audio) ambient.start();

  loadContent().then((c) => {
    content = c;
    textFields.forEach((f) => f.dispose());
    textFields.clear();
    for (const t of c.themes) themeOptions[t.name] = t.id;
    themeCtrl.options(themeOptions);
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
