/**
 * The exercise sheet's model: one row per exercise, one column per form
 * field, grouped like the expert's workbook. What each cell shows, what
 * clearing it means, and how the selection moves. Pure: no React, no requests.
 */
import {
  LOAD_MODES,
  METRIC_REQUIREMENTS,
  PRIMARY_METRICS,
  type EquipmentGroup,
  type ExerciseForm,
  type FormOption,
  type FormOptions,
  type SheetLabels,
} from './exercise-library-api';
import type { CmsFieldError } from './cms-api';
import { METRIC_UNITS } from './cms-query';

/** How a column's cell is shown and edited. */
export type CellKind =
  /** Free text, typed in the cell. */
  | 'text'
  /** The exercise code: typed, fixed once published. */
  | 'code'
  /** One value from a long master list, searched as you type. */
  | 'search-one'
  /** Several values from a long master list, searched as you type. */
  | 'search-many'
  /** One value from a short master list. */
  | 'pick-one'
  /** Several values from a short master list, as toggles. */
  | 'pick-many'
  /** One value from a list the service fixes (metrics, how a metric is logged). */
  | 'fixed'
  /** A 1-5 or 1-3 value from a master list. */
  | 'level'
  /** The unit a metric is logged in. */
  | 'unit'
  /** Yes or no. */
  | 'yes-no'
  /** Groups of equipment items. */
  | 'equipment'
  /** Other exercises, best first. */
  | 'substitutes';

export interface SheetColumn {
  key: keyof ExerciseForm;
  label: string;
  group: string;
  kind: CellKind;
  /** Width in px. */
  width: number;
  /** The master the values come from. */
  master?: string;
  /** The values of a `fixed` column. */
  values?: readonly string[];
  /** The metric a `unit` column belongs to. */
  metric?: 'TIME' | 'DISTANCE';
  /** Needed to publish: an empty cell on a draft is flagged. */
  isRequired?: boolean;
}

/** Labels for the values the service fixes. */
export const FIXED_LABELS: Record<string, string> = {
  required: 'Required',
  optional: 'Optional',
  band: 'Band level',
  assistance: 'Assistance',
  LOAD: 'Load',
  REPS: 'Reps',
  TIME: 'Time',
  DISTANCE: 'Distance',
};

/** Every column, left to right, in the workbook's groups. */
export const SHEET_COLUMNS: readonly SheetColumn[] = [
  { key: 'name', label: 'Name', group: 'Exercise', kind: 'text', width: 240, isRequired: true },
  { key: 'exerciseCode', label: 'Code', group: 'Exercise', kind: 'code', width: 200, isRequired: true },
  { key: 'sessionParts', label: 'Session parts', group: 'Where it goes', kind: 'pick-many', master: 'session_parts', width: 170, isRequired: true },
  { key: 'trainingFocus', label: 'Main focus', group: 'Where it goes', kind: 'search-one', master: 'training_focus', width: 200, isRequired: true },
  { key: 'otherTrainingFocus', label: 'Other focus', group: 'Where it goes', kind: 'search-many', master: 'training_focus', width: 200 },
  { key: 'movementPattern', label: 'Main pattern', group: 'Where it goes', kind: 'search-one', master: 'movement_patterns', width: 150, isRequired: true },
  { key: 'otherMovementPatterns', label: 'Other patterns', group: 'Where it goes', kind: 'search-many', master: 'movement_patterns', width: 160 },
  { key: 'complexity', label: 'Complexity', group: 'Where it goes', kind: 'level', master: 'complexity_levels', width: 110, isRequired: true },
  { key: 'movementType', label: 'Movement type', group: 'Where it goes', kind: 'pick-one', master: 'movement_types', width: 130, isRequired: true },
  { key: 'bodyRegion', label: 'Body region', group: 'Where it goes', kind: 'pick-one', master: 'body_regions', width: 120, isRequired: true },
  { key: 'laterality', label: 'Laterality', group: 'Where it goes', kind: 'pick-one', master: 'lateralities', width: 120, isRequired: true },
  { key: 'kineticChain', label: 'Kinetic chain', group: 'Where it goes', kind: 'pick-one', master: 'kinetic_chains', width: 120, isRequired: true },
  { key: 'planes', label: 'Planes', group: 'Where it goes', kind: 'pick-many', master: 'planes', width: 170, isRequired: true },
  { key: 'contractions', label: 'Contractions', group: 'Where it goes', kind: 'pick-many', master: 'contraction_types', width: 190, isRequired: true },
  { key: 'chains', label: 'Chains', group: 'Where it goes', kind: 'pick-many', master: 'chains', width: 150 },
  { key: 'rehabStage', label: 'Rehab stage', group: 'Where it goes', kind: 'level', master: 'rehab_stages', width: 120 },
  { key: 'primaryMuscles', label: 'Primary', group: 'Muscles', kind: 'search-many', master: 'muscles', width: 220, isRequired: true },
  { key: 'secondaryMuscles', label: 'Secondary', group: 'Muscles', kind: 'search-many', master: 'muscles', width: 200 },
  { key: 'synergistMuscles', label: 'Synergists', group: 'Muscles', kind: 'search-many', master: 'muscles', width: 200 },
  { key: 'primaryMetric', label: 'Progress on', group: 'Logging', kind: 'fixed', values: PRIMARY_METRICS, width: 120, isRequired: true },
  { key: 'load', label: 'Weight', group: 'Logging', kind: 'fixed', values: LOAD_MODES, width: 120 },
  { key: 'reps', label: 'Reps', group: 'Logging', kind: 'fixed', values: METRIC_REQUIREMENTS, width: 100 },
  { key: 'time', label: 'Time', group: 'Logging', kind: 'fixed', values: METRIC_REQUIREMENTS, width: 100 },
  { key: 'timeUnit', label: 'Time unit', group: 'Logging', kind: 'unit', metric: 'TIME', width: 100 },
  { key: 'distance', label: 'Distance', group: 'Logging', kind: 'fixed', values: METRIC_REQUIREMENTS, width: 100 },
  { key: 'distanceUnit', label: 'Distance unit', group: 'Logging', kind: 'unit', metric: 'DISTANCE', width: 110 },
  { key: 'usesBodyweight', label: 'Body weight', group: 'Logging', kind: 'yes-no', width: 100 },
  { key: 'tempoTracking', label: 'Tempo', group: 'Logging', kind: 'pick-one', master: 'tempo_tracking_modes', width: 120, isRequired: true },
  { key: 'tempoNote', label: 'Tempo note', group: 'Logging', kind: 'text', width: 160 },
  { key: 'equipment', label: 'Equipment', group: 'Equipment', kind: 'equipment', master: 'equipment', width: 260 },
  { key: 'goals', label: 'Goals', group: 'Goals and tags', kind: 'search-many', master: 'goals', width: 200, isRequired: true },
  { key: 'tags', label: 'Tags', group: 'Goals and tags', kind: 'search-many', master: 'tags', width: 200 },
  { key: 'substitutes', label: 'Substitutes', group: 'Substitutes', kind: 'substitutes', width: 240 },
  { key: 'coachingCue', label: 'Coaching cue', group: 'Coaching', kind: 'text', width: 260 },
  { key: 'notes', label: 'Notes', group: 'Coaching', kind: 'text', width: 220 },
  { key: 'nonNegotiable', label: 'Non-negotiable', group: 'Coaching', kind: 'yes-no', width: 120 },
];

/** The columns that stay in view while the sheet scrolls sideways. */
export const FROZEN_COLUMNS = 2;

/** The options a column picks from. */
export function columnOptions(column: SheetColumn, options: FormOptions): FormOption[] {
  if (column.values) return column.values.map((v) => fixedOption(v));
  if (column.kind === 'unit') {
    const names = new Map((options.masters.units ?? []).map((u) => [u.code, u.name]));
    return options.metricUnits
      .filter((mu) => mu.metric === column.metric)
      .map((mu) => fixedOption(mu.unit, `${names.get(mu.unit) ?? mu.unit}${mu.isDefault ? ' (default)' : ''}`));
  }
  return column.master ? (options.masters[column.master] ?? []) : [];
}

function fixedOption(code: string, name = FIXED_LABELS[code] ?? code): FormOption {
  return { code, name, description: null, active: true, parents: {} };
}

/**
 * The lists a column's cells read, loaded when the column is first used:
 * none for typed text, the values the service fixes, or substitutes.
 */
export function columnMasters(column: SheetColumn): string[] {
  if (column.kind === 'unit') return ['units', METRIC_UNITS];
  return column.master ? [column.master] : [];
}

/**
 * The row's own names for a column's codes, as options: what a search cell
 * offers while the column's list is still loading, so the values already
 * picked read as names and typing can start at once.
 */
export function labelOptions(column: SheetColumn, labels: SheetLabels = {}): FormOption[] {
  const known = labels[column.kind === 'unit' ? 'units' : (column.master ?? '')] ?? {};
  return Object.entries(known).map(([code, name]) => ({ code, name, description: null, active: true, parents: {} }));
}

/**
 * A cell's text, as the sheet shows it: names, not codes. A name comes from
 * the column's list once it is loaded, before that from the names the row
 * came with (`labels`), and the code itself only when neither knows it.
 */
export function formatCell(
  row: ExerciseForm,
  column: SheetColumn,
  options: FormOptions,
  labels: SheetLabels = {},
): string {
  const value = row[column.key];
  if (value === null || value === undefined) return '';
  const names = new Map(columnOptions(column, options).map((o) => [o.code, o.name]));
  const known = labels[column.kind === 'unit' ? 'units' : (column.master ?? '')] ?? {};
  const name = (code: string) => names.get(code) ?? known[code] ?? code;
  switch (column.kind) {
    case 'yes-no':
      return value === true ? 'Yes' : '';
    case 'equipment':
      return formatEquipment(value as EquipmentGroup[], name);
    case 'search-many':
    case 'pick-many':
    case 'substitutes':
      return (value as string[]).map(name).join(', ');
    default:
      return name(String(value));
  }
}

/** `Dumbbell ×2 or Kettlebell + Bench`: groups are all needed, items in one are alternatives. */
export function formatEquipment(groups: readonly EquipmentGroup[], name: (code: string) => string): string {
  return groups
    .map((g) =>
      g.items.map((i) => `${name(i.code)}${(i.quantity ?? 1) > 1 ? ` ×${i.quantity}` : ''}`).join(' or '),
    )
    .filter((text) => text !== '')
    .join(' + ');
}

/** What a cleared cell holds: Delete on a selected cell, as in a spreadsheet. */
export function clearedValue(column: SheetColumn): ExerciseForm[keyof ExerciseForm] {
  switch (column.kind) {
    case 'search-many':
    case 'pick-many':
    case 'substitutes':
    case 'equipment':
      return [];
    case 'yes-no':
      return false;
    case 'text':
    case 'code':
      return column.isRequired ? '' : null;
    default:
      return null;
  }
}

/** A selected cell: its row and column index. */
export interface CellPosition {
  row: number;
  column: number;
}

/** Keys that move the selection, as in a spreadsheet. */
export type MoveKey = 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight' | 'Tab' | 'ShiftTab' | 'Enter' | 'ShiftEnter';

/**
 * Where the selection goes from `at`: arrows one cell, Tab right (wrapping to
 * the next row), Enter down. Never past the sheet's edges.
 */
export function moveSelection(
  at: CellPosition,
  key: MoveKey,
  size: { rows: number; columns: number },
): CellPosition {
  const clampRow = (row: number) => Math.min(Math.max(row, 0), Math.max(size.rows - 1, 0));
  const clampColumn = (column: number) => Math.min(Math.max(column, 0), size.columns - 1);
  switch (key) {
    case 'ArrowUp':
    case 'ShiftEnter':
      return { row: clampRow(at.row - 1), column: at.column };
    case 'ArrowDown':
    case 'Enter':
      return { row: clampRow(at.row + 1), column: at.column };
    case 'ArrowLeft':
      return { row: at.row, column: clampColumn(at.column - 1) };
    case 'ArrowRight':
      return { row: at.row, column: clampColumn(at.column + 1) };
    case 'Tab':
      if (at.column < size.columns - 1) return { row: at.row, column: at.column + 1 };
      return at.row < size.rows - 1 ? { row: at.row + 1, column: 0 } : at;
    case 'ShiftTab':
      if (at.column > 0) return { row: at.row, column: at.column - 1 };
      return at.row > 0 ? { row: at.row - 1, column: size.columns - 1 } : at;
  }
}

/**
 * When a publish was refused only because substitutes are not published, the
 * exercise and those substitutes, to publish together: the way out when they
 * list each other. `undefined` when anything else was refused too.
 */
export function publishGroup(
  code: string,
  substitutes: readonly string[],
  errors: readonly CmsFieldError[],
): string[] | undefined {
  const blocking = errors.filter((e) => e.level === 'error');
  if (blocking.length === 0 || blocking.some((e) => e.code !== 'substitute_not_published')) return undefined;
  const codes = blocking.map((e) => {
    const at = /^substitutes\[(\d+)\]$/.exec(e.field);
    return at ? substitutes[Number(at[1])] : undefined;
  });
  if (codes.some((c) => c === undefined)) return undefined;
  return [...new Set([code, ...(codes as string[])])];
}
