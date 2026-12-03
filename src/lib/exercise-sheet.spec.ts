import { describe, expect, it } from 'vitest';
import { columnGroups } from './data-grid';
import { emptyExercise } from './exercise-form';
import type { FormOptions } from './exercise-library-api';
import {
  clearedValue,
  columnMasters,
  columnOptions,
  formatCell,
  formatEquipment,
  labelOptions,
  moveSelection,
  publishGroup,
  SHEET_COLUMNS,
  type SheetColumn,
} from './exercise-sheet';

const option = (code: string, name: string) => ({ code, name, description: null, active: true, parents: {} });

const options: FormOptions = {
  masters: {
    muscles: [option('quadriceps', 'Quadriceps'), option('gluteus_maximus', 'Gluteus maximus')],
    equipment: [option('dumbbell', 'Dumbbell'), option('kettlebell', 'Kettlebell'), option('bench', 'Bench')],
    units: [option('s', 'Seconds'), option('min', 'Minutes')],
  },
  metricUnits: [
    { metric: 'TIME', unit: 's', isDefault: true },
    { metric: 'TIME', unit: 'min', isDefault: false },
    { metric: 'DISTANCE', unit: 'm', isDefault: true },
  ],
};

const column = (key: SheetColumn['key']) => {
  const found = SHEET_COLUMNS.find((c) => c.key === key);
  if (!found) throw new Error(key);
  return found;
};

describe('the columns', () => {
  it('cover every field of the form, once', () => {
    const keys = SHEET_COLUMNS.map((c) => c.key).sort();
    expect(keys).toEqual(Object.keys(emptyExercise()).sort());
  });

  it('group like the workbook, left to right', () => {
    expect(columnGroups(SHEET_COLUMNS).map((g) => g.group)).toEqual([
      'Exercise',
      'Where it goes',
      'Muscles',
      'Logging',
      'Equipment',
      'Goals and tags',
      'Substitutes',
      'Coaching',
    ]);
    expect(columnGroups(SHEET_COLUMNS).reduce((n, g) => n + g.span, 0)).toBe(SHEET_COLUMNS.length);
  });

  it('pick units from the metric’s allowed ones, the default marked', () => {
    expect(columnOptions(column('timeUnit'), options).map((o) => o.name)).toEqual([
      'Seconds (default)',
      'Minutes',
    ]);
  });
});

describe('cells', () => {
  const row = {
    ...emptyExercise(),
    name: 'Goblet Squat',
    primaryMuscles: ['quadriceps', 'gluteus_maximus'],
    primaryMetric: 'LOAD' as const,
    usesBodyweight: true,
    equipment: [{ items: [{ code: 'dumbbell', quantity: 2 }, { code: 'kettlebell' }] }, { items: [{ code: 'bench' }] }],
  };

  it('show names, not codes', () => {
    expect(formatCell(row, column('primaryMuscles'), options)).toBe('Quadriceps, Gluteus maximus');
    expect(formatCell(row, column('primaryMetric'), options)).toBe('Load');
    expect(formatCell(row, column('usesBodyweight'), options)).toBe('Yes');
    expect(formatCell(row, column('trainingFocus'), options)).toBe('');
  });

  it('show equipment as the workbook wrote it: + all needed, or alternatives', () => {
    expect(formatCell(row, column('equipment'), options)).toBe('Dumbbell ×2 or Kettlebell + Bench');
    expect(formatEquipment([], (c) => c)).toBe('');
  });

  it('show the row’s own names before any list is loaded, and codes only as a last resort', () => {
    const none: FormOptions = { masters: {}, metricUnits: [] };
    const labels = {
      muscles: { quadriceps: 'Quadriceps' },
      equipment: { dumbbell: 'Dumbbell', kettlebell: 'Kettlebell', bench: 'Bench' },
      units: { s: 'Seconds' },
    };
    expect(formatCell(row, column('primaryMuscles'), none, labels)).toBe('Quadriceps, gluteus_maximus');
    expect(formatCell(row, column('equipment'), none, labels)).toBe('Dumbbell ×2 or Kettlebell + Bench');
    expect(formatCell({ ...row, timeUnit: 's' }, column('timeUnit'), none, labels)).toBe('Seconds');
    // A loaded list wins over the row's names.
    expect(formatCell(row, column('primaryMuscles'), options, { muscles: { quadriceps: 'Old name' } })).toBe(
      'Quadriceps, Gluteus maximus',
    );
  });

  it('offer the row’s own names as options while the list loads', () => {
    expect(labelOptions(column('goals'), { goals: { strength: 'Strength' } })).toEqual([
      { code: 'strength', name: 'Strength', description: null, active: true, parents: {} },
    ]);
    expect(labelOptions(column('goals'))).toEqual([]);
  });

  it('know which lists a column needs, loaded when the column is first used', () => {
    expect(columnMasters(column('primaryMuscles'))).toEqual(['muscles']);
    expect(columnMasters(column('timeUnit'))).toEqual(['units', 'metric_units']);
    expect(columnMasters(column('name'))).toEqual([]);
    expect(columnMasters(column('load'))).toEqual([]);
    expect(columnMasters(column('substitutes'))).toEqual([]);
  });

  it('know what clearing a cell means', () => {
    expect(clearedValue(column('goals'))).toEqual([]);
    expect(clearedValue(column('usesBodyweight'))).toBe(false);
    expect(clearedValue(column('name'))).toBe('');
    expect(clearedValue(column('notes'))).toBeNull();
    expect(clearedValue(column('complexity'))).toBeNull();
  });
});

describe('moving the selection', () => {
  const size = { rows: 3, columns: 4 };

  it('moves one cell with the arrows, never past an edge', () => {
    expect(moveSelection({ row: 1, column: 1 }, 'ArrowRight', size)).toEqual({ row: 1, column: 2 });
    expect(moveSelection({ row: 0, column: 0 }, 'ArrowUp', size)).toEqual({ row: 0, column: 0 });
    expect(moveSelection({ row: 2, column: 3 }, 'ArrowRight', size)).toEqual({ row: 2, column: 3 });
  });

  it('goes down on Enter and up on Shift+Enter', () => {
    expect(moveSelection({ row: 0, column: 2 }, 'Enter', size)).toEqual({ row: 1, column: 2 });
    expect(moveSelection({ row: 1, column: 2 }, 'ShiftEnter', size)).toEqual({ row: 0, column: 2 });
  });

  it('tabs right and wraps to the next row, Shift+Tab back', () => {
    expect(moveSelection({ row: 0, column: 3 }, 'Tab', size)).toEqual({ row: 1, column: 0 });
    expect(moveSelection({ row: 1, column: 0 }, 'ShiftTab', size)).toEqual({ row: 0, column: 3 });
    expect(moveSelection({ row: 2, column: 3 }, 'Tab', size)).toEqual({ row: 2, column: 3 });
  });
});

describe('publishing with its substitutes', () => {
  const draft = (field: string) => ({ field, code: 'substitute_not_published', message: 'x', level: 'error' as const });

  it('offers the exercise and the draft substitutes when nothing else blocks', () => {
    expect(publishGroup('a', ['b', 'c', 'd'], [draft('substitutes[0]'), draft('substitutes[2]')])).toEqual(['a', 'b', 'd']);
  });

  it('offers nothing when anything else is missing too, or nothing was refused', () => {
    const missing = { field: 'goals', code: 'required_to_publish', message: 'x', level: 'error' as const };
    expect(publishGroup('a', ['b'], [draft('substitutes[0]'), missing])).toBeUndefined();
    expect(publishGroup('a', ['b'], [])).toBeUndefined();
    expect(publishGroup('a', [], [draft('substitutes[3]')])).toBeUndefined();
  });

  it('ignores warnings', () => {
    const warning = { field: 'tags', code: 'retired_code', message: 'x', level: 'warning' as const };
    expect(publishGroup('a', ['b'], [draft('substitutes[0]'), warning])).toEqual(['a', 'b']);
  });
});
