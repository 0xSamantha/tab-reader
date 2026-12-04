import { describe, expect, it } from 'vitest';
import { dominantZone, seekTarget, zoneRect, GESTURE_BAND } from './gesture';
import type { ZoneActivity } from '../types';

function activity(left: number, center: number, right: number): ZoneActivity {
  return { left, center, right };
}

describe('dominantZone', () => {
  it('returns null when every zone is below the threshold', () => {
    expect(dominantZone(activity(0.01, 0.01, 0.01), 0.02)).toBeNull();
  });

  it('picks the zone with the most activity', () => {
    expect(dominantZone(activity(0.01, 0.08, 0.02), 0.02)).toBe('center');
  });

  it('rejects a tie between two active zones', () => {
    expect(dominantZone(activity(0.09, 0.085, 0.01), 0.02)).toBeNull();
  });

  it('ignores the runner-up when the winner is clearly dominant', () => {
    expect(dominantZone(activity(0.09, 0.03, 0.01), 0.02)).toBe('left');
  });
});

describe('seekTarget', () => {
  it('never seeks before the start', () => {
    expect(seekTarget(1, -5, 20)).toBe(0);
  });

  it('never seeks past the end', () => {
    expect(seekTarget(18, 5, 20)).toBe(20);
  });

  it('allows free seeking when the duration is unknown', () => {
    expect(seekTarget(10, 5, Number.POSITIVE_INFINITY)).toBe(15);
  });
});

describe('zoneRect', () => {
  it('lays the three zones out inside the band', () => {
    const left = zoneRect('left');
    const center = zoneRect('center');
    const right = zoneRect('right');

    expect(left.x).toBeCloseTo(GESTURE_BAND.x);
    expect(right.x + right.w).toBeCloseTo(GESTURE_BAND.x + GESTURE_BAND.w);
    expect(center.x).toBeCloseTo(left.x + left.w);
    expect(left.y).toBe(GESTURE_BAND.y);
    expect(left.h).toBe(GESTURE_BAND.h);
  });
});
