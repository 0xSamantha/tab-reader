import { useMemo } from 'react';
import type { Tab } from '../types';
import { activeNoteIndices, barLengthSeconds, lastEventEnd } from '../lib/tab';

const ROW_HEIGHT = 46;

interface TabViewProps {
  tab: Tab;
  displayTime: number;
  songDuration: number;
  held: boolean;
}

export function TabView({ tab, displayTime, songDuration, held }: TabViewProps) {
  const span = songDuration > 0 ? songDuration : Math.max(lastEventEnd(tab.events), 1);
  const time = Number.isFinite(displayTime) ? Math.max(0, displayTime) : 0;
  const active = useMemo(() => new Set(activeNoteIndices(tab.events, time)), [tab.events, time]);

  const bars = useMemo(() => {
    const length = barLengthSeconds(tab);
    const lines: number[] = [];
    if (length <= 0) {
      return lines;
    }
    for (let at = 0; at <= span + 1e-6; at += length) {
      lines.push(at);
    }
    return lines;
  }, [span, tab]);

  const playheadPercent = Math.min(100, Math.max(0, (time / span) * 100));
  const height = tab.tuning.length * ROW_HEIGHT;

  return (
    <section className="tab-card" aria-label="Tab sheet">
      <div className="tab-card__head">
        <div>
          <h2>{tab.title}</h2>
          <p>{tab.artist}</p>
        </div>
        <div className="tab-card__meta">
          <span>{tab.instrument}</span>
          <span>{tab.bpm} bpm</span>
          <span>
            {tab.tuning.length} strings · {tab.tuning.join(' ')}
          </span>
          {held ? <span className="meta-held">held</span> : null}
        </div>
      </div>

      <div className="tab-sheet">
        <div className="tab-labels" aria-hidden="true">
          {tab.tuning.map((note, index) => (
            <div className="tab-label" key={`${note}-${index}`} style={{ height: ROW_HEIGHT }}>
              <span>{note}</span>
              <em>{index}</em>
            </div>
          ))}
        </div>

        <div className="tab-grid" style={{ height }}>
          {tab.tuning.map((_, index) => (
            <div
              className="tab-string"
              key={`string-${index}`}
              style={{ top: index * ROW_HEIGHT + ROW_HEIGHT / 2 - 1 }}
            />
          ))}

          {bars.map((barTime) => (
            <div
              className="tab-barline"
              key={`bar-${barTime}`}
              style={{ left: `${(barTime / span) * 100}%` }}
            />
          ))}

          {tab.events.map((event, index) => {
            const isActive = active.has(index);
            return (
              <span
                className={`tab-note${isActive ? ' tab-note--active' : ''}`}
                key={`note-${index}-${event.start}-${event.string}`}
                style={{
                  left: `${(event.start / span) * 100}%`,
                  top: event.string * ROW_HEIGHT + ROW_HEIGHT / 2,
                }}
                title={`String ${event.string}, fret ${event.fret} at ${event.start.toFixed(2)}s`}
              >
                {event.fret}
              </span>
            );
          })}

          <div className="tab-playhead" style={{ left: `${playheadPercent}%` }} aria-hidden="true" />
        </div>
      </div>

      <div className="tab-card__foot">
        <span className="legend-dot" aria-hidden="true" />
        <span>Highlight follows the audio clock. The camera only decides whether it may move.</span>
        <span className="tab-clock">{formatClock(time)}</span>
      </div>
    </section>
  );
}

function formatClock(seconds: number): string {
  const safe = Math.max(0, seconds);
  const minutes = Math.floor(safe / 60);
  const remaining = safe - minutes * 60;
  return `${minutes}:${remaining.toFixed(1).padStart(4, '0')}`;
}
