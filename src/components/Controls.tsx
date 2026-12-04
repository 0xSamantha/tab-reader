import type {
  CameraStatus,
  FreezeBehavior,
  PlayerState,
  Sensitivity,
} from '../types';
import { GESTURE_STEP_OPTIONS } from '../lib/gesture';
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
  gestures: boolean;
  gestureStep: number;
  musicMode: boolean;
  musicState: string | null;
  musicTrack: string | null;
  musicError: string | null;
  autoMatch: boolean;
  musicOnly: boolean;
  onPlay: () => void;
  onPause: () => void;
  onRestart: () => void;
  onSpeed: (speed: number) => void;
  onCountIn: (value: boolean) => void;
  onMotionGate: (value: boolean) => void;
  onFreezeBehavior: (value: FreezeBehavior) => void;
  onSensitivity: (value: Sensitivity) => void;
  onPreviewVisible: (value: boolean) => void;
  onGestures: (value: boolean) => void;
  onGestureStep: (value: number) => void;
  onMusicMode: (value: boolean) => void;
  onPrevious: () => void;
  onNext: () => void;
  onAutoMatch: (value: boolean) => void;
  onMusicOnly: (value: boolean) => void;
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
  gestures,
  gestureStep,
  musicMode,
  musicState,
  musicTrack,
  musicError,
  autoMatch,
  musicOnly,
  onPlay,
  onPause,
  onRestart,
  onSpeed,
  onCountIn,
  onMotionGate,
  onFreezeBehavior,
  onSensitivity,
  onPreviewVisible,
  onGestures,
  onGestureStep,
  onMusicMode,
  onPrevious,
  onNext,
  onAutoMatch,
  onMusicOnly,
}: ControlsProps) {
  const playDisabled = musicMode
    ? false
    : !canPlay || state === 'playing' || state === 'count-in';
  const pauseDisabled = musicMode
    ? false
    : state === 'idle' || state === 'paused' || state === 'ended';
  const cameraFallback =
    motionGate && cameraStatus === 'unavailable' ? cameraMessage : null;

  return (
    <section className="panel" aria-label="Practice controls">
      <div className="transport">
        {musicMode ? (
          <>
            <button type="button" className="btn" onClick={onPrevious}>
              <span className="btn__icon" aria-hidden="true">
                ⏮
              </span>
              Previous
            </button>
            <button type="button" className="btn btn--primary" onClick={onPlay}>
              <span className="btn__icon" aria-hidden="true">
                ⏯
              </span>
              Play / Pause
            </button>
            <button type="button" className="btn" onClick={onNext}>
              <span className="btn__icon" aria-hidden="true">
                ⏭
              </span>
              Next
            </button>
          </>
        ) : (
          <>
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
          </>
        )}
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
        <Segmented
          label="Gesture step"
          hint="rewind / forward jump"
          value={String(gestureStep)}
          options={GESTURE_STEP_OPTIONS.map((seconds) => ({
            value: String(seconds),
            label: `${seconds}s`,
          }))}
          onChange={(value) => onGestureStep(Number(value))}
          disabled={!gestures}
        />
      </div>

      <div className="toggles">
        <Toggle
          label="Control Apple Music"
          hint="gestures drive Music.app through the local bridge"
          checked={musicMode}
          onChange={onMusicMode}
        />
        <Toggle
          label="Auto-match tabs"
          hint="switch to the tab for the playing song; hide it when none matches"
          checked={autoMatch}
          onChange={onAutoMatch}
          disabled={!musicMode}
        />
        <Toggle
          label="Music only"
          hint="hide the tab even when a song matches"
          checked={musicOnly}
          onChange={onMusicOnly}
          disabled={!musicMode}
        />
        <Toggle label="Count-in" hint="one bar before the song" checked={countIn} onChange={onCountIn} />
        <Toggle
          label="Motion gate"
          hint="freeze the highlight when the hand stops"
          checked={motionGate}
          onChange={onMotionGate}
        />
        <Toggle
          label="Gesture zones"
          hint={
            musicMode
              ? 'top-left previous · top-center pause · top-right next'
              : 'top-left rewind · top-center pause · top-right forward'
          }
          checked={gestures}
          onChange={onGestures}
        />
        <Toggle
          label="Camera preview"
          hint="dim live view with the hand region outlined"
          checked={previewVisible}
          onChange={onPreviewVisible}
        />
      </div>

      {cameraFallback ? <p className="inline-warning">{cameraFallback}</p> : null}

      {musicMode ? (
        musicError ? (
          <p className="inline-warning">
            Music bridge: {musicError} Run `npm run music-bridge` and keep it running.
          </p>
        ) : (
          <p className="music-status">
            {musicState ? `Apple Music: ${musicState}` : 'Waiting for Apple Music…'}
            {musicTrack ? ` · ${musicTrack}` : ''}
          </p>
        )
      ) : null}
    </section>
  );
}
