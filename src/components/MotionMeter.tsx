import { MOTION_THRESHOLDS } from '../lib/sensitivity';
import type { CameraStatus, Sensitivity } from '../types';

interface MotionMeterProps {
  motion: number;
  history: number[];
  sensitivity: Sensitivity;
  isMoving: boolean;
  cameraStatus: CameraStatus;
  gateOn: boolean;
}

export function MotionMeter({
  motion,
  history,
  sensitivity,
  isMoving,
  cameraStatus,
  gateOn,
}: MotionMeterProps) {
  const thresholds = MOTION_THRESHOLDS[sensitivity];
  const scale = Math.max(thresholds.play * 2.4, 0.001);
  const fill = Math.min(1, motion / scale);
  const playMark = Math.min(100, (thresholds.play / scale) * 100);
  const stopMark = Math.min(100, (thresholds.stop / scale) * 100);

  const statusLabel = !gateOn
    ? 'gate off'
    : cameraStatus !== 'ready'
      ? 'no camera'
      : isMoving
        ? 'moving'
        : 'still';

  return (
    <div className={`meter meter--${isMoving && gateOn && cameraStatus === 'ready' ? 'moving' : 'still'}`}>
      <div className="meter__head">
        <span>Motion</span>
        <span className="meter__status">{statusLabel}</span>
      </div>
      <div className="meter__bar">
        <div className="meter__fill" style={{ width: `${fill * 100}%` }} />
        <div className="meter__mark meter__mark--stop" style={{ left: `${stopMark}%` }} />
        <div className="meter__mark meter__mark--play" style={{ left: `${playMark}%` }} />
      </div>
      <div className="meter__history" aria-hidden="true">
        {history.length === 0 ? (
          <span className="meter__idle">waiting for frames</span>
        ) : (
          history.map((value, index) => (
            <i
              key={index}
              style={{ height: `${Math.max(4, Math.min(100, (value / scale) * 100))}%` }}
            />
          ))
        )}
      </div>
    </div>
  );
}
