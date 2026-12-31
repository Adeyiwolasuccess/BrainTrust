import { z } from 'zod';
import { MusicPresetSchema } from './music.js';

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

export const TextSizeSchema = z.enum(['small', 'default', 'large']);
export type TextSize = z.infer<typeof TextSizeSchema>;

export const TEXT_SIZE_LABELS: Record<TextSize, string> = {
  small: 'Small',
  default: 'Default',
  large: 'Large',
};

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
  textSize: TextSizeSchema,
  defaultPomodoroPreset: PomodoroPresetSchema,
  customFocusMinutes: z.number().int().min(1).max(180),
  customBreakMinutes: z.number().int().min(1).max(60),
  soundEnabled: z.boolean(),
  vaultSyncDir: z.string(),
  autoVaultSync: z.boolean(),
  onboardingCompleted: z.boolean(),
  musicDir: z.string(),
  skipWelcomeScreen: z.boolean(),
  cloudSyncUrl: z.string(),
  cloudSyncEnabled: z.boolean(),
  lastCloudSyncAt: z.string().nullable(),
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
  'student',
  'professional',
  'creator',
  'blank',
  // Legacy template IDs retained for backward compatibility with earlier API callers
  'balanced_life',
  'builder_student',
  'creator_writer',
  'engineer_maker',
]);
export type WorkspaceTemplateId = z.infer<typeof WorkspaceTemplateIdSchema>;

export const STARTER_TEMPLATE_IDS = ['student', 'professional', 'creator', 'blank'] as const;
export type StarterTemplateId = (typeof STARTER_TEMPLATE_IDS)[number];

export const OnboardingTrackDraftSchema = z.object({
  name: z.string().trim().min(1).max(60),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  icon: z.string().trim().min(1).max(40).default('compass'),
  weeklyTargetMinutes: z.number().int().min(0).max(10080).default(180),
});
export type OnboardingTrackDraft = z.infer<typeof OnboardingTrackDraftSchema>;

export const ApplyOnboardingSchema = z.object({
  displayName: z.string().trim().max(60).default(''),
  templateId: WorkspaceTemplateIdSchema.default('blank'),
  theme: ThemeSchema.optional(),
  accentColor: AccentColorSchema.optional(),
  uiDensity: UiDensitySchema.optional(),
  textSize: TextSizeSchema.optional(),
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

const STUDENT_TEMPLATE: WorkspaceTemplate = {
  id: 'student',
  label: 'Student',
  description: 'Courses, projects, reading, and rest.',
  tracks: [
    {
      name: 'Courses & Lectures',
      color: '#10B981',
      icon: 'book-open',
      weeklyTargetMinutes: 360,
      goalTitle: 'Stay ahead on coursework',
      goalDescription: 'Build steady weekly momentum before deadlines.',
      commitments: [
        { title: 'Study Block', scheduleType: 'weekly_quota', daysOfWeek: [1, 2, 3, 4, 5], weeklyQuotaCount: 5, metricUnit: 'minutes', targetValue: 60, floorValue: 20 },
      ],
    },
    {
      name: 'Practice & Projects',
      color: '#6366F1',
      icon: 'cpu',
      weeklyTargetMinutes: 240,
      goalTitle: 'Finish a key term project',
      goalDescription: 'Turn concepts into completed work every week.',
      commitments: [
        { title: 'Project Session', scheduleType: 'scheduled', daysOfWeek: [1, 3, 5], weeklyQuotaCount: null, metricUnit: 'minutes', targetValue: 50, floorValue: 15 },
      ],
    },
    {
      name: 'Reading & Notes',
      color: '#F59E0B',
      icon: 'pen-tool',
      weeklyTargetMinutes: 180,
      commitments: [
        { title: 'Notes & Summaries', scheduleType: 'scheduled', daysOfWeek: [1, 2, 3, 4, 5], weeklyQuotaCount: null, metricUnit: 'words', targetValue: 250, floorValue: 75 },
      ],
    },
    {
      name: 'Health & Rest',
      color: '#EC4899',
      icon: 'heart',
      weeklyTargetMinutes: 150,
      commitments: [
        { title: 'Movement / Break', scheduleType: 'weekly_quota', daysOfWeek: [0, 1, 2, 3, 4, 5, 6], weeklyQuotaCount: 4, metricUnit: 'minutes', targetValue: 30, floorValue: 10 },
      ],
    },
  ],
};

const PROFESSIONAL_TEMPLATE: WorkspaceTemplate = {
  id: 'professional',
  label: 'Professional',
  description: 'Deep work, skill growth, planning, and recharge.',
  tracks: [
    {
      name: 'Deep Work',
      color: '#10B981',
      icon: 'cpu',
      weeklyTargetMinutes: 420,
      goalTitle: 'Deliver one high-impact milestone',
      goalDescription: 'Protect uninterrupted focus blocks each week.',
      commitments: [
        { title: 'Focus Block', scheduleType: 'scheduled', daysOfWeek: [1, 2, 3, 4, 5], weeklyQuotaCount: null, metricUnit: 'minutes', targetValue: 60, floorValue: 20 },
      ],
    },
    {
      name: 'Skill Growth',
      color: '#6366F1',
      icon: 'book-open',
      weeklyTargetMinutes: 180,
      commitments: [
        { title: 'Deliberate Practice', scheduleType: 'weekly_quota', daysOfWeek: [1, 2, 3, 4, 5], weeklyQuotaCount: 3, metricUnit: 'minutes', targetValue: 45, floorValue: 15 },
      ],
    },
    {
      name: 'Planning & Notes',
      color: '#F59E0B',
      icon: 'pen-tool',
      weeklyTargetMinutes: 120,
      commitments: [
        { title: 'Daily Wrap-Up', scheduleType: 'scheduled', daysOfWeek: [1, 2, 3, 4, 5], weeklyQuotaCount: null, metricUnit: 'boolean', targetValue: 1, floorValue: null },
      ],
    },
    {
      name: 'Recharge',
      color: '#EC4899',
      icon: 'heart',
      weeklyTargetMinutes: 150,
      commitments: [
        { title: 'Exercise / Walk', scheduleType: 'weekly_quota', daysOfWeek: [0, 1, 2, 3, 4, 5, 6], weeklyQuotaCount: 4, metricUnit: 'minutes', targetValue: 30, floorValue: 10 },
      ],
    },
  ],
};

const CREATOR_TEMPLATE: WorkspaceTemplate = {
  id: 'creator',
  label: 'Creator',
  description: 'Main craft, research, publishing, and recharge.',
  tracks: [
    {
      name: 'Main Craft',
      color: '#10B981',
      icon: 'pen-tool',
      weeklyTargetMinutes: 360,
      goalTitle: 'Ship consistent creative work',
      goalDescription: 'Build output steadily from rough idea to finished release.',
      commitments: [
        { title: 'Daily Output', scheduleType: 'scheduled', daysOfWeek: [1, 2, 3, 4, 5], weeklyQuotaCount: null, metricUnit: 'words', targetValue: 400, floorValue: 100 },
      ],
    },
    {
      name: 'Research & Ideas',
      color: '#0EA5E9',
      icon: 'book-open',
      weeklyTargetMinutes: 180,
      commitments: [
        { title: 'Source Notes', scheduleType: 'weekly_quota', daysOfWeek: [1, 2, 3, 4, 5], weeklyQuotaCount: 3, metricUnit: 'minutes', targetValue: 45, floorValue: 15 },
      ],
    },
    {
      name: 'Publishing',
      color: '#6366F1',
      icon: 'compass',
      weeklyTargetMinutes: 180,
      commitments: [
        { title: 'Review & Release', scheduleType: 'weekly_quota', daysOfWeek: [1, 2, 3, 4, 5], weeklyQuotaCount: 3, metricUnit: 'minutes', targetValue: 45, floorValue: 15 },
      ],
    },
    {
      name: 'Recharge',
      color: '#EC4899',
      icon: 'heart',
      weeklyTargetMinutes: 120,
      commitments: [
        { title: 'Off-Screen Rest', scheduleType: 'weekly_quota', daysOfWeek: [0, 1, 2, 3, 4, 5, 6], weeklyQuotaCount: 4, metricUnit: 'minutes', targetValue: 30, floorValue: 10 },
      ],
    },
  ],
};

const BLANK_TEMPLATE: WorkspaceTemplate = {
  id: 'blank',
  label: 'Blank',
  description: 'Start empty and build your own setup.',
  tracks: [],
};

export const WORKSPACE_TEMPLATES: Record<WorkspaceTemplateId, WorkspaceTemplate> = {
  student: STUDENT_TEMPLATE,
  professional: PROFESSIONAL_TEMPLATE,
  creator: CREATOR_TEMPLATE,
  blank: BLANK_TEMPLATE,
  // Legacy aliases
  balanced_life: { ...PROFESSIONAL_TEMPLATE, id: 'balanced_life' },
  builder_student: { ...STUDENT_TEMPLATE, id: 'builder_student' },
  creator_writer: { ...CREATOR_TEMPLATE, id: 'creator_writer' },
  engineer_maker: { ...PROFESSIONAL_TEMPLATE, id: 'engineer_maker' },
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

export interface ResetWorkspaceResponse {
  ok: boolean;
  backupPath: string | null;
  settings: Settings;
}

const BackupNoteSchema = NoteSchema.extend({
  writingStage: WritingStageSchema.nullable().default(null),
  wordTarget: z.number().int().positive().nullable().default(null),
  pinned: z.boolean().default(false),
  vaultPath: z.string().nullable().default(null),
});

const LegacyRawDailyIntentionSchema = z.object({
  id: z.string(),
  logical_date: LogicalDateSchema,
  position: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  title: z.string(),
  track_id: z.string().nullable(),
  commitment_id: z.string().nullable(),
  completed: z.union([z.boolean(), z.number()]),
  created_at: z.string(),
}).transform((row): DailyIntention => ({
  id: row.id,
  logicalDate: row.logical_date,
  position: row.position,
  title: row.title,
  trackId: row.track_id,
  commitmentId: row.commitment_id,
  completed: row.completed === true || row.completed === 1,
  createdAt: row.created_at,
}));

export const WorkspaceBackupPayloadSchema = z.object({
  app: z.string().optional(),
  version: z.string().optional(),
  exportedAt: z.string().optional(),
  settings: UpdateSettingsSchema.optional(),
  tracks: z.array(TrackSchema),
  goals: z.array(GoalSchema).default([]),
  commitments: z.array(CommitmentSchema).default([]),
  checkIns: z.array(CheckInSchema).default([]),
  focusSessions: z.array(FocusSessionSchema).default([]),
  notes: z.array(BackupNoteSchema),
  dailyIntentions: z.array(z.union([DailyIntentionSchema, LegacyRawDailyIntentionSchema])).default([]),
  savedSearches: z.array(SavedSearchSchema).default([]),
  flashcards: z.array(FlashcardSchema).default([]),
  musicPresets: z.array(MusicPresetSchema).default([]),
});
export type WorkspaceBackupPayload = z.output<typeof WorkspaceBackupPayloadSchema>;

export interface RestoreWorkspaceResponse {
  ok: boolean;
  preRestoreBackupPath: string | null;
  restoredCounts: {
    tracks: number;
    goals: number;
    commitments: number;
    checkIns: number;
    focusSessions: number;
    notes: number;
    flashcards: number;
    musicPresets: number;
  };
  settings: Settings;
}

export type DesktopUpdateStatus =
  | 'idle'
  | 'checking'
  | 'available'
  | 'not-available'
  | 'downloading'
  | 'downloaded'
  | 'error';

export interface DesktopUpdateState {
  status: DesktopUpdateStatus;
  currentVersion: string;
  availableVersion: string | null;
  downloadPercent: number | null;
  releaseUrl: string;
  canAutoInstall: boolean;
  message: string | null;
  checkedAt: string | null;
}

// ---- Milestone 4 (Phase 4): Account Auth, Cloud Sync & Privacy-Safe Sharing ----

export interface AccountSummary {
  id: string;
  email: string;
  displayName: string;
  createdAt: string;
}

export interface AuthStatusResponse {
  hasAccount: boolean;
  authenticated: boolean;
  account: AccountSummary | null;
  emailHint: string | null;
  onboardingCompleted: boolean;
  skipWelcomeScreen: boolean;
  displayName: string;
  logicalDate: string;
  theme: Theme;
  accentColor: AccentColor;
  uiDensity: UiDensity;
  textSize: TextSize;
  cloudSyncUrl: string;
  cloudSyncEnabled: boolean;
  lastCloudSyncAt: string | null;
}

export const RegisterAccountSchema = z.object({
  email: z.string().trim().email('Enter a valid email address').max(160),
  password: z.string().min(8, 'Password must be at least 8 characters').max(200),
  displayName: z.string().trim().max(60).optional(),
  remember: z.boolean().default(true),
});
export type RegisterAccountInput = z.infer<typeof RegisterAccountSchema>;

export const LoginAccountSchema = z.object({
  email: z.string().trim().email('Enter a valid email address').max(160),
  password: z.string().min(1, 'Enter your password').max(200),
  remember: z.boolean().default(true),
});
export type LoginAccountInput = z.infer<typeof LoginAccountSchema>;

export const ChangePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Enter your current password').max(200),
  newPassword: z.string().min(8, 'New password must be at least 8 characters').max(200),
});
export type ChangePasswordInput = z.infer<typeof ChangePasswordSchema>;

export interface AuthSessionResponse {
  token: string;
  account: AccountSummary;
  status: AuthStatusResponse;
}

export const RemoteSyncModeSchema = z.enum(['merge', 'overwrite']);
export type RemoteSyncMode = z.infer<typeof RemoteSyncModeSchema>;

export const RemoteSyncRequestSchema = z.object({
  remoteUrl: z.string().trim().url('Enter a valid server URL').max(300).optional(),
  token: z.string().trim().max(512).optional(),
  email: z.string().trim().email('Enter a valid email address').max(160).optional(),
  password: z.string().max(200).optional(),
  direction: z.enum(['push', 'pull']),
  mode: RemoteSyncModeSchema.default('merge'),
});
export type RemoteSyncRequestInput = z.infer<typeof RemoteSyncRequestSchema>;

export const CloudSnapshotUploadSchema = z.union([
  z.object({
    mode: RemoteSyncModeSchema.default('merge'),
    snapshot: WorkspaceBackupPayloadSchema,
  }),
  WorkspaceBackupPayloadSchema.transform((snapshot) => ({
    mode: 'merge' as RemoteSyncMode,
    snapshot,
  })),
]);

export interface CloudSyncResult {
  action: 'pushed' | 'pulled';
  mode: RemoteSyncMode;
  remoteUrl: string;
  tracks: number;
  goals: number;
  commitments: number;
  checkIns: number;
  focusSessions: number;
  notes: number;
  syncedAt: string;
  remoteToken?: string;
}

export interface PublicShareSummary {
  generatedAt: string;
  displayName: string;
  weekStart: string;
  weekEnd: string;
  totalFocusMinutes: number;
  sessionsCompleted: number;
  overallCompletionRate: number;
  wordsLogged: number;
  activeStreaks: Array<{
    trackName: string;
    color: string;
    commitmentTitle: string;
    currentStreak: number;
    longestStreak: number;
  }>;
  trackBalance: Array<{
    trackName: string;
    color: string;
    plannedMinutes: number;
    actualFocusMinutes: number;
    completionRate: number;
  }>;
}

export const CreateShareSnapshotSchema = z.object({
  weekStart: LogicalDateSchema.optional(),
  title: z.string().trim().max(120).optional(),
});
export type CreateShareSnapshotInput = z.infer<typeof CreateShareSnapshotSchema>;

export interface SharedSnapshotRecord {
  id: string;
  slug: string;
  title: string;
  summary: PublicShareSummary;
  createdAt: string;
  sharePath: string;
}

export interface PublicSharedSnapshotResponse {
  slug: string;
  title: string;
  createdAt: string;
  summary: PublicShareSummary;
}
