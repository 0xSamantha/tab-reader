import { describe, expect, it } from 'vitest';
import { activeNoteIndices, onsetTimes } from './tab';
import type { TabEvent } from '../types';

const events: TabEvent[] = [
  { start: 0, duration: 0.5, string: 2, fret: 3 },
  { start: 0.5, duration: 0.5, string: 2, fret: 5 },
  { start: 1, duration: 0.5, string: 0, fret: 0 },
  { start: 1, duration: 0.5, string: 1, fret: 2 },
];

describe('activeNoteIndices', () => {
  it('returns nothing before the first onset', () => {
    expect(activeNoteIndices(events, -0.5)).toEqual([]);
  });

  it('lights the note at its onset while it lasts', () => {
    expect(activeNoteIndices(events, 0.1)).toEqual([0]);
  });

  it('moves to the latest onset', () => {
    expect(activeNoteIndices(events, 0.6)).toEqual([1]);
  });

  it('lights a chord together', () => {
    expect(activeNoteIndices(events, 1.2)).toEqual([2, 3]);
  });

  it('does not keep a short note lit past its duration', () => {
    expect(activeNoteIndices(events, 0.75)).toEqual([]);
  });

  it('tolerates floating point drift', () => {
    expect(activeNoteIndices(events, 0.5000001)).toEqual([1]);
  });
});

describe('onsetTimes', () => {
  it('deduplicates chord onsets and sorts them', () => {
    expect(onsetTimes(events)).toEqual([0, 0.5, 1]);
  });
});
