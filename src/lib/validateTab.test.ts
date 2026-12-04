import { describe, expect, it } from 'vitest';
import { validateTab } from './validateTab';

function validTab() {
  return {
    id: 'test',
    title: 'Test',
    artist: 'Nobody',
    instrument: 'bass',
    tuning: ['G', 'D', 'A', 'E'],
    audioUrl: '/audio/test.mp3',
    bpm: 100,
    beatsPerBar: 4,
    events: [
      { start: 0, duration: 0.4, string: 2, fret: 3 },
      { start: 0.5, duration: 0.4, string: 3, fret: 5 },
    ],
  };
}

describe('validateTab', () => {
  it('accepts a complete tab', () => {
    const result = validateTab(validTab());
    expect(result.ok).toBe(true);
    expect(result.tab?.events).toHaveLength(2);
    expect(result.errors).toEqual([]);
  });

  it('names a missing field', () => {
    const input = validTab();
    delete (input as Record<string, unknown>).title;
    const result = validateTab(input);
    expect(result.ok).toBe(false);
    expect(result.errors).toContain('Missing field: title');
  });

  it('rejects a tab with no notes', () => {
    const result = validateTab({ ...validTab(), events: [] });
    expect(result.ok).toBe(false);
    expect(result.errors.join(' ')).toContain('at least one note');
  });

  it('accepts an Apple Music tab with no local audio file', () => {
    const input = validTab();
    delete (input as Record<string, unknown>).audioUrl;
    (input as Record<string, unknown>).musicTrack = 'Test Song';
    const result = validateTab(input);
    expect(result.ok).toBe(true);
    expect(result.tab?.audioUrl).toBe('');
    expect(result.tab?.musicTrack).toBe('Test Song');
  });

  it('rejects a tab with no audio and no Music track', () => {
    const input = validTab();
    delete (input as Record<string, unknown>).audioUrl;
    const result = validateTab(input);
    expect(result.ok).toBe(false);
    expect(result.errors.join(' ')).toContain('musicTrack');
  });

  it('rejects an empty audio url', () => {
    const result = validateTab({ ...validTab(), audioUrl: '' });
    expect(result.ok).toBe(false);
    expect(result.errors.join(' ')).toContain('audioUrl is empty');
  });

  it('rejects a string index outside the tuning', () => {
    const result = validateTab({
      ...validTab(),
      events: [{ start: 0, duration: 0.4, string: 4, fret: 3 }],
    });
    expect(result.ok).toBe(false);
    expect(result.errors.join(' ')).toContain('outside the tuning');
  });

  it('rejects overlapping notes on the same string', () => {
    const result = validateTab({
      ...validTab(),
      events: [
        { start: 0, duration: 2, string: 2, fret: 3 },
        { start: 1, duration: 0.4, string: 2, fret: 5 },
      ],
    });
    expect(result.ok).toBe(false);
    expect(result.errors.join(' ')).toContain('Events overlap on string 2');
  });

  it('allows a chord on different strings', () => {
    const result = validateTab({
      ...validTab(),
      events: [
        { start: 1, duration: 0.4, string: 0, fret: 0 },
        { start: 1, duration: 0.4, string: 1, fret: 0 },
      ],
    });
    expect(result.ok).toBe(true);
  });

  it('rejects a non-positive duration', () => {
    const result = validateTab({
      ...validTab(),
      events: [{ start: 0, duration: 0, string: 2, fret: 3 }],
    });
    expect(result.ok).toBe(false);
    expect(result.errors.join(' ')).toContain('duration must be more than zero');
  });
});
