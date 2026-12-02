import GUI from 'lil-gui';
import Stats from 'stats.js';
import { config, defaults, loadConfig, saveConfig } from './config';
import { DebugView, stateColor } from './debug';
import { VideoSource } from './source';
import { StateMachine } from './state';
import { Vision, emptyFeatures, type Features } from './vision';

const canvas = document.querySelector<HTMLCanvasElement>('#debug')!;
const hud = document.querySelector<HTMLDivElement>('#hud')!;
const message = document.querySelector<HTMLDivElement>('#message')!;
const fileInput = document.querySelector<HTMLInputElement>('#file-input')!;

loadConfig();

const source = new VideoSource();
const debugView = new DebugView(canvas);
const machine = new StateMachine();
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

const debugFolder = gui.addFolder('Debug view');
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

gui.add({ reset: () => { Object.assign(config, defaults); gui.controllersRecursive().forEach((c) => c.updateDisplay()); saveConfig(); } }, 'reset').name('Reset to defaults');
gui.onFinishChange(saveConfig);

function setDebugVisible(visible: boolean) {
  hud.hidden = !visible;
  stats.dom.style.display = visible ? '' : 'none';
}
setDebugVisible(true);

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
        features = v.process(video, now);
        machine.update(features, now);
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

function render() {
  stats.begin();
  // Keep exit → attract timing moving even when no new frames arrive (e.g. paused video).
  if (!source.ready) machine.update(emptyFeatures(), performance.now());
  debugView.draw(source.video, features, machine.state);
  if (!hud.hidden) updateHud();
  stats.end();
  requestAnimationFrame(render);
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
    `hands up   ${features.handsRaised ? 'yes' : 'no'}\n` +
    `visitors   ${machine.visitors}\n` +
    `vision     ${visionFps.toFixed(1)} fps${vision ? '' : ' (loading)'}\n` +
    `source     ${escapeHtml(source.kind ?? 'none')}: ${escapeHtml(source.label)}\n` +
    `keys       F fullscreen · D debug · G tuning · M mirror · V video · W webcam`;
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

// --- Boot -----------------------------------------------------------------

async function boot() {
  requestAnimationFrame(render);
  message.textContent = 'Loading vision models…';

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
