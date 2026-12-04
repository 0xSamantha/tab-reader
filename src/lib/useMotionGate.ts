import { useCallback, useEffect, useRef, useState } from 'react';
import { MOTION_THRESHOLDS } from './sensitivity';
import { GESTURE_ZONES, dominantZone, zoneRect } from './gesture';
import type { CameraStatus, GestureZone, Sensitivity, ZoneActivity } from '../types';

export interface MotionRegion {
  x: number;
  y: number;
  w: number;
  h: number;
}

const REGION_KEY = 'practice-follow.motion-region.v1';
const DEFAULT_REGION: MotionRegion = { x: 0.18, y: 0.28, w: 0.58, h: 0.58 };
const SMOOTHING_SECONDS = 0.22;
const STOP_DELAY_MS = 300;
const SAMPLE_INTERVAL_MS = 50;
const REGION_PIXEL_DIFF = 18;
const ZONE_DWELL_MS = 220;
const ZONE_COOLDOWN_MS = 500;

const EMPTY_ZONES: ZoneActivity = { left: 0, center: 0, right: 0 };

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function normaliseRegion(region: MotionRegion): MotionRegion {
  const w = clamp(region.w, 0.12, 1);
  const h = clamp(region.h, 0.12, 1);
  return {
    w,
    h,
    x: clamp(region.x, 0, 1 - w),
    y: clamp(region.y, 0, 1 - h),
  };
}

function loadRegion(): MotionRegion {
  try {
    const raw = sessionStorage.getItem(REGION_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (
        typeof parsed === 'object' &&
        parsed !== null &&
        ['x', 'y', 'w', 'h'].every(
          (key) =>
            typeof (parsed as Record<string, unknown>)[key] === 'number' &&
            Number.isFinite((parsed as Record<string, number>)[key]),
        )
      ) {
        return normaliseRegion(parsed as MotionRegion);
      }
    }
  } catch {
    // A blocked sessionStorage should not stop practice.
  }
  return DEFAULT_REGION;
}

function saveRegion(region: MotionRegion) {
  try {
    sessionStorage.setItem(REGION_KEY, JSON.stringify(region));
  } catch {
    // Ignore storage failures.
  }
}

function cameraMessageFor(error: unknown): string {
  const name =
    typeof error === 'object' && error !== null && 'name' in error
      ? String((error as { name: unknown }).name)
      : '';

  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return 'Camera permission denied — following the audio only.';
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError') {
    return 'No camera found — following the audio only.';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'Camera is in use elsewhere — following the audio only.';
  }
  return 'Camera unavailable — following the audio only.';
}

export interface UseMotionGateOptions {
  /** True when the camera should be open (motion gate or preview enabled). */
  active: boolean;
  sensitivity: Sensitivity;
  /** When false, zones are still measured but never fire a gesture. */
  gesturesEnabled?: boolean;
  onGesture?: (zone: GestureZone) => void;
}

export interface MotionGate {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  stream: MediaStream | null;
  cameraStatus: CameraStatus;
  cameraMessage: string | null;
  motion: number;
  isMoving: boolean;
  history: number[];
  region: MotionRegion;
  setRegion: (region: MotionRegion) => void;
  zones: ZoneActivity;
  activeZone: GestureZone | null;
  motionRef: React.RefObject<number>;
  isMovingRef: React.RefObject<boolean>;
  everSawMotionRef: React.RefObject<boolean>;
  resetDetection: () => void;
}

export function useMotionGate({
  active,
  sensitivity,
  gesturesEnabled = false,
  onGesture,
}: UseMotionGateOptions): MotionGate {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [cameraStatus, setCameraStatus] = useState<CameraStatus>('off');
  const [cameraMessage, setCameraMessage] = useState<string | null>(null);
  const [motion, setMotion] = useState(0);
  const [isMoving, setIsMoving] = useState(false);
  const [history, setHistory] = useState<number[]>([]);
  const [region, setRegionState] = useState<MotionRegion>(loadRegion);
  const [zones, setZones] = useState<ZoneActivity>(EMPTY_ZONES);
  const [activeZone, setActiveZone] = useState<GestureZone | null>(null);

  const onGestureRef = useRef(onGesture);
  const gesturesEnabledRef = useRef(gesturesEnabled);
  onGestureRef.current = onGesture;
  gesturesEnabledRef.current = gesturesEnabled;

  const regionRef = useRef(region);
  const thresholdsRef = useRef(MOTION_THRESHOLDS[sensitivity]);
  const motionRef = useRef(0);
  const isMovingRef = useRef(false);
  const everSawMotionRef = useRef(false);
  const stopSinceRef = useRef<number | null>(null);
  const historyRef = useRef<number[]>([]);
  const zonesRef = useRef<ZoneActivity>(EMPTY_ZONES);
  const candidateRef = useRef<GestureZone | null>(null);
  const candidateSinceRef = useRef<number | null>(null);
  const latchedRef = useRef(false);
  const lastFireRef = useRef(0);

  thresholdsRef.current = MOTION_THRESHOLDS[sensitivity];
  regionRef.current = region;

  const setRegion = useCallback((next: MotionRegion) => {
    const normalised = normaliseRegion(next);
    regionRef.current = normalised;
    setRegionState(normalised);
    saveRegion(normalised);
  }, []);

  const resetDetection = useCallback(() => {
    everSawMotionRef.current = false;
    stopSinceRef.current = null;
    historyRef.current = [];
    candidateRef.current = null;
    candidateSinceRef.current = null;
    latchedRef.current = false;
    setHistory([]);
    setZones(EMPTY_ZONES);
    setActiveZone(null);
  }, []);

  useEffect(() => {
    if (!active) {
      setCameraStatus('off');
      setCameraMessage(null);
      setStream(null);
      return;
    }

    let cancelled = false;
    setCameraStatus('starting');
    setCameraMessage(null);

    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraStatus('unavailable');
      setCameraMessage('Camera unavailable — following the audio only.');
      return;
    }

    navigator.mediaDevices
      .getUserMedia({
        audio: false,
        video: {
          facingMode: 'user',
          width: { ideal: 640 },
          height: { ideal: 480 },
        },
      })
      .then((mediaStream) => {
        if (cancelled) {
          mediaStream.getTracks().forEach((track) => track.stop());
          return;
        }
        setStream(mediaStream);
        setCameraStatus('ready');
      })
      .catch((error: unknown) => {
        if (cancelled) {
          return;
        }
        setStream(null);
        setCameraStatus('unavailable');
        setCameraMessage(cameraMessageFor(error));
      });

    return () => {
      cancelled = true;
    };
  }, [active]);

  useEffect(() => {
    if (cameraStatus !== 'ready') {
      motionRef.current = 0;
      isMovingRef.current = false;
      stopSinceRef.current = null;
      zonesRef.current = EMPTY_ZONES;
      candidateRef.current = null;
      candidateSinceRef.current = null;
      latchedRef.current = false;
      setMotion(0);
      setIsMoving(false);
      setZones(EMPTY_ZONES);
      setActiveZone(null);
    }
  }, [cameraStatus]);

  useEffect(() => {
    if (!stream) {
      return;
    }

    return () => {
      stream.getTracks().forEach((track) => track.stop());
    };
  }, [stream]);

  useEffect(() => {
    if (cameraStatus !== 'ready' || !active) {
      return;
    }

    const canvas = document.createElement('canvas');
    canvas.width = 160;
    canvas.height = 120;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) {
      return;
    }

    let previousGray: Uint8Array | null = null;
    let animationFrame = 0;
    let lastSample = 0;
    let lastHistoryPush = 0;

    const loop = (timestamp: number) => {
      animationFrame = requestAnimationFrame(loop);

      if (timestamp - lastSample < SAMPLE_INTERVAL_MS) {
        return;
      }
      const delta = lastSample === 0 ? SAMPLE_INTERVAL_MS / 1000 : (timestamp - lastSample) / 1000;
      lastSample = timestamp;

      const video = videoRef.current;
      if (!video || video.readyState < 2 || video.videoWidth === 0) {
        return;
      }

      const width = canvas.width;
      const height = canvas.height;
      context.drawImage(video, 0, 0, width, height);
      const frame = context.getImageData(0, 0, width, height).data;

      const gray = new Uint8Array(width * height);
      for (let i = 0, pixel = 0; i < frame.length; i += 4, pixel += 1) {
        gray[pixel] = (frame[i] * 77 + frame[i + 1] * 150 + frame[i + 2] * 29) >> 8;
      }

      if (!previousGray) {
        previousGray = gray;
        return;
      }

      const alpha = 1 - Math.exp(-delta / SMOOTHING_SECONDS);

      const nextZones: ZoneActivity = { left: 0, center: 0, right: 0 };
      for (const zone of GESTURE_ZONES) {
        const rect = zoneRect(zone);
        const zx0 = clamp(Math.floor(rect.x * width), 0, width - 1);
        const zy0 = clamp(Math.floor(rect.y * height), 0, height - 1);
        const zx1 = clamp(Math.ceil((rect.x + rect.w) * width), zx0 + 1, width);
        const zy1 = clamp(Math.ceil((rect.y + rect.h) * height), zy0 + 1, height);

        let zoneChanged = 0;
        let zoneTotal = 0;
        for (let y = zy0; y < zy1; y += 1) {
          const row = y * width;
          for (let x = zx0; x < zx1; x += 1) {
            const index = row + x;
            if (Math.abs(gray[index] - previousGray[index]) > REGION_PIXEL_DIFF) {
              zoneChanged += 1;
            }
            zoneTotal += 1;
          }
        }

        const zoneRaw = zoneTotal > 0 ? zoneChanged / zoneTotal : 0;
        nextZones[zone] = clamp(
          zonesRef.current[zone] + alpha * (zoneRaw - zonesRef.current[zone]),
          0,
          1,
        );
      }
      zonesRef.current = nextZones;

      const bounds = regionRef.current;
      const x0 = clamp(Math.floor(bounds.x * width), 0, width - 1);
      const y0 = clamp(Math.floor(bounds.y * height), 0, height - 1);
      const x1 = clamp(Math.ceil((bounds.x + bounds.w) * width), x0 + 1, width);
      const y1 = clamp(Math.ceil((bounds.y + bounds.h) * height), y0 + 1, height);

      let changed = 0;
      let total = 0;
      for (let y = y0; y < y1; y += 1) {
        const row = y * width;
        for (let x = x0; x < x1; x += 1) {
          const index = row + x;
          if (Math.abs(gray[index] - previousGray[index]) > REGION_PIXEL_DIFF) {
            changed += 1;
          }
          total += 1;
        }
      }

      previousGray = gray;

      const raw = total > 0 ? changed / total : 0;
      const smoothed = clamp(motionRef.current + alpha * (raw - motionRef.current), 0, 1);
      motionRef.current = smoothed;

      const thresholds = thresholdsRef.current;
      if (smoothed >= thresholds.play) {
        stopSinceRef.current = null;
        if (!isMovingRef.current) {
          isMovingRef.current = true;
          setIsMoving(true);
        }
        if (!everSawMotionRef.current) {
          everSawMotionRef.current = true;
        }
      } else if (smoothed <= thresholds.stop) {
        if (isMovingRef.current) {
          if (stopSinceRef.current === null) {
            stopSinceRef.current = timestamp;
          } else if (timestamp - stopSinceRef.current >= STOP_DELAY_MS) {
            stopSinceRef.current = null;
            isMovingRef.current = false;
            setIsMoving(false);
          }
        }
      } else {
        stopSinceRef.current = null;
      }

      const candidate = dominantZone(nextZones, thresholds.play * 0.9);
      if (candidate === null) {
        candidateRef.current = null;
        candidateSinceRef.current = null;
        latchedRef.current = false;
        setActiveZone(null);
      } else {
        if (candidateRef.current !== candidate) {
          candidateRef.current = candidate;
          candidateSinceRef.current = timestamp;
          latchedRef.current = false;
        }
        const since = candidateSinceRef.current ?? timestamp;
        if (
          !latchedRef.current &&
          timestamp - since >= ZONE_DWELL_MS &&
          timestamp - lastFireRef.current >= ZONE_COOLDOWN_MS
        ) {
          latchedRef.current = true;
          lastFireRef.current = timestamp;
          if (gesturesEnabledRef.current) {
            onGestureRef.current?.(candidate);
          }
        }
        setActiveZone(candidate);
      }

      setMotion(smoothed);
      setZones(nextZones);

      if (timestamp - lastHistoryPush >= 100) {
        lastHistoryPush = timestamp;
        const nextHistory = [...historyRef.current.slice(-47), smoothed];
        historyRef.current = nextHistory;
        setHistory(nextHistory);
      }
    };

    animationFrame = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(animationFrame);
    };
  }, [active, cameraStatus]);

  return {
    videoRef,
    stream,
    cameraStatus,
    cameraMessage,
    motion,
    isMoving,
    history,
    region,
    setRegion,
    zones,
    activeZone,
    motionRef,
    isMovingRef,
    everSawMotionRef,
    resetDetection,
  };
}
