import { describe, expect, it } from 'vitest';
import { normaliseTrackName, tabMatchesMusic } from './trackMatch';

describe('normaliseTrackName', () => {
  it('ignores case, punctuation, and bracketed suffixes', () => {
    expect(normaliseTrackName('First Light (Remastered 2011)')).toBe('first light');
  });

  it('drops feature credits and visualiser tags', () => {
    expect(normaliseTrackName('Low Tide feat. Someone [Official Video]')).toBe('low tide');
  });
});

describe('tabMatchesMusic', () => {
  it('matches an explicit musicTrack', () => {
    expect(
      tabMatchesMusic({ title: 'My Chart', musicTrack: 'Open Road' }, 'Open Road'),
    ).toBe(true);
  });

  it('falls back to the tab title', () => {
    expect(tabMatchesMusic({ title: 'Open Road' }, 'Open Road (Remastered)')).toBe(true);
  });

  it('does not match a different song', () => {
    expect(tabMatchesMusic({ title: 'First Light' }, 'Low Tide')).toBe(false);
  });

  it('rejects empty track names', () => {
    expect(tabMatchesMusic({ title: 'First Light' }, '')).toBe(false);
  });
});
