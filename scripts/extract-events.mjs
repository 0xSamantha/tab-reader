import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(scriptDir, '..');

function fail(message) {
  console.error(`extract-tab: ${message}`);
  process.exit(1);
}

const [pdfArg, importArg] = process.argv.slice(2);
if (!pdfArg || !importArg) {
  fail('usage: npm run extract-tab -- <file.pdf> <file.import.json>');
}

const pdfPath = path.resolve(process.cwd(), pdfArg);
const importPath = path.resolve(process.cwd(), importArg);
if (!fs.existsSync(pdfPath)) fail(`no such file: ${pdfArg}`);
if (!fs.existsSync(importPath)) fail(`no such file: ${importArg}`);

const geoPath = path.join(projectRoot, 'scripts', 'pdf-geometry.swift');
let raw;
try {
  raw = execFileSync('swift', [geoPath, pdfPath, '3'], {
    cwd: projectRoot,
    maxBuffer: 64 * 1024 * 1024,
    encoding: 'utf8',
  });
} catch (error) {
  fail(`geometry failed: ${error.message}`);
}

let geo;
try {
  geo = JSON.parse(raw);
} catch {
  fail('geometry output is not valid JSON');
}

const source = JSON.parse(fs.readFileSync(importPath, 'utf8'));
const bpm = source.bpm;
const beatsPerBar = source.beatsPerBar ?? 4;
const tuning = source.tuning ?? [];
if (typeof bpm !== 'number' || bpm <= 0) fail('import file needs a positive bpm');

const scale = geo.scale ?? 3;
const secPerBeat = 60 / bpm;
const snap = (beat) => Math.round(beat * 4) / 4;

const warnings = [];
const markers = [];
const measureCounts = [];
let glyphCount = 0;
let ignoredGlyphs = 0;
let measureOffset = 0;

for (const page of geo.pages) {
  for (const warning of page.warnings ?? []) warnings.push(warning);
  const tabStaves = (page.staves ?? []).filter((staff) => staff.kind === 'tab');
  for (const staff of tabStaves) {
    const lines = staff.lines;
    const boundaries = staff.boundaries;
    if (!Array.isArray(lines) || lines.length < 2 || !Array.isArray(boundaries) || boundaries.length < 2) {
      warnings.push('skipped degenerate tab staff');
      continue;
    }
    if (tuning.length && lines.length !== tuning.length) {
      warnings.push(`staff has ${lines.length} lines but tuning has ${tuning.length} strings`);
    }

    const yTop = lines[0];
    const yBot = lines[lines.length - 1];
    const spacing = (yBot - yTop) / (lines.length - 1);
    const bandLo = yTop - 0.5 * spacing;
    const bandHi = yBot + 0.5 * spacing;
    const measureCount = boundaries.length - 1;
    measureCounts.push(measureCount);

    for (const glyph of page.glyphs ?? []) {
      const t = String(glyph.t ?? '').trim();
      const x = glyph.x;
      const y = glyph.y;
      if (!(x >= boundaries[0] && x <= boundaries[boundaries.length - 1])) continue;
      if (!(y >= bandLo && y <= bandHi)) continue;
      glyphCount += 1;

      const isReal = /^\d+$/.test(t);
      const isDead = /^[xX]$/.test(t);
      const isParen = /^\(\d+\)$/.test(t);
      if (!isReal && !isDead && !isParen) {
        ignoredGlyphs += 1;
        continue;
      }

      let mi = 0;
      for (let i = 0; i < measureCount; i += 1) {
        if (x >= boundaries[i]) mi = i;
      }
      const start = boundaries[mi];
      const end = boundaries[mi + 1];
      const beatRaw = Math.max(0, Math.min(beatsPerBar, (beatsPerBar * (x - start)) / (end - start)));
      const beatAbs = (measureOffset + mi) * beatsPerBar + beatRaw;

      let stringIndex = 0;
      let bestDist = Infinity;
      lines.forEach((lineY, index) => {
        const dist = Math.abs(y - lineY);
        if (dist < bestDist) {
          bestDist = dist;
          stringIndex = index;
        }
      });
      if (bestDist > 0.5 * spacing) {
        warnings.push(`glyph "${t}" is ${bestDist.toFixed(1)}px from its string line (spacing ${spacing.toFixed(1)}px) - skipped`);
        continue;
      }

      if (isReal) {
        markers.push({ kind: 'real', beat: beatAbs, string: stringIndex, fret: Number(t) });
      } else if (isDead) {
        markers.push({ kind: 'dead', beat: beatAbs, string: stringIndex });
      } else {
        markers.push({ kind: 'paren', beat: beatAbs, string: stringIndex });
      }
    }
    measureOffset += measureCount;
  }
}

if (measureOffset === 0) fail('no tab staves detected');
if (markers.length === 0) fail('no tab glyphs detected');

const byString = new Map();
for (const marker of markers) {
  if (!byString.has(marker.string)) byString.set(marker.string, []);
  byString.get(marker.string).push(marker);
}

const MAX_NOTE_BEATS = 4;
const events = [];

for (const [stringIndex, list] of byString) {
  list.sort((a, b) => a.beat - b.beat);

  const kept = [];
  const seenOnsets = new Set();
  list.forEach((marker, index) => {
    if (marker.kind !== 'real') return;
    const snapped = snap(marker.beat);
    if (seenOnsets.has(snapped)) {
      warnings.push(`duplicate onset on string ${stringIndex} at beat ${snapped} - kept first`);
      return;
    }
    seenOnsets.add(snapped);
    kept.push({ index, snapped, marker });
    events.push({
      startBeat: snapped,
      string: stringIndex,
      fret: marker.fret,
      durationBeats: 0,
    });
  });

  const eventAt = (beat) => {
    for (const event of events) {
      if (event.string === stringIndex && Math.abs(event.startBeat - beat) < 1e-6) return event;
    }
    return null;
  };

  const nextLimitAfter = (index) => {
    for (let j = index + 1; j < list.length; j += 1) {
      if (list[j].kind === 'real' || list[j].kind === 'dead') return snap(list[j].beat);
    }
    return null;
  };

  const nextParenAfter = (index) => {
    for (let j = index + 1; j < list.length; j += 1) {
      if (list[j].kind === 'paren') return snap(list[j].beat);
      if (list[j].kind === 'real' || list[j].kind === 'dead') return null;
    }
    return null;
  };

  for (let i = 0; i < list.length; i += 1) {
    const marker = list[i];
    if (marker.kind !== 'paren') continue;
    let target = null;
    for (let j = i - 1; j >= 0; j -= 1) {
      if (list[j].kind === 'real' && kept.some((k) => k.index === j)) {
        target = list[j];
        break;
      }
    }
    if (!target) continue;
    const event = eventAt(snap(target.beat));
    if (!event) continue;

    const nextRealOrDead = nextLimitAfter(i);
    const nextParen = nextParenAfter(i);
    let targetBeat = snap(marker.beat) + beatsPerBar;
    if (nextParen !== null && (nextRealOrDead === null || nextParen < nextRealOrDead)) {
      targetBeat = nextParen;
    }
    if (nextRealOrDead !== null && nextRealOrDead < targetBeat) {
      targetBeat = nextRealOrDead;
    }
    const extension = targetBeat - event.startBeat;
    if (extension > event.durationBeats) event.durationBeats = extension;
  }

  for (const entry of kept) {
    const event = eventAt(entry.snapped);
    if (!event || event.durationBeats > 0) continue;
    const limit = nextLimitAfter(entry.index);
    const gap = limit === null ? MAX_NOTE_BEATS : Math.min(limit - entry.snapped, MAX_NOTE_BEATS);
    event.durationBeats = Math.max(0.25, gap);
  }

  for (const event of events) {
    if (event.string === stringIndex && event.durationBeats === 0) {
      event.durationBeats = MAX_NOTE_BEATS;
    }
  }
}

events.sort((a, b) => a.startBeat - b.startBeat || a.string - b.string);

{
  const byStr = new Map();
  for (const event of events) {
    if (!byStr.has(event.string)) byStr.set(event.string, []);
    byStr.get(event.string).push(event);
  }
  for (const [stringIndex, list] of byStr) {
    for (let i = 1; i < list.length; i += 1) {
      const prev = list[i - 1];
      const cur = list[i];
      if (cur.startBeat < prev.startBeat + prev.durationBeats - 1e-9) {
        warnings.push(
          `beat overlap on string ${stringIndex}: ${prev.startBeat}+${prev.durationBeats} > ${cur.startBeat}`,
        );
        prev.durationBeats = Math.max(0.25, cur.startBeat - prev.startBeat);
      }
    }
  }
}

const finalEvents = events.map((event) => {
  const start = event.startBeat * secPerBeat;
  const duration = Math.max(secPerBeat / 4, event.durationBeats * secPerBeat);
  return {
    start: Number(start.toFixed(4)),
    duration: Number(duration.toFixed(4)),
    string: event.string,
    fret: event.fret,
  };
});

let roundingAdjustments = 0;
{
  const byStr = new Map();
  for (const event of finalEvents) {
    if (!byStr.has(event.string)) byStr.set(event.string, []);
    byStr.get(event.string).push(event);
  }
  for (const list of byStr.values()) {
    for (let i = 1; i < list.length; i += 1) {
      const prev = list[i - 1];
      const cur = list[i];
      if (cur.start < prev.start + prev.duration) {
        const before = prev.duration;
        prev.duration = Number((cur.start - prev.start).toFixed(4));
        if (before - prev.duration > 0.001) {
          warnings.push(`overlap on string ${prev.string} at ${cur.start}s - clamped`);
        } else {
          roundingAdjustments += 1;
        }
      }
    }
  }
}

source.events = finalEvents;
fs.writeFileSync(importPath, `${JSON.stringify(source, null, 2)}\n`);

const measureTotal = measureCounts.reduce((sum, n) => sum + n, 0);
console.log(`extracted ${finalEvents.length} events across ${measureTotal} measures from ${geo.pages.length} page(s)`);
console.log(`glyphs: ${glyphCount} in tab staves, ${ignoredGlyphs} ignored (not fret/X/tie)`);
if (warnings.length > 0) {
  console.log('warnings:');
  for (const warning of warnings) console.log(`  - ${warning}`);
}
console.log(`wrote events to ${path.relative(projectRoot, importPath)}`);
console.log(`next: npm run import-tab ${importArg}`);
