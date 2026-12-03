import type { CameraStatus, PlayerState } from '../types';

const STATE_LABEL: Record<PlayerState, string> = {
  idle: 'idle',
  'count-in': 'count-in',
  playing: 'playing',
  held: 'held',
  paused: 'paused',
  ended: 'ended',
};

const CAMERA_LABEL: Record<CameraStatus, string> = {
  off: 'camera off',
  starting: 'camera starting',
  ready: 'camera ready',
  unavailable: 'camera-unavailable',
};

interface StateBadgeProps {
  state: PlayerState;
  cameraStatus: CameraStatus;
}

export function StateBadge({ state, cameraStatus }: StateBadgeProps) {
  return (
    <div className="state-badges">
      <span className={`state-badge state-badge--${state}`}>{STATE_LABEL[state]}</span>
      <span className={`state-badge state-badge--${cameraStatus}`}>
        {CAMERA_LABEL[cameraStatus]}
      </span>
    </div>
  );
}
