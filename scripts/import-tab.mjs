import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(scriptDir, '..');
const tabsDir = path.join(projectRoot, 'public', 'tabs');
const manifestPath = path.join(tabsDir, 'index.json');

const TAB_FIELDS = [
  'id',
  'title',
  'artist',
  'instrument',
  'tuning',
  'bpm',
  'beatsPerBar',
  'events',
];
const OPTIONAL_FIELDS = ['audioUrl', 'musicTrack'];

function fail(message) {
  console.error(`import-tab: ${message}`);
  process.exit(1);
}

function resolveImportPath(argument) {
  if (argument) {
    const resolved = path.resolve(process.cwd(), argument);
    if (!fs.existsSync(resolved)) {
      fail(`no such file: ${argument}`);
    }
    return [resolved];
  }
  const dir = path.join(projectRoot, 'tab-sources');
  const found = fs.existsSync(dir)
    ? fs
        .readdirSync(dir)
        .filter((name) => name.endsWith('.import.json'))
        .sort()
        .map((name) => path.join(dir, name))
    : [];
  if (found.length === 0) {
    fail('no arguments and no tab-sources/*.import.json files found');
  }
  return found;
}

function buildTab(source, importPath) {
  const errors = [];
  for (const field of TAB_FIELDS) {
    if (source[field] === undefined) {
      errors.push(`missing field: ${field}`);
    }
  }
  if (errors.length > 0) {
    fail(`${path.relative(projectRoot, importPath)}: ${errors.join(', ')}`);
  }

  const events = source.events;
  if (!Array.isArray(events) || events.length === 0) {
    fail(`${path.relative(projectRoot, importPath)}: events must be a non-empty array`);
  }
  events.forEach((event, index) => {
    for (const field of ['start', 'duration', 'string', 'fret']) {
      if (typeof event?.[field] !== 'number') {
        errors.push(`events[${index}].${field} must be a number`);
      }
    }
    if (typeof event?.duration === 'number' && event.duration <= 0) {
      errors.push(`events[${index}].duration must be > 0`);
    }
    if (typeof event?.string === 'number' && event.string < 0) {
      errors.push(`events[${index}].string must be >= 0`);
    }
    if (typeof event?.fret === 'number' && event.fret < 0) {
      errors.push(`events[${index}].fret must be >= 0`);
    }
  });
  if (errors.length > 0) {
    fail(`${path.relative(projectRoot, importPath)}: ${errors.join(', ')}`);
  }

  const tab = {};
  for (const field of [...TAB_FIELDS, ...OPTIONAL_FIELDS]) {
    if (source[field] !== undefined) {
      tab[field] = source[field];
    }
  }
  if (!tab.audioUrl && !tab.musicTrack) {
    fail(`${path.relative(projectRoot, importPath)}: provide audioUrl or musicTrack`);
  }
  tab.events = [...events].sort((a, b) => a.start - b.start || a.string - b.string);
  return tab;
}

function writeTab(tab, source, importPath) {
  const outputPath = source.output
    ? path.resolve(projectRoot, source.output)
    : path.join(tabsDir, `${tab.id}.json`);
  if (!outputPath.startsWith(tabsDir + path.sep)) {
    fail(`output must live in public/tabs: ${source.output}`);
  }
  fs.writeFileSync(outputPath, `${JSON.stringify(tab, null, 2)}\n`);

  const file = path.basename(outputPath);
  const entry = source.outputManifestEntry ?? { id: tab.id, title: tab.title, file };
  entry.id = tab.id;
  entry.title = tab.title;
  entry.file = file;
  if (tab.musicTrack && !entry.musicTrack) {
    entry.musicTrack = tab.musicTrack;
  }

  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const index = manifest.findIndex(
    (existing) => existing.id === entry.id || existing.file === entry.file,
  );
  if (index >= 0) {
    manifest[index] = entry;
  } else {
    manifest.push(entry);
  }
  fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

  console.log(
    `wrote ${path.relative(projectRoot, outputPath)} (${tab.events.length} events) and updated manifest`,
  );
}

const importPaths = resolveImportPath(process.argv[2]);
for (const importPath of importPaths) {
  let source;
  try {
    source = JSON.parse(fs.readFileSync(importPath, 'utf8'));
  } catch (error) {
    fail(`${path.relative(projectRoot, importPath)}: ${error.message}`);
  }
  const tab = buildTab(source, importPath);
  writeTab(tab, source, importPath);
}

try {
  execFileSync('npm', ['test'], { cwd: projectRoot, stdio: 'inherit' });
} catch {
  fail('npm test failed — fix the errors above');
}
console.log(`imported ${importPaths.length} tab(s)`);
