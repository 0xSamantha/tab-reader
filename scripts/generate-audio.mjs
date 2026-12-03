import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(scriptDir, '..');
const tabsDir = path.join(projectRoot, 'public', 'tabs');
const audioDir = path.join(projectRoot, 'public', 'audio');
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'practice-follow-'));

const SAMPLE_RATE = 44100;

const TUNINGS = {
  bass: {
    names: ['G', 'D', 'A', 'E'],
    freqs: [98.0, 73.42, 55.0, 41.2],
  },
  guitar: {
    names: ['E', 'B', 'G', 'D', 'A', 'E'],
    freqs: [329.63, 246.94, 196.0, 146.83, 110.0, 82.41],
  },
};

// [beat, beats of duration, string index, fret]
const SECTIONS = [
  {
    id: 'first-light',
    title: 'First Light',
    artist: 'Demo Session',
    instrument: 'bass',
    bpm: 96,
    beatsPerBar: 4,
    notes: [
      [0.0, 0.42, 2, 0], [0.5, 0.42, 2, 0], [1.0, 0.42, 2, 3], [1.5, 0.42, 2, 0],
      [2.0, 0.42, 2, 5], [2.5, 0.42, 2, 3], [3.0, 0.42, 2, 0], [3.5, 0.42, 2, 3],
      [4.0, 0.42, 2, 7], [4.5, 0.42, 2, 5], [5.0, 0.42, 2, 3], [5.5, 0.42, 2, 5],
      [6.0, 0.42, 2, 7], [6.5, 0.42, 2, 0], [7.0, 0.42, 2, 3], [7.5, 0.42, 2, 0],
      [8.0, 0.42, 3, 3], [8.5, 0.42, 3, 3], [9.0, 0.42, 3, 5], [9.5, 0.42, 3, 3],
      [10.0, 0.42, 2, 5], [10.5, 0.42, 2, 3], [11.0, 0.42, 2, 0], [11.5, 0.42, 2, 3],
      [12.0, 0.42, 2, 5], [12.5, 0.42, 2, 7], [13.0, 0.42, 2, 5], [13.5, 0.42, 2, 3],
      [14.0, 0.42, 2, 0], [14.5, 0.42, 3, 3], [15.0, 0.42, 2, 0], [15.5, 1.0, 2, 0],
    ],
  },
  {
    id: 'low-tide',
    title: 'Low Tide',
    artist: 'Demo Session',
    instrument: 'bass',
    bpm: 84,
    beatsPerBar: 4,
    notes: [
      [0, 0.8, 1, 0], [1, 0.8, 1, 3], [2, 0.8, 1, 5], [3, 0.8, 1, 3],
      [4, 0.8, 1, 7], [5, 0.8, 1, 5], [6, 0.8, 1, 3], [7, 0.8, 1, 0],
      [8, 0.8, 0, 5], [9, 0.8, 0, 7], [10, 0.8, 1, 5], [11, 0.8, 1, 3],
      [12, 1.5, 1, 0], [14, 1.5, 0, 5],
    ],
  },
  {
    id: 'open-road',
    title: 'Open Road',
    artist: 'Demo Session',
    instrument: 'guitar',
    bpm: 110,
    beatsPerBar: 4,
    notes: [
      [0, 0.42, 0, 0], [0.5, 0.42, 1, 0], [1, 0.42, 2, 0], [1.5, 0.42, 1, 0],
      [2, 0.42, 0, 0], [2.5, 0.42, 1, 0], [3, 0.42, 2, 0], [3.5, 0.42, 1, 0],
      [4, 0.42, 0, 0], [4.5, 0.42, 0, 3], [5, 0.42, 1, 0], [5.5, 0.42, 1, 3],
      [6, 0.42, 2, 0], [6.5, 0.42, 2, 2], [7, 0.42, 3, 0], [7.5, 0.42, 3, 2],
      [8, 0.42, 4, 0], [8.5, 0.42, 4, 2], [9, 0.42, 3, 0], [9.5, 0.42, 3, 2],
      [10, 0.42, 2, 0], [10.5, 0.42, 2, 2], [11, 0.42, 1, 0], [11.5, 0.42, 1, 3],
      [12, 0.42, 0, 0], [12.5, 0.42, 1, 0], [13, 0.42, 2, 0], [13.5, 0.42, 3, 0],
      [14, 0.42, 4, 0], [14.5, 0.42, 5, 0],
      [15.5, 1.0, 0, 0], [15.5, 1.0, 1, 0], [15.5, 1.0, 2, 0],
    ],
  },
];

function seconds(beats, bpm) {
  return (beats * 60) / bpm;
}

function round(value, places = 4) {
  const factor = 10 ** places;
  return Math.round(value * factor) / factor;
}

function buildEvents(section) {
  return section.notes.map(([beat, beats, string, fret]) => ({
    start: round(seconds(beat, section.bpm)),
    duration: round(seconds(beats, section.bpm)),
    string,
    fret,
  }));
}

function renderSamples(section, tuning) {
  const events = section.notes.map(([beat, beats, string, fret]) => {
    const start = seconds(beat, section.bpm);
    const duration = seconds(beats, section.bpm);
    const freq = tuning.freqs[string] * 2 ** (fret / 12);
    return { start, duration, freq };
  });

  const end = Math.max(...events.map((event) => event.start + event.duration)) + 0.4;
  const samples = new Float32Array(Math.ceil(end * SAMPLE_RATE));
  const isBass = section.instrument === 'bass';

  for (const event of events) {
    const startIndex = Math.floor(event.start * SAMPLE_RATE);
    const ringSeconds = Math.max(event.duration * 1.35, 0.18);
    const count = Math.floor(ringSeconds * SAMPLE_RATE);
    const decay = isBass ? 3.2 : 4.4;
    const amplitude = isBass ? 0.34 : 0.3;

    for (let i = 0; i < count && startIndex + i < samples.length; i += 1) {
      const t = i / SAMPLE_RATE;
      const attack = Math.min(1, t * 480);
      const envelope = Math.exp(-t * decay) * attack;
      const phase = 2 * Math.PI * event.freq * t;
      const wave =
        Math.sin(phase) * 0.66 +
        Math.sin(phase * 2) * 0.2 +
        Math.sin(phase * 3) * 0.09 +
        Math.sin(phase * 4) * 0.035;
      samples[startIndex + i] += wave * envelope * amplitude;
    }
  }

  let peak = 0;
  for (const sample of samples) {
    peak = Math.max(peak, Math.abs(sample));
  }
  const gain = peak > 0 ? 0.82 / peak : 1;

  const fadeIn = Math.floor(0.004 * SAMPLE_RATE);
  const fadeOut = Math.floor(0.05 * SAMPLE_RATE);
  for (let i = 0; i < samples.length; i += 1) {
    let value = samples[i] * gain;
    if (i < fadeIn) {
      value *= i / fadeIn;
    }
    if (i > samples.length - fadeOut) {
      value *= (samples.length - i) / fadeOut;
    }
    samples[i] = Math.max(-1, Math.min(1, value));
  }

  return samples;
}

function writeWav(filePath, samples) {
  const dataSize = samples.length * 2;
  const buffer = Buffer.alloc(44 + dataSize);

  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(SAMPLE_RATE, 24);
  buffer.writeUInt32LE(SAMPLE_RATE * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(dataSize, 40);

  for (let i = 0; i < samples.length; i += 1) {
    const value = Math.round(samples[i] * 32767);
    buffer.writeInt16LE(value, 44 + i * 2);
  }

  fs.writeFileSync(filePath, buffer);
}

function encodeMp3(wavPath, mp3Path) {
  execFileSync(
    'ffmpeg',
    ['-y', '-loglevel', 'error', '-i', wavPath, '-codec:a', 'libmp3lame', '-b:a', '128k', mp3Path],
    { stdio: 'inherit' },
  );
}

fs.mkdirSync(tabsDir, { recursive: true });
fs.mkdirSync(audioDir, { recursive: true });

const manifest = [];

for (const section of SECTIONS) {
  const tuning = TUNINGS[section.instrument];
  const events = buildEvents(section);
  const tab = {
    id: section.id,
    title: section.title,
    artist: section.artist,
    instrument: section.instrument,
    tuning: tuning.names,
    audioUrl: `/audio/${section.id}.mp3`,
    bpm: section.bpm,
    beatsPerBar: section.beatsPerBar,
    events,
  };

  fs.writeFileSync(
    path.join(tabsDir, `${section.id}.json`),
    `${JSON.stringify(tab, null, 2)}\n`,
  );

  const samples = renderSamples(section, tuning);
  const wavPath = path.join(tempDir, `${section.id}.wav`);
  const mp3Path = path.join(audioDir, `${section.id}.mp3`);
  writeWav(wavPath, samples);
  encodeMp3(wavPath, mp3Path);

  manifest.push({ id: section.id, title: section.title, file: `${section.id}.json` });
  console.log(`wrote ${section.id}: ${events.length} notes, ${samples.length / SAMPLE_RATE}s`);
}

fs.writeFileSync(
  path.join(tabsDir, 'index.json'),
  `${JSON.stringify(manifest, null, 2)}\n`,
);

fs.rmSync(tempDir, { recursive: true, force: true });
console.log(`wrote manifest with ${manifest.length} sections`);
