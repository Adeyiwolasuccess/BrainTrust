import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  CURATED_STUDY_STATIONS,
  type CreateMusicPresetInput,
  type CuratedStation,
  type LocalMusicLibraryResponse,
  type MusicPreset,
} from '@braintrust/shared';
import { AmbientSoundEngine, type AmbientMode } from '../lib/ambient.js';
import { api } from '../lib/api.js';
import { usePomodoro } from './PomodoroContext.js';

export type MusicSourceKind = 'none' | 'local' | 'station' | 'embed';
export type RepeatMode = 'off' | 'all' | 'one';

const MUSIC_PREFS_KEY = 'braintrust_music_prefs_v1';

interface StoredMusicPrefs {
  volume: number;
  ambientVolume: number;
  shuffle: boolean;
  repeatMode: RepeatMode;
  autoPauseOnBreak: boolean;
}

function loadPrefs(): StoredMusicPrefs {
  try {
    const raw = localStorage.getItem(MUSIC_PREFS_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<StoredMusicPrefs>;
      return {
        volume: typeof p.volume === 'number' ? p.volume : 0.72,
        ambientVolume: typeof p.ambientVolume === 'number' ? p.ambientVolume : 0.42,
        shuffle: Boolean(p.shuffle),
        repeatMode: p.repeatMode === 'all' || p.repeatMode === 'one' ? p.repeatMode : 'all',
        autoPauseOnBreak: p.autoPauseOnBreak !== false,
      };
    }
  } catch {
    // ignore storage errors
  }
  return {
    volume: 0.72,
    ambientVolume: 0.42,
    shuffle: false,
    repeatMode: 'all',
    autoPauseOnBreak: true,
  };
}

interface MusicContextValue {
  // Ambient layer (offline Web Audio)
  ambientMode: AmbientMode;
  ambientVolume: number;
  setAmbientMode: (mode: AmbientMode) => void;
  setAmbientVolume: (vol: number) => void;

  // Audio playback deck (local library + curated radio + direct streams)
  sourceKind: MusicSourceKind;
  isPlaying: boolean;
  isBuffering: boolean;
  volume: number;
  currentTime: number;
  duration: number;
  shuffle: boolean;
  repeatMode: RepeatMode;
  autoPauseOnBreak: boolean;
  isOnline: boolean;
  audioError: string | null;

  activeStation: CuratedStation | null;
  activeLocalIndex: number;
  activeEmbedPreset: MusicPreset | null;
  embedMinimized: boolean;
  activeTitle: string;
  activeSubtitle: string;

  localLibrary: LocalMusicLibraryResponse;
  musicPresets: MusicPreset[];

  playLocalTrack: (index: number) => void;
  playStation: (station: CuratedStation) => void;
  playDirectPreset: (preset: MusicPreset) => void;
  openEmbedPreset: (preset: MusicPreset) => void;
  closeEmbed: () => void;
  setEmbedMinimized: (minimized: boolean) => void;
  toggleEmbedMinimized: () => void;
  togglePlay: () => void;
  nextTrack: () => void;
  prevTrack: () => void;
  seek: (seconds: number) => void;
  stopMusic: () => void;
  setVolume: (vol: number) => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  setAutoPauseOnBreak: (enabled: boolean) => void;

  refreshLocalLibrary: (dir?: string) => Promise<void>;
  setMusicDir: (dir: string) => Promise<void>;
  addMusicPreset: (input: CreateMusicPresetInput) => Promise<MusicPreset>;
  removeMusicPreset: (id: string) => Promise<void>;
}

const MusicContext = createContext<MusicContextValue | null>(null);

export function MusicProvider({
  initialMusicDir,
  onToast,
  children,
}: {
  initialMusicDir: string;
  onToast: (msg: string) => void;
  children: ReactNode;
}) {
  const { state: pomoState } = usePomodoro();
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const ambientRef = useRef<AmbientSoundEngine | null>(null);
  const pausedForBreakRef = useRef(false);
  const playRequestIdRef = useRef(0);

  const initialPrefs = useMemo(() => loadPrefs(), []);
  const [ambientMode, setAmbientModeState] = useState<AmbientMode>('off');
  const [ambientVolume, setAmbientVolumeState] = useState(initialPrefs.ambientVolume);

  const [sourceKind, setSourceKind] = useState<MusicSourceKind>('none');
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [volume, setVolumeState] = useState(initialPrefs.volume);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [shuffle, setShuffle] = useState(initialPrefs.shuffle);
  const [repeatMode, setRepeatMode] = useState<RepeatMode>(initialPrefs.repeatMode);
  const [autoPauseOnBreak, setAutoPauseOnBreak] = useState(initialPrefs.autoPauseOnBreak);
  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
  const [audioError, setAudioError] = useState<string | null>(null);

  const [activeStation, setActiveStation] = useState<CuratedStation | null>(null);
  const [activeLocalIndex, setActiveLocalIndex] = useState(-1);
  const [activeDirectPreset, setActiveDirectPreset] = useState<MusicPreset | null>(null);
  const [activeEmbedPreset, setActiveEmbedPreset] = useState<MusicPreset | null>(null);
  const [embedMinimized, setEmbedMinimized] = useState(false);

  const [localLibrary, setLocalLibrary] = useState<LocalMusicLibraryResponse>({
    musicDir: initialMusicDir,
    exists: false,
    tracks: [],
  });
  const [musicPresets, setMusicPresets] = useState<MusicPreset[]>([]);

  // Persist user audio preferences
  useEffect(() => {
    try {
      const payload: StoredMusicPrefs = {
        volume,
        ambientVolume,
        shuffle,
        repeatMode,
        autoPauseOnBreak,
      };
      localStorage.setItem(MUSIC_PREFS_KEY, JSON.stringify(payload));
    } catch {
      // ignore storage errors
    }
  }, [volume, ambientVolume, shuffle, repeatMode, autoPauseOnBreak]);

  // Track online / offline state gracefully
  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Init Web Audio ambient engine
  useEffect(() => {
    const engine = new AmbientSoundEngine();
    engine.setVolume(initialPrefs.ambientVolume);
    ambientRef.current = engine;
    return () => {
      engine.dispose();
      ambientRef.current = null;
    };
  }, [initialPrefs.ambientVolume]);

  // Init shared HTMLAudioElement (lives across route transitions)
  useEffect(() => {
    const audio = new Audio();
    audio.preload = 'metadata';
    audio.volume = initialPrefs.volume;
    audioRef.current = audio;

    const onLoadStart = () => {
      if (audio.getAttribute('src')) setIsBuffering(true);
    };
    const onWaiting = () => {
      if (audio.getAttribute('src')) setIsBuffering(true);
    };
    const onCanPlay = () => setIsBuffering(false);
    const onPlaying = () => setIsBuffering(false);
    const onPlay = () => {
      setIsPlaying(true);
      setAudioError(null);
    };
    const onPause = () => {
      setIsPlaying(false);
      setIsBuffering(false);
    };
    const onTime = () => setCurrentTime(audio.currentTime || 0);
    const onMeta = () => setDuration(Number.isFinite(audio.duration) ? audio.duration : 0);
    const onErr = () => {
      if (!audio.getAttribute('src')) return;
      setIsPlaying(false);
      setIsBuffering(false);
      setAudioError(
        typeof navigator !== 'undefined' && !navigator.onLine
          ? 'You appear to be offline — switch to Local Folder or offline Soundscapes.'
          : 'Could not play this audio source. Try another station or local track.',
      );
    };

    audio.addEventListener('loadstart', onLoadStart);
    audio.addEventListener('waiting', onWaiting);
    audio.addEventListener('canplay', onCanPlay);
    audio.addEventListener('playing', onPlaying);
    audio.addEventListener('play', onPlay);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('timeupdate', onTime);
    audio.addEventListener('loadedmetadata', onMeta);
    audio.addEventListener('durationchange', onMeta);
    audio.addEventListener('error', onErr);

    return () => {
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
      audio.removeEventListener('loadstart', onLoadStart);
      audio.removeEventListener('waiting', onWaiting);
      audio.removeEventListener('canplay', onCanPlay);
      audio.removeEventListener('playing', onPlaying);
      audio.removeEventListener('play', onPlay);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('timeupdate', onTime);
      audio.removeEventListener('loadedmetadata', onMeta);
      audio.removeEventListener('durationchange', onMeta);
      audio.removeEventListener('error', onErr);
      audioRef.current = null;
    };
  }, [initialPrefs.volume]);

  const refreshLocalLibrary = useCallback(async (dir?: string) => {
    try {
      const lib = await api.getLocalMusicLibrary(dir);
      setLocalLibrary(lib);
    } catch {
      // ignore initial load error
    }
  }, []);

  const refreshPresets = useCallback(async () => {
    try {
      const list = await api.listMusicPresets();
      setMusicPresets(list);
    } catch {
      // ignore initial load error
    }
  }, []);

  useEffect(() => {
    void refreshLocalLibrary();
    void refreshPresets();
  }, [refreshLocalLibrary, refreshPresets]);

  const setAmbientMode = useCallback((mode: AmbientMode) => {
    setAmbientModeState(mode);
    ambientRef.current?.setVolume(ambientVolume);
    ambientRef.current?.setMode(mode);
  }, [ambientVolume]);

  const setAmbientVolume = useCallback((vol: number) => {
    const clamped = Math.max(0, Math.min(1, vol));
    setAmbientVolumeState(clamped);
    ambientRef.current?.setVolume(clamped);
  }, []);

  const setVolume = useCallback((vol: number) => {
    const clamped = Math.max(0, Math.min(1, vol));
    setVolumeState(clamped);
    if (audioRef.current) {
      audioRef.current.volume = clamped;
    }
  }, []);

  const playLocalTrack = useCallback((index: number) => {
    const tracks = localLibrary.tracks;
    if (index < 0 || index >= tracks.length) return;
    const track = tracks[index]!;
    const audio = audioRef.current;
    if (!audio) return;

    const reqId = ++playRequestIdRef.current;
    setAudioError(null);
    setActiveStation(null);
    setActiveDirectPreset(null);
    setActiveEmbedPreset(null);
    setEmbedMinimized(false);
    setActiveLocalIndex(index);
    setSourceKind('local');
    setIsBuffering(true);
    audio.pause();
    audio.src = `/api/music/file?path=${encodeURIComponent(track.relPath)}`;
    audio.load();
    audio.currentTime = 0;
    void audio.play().catch((err: unknown) => {
      if (reqId !== playRequestIdRef.current) return;
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setIsBuffering(false);
      setAudioError('Playback blocked — click Play to start.');
    });
  }, [localLibrary.tracks]);

  const playStation = useCallback((station: CuratedStation) => {
    const audio = audioRef.current;
    if (!audio) return;
    const reqId = ++playRequestIdRef.current;
    setAudioError(null);
    setActiveLocalIndex(-1);
    setActiveDirectPreset(null);
    setActiveEmbedPreset(null);
    setEmbedMinimized(false);
    setActiveStation(station);
    setSourceKind('station');
    setCurrentTime(0);
    setDuration(0);
    setIsBuffering(true);
    audio.pause();
    audio.src = station.streamUrl;
    audio.load();
    void audio.play().catch((err: unknown) => {
      if (reqId !== playRequestIdRef.current) return;
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setIsBuffering(false);
      setAudioError(
        !navigator.onLine
          ? 'Offline — pick a Local Folder track or built-in Soundscape.'
          : `Could not connect to ${station.name}.`,
      );
    });
  }, []);

  const playDirectPreset = useCallback((preset: MusicPreset) => {
    const audio = audioRef.current;
    if (!audio) return;
    const reqId = ++playRequestIdRef.current;
    setAudioError(null);
    setActiveLocalIndex(-1);
    setActiveStation(null);
    setActiveEmbedPreset(null);
    setEmbedMinimized(false);
    setActiveDirectPreset(preset);
    setSourceKind('station');
    setCurrentTime(0);
    setDuration(0);
    setIsBuffering(true);
    audio.pause();
    audio.src = preset.sourceUrl;
    audio.load();
    void audio.play().catch((err: unknown) => {
      if (reqId !== playRequestIdRef.current) return;
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setIsBuffering(false);
      setAudioError(`Could not stream ${preset.name}.`);
    });
  }, []);

  const openEmbedPreset = useCallback((preset: MusicPreset) => {
    // Pause native audio so two players don't talk over each other
    playRequestIdRef.current += 1;
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.removeAttribute('src');
      audioRef.current.load();
    }
    setIsPlaying(false);
    setIsBuffering(false);
    setActiveStation(null);
    setActiveDirectPreset(null);
    setActiveLocalIndex(-1);
    setActiveEmbedPreset(preset);
    setEmbedMinimized(false);
    setSourceKind('embed');
    setAudioError(null);
  }, []);

  const closeEmbed = useCallback(() => {
    setActiveEmbedPreset(null);
    setEmbedMinimized(false);
    if (sourceKind === 'embed') setSourceKind('none');
  }, [sourceKind]);

  const toggleEmbedMinimized = useCallback(() => {
    setEmbedMinimized((prev) => !prev);
  }, []);

  const stopMusic = useCallback(() => {
    playRequestIdRef.current += 1;
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.removeAttribute('src');
      audioRef.current.load();
    }
    setIsPlaying(false);
    setIsBuffering(false);
    setSourceKind('none');
    setActiveStation(null);
    setActiveDirectPreset(null);
    setActiveLocalIndex(-1);
    setCurrentTime(0);
    setDuration(0);
    setAudioError(null);
  }, []);

  const togglePlay = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || sourceKind === 'none' || sourceKind === 'embed') return;
    if (audio.paused) {
      void audio.play().catch(() => {});
    } else {
      audio.pause();
    }
  }, [sourceKind]);

  const nextTrack = useCallback(() => {
    if (sourceKind === 'local' && localLibrary.tracks.length > 0) {
      if (shuffle && localLibrary.tracks.length > 1) {
        let pick = activeLocalIndex;
        while (pick === activeLocalIndex) {
          pick = Math.floor(Math.random() * localLibrary.tracks.length);
        }
        playLocalTrack(pick);
        return;
      }
      const nextIdx = (activeLocalIndex + 1) % localLibrary.tracks.length;
      playLocalTrack(nextIdx);
      return;
    }

    if (sourceKind === 'station' && activeStation) {
      const idx = CURATED_STUDY_STATIONS.findIndex((s) => s.id === activeStation.id);
      const next = CURATED_STUDY_STATIONS[(idx + 1) % CURATED_STUDY_STATIONS.length];
      if (next) playStation(next);
    }
  }, [sourceKind, localLibrary.tracks.length, shuffle, activeLocalIndex, playLocalTrack, activeStation, playStation]);

  const prevTrack = useCallback(() => {
    if (sourceKind === 'local' && localLibrary.tracks.length > 0) {
      if (audioRef.current && audioRef.current.currentTime > 4) {
        audioRef.current.currentTime = 0;
        return;
      }
      const prevIdx = (activeLocalIndex - 1 + localLibrary.tracks.length) % localLibrary.tracks.length;
      playLocalTrack(prevIdx);
      return;
    }

    if (sourceKind === 'station' && activeStation) {
      const idx = CURATED_STUDY_STATIONS.findIndex((s) => s.id === activeStation.id);
      const prev = CURATED_STUDY_STATIONS[(idx - 1 + CURATED_STUDY_STATIONS.length) % CURATED_STUDY_STATIONS.length];
      if (prev) playStation(prev);
    }
  }, [sourceKind, localLibrary.tracks.length, activeLocalIndex, playLocalTrack, activeStation, playStation]);

  const seek = useCallback((seconds: number) => {
    if (!audioRef.current || sourceKind !== 'local') return;
    audioRef.current.currentTime = Math.max(0, Math.min(duration || seconds, seconds));
    setCurrentTime(audioRef.current.currentTime);
  }, [sourceKind, duration]);

  // Handle track ended cleanly (repeat one / shuffle / repeat all)
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const onEnded = () => {
      if (sourceKind !== 'local') return;
      if (repeatMode === 'one') {
        audio.currentTime = 0;
        void audio.play().catch(() => {});
        return;
      }
      if (shuffle || repeatMode === 'all' || activeLocalIndex < localLibrary.tracks.length - 1) {
        nextTrack();
      } else {
        setIsPlaying(false);
      }
    };
    audio.addEventListener('ended', onEnded);
    return () => audio.removeEventListener('ended', onEnded);
  }, [sourceKind, repeatMode, shuffle, activeLocalIndex, localLibrary.tracks.length, nextTrack]);

  // Auto-pause audio during Pomodoro rest break and resume when focus starts back up
  useEffect(() => {
    if (!autoPauseOnBreak) return;
    const audio = audioRef.current;
    if (!audio || sourceKind === 'none' || sourceKind === 'embed') return;

    if (pomoState.mode === 'break' && !audio.paused) {
      audio.pause();
      pausedForBreakRef.current = true;
    } else if (pomoState.mode === 'focus' && pausedForBreakRef.current) {
      pausedForBreakRef.current = false;
      void audio.play().catch(() => {});
    }
  }, [pomoState.mode, autoPauseOnBreak, sourceKind]);

  const setMusicDir = useCallback(async (dir: string) => {
    const trimmed = dir.trim();
    await api.updateSettings({ musicDir: trimmed });
    await refreshLocalLibrary(trimmed);
    onToast(trimmed ? 'Updated local music folder.' : 'Cleared local music folder.');
  }, [refreshLocalLibrary, onToast]);

  const addMusicPreset = useCallback(async (input: CreateMusicPresetInput) => {
    const created = await api.createMusicPreset(input);
    setMusicPresets((prev) => [created, ...prev]);
    onToast(`Saved "${created.name}" to Connected Apps.`);
    return created;
  }, [onToast]);

  const removeMusicPreset = useCallback(async (id: string) => {
    await api.deleteMusicPreset(id);
    setMusicPresets((prev) => prev.filter((p) => p.id !== id));
    if (activeEmbedPreset?.id === id) {
      closeEmbed();
    }
    if (activeDirectPreset?.id === id) {
      stopMusic();
    }
    onToast('Removed saved playlist.');
  }, [activeEmbedPreset?.id, activeDirectPreset?.id, closeEmbed, stopMusic, onToast]);

  const activeLocalTrack = activeLocalIndex >= 0 ? (localLibrary.tracks[activeLocalIndex] ?? null) : null;
  const activeTitle = activeLocalTrack
    ? activeLocalTrack.title
    : activeStation
      ? activeStation.name
      : activeDirectPreset
        ? activeDirectPreset.name
        : activeEmbedPreset
          ? activeEmbedPreset.name
          : '';
  const activeSubtitle = activeLocalTrack
    ? `Offline · ${activeLocalTrack.folder}`
    : activeStation
      ? `Radio · ${activeStation.genre}`
      : activeDirectPreset
        ? `Stream · ${activeDirectPreset.category}`
        : activeEmbedPreset
          ? `Connected · ${activeEmbedPreset.provider}`
          : '';

  const value: MusicContextValue = {
    ambientMode,
    ambientVolume,
    setAmbientMode,
    setAmbientVolume,
    sourceKind,
    isPlaying,
    isBuffering,
    volume,
    currentTime,
    duration,
    shuffle,
    repeatMode,
    autoPauseOnBreak,
    isOnline,
    audioError,
    activeStation,
    activeLocalIndex,
    activeEmbedPreset,
    embedMinimized,
    activeTitle,
    activeSubtitle,
    localLibrary,
    musicPresets,
    playLocalTrack,
    playStation,
    playDirectPreset,
    openEmbedPreset,
    closeEmbed,
    setEmbedMinimized,
    toggleEmbedMinimized,
    togglePlay,
    nextTrack,
    prevTrack,
    seek,
    stopMusic,
    setVolume,
    toggleShuffle: () => setShuffle((s) => !s),
    cycleRepeat: () => setRepeatMode((r) => (r === 'off' ? 'all' : r === 'all' ? 'one' : 'off')),
    setAutoPauseOnBreak,
    refreshLocalLibrary,
    setMusicDir,
    addMusicPreset,
    removeMusicPreset,
  };

  return <MusicContext.Provider value={value}>{children}</MusicContext.Provider>;
}

export function useMusic(): MusicContextValue {
  const ctx = useContext(MusicContext);
  if (!ctx) throw new Error('useMusic must be used inside MusicProvider');
  return ctx;
}
