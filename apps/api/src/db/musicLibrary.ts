import { existsSync, readdirSync, statSync } from 'node:fs';
import { basename, extname, relative, resolve, sep } from 'node:path';
import type { LocalMusicLibraryResponse, LocalMusicTrack } from '@braintrust/shared';

export const AUDIO_MIME_TYPES: Record<string, string> = {
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.flac': 'audio/flac',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.opus': 'audio/ogg; codecs=opus',
  '.webm': 'audio/webm',
};

function cleanDisplayTitle(filePath: string): string {
  const base = basename(filePath, extname(filePath));
  return base.replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim() || base;
}

function scanRecursive(
  rootDir: string,
  currentDir: string,
  out: LocalMusicTrack[],
  maxFiles: number,
): void {
  if (out.length >= maxFiles) return;
  let entries;
  try {
    entries = readdirSync(currentDir, { withFileTypes: true });
  } catch {
    return;
  }

  for (const entry of entries) {
    if (out.length >= maxFiles) break;
    if (entry.name.startsWith('.')) continue;
    const full = resolve(currentDir, entry.name);
    if (entry.isDirectory()) {
      scanRecursive(rootDir, full, out, maxFiles);
    } else if (entry.isFile()) {
      const ext = extname(entry.name).toLowerCase();
      if (!AUDIO_MIME_TYPES[ext]) continue;
      let sizeBytes = 0;
      try {
        sizeBytes = statSync(full).size;
      } catch {
        continue;
      }
      const rel = relative(rootDir, full).replace(/\\/g, '/');
      const parts = rel.split('/');
      const folder = parts.length > 1 ? parts.slice(0, -1).join(' / ') : 'Library';
      out.push({
        relPath: rel,
        title: cleanDisplayTitle(entry.name),
        folder,
        ext: ext.slice(1).toUpperCase(),
        sizeBytes,
      });
    }
  }
}

export function scanMusicFolder(musicDirInput: string, maxFiles = 500): LocalMusicLibraryResponse {
  const trimmed = musicDirInput.trim();
  if (!trimmed) {
    return { musicDir: '', exists: false, tracks: [] };
  }
  const musicDir = resolve(trimmed);
  if (!existsSync(musicDir)) {
    return { musicDir, exists: false, tracks: [] };
  }
  try {
    if (!statSync(musicDir).isDirectory()) {
      return { musicDir, exists: false, tracks: [] };
    }
  } catch {
    return { musicDir, exists: false, tracks: [] };
  }

  const tracks: LocalMusicTrack[] = [];
  scanRecursive(musicDir, musicDir, tracks, maxFiles);
  tracks.sort((a, b) => a.folder.localeCompare(b.folder) || a.title.localeCompare(b.title));

  return {
    musicDir,
    exists: true,
    tracks,
  };
}

export function resolveSafeMusicFile(
  musicDirInput: string,
  relPath: string,
): { fullPath: string; mimeType: string; sizeBytes: number } | null {
  const trimmedDir = musicDirInput.trim();
  const trimmedRel = relPath.trim();
  if (!trimmedDir || !trimmedRel) return null;

  const musicRoot = resolve(trimmedDir);
  const fullPath = resolve(musicRoot, trimmedRel);
  const isInside = fullPath.startsWith(`${musicRoot}${sep}`);
  if (!isInside) return null;

  const ext = extname(fullPath).toLowerCase();
  const mimeType = AUDIO_MIME_TYPES[ext];
  if (!mimeType || !existsSync(fullPath)) return null;

  try {
    const stat = statSync(fullPath);
    if (!stat.isFile()) return null;
    return { fullPath, mimeType, sizeBytes: stat.size };
  } catch {
    return null;
  }
}
