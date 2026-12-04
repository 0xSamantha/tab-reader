export type Instrument = 'guitar' | 'bass';

export interface TabEvent {
  /** Seconds into the audio file. */
  start: number;
  /** Seconds the note should stay lit. */
  duration: number;
  /** 0 is the top printed line of the tab. */
  string: number;
  fret: number;
}

export interface Tab {
  id: string;
  title: string;
  artist: string;
  instrument: Instrument;
  /** Open-string names, top printed line first. */
  tuning: string[];
  audioUrl: string;
  /** Exact Apple Music track title this tab follows, when known. */
  musicTrack?: string;
  bpm: number;
  beatsPerBar: number;
  events: TabEvent[];
}

export type PlayerState = 'idle' | 'count-in' | 'playing' | 'held' | 'paused' | 'ended';

export type CameraStatus = 'off' | 'starting' | 'ready' | 'unavailable';

export type FreezeBehavior = 'hold' | 'pause';

export type Sensitivity = 'low' | 'medium' | 'high';

export type GestureZone = 'left' | 'center' | 'right';

export type ZoneActivity = Record<GestureZone, number>;

export interface TabSummary {
  id: string;
  title: string;
  file: string;
  musicTrack?: string;
}
