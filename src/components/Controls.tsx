import type {
  CameraStatus,
  FreezeBehavior,
  PlayerState,
  Sensitivity,
} from '../types';
import { Segmented, Toggle } from './ui';

interface ControlsProps {
  state: PlayerState;
  speed: number;
  countIn: boolean;
  motionGate: boolean;
  freezeBehavior: FreezeBehavior;
  sensitivity: Sensitivity;
  previewVisible: boolean;
  cameraStatus: CameraStatus;
  cameraMessage: string | null;
  canPlay: boolean;
  onPlay: () => void;
  onPause: () => void;
  onRestart: () => void;
  onSpeed: (speed: number) => void;
  onCountIn: (value: boolean) => void;
  onMotionGate: (value: boolean) => void;
  onFreezeBehavior: (value: FreezeBehavior) => void;
  onSensitivity: (value: Sensitivity) => void;
  onPreviewVisible: (value: boolean) => void;
}

export function Controls({
  state,
  speed,
  countIn,
  motionGate,
  freezeBehavior,
  sensitivity,
  previewVisible,
  cameraStatus,
  cameraMessage,
  canPlay,
  onPlay,
  onPause,
  onRestart,
  onSpeed,
  onCountIn,
  onMotionGate,
  onFreezeBehavior,
  onSensitivity,
  onPreviewVisible,
}: ControlsProps) {
  const playDisabled = !canPlay || state === 'playing' || state === 'count-in';
  const pauseDisabled = state === 'idle' || state === 'paused' || state === 'ended';
  const cameraFallback =
    motionGate && cameraStatus === 'unavailable' ? cameraMessage : null;

  return (
    <section className="panel" aria-label="Practice controls">
      <div className="transport">
        <button
          type="button"
          className="btn btn--primary"
          onClick={onPlay}
          disabled={playDisabled}
        >
          <span className="btn__icon" aria-hidden="true">
            ▶
          </span>
          {state === 'held' ? 'Resume' : state === 'paused' ? 'Resume' : 'Play'}
        </button>
        <button
          type="button"
          className="btn"
          onClick={onPause}
          disabled={pauseDisabled}
        >
          <span className="btn__icon" aria-hidden="true">
            ❚❚
          </span>
          Pause
        </button>
        <button type="button" className="btn" onClick={onRestart} disabled={!canPlay}>
          <span className="btn__icon" aria-hidden="true">
            ↺
          </span>
          Restart
        </button>
      </div>

      <div className="controls-grid">
        <Segmented
          label="Speed"
          hint="pitch stays the same"
          value={String(speed)}
          options={[
            { value: '0.5', label: '0.5×' },
            { value: '0.75', label: '0.75×' },
            { value: '1', label: '1×' },
          ]}
          onChange={(value) => onSpeed(Number(value))}
        />
        <Segmented
          label="Freeze behavior"
          hint={freezeBehavior === 'hold' ? 'audio keeps running' : 'both pause together'}
          value={freezeBehavior}
          options={[
            { value: 'hold', label: 'Hold highlight' },
            { value: 'pause', label: 'Pause audio too' },
          ]}
          onChange={onFreezeBehavior}
        />
        <Segmented
          label="Motion sensitivity"
          hint="changes both thresholds"
          value={sensitivity}
          options={[
            { value: 'low', label: 'Low' },
            { value: 'medium', label: 'Medium' },
            { value: 'high', label: 'High' },
          ]}
          onChange={onSensitivity}
          disabled={!motionGate}
        />
      </div>

      <div className="toggles">
        <Toggle label="Count-in" hint="one bar before the song" checked={countIn} onChange={onCountIn} />
        <Toggle
          label="Motion gate"
          hint="freeze the highlight when the hand stops"
          checked={motionGate}
          onChange={onMotionGate}
        />
        <Toggle
          label="Camera preview"
          hint="dim live view with the hand region outlined"
          checked={previewVisible}
          onChange={onPreviewVisible}
        />
      </div>

      {cameraFallback ? <p className="inline-warning">{cameraFallback}</p> : null}
    </section>
  );
}
