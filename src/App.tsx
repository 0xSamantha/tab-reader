import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  FreezeBehavior,
  GestureZone,
  PlayerState,
  Sensitivity,
  Tab,
  TabSummary,
} from './types';
import { validateTab } from './lib/validateTab';
import { useMotionGate } from './lib/useMotionGate';
import {
  GESTURE_ZONE_GLYPHS,
  GESTURE_ZONE_LABELS,
  MUSIC_ZONE_GLYPHS,
  MUSIC_ZONE_LABELS,
  seekTarget,
} from './lib/gesture';
import {
  commandForZone,
  fetchMusicStatus,
  sendMusicCommand,
  type MusicCommand,
  type MusicStatus,
} from './lib/musicBridge';
import { tabMatchesMusic } from './lib/trackMatch';
import {
  applyPitchPreservingRate,
  scheduleCountIn,
  unlockAudioContext,
} from './lib/audio';
import { lastOnset } from './lib/tab';
import { TabView } from './components/TabView';
import { CameraPreview } from './components/CameraPreview';
import { MotionMeter } from './components/MotionMeter';
import { Controls } from './components/Controls';
import { StateBadge } from './components/StateBadge';

const MANIFEST_URL = '/tabs/index.json';
const GATE_GRACE_SECONDS = 1;
const PROMPT_DELAY_MS = 4000;

function primeAudio(audio: HTMLAudioElement): Promise<void> {
  const originalMuted = audio.muted;
  const originalTime = audio.currentTime;
  const started = audio.play();
  audio.muted = true;

  return started
    .catch(() => {
      // The real start reports failures to the player.
    })
    .finally(() => {
      audio.pause();
      audio.currentTime = originalTime;
      audio.muted = originalMuted;
    });
}

export default function App() {
  const [sections, setSections] = useState<TabSummary[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [tab, setTab] = useState<Tab | null>(null);
  const [tabErrors, setTabErrors] = useState<string[]>([]);
  const [manifestError, setManifestError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [songDuration, setSongDuration] = useState(0);

  const [state, setState] = useState<PlayerState>('idle');
  const [displayTime, setDisplayTime] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [countIn, setCountIn] = useState(true);
  const [gateEnabled, setGateEnabled] = useState(true);
  const [freezeBehavior, setFreezeBehavior] = useState<FreezeBehavior>('hold');
  const [sensitivity, setSensitivity] = useState<Sensitivity>('medium');
  const [previewVisible, setPreviewVisible] = useState(true);
  const [showPointPrompt, setShowPointPrompt] = useState(false);
  const [gesturesEnabled, setGesturesEnabled] = useState(true);
  const [gestureStep, setGestureStep] = useState(5);
  const [gestureFlash, setGestureFlash] = useState<GestureZone | null>(null);
  const [musicMode, setMusicMode] = useState(false);
  const [musicStatus, setMusicStatus] = useState<MusicStatus | null>(null);
  const [musicError, setMusicError] = useState<string | null>(null);
  const [autoMatch, setAutoMatch] = useState(true);
  const [musicOnly, setMusicOnly] = useState(false);

  const audioRef = useRef<HTMLAudioElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const stateRef = useRef<PlayerState>('idle');
  const tabRef = useRef<Tab | null>(null);
  const audioErrorRef = useRef(false);
  const countInEnabledRef = useRef(countIn);
  const gateEnabledRef = useRef(gateEnabled);
  const freezeBehaviorRef = useRef(freezeBehavior);
  const speedRef = useRef(speed);
  const frozenTimeRef = useRef(0);
  const heldPausedAudioRef = useRef(false);
  const audioStartWallRef = useRef<number | null>(null);
  const countInCancelRef = useRef<(() => void) | null>(null);
  const freezeRef = useRef<() => void>(() => {});
  const resumeRef = useRef<() => void>(() => {});
  const gestureStepRef = useRef(gestureStep);
  const gestureFlashTimerRef = useRef<number | null>(null);
  const musicModeRef = useRef(musicMode);
  const musicClockRef = useRef<{ position: number; at: number; playing: boolean } | null>(null);
  const lastAutoTrackRef = useRef('');
  gestureStepRef.current = gestureStep;
  musicModeRef.current = musicMode;

  const cameraActive =
    (Boolean(tab) || musicMode) && (gateEnabled || previewVisible || gesturesEnabled);
  const {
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
    isMovingRef,
    everSawMotionRef,
    resetDetection,
  } = useMotionGate({
    active: cameraActive,
    sensitivity,
    gesturesEnabled,
    onGesture: performGesture,
  });

  const cameraReadyRef = useRef(false);

  tabRef.current = tab;
  audioErrorRef.current = audioError !== null;
  countInEnabledRef.current = countIn;
  gateEnabledRef.current = gateEnabled;
  freezeBehaviorRef.current = freezeBehavior;
  speedRef.current = speed;
  cameraReadyRef.current = cameraStatus === 'ready';

  const changeState = useCallback((next: PlayerState) => {
    stateRef.current = next;
    setState(next);
  }, []);

  const cancelCountIn = useCallback(() => {
    countInCancelRef.current?.();
    countInCancelRef.current = null;
  }, []);

  const resetPlayback = useCallback(() => {
    cancelCountIn();
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.currentTime = 0;
    }
    frozenTimeRef.current = 0;
    heldPausedAudioRef.current = false;
    audioStartWallRef.current = null;
    changeState('idle');
    setDisplayTime(0);
    setShowPointPrompt(false);
    setAudioError(null);
    setSongDuration(0);
    resetDetection();
  }, [cancelCountIn, changeState, resetDetection]);

  const beginPlayback = useCallback(
    async (fromStart: boolean) => {
      const audio = audioRef.current;
      const currentTab = tabRef.current;
      if (!audio || !currentTab || audioErrorRef.current) {
        return;
      }

      if (fromStart) {
        audio.pause();
        audio.currentTime = 0;
        frozenTimeRef.current = 0;
        heldPausedAudioRef.current = false;
        audioStartWallRef.current = null;
        setDisplayTime(0);
        resetDetection();
      }

      const startAudio = () => {
        applyPitchPreservingRate(audio, speedRef.current);
        audioStartWallRef.current = performance.now();
        changeState('playing');
        void audio.play().catch(() => {
          setAudioError('Audio could not start. Check the audio file and try again.');
          audioErrorRef.current = true;
          changeState('idle');
        });
      };

      void unlockAudioContext();

      if (fromStart && countInEnabledRef.current) {
        await primeAudio(audio);
        await unlockAudioContext();
        if (!tabRef.current || stateRef.current === 'paused') {
          return;
        }
        changeState('count-in');
        cancelCountIn();
        countInCancelRef.current = scheduleCountIn({
          bpm: currentTab.bpm,
          beats: currentTab.beatsPerBar,
          speed: speedRef.current,
          onDone: () => {
            countInCancelRef.current = null;
            startAudio();
          },
        });
        return;
      }

      startAudio();
    },
    [cancelCountIn, changeState, resetDetection],
  );

  const loadDemo = useCallback(
    async (summary: TabSummary) => {
      setLoading(true);
      try {
        const response = await fetch(`/tabs/${summary.file}`);
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }
        const payload: unknown = await response.json();
        const result = validateTab(payload);
        resetPlayback();
        if (!result.ok || !result.tab) {
          setTab(null);
          setTabErrors(result.errors);
          return;
        }
        setTab(result.tab);
        setTabErrors([]);
      } catch {
        resetPlayback();
        setTab(null);
        setTabErrors(['Could not read that tab file.']);
      } finally {
        setLoading(false);
      }
    },
    [resetPlayback],
  );

  useEffect(() => {
    let cancelled = false;

    async function init() {
      try {
        const response = await fetch(MANIFEST_URL);
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }
        const payload: unknown = await response.json();
        if (!Array.isArray(payload)) {
          throw new Error('Manifest must be an array.');
        }
        const list: TabSummary[] = [];
        for (const entry of payload) {
          if (typeof entry !== 'object' || entry === null) {
            continue;
          }
          const record = entry as Record<string, unknown>;
          if (
            typeof record.id !== 'string' ||
            typeof record.title !== 'string' ||
            typeof record.file !== 'string'
          ) {
            continue;
          }
          const musicTrack =
            typeof record.musicTrack === 'string' && record.musicTrack.trim().length > 0
              ? record.musicTrack.trim()
              : undefined;
          list.push({
            id: record.id,
            title: record.title,
            file: record.file,
            ...(musicTrack ? { musicTrack } : {}),
          });
        }
        if (list.length === 0) {
          throw new Error('No demo sections found.');
        }
        if (cancelled) {
          return;
        }
        setSections(list);
        setSelectedId(list[0].id);
        await loadDemo(list[0]);
      } catch {
        if (!cancelled) {
          setManifestError('Could not load the demo sections. You can still open a tab JSON file.');
          setLoading(false);
        }
      }
    }

    void init();
    return () => {
      cancelled = true;
    };
  }, [loadDemo]);

  useEffect(() => {
    const audio = audioRef.current;
    if (audio) {
      applyPitchPreservingRate(audio, speed);
    }
  }, [speed, tab?.id]);

  useEffect(
    () => () => {
      if (gestureFlashTimerRef.current !== null) {
        window.clearTimeout(gestureFlashTimerRef.current);
      }
    },
    [],
  );

  useEffect(() => {
    if (!musicMode) {
      musicClockRef.current = null;
      setMusicStatus(null);
      setMusicError(null);
      return;
    }

    cancelCountIn();
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
    }
    heldPausedAudioRef.current = false;
    audioStartWallRef.current = null;
    changeState('paused');
    setShowPointPrompt(false);

    let cancelled = false;
    let timer = 0;

    const poll = async () => {
      try {
        const status = await fetchMusicStatus();
        if (cancelled) {
          return;
        }
        setMusicStatus(status);
        setMusicError(null);
        if (status.duration > 0) {
          setSongDuration(status.duration);
        }
        musicClockRef.current = {
          position: status.position,
          at: performance.now(),
          playing: status.playing,
        };
      } catch (error) {
        if (cancelled) {
          return;
        }
        setMusicStatus(null);
        musicClockRef.current = null;
        setMusicError(
          error instanceof Error ? error.message : 'Start the bridge with npm run music-bridge.',
        );
      } finally {
        if (!cancelled) {
          timer = window.setTimeout(() => {
            void poll();
          }, 700);
        }
      }
    };

    void poll();

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [musicMode, cancelCountIn, changeState]);

  const musicTrackName = musicMode ? (musicStatus?.track?.trim() ?? '') : '';
  const tabMatchesMusicTrack = Boolean(tab && tabMatchesMusic(tab, musicTrackName));
  const hideTabForMusic = musicMode && (musicOnly || (autoMatch && !tabMatchesMusicTrack));

  useEffect(() => {
    if (!musicMode || !autoMatch || musicOnly) {
      lastAutoTrackRef.current = '';
      return;
    }
    const track = musicTrackName;
    if (!track) {
      lastAutoTrackRef.current = '';
      return;
    }
    if (sections.length === 0) {
      return;
    }
    if (lastAutoTrackRef.current === track) {
      return;
    }
    lastAutoTrackRef.current = track;
    const summary = sections.find((section) => tabMatchesMusic(section, track));
    if (!summary) {
      return;
    }
    if (selectedId !== summary.id) {
      setSelectedId(summary.id);
    }
    void loadDemo(summary);
  }, [musicMode, autoMatch, musicOnly, musicTrackName, sections, selectedId, loadDemo]);

  useEffect(() => {
    if (!gateEnabled || cameraStatus !== 'ready') {
      setShowPointPrompt(false);
    }
  }, [gateEnabled, cameraStatus]);

  freezeRef.current = () => {
    const audio = audioRef.current;
    if (!audio || stateRef.current !== 'playing' || !tabRef.current || audioErrorRef.current) {
      return;
    }
    frozenTimeRef.current = audio.currentTime;
    const pauseToo = freezeBehaviorRef.current === 'pause';
    heldPausedAudioRef.current = pauseToo;
    changeState('held');
    if (pauseToo) {
      audio.pause();
    }
  };

  resumeRef.current = () => {
    const audio = audioRef.current;
    if (!audio || stateRef.current !== 'held') {
      return;
    }
    audioStartWallRef.current = audioStartWallRef.current ?? performance.now();
    if (heldPausedAudioRef.current) {
      heldPausedAudioRef.current = false;
      applyPitchPreservingRate(audio, speedRef.current);
      void audio
        .play()
        .then(() => changeState('playing'))
        .catch(() => {
          heldPausedAudioRef.current = true;
          changeState('held');
        });
      return;
    }
    changeState('playing');
  };

  useEffect(() => {
    let animationFrame = 0;

    const loop = () => {
      animationFrame = requestAnimationFrame(loop);

      if (musicModeRef.current) {
        const clock = musicClockRef.current;
        if (clock) {
          const next = clock.playing
            ? clock.position + (performance.now() - clock.at) / 1000
            : clock.position;
          setDisplayTime((previous) =>
            Math.abs(previous - next) > 0.008 ? next : previous,
          );
        }
        return;
      }

      const audio = audioRef.current;
      if (!audio) {
        return;
      }

      const current = stateRef.current;

      if (current === 'playing' && gateEnabledRef.current && cameraReadyRef.current) {
        if (audio.currentTime >= GATE_GRACE_SECONDS && !isMovingRef.current) {
          freezeRef.current();
        }
      } else if (current === 'held') {
        if (isMovingRef.current) {
          resumeRef.current();
        } else if (!gateEnabledRef.current || !cameraReadyRef.current) {
          resumeRef.current();
        }
      }

      if (
        gateEnabledRef.current &&
        cameraReadyRef.current &&
        (stateRef.current === 'playing' || stateRef.current === 'held') &&
        !everSawMotionRef.current &&
        audioStartWallRef.current !== null &&
        performance.now() - audioStartWallRef.current > PROMPT_DELAY_MS
      ) {
        setShowPointPrompt(true);
      } else if (everSawMotionRef.current) {
        setShowPointPrompt(false);
      }

      const now = stateRef.current;
      let nextTime: number;
      if (now === 'held') {
        nextTime = frozenTimeRef.current;
      } else if (now === 'idle' || now === 'count-in') {
        nextTime = 0;
      } else if (now === 'ended') {
        nextTime = lastOnset(tabRef.current?.events ?? []);
      } else {
        nextTime = audio.currentTime;
      }

      setDisplayTime((previous) =>
        Math.abs(previous - nextTime) > 0.008 || nextTime === 0 ? nextTime : previous,
      );
    };

    animationFrame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(animationFrame);
  }, [everSawMotionRef, isMovingRef]);

  function handlePlay() {
    if (musicModeRef.current) {
      void runMusicCommand('playpause');
      return;
    }

    const audio = audioRef.current;
    const currentTab = tabRef.current;
    if (!audio || !currentTab || audioErrorRef.current) {
      return;
    }
    if (!currentTab.audioUrl) {
      setAudioError('This tab has no local audio. Turn on Control Apple Music to follow it.');
      return;
    }

    if (stateRef.current === 'held') {
      resumeRef.current();
      return;
    }

    if (stateRef.current === 'paused') {
      applyPitchPreservingRate(audio, speedRef.current);
      audioStartWallRef.current = audioStartWallRef.current ?? performance.now();
      changeState('playing');
      void audio.play().catch(() => {
        setAudioError('Audio could not resume. Check the audio file and try again.');
        audioErrorRef.current = true;
        changeState('paused');
      });
      return;
    }

    if (stateRef.current === 'idle' || stateRef.current === 'ended') {
      void beginPlayback(true);
    }
  }

  function handlePause() {
    if (musicModeRef.current) {
      void runMusicCommand('playpause');
      return;
    }

    const current = stateRef.current;
    if (current === 'idle' || current === 'paused' || current === 'ended') {
      return;
    }
    const audio = audioRef.current;
    cancelCountIn();

    if (current === 'count-in') {
      if (audio) {
        audio.pause();
        audio.currentTime = 0;
      }
      heldPausedAudioRef.current = false;
      audioStartWallRef.current = null;
      changeState('idle');
      setDisplayTime(0);
      setShowPointPrompt(false);
      return;
    }

    audio?.pause();
    heldPausedAudioRef.current = false;
    audioStartWallRef.current = null;
    changeState('paused');
    setShowPointPrompt(false);
  }

  async function runMusicCommand(command: MusicCommand) {
    try {
      await sendMusicCommand(command);
      setMusicError(null);
    } catch (error) {
      setMusicError(
        error instanceof Error ? error.message : 'Start the bridge with npm run music-bridge.',
      );
    }
  }

  function handlePrevious() {
    void runMusicCommand('previous');
  }

  function handleNext() {
    void runMusicCommand('next');
  }

  function handleMusicMode(value: boolean) {
    setMusicMode(value);
  }

  function handleRestart() {
    if (!tabRef.current) {
      return;
    }
    const audio = audioRef.current;
    cancelCountIn();
    if (audio) {
      audio.pause();
      audio.currentTime = 0;
    }
    frozenTimeRef.current = 0;
    heldPausedAudioRef.current = false;
    audioStartWallRef.current = null;
    changeState('idle');
    setDisplayTime(0);
    setShowPointPrompt(false);
    resetDetection();
    void beginPlayback(true);
  }

  function handleEnded() {
    if (stateRef.current === 'idle') {
      return;
    }
    heldPausedAudioRef.current = false;
    audioStartWallRef.current = null;
    changeState('ended');
    setShowPointPrompt(false);
    setDisplayTime(lastOnset(tabRef.current?.events ?? []));
  }

  function handleAudioError() {
    if (!tabRef.current || !tabRef.current.audioUrl || musicModeRef.current) {
      return;
    }
    cancelCountIn();
    audioRef.current?.pause();
    heldPausedAudioRef.current = false;
    audioErrorRef.current = true;
    changeState('idle');
    setAudioError('Audio failed to load — the highlight will not start.');
  }

  function handleLoadedMetadata() {
    const audio = audioRef.current;
    if (!audio) {
      return;
    }
    if (Number.isFinite(audio.duration)) {
      setSongDuration(audio.duration);
    }
    applyPitchPreservingRate(audio, speedRef.current);
    audioErrorRef.current = false;
    setAudioError(null);
  }

  async function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) {
      return;
    }
    try {
      const text = await file.text();
      const payload: unknown = JSON.parse(text);
      const result = validateTab(payload);
      resetPlayback();
      if (!result.ok || !result.tab) {
        setTab(null);
        setSelectedId('');
        setTabErrors(result.errors);
        return;
      }
      setTab(result.tab);
      setSelectedId('');
      setTabErrors([]);
    } catch {
      resetPlayback();
      setTab(null);
      setSelectedId('');
      setTabErrors(['That file is not valid JSON.']);
    }
  }

  function handleSectionChange(event: React.ChangeEvent<HTMLSelectElement>) {
    const summary = sections.find((entry) => entry.id === event.target.value);
    if (!summary) {
      return;
    }
    setSelectedId(summary.id);
    void loadDemo(summary);
  }

  function handleSpeed(value: number) {
    setSpeed(value);
    speedRef.current = value;
    const audio = audioRef.current;
    if (audio) {
      applyPitchPreservingRate(audio, value);
    }
  }

  function handleGate(value: boolean) {
    setGateEnabled(value);
    gateEnabledRef.current = value;
    if (!value && stateRef.current === 'held') {
      resumeRef.current();
    }
  }

  function handleFreezeBehavior(value: FreezeBehavior) {
    setFreezeBehavior(value);
    freezeBehaviorRef.current = value;
    const audio = audioRef.current;
    if (stateRef.current !== 'held' || !audio) {
      return;
    }
    if (value === 'pause' && !heldPausedAudioRef.current) {
      heldPausedAudioRef.current = true;
      audio.pause();
    } else if (value === 'hold' && heldPausedAudioRef.current) {
      heldPausedAudioRef.current = false;
      applyPitchPreservingRate(audio, speedRef.current);
      void audio.play().catch(() => {
        heldPausedAudioRef.current = true;
      });
    }
  }

  function flashGesture(zone: GestureZone) {
    setGestureFlash(zone);
    if (gestureFlashTimerRef.current !== null) {
      window.clearTimeout(gestureFlashTimerRef.current);
    }
    gestureFlashTimerRef.current = window.setTimeout(() => {
      gestureFlashTimerRef.current = null;
      setGestureFlash(null);
    }, 900);
  }

  function seekBy(delta: number) {
    const audio = audioRef.current;
    if (!audio) {
      return;
    }
    const base = stateRef.current === 'held' ? frozenTimeRef.current : audio.currentTime;
    const next = seekTarget(base, delta, audio.duration);
    try {
      audio.currentTime = next;
    } catch {
      return;
    }
    if (stateRef.current === 'held') {
      frozenTimeRef.current = next;
    }
    if (stateRef.current === 'ended') {
      changeState('paused');
    }
    setDisplayTime(next);
  }

  function performGesture(zone: GestureZone) {
    if (!tabRef.current && !musicModeRef.current) {
      return;
    }
    flashGesture(zone);

    if (musicModeRef.current) {
      void runMusicCommand(commandForZone(zone));
      return;
    }

    const current = stateRef.current;

    if (zone === 'center') {
      if (current === 'playing' || current === 'held') {
        handlePause();
      } else if (current === 'paused' || current === 'ended') {
        handlePlay();
      }
      return;
    }

    if (current === 'idle' || current === 'count-in') {
      return;
    }
    seekBy(zone === 'left' ? -gestureStepRef.current : gestureStepRef.current);
  }

  function handleGestures(value: boolean) {
    setGesturesEnabled(value);
    if (!value) {
      setGestureFlash(null);
    }
  }

  const audioReady = Boolean(tab?.audioUrl) && audioError === null;
  const hasErrors = tabErrors.length > 0;

  return (
    <div className="app">
      <header className="app__header">
        <div className="brand">
          <span className="brand__mark" aria-hidden="true">
            ▶
          </span>
          <div>
            <h1>Practice Follow</h1>
            <p>A play-along tab that waits for your picking hand.</p>
          </div>
        </div>

        <div className="picker">
          <label htmlFor="section-select">Section</label>
          <select
            id="section-select"
            value={selectedId}
            onChange={handleSectionChange}
            disabled={sections.length === 0}
          >
            {selectedId === '' ? <option value="">Custom file</option> : null}
            {sections.map((section) => (
              <option value={section.id} key={section.id}>
                {section.title}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="btn btn--ghost"
            onClick={() => fileInputRef.current?.click()}
          >
            Open JSON
          </button>
          <input
            ref={fileInputRef}
            className="visually-hidden"
            type="file"
            accept=".json,application/json"
            onChange={handleFileChange}
          />
        </div>
      </header>

      <main className="app__main">
        <div className="stage">
          {manifestError ? <p className="banner banner--error">{manifestError}</p> : null}

          {hideTabForMusic ? (
            <section className="panel music-only-panel" aria-label="Music only">
              <div className="music-only-panel__mark" aria-hidden="true">
                ♪
              </div>
              <h2>Music only</h2>
              <p>
                {musicTrackName
                  ? `Playing “${musicTrackName}” — no matching tab is loaded.`
                  : 'No track is playing in Apple Music.'}
              </p>
              <p className="music-only-panel__hint">
                {musicTrackName
                  ? 'Add or auto-load a tab whose musicTrack matches this song, or turn off Music only to show the selected tab.'
                  : 'Start a song in Apple Music, or turn off Music only to show the selected tab.'}
              </p>
            </section>
          ) : hasErrors ? (
            <section className="panel error-panel" aria-label="Tab file errors">
              <h2>This tab file can’t be loaded</h2>
              <p>Nothing is rendered until every field is valid.</p>
              <ul>
                {tabErrors.map((error) => (
                  <li key={error}>{error}</li>
                ))}
              </ul>
            </section>
          ) : tab ? (
            <TabView tab={tab} displayTime={displayTime} songDuration={songDuration} held={state === 'held'} />
          ) : loading ? (
            <section className="panel loading-panel">
              <span className="spinner" aria-hidden="true" />
              <p>Loading a practice section…</p>
            </section>
          ) : (
            <section className="panel loading-panel">
              <p>Choose a section or open a tab JSON file.</p>
            </section>
          )}

          <div className="status-row">
            <StateBadge state={state} cameraStatus={cameraStatus} />
            {gestureFlash ? (
              <p className="gesture-flash" role="status">
                <span aria-hidden="true">
                  {(musicMode ? MUSIC_ZONE_GLYPHS : GESTURE_ZONE_GLYPHS)[gestureFlash]}
                </span>
                {(musicMode ? MUSIC_ZONE_LABELS : GESTURE_ZONE_LABELS)[gestureFlash]}
              </p>
            ) : null}
            {musicMode ? (
              <p
                className={`music-badge${musicError ? ' music-badge--error' : ''}`}
                role="status"
              >
                {musicError
                  ? 'Apple Music bridge offline'
                  : musicStatus
                    ? `Apple Music · ${musicStatus.state}${musicStatus.track ? ` · ${musicStatus.track}` : ''}`
                    : 'Connecting to Apple Music…'}
              </p>
            ) : null}
            {showPointPrompt ? (
              <p className="prompt" role="status">
                Point the camera at your picking hand.
              </p>
            ) : null}
            {audioError ? (
              <p className="inline-error" role="alert">
                {audioError}
              </p>
            ) : null}
          </div>
        </div>

        <aside className="sidebar">
          <section className="panel camera-panel" aria-label="Hand watch">
            <div className="panel__head">
              <h2>Hand watch</h2>
              <span className="panel__hint">
                {gesturesEnabled
                  ? musicMode
                    ? 'top zones: previous · pause · next'
                    : 'top zones: rewind · pause · forward'
                  : gateEnabled
                    ? 'freezes the highlight'
                    : 'camera preview only'}
              </span>
            </div>
            <CameraPreview
              videoRef={videoRef}
              stream={stream}
              status={cameraStatus}
              message={cameraMessage}
              region={region}
              zones={zones}
              activeZone={activeZone}
              gesturesEnabled={gesturesEnabled}
              musicMode={musicMode}
              visible={previewVisible}
              onRegionChange={setRegion}
            />
            <MotionMeter
              motion={motion}
              history={history}
              sensitivity={sensitivity}
              isMoving={isMoving}
              cameraStatus={cameraStatus}
              gateOn={gateEnabled}
            />
          </section>

          <Controls
            state={state}
            speed={speed}
            countIn={countIn}
            motionGate={gateEnabled}
            freezeBehavior={freezeBehavior}
            sensitivity={sensitivity}
            previewVisible={previewVisible}
            cameraStatus={cameraStatus}
            cameraMessage={cameraMessage}
            canPlay={audioReady}
            gestures={gesturesEnabled}
            gestureStep={gestureStep}
            musicMode={musicMode}
            musicState={musicStatus?.state ?? null}
            musicTrack={musicStatus?.track || null}
            musicError={musicError}
            autoMatch={autoMatch}
            musicOnly={musicOnly}
            onPlay={handlePlay}
            onPause={handlePause}
            onRestart={handleRestart}
            onSpeed={handleSpeed}
            onCountIn={setCountIn}
            onMotionGate={handleGate}
            onFreezeBehavior={handleFreezeBehavior}
            onSensitivity={setSensitivity}
            onPreviewVisible={setPreviewVisible}
            onGestures={handleGestures}
            onGestureStep={setGestureStep}
            onMusicMode={handleMusicMode}
            onPrevious={handlePrevious}
            onNext={handleNext}
            onAutoMatch={setAutoMatch}
            onMusicOnly={setMusicOnly}
          />

          <p className="fineprint">
            The tab is a known score. No transcription runs, nothing is scored, and no video is
            stored or uploaded.
          </p>
        </aside>
      </main>

      <audio
        ref={audioRef}
        src={tab?.audioUrl || undefined}
        preload="auto"
        onLoadedMetadata={handleLoadedMetadata}
        onDurationChange={handleLoadedMetadata}
        onEnded={handleEnded}
        onError={handleAudioError}
      />
    </div>
  );
}
