import { useMemo, useState } from 'react';
import {
  CURATED_STUDY_STATIONS,
  MUSIC_PROVIDER_LABELS,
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
      setPresetError('Paste a Spotify, Apple Music, YouTube, SoundCloud, or audio stream URL.');
      return;
    }
    setAddingPreset(true);
    try {
      const created = await music.addMusicPreset({
        name: trimmedName || 'Study Playlist',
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
        : 'Radio, local files, or apps';

  return (
    <div className="space-y-3">
      {/* Compact Single-Row Player Bar (default state) */}
      <div className="bt-card px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          {hasAnyActive ? (
            <Music2
              className={`w-4 h-4 shrink-0 ${(music.isPlaying || music.sourceKind === 'embed') ? 'bt-pulse-dot' : ''}`}
              style={{ color: (music.isPlaying || music.sourceKind === 'embed') ? 'var(--bt-accent)' : 'var(--bt-text-muted)' }}
            />
          ) : (
            <Headphones className="w-4 h-4 shrink-0 text-[var(--bt-text-muted)]" />
          )}
          <div className="min-w-0 flex items-baseline gap-2">
            <span className="text-[14px] font-medium truncate">{barTitle}</span>
            <span className="hidden sm:inline text-[12px] text-[var(--bt-text-muted)] truncate">{barSubtitle}</span>
          </div>
          {!music.isOnline && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[8px] bg-[var(--bt-warn-soft)] text-[var(--bt-warn)] text-[12px] font-medium shrink-0">
              <WifiOff className="w-3 h-3" /> Offline
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {showNativeTransport && (
            <>
              <button onClick={music.prevTrack} className="bt-btn bt-btn-ghost p-1.5" title="Previous">
                <SkipBack className="w-3.5 h-3.5" />
              </button>
              <button onClick={music.togglePlay} className="bt-btn bt-btn-ghost p-1.5" title={music.isPlaying ? 'Pause' : 'Play'}>
                {music.isBuffering && !music.isPlaying
                  ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  : music.isPlaying
                    ? <Pause className="w-3.5 h-3.5" />
                    : <Play className="w-3.5 h-3.5 fill-current" />}
              </button>
              <button onClick={music.nextTrack} className="bt-btn bt-btn-ghost p-1.5" title="Next">
                <SkipForward className="w-3.5 h-3.5" />
              </button>
              <button onClick={music.stopMusic} className="bt-btn bt-btn-ghost p-1.5 text-[var(--bt-text-muted)]" title="Stop">
                <Square className="w-3 h-3" />
              </button>
              <div className="hidden md:flex items-center gap-1.5 px-1 text-[var(--bt-text-muted)]">
                <Volume2 className="w-3.5 h-3.5" />
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={music.volume}
                  onChange={(e) => music.setVolume(Number(e.target.value))}
                  className="w-16 accent-[var(--bt-accent)] cursor-pointer"
                  aria-label="Music volume"
                />
              </div>
            </>
          )}

          {music.sourceKind === 'embed' && (
            <>
              <button
                onClick={music.toggleEmbedMinimized}
                className="bt-btn bt-btn-ghost p-1.5"
                title={music.embedMinimized ? 'Show player' : 'Minimize player (keeps playing)'}
              >
                {music.embedMinimized ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>
              <button
                onClick={music.closeEmbed}
                className="bt-btn bt-btn-ghost p-1.5 text-[var(--bt-text-muted)] hover:text-[var(--bt-danger)]"
                title="Stop player"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </>
          )}

          <button
            onClick={() => setExpanded((prev) => !prev)}
            className="bt-btn bt-btn-ghost px-2.5 py-1 text-[12px]"
          >
            {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            {expanded ? 'Hide' : 'Browse'}
          </button>
        </div>
      </div>

      {/* Expandable Music Studio Drawer */}
      {expanded && (
        <div className="bt-card p-4 space-y-3.5 bt-page-in">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex flex-wrap p-0.5 rounded-[8px] bg-[var(--bt-surface-2)] border border-[var(--bt-border)] gap-0.5">
              {([
                { id: 'radio', label: 'Radio', Icon: Radio },
                { id: 'local', label: `Local (${music.localLibrary.tracks.length})`, Icon: FolderOpen },
                { id: 'apps', label: 'Apps', Icon: Link2 },
                { id: 'soundscapes', label: 'Soundscapes', Icon: Waves },
              ] as const).map(({ id, label, Icon }) => {
                const active = tab === id;
                return (
                  <button
                    key={id}
                    onClick={() => setTab(id)}
                    className="bt-btn px-2.5 py-1 text-[12px] rounded-[8px]"
                    style={{
                      backgroundColor: active ? 'var(--bt-surface)' : 'transparent',
                      color: active ? 'var(--bt-text)' : 'var(--bt-text-muted)',
                    }}
                  >
                    <Icon className="w-3 h-3" />
                    {label}
                  </button>
                );
              })}
            </div>

            {showNativeTransport && (
              <div className="flex items-center gap-2 text-[12px] text-[var(--bt-text-muted)]">
                {music.sourceKind === 'local' && (
                  <>
                    <button
                      onClick={music.toggleShuffle}
                      className="bt-btn bt-btn-ghost p-1.5"
                      style={{ color: music.shuffle ? 'var(--bt-accent)' : 'var(--bt-text-muted)' }}
                      title="Shuffle"
                    >
                      <Shuffle className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={music.cycleRepeat}
                      className="bt-btn bt-btn-ghost p-1.5"
                      style={{ color: music.repeatMode !== 'off' ? 'var(--bt-accent)' : 'var(--bt-text-muted)' }}
                      title={`Repeat: ${music.repeatMode}`}
                    >
                      {music.repeatMode === 'one' ? <Repeat1 className="w-3.5 h-3.5" /> : <Repeat className="w-3.5 h-3.5" />}
                    </button>
                  </>
                )}
                <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={music.autoPauseOnBreak}
                    onChange={(e) => music.setAutoPauseOnBreak(e.target.checked)}
                    className="accent-[var(--bt-accent)]"
                  />
                  Auto-pause on break
                </label>
              </div>
            )}
          </div>

          {showNativeTransport && music.sourceKind === 'local' && music.duration > 0 && (
            <div className="flex items-center gap-2 text-[12px] font-mono text-[var(--bt-text-muted)]">
              <span>{formatTime(music.currentTime)}</span>
              <input
                type="range"
                min={0}
                max={music.duration}
                step={0.5}
                value={Math.min(music.currentTime, music.duration)}
                onChange={(e) => music.seek(Number(e.target.value))}
                className="flex-1 accent-[var(--bt-accent)] cursor-pointer"
                aria-label="Seek track"
              />
              <span>{formatTime(music.duration)}</span>
            </div>
          )}

          {music.audioError && (
            <div className="text-[12px] px-3 py-2 rounded-[8px] bg-[var(--bt-warn-soft)] text-[var(--bt-warn)]">
              {music.audioError}
            </div>
          )}

          {/* TAB 1: Radio */}
          {tab === 'radio' && (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-1.5">
                {GENRES.map((genre) => {
                  const active = genreFilter === genre;
                  return (
                    <button
                      key={genre}
                      onClick={() => setGenreFilter(genre)}
                      className="px-2.5 py-1 rounded-[8px] text-[12px] font-medium border cursor-pointer transition-colors"
                      style={{
                        borderColor: active ? 'var(--bt-border-strong)' : 'var(--bt-border)',
                        backgroundColor: active ? 'var(--bt-surface-2)' : 'transparent',
                        color: active ? 'var(--bt-text)' : 'var(--bt-text-muted)',
                      }}
                    >
                      {genre}
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto pr-1">
                {filteredStations.map((station) => {
                  const isCurrent = music.activeStation?.id === station.id;
                  return (
                    <button
                      key={station.id}
                      onClick={() => (isCurrent ? music.togglePlay() : music.playStation(station))}
                      className="text-left p-2.5 rounded-[8px] border transition-colors cursor-pointer flex items-center gap-2.5"
                      style={{
                        borderColor: isCurrent ? 'var(--bt-accent)' : 'var(--bt-border)',
                        backgroundColor: isCurrent ? 'var(--bt-accent-soft)' : 'var(--bt-bg)',
                      }}
                    >
                      <span className="w-7 h-7 rounded-[8px] border border-[var(--bt-border)] bg-[var(--bt-surface-2)] flex items-center justify-center shrink-0 text-[var(--bt-text)]">
                        {isCurrent && music.isBuffering && !music.isPlaying
                          ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          : isCurrent && music.isPlaying
                            ? <Pause className="w-3.5 h-3.5" />
                            : <Play className="w-3.5 h-3.5 fill-current" />}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: station.color }} />
                          <span className="text-[14px] font-medium truncate">{station.name}</span>
                        </div>
                        <div className="text-[12px] text-[var(--bt-text-muted)] truncate">{station.genre}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 2: Local Music Folder */}
          {tab === 'local' && (
            <div className="space-y-2.5">
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  value={folderDraft}
                  onChange={(e) => setFolderDraft(e.target.value)}
                  placeholder="Path to local music folder..."
                  className="bt-input flex-1 px-3 py-1.5 text-[12px] font-mono"
                />
                {desktop && (
                  <button
                    onClick={() => void handleChooseFolder()}
                    disabled={savingDir}
                    className="bt-btn bt-btn-ghost px-3 py-1.5 text-[12px] shrink-0"
                  >
                    <FolderOpen className="w-3.5 h-3.5" /> Browse
                  </button>
                )}
                <button
                  onClick={() => void handleSaveFolder()}
                  disabled={savingDir}
                  className="bt-btn bt-btn-ghost px-3 py-1.5 text-[12px] shrink-0"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${savingDir ? 'animate-spin' : ''}`} /> Scan
                </button>
              </div>

              {music.localLibrary.tracks.length > 0 && (
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[var(--bt-text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    value={localSearch}
                    onChange={(e) => setLocalSearch(e.target.value)}
                    placeholder="Filter local tracks..."
                    className="bt-input w-full pl-8 pr-3 py-1 text-[12px]"
                  />
                </div>
              )}

              {music.localLibrary.tracks.length === 0 ? (
                <div className="bt-card-subtle p-4 text-center text-[12px] text-[var(--bt-text-muted)]">
                  Point to any folder of MP3, WAV, FLAC, M4A, OGG, AAC, OPUS, or WebM tracks.
                </div>
              ) : (
                <div className="max-h-52 overflow-y-auto divide-y divide-[var(--bt-border)] rounded-[12px] border border-[var(--bt-border)] bg-[var(--bt-bg)]">
                  {filteredLocalTracks.map((track) => {
                    const realIdx = music.localLibrary.tracks.findIndex((t) => t.relPath === track.relPath);
                    const isCurrent = music.sourceKind === 'local' && music.activeLocalIndex === realIdx;
                    return (
                      <button
                        key={track.relPath}
                        onClick={() => (isCurrent ? music.togglePlay() : music.playLocalTrack(realIdx))}
                        className="w-full text-left px-3 py-2 flex items-center justify-between gap-2 hover:bg-[var(--bt-surface-2)] transition-colors cursor-pointer"
                        style={{ backgroundColor: isCurrent ? 'var(--bt-accent-soft)' : undefined }}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {isCurrent && music.isPlaying
                            ? <Pause className="w-3.5 h-3.5 text-[var(--bt-accent)] shrink-0" />
                            : <Play className="w-3.5 h-3.5 text-[var(--bt-text-muted)] shrink-0" />}
                          <div className="min-w-0">
                            <div className="text-[14px] font-medium truncate">{track.title}</div>
                            <div className="text-[12px] text-[var(--bt-text-muted)] truncate">{track.folder}</div>
                          </div>
                        </div>
                        <span className="text-[12px] font-mono text-[var(--bt-text-muted)] shrink-0">{track.ext}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: Connected Apps */}
          {tab === 'apps' && (
            <div className="space-y-3">
              <div className="bt-card-subtle p-3 space-y-2">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    value={presetName}
                    onChange={(e) => setPresetName(e.target.value)}
                    placeholder="Playlist name"
                    className="bt-input px-2.5 py-1.5 text-[12px]"
                  />
                  <input
                    value={presetCategory}
                    onChange={(e) => setPresetCategory(e.target.value)}
                    placeholder="Category"
                    className="bt-input px-2.5 py-1.5 text-[12px]"
                  />
                  <button
                    onClick={() => void handleAddPreset()}
                    disabled={addingPreset || !presetUrl.trim()}
                    className="bt-btn bt-btn-ghost px-3 py-1.5 text-[12px]"
                  >
                    <Plus className="w-3.5 h-3.5" /> {addingPreset ? 'Saving...' : 'Save Playlist'}
                  </button>
                </div>
                <input
                  value={presetUrl}
                  onChange={(e) => setPresetUrl(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void handleAddPreset();
                  }}
                  placeholder="Paste Spotify, Apple Music, YouTube, SoundCloud, or stream URL..."
                  className="bt-input w-full px-2.5 py-1.5 text-[12px] font-mono"
                />
                {presetError && (
                  <div className="text-[12px] text-[var(--bt-danger)]">{presetError}</div>
                )}
              </div>

              {music.musicPresets.length === 0 ? (
                <div className="text-center py-3 text-[12px] text-[var(--bt-text-muted)]">
                  No saved playlists yet.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {music.musicPresets.map((p) => {
                    const active = music.activeEmbedPreset?.id === p.id;
                    return (
                      <div
                        key={p.id}
                        className="p-2.5 rounded-[8px] border flex items-center justify-between gap-2"
                        style={{
                          borderColor: active ? 'var(--bt-accent)' : 'var(--bt-border)',
                          backgroundColor: active ? 'var(--bt-accent-soft)' : 'var(--bt-bg)',
                        }}
                      >
                        <button
                          onClick={() => {
                            if (p.provider === 'direct_stream') {
                              music.playDirectPreset(p);
                            } else if (active) {
                              music.setEmbedMinimized(false);
                            } else {
                              music.openEmbedPreset(p);
                            }
                          }}
                          className="flex-1 min-w-0 text-left flex items-center gap-2 cursor-pointer"
                        >
                          <Play className="w-3.5 h-3.5 text-[var(--bt-text-muted)] shrink-0" />
                          <div className="min-w-0">
                            <div className="text-[14px] font-medium truncate">{p.name}</div>
                            <div className="text-[12px] text-[var(--bt-text-muted)] truncate">
                              {MUSIC_PROVIDER_LABELS[p.provider]} · {p.category}
                            </div>
                          </div>
                        </button>
                        <a
                          href={p.sourceUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="p-1 text-[var(--bt-text-muted)] hover:text-[var(--bt-text)]"
                          title="Open in app / browser"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                        <button
                          onClick={() => void music.removeMusicPreset(p.id)}
                          className="p-1 text-[var(--bt-text-muted)] hover:text-[var(--bt-danger)] cursor-pointer"
                          title="Delete saved playlist"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {music.activeEmbedPreset && (
                <div className="bt-card-subtle p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[14px] font-medium truncate">
                      {music.activeEmbedPreset.name} ({MUSIC_PROVIDER_LABELS[music.activeEmbedPreset.provider]})
                    </div>
                    <div className="text-[12px] text-[var(--bt-text-muted)]">
                      Playing in persistent floating player.
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      onClick={music.toggleEmbedMinimized}
                      className="bt-btn bt-btn-ghost px-2.5 py-1 text-[12px]"
                    >
                      {music.embedMinimized ? 'Show Player' : 'Minimize'}
                    </button>
                    <button
                      onClick={music.closeEmbed}
                      className="bt-btn bt-btn-ghost px-2.5 py-1 text-[12px] text-[var(--bt-danger)]"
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
                      onClick={() => music.setAmbientMode(mode)}
                      className="p-2.5 rounded-[8px] border text-left transition-colors cursor-pointer"
                      style={{
                        borderColor: active ? 'var(--bt-accent)' : 'var(--bt-border)',
                        backgroundColor: active ? 'var(--bt-accent-soft)' : 'var(--bt-bg)',
                      }}
                    >
                      <div className="text-[14px] font-medium truncate">{AMBIENT_LABELS[mode]}</div>
                      <div className="text-[12px] text-[var(--bt-text-muted)] line-clamp-1 mt-0.5">{AMBIENT_HINTS[mode]}</div>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center justify-between gap-3 text-[12px] text-[var(--bt-text-muted)]">
                <span>Layer volume</span>
                <div className="flex items-center gap-2">
                  <Volume2 className="w-3.5 h-3.5" />
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={music.ambientVolume}
                    onChange={(e) => music.setAmbientVolume(Number(e.target.value))}
                    className="w-28 accent-[var(--bt-accent)] cursor-pointer"
                    aria-label="Ambient layer volume"
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
