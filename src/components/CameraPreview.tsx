import { useEffect, useRef } from 'react';
import type { CameraStatus, GestureZone, ZoneActivity } from '../types';
import type { MotionRegion } from '../lib/useMotionGate';
import {
  GESTURE_ZONES,
  GESTURE_ZONE_GLYPHS,
  GESTURE_ZONE_LABELS,
  MUSIC_ZONE_GLYPHS,
  MUSIC_ZONE_LABELS,
  zoneRect,
} from '../lib/gesture';

interface CameraPreviewProps {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  stream: MediaStream | null;
  status: CameraStatus;
  message: string | null;
  region: MotionRegion;
  zones: ZoneActivity;
  activeZone: GestureZone | null;
  gesturesEnabled: boolean;
  musicMode: boolean;
  visible: boolean;
  onRegionChange: (region: MotionRegion) => void;
}

interface DragState {
  pointerX: number;
  pointerY: number;
  region: MotionRegion;
  bounds: DOMRect;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function CameraPreview({
  videoRef,
  stream,
  status,
  message,
  region,
  zones,
  activeZone,
  gesturesEnabled,
  musicMode,
  visible,
  onRegionChange,
}: CameraPreviewProps) {
  const zoneLabels = musicMode ? MUSIC_ZONE_LABELS : GESTURE_ZONE_LABELS;
  const zoneGlyphs = musicMode ? MUSIC_ZONE_GLYPHS : GESTURE_ZONE_GLYPHS;
  const frameRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragState | null>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) {
      return;
    }
    if (video.srcObject !== stream) {
      video.srcObject = stream;
    }
    if (stream) {
      void video.play().catch(() => {
        // Muted autoplay is allowed; a failure here only affects the preview.
      });
    }
  }, [stream, videoRef]);

  function handlePointerDown(event: React.PointerEvent<HTMLDivElement>) {
    const frame = frameRef.current;
    if (!frame) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      pointerX: event.clientX,
      pointerY: event.clientY,
      region,
      bounds: frame.getBoundingClientRect(),
    };
  }

  function handlePointerMove(event: React.PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag) {
      return;
    }
    event.preventDefault();
    const dx = (event.clientX - drag.pointerX) / drag.bounds.width;
    const dy = (event.clientY - drag.pointerY) / drag.bounds.height;
    onRegionChange({
      ...drag.region,
      x: clamp(drag.region.x + dx, 0, 1 - drag.region.w),
      y: clamp(drag.region.y + dy, 0, 1 - drag.region.h),
    });
  }

  function handlePointerUp(event: React.PointerEvent<HTMLDivElement>) {
    if (dragRef.current) {
      dragRef.current = null;
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
    }
  }

  const ready = status === 'ready';

  return (
    <div className={`camera${visible ? '' : ' camera--hidden'}`}>
      <div className="camera__frame" ref={frameRef}>
        <video
          ref={videoRef}
          className="camera__video"
          autoPlay
          playsInline
          muted
          aria-hidden="true"
        />
        {ready && gesturesEnabled ? (
          <div className="camera__zones" aria-hidden="true">
            {GESTURE_ZONES.map((zone) => {
              const rect = zoneRect(zone);
              const level = Math.min(1, zones[zone] * 12);
              return (
                <div
                  key={zone}
                  className={`camera__zone${activeZone === zone ? ' is-active' : ''}`}
                  style={{
                    left: `${rect.x * 100}%`,
                    top: `${rect.y * 100}%`,
                    width: `${rect.w * 100}%`,
                    height: `${rect.h * 100}%`,
                  }}
                >
                  <span>
                    <em aria-hidden="true">{zoneGlyphs[zone]}</em>
                    {zoneLabels[zone]}
                  </span>
                  <i className="camera__zone-level" style={{ transform: `scaleX(${level})` }} />
                </div>
              );
            })}
          </div>
        ) : null}
        {ready ? (
          <div
            className="camera__region"
            style={{
              left: `${region.x * 100}%`,
              top: `${region.y * 100}%`,
              width: `${region.w * 100}%`,
              height: `${region.h * 100}%`,
            }}
            role="slider"
            aria-label="Picking hand region"
            aria-valuetext="Drag to move the picking hand region"
            tabIndex={0}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
          >
            <span>picking hand</span>
          </div>
        ) : null}

        {!ready ? (
          <div className="camera__notice">
            <strong>{status === 'starting' ? 'Opening camera…' : 'Camera off'}</strong>
            <p>{message ?? 'Turn on motion gate or show the preview to use the camera.'}</p>
          </div>
        ) : null}
      </div>
      <p className="camera__hint">
        {gesturesEnabled
          ? musicMode
            ? 'Move a hand into a top zone: left is previous, center pauses, right is next. Drag the box over your picking hand.'
            : 'Move a hand into a top zone: left rewinds, center pauses, right forwards. Drag the box over your picking hand.'
          : 'Drag the box over your picking hand. The video never leaves this tab.'}
      </p>
    </div>
  );
}
