/**
 * The Periodization section's calls to qyne-service: the exercise library and
 * the 26 masters behind it. Every request goes through `cmsRequest`, like the
 * article CMS's, so the admin token is attached in one place (CMS-S1).
 *
 * The API speaks in codes, never database ids. A refused write is a
 * `CmsApiError` whose `fieldErrors` say which input to highlight.
 */
import { cmsRequest, type CmsFieldError } from './cms-api';

export const EXERCISE_STATUSES = ['draft', 'published', 'archived'] as const;
export type ExerciseStatus = (typeof EXERCISE_STATUSES)[number];

export const METRIC_REQUIREMENTS = ['required', 'optional'] as const;
export type MetricRequirement = (typeof METRIC_REQUIREMENTS)[number];

/** `band` logs a band level and `assistance` kg of help, instead of kg added. */
export const LOAD_MODES = ['required', 'optional', 'band', 'assistance'] as const;
export type LoadMode = (typeof LOAD_MODES)[number];

/** The metrics progress may be judged on. */
export const PRIMARY_METRICS = ['LOAD', 'REPS', 'TIME', 'DISTANCE'] as const;
export type PrimaryMetric = (typeof PRIMARY_METRICS)[number];

/** One equipment item, and how many are needed (omitted = 1). */
export interface EquipmentItem {
  code: string;
  quantity?: number;
}

/** Every group is needed; the items inside one group are alternatives. */
export interface EquipmentGroup {
  items: EquipmentItem[];
}

/** The exercise form, as the service takes and returns it: master codes, never ids. */
export interface ExerciseForm {
  exerciseCode: string;
  name: string;
  sessionParts?: string[];
  trainingFocus?: string | null;
  otherTrainingFocus?: string[];
  movementPattern?: string | null;
  otherMovementPatterns?: string[];
  complexity?: number | null;
  movementType?: string | null;
  bodyRegion?: string | null;
  laterality?: string | null;
  kineticChain?: string | null;
  usesBodyweight?: boolean;
  chains?: string[];
  nonNegotiable?: boolean;
  primaryMetric?: PrimaryMetric | null;
  load?: LoadMode | null;
  reps?: MetricRequirement | null;
  time?: MetricRequirement | null;
  timeUnit?: string | null;
  distance?: MetricRequirement | null;
  distanceUnit?: string | null;
  primaryMuscles?: string[];
  secondaryMuscles?: string[];
  synergistMuscles?: string[];
  planes?: string[];
  contractions?: string[];
  equipment?: EquipmentGroup[];
  substitutes?: string[];
  tempoTracking?: string | null;
  tempoNote?: string | null;
  rehabStage?: number | null;
  goals?: string[];
  tags?: string[];
  coachingCue?: string | null;
  notes?: string | null;
}

/** One exercise as `GET /exercises/:code` returns it. */
export interface StoredExercise extends ExerciseForm {
  status: ExerciseStatus;
  rowVersion: number;
}

/** Master → code → name, for the codes one sheet row holds. */
export type SheetLabels = Record<string, Record<string, string>>;

/**
 * One sheet row: the whole exercise, what a draft still needs to publish, and
 * the names of its codes, so the sheet shows names before loading any list.
 */
export interface SheetRow extends StoredExercise {
  warnings: CmsFieldError[];
  labels: SheetLabels;
}

/** What a save answers. `changed: false` means nothing was written. */
export interface SavedExercise {
  exerciseCode: string;
  status: ExerciseStatus;
  rowVersion: number;
  changed: boolean;
  /** What a draft still needs to publish, and substitute notes. Never blocking. */
  warnings: CmsFieldError[];
}

export interface ValidationReport {
  errors: CmsFieldError[];
  warnings: CmsFieldError[];
}

export interface IdentityResult {
  value: string;
  valid: boolean;
  free: boolean;
  takenBy: { exerciseCode: string; name: string } | null;
}

/** Whether a code and a name are free; `null` for one not asked about. */
export interface IdentityCheck {
  code: IdentityResult | null;
  name: IdentityResult | null;
}

export interface ExerciseSummary {
  exerciseCode: string;
  name: string;
  status: ExerciseStatus;
  movementPattern: string | null;
  complexity: number | null;
  /** ISO 8601, UTC. */
  updatedAt: string;
  rowVersion: number;
}

export interface StatusCounts {
  draft: number;
  published: number;
  archived: number;
}

export interface ExerciseListPage {
  items: ExerciseSummary[];
  /** Pass it as `cursor` for the next page; `null` on the last one. */
  nextCursor: string | null;
  /** On the first page only. */
  counts?: StatusCounts;
}

export interface ExerciseListQuery {
  status?: ExerciseStatus[];
  q?: string;
  sort?: 'name' | 'updated';
  limit?: number;
  cursor?: string;
  pattern?: string[];
  goal?: string[];
  equipment?: string[];
}

/** A parent shown in grey beside a suggestion: a muscle's group, an item's category. */
export interface OptionParent {
  code: string;
  name: string;
}

/** One entry of an exercise-form list. Retired ones are listed so a held value still shows. */
export interface FormOption {
  code: string;
  name: string;
  description: string | null;
  active: boolean;
  parents: Record<string, OptionParent | null>;
}

export interface FormMetricUnit {
  metric: string;
  unit: string;
  isDefault: boolean;
}

/** Every list the form picks from, loaded once when it opens. */
export interface FormOptions {
  masters: Record<string, FormOption[]>;
  metricUnits: FormMetricUnit[];
}

/** One master in the overview. */
export interface MasterSummary {
  name: string;
  label: string;
  rows: number;
  activeRows: number;
  parentFields: string[];
  extraFields: string[];
  protectedCodes: string[];
  /** The database's column names, as the workbook uses them. */
  columns: {
    /** The code column (`muscle_code`); empty for metric units. */
    code: string;
    /** Each parent or extra field's column; a parent also names its master. */
    fields: Array<{ field: string; column: string; master?: string }>;
  };
}

export interface MasterUsage {
  exercises: number;
  publishedExercises: number;
  children: number;
  activeChildren: number;
}

/** One row of a named master. */
export interface MasterRow {
  code: string;
  name: string;
  description: string | null;
  displayOrder: number;
  active: boolean;
  /** Send it back on PATCH and DELETE. */
  version: string;
  parents: Record<string, OptionParent | null>;
  extras: Record<string, string | null>;
  /** A protected engine code: never retired or deleted. */
  protected: boolean;
  usage: MasterUsage;
}

/** One metric unit: a metric and a unit it may be logged in. */
export interface MetricUnitRow {
  /** `METRIC:unit`. */
  code: string;
  metric: string;
  unit: string;
  isDefault: boolean;
  version: string;
  exercises: number;
}

/** The fields a master row may carry; each master uses some of them. */
export interface MasterFields {
  name?: string;
  description?: string | null;
  displayOrder?: number;
  dimension?: string;
  bodyRegion?: string;
  muscleGroup?: string;
  category?: string;
  loadEntry?: string;
  tagGroup?: string;
  factorToCanonical?: string;
  isDefault?: boolean;
}

export interface MasterCreate extends MasterFields {
  code?: string;
  /** A metric unit only. */
  metric?: string;
  unit?: string;
}

export interface MasterUpdate extends MasterFields {
  version: string;
  active?: boolean;
}

const enc = encodeURIComponent;

/** `?a=1&b=x,y`, leaving out what is empty. */
function queryString(params: Record<string, string | number | string[] | undefined>): string {
  const parts = Object.entries(params).flatMap(([key, value]) => {
    if (value === undefined || value === '') return [];
    if (Array.isArray(value)) return value.length > 0 ? [`${key}=${enc(value.join(','))}`] : [];
    return [`${key}=${enc(String(value))}`];
  });
  return parts.length > 0 ? `?${parts.join('&')}` : '';
}

const BASE = '/exercise-library';

/**
 * The form's lists: every one, or only `masters`, so a sheet loads a column's
 * list when the column is used. `metricUnits` is empty unless `metric_units`
 * is named.
 */
export function getFormOptions(masters?: readonly string[]): Promise<FormOptions> {
  return cmsRequest('GET', `${BASE}/form-options${queryString({ masters: masters ? [...masters] : undefined })}`);
}

export function listExercises(query: ExerciseListQuery = {}): Promise<ExerciseListPage> {
  return cmsRequest('GET', `${BASE}/exercises${queryString({ ...query })}`);
}

/** Whether a code and a name are free; `currentCode` is the exercise being edited. */
export function checkIdentity(params: {
  code?: string;
  name?: string;
  currentCode?: string;
}): Promise<IdentityCheck> {
  return cmsRequest('GET', `${BASE}/exercises/check${queryString(params)}`);
}

/** Every error and warning a save of this form would give, without saving. */
export function validateExercise(form: ExerciseForm, currentCode?: string): Promise<ValidationReport> {
  return cmsRequest('POST', `${BASE}/exercises/validate${queryString({ currentCode })}`, form);
}

/** The rows of one sheet page, whole, in the order asked (at most 100 codes). */
export function getSheetRows(codes: readonly string[]): Promise<SheetRow[]> {
  return cmsRequest('GET', `${BASE}/exercises/forms${queryString({ codes: [...codes] })}`);
}

export function getExercise(code: string): Promise<StoredExercise> {
  return cmsRequest('GET', `${BASE}/exercises/${enc(code)}`);
}

/** A new exercise starts as a draft. */
export function createExercise(form: ExerciseForm): Promise<SavedExercise> {
  return cmsRequest('POST', `${BASE}/exercises`, form);
}

/** Saves the whole form from the version read; a new `exerciseCode` renames a draft. */
export function updateExercise(
  code: string,
  form: ExerciseForm,
  rowVersion: number,
): Promise<SavedExercise> {
  return cmsRequest('PUT', `${BASE}/exercises/${enc(code)}`, { ...form, rowVersion });
}

export function setExerciseStatus(
  code: string,
  status: ExerciseStatus,
  rowVersion: number,
): Promise<SavedExercise> {
  return cmsRequest('PATCH', `${BASE}/exercises/${enc(code)}/status`, { status, rowVersion });
}

/** The most exercises one publish-together takes. */
export const PUBLISH_TOGETHER_MAX = 50;

export interface PublishTogetherResult {
  published: SavedExercise[];
  /** Exercise code → why it was refused. Any refusal means nothing was published. */
  refused: Record<string, CmsFieldError[]>;
}

/**
 * Publishes drafts that list each other as substitutes in one go: one at a
 * time none could be published. All or none.
 */
export function publishTogether(codes: readonly string[]): Promise<PublishTogetherResult> {
  return cmsRequest('POST', `${BASE}/exercises/publish-together`, { codes });
}

/** Deletes a draft; anything once published is archived instead. */
export function deleteExercise(code: string, rowVersion: number): Promise<void> {
  return cmsRequest('DELETE', `${BASE}/exercises/${enc(code)}${queryString({ rowVersion })}`);
}

/** What happened to one workbook row; a saved row with `errors` saved, but its status change was refused. */
export interface ImportRowResult {
  tab: string;
  row: number;
  code: string;
  outcome: 'created' | 'updated' | 'unchanged' | 'failed';
  errors: CmsFieldError[];
}

export interface ImportResult {
  rows: ImportRowResult[];
  counts: { created: number; updated: number; unchanged: number; failed: number };
}

/** The workbook's master tabs (parents first) then exercises: good rows save, every row reports. */
export function importWorkbook(body: {
  masters: Array<{ master: string; rows: Array<Record<string, unknown> & { row: number }> }>;
  exercises: Array<{ row: number; status?: ExerciseStatus; form: ExerciseForm }>;
}): Promise<ImportResult> {
  return cmsRequest('POST', `${BASE}/import`, body);
}

export function listMasters(): Promise<MasterSummary[]> {
  return cmsRequest('GET', `${BASE}/masters`);
}

export function listMasterRows(
  master: string,
  includeRetired: boolean,
): Promise<MasterRow[] | MetricUnitRow[]> {
  const query = includeRetired ? '?includeRetired=true' : '';
  return cmsRequest('GET', `${BASE}/masters/${enc(master)}${query}`);
}

export function createMasterRow(master: string, row: MasterCreate): Promise<MasterRow | MetricUnitRow> {
  return cmsRequest('POST', `${BASE}/masters/${enc(master)}`, row);
}

export function updateMasterRow(
  master: string,
  code: string,
  changes: MasterUpdate,
): Promise<MasterRow | MetricUnitRow> {
  return cmsRequest('PATCH', `${BASE}/masters/${enc(master)}/${enc(code)}`, changes);
}

export function deleteMasterRow(master: string, code: string, version: string): Promise<void> {
  return cmsRequest('DELETE', `${BASE}/masters/${enc(master)}/${enc(code)}${queryString({ version })}`);
}

/** Whether a master list came back as metric-unit pairs. */
export function isMetricUnitRows(rows: MasterRow[] | MetricUnitRow[]): rows is MetricUnitRow[] {
  return rows.length > 0 && 'metric' in rows[0];
}
