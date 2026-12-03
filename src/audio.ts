// Generative ambient sound (Web Audio, no samples): a soft, slowly breathing pad that warms up when someone is
// present and opens up a little as they move, plus gentle music-box notes for sparks, word blooms and new strands.

/**
 * Pad chords in C major, as a soft bass note plus four voices in the middle register (MIDI notes).
 * The upper voices move by small steps, so the changes glide rather than jump.
 */
const CHORDS: { bass: number; voices: number[] }[] = [
  { bass: 48, voices: [64, 67, 71, 74] }, // Cmaj9
  { bass: 53, voices: [64, 67, 69, 72] }, // Fmaj9
  { bass: 45, voices: [64, 67, 71, 72] }, // Am9
  { bass: 53, voices: [64, 65, 69, 72] }, // Fmaj7
];
/** C major pentatonic, for the music-box notes. */
const CHIME_NOTES = [72, 74, 76, 79, 81, 84, 86, 88];
const CHORD_SECONDS = 12;

export interface AmbientInput {
  /** 0 = nobody there, 1 = someone close. */
  presence: number;
  /** 0..1 movement energy. */
  energy: number;
  volume: number;
  enabled: boolean;
}

interface Voice {
  oscs: OscillatorNode[];
}

export class Ambient {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private pad!: GainNode;
  private filter!: BiquadFilterNode;
  private chimeBus!: GainNode;
  private bass!: Voice;
  private voices: Voice[] = [];
  private chord = -1;
  private chordAt = 0;

  /** Browsers only allow sound after a user gesture (unless kiosk Chrome is started with an autoplay flag). */
  get running() {
    return this.ctx?.state === 'running';
  }

  /** Create the audio graph, or resume it. Safe to call repeatedly, e.g. from every click or key press. */
  start() {
    if (!this.ctx) this.build();
    if (this.ctx!.state === 'suspended') this.ctx!.resume().catch(() => {});
  }

  update(input: AmbientInput) {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const t = ctx.currentTime;

    if (this.chord < 0 || t - this.chordAt >= CHORD_SECONDS) this.nextChord(t);

    const level = input.enabled ? input.volume : 0;
    this.master.gain.setTargetAtTime(level, t, 0.8);
    // A soft bed when idle; a little fuller with a visitor, and a touch more open when they move.
    this.pad.gain.setTargetAtTime(0.55 + 0.3 * input.presence, t, 2);
    this.filter.frequency.setTargetAtTime(1400 + 600 * input.presence + 900 * input.energy, t, 1.5);
  }

  /** A few light notes rising, like a music box. */
  sparks() {
    const start = Math.floor(Math.random() * 3);
    CHIME_NOTES.slice(start, start + 3).forEach((n, i) => this.chime(n, i * 0.14, 0.09, 1.8));
  }

  /** A slow harp-like roll up the current chord. */
  bloom() {
    const { voices } = CHORDS[Math.max(0, this.chord)];
    [...voices, voices[0] + 12].forEach((n, i) => this.chime(n + 12, i * 0.2, 0.08, 3));
  }

  /** A soft falling phrase as a strand joins the tapestry. */
  wovenIn() {
    [84, 81, 79, 76].forEach((n, i) => this.chime(n, i * 0.28, 0.06, 2.5));
  }

  private build() {
    const ctx = new AudioContext();
    this.ctx = ctx;

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -18;
    compressor.ratio.value = 3;
    compressor.connect(ctx.destination);
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    this.master.connect(compressor);

    // A light room rather than a cavern: short tail, softened highs, mostly dry.
    const reverb = ctx.createConvolver();
    reverb.buffer = impulse(ctx, 2.8);
    const reverbTone = ctx.createBiquadFilter();
    reverbTone.type = 'lowpass';
    reverbTone.frequency.value = 3500;
    const wet = ctx.createGain();
    wet.gain.value = 0.35;
    reverb.connect(reverbTone).connect(wet).connect(this.master);

    this.filter = ctx.createBiquadFilter();
    this.filter.type = 'lowpass';
    this.filter.frequency.value = 1600;
    this.filter.Q.value = 0.3;
    this.pad = ctx.createGain();
    this.pad.gain.value = 0;
    this.filter.connect(this.pad);
    this.pad.connect(this.master);
    this.pad.connect(reverb);

    // Music-box notes, with a soft echo.
    this.chimeBus = ctx.createGain();
    const delay = ctx.createDelay(2);
    delay.delayTime.value = 0.45;
    const feedback = ctx.createGain();
    feedback.gain.value = 0.25;
    const echo = ctx.createGain();
    echo.gain.value = 0.5;
    this.chimeBus.connect(this.master);
    this.chimeBus.connect(reverb);
    this.chimeBus.connect(delay);
    delay.connect(feedback).connect(delay);
    delay.connect(echo).connect(reverb);

    this.bass = this.voice(ctx, 0.05, 0.02);
    for (let v = 0; v < CHORDS[0].voices.length; v++) this.voices.push(this.voice(ctx, 0.085, 0.035));
  }

  /** One pad voice: two sines a hair apart (a slow, warm beating) and a quiet triangle, breathing in and out. */
  private voice(ctx: AudioContext, sineGain: number, triangleGain: number): Voice {
    const out = ctx.createGain();
    out.gain.value = 0.8;
    // Each voice swells on its own slow cycle (8–20 s), so the pad gently breathes.
    const breath = ctx.createOscillator();
    breath.frequency.value = 0.05 + Math.random() * 0.075;
    const breathDepth = ctx.createGain();
    breathDepth.gain.value = 0.2;
    breath.connect(breathDepth).connect(out.gain);
    breath.start();
    out.connect(this.filter);

    const oscs: OscillatorNode[] = [];
    for (const [type, detune, gain] of [
      ['sine', -3, sineGain],
      ['sine', 3, sineGain],
      ['triangle', 0, triangleGain],
    ] as const) {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.detune.value = detune;
      const g = ctx.createGain();
      g.gain.value = gain;
      osc.connect(g).connect(out);
      osc.start();
      oscs.push(osc);
    }
    return { oscs };
  }

  private nextChord(t: number) {
    this.chord = (this.chord + 1) % CHORDS.length;
    this.chordAt = t;
    const { bass, voices } = CHORDS[this.chord];
    const glide = (voice: Voice, note: number) => {
      for (const osc of voice.oscs) osc.frequency.setTargetAtTime(midiToHz(note), t, 2.5);
    };
    glide(this.bass, bass);
    voices.forEach((note, v) => glide(this.voices[v], note));
  }

  /** A soft plucked note: a sine with a faint octave, quick but not clicky attack, gentle decay. */
  private chime(note: number, delay: number, gain: number, decay: number) {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const t = ctx.currentTime + delay;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    g.connect(this.chimeBus);
    for (const [mult, level] of [
      [1, 1],
      [2, 0.12],
    ]) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = midiToHz(note) * mult;
      const lg = ctx.createGain();
      lg.gain.value = level;
      osc.connect(lg).connect(g);
      osc.start(t);
      osc.stop(t + decay + 0.1);
    }
  }
}

function midiToHz(note: number) {
  return 440 * Math.pow(2, (note - 69) / 12);
}

/** Stereo noise with an exponential decay: a simple, smooth reverb tail. */
function impulse(ctx: AudioContext, seconds: number) {
  const length = Math.round(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, 4);
  }
  return buffer;
}
