import { useEffect, useRef } from 'react';
import type { CameraStatus } from '../types';
import type { MotionRegion } from '../lib/useMotionGate';

interface CameraPreviewProps {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  stream: MediaStream | null;
  status: CameraStatus;
  message: string | null;
  region: MotionRegion;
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
  visible,
  onRegionChange,
}: CameraPreviewProps) {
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
        Drag the box over your picking hand. The video never leaves this tab.
      </p>
    </div>
  );
}
