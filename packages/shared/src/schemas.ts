import { z } from 'zod';

export const LogicalDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD date');

export const ThemeSchema = z.enum(['dark', 'light']);
export type Theme = z.infer<typeof ThemeSchema>;

export const AccentColorSchema = z.enum(['indigo', 'emerald', 'amber', 'rose', 'sky', 'graphite']);
export type AccentColor = z.infer<typeof AccentColorSchema>;

export const ACCENT_PALETTES: Record<AccentColor, { label: string; swatch: string }> = {
  emerald: { label: 'Emerald', swatch: '#10b981' },
  indigo: { label: 'Indigo', swatch: '#6366f1' },
  amber: { label: 'Amber', swatch: '#f59e0b' },
  rose: { label: 'Rose', swatch: '#f43f5e' },
  sky: { label: 'Sky', swatch: '#0ea5e9' },
  graphite: { label: 'Graphite', swatch: '#64748b' },
};

export const UiDensitySchema = z.enum(['comfortable', 'compact']);
export type UiDensity = z.infer<typeof UiDensitySchema>;

export const PomodoroPresetSchema = z.enum(['15/3', '25/5', '50/10', 'custom']);
export type PomodoroPreset = z.infer<typeof PomodoroPresetSchema>;

export const POMODORO_PRESETS: Record<Exclude<PomodoroPreset, 'custom'>, { focus: number; break: number; label: string; hint: string }> = {
  '15/3': { focus: 15, break: 3, label: 'Starter', hint: 'Anti-procrastination sprint' },
  '25/5': { focus: 25, break: 5, label: 'Classic', hint: 'Balanced Pomodoro block' },
  '50/10': { focus: 50, break: 10, label: 'Deep Work', hint: 'Extended focused flow block' },
};

export const SettingsSchema = z.object({
  dayRolloverHour: z.number().int().min(0).max(6),
  theme: ThemeSchema,
  displayName: z.string(),
  accentColor: AccentColorSchema,
  uiDensity: UiDensitySchema,
  defaultPomodoroPreset: PomodoroPresetSchema,
  customFocusMinutes: z.number().int().min(1).max(180),
  customBreakMinutes: z.number().int().min(1).max(60),
  soundEnabled: z.boolean(),
  vaultSyncDir: z.string(),
  autoVaultSync: z.boolean(),
  onboardingCompleted: z.boolean(),
  musicDir: z.string(),
});
export type Settings = z.infer<typeof SettingsSchema>;

export const UpdateSettingsSchema = SettingsSchema.partial();
export type UpdateSettingsInput = z.infer<typeof UpdateSettingsSchema>;

export const TrackSchema = z.object({
  id: z.string(),
  name: z.string().min(1).max(60),
  slug: z.string(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  icon: z.string().min(1).max(40),
  weeklyTargetMinutes: z.number().int().min(0).max(10080),
  sortOrder: z.number().int(),
  archived: z.boolean(),
  createdAt: z.string(),
});
export type Track = z.infer<typeof TrackSchema>;

export const CreateTrackSchema = z.object({
  name: z.string().trim().min(1).max(60),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#6366F1'),
  icon: z.string().trim().min(1).max(40).default('compass'),
  weeklyTargetMinutes: z.number().int().min(0).max(10080).default(180),
});
export type CreateTrackInput = z.infer<typeof CreateTrackSchema>;

export const UpdateTrackSchema = CreateTrackSchema.partial().extend({
  sortOrder: z.number().int().optional(),
  archived: z.boolean().optional(),
});
export type UpdateTrackInput = z.infer<typeof UpdateTrackSchema>;

export const GoalStatusSchema = z.enum(['active', 'completed', 'paused']);
export type GoalStatus = z.infer<typeof GoalStatusSchema>;

export const GoalSchema = z.object({
  id: z.string(),
  trackId: z.string(),
  title: z.string().min(1).max(140),
  description: z.string(),
  targetDate: LogicalDateSchema.nullable(),
  status: GoalStatusSchema,
  createdAt: z.string(),
});
export type Goal = z.infer<typeof GoalSchema>;

export const CreateGoalSchema = z.object({
  trackId: z.string().min(1),
  title: z.string().trim().min(1).max(140),
  description: z.string().max(1000).default(''),
  targetDate: LogicalDateSchema.nullable().default(null),
  status: GoalStatusSchema.default('active'),
});
export type CreateGoalInput = z.infer<typeof CreateGoalSchema>;

export const UpdateGoalSchema = CreateGoalSchema.partial();
export type UpdateGoalInput = z.infer<typeof UpdateGoalSchema>;

export const ScheduleTypeSchema = z.enum(['scheduled', 'weekly_quota']);
export type ScheduleType = z.infer<typeof ScheduleTypeSchema>;

export const MetricUnitSchema = z.enum(['boolean', 'minutes', 'words', 'sessions']);
export type MetricUnit = z.infer<typeof MetricUnitSchema>;

export const CommitmentSchema = z.object({
  id: z.string(),
  trackId: z.string(),
  goalId: z.string().nullable(),
  title: z.string().min(1).max(140),
  scheduleType: ScheduleTypeSchema,
  daysOfWeek: z.array(z.number().int().min(0).max(6)),
  weeklyQuotaCount: z.number().int().min(1).max(7).nullable(),
  metricUnit: MetricUnitSchema,
  targetValue: z.number().positive(),
  floorValue: z.number().positive().nullable(),
  graceDaysPerWeek: z.number().int().min(0).max(3),
  archived: z.boolean(),
  createdAt: z.string(),
});
export type Commitment = z.infer<typeof CommitmentSchema>;

const CommitmentBaseInputSchema = z.object({
  trackId: z.string().min(1),
  goalId: z.string().nullable().default(null),
  title: z.string().trim().min(1).max(140),
  scheduleType: ScheduleTypeSchema.default('scheduled'),
  daysOfWeek: z.array(z.number().int().min(0).max(6)).default([1, 2, 3, 4, 5]),
  weeklyQuotaCount: z.number().int().min(1).max(7).nullable().default(null),
  metricUnit: MetricUnitSchema.default('minutes'),
  targetValue: z.number().positive().max(100000),
  floorValue: z.number().positive().max(100000).nullable().default(null),
  graceDaysPerWeek: z.number().int().min(0).max(3).default(1),
});

export const CreateCommitmentSchema = CommitmentBaseInputSchema.superRefine((val, ctx) => {
  if (val.floorValue !== null && val.floorValue > val.targetValue) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['floorValue'],
      message: 'Minimum floor cannot exceed target value',
    });
  }
  if (val.scheduleType === 'scheduled' && val.daysOfWeek.length === 0) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['daysOfWeek'],
      message: 'Pick at least one weekday for a scheduled commitment',
    });
  }
  if (val.scheduleType === 'weekly_quota' && (val.weeklyQuotaCount === null || val.weeklyQuotaCount < 1)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['weeklyQuotaCount'],
      message: 'Weekly quota count must be between 1 and 7',
    });
  }
});
export type CreateCommitmentInput = z.infer<typeof CreateCommitmentSchema>;

export const UpdateCommitmentSchema = CommitmentBaseInputSchema.partial().extend({
  archived: z.boolean().optional(),
});
export type UpdateCommitmentInput = z.infer<typeof UpdateCommitmentSchema>;

export const FrictionTagSchema = z.enum([
  'cs_crunch',
  'too_tired',
  'unclear_next_step',
  'distracted',
  'overplanned',
  'other',
]);
export type FrictionTag = z.infer<typeof FrictionTagSchema>;

export const FRICTION_TAG_LABELS: Record<FrictionTag, string> = {
  cs_crunch: 'Heavy workload',
  too_tired: 'Too tired',
  unclear_next_step: 'Unclear next step',
  distracted: 'Distracted',
  overplanned: 'Overplanned',
  other: 'Other',
};

export const CheckInStatusSchema = z.enum(['done', 'partial', 'skipped', 'rest']);
export type CheckInStatus = z.infer<typeof CheckInStatusSchema>;

export const CheckInSchema = z.object({
  id: z.string(),
  commitmentId: z.string(),
  logicalDate: LogicalDateSchema,
  status: CheckInStatusSchema,
  metricValue: z.number().min(0),
  frictionTag: FrictionTagSchema.nullable(),
  note: z.string(),
  updatedAt: z.string(),
});
export type CheckIn = z.infer<typeof CheckInSchema>;

export const UpsertCheckInSchema = z.object({
  commitmentId: z.string().min(1),
  logicalDate: LogicalDateSchema,
  status: CheckInStatusSchema,
  metricValue: z.number().min(0).max(100000).default(0),
  frictionTag: FrictionTagSchema.nullable().default(null),
  note: z.string().max(1000).default(''),
});
export type UpsertCheckInInput = z.infer<typeof UpsertCheckInSchema>;

export const FocusSessionStatusSchema = z.enum(['in_progress', 'completed', 'abandoned']);
export type FocusSessionStatus = z.infer<typeof FocusSessionStatusSchema>;

export const FocusOutcomeSchema = z.enum(['hit', 'partial', 'blocked']);
export type FocusOutcome = z.infer<typeof FocusOutcomeSchema>;

export const FOCUS_OUTCOME_LABELS: Record<FocusOutcome, string> = {
  hit: 'Hit intention',
  partial: 'Partial progress',
  blocked: 'Got stuck',
};

export const FocusSessionSchema = z.object({
  id: z.string(),
  trackId: z.string(),
  commitmentId: z.string().nullable(),
  goalId: z.string().nullable(),
  logicalDate: LogicalDateSchema,
  intention: z.string(),
  preset: PomodoroPresetSchema,
  plannedMinutes: z.number().int().min(1).max(180),
  actualMinutes: z.number().min(0).max(600),
  overtimeMinutes: z.number().min(0).max(600),
  status: FocusSessionStatusSchema,
  outcome: FocusOutcomeSchema.nullable(),
  reflection: z.string(),
  startedAt: z.string(),
  endedAt: z.string().nullable(),
});
export type FocusSession = z.infer<typeof FocusSessionSchema>;

export const StartFocusSessionSchema = z.object({
  trackId: z.string().min(1),
  commitmentId: z.string().nullable().default(null),
  goalId: z.string().nullable().default(null),
  logicalDate: LogicalDateSchema.optional(),
  intention: z.string().trim().max(240).default(''),
  preset: PomodoroPresetSchema.default('25/5'),
  plannedMinutes: z.number().int().min(1).max(180),
});
export type StartFocusSessionInput = z.infer<typeof StartFocusSessionSchema>;

export const CompleteFocusSessionSchema = z.object({
  actualMinutes: z.number().min(0).max(600),
  overtimeMinutes: z.number().min(0).max(600).default(0),
  outcome: FocusOutcomeSchema,
  reflection: z.string().max(1000).default(''),
  wordsLogged: z.number().min(0).max(50000).optional(),
});
export type CompleteFocusSessionInput = z.infer<typeof CompleteFocusSessionSchema>;

export const DailyIntentionSchema = z.object({
  id: z.string(),
  logicalDate: LogicalDateSchema,
  position: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  title: z.string(),
  trackId: z.string().nullable(),
  commitmentId: z.string().nullable(),
  completed: z.boolean(),
  createdAt: z.string(),
});
export type DailyIntention = z.infer<typeof DailyIntentionSchema>;

export const SaveIntentionsSchema = z.object({
  logicalDate: LogicalDateSchema,
  items: z.array(z.object({
    position: z.union([z.literal(1), z.literal(2), z.literal(3)]),
    title: z.string().trim().max(200),
    trackId: z.string().nullable().default(null),
    commitmentId: z.string().nullable().default(null),
    completed: z.boolean().default(false),
  })).max(3),
});
export type SaveIntentionsInput = z.infer<typeof SaveIntentionsSchema>;

export const ToggleIntentionSchema = z.object({
  completed: z.boolean(),
});
export type ToggleIntentionInput = z.infer<typeof ToggleIntentionSchema>;

export const NoteTypeSchema = z.enum([
  'daily_note',
  'capture',
  'study_note',
  'writing_draft',
  'weekly_review',
]);
export type NoteType = z.infer<typeof NoteTypeSchema>;

export const NOTE_TYPE_LABELS: Record<NoteType, string> = {
  daily_note: 'Daily Note',
  capture: 'Capture',
  study_note: 'Study Note',
  writing_draft: 'Writing Draft',
  weekly_review: 'Weekly Review',
};

export const WritingStageSchema = z.enum(['idea', 'outline', 'draft', 'editing', 'published']);
export type WritingStage = z.infer<typeof WritingStageSchema>;

export const WRITING_STAGE_ORDER: WritingStage[] = ['idea', 'outline', 'draft', 'editing', 'published'];

export const WRITING_STAGE_LABELS: Record<WritingStage, string> = {
  idea: 'Idea',
  outline: 'Outline',
  draft: 'Draft',
  editing: 'Editing',
  published: 'Published',
};

export const NoteSchema = z.object({
  id: z.string(),
  title: z.string().min(1).max(200),
  slug: z.string(),
  type: NoteTypeSchema,
  logicalDate: LogicalDateSchema.nullable(),
  trackId: z.string().nullable(),
  goalId: z.string().nullable(),
  body: z.string(),
  tags: z.array(z.string()),
  wordCount: z.number().int().min(0),
  writingStage: WritingStageSchema.nullable(),
  wordTarget: z.number().int().positive().nullable(),
  pinned: z.boolean(),
  vaultPath: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Note = z.infer<typeof NoteSchema>;

export const CreateNoteSchema = z.object({
  title: z.string().trim().min(1).max(200),
  type: NoteTypeSchema.default('study_note'),
  logicalDate: LogicalDateSchema.nullable().default(null),
  trackId: z.string().nullable().default(null),
  goalId: z.string().nullable().default(null),
  body: z.string().default(''),
  tags: z.array(z.string().trim().min(1).max(40)).default([]),
  writingStage: WritingStageSchema.nullable().default(null),
  wordTarget: z.number().int().positive().max(200000).nullable().default(null),
  pinned: z.boolean().default(false),
});
export type CreateNoteInput = z.infer<typeof CreateNoteSchema>;

export const UpdateNoteSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  type: NoteTypeSchema.optional(),
  trackId: z.string().nullable().optional(),
  goalId: z.string().nullable().optional(),
  body: z.string().optional(),
  tags: z.array(z.string().trim().min(1).max(40)).optional(),
  writingStage: WritingStageSchema.nullable().optional(),
  wordTarget: z.number().int().positive().max(200000).nullable().optional(),
  pinned: z.boolean().optional(),
  creditWordDelta: z.boolean().optional(),
});
export type UpdateNoteInput = z.infer<typeof UpdateNoteSchema>;

export const SavedSearchSchema = z.object({
  id: z.string(),
  name: z.string().min(1).max(60),
  query: z.string(),
  noteType: NoteTypeSchema.nullable(),
  trackId: z.string().nullable(),
  createdAt: z.string(),
});
export type SavedSearch = z.infer<typeof SavedSearchSchema>;

export const CreateSavedSearchSchema = z.object({
  name: z.string().trim().min(1).max(60),
  query: z.string().max(200).default(''),
  noteType: NoteTypeSchema.nullable().default(null),
  trackId: z.string().nullable().default(null),
});
export type CreateSavedSearchInput = z.infer<typeof CreateSavedSearchSchema>;

export const VaultSyncRequestSchema = z.object({
  vaultDir: z.string().trim().min(1).max(500).optional(),
});
export type VaultSyncRequestInput = z.infer<typeof VaultSyncRequestSchema>;

export interface VaultSyncResult {
  vaultDir: string;
  imported: number;
  pulled: number;
  pushed: number;
  exported: number;
  unchanged: number;
  syncedAt: string;
}

export interface VaultWatcherStatus {
  enabled: boolean;
  watching: boolean;
  vaultDir: string;
  lastSyncAt: string | null;
  lastResult: VaultSyncResult | null;
  lastError: string | null;
}

export const WorkspaceTemplateIdSchema = z.enum([
  'balanced_life',
  'builder_student',
  'creator_writer',
  'engineer_maker',
  'blank',
]);
export type WorkspaceTemplateId = z.infer<typeof WorkspaceTemplateIdSchema>;

export const OnboardingTrackDraftSchema = z.object({
  name: z.string().trim().min(1).max(60),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  icon: z.string().trim().min(1).max(40).default('compass'),
  weeklyTargetMinutes: z.number().int().min(0).max(10080).default(180),
});
export type OnboardingTrackDraft = z.infer<typeof OnboardingTrackDraftSchema>;

export const ApplyOnboardingSchema = z.object({
  displayName: z.string().trim().max(60).default(''),
  templateId: WorkspaceTemplateIdSchema.default('balanced_life'),
  theme: ThemeSchema.optional(),
  accentColor: AccentColorSchema.optional(),
  uiDensity: UiDensitySchema.optional(),
  dayRolloverHour: z.number().int().min(0).max(6).optional(),
  defaultPomodoroPreset: PomodoroPresetSchema.optional(),
  customTracks: z.array(OnboardingTrackDraftSchema).max(8).optional(),
  replaceStarterData: z.boolean().default(true),
});
export type ApplyOnboardingInput = z.infer<typeof ApplyOnboardingSchema>;

export interface WorkspaceTemplateCommitment {
  title: string;
  scheduleType: 'scheduled' | 'weekly_quota';
  daysOfWeek: number[];
  weeklyQuotaCount: number | null;
  metricUnit: 'boolean' | 'minutes' | 'words' | 'sessions';
  targetValue: number;
  floorValue: number | null;
}

export interface WorkspaceTemplateTrack {
  name: string;
  color: string;
  icon: string;
  weeklyTargetMinutes: number;
  goalTitle?: string;
  goalDescription?: string;
  commitments: WorkspaceTemplateCommitment[];
}

export interface WorkspaceTemplate {
  id: WorkspaceTemplateId;
  label: string;
  description: string;
  tracks: WorkspaceTemplateTrack[];
}

export const WORKSPACE_TEMPLATES: Record<WorkspaceTemplateId, WorkspaceTemplate> = {
  balanced_life: {
    id: 'balanced_life',
    label: 'Balanced Focus',
    description: 'Four calm pillars for deep work, learning, writing, and health.',
    tracks: [
      {
        name: 'Deep Work',
        color: '#6366F1',
        icon: 'cpu',
        weeklyTargetMinutes: 360,
        goalTitle: 'Ship one meaningful project milestone',
        goalDescription: 'Keep steady focus blocks every week without last-minute crunch.',
        commitments: [
          { title: 'Focused Project Block', scheduleType: 'weekly_quota', daysOfWeek: [1, 2, 3, 4, 5], weeklyQuotaCount: 4, metricUnit: 'minutes', targetValue: 60, floorValue: 20 },
        ],
      },
      {
        name: 'Learning & Craft',
        color: '#10B981',
        icon: 'book-open',
        weeklyTargetMinutes: 240,
        goalTitle: 'Build lasting mastery in one core skill',
        goalDescription: 'Turn reading and courses into deliberate hands-on practice.',
        commitments: [
          { title: 'Daily Skill Practice', scheduleType: 'scheduled', daysOfWeek: [1, 2, 3, 4, 5], weeklyQuotaCount: null, metricUnit: 'minutes', targetValue: 45, floorValue: 15 },
        ],
      },
      {
        name: 'Writing & Ideas',
        color: '#F59E0B',
        icon: 'pen-tool',
        weeklyTargetMinutes: 180,
        goalTitle: 'Publish consistent long-form notes & essays',
        goalDescription: 'Track honest positive word output in Writing Studio.',
        commitments: [
          { title: 'Daily Writing Draft', scheduleType: 'scheduled', daysOfWeek: [0, 1, 2, 3, 4, 5, 6], weeklyQuotaCount: null, metricUnit: 'words', targetValue: 300, floorValue: 75 },
        ],
      },
      {
        name: 'Health & Recharge',
        color: '#EC4899',
        icon: 'heart',
        weeklyTargetMinutes: 180,
        commitments: [
          { title: 'Movement & Reset', scheduleType: 'weekly_quota', daysOfWeek: [0, 1, 2, 3, 4, 5, 6], weeklyQuotaCount: 4, metricUnit: 'minutes', targetValue: 30, floorValue: 10 },
        ],
      },
    ],
  },
  builder_student: {
    id: 'builder_student',
    label: 'Student & Learner',
    description: 'Coursework, deliberate study, research notes, and exam recovery.',
    tracks: [
      {
        name: 'Courses & Study',
        color: '#6366F1',
        icon: 'book-open',
        weeklyTargetMinutes: 480,
        goalTitle: 'Stay ahead on assignments & exams',
        goalDescription: 'Consistent weekly problem-solving instead of cramming.',
        commitments: [
          { title: 'Core Study Session', scheduleType: 'weekly_quota', daysOfWeek: [1, 2, 3, 4, 5], weeklyQuotaCount: 5, metricUnit: 'minutes', targetValue: 60, floorValue: 20 },
        ],
      },
      {
        name: 'Side Projects',
        color: '#10B981',
        icon: 'cpu',
        weeklyTargetMinutes: 240,
        goalTitle: 'Complete a portfolio-ready project',
        goalDescription: 'Apply concepts in real builds each week.',
        commitments: [
          { title: 'Project Build Block', scheduleType: 'scheduled', daysOfWeek: [1, 3, 5], weeklyQuotaCount: null, metricUnit: 'minutes', targetValue: 50, floorValue: 15 },
        ],
      },
      {
        name: 'Reading & Notes',
        color: '#F59E0B',
        icon: 'pen-tool',
        weeklyTargetMinutes: 150,
        commitments: [
          { title: 'Literature & Summary Writing', scheduleType: 'scheduled', daysOfWeek: [0, 1, 2, 3, 4, 5, 6], weeklyQuotaCount: null, metricUnit: 'words', targetValue: 250, floorValue: 75 },
        ],
      },
      {
        name: 'Wellness',
        color: '#EC4899',
        icon: 'heart',
        weeklyTargetMinutes: 180,
        commitments: [
          { title: 'Walk / Workout', scheduleType: 'weekly_quota', daysOfWeek: [0, 1, 2, 3, 4, 5, 6], weeklyQuotaCount: 4, metricUnit: 'minutes', targetValue: 30, floorValue: 10 },
        ],
      },
    ],
  },
  creator_writer: {
    id: 'creator_writer',
    label: 'Writer & Creator',
    description: 'Drafting streaks, research vaults, shipping cadence, and rest.',
    tracks: [
      {
        name: 'Writing & Essays',
        color: '#F59E0B',
        icon: 'pen-tool',
        weeklyTargetMinutes: 360,
        goalTitle: 'Ship 12 pieces this year',
        goalDescription: 'Move ideas smoothly from Idea through Published.',
        commitments: [
          { title: 'Daily Draft Output', scheduleType: 'scheduled', daysOfWeek: [0, 1, 2, 3, 4, 5, 6], weeklyQuotaCount: null, metricUnit: 'words', targetValue: 500, floorValue: 100 },
        ],
      },
      {
        name: 'Research & Reading',
        color: '#0EA5E9',
        icon: 'book-open',
        weeklyTargetMinutes: 240,
        commitments: [
          { title: 'Source Notes & Synthesis', scheduleType: 'scheduled', daysOfWeek: [1, 2, 3, 4, 5], weeklyQuotaCount: null, metricUnit: 'minutes', targetValue: 40, floorValue: 15 },
        ],
      },
      {
        name: 'Distribution & Studio',
        color: '#6366F1',
        icon: 'compass',
        weeklyTargetMinutes: 150,
        commitments: [
          { title: 'Editing & Publishing Block', scheduleType: 'weekly_quota', daysOfWeek: [1, 2, 3, 4, 5], weeklyQuotaCount: 3, metricUnit: 'minutes', targetValue: 45, floorValue: 15 },
        ],
      },
    ],
  },
  engineer_maker: {
    id: 'engineer_maker',
    label: 'Engineer & Maker',
    description: 'Shipping sprints, architecture docs, learning, and sustainability.',
    tracks: [
      {
        name: 'Building & Shipping',
        color: '#6366F1',
        icon: 'cpu',
        weeklyTargetMinutes: 480,
        goalTitle: 'Ship v1 of your primary build',
        goalDescription: 'Protect uninterrupted deep-work blocks every week.',
        commitments: [
          { title: 'Deep Engineering Block', scheduleType: 'scheduled', daysOfWeek: [1, 2, 3, 4, 5], weeklyQuotaCount: null, metricUnit: 'minutes', targetValue: 75, floorValue: 25 },
        ],
      },
      {
        name: 'Learning & R&D',
        color: '#10B981',
        icon: 'book-open',
        weeklyTargetMinutes: 180,
        commitments: [
          { title: 'Papers, Docs & Prototypes', scheduleType: 'weekly_quota', daysOfWeek: [1, 2, 3, 4, 5], weeklyQuotaCount: 3, metricUnit: 'minutes', targetValue: 45, floorValue: 15 },
        ],
      },
      {
        name: 'Writing & Logs',
        color: '#F59E0B',
        icon: 'pen-tool',
        weeklyTargetMinutes: 120,
        commitments: [
          { title: 'Design Notes & Devlog', scheduleType: 'weekly_quota', daysOfWeek: [1, 2, 3, 4, 5], weeklyQuotaCount: 4, metricUnit: 'words', targetValue: 250, floorValue: 75 },
        ],
      },
    ],
  },
  blank: {
    id: 'blank',
    label: 'Blank Canvas',
    description: 'Start clean and create your own tracks, goals, and habits from scratch.',
    tracks: [],
  },
};

export interface ApplyOnboardingResponse {
  settings: Settings;
  tracks: Track[];
  goals: Goal[];
  commitments: Commitment[];
}

// ---- Milestone 3: Flashcards (SM-2), Knowledge Graph & Habit Trends ----

export const FlashcardRatingSchema = z.enum(['again', 'hard', 'good', 'easy']);
export type FlashcardRating = z.infer<typeof FlashcardRatingSchema>;

export const FlashcardSchema = z.object({
  id: z.string(),
  noteId: z.string(),
  noteTitle: z.string(),
  trackId: z.string().nullable(),
  front: z.string(),
  back: z.string(),
  easeFactor: z.number(),
  intervalDays: z.number().int().min(0),
  repetitions: z.number().int().min(0),
  dueDate: LogicalDateSchema,
  lastReviewedAt: z.string().nullable(),
  createdAt: z.string(),
});
export type Flashcard = z.infer<typeof FlashcardSchema>;

export const ReviewFlashcardSchema = z.object({
  rating: FlashcardRatingSchema,
  logicalDate: LogicalDateSchema.optional(),
});
export type ReviewFlashcardInput = z.infer<typeof ReviewFlashcardSchema>;

export interface NoteGraphNode {
  id: string;
  title: string;
  type: NoteType | 'unresolved';
  trackId: string | null;
  color: string | null;
  pinned: boolean;
  wordCount: number;
  degree: number;
}

export interface NoteGraphEdge {
  sourceId: string;
  targetId: string;
  resolved: boolean;
}

export interface NoteGraphResponse {
  nodes: NoteGraphNode[];
  edges: NoteGraphEdge[];
}

export interface HabitTrendsWeek {
  weekStart: string;
  focusMinutes: number;
  wordsLogged: number;
  completionRate: number;
  byTrack: Array<{
    trackId: string;
    trackName: string;
    color: string;
    focusMinutes: number;
  }>;
}

export interface HabitHeatmapDay {
  date: string;
  focusMinutes: number;
  completedCount: number;
  partialCount: number;
}

export interface HabitTrendsResponse {
  weeks: HabitTrendsWeek[];
  heatmap: HabitHeatmapDay[];
}

export type UpdateNoteResponse = Note & { creditedWordsDelta?: number };

export const QuickCaptureSchema = z.object({
  logicalDate: LogicalDateSchema.optional(),
  text: z.string().trim().min(1).max(20000),
  title: z.string().trim().max(200).optional(),
  trackId: z.string().nullable().default(null),
  source: z.enum(['quick_capture', 'parking_lot']).default('quick_capture'),
  creditWritingWords: z.boolean().default(false),
});
export type QuickCaptureInput = z.infer<typeof QuickCaptureSchema>;

export const SaveWeeklyReflectionSchema = z.object({
  weekStart: LogicalDateSchema,
  body: z.string(),
  tags: z.array(z.string()).default(['weekly-review']),
});
export type SaveWeeklyReflectionInput = z.infer<typeof SaveWeeklyReflectionSchema>;

// Composite API Response Interfaces

export interface StreakInfo {
  currentStreak: number;
  longestStreak: number;
  graceUsedThisWeek: number;
}

export interface QuotaInfo {
  completed: number;
  partial: number;
  quota: number;
  met: boolean;
}

export interface CommitmentWithProgress {
  commitment: Commitment;
  track: Track;
  scheduledToday: boolean;
  checkIn: CheckIn | null;
  streak: StreakInfo;
  weeklyQuota: QuotaInfo | null;
}

export interface TodaySummary {
  focusMinutes: number;
  sessionsCompleted: number;
  wordsLogged: number;
  completedCommitments: number;
  partialCommitments: number;
  scheduledCount: number;
}

export interface TodayResponse {
  logicalDate: string;
  tomorrowDate: string;
  inRolloverWindow: boolean;
  settings: Settings;
  tracks: Track[];
  goals: Goal[];
  commitments: CommitmentWithProgress[];
  todayIntentions: DailyIntention[];
  tomorrowIntentions: DailyIntention[];
  focusSessions: FocusSession[];
  dailyNote: Note;
  summary: TodaySummary;
}

export interface TrackBalanceItem {
  trackId: string;
  trackName: string;
  color: string;
  plannedMinutes: number;
  actualFocusMinutes: number;
  scheduledTotal: number;
  completedCount: number;
  partialCount: number;
  skippedCount: number;
  completionRate: number;
  wordsLogged: number;
}

export interface FrictionSummaryItem {
  tag: FrictionTag;
  label: string;
  count: number;
  percentage: number;
}

export interface WeeklyReviewResponse {
  weekStart: string;
  weekEnd: string;
  weekDates: string[];
  totalFocusMinutes: number;
  sessionsCompleted: number;
  wordsLogged: number;
  overallCompletionRate: number;
  trackBalance: TrackBalanceItem[];
  frictionSummary: FrictionSummaryItem[];
  weekCheckIns: CheckIn[];
  commitments: CommitmentWithProgress[];
  reflectionNote: Note | null;
  reflectionTemplate: string;
}

export interface NoteBacklink {
  id: string;
  title: string;
  type: NoteType;
  logicalDate: string | null;
  updatedAt: string;
  snippet: string;
}

export interface NoteWithBacklinks {
  note: Note;
  backlinks: NoteBacklink[];
}

export interface QuickCaptureResponse {
  note: Note;
  dailyNote: Note;
  creditedWords: number;
  creditedCommitmentId: string | null;
}

export interface CompleteFocusSessionResponse {
  session: FocusSession;
  dailyNote: Note;
  creditedCheckIn: CheckIn | null;
}
