// 兔子村的早晨 — 32 bars, 3/4, 80 bpm. Pipe stdout to ffmpeg as stereo f32le, 48 kHz.
import { stdout } from 'node:process';
const rate = 48000,
  beat = 0.75,
  frames = 72 * rate;
const channels = [new Float32Array(frames), new Float32Array(frames)];
const tau = 2 * Math.PI;
function note(part, pitch, start, length, level, pan) {
  const hz = 440 * 2 ** ((pitch - 69) / 12);
  const offset = Math.round(start * beat * rate);
  const seconds = length * beat;
  const flute = part === 'flute';
  const bass = part === 'bass';
  const wood = part === 'wood';
  const attack = flute ? 0.075 : bass ? 0.024 : 0.006;
  for (let i = 0; i < seconds * rate; i++) {
    const t = i / rate;
    const phase = tau * hz * t + (flute ? 0.13 * Math.sin(tau * 4.7 * t) * Math.min(1, 3 * t) : 0);
    const tone =
      Math.sin(phase) +
      (wood
        ? 0.32 * Math.sin(3.98 * phase) * Math.exp(-12 * t)
        : flute
          ? 0.13 * Math.sin(2 * phase) + 0.05 * Math.sin(3 * phase)
          : 0.32 * Math.sin(2 * phase) * Math.exp(-3 * t) +
            0.18 * Math.sin(3.002 * phase) * Math.exp(-5 * t));
    const env =
      Math.min(1, t / attack, (seconds - t) / (flute ? 0.16 : 0.1)) *
      Math.exp(-(flute ? 0.58 : bass ? 2 : wood ? 5 : 3.4) * t);
    const value = tone * env * level;
    const index = (offset + i) % frames;
    channels[0][index] += value * (1 - pan);
    channels[1][index] += value * (1 + pan);
  }
}
// Bass and three upper chord tones in MIDI semitones.
const chords = {
  C: [48, 55, 60, 64],
  G: [43, 55, 59, 62],
  a: [45, 52, 60, 64],
  F: [41, 53, 57, 60],
  d: [50, 57, 60, 65],
  e: [40, 55, 59, 64],
  B: [47, 55, 59, 62],
  D: [50, 57, 60, 66],
};
const harmony = 'CBaFeFdG' + 'CBaFeFGC' + 'aedeFaDG' + 'CBaFdGCG';
// Six eighth-note slots per measure, a dash sustains and a dot breathes.
const melody = [
  'E-GA-G',
  'D--.CD',
  'E-CA,--',
  'C---.G,',
  'B,-DE-D',
  'C-AG-E',
  'F-ED-C',
  'D---..',
  'E-GA-c',
  'B-G.DG',
  'A-EG-E',
  'F---.A',
  'G-ED-E',
  'C-DF-A',
  'G-DB,--',
  'C---..',
  'A-cB-A',
  'G--.EG',
  'F-AD-F',
  'E---.G',
  'A-GF-E',
  'C-EA-c',
  'B-Af-A',
  'G---.D',
  'E-GA-G',
  'D-GB-G',
  'A-GE-C',
  'F---.E',
  'D-FE-D',
  'B,-DG-B',
  'c-GE-C',
  'D---..',
];
const pitches = {
  'A,': 57,
  'B,': 59,
  'G,': 55,
  C: 60,
  D: 62,
  E: 64,
  F: 65,
  G: 67,
  A: 69,
  B: 71,
  c: 72,
  f: 66,
};
for (let bar = 0; bar < 32; bar++) {
  const start = bar * 3;
  const [root, low, mid, high] = chords[harmony[bar]];
  note('bass', root, start, 1.8, 0.15, 0);
  for (const b of [1, 2]) {
    note('harp', b === 1 ? low : mid, start + b + 0.018, 1.25, 0.075, -0.28);
    note('harp', high, start + b + 0.043, 1.18, 0.059, 0.17);
  }
  if (bar % 4 !== 3) note('harp', low + 12, start + 1.53, 0.85, 0.042, 0.4);
  const line = melody[bar].match(/[A-Gcf],?|[-.]/g);
  if (line.length !== 6) throw Error(melody[bar]);
  for (let j = 0; j < 6; j++) {
    const pitch = pitches[line[j]];
    if (!pitch) continue;
    let span = 1;
    while (line[j + span] === '-') span++;
    const flute = bar >= 16 && bar < 24;
    note(
      flute ? 'flute' : 'wood',
      pitch + 12,
      start + j / 2 + (j % 2 ? 0.025 : 0),
      flute ? span / 2 : 1.6,
      j === 0 ? 0.13 : 0.1,
      0.1,
    );
    if (bar >= 8 && !flute && j === 0) note('harp', pitch, start + 0.012, 1.5, 0.068, -0.22);
  }
  if (bar % 4 === 3) {
    note('wood', high + 12, start + 1.52, 1.2, 0.07, -0.44);
    note('wood', mid + 12, start + 2.03, 1.2, 0.06, -0.44);
  }
}
const out = new Float32Array(frames * 2);
for (let i = 0; i < frames; i++)
  for (let c = 0; c < 2; c++) {
    let sample = channels[c][i];
    for (const [k, delay] of [0.047, 0.081, 0.131, 0.209, 0.323].entries()) {
      sample +=
        (channels[(c + k) % 2][(i + frames - Math.round(delay * rate)) % frames] * 0.12) /
        (1 + 0.4 * k);
    }
    out[i * 2 + c] = sample;
  }
stdout.write(new Uint8Array(out.buffer));
