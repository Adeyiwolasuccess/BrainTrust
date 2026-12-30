import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  POMODORO_PRESETS,
  type CompleteFocusSessionResponse,
  type FocusOutcome,
  type PomodoroPreset,
  type Settings,
  type Track,
} from '@braintrust/shared';
import { api } from '../lib/api.js';
import { getDesktopBridge } from '../lib/desktop.js';
import { playChime, playMicroSound, primeAudio } from '../lib/sound.js';

const STORAGE_KEY = 'braintrust_pomodoro_v1';
const SYNC_CHANNEL_NAME = 'braintrust_pomodoro_sync';

type SyncMessage =
  | { type: 'state'; state: PersistedTimerState }
  | { type: 'refresh' };

export type TimerMode = 'idle' | 'focus' | 'break';

interface PersistedTimerState {
  mode: TimerMode;
  paused: boolean;
  phaseStartedAtMs: number | null;
  accumulatedMs: number;
  plannedSeconds: number;
  breakSeconds: number;
  preset: PomodoroPreset;
  trackId: string | null;
  commitmentId: string | null;
  goalId: string | null;
  intention: string;
  sessionId: string | null;
  logicalDate: string | null;
  chimePlayed: boolean;
  showFinishLog: boolean;
}

const DEFAULT_STATE: PersistedTimerState = {
  mode: 'idle',
  paused: false,
  phaseStartedAtMs: null,
  accumulatedMs: 0,
  plannedSeconds: 25 * 60,
  breakSeconds: 5 * 60,
  preset: '25/5',
  trackId: null,
  commitmentId: null,
  goalId: null,
  intention: '',
  sessionId: null,
  logicalDate: null,
  chimePlayed: false,
  showFinishLog: false,
};

function loadInitialState(): PersistedTimerState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_STATE;
    const parsed = JSON.parse(raw) as Partial<PersistedTimerState>;
    return { ...DEFAULT_STATE, ...parsed };
  } catch {
    return DEFAULT_STATE;
  }
}

export interface LaunchFocusOptions {
  trackId?: string | null;
  commitmentId?: string | null;
  goalId?: string | null;
  intention?: string;
  preset?: PomodoroPreset;
  logicalDate?: string;
  autoStart?: boolean;
}

interface PomodoroContextValue {
  state: PersistedTimerState;
  elapsedSeconds: number;
  remainingSeconds: number;
  overtimeSeconds: number;
  isActive: boolean;
  isOvertime: boolean;
  draftPreset: PomodoroPreset;
  draftTrackId: string | null;
  draftCommitmentId: string | null;
  draftIntention: string;
  draftAdjustMinutes: number;
  setDraftPreset: (preset: PomodoroPreset) => void;
  setDraftTrackId: (id: string | null) => void;
  setDraftCommitmentId: (id: string | null) => void;
  setDraftIntention: (text: string) => void;
  adjustPlannedMinutes: (deltaMinutes: number) => void;
  startFocus: (opts?: LaunchFocusOptions) => Promise<void>;
  pauseOrResume: () => void;
  openFinishLog: () => void;
  dismissFinishLog: () => void;
  completeSession: (payload: {
    outcome: FocusOutcome;
    reflection: string;
    wordsLogged?: number;
    startBreak?: boolean;
  }) => Promise<CompleteFocusSessionResponse | null>;
  startBreak: (minutes?: number) => void;
  abandonSession: () => Promise<void>;
  resetIdle: () => void;
  notifyDataRefresh: () => void;
  formatClock: (totalSeconds: number) => string;
}

const PomodoroContext = createContext<PomodoroContextValue | null>(null);

export function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function PomodoroProvider({
  children,
  settings,
  tracks,
  logicalDate,
  onDataChanged,
  onToast,
}: {
  children: ReactNode;
  settings: Settings | null;
  tracks: Track[];
  logicalDate: string | null;
  onDataChanged: () => void;
  onToast: (message: string) => void;
}) {
  const [state, setState] = useState<PersistedTimerState>(loadInitialState);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const [draftPreset, setDraftPreset] = useState<PomodoroPreset>(settings?.defaultPomodoroPreset ?? '25/5');
  const [draftTrackId, setDraftTrackId] = useState<string | null>(null);
  const [draftCommitmentId, setDraftCommitmentId] = useState<string | null>(null);
  const [draftIntention, setDraftIntention] = useState('');
  const [draftAdjustMinutes, setDraftAdjustMinutes] = useState(0);
  const seededDraftRef = useRef(false);
  const skipNextBroadcastRef = useRef(false);
  const channelRef = useRef<BroadcastChannel | null>(null);
  const onDataChangedRef = useRef(onDataChanged);
  onDataChangedRef.current = onDataChanged;

  useEffect(() => {
    if (!seededDraftRef.current && settings && tracks.length > 0) {
      seededDraftRef.current = true;
      setDraftPreset(settings.defaultPomodoroPreset);
      setDraftTrackId((prev) => prev ?? tracks[0]?.id ?? null);
    }
  }, [settings, tracks]);

  // Cross-window real-time sync (Document PiP / pop-out fallback / multiple tabs)
  useEffect(() => {
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel(SYNC_CHANNEL_NAME);
      channelRef.current = ch;
      ch.onmessage = (event: MessageEvent<SyncMessage>) => {
        const msg = event.data;
        if (!msg) return;
        if (msg.type === 'state') {
          skipNextBroadcastRef.current = true;
          setNowMs(Date.now());
          setState({ ...DEFAULT_STATE, ...msg.state });
        } else if (msg.type === 'refresh') {
          onDataChangedRef.current();
        }
      };
    }

    const handleStorage = (e: StorageEvent) => {
      if (e.key !== STORAGE_KEY || !e.newValue) return;
      try {
        const parsed = JSON.parse(e.newValue) as Partial<PersistedTimerState>;
        skipNextBroadcastRef.current = true;
        setNowMs(Date.now());
        setState({ ...DEFAULT_STATE, ...parsed });
      } catch {
        // ignore malformed payload
      }
    };
    window.addEventListener('storage', handleStorage);

    return () => {
      window.removeEventListener('storage', handleStorage);
      if (channelRef.current) {
        channelRef.current.close();
        channelRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (skipNextBroadcastRef.current) {
      skipNextBroadcastRef.current = false;
      return;
    }
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore storage quota errors
    }
    try {
      channelRef.current?.postMessage({ type: 'state', state } satisfies SyncMessage);
    } catch {
      // ignore closed channel
    }
  }, [state]);

  const notifyDataRefresh = useCallback(() => {
    try {
      channelRef.current?.postMessage({ type: 'refresh' } satisfies SyncMessage);
    } catch {
      // ignore
    }
  }, []);

  const isActive = state.mode === 'focus' || state.mode === 'break';

  // High-precision wall-clock ticker while active & unpaused
  useEffect(() => {
    if (!isActive || state.paused) return;
    setNowMs(Date.now());
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 500);
    return () => window.clearInterval(timer);
  }, [isActive, state.paused]);

  const elapsedSeconds = useMemo(() => {
    if (!isActive) return 0;
    const extra = !state.paused && state.phaseStartedAtMs !== null
      ? Math.max(0, nowMs - state.phaseStartedAtMs)
      : 0;
    return Math.floor((state.accumulatedMs + extra) / 1000);
  }, [isActive, state.paused, state.phaseStartedAtMs, state.accumulatedMs, nowMs]);

  const remainingSeconds = Math.max(0, state.plannedSeconds - elapsedSeconds);
  const isOvertime = isActive && elapsedSeconds >= state.plannedSeconds;
  const overtimeSeconds = isOvertime ? elapsedSeconds - state.plannedSeconds : 0;

  // Trigger audio chime once when timer hits 00:00
  useEffect(() => {
    if (!isActive || !isOvertime || state.chimePlayed) return;
    setState((prev) => ({ ...prev, chimePlayed: true }));
    if (settings?.soundEnabled !== false) {
      playChime(state.mode === 'focus' ? 'focus_done' : 'break_done');
    }
    const desktop = getDesktopBridge();
    if (state.mode === 'focus') {
      const msg = 'Focus block complete! Ride flow or finish & log when ready.';
      onToast(msg);
      if (desktop) void desktop.notify('BrainTrust — Focus Complete', msg);
    } else {
      const msg = 'Break complete — ready for your next block.';
      onToast(msg);
      if (desktop) void desktop.notify('BrainTrust — Break Complete', msg);
    }
  }, [isActive, isOvertime, state.chimePlayed, state.mode, settings?.soundEnabled, onToast]);

  // Live document.title countdown
  useEffect(() => {
    const name = settings?.displayName?.trim();
    const baseTitle = name ? `${name}'s Workspace — BrainTrust` : 'BrainTrust';
    if (!isActive) {
      document.title = baseTitle;
      return;
    }
    const trackName = tracks.find((t) => t.id === state.trackId)?.name;
    const clock = isOvertime
      ? `+${formatClock(overtimeSeconds)} Flow`
      : formatClock(remainingSeconds);
    const label = state.mode === 'break' ? 'Break' : (trackName ?? 'Focus');
    document.title = `${state.paused ? '⏸ ' : ''}${clock} • ${label} | BrainTrust`;
    return () => {
      document.title = baseTitle;
    };
  }, [isActive, isOvertime, overtimeSeconds, remainingSeconds, state.mode, state.paused, state.trackId, tracks, settings?.displayName]);

  const resolveDurations = useCallback(
    (preset: PomodoroPreset) => {
      if (preset === 'custom') {
        return {
          focusMinutes: settings?.customFocusMinutes ?? 45,
          breakMinutes: settings?.customBreakMinutes ?? 10,
        };
      }
      const p = POMODORO_PRESETS[preset];
      return { focusMinutes: p.focus, breakMinutes: p.break };
    },
    [settings],
  );

  const setDraftPresetWithReset = useCallback((preset: PomodoroPreset) => {
    setDraftPreset(preset);
    setDraftAdjustMinutes(0);
  }, []);

  const adjustPlannedMinutes = useCallback((deltaMinutes: number) => {
    if (isActive) {
      setState((prev) => {
        const nextSeconds = Math.max(5 * 60, Math.min(180 * 60, prev.plannedSeconds + deltaMinutes * 60));
        return { ...prev, plannedSeconds: nextSeconds, chimePlayed: prev.chimePlayed && nextSeconds <= elapsedSeconds };
      });
    } else {
      const baseFocus = draftPreset === 'custom'
        ? (settings?.customFocusMinutes ?? 45)
        : POMODORO_PRESETS[draftPreset].focus;
      setDraftAdjustMinutes((prev) => {
        const target = Math.max(5, Math.min(180, baseFocus + prev + deltaMinutes));
        return target - baseFocus;
      });
    }
    if (settings?.soundEnabled !== false) playMicroSound('bump');
  }, [isActive, elapsedSeconds, draftPreset, settings]);

  const startFocus = useCallback(
    async (opts?: LaunchFocusOptions) => {
      primeAudio();
      const preset = opts?.preset ?? draftPreset;
      const trackId = opts?.trackId !== undefined
        ? opts.trackId
        : (draftTrackId ?? tracks[0]?.id ?? null);
      const commitmentId = opts?.commitmentId !== undefined ? opts.commitmentId : draftCommitmentId;
      const goalId = opts?.goalId ?? null;
      const intention = (opts?.intention !== undefined ? opts.intention : draftIntention).trim();
      const dateToUse = opts?.logicalDate ?? logicalDate ?? undefined;

      if (opts?.preset && opts.preset !== draftPreset) {
        setDraftAdjustMinutes(0);
      }
      setDraftPreset(preset);
      setDraftTrackId(trackId);
      setDraftCommitmentId(commitmentId ?? null);
      setDraftIntention(intention);

      if (opts?.autoStart === false) {
        return;
      }

      const { focusMinutes: baseFocusMinutes, breakMinutes } = resolveDurations(preset);
      const focusMinutes = opts?.preset && opts.preset !== draftPreset
        ? baseFocusMinutes
        : Math.max(5, Math.min(180, baseFocusMinutes + draftAdjustMinutes));

      let sessionId: string | null = null;
      let sessionLogicalDate: string | null = dateToUse ?? null;

      if (trackId) {
        const started = await api.startFocusSession({
          trackId,
          commitmentId: commitmentId ?? null,
          goalId,
          logicalDate: dateToUse,
          intention,
          preset,
          plannedMinutes: focusMinutes,
        });
        sessionId = started.id;
        sessionLogicalDate = started.logicalDate;
      }

      const startMs = Date.now();
      setNowMs(startMs);
      if (settings?.soundEnabled !== false) playMicroSound('check');
      setState({
        mode: 'focus',
        paused: false,
        phaseStartedAtMs: startMs,
        accumulatedMs: 0,
        plannedSeconds: focusMinutes * 60,
        breakSeconds: breakMinutes * 60,
        preset,
        trackId,
        commitmentId: trackId ? (commitmentId ?? null) : null,
        goalId: trackId ? goalId : null,
        intention,
        sessionId,
        logicalDate: sessionLogicalDate,
        chimePlayed: false,
        showFinishLog: false,
      });
    },
    [draftPreset, draftTrackId, draftCommitmentId, draftIntention, draftAdjustMinutes, tracks, logicalDate, settings?.soundEnabled, resolveDurations],
  );

  const pauseOrResume = useCallback(() => {
    primeAudio();
    setState((prev) => {
      if (prev.mode === 'idle') return prev;
      if (prev.paused) {
        const startMs = Date.now();
        setNowMs(startMs);
        return { ...prev, paused: false, phaseStartedAtMs: startMs };
      }
      const extra = prev.phaseStartedAtMs !== null ? Math.max(0, Date.now() - prev.phaseStartedAtMs) : 0;
      return { ...prev, paused: true, phaseStartedAtMs: null, accumulatedMs: prev.accumulatedMs + extra };
    });
  }, []);

  const openFinishLog = useCallback(() => {
    setState((prev) => {
      if (prev.mode !== 'focus') return prev;
      if (!prev.paused) {
        const extra = prev.phaseStartedAtMs !== null ? Math.max(0, Date.now() - prev.phaseStartedAtMs) : 0;
        return { ...prev, paused: true, phaseStartedAtMs: null, accumulatedMs: prev.accumulatedMs + extra, showFinishLog: true };
      }
      return { ...prev, showFinishLog: true };
    });
  }, []);

  const dismissFinishLog = useCallback(() => {
    setState((prev) => ({ ...prev, showFinishLog: false }));
  }, []);

  const startBreak = useCallback(
    (minutes?: number) => {
      primeAudio();
      const startMs = Date.now();
      setNowMs(startMs);
      setState((prev) => ({
        ...DEFAULT_STATE,
        mode: 'break',
        paused: false,
        phaseStartedAtMs: startMs,
        accumulatedMs: 0,
        plannedSeconds: (minutes ? minutes * 60 : prev.breakSeconds) || 5 * 60,
        breakSeconds: prev.breakSeconds,
        preset: prev.preset,
        trackId: prev.trackId,
        chimePlayed: false,
      }));
    },
    [],
  );

  const completeSession = useCallback(
    async ({
      outcome,
      reflection,
      wordsLogged,
      startBreak: shouldStartBreak,
    }: {
      outcome: FocusOutcome;
      reflection: string;
      wordsLogged?: number;
      startBreak?: boolean;
    }) => {
      const actualMinutes = Math.max(1, Math.round((elapsedSeconds / 60) * 10) / 10);
      const overtimeMinutes = Math.round((overtimeSeconds / 60) * 10) / 10;
      let res: CompleteFocusSessionResponse | null = null;

      if (state.sessionId) {
        res = await api.completeFocusSession(state.sessionId, {
          actualMinutes,
          overtimeMinutes,
          outcome,
          reflection,
          wordsLogged,
        });
      }

      onDataChanged();
      notifyDataRefresh();
      if (res?.creditedCheckIn) {
        onToast(`Logged ${Math.round(actualMinutes)}m & updated check-in.`);
      } else if (state.sessionId) {
        onToast(`Saved ${Math.round(actualMinutes)}m focus block to Daily Note.`);
      } else {
        onToast('Focus block complete — add a track in Tracks & Goals to log history.');
      }

      const breakMins = Math.max(1, Math.round(state.breakSeconds / 60));
      if (shouldStartBreak) {
        startBreak(breakMins);
      } else {
        setState((prev) => ({ ...DEFAULT_STATE, preset: prev.preset, trackId: prev.trackId, breakSeconds: prev.breakSeconds }));
      }
      return res;
    },
    [elapsedSeconds, overtimeSeconds, state.sessionId, state.breakSeconds, onDataChanged, notifyDataRefresh, onToast, startBreak],
  );

  const abandonSession = useCallback(async () => {
    if (state.sessionId) {
      try {
        await api.abandonFocusSession(state.sessionId);
      } catch {
        // ignore if already gone
      }
    }
    setState((prev) => ({ ...DEFAULT_STATE, preset: prev.preset, trackId: prev.trackId, breakSeconds: prev.breakSeconds }));
    onDataChanged();
    notifyDataRefresh();
    onToast('Focus session cancelled.');
  }, [state.sessionId, onDataChanged, notifyDataRefresh, onToast]);

  const resetIdle = useCallback(() => {
    setState((prev) => ({ ...DEFAULT_STATE, preset: prev.preset, trackId: prev.trackId, breakSeconds: prev.breakSeconds }));
  }, []);

  const value: PomodoroContextValue = {
    state,
    elapsedSeconds,
    remainingSeconds,
    overtimeSeconds,
    isActive,
    isOvertime,
    draftPreset,
    draftTrackId,
    draftCommitmentId,
    draftIntention,
    draftAdjustMinutes,
    setDraftPreset: setDraftPresetWithReset,
    setDraftTrackId,
    setDraftCommitmentId,
    setDraftIntention,
    adjustPlannedMinutes,
    startFocus,
    pauseOrResume,
    openFinishLog,
    dismissFinishLog,
    completeSession,
    startBreak,
    abandonSession,
    resetIdle,
    notifyDataRefresh,
    formatClock,
  };

  return <PomodoroContext.Provider value={value}>{children}</PomodoroContext.Provider>;
}

export function usePomodoro(): PomodoroContextValue {
  const ctx = useContext(PomodoroContext);
  if (!ctx) throw new Error('usePomodoro must be used inside PomodoroProvider');
  return ctx;
}
