// The thread renderer: GPU particles in a curl-noise flow, pulled into a target field,
// drawn as short line segments into a fading feedback buffer so they leave threads of light.

import {
  AdditiveBlending,
  BufferGeometry,
  Float32BufferAttribute,
  HalfFloatType,
  LineSegments,
  Mesh,
  NoBlending,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderer,
  WebGLRenderTarget,
  type IUniform,
} from 'three';
import { GPUComputationRenderer, type Variable } from 'three/addons/misc/GPUComputationRenderer.js';
import { config } from './config';
import type { Field } from './field';
import common from './shaders/common.glsl?raw';
import displayFrag from './shaders/display.frag?raw';
import fadeFrag from './shaders/fade.frag?raw';
import noise from './shaders/noise.glsl?raw';
import positionFrag from './shaders/position.frag?raw';
import quadVert from './shaders/quad.vert?raw';
import threadFrag from './shaders/thread.frag?raw';
import threadVert from './shaders/thread.vert?raw';
import velocityFrag from './shaders/velocity.frag?raw';
import type { Rgb } from './vision';

export const MAX_HANDS = 4;

export interface HandForce {
  /** World position and velocity. */
  x: number;
  y: number;
  vx: number;
  vy: number;
}

export interface WeaveFrame {
  /** The threads are drawn into mix(fieldA, fieldB, mix). */
  fieldA: Field;
  fieldB: Field;
  mix: number;
  /** 0 = free drift, 1 = fully drawn into the field. */
  attract: number;
  /** Multiplier on flow speed. */
  flow: number;
  /** 0..1 flicker from energetic movement. */
  sparkle: number;
  /** Downward drift, world units/s. */
  drift: number;
  hands: HandForce[];
  palette: [Rgb, Rgb, Rgb];
  background: Rgb;
}

const BODY_COLOR: Rgb = [1, 1, 1];
const SPARK_COLOR: Rgb = [1, 0.85, 0.55];
/** Wave bursts decay with this time constant (seconds). */
const BURST_DECAY = 0.35;

export class Weave {
  readonly renderer: WebGLRenderer;
  particleCount = 0;

  private gpu: GPUComputationRenderer | null = null;
  private posVar!: Variable;
  private velVar!: Variable;
  private lines: LineSegments<BufferGeometry, ShaderMaterial> | null = null;
  private lineScene = new Scene();

  private trails: [WebGLRenderTarget, WebGLRenderTarget];
  private quadScene = new Scene();
  private quadCamera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private quad: Mesh<PlaneGeometry, ShaderMaterial>;
  private fadeMaterial: ShaderMaterial;
  private displayMaterial: ShaderMaterial;

  private time = 0;
  private aspect = 1;
  private burst = new Vector4(0, 0, 0, 0);
  private burstAt = -Infinity;
  private hands = Array.from({ length: MAX_HANDS }, () => new Vector4());
  private handVel = Array.from({ length: MAX_HANDS }, () => new Vector2());

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
    this.renderer.autoClear = false;

    this.trails = [this.createTrailTarget(), this.createTrailTarget()];
    this.fadeMaterial = new ShaderMaterial({
      vertexShader: quadVert,
      fragmentShader: fadeFrag,
      uniforms: { uPrev: { value: null }, uFade: { value: 0.9 } },
      blending: NoBlending,
      depthTest: false,
      depthWrite: false,
    });
    this.displayMaterial = new ShaderMaterial({
      vertexShader: quadVert,
      fragmentShader: displayFrag,
      uniforms: {
        uTrail: { value: null },
        uBackground: { value: new Vector3() },
        uExposure: { value: 1 },
      },
      blending: NoBlending,
      depthTest: false,
      depthWrite: false,
    });
    this.quad = new Mesh(new PlaneGeometry(2, 2), this.fadeMaterial);
    this.quad.frustumCulled = false;
    this.quadScene.add(this.quad);

    this.resize();
    this.setParticleTextureSize(config.particleTextureSize);
  }

  /** Rebuild the simulation with size² particles. */
  setParticleTextureSize(size: number) {
    this.gpu?.dispose();
    if (this.lines) {
      this.lineScene.remove(this.lines);
      this.lines.geometry.dispose();
      this.lines.material.dispose();
    }

    const gpu = new GPUComputationRenderer(size, size, this.renderer);
    const pos0 = gpu.createTexture();
    const vel0 = gpu.createTexture();
    const p = pos0.image.data as Float32Array;
    for (let i = 0; i < size * size; i++) {
      p[i * 4] = Math.random() * this.aspect;
      p[i * 4 + 1] = Math.random();
      p[i * 4 + 2] = Math.random() * config.lifeMin; // staggered so they don't all respawn together
      p[i * 4 + 3] = Math.random(); // seed
    }

    this.posVar = gpu.addVariable('texturePosition', common + positionFrag, pos0);
    this.velVar = gpu.addVariable('textureVelocity', common + noise + velocityFrag, vel0);
    gpu.setVariableDependencies(this.posVar, [this.posVar, this.velVar]);
    gpu.setVariableDependencies(this.velVar, [this.posVar, this.velVar]);
    Object.assign(this.posVar.material.uniforms, this.sharedUniforms(), {
      uTime: { value: 0 },
      uDt: { value: 0 },
      uAttract: { value: 0 },
      uSpawnInside: { value: 0 },
    });
    Object.assign(this.velVar.material.uniforms, this.sharedUniforms(), {
      uTime: { value: 0 },
      uDt: { value: 0 },
      uAttract: { value: 0 },
      uFlowSpeed: { value: 0 },
      uFlowScale: { value: 0 },
      uFlowEvolve: { value: 0 },
      uPull: { value: 0 },
      uReach: { value: 0 },
      uEdge: { value: 0 },
      uInsideFlow: { value: 0 },
      uResponse: { value: 0 },
      uHands: { value: this.hands },
      uHandVel: { value: this.handVel },
      uHandSweep: { value: 0 },
      uBurstForce: { value: 0 },
      uDrift: { value: 0 },
    });

    const error = gpu.init();
    if (error) throw new Error(`GPU simulation unavailable: ${error}`);
    this.gpu = gpu;

    // Two vertices per particle: (texel u, texel v, 0 = tail | 1 = head).
    const verts = new Float32Array(size * size * 6);
    for (let i = 0; i < size * size; i++) {
      const u = ((i % size) + 0.5) / size;
      const v = (Math.floor(i / size) + 0.5) / size;
      verts.set([u, v, 0, u, v, 1], i * 6);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(verts, 3));
    const material = new ShaderMaterial({
      vertexShader: common + threadVert,
      fragmentShader: threadFrag,
      uniforms: {
        ...this.sharedUniforms(),
        uPos: { value: null },
        uVel: { value: null },
        uSegment: { value: 0.04 },
        uAlpha: { value: 0 },
        uBodyBoost: { value: 1 },
        uAttract: { value: 0 },
        uColorA: { value: new Vector3() },
        uColorB: { value: new Vector3() },
        uColorC: { value: new Vector3() },
        uBodyColor: { value: new Vector3(...BODY_COLOR) },
        uSparkColor: { value: new Vector3(...SPARK_COLOR) },
        uSparkle: { value: 0 },
        uTime: { value: 0 },
      },
      blending: AdditiveBlending,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    this.lines = new LineSegments(geometry, material);
    this.lines.frustumCulled = false;
    this.lineScene.add(this.lines);
    this.particleCount = size * size;
  }

  /** Throw sparks out from a point (world coordinates), e.g. a waving hand. */
  sparks(x: number, y: number) {
    this.burst.x = x;
    this.burst.y = y;
    this.burstAt = this.time;
  }

  render(dtSeconds: number, frame: WeaveFrame) {
    if (!this.gpu || !this.lines) return;
    this.resize();
    const dt = Math.min(dtSeconds, 1 / 20); // avoid jumps after a stall or tab switch
    this.time += dt;

    this.burst.z = Math.exp(-(this.time - this.burstAt) / BURST_DECAY);
    if (this.burst.z < 0.01) this.burst.z = 0;
    this.burst.w = config.sparkRadius;

    this.hands.forEach((h, i) => {
      const hand = frame.hands[i];
      h.set(hand?.x ?? 0, hand?.y ?? 0, config.handRadius, hand ? config.handPush : 0);
      this.handVel[i].set(hand?.vx ?? 0, hand?.vy ?? 0);
    });

    const shared = {
      uAspect: this.aspect,
      uLifeMin: config.lifeMin,
      uLifeMax: Math.max(config.lifeMin, config.lifeMax),
      uFieldA: frame.fieldA.texture,
      uFieldB: frame.fieldB.texture,
      uFieldXformA: frame.fieldA.xform,
      uFieldXformB: frame.fieldB.xform,
      uFieldMix: frame.mix,
      uBurst: this.burst,
    };
    setUniforms(this.posVar.material.uniforms, {
      ...shared,
      uTime: this.time,
      uDt: dt,
      uAttract: frame.attract,
      uSpawnInside: config.spawnInside,
    });
    setUniforms(this.velVar.material.uniforms, {
      ...shared,
      uTime: this.time,
      uDt: dt,
      uAttract: frame.attract,
      uFlowSpeed: config.flowSpeed * frame.flow,
      uFlowScale: config.flowScale,
      uFlowEvolve: config.flowEvolve,
      uPull: config.pull,
      uReach: config.reach,
      uEdge: config.edge,
      uInsideFlow: config.insideFlow,
      uResponse: config.response,
      uHandSweep: config.handSweep,
      uBurstForce: config.sparkForce,
      uDrift: frame.drift,
    });
    this.gpu.compute();

    const u = this.lines.material.uniforms;
    setUniforms(u, {
      ...shared,
      uPos: this.gpu.getCurrentRenderTarget(this.posVar).texture,
      uVel: this.gpu.getCurrentRenderTarget(this.velVar).texture,
      uAlpha: config.threadAlpha,
      uBodyBoost: config.bodyBoost,
      uAttract: frame.attract,
      uSparkle: frame.sparkle,
      uTime: this.time,
    });
    (u.uColorA.value as Vector3).set(...frame.palette[0]);
    (u.uColorB.value as Vector3).set(...frame.palette[1]);
    (u.uColorC.value as Vector3).set(...frame.palette[2]);

    // Fade the previous trails into the next buffer, then add this frame's segments on top.
    const [prev, next] = this.trails;
    this.fadeMaterial.uniforms.uPrev.value = prev.texture;
    this.fadeMaterial.uniforms.uFade.value = Math.exp(-dt / Math.max(0.01, config.trailSeconds));
    this.quad.material = this.fadeMaterial;
    this.renderer.setRenderTarget(next);
    this.renderer.render(this.quadScene, this.quadCamera);
    this.renderer.render(this.lineScene, this.quadCamera);

    this.displayMaterial.uniforms.uTrail.value = next.texture;
    this.displayMaterial.uniforms.uExposure.value = config.exposure;
    (this.displayMaterial.uniforms.uBackground.value as Vector3).set(...frame.background);
    this.quad.material = this.displayMaterial;
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.quadScene, this.quadCamera);

    this.trails = [next, prev];
  }

  private resize() {
    const canvas = this.renderer.domElement;
    const pixelRatio = Math.min(window.devicePixelRatio || 1, config.maxPixelRatio);
    const w = Math.max(1, Math.round(canvas.clientWidth * pixelRatio));
    const h = Math.max(1, Math.round(canvas.clientHeight * pixelRatio));
    if (canvas.width === w && canvas.height === h) return;

    this.renderer.setPixelRatio(1);
    this.renderer.setSize(w, h, false);
    this.aspect = w / h;
    for (const t of this.trails) {
      t.setSize(w, h);
      this.renderer.setRenderTarget(t);
      this.renderer.clear();
    }
    this.renderer.setRenderTarget(null);
  }

  private createTrailTarget() {
    return new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false });
  }

  private sharedUniforms(): Record<string, IUniform> {
    return {
      uAspect: { value: 1 },
      uLifeMin: { value: 1 },
      uLifeMax: { value: 1 },
      uFieldA: { value: null },
      uFieldB: { value: null },
      uFieldXformA: { value: null },
      uFieldXformB: { value: null },
      uFieldMix: { value: 0 },
      uBurst: { value: this.burst },
    };
  }
}

function setUniforms(uniforms: Record<string, IUniform>, values: Record<string, unknown>) {
  for (const [key, value] of Object.entries(values)) uniforms[key].value = value;
}
