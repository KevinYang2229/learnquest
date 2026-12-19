import type { VillageStop } from '@learnquest/contracts';

const notes = {
  rabbit: [523, 659],
  squirrel: [659, 784, 988],
  owl: [392, 523],
  ring: [784, 988, 1175],
  mill: [440, 554, 659],
  correct: [523, 659, 784, 1047],
  retry: [392, 440],
  hint: [587, 784],
  enabled: [523, 784],
};
export type Cue = keyof typeof notes | 'bridge' | 'steps';
const rate = 24000;

// Mono PCM. All cues begin and end at silence, including the repeating stride.
export function synthesize(cue: Cue) {
  const melody = cue === 'bridge' || cue === 'steps' ? [] : notes[cue];
  const duration = cue === 'bridge' ? 3 : cue === 'steps' ? 0.56 : melody.length * 0.12 + 0.2;
  const samples = new Float32Array(Math.round(rate * duration));
  let water = 0;
  for (let i = 0; i < samples.length; i++) {
    const t = i / rate;
    if (cue === 'bridge') {
      // Filtered noise beneath a gently changing sequence of small droplets.
      water = water * 0.84 + 0.16 * (Math.random() * 2 - 1);
      const age = t % 0.23;
      const pitch = 580 + 160 * Math.sin(Math.floor(t / 0.23) * 2.4);
      const drop =
        Math.sin(2 * Math.PI * age * (pitch + 900 * age)) *
        Math.sin((Math.PI * age) / 0.23) *
        Math.exp(-age * 24);
      samples[i] = (water * 0.42 + drop * 0.16) * Math.min(1, t * 5, (duration - t) * 2);
    } else if (cue === 'steps') {
      const age = t % 0.28;
      if (age < 0.09)
        samples[i] =
          0.13 *
          Math.sin(2 * Math.PI * age * (t < 0.28 ? 132 : 155)) *
          Math.sin((Math.PI * age) / 0.09) ** 2;
    } else {
      let value = 0;
      for (let j = 0; j < melody.length; j++) {
        const age = t - j * 0.12;
        const frequency = melody[j];
        if (!frequency || age < 0 || age >= 0.32) continue;
        const phase = 2 * Math.PI * frequency * age;
        value +=
          0.18 *
          (Math.sin(phase) + 0.15 * Math.sin(2 * phase)) *
          Math.min(1, age * 90) *
          Math.exp(-age * 14) *
          (1 - age / 0.32);
      }
      samples[i] = value;
    }
  }
  return samples;
}

export class VillageAudio {
  private output: GainNode | undefined;
  private context: AudioContext | undefined;
  private source: AudioBufferSourceNode | undefined;
  private buffers = new Map<Cue, AudioBuffer>();
  private paused = false;

  async enable(volume: number) {
    try {
      const ctx = (this.context ??= new AudioContext());
      if (!this.output) {
        this.output = ctx.createGain();
        this.output.connect(ctx.destination);
      }
      this.output.gain.value = volume;
      await ctx.resume();
      if (ctx !== this.context) return false;
      this.play('enabled');
      return true;
    } catch {
      this.close();
      return false;
    }
  }
  volume(value: number) {
    if (this.output && this.context)
      this.output.gain.setTargetAtTime(value, this.context.currentTime, 0.015);
  }
  stop() {
    this.source?.stop();
    this.source = undefined;
  }
  pause(value: boolean) {
    this.paused = value;
    if (value) this.stop();
  }
  arrive(target: VillageStop | null) {
    this.stop();
    if (target && target !== 'gate') this.play(target);
  }
  play(cue: Cue) {
    const ctx = this.context;
    if (!ctx || !this.output || this.paused || ctx.state !== 'running') return;
    this.stop();
    let buffer = this.buffers.get(cue);
    if (!buffer) {
      const pcm = synthesize(cue);
      buffer = ctx.createBuffer(1, pcm.length, rate);
      buffer.getChannelData(0).set(pcm);
      this.buffers.set(cue, buffer);
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = cue === 'steps';
    source.connect(this.output);
    source.start();
    this.source = source;
  }
  close() {
    this.stop();
    this.output?.disconnect();
    void this.context?.close().catch(() => {});
    this.context = undefined;
    this.output = undefined;
    this.buffers.clear();
  }
}
