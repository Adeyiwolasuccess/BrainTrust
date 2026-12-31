import type {
  ApplyOnboardingInput,
  ApplyOnboardingResponse,
  AuthSessionResponse,
  AuthStatusResponse,
  ChangePasswordInput,
  CheckIn,
  CloudSyncResult,
  Commitment,
  CompleteFocusSessionInput,
  CompleteFocusSessionResponse,
  CreateCommitmentInput,
  CreateGoalInput,
  CreateMusicPresetInput,
  CreateNoteInput,
  CreateSavedSearchInput,
  CreateShareSnapshotInput,
  CreateTrackInput,
  DailyIntention,
  Flashcard,
  FocusSession,
  Goal,
  HabitTrendsResponse,
  LocalMusicLibraryResponse,
  LoginAccountInput,
  MusicPreset,
  Note,
  NoteGraphResponse,
  NoteType,
  NoteWithBacklinks,
  PublicSharedSnapshotResponse,
  PublicShareSummary,
  QuickCaptureInput,
  QuickCaptureResponse,
  RegisterAccountInput,
  RemoteSyncRequestInput,
  ResetWorkspaceResponse,
  RestoreWorkspaceResponse,
  ReviewFlashcardInput,
  SaveIntentionsInput,
  SaveWeeklyReflectionInput,
  SavedSearch,
  Settings,
  SharedSnapshotRecord,
  StartFocusSessionInput,
  TodayResponse,
  Track,
  UpdateCommitmentInput,
  UpdateGoalInput,
  UpdateNoteInput,
  UpdateNoteResponse,
  UpdateSettingsInput,
  UpdateTrackInput,
  UpsertCheckInInput,
  VaultSyncResult,
  VaultWatcherStatus,
  WeeklyReviewResponse,
  WritingStage,
} from '@braintrust/shared';

const AUTH_TOKEN_KEY = 'braintrust_auth_token';
const LOCAL_UNLOCK_KEY = 'braintrust_local_unlocked';

export function getStoredAuthToken(): string | null {
  try {
    return localStorage.getItem(AUTH_TOKEN_KEY) || sessionStorage.getItem(AUTH_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredAuthToken(token: string, remember: boolean): void {
  try {
    if (remember) {
      localStorage.setItem(AUTH_TOKEN_KEY, token);
      sessionStorage.removeItem(AUTH_TOKEN_KEY);
    } else {
      sessionStorage.setItem(AUTH_TOKEN_KEY, token);
      localStorage.removeItem(AUTH_TOKEN_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function clearStoredAuthToken(): void {
  try {
    localStorage.removeItem(AUTH_TOKEN_KEY);
    sessionStorage.removeItem(AUTH_TOKEN_KEY);
  } catch {
    // ignore storage errors
  }
}

export function isLocalSessionUnlocked(): boolean {
  try {
    return sessionStorage.getItem(LOCAL_UNLOCK_KEY) === '1';
  } catch {
    return false;
  }
}

export function setLocalSessionUnlocked(unlocked: boolean): void {
  try {
    if (unlocked) {
      sessionStorage.setItem(LOCAL_UNLOCK_KEY, '1');
    } else {
      sessionStorage.removeItem(LOCAL_UNLOCK_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

const AUTH_EXEMPT_401_PATHS = [
  '/api/auth/login',
  '/api/auth/register',
  '/api/auth/password',
  '/api/cloud/sync',
];

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getStoredAuthToken();
  const res = await fetch(path, {
    ...init,
    credentials: 'same-origin',
    headers: {
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...init?.headers,
    },
  });
  if (!res.ok) {
    if (
      res.status === 401
      && typeof window !== 'undefined'
      && !AUTH_EXEMPT_401_PATHS.some((prefix) => path.startsWith(prefix))
    ) {
      clearStoredAuthToken();
      window.dispatchEvent(new CustomEvent('braintrust:auth-expired'));
    }
    let message = `Request failed (${res.status})`;
    try {
      const err = (await res.json()) as { error?: string; details?: Array<{ message: string }> };
      if (err.details && err.details.length > 0) {
        message = err.details.map((d) => d.message).join(', ');
      } else if (err.error) {
        message = err.error;
      }
    } catch {
      // ignore parse failure
    }
    throw new Error(message);
  }
  return (await res.json()) as T;
}

export const api = {
  getAuthStatus: () => request<AuthStatusResponse>('/api/auth/status'),
  registerAccount: (input: RegisterAccountInput) =>
    request<AuthSessionResponse>('/api/auth/register', { method: 'POST', body: JSON.stringify(input) }),
  loginAccount: (input: LoginAccountInput) =>
    request<AuthSessionResponse>('/api/auth/login', { method: 'POST', body: JSON.stringify(input) }),
  logoutAccount: () =>
    request<{ ok: boolean; status: AuthStatusResponse }>('/api/auth/logout', { method: 'POST' }),
  changePassword: (input: ChangePasswordInput) =>
    request<{ ok: boolean }>('/api/auth/password', { method: 'POST', body: JSON.stringify(input) }),

  syncCloud: (input: RemoteSyncRequestInput) =>
    request<CloudSyncResult>('/api/cloud/sync', { method: 'POST', body: JSON.stringify(input) }),

  getSharePreview: (weekStart?: string) =>
    request<PublicShareSummary>(`/api/share/preview${weekStart ? `?weekStart=${encodeURIComponent(weekStart)}` : ''}`),
  listShareSnapshots: () => request<SharedSnapshotRecord[]>('/api/share/snapshots'),
  createShareSnapshot: (input: CreateShareSnapshotInput) =>
    request<SharedSnapshotRecord>('/api/share/snapshots', { method: 'POST', body: JSON.stringify(input) }),
  revokeShareSnapshot: (id: string) =>
    request<{ ok: boolean }>(`/api/share/snapshots/${id}`, { method: 'DELETE' }),
  getPublicShareSnapshot: (slug: string) =>
    request<PublicSharedSnapshotResponse>(`/api/share/public/${encodeURIComponent(slug)}`),

  getToday: (date?: string) =>
    request<TodayResponse>(`/api/today${date ? `?date=${encodeURIComponent(date)}` : ''}`),

  getSettings: () => request<Settings>('/api/settings'),
  updateSettings: (input: UpdateSettingsInput) =>
    request<Settings>('/api/settings', { method: 'PATCH', body: JSON.stringify(input) }),
  applyOnboarding: (input: ApplyOnboardingInput) =>
    request<ApplyOnboardingResponse>('/api/onboarding/apply', { method: 'POST', body: JSON.stringify(input) }),
  resetWorkspace: () =>
    request<ResetWorkspaceResponse>('/api/workspace/reset', { method: 'POST' }),
  restoreWorkspace: (payload: unknown) =>
    request<RestoreWorkspaceResponse>('/api/workspace/restore', { method: 'POST', body: JSON.stringify(payload) }),

  listTracks: (includeArchived = false) =>
    request<Track[]>(`/api/tracks${includeArchived ? '?includeArchived=true' : ''}`),
  createTrack: (input: CreateTrackInput) =>
    request<Track>('/api/tracks', { method: 'POST', body: JSON.stringify(input) }),
  updateTrack: (id: string, input: UpdateTrackInput) =>
    request<Track>(`/api/tracks/${id}`, { method: 'PATCH', body: JSON.stringify(input) }),
  archiveTrack: (id: string) =>
    request<Track>(`/api/tracks/${id}`, { method: 'DELETE' }),

  listGoals: (trackId?: string) =>
    request<Goal[]>(`/api/goals${trackId ? `?trackId=${encodeURIComponent(trackId)}` : ''}`),
  createGoal: (input: CreateGoalInput) =>
    request<Goal>('/api/goals', { method: 'POST', body: JSON.stringify(input) }),
  updateGoal: (id: string, input: UpdateGoalInput) =>
    request<Goal>(`/api/goals/${id}`, { method: 'PATCH', body: JSON.stringify(input) }),
  deleteGoal: (id: string) =>
    request<{ ok: boolean }>(`/api/goals/${id}`, { method: 'DELETE' }),

  listCommitments: (includeArchived = false) =>
    request<Commitment[]>(`/api/commitments${includeArchived ? '?includeArchived=true' : ''}`),
  createCommitment: (input: CreateCommitmentInput) =>
    request<Commitment>('/api/commitments', { method: 'POST', body: JSON.stringify(input) }),
  updateCommitment: (id: string, input: UpdateCommitmentInput) =>
    request<Commitment>(`/api/commitments/${id}`, { method: 'PATCH', body: JSON.stringify(input) }),
  archiveCommitment: (id: string) =>
    request<Commitment>(`/api/commitments/${id}`, { method: 'DELETE' }),

  upsertCheckIn: (input: UpsertCheckInInput) =>
    request<CheckIn>('/api/checkins', { method: 'PUT', body: JSON.stringify(input) }),

  saveIntentions: (input: SaveIntentionsInput) =>
    request<DailyIntention[]>('/api/intentions', { method: 'PUT', body: JSON.stringify(input) }),
  toggleIntention: (id: string, completed: boolean) =>
    request<DailyIntention>(`/api/intentions/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ completed }),
    }),

  startFocusSession: (input: StartFocusSessionInput) =>
    request<FocusSession>('/api/focus-sessions', { method: 'POST', body: JSON.stringify(input) }),
  completeFocusSession: (id: string, input: CompleteFocusSessionInput) =>
    request<CompleteFocusSessionResponse>(`/api/focus-sessions/${id}/complete`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    }),
  abandonFocusSession: (id: string) =>
    request<FocusSession>(`/api/focus-sessions/${id}/abandon`, { method: 'PATCH' }),

  listNotes: (params: { type?: NoteType; trackId?: string; q?: string; writingStage?: WritingStage } = {}) => {
    const sp = new URLSearchParams();
    if (params.type) sp.set('type', params.type);
    if (params.trackId) sp.set('trackId', params.trackId);
    if (params.writingStage) sp.set('writingStage', params.writingStage);
    if (params.q) sp.set('q', params.q);
    const qs = sp.toString();
    return request<Note[]>(`/api/notes${qs ? `?${qs}` : ''}`);
  },
  getNote: (id: string) => request<NoteWithBacklinks>(`/api/notes/${id}`),
  createNote: (input: CreateNoteInput) =>
    request<Note>('/api/notes', { method: 'POST', body: JSON.stringify(input) }),
  updateNote: (id: string, input: UpdateNoteInput) =>
    request<UpdateNoteResponse>(`/api/notes/${id}`, { method: 'PATCH', body: JSON.stringify(input) }),
  deleteNote: (id: string) =>
    request<{ ok: boolean }>(`/api/notes/${id}`, { method: 'DELETE' }),
  quickCapture: (input: QuickCaptureInput) =>
    request<QuickCaptureResponse>('/api/notes/capture', { method: 'POST', body: JSON.stringify(input) }),

  listSavedSearches: () => request<SavedSearch[]>('/api/saved-searches'),
  createSavedSearch: (input: CreateSavedSearchInput) =>
    request<SavedSearch>('/api/saved-searches', { method: 'POST', body: JSON.stringify(input) }),
  deleteSavedSearch: (id: string) =>
    request<{ ok: boolean }>(`/api/saved-searches/${id}`, { method: 'DELETE' }),

  getNoteGraph: () => request<NoteGraphResponse>('/api/notes/graph'),
  listFlashcards: (params: { dueOnly?: boolean; trackId?: string; noteId?: string } = {}) => {
    const sp = new URLSearchParams();
    if (params.dueOnly) sp.set('dueOnly', 'true');
    if (params.trackId) sp.set('trackId', params.trackId);
    if (params.noteId) sp.set('noteId', params.noteId);
    const qs = sp.toString();
    return request<Flashcard[]>(`/api/flashcards${qs ? `?${qs}` : ''}`);
  },
  reviewFlashcard: (id: string, input: ReviewFlashcardInput) =>
    request<Flashcard>(`/api/flashcards/${id}/review`, { method: 'POST', body: JSON.stringify(input) }),
  getHabitTrends: (weeks = 8, refDate?: string) => {
    const sp = new URLSearchParams({ weeks: String(weeks) });
    if (refDate) sp.set('refDate', refDate);
    return request<HabitTrendsResponse>(`/api/review/trends?${sp.toString()}`);
  },

  getVaultStatus: () => request<VaultWatcherStatus>('/api/vault/status'),
  syncVault: (vaultDir?: string) =>
    request<VaultSyncResult>('/api/vault/sync', {
      method: 'POST',
      body: JSON.stringify(vaultDir ? { vaultDir } : {}),
    }),

  listMusicPresets: () => request<MusicPreset[]>('/api/music/presets'),
  createMusicPreset: (input: CreateMusicPresetInput) =>
    request<MusicPreset>('/api/music/presets', { method: 'POST', body: JSON.stringify(input) }),
  deleteMusicPreset: (id: string) =>
    request<{ ok: boolean }>(`/api/music/presets/${id}`, { method: 'DELETE' }),
  getLocalMusicLibrary: (dir?: string) =>
    request<LocalMusicLibraryResponse>(`/api/music/local${dir !== undefined ? `?dir=${encodeURIComponent(dir)}` : ''}`),

  getWeeklyReview: (weekStart?: string) =>
    request<WeeklyReviewResponse>(`/api/review/weekly${weekStart ? `?weekStart=${encodeURIComponent(weekStart)}` : ''}`),
  saveWeeklyReflection: (input: SaveWeeklyReflectionInput) =>
    request<Note>('/api/review/weekly/reflection', { method: 'PUT', body: JSON.stringify(input) }),

  exportVault: () =>
    request<{ ok: boolean; vaultDir: string; fileCount: number }>('/api/export/vault', { method: 'POST' }),
};
