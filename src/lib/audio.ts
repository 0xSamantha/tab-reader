let sharedContext: AudioContext | null = null;

export function getAudioContext(): AudioContext {
  if (!sharedContext) {
    sharedContext = new AudioContext();
  }
  return sharedContext;
}

export async function unlockAudioContext(): Promise<AudioContext> {
  const context = getAudioContext();
  if (context.state === 'suspended') {
    await context.resume();
  }
  return context;
}

export interface CountInOptions {
  bpm: number;
  beats: number;
  speed: number;
  onDone: () => void;
}

/**
 * Plays a one-bar click and calls onDone when the audio should begin.
 * Clicks are spaced at the song tempo scaled by the chosen speed.
 */
export function scheduleCountIn(options: CountInOptions): () => void {
  const context = getAudioContext();
  const beatSeconds = 60 / options.bpm / options.speed;
  const startAt = context.currentTime + 0.08;
  const oscillators: OscillatorNode[] = [];

  for (let beat = 0; beat < options.beats; beat += 1) {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    const when = startAt + beat * beatSeconds;

    oscillator.type = 'sine';
    oscillator.frequency.value = beat === 0 ? 1560 : 1120;
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.exponentialRampToValueAtTime(beat === 0 ? 0.32 : 0.2, when + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + 0.085);

    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start(when);
    oscillator.stop(when + 0.1);
    oscillators.push(oscillator);
  }

  const totalMs = (0.08 + options.beats * beatSeconds) * 1000;
  const timer = window.setTimeout(options.onDone, totalMs);

  return () => {
    window.clearTimeout(timer);
    for (const oscillator of oscillators) {
      try {
        oscillator.stop();
      } catch {
        // Already stopped.
      }
    }
  };
}

export function applyPitchPreservingRate(audio: HTMLAudioElement, speed: number) {
  audio.playbackRate = speed;
  const legacy = audio as HTMLAudioElement & {
    mozPreservesPitch?: boolean;
    webkitPreservesPitch?: boolean;
  };
  audio.preservesPitch = true;
  legacy.mozPreservesPitch = true;
  legacy.webkitPreservesPitch = true;
}
