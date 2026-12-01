/**
 * The Periodization CMS's pure logic: search-as-you-type over a master list,
 * the form's empty state, cleaning it into what the service takes, and
 * pinning the service's field errors on the inputs. No React, no requests.
 */
import type { CmsFieldError } from './cms-api';
import type {
  EquipmentGroup,
  ExerciseForm,
  FormOption,
  StoredExercise,
} from './exercise-library-api';

/** How many suggestions a search box shows at most. */
export const SUGGESTION_LIMIT = 10;

/** Codes are lowercase letters, digits and `_`, at most 80 characters. */
export const EXERCISE_CODE_MAX_LENGTH = 80;
const CODE_PATTERN = /^[a-z0-9_]+$/;

/** Lowercase, trimmed, single spaces: how typed text and names are compared. */
export function normalise(text: string): string {
  return text.trim().replace(/\s+/g, ' ').toLowerCase();
}

/**
 * The options matching what the expert typed, best first: a name with a word
 * starting with the text ("kn" → "Knee"), or a code starting with it, before
 * one that only contains it; ties keep the master's display order. Nothing
 * until the first letter, retired rows never, and `exclude` (already picked)
 * left out.
 */
export function searchOptions(
  options: readonly FormOption[],
  typed: string,
  exclude: readonly string[] = [],
  limit = SUGGESTION_LIMIT,
): FormOption[] {
  const query = normalise(typed);
  if (query === '') return [];
  const skip = new Set(exclude);
  const ranked: Array<{ option: FormOption; rank: number; order: number }> = [];
  options.forEach((option, order) => {
    if (!option.active || skip.has(option.code)) return;
    const rank = matchRank(option, query);
    if (rank !== null) ranked.push({ option, rank, order });
  });
  return ranked
    .sort((a, b) => a.rank - b.rank || a.order - b.order)
    .slice(0, limit)
    .map((r) => r.option);
}

/** 0 for a word start (name or code), 1 for anywhere, `null` for no match. */
function matchRank(option: FormOption, query: string): 0 | 1 | null {
  const name = normalise(option.name);
  const code = option.code.toLowerCase();
  if (name.startsWith(query) || name.includes(` ${query}`) || code.startsWith(query)) return 0;
  if (name.includes(query) || code.includes(query)) return 1;
  return null;
}

/** A code suggested from the name: `Dumbbell Goblet Squat` → `dumbbell_goblet_squat`. */
export function suggestCode(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, EXERCISE_CODE_MAX_LENGTH);
}

/** Whether a code is well formed, before asking the service if it is free. */
export function isWellFormedCode(code: string): boolean {
  return CODE_PATTERN.test(code) && code.length <= EXERCISE_CODE_MAX_LENGTH;
}

/** A new exercise: a code and a name are all a draft needs. */
export function emptyExercise(): ExerciseForm {
  return {
    exerciseCode: '',
    name: '',
    sessionParts: [],
    trainingFocus: null,
    otherTrainingFocus: [],
    movementPattern: null,
    otherMovementPatterns: [],
    complexity: null,
    movementType: null,
    bodyRegion: null,
    laterality: null,
    kineticChain: null,
    usesBodyweight: false,
    chains: [],
    nonNegotiable: false,
    primaryMetric: null,
    load: null,
    reps: null,
    time: null,
    timeUnit: null,
    distance: null,
    distanceUnit: null,
    primaryMuscles: [],
    secondaryMuscles: [],
    synergistMuscles: [],
    planes: [],
    contractions: [],
    equipment: [],
    substitutes: [],
    tempoTracking: null,
    tempoNote: null,
    rehabStage: null,
    goals: [],
    tags: [],
    coachingCue: null,
    notes: null,
  };
}

/** A stored exercise as the form edits it: every field present, no status or version. */
export function storedToForm(stored: StoredExercise): ExerciseForm {
  const fields: Partial<StoredExercise> = { ...stored };
  delete fields.status;
  delete fields.rowVersion;
  return { ...emptyExercise(), ...fields, exerciseCode: stored.exerciseCode, name: stored.name };
}

/**
 * The form as the service takes it: text trimmed (empty = none), equipment
 * groups without empty items, and empty groups dropped. Everything else is
 * sent as picked; the service is the one judge of what is valid.
 */
export function toPayload(form: ExerciseForm): ExerciseForm {
  const text = (value: string | null | undefined): string | null => {
    const trimmed = value?.trim() ?? '';
    return trimmed === '' ? null : trimmed;
  };
  return {
    ...form,
    exerciseCode: form.exerciseCode.trim(),
    name: form.name.trim().replace(/\s+/g, ' '),
    tempoNote: text(form.tempoNote),
    coachingCue: text(form.coachingCue),
    notes: text(form.notes),
    equipment: cleanEquipment(form.equipment ?? []),
  };
}

function cleanEquipment(groups: readonly EquipmentGroup[]): EquipmentGroup[] {
  return groups
    .map((g) => ({ items: g.items.filter((i) => i.code !== '') }))
    .filter((g) => g.items.length > 0);
}

/** The form field an error is about: `primaryMuscles[1]` → `primaryMuscles`. */
export function fieldRoot(field: string): string {
  const match = /^[A-Za-z]+/.exec(field);
  return match ? match[0] : '';
}

/**
 * Field errors grouped by the input that shows them. An error about the whole
 * form (field `''`) goes under `''`, for the banner at the top.
 */
export function errorsByField(errors: readonly CmsFieldError[]): Record<string, CmsFieldError[]> {
  const grouped: Record<string, CmsFieldError[]> = {};
  for (const error of errors) {
    const key = fieldRoot(error.field);
    (grouped[key] ??= []).push(error);
  }
  return grouped;
}

/** A list with `value` added at the end, or removed if already there. */
export function toggle(list: readonly string[], value: string): string[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

/** A list with the item at `index` moved one place up (-1) or down (+1). */
export function move<T>(list: readonly T[], index: number, by: -1 | 1): T[] {
  const target = index + by;
  if (target < 0 || target >= list.length) return [...list];
  const copy = [...list];
  [copy[index], copy[target]] = [copy[target], copy[index]];
  return copy;
}
