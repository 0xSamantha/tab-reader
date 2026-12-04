import type { GestureZone, ZoneActivity } from '../types';

/** Normalised band across the top of the camera frame where gestures happen. */
export const GESTURE_BAND = { x: 0.08, y: 0.05, w: 0.84, h: 0.34 } as const;

export const GESTURE_ZONES: GestureZone[] = ['left', 'center', 'right'];

export const GESTURE_ZONE_LABELS: Record<GestureZone, string> = {
  left: 'Rewind',
  center: 'Pause',
  right: 'Forward',
};

export const GESTURE_ZONE_GLYPHS: Record<GestureZone, string> = {
  left: '⏪',
  center: '⏯',
  right: '⏩',
};

export const MUSIC_ZONE_LABELS: Record<GestureZone, string> = {
  left: 'Previous',
  center: 'Pause',
  right: 'Next',
};

export const MUSIC_ZONE_GLYPHS: Record<GestureZone, string> = {
  left: '⏮',
  center: '⏯',
  right: '⏭',
};

/** How far one rewind/forward gesture moves the playhead. */
export const GESTURE_STEP_OPTIONS = [2, 5, 10] as const;

export interface ZoneRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const ZONE_WIDTH = GESTURE_BAND.w / GESTURE_ZONES.length;

export function zoneRect(zone: GestureZone): ZoneRect {
  const index = GESTURE_ZONES.indexOf(zone);
  return {
    x: GESTURE_BAND.x + index * ZONE_WIDTH,
    y: GESTURE_BAND.y,
    w: ZONE_WIDTH,
    h: GESTURE_BAND.h,
  };
}

/**
 * Picks the zone a hand is most likely in. The winning zone must clear the
 * absolute threshold and beat the runner-up by `dominance`, so a stray flick
 * in two zones at once does not fire a command.
 */
export function dominantZone(
  activity: ZoneActivity,
  threshold: number,
  dominance = 1.35,
): GestureZone | null {
  let best: GestureZone | null = null;
  let bestValue = -1;
  let secondValue = -1;

  for (const zone of GESTURE_ZONES) {
    const value = activity[zone];
    if (value > bestValue) {
      secondValue = bestValue;
      bestValue = value;
      best = zone;
    } else if (value > secondValue) {
      secondValue = value;
    }
  }

  if (best === null || bestValue < threshold) {
    return null;
  }
  if (secondValue > 0 && bestValue < secondValue * dominance) {
    return null;
  }
  return best;
}

export function seekTarget(base: number, delta: number, duration: number): number {
  const upper = Number.isFinite(duration) && duration > 0 ? duration : Number.POSITIVE_INFINITY;
  return Math.min(Math.max(0, base + delta), upper);
}
