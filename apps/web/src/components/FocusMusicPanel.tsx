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

  return (
    <div className="relative pt-4 border-t border-[var(--bt-border)] space-y-3.5">
      {/* Header & Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex items-center gap-2">
          <Headphones className="w-4 h-4 text-[var(--bt-accent)]" />
          <span className="text-xs font-semibold">Focus Music Studio</span>
          {!music.isOnline && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--bt-warn-soft)] text-[var(--bt-warn)] text-[10px] font-semibold">
              <WifiOff className="w-3 h-3" /> Offline mode
            </span>
          )}
        </div>

        <div className="inline-flex flex-wrap p-0.5 rounded-lg bg-[var(--bt-surface-2)] border border-[var(--bt-border)] gap-0.5">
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
                className="bt-btn px-2.5 py-1 text-[11px] rounded-md"
                style={{
                  backgroundColor: active ? 'var(--bt-surface)' : 'transparent',
                  color: active ? 'var(--bt-text)' : 'var(--bt-text-faint)',
                  boxShadow: active ? '0 1px 3px rgba(0,0,0,0.12)' : 'none',
                }}
              >
                <Icon className="w-3 h-3" />
                {label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Shared Native Transport Bar */}
      {showNativeTransport && (
        <div className="bt-card-subtle p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-[var(--bt-accent-soft)] flex items-center justify-center shrink-0">
                <Music2 className={`w-4 h-4 text-[var(--bt-accent)] ${music.isPlaying ? 'bt-pulse-dot' : ''}`} />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-semibold truncate">{music.activeTitle}</div>
                <div className="text-[10px] text-[var(--bt-text-faint)] truncate">
                  {music.activeSubtitle}
                  {music.isBuffering && !music.isPlaying ? ' · Connecting...' : ''}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1">
              <button onClick={music.prevTrack} className="bt-btn bt-btn-ghost p-1.5" title="Previous">
                <SkipBack className="w-3.5 h-3.5" />
              </button>
              <button onClick={music.togglePlay} className="bt-btn bt-btn-primary p-1.5" title={music.isPlaying ? 'Pause' : 'Play'}>
                {music.isBuffering && !music.isPlaying
                  ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  : music.isPlaying
                    ? <Pause className="w-3.5 h-3.5" />
                    : <Play className="w-3.5 h-3.5 fill-current" />}
              </button>
              <button onClick={music.nextTrack} className="bt-btn bt-btn-ghost p-1.5" title="Next">
                <SkipForward className="w-3.5 h-3.5" />
              </button>
              {music.sourceKind === 'local' && (
                <>
                  <button
                    onClick={music.toggleShuffle}
                    className="bt-btn bt-btn-ghost p-1.5"
                    style={{ color: music.shuffle ? 'var(--bt-accent)' : 'var(--bt-text-faint)' }}
                    title="Shuffle"
                  >
                    <Shuffle className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={music.cycleRepeat}
                    className="bt-btn bt-btn-ghost p-1.5"
                    style={{ color: music.repeatMode !== 'off' ? 'var(--bt-accent)' : 'var(--bt-text-faint)' }}
                    title={`Repeat: ${music.repeatMode}`}
                  >
                    {music.repeatMode === 'one' ? <Repeat1 className="w-3.5 h-3.5" /> : <Repeat className="w-3.5 h-3.5" />}
                  </button>
                </>
              )}
              <button onClick={music.stopMusic} className="bt-btn bt-btn-ghost p-1.5 text-[var(--bt-text-faint)]" title="Stop">
                <Square className="w-3 h-3" />
              </button>
            </div>

            <div className="flex items-center gap-2 text-[11px] text-[var(--bt-text-faint)]">
              <Volume2 className="w-3.5 h-3.5" />
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={music.volume}
                onChange={(e) => music.setVolume(Number(e.target.value))}
                className="w-20 accent-[var(--bt-accent)] cursor-pointer"
                aria-label="Music volume"
              />
            </div>
          </div>

          {music.sourceKind === 'local' && music.duration > 0 && (
            <div className="flex items-center gap-2 text-[10px] font-mono text-[var(--bt-text-faint)]">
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

          <div className="flex items-center justify-between text-[10px] text-[var(--bt-text-faint)] pt-0.5">
            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={music.autoPauseOnBreak}
                onChange={(e) => music.setAutoPauseOnBreak(e.target.checked)}
                className="accent-[var(--bt-accent)]"
              />
              Auto-pause during Pomodoro breaks
            </label>
            {music.ambientMode !== 'off' && (
              <span className="text-[var(--bt-accent)] font-medium">
                + {AMBIENT_LABELS[music.ambientMode]} layered
              </span>
            )}
          </div>
        </div>
      )}

      {music.audioError && (
        <div className="text-[11px] px-3 py-2 rounded-lg bg-[var(--bt-warn-soft)] text-[var(--bt-warn)]">
          {music.audioError}
        </div>
      )}

      {/* TAB 1: Curated Ad-Free Study Radio */}
      {tab === 'radio' && (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {GENRES.map((genre) => {
              const active = genreFilter === genre;
              return (
                <button
                  key={genre}
                  onClick={() => setGenreFilter(genre)}
                  className="px-2.5 py-1 rounded-full text-[11px] font-medium border cursor-pointer transition-all"
                  style={{
                    borderColor: active ? 'var(--bt-accent)' : 'var(--bt-border)',
                    backgroundColor: active ? 'var(--bt-accent-soft)' : 'var(--bt-surface-2)',
                    color: active ? 'var(--bt-accent)' : 'var(--bt-text-muted)',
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
                  className="text-left p-2.5 rounded-xl border transition-all cursor-pointer flex items-start gap-2.5"
                  style={{
                    borderColor: isCurrent ? station.color : 'var(--bt-border)',
                    backgroundColor: isCurrent ? `${station.color}18` : 'var(--bt-surface-2)',
                  }}
                >
                  <span
                    className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5 text-white"
                    style={{ backgroundColor: station.color }}
                  >
                    {isCurrent && music.isBuffering && !music.isPlaying
                      ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      : isCurrent && music.isPlaying
                        ? <Pause className="w-3.5 h-3.5" />
                        : <Play className="w-3.5 h-3.5 fill-current" />}
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">{station.name}</div>
                    <div className="text-[10px] text-[var(--bt-text-faint)] font-medium">{station.genre}</div>
                    <div className="text-[10px] text-[var(--bt-text-muted)] line-clamp-1 mt-0.5">{station.description}</div>
                  </div>
                </button>
              );
            })}
          </div>
          <p className="text-[10px] text-[var(--bt-text-faint)]">
            10 curated ad-free study radio streams (requires internet). Switch to <strong>Local</strong> or <strong>Soundscapes</strong> anytime offline.
          </p>
        </div>
      )}

      {/* TAB 2: 100% Offline Local Music Folder */}
      {tab === 'local' && (
        <div className="space-y-2.5">
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              value={folderDraft}
              onChange={(e) => setFolderDraft(e.target.value)}
              placeholder="Path to your local music folder (.mp3, .wav, .flac, .m4a, .ogg)..."
              className="bt-input flex-1 px-3 py-1.5 text-xs font-mono"
            />
            {desktop && (
              <button
                onClick={() => void handleChooseFolder()}
                disabled={savingDir}
                className="bt-btn bt-btn-ghost px-3 py-1.5 text-xs shrink-0"
              >
                <FolderOpen className="w-3.5 h-3.5" /> Browse
              </button>
            )}
            <button
              onClick={() => void handleSaveFolder()}
              disabled={savingDir}
              className="bt-btn bt-btn-primary px-3 py-1.5 text-xs shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${savingDir ? 'animate-spin' : ''}`} /> Scan
            </button>
          </div>

          {music.localLibrary.tracks.length > 0 && (
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[var(--bt-text-faint)] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                value={localSearch}
                onChange={(e) => setLocalSearch(e.target.value)}
                placeholder="Filter local tracks..."
                className="bt-input w-full pl-8 pr-3 py-1 text-xs"
              />
            </div>
          )}

          {music.localLibrary.tracks.length === 0 ? (
            <div className="bt-card-subtle p-5 text-center text-xs text-[var(--bt-text-muted)] space-y-1">
              <div className="font-semibold">100% Offline Local Library</div>
              <p className="text-[11px] text-[var(--bt-text-faint)]">
                Point to any folder of downloaded study tracks or albums on your PC. Supports MP3, WAV, FLAC, M4A, OGG, AAC, OPUS & WebM.
              </p>
            </div>
          ) : (
            <div className="max-h-52 overflow-y-auto divide-y divide-[var(--bt-border)] rounded-xl border border-[var(--bt-border)] bg-[var(--bt-surface-2)]">
              {filteredLocalTracks.map((track) => {
                const realIdx = music.localLibrary.tracks.findIndex((t) => t.relPath === track.relPath);
                const isCurrent = music.sourceKind === 'local' && music.activeLocalIndex === realIdx;
                return (
                  <button
                    key={track.relPath}
                    onClick={() => (isCurrent ? music.togglePlay() : music.playLocalTrack(realIdx))}
                    className="w-full text-left px-3 py-2 flex items-center justify-between gap-2 hover:bg-[var(--bt-accent-soft)] transition-colors cursor-pointer"
                    style={{ backgroundColor: isCurrent ? 'var(--bt-accent-soft)' : undefined }}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {isCurrent && music.isPlaying
                        ? <Pause className="w-3.5 h-3.5 text-[var(--bt-accent)] shrink-0" />
                        : <Play className="w-3.5 h-3.5 text-[var(--bt-text-faint)] shrink-0" />}
                      <div className="min-w-0">
                        <div className="text-xs font-medium truncate">{track.title}</div>
                        <div className="text-[10px] text-[var(--bt-text-faint)] truncate">{track.folder}</div>
                      </div>
                    </div>
                    <span className="text-[10px] font-mono text-[var(--bt-text-faint)] shrink-0">{track.ext}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: Connect Favorite Music Apps (Spotify / Apple Music / YouTube / SoundCloud) */}
      {tab === 'apps' && (
        <div className="space-y-3">
          <div className="bt-card-subtle p-3 space-y-2">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                value={presetName}
                onChange={(e) => setPresetName(e.target.value)}
                placeholder="Playlist name (e.g. Lofi Beats)"
                className="bt-input px-2.5 py-1.5 text-xs"
              />
              <input
                value={presetCategory}
                onChange={(e) => setPresetCategory(e.target.value)}
                placeholder="Mood / Category"
                className="bt-input px-2.5 py-1.5 text-xs"
              />
              <button
                onClick={() => void handleAddPreset()}
                disabled={addingPreset || !presetUrl.trim()}
                className="bt-btn bt-btn-primary px-3 py-1.5 text-xs"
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
              placeholder="Paste any Spotify, Apple Music, YouTube, YouTube Music, SoundCloud, or stream URL..."
              className="bt-input w-full px-2.5 py-1.5 text-xs font-mono"
            />
            {presetError && (
              <div className="text-[11px] text-[var(--bt-danger)]">{presetError}</div>
            )}
          </div>

          {music.musicPresets.length === 0 ? (
            <div className="text-center py-4 text-[11px] text-[var(--bt-text-faint)]">
              No saved playlists yet. Paste a link from Spotify, Apple Music, YouTube, or SoundCloud above.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {music.musicPresets.map((p) => {
                const active = music.activeEmbedPreset?.id === p.id;
                return (
                  <div
                    key={p.id}
                    className="p-2.5 rounded-xl border flex items-center justify-between gap-2"
                    style={{
                      borderColor: active ? 'var(--bt-accent)' : 'var(--bt-border)',
                      backgroundColor: active ? 'var(--bt-accent-soft)' : 'var(--bt-surface-2)',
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
                      <Play className="w-3.5 h-3.5 text-[var(--bt-accent)] shrink-0" />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold truncate">{p.name}</div>
                        <div className="text-[10px] text-[var(--bt-text-faint)] truncate">
                          {MUSIC_PROVIDER_LABELS[p.provider]} · {p.category}
                        </div>
                      </div>
                    </button>
                    <a
                      href={p.sourceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="p-1 text-[var(--bt-text-faint)] hover:text-[var(--bt-text)]"
                      title="Open in app / browser"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                    <button
                      onClick={() => void music.removeMusicPreset(p.id)}
                      className="p-1 text-[var(--bt-text-faint)] hover:text-[var(--bt-danger)] cursor-pointer"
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
            <div className="bt-card-subtle p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="flex items-start gap-2.5 min-w-0">
                <span className="w-2 h-2 rounded-full bg-[var(--bt-accent)] bt-pulse-dot mt-1.5 shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs font-semibold truncate">
                    {music.activeEmbedPreset.name} ({MUSIC_PROVIDER_LABELS[music.activeEmbedPreset.provider]})
                  </div>
                  <div className="text-[10px] text-[var(--bt-text-faint)]">
                    Active in persistent floating player — keeps playing when you switch tabs or leave Focus Timer.
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  onClick={music.toggleEmbedMinimized}
                  className="bt-btn bt-btn-ghost px-2.5 py-1 text-[11px]"
                >
                  {music.embedMinimized ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  {music.embedMinimized ? 'Show Player' : 'Minimize (Keep Playing)'}
                </button>
                <button
                  onClick={music.closeEmbed}
                  className="bt-btn bt-btn-ghost px-2.5 py-1 text-[11px] text-[var(--bt-danger)]"
                >
                  <X className="w-3.5 h-3.5" /> Stop
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: 8 Offline Web Audio Soundscapes (Layerable!) */}
      {tab === 'soundscapes' && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {AMBIENT_MODES.map((mode) => {
              const active = music.ambientMode === mode;
              return (
                <button
                  key={mode}
                  onClick={() => music.setAmbientMode(mode)}
                  className="p-2.5 rounded-xl border text-left transition-all cursor-pointer"
                  style={{
                    borderColor: active ? 'var(--bt-accent)' : 'var(--bt-border)',
                    backgroundColor: active ? 'var(--bt-accent-soft)' : 'var(--bt-surface-2)',
                  }}
                >
                  <div className="text-xs font-semibold truncate">{AMBIENT_LABELS[mode]}</div>
                  <div className="text-[10px] text-[var(--bt-text-faint)] line-clamp-1 mt-0.5">{AMBIENT_HINTS[mode]}</div>
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between gap-3 text-xs text-[var(--bt-text-muted)]">
            <span>Layer volume (mixes cleanly under songs or radio)</span>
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
  );
}
