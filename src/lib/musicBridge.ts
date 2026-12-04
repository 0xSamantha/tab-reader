import type { GestureZone } from '../types';

export const MUSIC_BRIDGE_URL =
  (import.meta.env.VITE_MUSIC_BRIDGE_URL as string | undefined) ?? 'http://127.0.0.1:8787';

export type MusicCommand = 'playpause' | 'previous' | 'next';

export interface MusicStatus {
  state: string;
  position: number;
  duration: number;
  track: string;
  playing: boolean;
}

interface CommandResponse {
  ok: boolean;
  command: MusicCommand;
  gapMs?: number;
}

const REQUEST_TIMEOUT_MS = 4000;

export function commandForZone(zone: GestureZone): MusicCommand {
  if (zone === 'left') {
    return 'previous';
  }
  if (zone === 'right') {
    return 'next';
  }
  return 'playpause';
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(`${MUSIC_BRIDGE_URL}${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(init?.headers ?? {}),
      },
      signal: controller.signal,
    });

    const payload = (await response.json().catch(() => ({}))) as {
      ok?: boolean;
      error?: string;
    };

    if (!response.ok || payload.ok === false) {
      throw new Error(payload.error ?? `Music bridge returned HTTP ${response.status}.`);
    }

    return payload as T;
  } finally {
    window.clearTimeout(timer);
  }
}

export async function fetchMusicStatus(): Promise<MusicStatus> {
  const payload = await request<MusicStatus & { ok: boolean }>('/status');
  return {
    state: payload.state,
    position: Number.isFinite(payload.position) ? payload.position : 0,
    duration: Number.isFinite(payload.duration) ? payload.duration : 0,
    track: payload.track,
    playing: Boolean(payload.playing),
  };
}

export async function sendMusicCommand(command: MusicCommand): Promise<CommandResponse> {
  return request<CommandResponse>('/command', {
    method: 'POST',
    body: JSON.stringify({ command }),
  });
}
