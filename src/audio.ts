// Generative ambient sound (Web Audio, no samples): a slow pad that swells when someone is present and brightens
// with their movement, plus soft chimes for sparks, word blooms and strands weaving into the tapestry.

/** Pad chords (MIDI notes), voiced close together so the changes glide. D major: I, vi, IV, V. */
const CHORDS = [
  [50, 57, 64, 66], // Dadd9
  [47, 54, 61, 62], // Bm9
  [43, 50, 59, 66], // Gmaj7
  [45, 52, 59, 64], // Asus2
];
/** D major pentatonic, for chimes. */
const CHIME_NOTES = [74, 76, 78, 81, 83, 86, 88, 90];
const CHORD_SECONDS = 9;

export interface AmbientInput {
  /** 0 = nobody there, 1 = someone close. */
  presence: number;
  /** 0..1 movement energy. */
  energy: number;
  volume: number;
  enabled: boolean;
}

export class Ambient {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private pad!: GainNode;
  private filter!: BiquadFilterNode;
  private chimeBus!: GainNode;
  private voices: OscillatorNode[][] = [];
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
    this.master.gain.setTargetAtTime(level, t, 0.5);
    // Quiet and dark when idle; fuller and brighter with a visitor, brightest when they move.
    this.pad.gain.setTargetAtTime(0.1 + 0.12 * input.presence, t, 1.5);
    this.filter.frequency.setTargetAtTime(350 + 600 * input.presence + 1800 * input.energy, t, 0.8);
  }

  /** A quick sparkle of high notes. */
  sparks() {
    for (let i = 0; i < 4; i++) this.chime(pick(CHIME_NOTES), i * 0.07, 0.08, 0.9);
  }

  /** A rising bell arpeggio from the current chord. */
  bloom() {
    const chord = CHORDS[Math.max(0, this.chord)];
    chord.forEach((n, i) => this.chime(n + 24, i * 0.12, 0.1, 2.5));
    this.chime(chord[0] + 36, chord.length * 0.12, 0.08, 3);
  }

  /** A soft falling run as a strand joins the tapestry. */
  wovenIn() {
    [...CHIME_NOTES].reverse().slice(1, 6).forEach((n, i) => this.chime(n - 12, i * 0.18, 0.06, 2));
  }

  private build() {
    const ctx = new AudioContext();
    this.ctx = ctx;

    const compressor = ctx.createDynamicsCompressor();
    compressor.connect(ctx.destination);
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    this.master.connect(compressor);

    const reverb = ctx.createConvolver();
    reverb.buffer = impulse(ctx, 4.5);
    const wet = ctx.createGain();
    wet.gain.value = 0.7;
    reverb.connect(wet).connect(this.master);

    this.filter = ctx.createBiquadFilter();
    this.filter.type = 'lowpass';
    this.filter.frequency.value = 400;
    this.filter.Q.value = 0.7;
    this.pad = ctx.createGain();
    this.pad.gain.value = 0;
    this.filter.connect(this.pad);
    this.pad.connect(this.master);
    this.pad.connect(reverb);

    // Chimes: an echo feeding the reverb.
    this.chimeBus = ctx.createGain();
    const delay = ctx.createDelay(2);
    delay.delayTime.value = 0.38;
    const feedback = ctx.createGain();
    feedback.gain.value = 0.35;
    this.chimeBus.connect(this.master);
    this.chimeBus.connect(reverb);
    this.chimeBus.connect(delay);
    delay.connect(feedback).connect(delay);
    delay.connect(reverb);

    // Each pad voice: a triangle and a slightly detuned saw, slowly drifting against each other.
    for (let v = 0; v < CHORDS[0].length; v++) {
      const voice: OscillatorNode[] = [];
      for (const [type, detune, gain] of [
        ['triangle', -4, 0.5],
        ['sawtooth', 5, 0.12],
      ] as const) {
        const osc = ctx.createOscillator();
        osc.type = type;
        osc.detune.value = detune;
        const g = ctx.createGain();
        g.gain.value = gain;
        const lfo = ctx.createOscillator();
        lfo.frequency.value = 0.05 + Math.random() * 0.1;
        const lfoDepth = ctx.createGain();
        lfoDepth.gain.value = 6;
        lfo.connect(lfoDepth).connect(osc.detune);
        osc.connect(g).connect(this.filter);
        osc.start();
        lfo.start();
        voice.push(osc);
      }
      this.voices.push(voice);
    }
  }

  private nextChord(t: number) {
    this.chord = (this.chord + 1) % CHORDS.length;
    this.chordAt = t;
    CHORDS[this.chord].forEach((note, v) => {
      for (const osc of this.voices[v]) osc.frequency.setTargetAtTime(midiToHz(note), t, 1.2);
    });
  }

  private chime(note: number, delay: number, gain: number, decay: number) {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = midiToHz(note);
    const overtone = ctx.createOscillator();
    overtone.type = 'sine';
    overtone.frequency.value = midiToHz(note) * 2.76; // bell-like inharmonic partial
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    const og = ctx.createGain();
    og.gain.value = 0.15;
    osc.connect(g);
    overtone.connect(og).connect(g);
    g.connect(this.chimeBus);
    for (const o of [osc, overtone]) {
      o.start(t);
      o.stop(t + decay + 0.1);
    }
  }
}

function midiToHz(note: number) {
  return 440 * Math.pow(2, (note - 69) / 12);
}

function pick<T>(items: T[]) {
  return items[Math.floor(Math.random() * items.length)];
}

/** Stereo noise with an exponential decay: a simple, smooth reverb tail. */
function impulse(ctx: AudioContext, seconds: number) {
  const length = Math.round(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, 3);
  }
  return buffer;
}
