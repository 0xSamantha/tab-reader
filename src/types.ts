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
  bpm: number;
  beatsPerBar: number;
  events: TabEvent[];
}

export type PlayerState = 'idle' | 'count-in' | 'playing' | 'held' | 'paused' | 'ended';

export type CameraStatus = 'off' | 'starting' | 'ready' | 'unavailable';

export type FreezeBehavior = 'hold' | 'pause';

export type Sensitivity = 'low' | 'medium' | 'high';

export interface TabSummary {
  id: string;
  title: string;
  file: string;
}
