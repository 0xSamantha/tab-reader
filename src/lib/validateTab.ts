import type { Instrument, Tab, TabEvent } from '../types';

export interface ValidationResult {
  ok: boolean;
  tab?: Tab;
  errors: string[];
}

const REQUIRED_FIELDS = [
  'id',
  'title',
  'artist',
  'instrument',
  'tuning',
  'bpm',
  'beatsPerBar',
  'events',
] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

/**
 * Validates a practice piece. The sheet is all-or-nothing: if any field is
 * wrong the caller should show the named errors instead of a partial tab.
 */
export function validateTab(input: unknown): ValidationResult {
  if (!isRecord(input)) {
    return { ok: false, errors: ['Tab file must be a JSON object.'] };
  }

  const errors: string[] = [];

  for (const field of REQUIRED_FIELDS) {
    if (!(field in input)) {
      errors.push(`Missing field: ${field}`);
    }
  }

  const id = input.id;
  if ('id' in input && !isNonEmptyString(id)) {
    errors.push('Field id must be a non-empty string.');
  }

  const title = input.title;
  if ('title' in input && !isNonEmptyString(title)) {
    errors.push('Field title must be a non-empty string.');
  }

  const artist = input.artist;
  if ('artist' in input && !isNonEmptyString(artist)) {
    errors.push('Field artist must be a non-empty string.');
  }

  let instrument: Instrument | undefined;
  if ('instrument' in input) {
    if (input.instrument === 'guitar' || input.instrument === 'bass') {
      instrument = input.instrument;
    } else {
      errors.push('Field instrument must be "guitar" or "bass".');
    }
  }

  let tuning: string[] | undefined;
  if ('tuning' in input) {
    if (
      Array.isArray(input.tuning) &&
      input.tuning.length > 0 &&
      input.tuning.every((note) => isNonEmptyString(note))
    ) {
      tuning = input.tuning.map((note) => (note as string).trim());
    } else {
      errors.push('Field tuning must be a non-empty array of note names.');
    }
  }

  let audioUrl: string | undefined;
  const audioUrlProvided = 'audioUrl' in input;
  if (audioUrlProvided && isNonEmptyString(input.audioUrl)) {
    audioUrl = input.audioUrl;
  }

  let musicTrack: string | undefined;
  if ('musicTrack' in input && input.musicTrack !== undefined) {
    if (isNonEmptyString(input.musicTrack)) {
      musicTrack = input.musicTrack.trim();
    } else {
      errors.push('Field musicTrack must be a non-empty string when present.');
    }
  }

  if (!audioUrl && !musicTrack) {
    errors.push(
      audioUrlProvided
        ? 'Missing audio: audioUrl is empty.'
        : 'Missing audio: provide audioUrl or musicTrack (Apple Music).',
    );
  }

  let bpm: number | undefined;
  if ('bpm' in input) {
    if (isFiniteNumber(input.bpm) && input.bpm > 0) {
      bpm = input.bpm;
    } else {
      errors.push('Field bpm must be a positive number.');
    }
  }

  let beatsPerBar: number | undefined;
  if ('beatsPerBar' in input) {
    if (
      isFiniteNumber(input.beatsPerBar) &&
      Number.isInteger(input.beatsPerBar) &&
      input.beatsPerBar > 0 &&
      input.beatsPerBar <= 16
    ) {
      beatsPerBar = input.beatsPerBar;
    } else {
      errors.push('Field beatsPerBar must be a whole number from 1 to 16.');
    }
  }

  let events: TabEvent[] | undefined;
  if ('events' in input) {
    if (!Array.isArray(input.events)) {
      errors.push('Field events must be an array of notes.');
    } else if (input.events.length === 0) {
      errors.push('Missing notes: events must contain at least one note.');
    } else {
      events = [];
      const parsed: TabEvent[] = [];

      input.events.forEach((rawEvent, index) => {
        const label = `Event ${index + 1}`;
        if (!isRecord(rawEvent)) {
          errors.push(`${label}: must be an object.`);
          return;
        }

        const missing = ['start', 'duration', 'string', 'fret'].filter(
          (field) => !(field in rawEvent),
        );
        if (missing.length > 0) {
          errors.push(`${label}: missing field ${missing.join(', ')}.`);
          return;
        }

        const { start, duration, string, fret } = rawEvent;
        let valid = true;

        if (!isFiniteNumber(start) || start < 0) {
          errors.push(`${label}: start must be zero or more seconds.`);
          valid = false;
        }
        if (!isFiniteNumber(duration) || duration <= 0) {
          errors.push(`${label}: duration must be more than zero seconds.`);
          valid = false;
        }
        if (!isFiniteNumber(string) || !Number.isInteger(string) || string < 0) {
          errors.push(`${label}: string must be a whole number of zero or more.`);
          valid = false;
        }
        if (!isFiniteNumber(fret) || !Number.isInteger(fret) || fret < 0) {
          errors.push(`${label}: fret must be a whole number of zero or more.`);
          valid = false;
        }

        if (valid) {
          if (tuning && (string as number) >= tuning.length) {
            errors.push(
              `${label}: string ${string} is outside the tuning (0–${tuning.length - 1}).`,
            );
            valid = false;
          }
        }

        if (valid) {
          parsed.push({
            start: start as number,
            duration: duration as number,
            string: string as number,
            fret: fret as number,
          });
        }
      });

      const byString = new Map<number, { event: TabEvent; index: number }[]>();
      parsed.forEach((event, index) => {
        const list = byString.get(event.string) ?? [];
        list.push({ event, index });
        byString.set(event.string, list);
      });

      for (const [stringIndex, list] of byString) {
        list.sort((a, b) => a.event.start - b.event.start);
        for (let i = 1; i < list.length; i += 1) {
          const previous = list[i - 1];
          const current = list[i];
          if (current.event.start < previous.event.start + previous.event.duration - 1e-6) {
            errors.push(
              `Events overlap on string ${stringIndex}: event ${current.index + 1} starts before event ${previous.index + 1} ends.`,
            );
          }
        }
      }

      if (parsed.length > 0) {
        parsed.sort((a, b) => a.start - b.start || a.string - b.string);
        events = parsed;
      }
    }
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    errors: [],
    tab: {
      id: id as string,
      title: title as string,
      artist: artist as string,
      instrument: instrument as Instrument,
      tuning: tuning as string[],
      audioUrl: audioUrl ?? '',
      ...(musicTrack ? { musicTrack } : {}),
      bpm: bpm as number,
      beatsPerBar: beatsPerBar as number,
      events: events as TabEvent[],
    },
  };
}
