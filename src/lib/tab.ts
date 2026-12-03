import type { Tab, TabEvent } from '../types';

const EPSILON = 1e-4;

export function lastEventEnd(events: TabEvent[]): number {
  return events.reduce((end, event) => Math.max(end, event.start + event.duration), 0);
}

export function lastOnset(events: TabEvent[]): number {
  return events.reduce((start, event) => Math.max(start, event.start), 0);
}

/**
 * The audio clock is the source of truth. At any time we light the latest
 * onset at or before the clock, for as long as those notes last.
 */
export function activeNoteIndices(events: TabEvent[], time: number): number[] {
  let latestStart = Number.NEGATIVE_INFINITY;

  for (const event of events) {
    if (event.start <= time + EPSILON && event.start > latestStart) {
      latestStart = event.start;
    }
  }

  if (!Number.isFinite(latestStart)) {
    return [];
  }

  const active: number[] = [];
  events.forEach((event, index) => {
    const sameOnset = Math.abs(event.start - latestStart) <= EPSILON;
    const stillLit = time <= event.start + event.duration + EPSILON;
    if (sameOnset && stillLit) {
      active.push(index);
    }
  });

  return active;
}

export function onsetTimes(events: TabEvent[]): number[] {
  const seen = new Set<string>();
  const times: number[] = [];
  for (const event of events) {
    const key = event.start.toFixed(4);
    if (!seen.has(key)) {
      seen.add(key);
      times.push(event.start);
    }
  }
  return times.sort((a, b) => a - b);
}

export function barLengthSeconds(tab: Pick<Tab, 'bpm' | 'beatsPerBar'>): number {
  return (60 / tab.bpm) * tab.beatsPerBar;
}
