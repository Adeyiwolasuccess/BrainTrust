import { mkdirSync, watch, type FSWatcher } from 'node:fs';
import { extname, resolve } from 'node:path';
import type { VaultSyncResult, VaultWatcherStatus } from '@braintrust/shared';
import type { BrainTrustRepository } from './repository.js';
import { syncVaultFolder } from './vaultSync.js';

const IGNORED_SEGMENTS = new Set(['.obsidian', '.git', '.trash', 'node_modules']);

function shouldIgnoreChange(filename: string | null): boolean {
  if (!filename) return false;
  const normalized = filename.replace(/\\/g, '/');
  const parts = normalized.split('/');
  for (const part of parts) {
    if (!part) continue;
    if (part.startsWith('.') || IGNORED_SEGMENTS.has(part)) return true;
  }
  const last = parts[parts.length - 1] ?? '';
  if (last.includes('.') && extname(last).toLowerCase() !== '.md') {
    return true;
  }
  return false;
}

export class VaultSyncController {
  private watcher: FSWatcher | null = null;
  private syncInProgress = false;
  private suppressUntilMs = 0;
  private inboundTimer: ReturnType<typeof setTimeout> | null = null;
  private outboundTimer: ReturnType<typeof setTimeout> | null = null;
  private enabled = false;
  private watching = false;
  private vaultDir = '';
  private lastSyncAt: string | null = null;
  private lastResult: VaultSyncResult | null = null;
  private lastError: string | null = null;

  constructor(
    private readonly repo: BrainTrustRepository,
    private readonly defaultVaultDir: string,
  ) {
    this.vaultDir = resolve(defaultVaultDir);
  }

  public getTargetDir(overrideDir?: string): string {
    const settings = this.repo.getSettings();
    const raw = overrideDir?.trim() || settings.vaultSyncDir.trim() || this.defaultVaultDir;
    return resolve(raw);
  }

  public getStatus(): VaultWatcherStatus {
    return {
      enabled: this.enabled,
      watching: this.watching,
      vaultDir: this.vaultDir,
      lastSyncAt: this.lastSyncAt,
      lastResult: this.lastResult,
      lastError: this.lastError,
    };
  }

  public reconfigure(vaultDir?: string, enabled?: boolean): VaultWatcherStatus {
    const settings = this.repo.getSettings();
    const nextEnabled = enabled ?? settings.autoVaultSync;
    const nextDir = this.getTargetDir(vaultDir);

    this.closeWatcherOnly();
    this.enabled = nextEnabled;
    this.vaultDir = nextDir;

    if (!nextEnabled) {
      this.watching = false;
      this.lastError = null;
      return this.getStatus();
    }

    try {
      mkdirSync(nextDir, { recursive: true });
      this.watcher = watch(nextDir, { recursive: true }, (_event, filename) => {
        if (Date.now() < this.suppressUntilMs) return;
        const name = typeof filename === 'string' ? filename : null;
        if (shouldIgnoreChange(name)) return;
        if (this.inboundTimer) clearTimeout(this.inboundTimer);
        this.inboundTimer = setTimeout(() => {
          this.inboundTimer = null;
          try {
            this.syncNow(nextDir);
          } catch (err) {
            this.lastError = err instanceof Error ? err.message : String(err);
          }
        }, 800);
      });
      this.watcher.on('error', (err) => {
        this.lastError = err.message;
        this.watching = false;
      });
      this.watching = true;
      this.lastError = null;
    } catch (err) {
      this.watching = false;
      this.lastError = err instanceof Error ? err.message : String(err);
    }

    return this.getStatus();
  }

  public syncNow(overrideDir?: string): VaultSyncResult {
    const targetDir = this.getTargetDir(overrideDir);
    if (this.syncInProgress && this.lastResult) {
      return this.lastResult;
    }

    this.syncInProgress = true;
    try {
      this.suppressUntilMs = Date.now() + 1500;
      const result = syncVaultFolder(this.repo, targetDir);
      this.vaultDir = result.vaultDir;
      this.lastSyncAt = result.syncedAt;
      this.lastResult = result;
      this.lastError = null;
      this.suppressUntilMs = Date.now() + 1500;
      return result;
    } catch (err) {
      this.lastError = err instanceof Error ? err.message : String(err);
      throw err;
    } finally {
      this.syncInProgress = false;
    }
  }

  public scheduleOutboundSync(): void {
    if (!this.enabled || !this.watching) return;
    if (this.outboundTimer) clearTimeout(this.outboundTimer);
    this.outboundTimer = setTimeout(() => {
      this.outboundTimer = null;
      try {
        this.syncNow();
      } catch (err) {
        this.lastError = err instanceof Error ? err.message : String(err);
      }
    }, 1200);
  }

  private closeWatcherOnly(): void {
    if (this.inboundTimer) {
      clearTimeout(this.inboundTimer);
      this.inboundTimer = null;
    }
    if (this.outboundTimer) {
      clearTimeout(this.outboundTimer);
      this.outboundTimer = null;
    }
    if (this.watcher) {
      try {
        this.watcher.close();
      } catch {
        // ignore watcher close errors
      }
      this.watcher = null;
    }
    this.watching = false;
  }

  public close(): void {
    this.closeWatcherOnly();
  }
}
