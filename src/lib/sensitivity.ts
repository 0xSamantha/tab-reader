import type { Sensitivity } from '../types';

export interface MotionThresholds {
  /** Smoothed motion at or above this counts as playing. */
  play: number;
  /** Smoothed motion at or below this starts the stop timer. */
  stop: number;
}

/**
 * Motion is the fraction of pixels in the hand region that changed between
 * frames. The two thresholds create hysteresis so the highlight does not
 * flicker on the boundary.
 */
export const MOTION_THRESHOLDS: Record<Sensitivity, MotionThresholds> = {
  high: { play: 0.012, stop: 0.005 },
  medium: { play: 0.025, stop: 0.011 },
  low: { play: 0.05, stop: 0.022 },
};

export const SENSITIVITY_LABELS: Record<Sensitivity, string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
};
