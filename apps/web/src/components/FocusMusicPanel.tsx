import { useMemo, useState } from 'react';
import {
  CURATED_STUDY_STATIONS,
  MUSIC_PROVIDER_LABELS,
  parseMusicSourceUrl,
} from '@braintrust/shared';
import {
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FolderOpen,
  Headphones,
  Link2,
  Loader2,
  Music2,
  Pause,
  Play,
  Plus,
  Radio,
  RefreshCw,
  Repeat,
  Repeat1,
  Search,
  Shuffle,
  SkipBack,
  SkipForward,
  Square,
  Trash2,
  Volume2,
  Waves,
  WifiOff,
  X,
} from 'lucide-react';
import { useMusic } from '../context/MusicContext.js';
import { AMBIENT_HINTS, AMBIENT_LABELS, AMBIENT_MODES } from '../lib/ambient.js';
import { getDesktopBridge } from '../lib/desktop.js';
import { SegmentedControl } from './SegmentedControl.js';

type MusicTab = 'radio' | 'local' | 'apps' | 'soundscapes';

function formatTime(secs: number): string {
  if (!Number.isFinite(secs) || secs < 0) return '0:00';
  const m = Math.floor(secs / 60);
  const s = Math.floor(secs % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

const GENRES = ['All', ...Array.from(new Set(CURATED_STUDY_STATIONS.map((s) => s.genre)))];

export function FocusMusicPanel() {
  const music = useMusic();
  const desktop = getDesktopBridge();

  const [expanded, setExpanded] = useState(false);
  const [tab, setTab] = useState<MusicTab>('radio');
  const [genreFilter, setGenreFilter] = useState('All');
  const [localSearch, setLocalSearch] = useState('');
  const [folderDraft, setFolderDraft] = useState(music.localLibrary.musicDir);
  const [savingDir, setSavingDir] = useState(false);

  const [presetName, setPresetName] = useState('');
  const [presetCategory, setPresetCategory] = useState('Study');
  const [presetUrl, setPresetUrl] = useState('');
  const [presetError, setPresetError] = useState<string | null>(null);
  const [addingPreset, setAddingPreset] = useState(false);

  const filteredStations = useMemo(
    () => (genreFilter === 'All'
      ? CURATED_STUDY_STATIONS
      : CURATED_STUDY_STATIONS.filter((s) => s.genre === genreFilter)),
    [genreFilter],
  );

  const filteredLocalTracks = useMemo(() => {
    const q = localSearch.trim().toLowerCase();
    if (!q) return music.localLibrary.tracks;
    return music.localLibrary.tracks.filter(
      (t) => t.title.toLowerCase().includes(q) || t.folder.toLowerCase().includes(q),
    );
  }, [localSearch, music.localLibrary.tracks]);

  const urlPreview = useMemo(() => {
    const trimmed = presetUrl.trim();
    if (!trimmed) return null;
    try {
      const parsed = parseMusicSourceUrl(trimmed);
      return { ok: true as const, parsed };
    } catch (err) {
      return {
        ok: false as const,
        message: err instanceof Error ? err.message : 'Invalid music URL.',
      };
    }
  }, [presetUrl]);

  const handleChooseFolder = async () => {
    if (!desktop) return;
    const picked = await desktop.pickDirectory();
    if (!picked) return;
    setFolderDraft(picked);
    setSavingDir(true);
    try {
      await music.setMusicDir(picked);
    } finally {
      setSavingDir(false);
    }
  };

  const handleSaveFolder = async () => {
    setSavingDir(true);
    try {
      await music.setMusicDir(folderDraft);
    } finally {
      setSavingDir(false);
    }
  };

  const handleAddPreset = async () => {
    setPresetError(null);
    const trimmedUrl = presetUrl.trim();
    const trimmedName = presetName.trim();
    if (!trimmedUrl) {
      setPresetError('Paste a YouTube Music, Spotify, Apple Music, SoundCloud, or audio stream URL.');
      return;
    }

    const fallbackName = urlPreview?.ok ? urlPreview.parsed.suggestedName : 'Study Playlist';
    setAddingPreset(true);
    try {
      const created = await music.addMusicPreset({
        name: trimmedName || fallbackName,
        category: presetCategory.trim() || 'Study',
        sourceUrl: trimmedUrl,
      });
      setPresetName('');
      setPresetUrl('');
      if (created.provider === 'direct_stream') {
        music.playDirectPreset(created);
      } else {
        music.openEmbedPreset(created);
      }
    } catch (err) {
      setPresetError(err instanceof Error ? err.message : 'Could not save playlist URL.');
    } finally {
      setAddingPreset(false);
    }
  };

  const showNativeTransport = music.sourceKind === 'local' || music.sourceKind === 'station';
  const hasAnyActive = showNativeTransport || music.sourceKind === 'embed' || music.ambientMode !== 'off';
  const barTitle = music.activeTitle || (music.ambientMode !== 'off' ? AMBIENT_LABELS[music.ambientMode] : 'Focus Music');
  const barSubtitle = music.isBuffering && !music.isPlaying
    ? 'Connecting...'
    : music.activeTitle
      ? music.activeSubtitle
      : music.ambientMode !== 'off'
        ? 'Soundscape active'
        : 'Radio, local files, playlists, or soundscapes';

  return (
    <div className="space-y-3">
      {/* Compact Single-Row Frosted Player Bar */}
      <div className={`${hasAnyActive ? 'bt-card-elevated' : 'bt-card'} px-5 py-3 flex flex-wrap items-center justify-between gap-2.5`}>
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          {hasAnyActive ? (
            <Music2
              className={`w-4 h-4 shrink-0 ${(music.isPlaying || music.sourceKind === 'embed') ? 'bt-pulse-dot' : ''}`}
              style={{
                color: (music.isPlaying || music.sourceKind === 'embed') ? 'var(--bt-accent)' : 'var(--bt-text-muted)',
                filter: (music.isPlaying || music.sourceKind === 'embed') ? 'drop-shadow(0 0 6px var(--bt-accent-glow))' : undefined,
              }}
              aria-hidden="true"
            />
          ) : (
            <Headphones className="w-4 h-4 shrink-0 text-[var(--bt-text-muted)]" aria-hidden="true" />
          )}
          <div className="min-w-0 flex items-baseline gap-2">
            <span className="text-base font-medium truncate">{barTitle}</span>
            <span className="hidden sm:inline text-sm text-[var(--bt-text-muted)] truncate">{barSubtitle}</span>
          </div>
          {!music.isOnline && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[8px] bg-[var(--bt-warn-soft)] text-[var(--bt-warn)] text-sm font-medium shrink-0">
              <WifiOff className="w-3.5 h-3.5" aria-hidden="true" /> Offline
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {showNativeTransport && (
            <>
              <button type="button" onClick={music.prevTrack} className="bt-btn bt-btn-ghost p-1.5" title="Previous" aria-label="Previous track or station">
                <SkipBack className="w-4 h-4" aria-hidden="true" />
              </button>
              <button type="button" onClick={music.togglePlay} className="bt-btn bt-btn-ghost p-1.5" title={music.isPlaying ? 'Pause' : 'Play'} aria-label={music.isPlaying ? 'Pause' : 'Play'}>
                {music.isBuffering && !music.isPlaying
                  ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  : music.isPlaying
                    ? <Pause className="w-4 h-4" aria-hidden="true" />
                    : <Play className="w-4 h-4 fill-current" aria-hidden="true" />}
              </button>
              <button type="button" onClick={music.nextTrack} className="bt-btn bt-btn-ghost p-1.5" title="Next" aria-label="Next track or station">
                <SkipForward className="w-4 h-4" aria-hidden="true" />
              </button>
              <button type="button" onClick={music.stopMusic} className="bt-btn bt-btn-ghost p-1.5 text-[var(--bt-text-muted)]" title="Stop" aria-label="Stop music">
                <Square className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <div className="hidden md:flex items-center gap-1.5 px-1 text-[var(--bt-text-muted)]">
                <Volume2 className="w-4 h-4" aria-hidden="true" />
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={music.volume}
                  onChange={(e) => music.setVolume(Number(e.target.value))}
                  className="w-16 cursor-pointer"
                  aria-label="Music volume"
                />
              </div>
            </>
          )}

          {music.sourceKind === 'embed' && (
            <>
              <button
                type="button"
                onClick={music.toggleEmbedMinimized}
                className="bt-btn bt-btn-ghost p-1.5"
                title={music.embedMinimized ? 'Show player' : 'Minimize player'}
                aria-label={music.embedMinimized ? 'Show player' : 'Minimize player'}
              >
                {music.embedMinimized ? <ChevronUp className="w-4 h-4" aria-hidden="true" /> : <ChevronDown className="w-4 h-4" aria-hidden="true" />}
              </button>
              <button
                type="button"
                onClick={music.closeEmbed}
                className="bt-btn bt-btn-ghost p-1.5 text-[var(--bt-text-muted)] hover:text-[var(--bt-danger)]"
                title="Stop player"
                aria-label="Stop player"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            aria-expanded={expanded}
            className="bt-btn bt-btn-ghost px-3 py-1.5 text-sm"
          >
            {expanded ? <ChevronUp className="w-4 h-4" aria-hidden="true" /> : <ChevronDown className="w-4 h-4" aria-hidden="true" />}
            {expanded ? 'Hide' : 'Browse'}
          </button>
        </div>
      </div>

      {/* Expandable Music Studio Drawer */}
      {expanded && (
        <div className="bt-card-elevated overflow-hidden bt-page-in">
          <div className="px-4 py-3 border-b border-[var(--bt-border)] flex flex-wrap items-center justify-between gap-2.5">
            <SegmentedControl
              ariaLabel="Music source"
              mode="tablist"
              value={tab}
              onChange={setTab}
              options={[
                { value: 'radio', label: 'Radio', icon: <Radio className="w-3.5 h-3.5 shrink-0" aria-hidden="true" /> },
                { value: 'local', label: `Local (${music.localLibrary.tracks.length})`, icon: <FolderOpen className="w-3.5 h-3.5 shrink-0" aria-hidden="true" /> },
                { value: 'apps', label: 'Playlists', icon: <Link2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" /> },
                { value: 'soundscapes', label: 'Soundscapes', icon: <Waves className="w-3.5 h-3.5 shrink-0" aria-hidden="true" /> },
              ]}
            />

            {showNativeTransport && (
              <div className="flex items-center gap-2 text-sm text-[var(--bt-text-muted)]">
                {music.sourceKind === 'local' && (
                  <>
                    <button
                      type="button"
                      onClick={music.toggleShuffle}
                      className="bt-btn bt-btn-ghost p-1.5"
                      style={{ color: music.shuffle ? 'var(--bt-accent)' : 'var(--bt-text-muted)' }}
                      title="Shuffle"
                      aria-label="Toggle shuffle"
                      aria-pressed={music.shuffle}
                    >
                      <Shuffle className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={music.cycleRepeat}
                      className="bt-btn bt-btn-ghost p-1.5"
                      style={{ color: music.repeatMode !== 'off' ? 'var(--bt-accent)' : 'var(--bt-text-muted)' }}
                      title={`Repeat: ${music.repeatMode}`}
                      aria-label={`Repeat mode: ${music.repeatMode}`}
                    >
                      {music.repeatMode === 'one' ? <Repeat1 className="w-3.5 h-3.5" aria-hidden="true" /> : <Repeat className="w-3.5 h-3.5" aria-hidden="true" />}
                    </button>
                  </>
                )}
                <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={music.autoPauseOnBreak}
                    onChange={(e) => music.setAutoPauseOnBreak(e.target.checked)}
                  />
                  Auto-pause on break
                </label>
              </div>
            )}
          </div>

          <div className="p-4 space-y-3.5">
            {showNativeTransport && music.sourceKind === 'local' && music.duration > 0 && (
              <div className="flex items-center gap-2.5 text-sm text-[var(--bt-text-muted)] tabular-nums">
                <span>{formatTime(music.currentTime)}</span>
                <input
                  type="range"
                  min={0}
                  max={music.duration}
                  step={0.5}
                  value={Math.min(music.currentTime, music.duration)}
                  onChange={(e) => music.seek(Number(e.target.value))}
                  className="flex-1 cursor-pointer"
                  aria-label="Seek track"
                />
                <span>{formatTime(music.duration)}</span>
              </div>
            )}

            {music.audioError && (
              <div role="alert" className="text-sm px-3 py-2 rounded-[8px] bg-[var(--bt-warn-soft)] text-[var(--bt-warn)]">
                {music.audioError}
              </div>
            )}

            {/* TAB 1: Radio */}
            {tab === 'radio' && (
              <div className="space-y-3">
                <SegmentedControl
                  ariaLabel="Radio genre filter"
                  value={genreFilter}
                  onChange={setGenreFilter}
                  options={GENRES.map((genre) => ({ value: genre, label: genre }))}
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-60 overflow-y-auto pr-1">
                  {filteredStations.map((station) => {
                    const isCurrent = music.activeStation?.id === station.id;
                    return (
                      <button
                        key={station.id}
                        type="button"
                        onClick={() => (isCurrent ? music.togglePlay() : music.playStation(station))}
                        className="text-left p-2.5 rounded-[10px] border transition-[background-color,border-color] duration-150 cursor-pointer flex items-center gap-2.5"
                        style={{
                          borderColor: isCurrent ? 'var(--bt-accent)' : 'var(--bt-border)',
                          backgroundColor: isCurrent ? 'var(--bt-accent-soft)' : 'var(--bt-input-bg)',
                        }}
                      >
                        <span className="w-8 h-8 rounded-[8px] border border-[var(--bt-border)] bg-[var(--bt-surface-2)] flex items-center justify-center shrink-0 text-[var(--bt-text)]">
                          {isCurrent && music.isBuffering && !music.isPlaying
                            ? <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                            : isCurrent && music.isPlaying
                              ? <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                              : <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: station.color }} aria-hidden="true" />
                            <span className="text-base font-medium truncate">{station.name}</span>
                          </div>
                          <div className="text-sm text-[var(--bt-text-muted)] truncate">{station.genre}</div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* TAB 2: Local Music Folder */}
            {tab === 'local' && (
              <div className="space-y-3">
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    aria-label="Local music folder path"
                    value={folderDraft}
                    onChange={(e) => setFolderDraft(e.target.value)}
                    placeholder="Path to local music folder..."
                    className="bt-input flex-1 px-3 py-1.5 text-sm font-mono min-w-0"
                  />
                  {desktop && (
                    <button
                      type="button"
                      onClick={() => void handleChooseFolder()}
                      disabled={savingDir}
                      className="bt-btn bt-btn-ghost px-3 py-1.5 text-sm shrink-0"
                    >
                      <FolderOpen className="w-4 h-4" aria-hidden="true" /> Browse
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleSaveFolder()}
                    disabled={savingDir}
                    className="bt-btn bt-btn-ghost px-3 py-1.5 text-sm shrink-0"
                  >
                    <RefreshCw className={`w-4 h-4 ${savingDir ? 'animate-spin' : ''}`} aria-hidden="true" /> Scan
                  </button>
                </div>

                {music.localLibrary.tracks.length > 0 && (
                  <div className="relative">
                    <Search className="w-4 h-4 text-[var(--bt-text-muted)] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                    <input
                      aria-label="Filter local tracks"
                      value={localSearch}
                      onChange={(e) => setLocalSearch(e.target.value)}
                      placeholder="Filter local tracks..."
                      className="bt-input w-full pl-9 pr-3 py-1.5 text-sm"
                    />
                  </div>
                )}

                {music.localLibrary.tracks.length === 0 ? (
                  <div className="py-5 text-center text-sm text-[var(--bt-text-muted)]">
                    Point to any folder of MP3, WAV, FLAC, M4A, OGG, AAC, OPUS, or WebM tracks.
                  </div>
                ) : (
                  <div className="max-h-56 overflow-y-auto divide-y divide-[var(--bt-border)] rounded-[12px] border border-[var(--bt-border)] bg-[var(--bt-input-bg)]">
                    {filteredLocalTracks.map((track) => {
                      const realIdx = music.localLibrary.tracks.findIndex((t) => t.relPath === track.relPath);
                      const isCurrent = music.sourceKind === 'local' && music.activeLocalIndex === realIdx;
                      return (
                        <button
                          key={track.relPath}
                          type="button"
                          onClick={() => (isCurrent ? music.togglePlay() : music.playLocalTrack(realIdx))}
                          className="w-full text-left px-3.5 py-2.5 flex items-center justify-between gap-2 hover:bg-[var(--bt-surface-2)] transition-colors duration-150 cursor-pointer"
                          style={{ backgroundColor: isCurrent ? 'var(--bt-accent-soft)' : undefined }}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            {isCurrent && music.isPlaying
                              ? <Pause className="w-4 h-4 text-[var(--bt-accent)] shrink-0" aria-hidden="true" />
                              : <Play className="w-4 h-4 text-[var(--bt-text-muted)] shrink-0" aria-hidden="true" />}
                            <div className="min-w-0">
                              <div className="text-base font-medium truncate">{track.title}</div>
                              <div className="text-sm text-[var(--bt-text-muted)] truncate">{track.folder}</div>
                            </div>
                          </div>
                          <span className="text-sm font-mono text-[var(--bt-text-muted)] shrink-0">{track.ext}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* TAB 3: Playlists & Connected Apps */}
            {tab === 'apps' && (
              <div className="space-y-3.5">
                <div className="space-y-2.5 pb-3.5 border-b border-[var(--bt-border)]">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      aria-label="Playlist name"
                      value={presetName}
                      onChange={(e) => setPresetName(e.target.value)}
                      placeholder={urlPreview?.ok ? urlPreview.parsed.suggestedName : 'Playlist name'}
                      className="bt-input px-3 py-1.5 text-sm"
                    />
                    <input
                      aria-label="Playlist category"
                      value={presetCategory}
                      onChange={(e) => setPresetCategory(e.target.value)}
                      placeholder="Category"
                      className="bt-input px-3 py-1.5 text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => void handleAddPreset()}
                      disabled={addingPreset || !presetUrl.trim()}
                      className="bt-btn bt-btn-ghost px-3 py-1.5 text-sm"
                    >
                      <Plus className="w-4 h-4" aria-hidden="true" /> {addingPreset ? 'Saving...' : 'Save Playlist'}
                    </button>
                  </div>
                  <input
                    aria-label="Playlist or stream URL"
                    value={presetUrl}
                    onChange={(e) => {
                      setPresetUrl(e.target.value);
                      if (presetError) setPresetError(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void handleAddPreset();
                    }}
                    placeholder="Paste YouTube Music, Spotify, Apple Music, SoundCloud, or stream URL..."
                    className="bt-input w-full px-3 py-1.5 text-sm font-mono"
                  />

                  {presetError ? (
                    <div role="alert" className="text-sm text-[var(--bt-danger)]">{presetError}</div>
                  ) : urlPreview?.ok ? (
                    <div className="text-sm text-[var(--bt-accent)]">
                      Detected: {urlPreview.parsed.suggestedName} ({MUSIC_PROVIDER_LABELS[urlPreview.parsed.provider]})
                    </div>
                  ) : urlPreview && !urlPreview.ok ? (
                    <div className="text-sm text-[var(--bt-warn)]">{urlPreview.message}</div>
                  ) : (
                    <div className="text-sm text-[var(--bt-text-muted)]">
                      Supports YouTube Music playlists (<code className="font-mono">/playlist?list=...</code>, <code className="font-mono">/browse/VL...</code>, album links), Spotify, Apple Music, and SoundCloud.
                    </div>
                  )}
                </div>

                {music.musicPresets.length === 0 ? (
                  <div className="text-center py-4 text-sm text-[var(--bt-text-muted)]">
                    No saved playlists yet.
                  </div>
                ) : (
                  <div className="divide-y divide-[var(--bt-border)] rounded-[12px] border border-[var(--bt-border)] bg-[var(--bt-input-bg)]">
                    {music.musicPresets.map((p) => {
                      const active = music.activeEmbedPreset?.id === p.id;
                      return (
                        <div
                          key={p.id}
                          className="px-3.5 py-2.5 flex items-center justify-between gap-2 transition-colors duration-150"
                          style={{
                            backgroundColor: active ? 'var(--bt-accent-soft)' : undefined,
                          }}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              if (p.provider === 'direct_stream') {
                                music.playDirectPreset(p);
                              } else if (active) {
                                music.setEmbedMinimized(false);
                              } else {
                                music.openEmbedPreset(p);
                              }
                            }}
                            className="flex-1 min-w-0 text-left flex items-center gap-2.5 cursor-pointer"
                          >
                            <Play className="w-4 h-4 shrink-0" style={{ color: active ? 'var(--bt-accent)' : 'var(--bt-text-muted)' }} aria-hidden="true" />
                            <div className="min-w-0">
                              <div className="text-base font-medium truncate">{p.name}</div>
                              <div className="text-sm text-[var(--bt-text-muted)] truncate">
                                {MUSIC_PROVIDER_LABELS[p.provider]} · {p.category}
                              </div>
                            </div>
                          </button>
                          <a
                            href={p.sourceUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="p-1.5 rounded-[6px] text-[var(--bt-text-muted)] hover:text-[var(--bt-text)] hover:bg-[var(--bt-surface-2)] transition-colors duration-150"
                            title="Open in app or browser"
                            aria-label={`Open ${p.name} in browser`}
                          >
                            <ExternalLink className="w-4 h-4" aria-hidden="true" />
                          </a>
                          <button
                            type="button"
                            onClick={() => void music.removeMusicPreset(p.id)}
                            className="p-1.5 rounded-[6px] text-[var(--bt-text-muted)] hover:text-[var(--bt-danger)] hover:bg-[var(--bt-surface-2)] cursor-pointer transition-colors duration-150"
                            title="Delete saved playlist"
                            aria-label={`Delete ${p.name}`}
                          >
                            <Trash2 className="w-4 h-4" aria-hidden="true" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

                {music.activeEmbedPreset && (
                  <div className="pt-3 border-t border-[var(--bt-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-base font-medium truncate">
                        {music.activeEmbedPreset.name} · {MUSIC_PROVIDER_LABELS[music.activeEmbedPreset.provider]}
                      </div>
                      <div className="text-sm text-[var(--bt-text-muted)]">
                        Playing in floating dock. Keeps playing across tabs.
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={music.toggleEmbedMinimized}
                        className="bt-btn bt-btn-ghost px-3 py-1.5 text-sm"
                      >
                        {music.embedMinimized ? 'Show Player' : 'Minimize'}
                      </button>
                      <button
                        type="button"
                        onClick={music.closeEmbed}
                        className="bt-btn bt-btn-ghost px-3 py-1.5 text-sm text-[var(--bt-danger)]"
                      >
                        Stop
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* TAB 4: Soundscapes */}
            {tab === 'soundscapes' && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {AMBIENT_MODES.map((mode) => {
                    const active = music.ambientMode === mode;
                    return (
                      <button
                        key={mode}
                        type="button"
                        aria-pressed={active}
                        onClick={() => music.setAmbientMode(mode)}
                        className="p-2.5 rounded-[10px] border text-left transition-[background-color,border-color] duration-150 cursor-pointer"
                        style={{
                          borderColor: active ? 'var(--bt-accent)' : 'var(--bt-border)',
                          backgroundColor: active ? 'var(--bt-accent-soft)' : 'var(--bt-input-bg)',
                        }}
                      >
                        <div className="text-base font-medium truncate">{AMBIENT_LABELS[mode]}</div>
                        <div className="text-sm text-[var(--bt-text-muted)] line-clamp-1 mt-0.5">{AMBIENT_HINTS[mode]}</div>
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center justify-between gap-3 text-sm text-[var(--bt-text-muted)] pt-2 border-t border-[var(--bt-border)]">
                  <label htmlFor="ambient-volume-slider">Layer volume</label>
                  <div className="flex items-center gap-2">
                    <Volume2 className="w-4 h-4" aria-hidden="true" />
                    <input
                      id="ambient-volume-slider"
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={music.ambientVolume}
                      onChange={(e) => music.setAmbientVolume(Number(e.target.value))}
                      className="w-28 cursor-pointer"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
