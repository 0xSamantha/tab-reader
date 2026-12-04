import { describe, expect, it } from 'vitest';
import manifest from '../../public/tabs/index.json';
import { validateTab } from './validateTab';

const tabFiles = import.meta.glob('../../public/tabs/*.json', {
  eager: true,
  import: 'default',
}) as Record<string, unknown>;

describe('public tab files', () => {
  it('has a valid JSON file for every manifest entry', () => {
    for (const entry of manifest) {
      const path = `../../public/tabs/${entry.file}`;
      const input = tabFiles[path];
      expect(input, `Missing ${path}`).toBeDefined();

      const result = validateTab(input);
      expect(result.errors, `${entry.file}: ${result.errors.join(' ')}`).toEqual([]);
      expect(result.tab?.id).toBe(entry.id);
      expect(result.tab?.title).toBe(entry.title);
      if (entry.musicTrack) expect(result.tab?.musicTrack).toBe(entry.musicTrack);
    }
  });

  it('does not leave unlisted tab JSON files in the player directory', () => {
    const listed = new Set(manifest.map((entry) => entry.file));
    const unlisted = Object.keys(tabFiles)
      .filter((path) => !path.endsWith('/index.json'))
      .filter((path) => !listed.has(path.split('/').pop() ?? ''));
    expect(unlisted).toEqual([]);
  });
});
