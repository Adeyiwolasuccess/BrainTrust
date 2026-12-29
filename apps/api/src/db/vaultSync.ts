import { mkdirSync, readdirSync, readFileSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, relative, resolve } from 'node:path';
import {
  parseMarkdownWithFrontmatter,
  serializeNoteToMarkdown,
  slugify,
  type Note,
  type VaultSyncResult,
} from '@braintrust/shared';
import type { BrainTrustRepository } from './repository.js';

const IGNORED_DIRS = new Set(['.obsidian', '.git', '.trash', 'node_modules']);
const MTIME_TOLERANCE_MS = 2000;

function normalizeRelPath(rel: string): string {
  return rel.replace(/\\/g, '/').replace(/^\/+/, '');
}

function getFolderForNote(note: Note): string {
  switch (note.type) {
    case 'daily_note':
      return 'daily';
    case 'weekly_review':
      return 'reviews';
    case 'capture':
      return 'captures';
    case 'writing_draft':
      return 'writing';
    default:
      return 'notes';
  }
}

function scanMarkdownFiles(rootDir: string, currentDir = rootDir, out: string[] = []): string[] {
  const entries = readdirSync(currentDir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    if (entry.isDirectory()) {
      if (IGNORED_DIRS.has(entry.name)) continue;
      scanMarkdownFiles(rootDir, resolve(currentDir, entry.name), out);
    } else if (entry.isFile() && extname(entry.name).toLowerCase() === '.md') {
      out.push(resolve(currentDir, entry.name));
    }
  }
  return out;
}

function writeNoteToDisk(fullPath: string, note: Note, trackName?: string): void {
  mkdirSync(dirname(fullPath), { recursive: true });
  const content = serializeNoteToMarkdown(note, trackName);
  writeFileSync(fullPath, content, 'utf8');
  const targetTime = new Date(note.updatedAt);
  if (!Number.isNaN(targetTime.getTime())) {
    utimesSync(fullPath, targetTime, targetTime);
  }
}

export function syncVaultFolder(repo: BrainTrustRepository, vaultDirInput: string): VaultSyncResult {
  const vaultDir = resolve(vaultDirInput);
  mkdirSync(vaultDir, { recursive: true });

  const tracks = repo.listTracks(true);
  const trackNameById = new Map(tracks.map((t) => [t.id, t.name]));
  const trackIdByNameLower = new Map(tracks.map((t) => [t.name.toLowerCase(), t.id]));

  const allNotes = repo.listNotes();
  const noteById = new Map(allNotes.map((n) => [n.id, n]));
  const noteByVaultPath = new Map<string, Note>();
  const noteByTitleLower = new Map<string, Note>();

  for (const n of allNotes) {
    if (n.vaultPath) noteByVaultPath.set(normalizeRelPath(n.vaultPath), n);
    noteByTitleLower.set(n.title.toLowerCase(), n);
  }

  const matchedNoteIds = new Set<string>();
  const usedRelPaths = new Set<string>();

  let imported = 0;
  let pulled = 0;
  let pushed = 0;
  let exported = 0;
  let unchanged = 0;

  const diskFiles = scanMarkdownFiles(vaultDir);

  for (const fullPath of diskFiles) {
    const relPath = normalizeRelPath(relative(vaultDir, fullPath));
    usedRelPaths.add(relPath);

    const raw = readFileSync(fullPath, 'utf8');
    const stat = statSync(fullPath);
    const fallbackTitle = basename(fullPath, extname(fullPath)).replace(/[-_]+/g, ' ').trim() || 'Untitled';
    const parsed = parseMarkdownWithFrontmatter(raw, fallbackTitle);

    const existing =
      (parsed.braintrustId ? noteById.get(parsed.braintrustId) : undefined)
      ?? noteByVaultPath.get(relPath)
      ?? noteByTitleLower.get(parsed.title.toLowerCase());

    if (!existing) {
      const resolvedTrackId = parsed.trackName ? (trackIdByNameLower.get(parsed.trackName.toLowerCase()) ?? null) : null;
      const created = repo.createNote({
        title: parsed.title,
        type: parsed.type ?? (relPath.startsWith('writing/') ? 'writing_draft' : 'study_note'),
        logicalDate: parsed.logicalDate,
        trackId: resolvedTrackId,
        goalId: null,
        body: parsed.body,
        tags: parsed.tags,
        writingStage: parsed.writingStage,
        wordTarget: parsed.wordTarget,
        pinned: parsed.pinned,
      });
      const updated = repo.updateNoteFromVault(created.id, {
        title: created.title,
        type: created.type,
        trackId: created.trackId,
        tags: created.tags,
        body: created.body,
        writingStage: created.writingStage,
        wordTarget: created.wordTarget,
        pinned: created.pinned,
        vaultPath: relPath,
        updatedAt: stat.mtime.toISOString(),
      });
      noteById.set(updated.id, updated);
      matchedNoteIds.add(updated.id);
      writeNoteToDisk(fullPath, updated, updated.trackId ? trackNameById.get(updated.trackId) : undefined);
      imported += 1;
      continue;
    }

    matchedNoteIds.add(existing.id);

    const diskBody = parsed.body.trimEnd();
    const dbBody = existing.body.trimEnd();
    const differs =
      parsed.title !== existing.title
      || diskBody !== dbBody
      || parsed.pinned !== existing.pinned
      || (parsed.writingStage ?? null) !== (existing.writingStage ?? null)
      || (parsed.wordTarget ?? null) !== (existing.wordTarget ?? null);

    if (!differs) {
      if (existing.vaultPath !== relPath) {
        repo.setNoteVaultPath(existing.id, relPath);
      }
      unchanged += 1;
      continue;
    }

    const diskMs = stat.mtimeMs;
    const dbMs = new Date(existing.updatedAt).getTime();

    if (diskMs > dbMs + MTIME_TOLERANCE_MS) {
      const resolvedTrackId = parsed.trackName
        ? (trackIdByNameLower.get(parsed.trackName.toLowerCase()) ?? existing.trackId)
        : existing.trackId;
      const updated = repo.updateNoteFromVault(existing.id, {
        title: parsed.title,
        type: parsed.type ?? existing.type,
        trackId: resolvedTrackId,
        tags: parsed.tags.length > 0 ? parsed.tags : existing.tags,
        body: parsed.body,
        writingStage: parsed.writingStage ?? existing.writingStage,
        wordTarget: parsed.wordTarget ?? existing.wordTarget,
        pinned: parsed.pinned,
        vaultPath: relPath,
        updatedAt: new Date(diskMs).toISOString(),
      });
      writeNoteToDisk(fullPath, updated, updated.trackId ? trackNameById.get(updated.trackId) : undefined);
      pulled += 1;
    } else if (dbMs > diskMs + MTIME_TOLERANCE_MS) {
      if (existing.vaultPath !== relPath) {
        repo.setNoteVaultPath(existing.id, relPath);
      }
      writeNoteToDisk(fullPath, existing, existing.trackId ? trackNameById.get(existing.trackId) : undefined);
      pushed += 1;
    } else {
      unchanged += 1;
    }
  }

  // Export DB-only notes out to the vault folder
  for (const note of allNotes) {
    if (matchedNoteIds.has(note.id)) continue;
    const folder = getFolderForNote(note);
    let relPath = note.vaultPath ? normalizeRelPath(note.vaultPath) : `${folder}/${slugify(note.title)}.md`;
    let counter = 2;
    while (usedRelPaths.has(relPath)) {
      relPath = `${folder}/${slugify(note.title)}-${counter}.md`;
      counter += 1;
    }
    usedRelPaths.add(relPath);
    const fullPath = resolve(vaultDir, relPath);
    repo.setNoteVaultPath(note.id, relPath);
    writeNoteToDisk(fullPath, { ...note, vaultPath: relPath }, note.trackId ? trackNameById.get(note.trackId) : undefined);
    exported += 1;
  }

  return {
    vaultDir,
    imported,
    pulled,
    pushed,
    exported,
    unchanged,
    syncedAt: new Date().toISOString(),
  };
}
