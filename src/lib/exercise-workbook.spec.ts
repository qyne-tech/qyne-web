import { describe, expect, it } from 'vitest';
import { emptyExercise } from './exercise-form';
import type { FormOptions, MasterRow, MasterSummary, SheetRow } from './exercise-library-api';
import {
  buildWorkbook,
  equipmentText,
  masterHeader,
  parseEquipment,
  parseWorkbook,
  snakeCase,
  splitList,
  toImportRequest,
  unreadableRows,
  withUnreadable,
  type ParseContext,
  type WorkbookCell,
} from './exercise-workbook';
import { SHEET_COLUMNS } from './exercise-sheet';

const option = (code: string, name: string) => ({ code, name, description: null, active: true, parents: {} });

const options: FormOptions = {
  masters: {
    muscles: [option('quadriceps', 'Quadriceps'), option('gluteus_maximus', 'Gluteus maximus')],
    units: [option('m', 'Metre'), option('s', 'Second')],
    equipment: [option('dumbbell', 'Dumbbell'), option('kettlebell', 'Kettlebell'), option('bench', 'Bench')],
    goals: [option('strength', 'Strength')],
    session_parts: [option('working', 'Working')],
    complexity_levels: [option('2', 'Moderate')],
  },
  metricUnits: [{ metric: 'DISTANCE', unit: 'm', isDefault: true }],
};

const summary = (name: string, fields: MasterSummary['columns']['fields'], code: string): MasterSummary => ({
  name,
  label: name,
  rows: 0,
  activeRows: 0,
  parentFields: fields.filter((f) => f.master).map((f) => f.field),
  extraFields: fields.filter((f) => !f.master).map((f) => f.field),
  protectedCodes: [],
  columns: { code, fields },
});

const muscles = summary('muscles', [{ field: 'muscleGroup', column: 'muscle_group_code', master: 'muscle_groups' }], 'muscle_code');
const groups = summary('muscle_groups', [{ field: 'bodyRegion', column: 'body_region_code', master: 'body_regions' }], 'muscle_group_code');
const pairs = summary(
  'metric_units',
  [
    { field: 'metric', column: 'metric_code', master: 'metrics' },
    { field: 'unit', column: 'unit_code', master: 'units' },
    { field: 'isDefault', column: 'is_default' },
  ],
  '',
);

const masterRow = (code: string, name: string, parents: MasterRow['parents'] = {}): MasterRow => ({
  code,
  name,
  description: null,
  displayOrder: 1,
  active: true,
  version: '1',
  parents,
  extras: {},
  protected: false,
  usage: { exercises: 0, publishedExercises: 0, children: 0, activeChildren: 0 },
});

const context: ParseContext = {
  masters: [muscles, groups, pairs],
  rows: {
    muscle_groups: [masterRow('thighs', 'Thighs')],
    body_regions: [masterRow('lower', 'Lower body')],
  },
  options,
  exercises: [{ exerciseCode: 'wall_sit', name: 'Wall Sit' }],
};

describe('building the workbook', () => {
  const exercise: SheetRow = {
    ...emptyExercise(),
    exerciseCode: 'goblet',
    name: 'Goblet Squat',
    status: 'published',
    rowVersion: 3,
    warnings: [],
    labels: {},
    primaryMuscles: ['quadriceps', 'gluteus_maximus'],
    complexity: 2,
    usesBodyweight: true,
    equipment: [{ items: [{ code: 'dumbbell', quantity: 2 }, { code: 'kettlebell' }] }, { items: [{ code: 'bench' }] }],
    substitutes: ['wall_sit'],
    distance: 'required',
    distanceUnit: 'm',
  };
  const tabs = buildWorkbook({
    exercises: [exercise],
    masters: [muscles, pairs],
    rows: {
      muscles: [masterRow('quadriceps', 'Quadriceps', { muscleGroup: { code: 'thighs', name: 'Thighs' } })],
      metric_units: [{ code: 'LOAD:kg', metric: 'LOAD', unit: 'kg', isDefault: true, version: '1', exercises: 0 }],
    },
    options,
  });

  it('has a README, the exercises tab, then a tab per master', () => {
    expect(tabs.map((t) => t.name)).toEqual(['README', 'exercises', 'muscles', 'metric_units']);
  });

  it('names exercise columns as the database does, with the status after the code', () => {
    const header = tabs[1].header;
    expect(header.slice(0, 4)).toEqual(['name', 'exercise_code', 'status', 'session_parts']);
    expect(header).toContain('primary_muscles');
    expect(header).toHaveLength(SHEET_COLUMNS.length + 1);
    expect(snakeCase('otherMovementPatterns')).toBe('other_movement_patterns');
  });

  it('writes names for lists, the grammar for equipment, booleans and numbers as such', () => {
    const [row] = tabs[1].rows;
    const cell = (column: string) => row[tabs[1].header.indexOf(column)];
    expect(cell('status')).toBe('published');
    expect(cell('primary_muscles')).toBe('Quadriceps, Gluteus maximus');
    expect(cell('equipment')).toBe('Dumbbell*2 | Kettlebell + Bench');
    expect(cell('uses_bodyweight')).toBe(true);
    expect(cell('complexity')).toBe(2);
    expect(cell('substitutes')).toBe('wall_sit');
    // A unit by its code: its label says "(default)", which would not read back.
    expect(cell('distance_unit')).toBe('m');
  });

  it('gives each master its own columns, no ids, parents by code', () => {
    expect(masterHeader(muscles)).toEqual([
      'muscle_code',
      'name',
      'description',
      'display_order',
      'is_active',
      'muscle_group_code',
    ]);
    expect(tabs[2].rows[0]).toEqual(['quadriceps', 'Quadriceps', null, 1, true, 'thighs']);
    expect(tabs[3].header).toEqual(['metric_code', 'unit_code', 'is_default']);
    expect(tabs[3].rows[0]).toEqual(['LOAD', 'kg', true]);
  });
});

describe('reading a workbook back', () => {
  const header = ['name', 'exercise_code', 'status', 'primary_muscles', 'equipment', 'complexity', 'uses_bodyweight', 'substitutes', 'goals', 'distance_unit'];
  const tabs: Array<{ sheet: string; data: WorkbookCell[][] }> = [
    { sheet: 'README', data: [['About'], ['anything']] },
    {
      sheet: 'muscle_groups',
      data: [
        ['muscle_group_code', 'name', 'body_region_code'],
        ['zz_calves', 'Calves', 'Lower Body'],
      ],
    },
    {
      sheet: 'muscles',
      data: [
        ['muscle_code', 'Name', 'is_active', 'muscle_group_code', 'colour'],
        ['soleus', 'Soleus', 'yes', 'zz_calves', 'red'],
        [null, null, null, null, null],
        ['old_one', 'Old One', false, 'Thighs', null],
        // A parent new in this same file, named by its name.
        ['gastrocnemius', 'Gastrocnemius', true, 'calves', null],
      ],
    },
    {
      sheet: 'exercises',
      data: [
        header,
        ['Calf Raise', 'calf_raise', 'Published', 'soleus, QUADRICEPS', 'Dumbbell*2 | kettlebell + Bench', 2, 'TRUE', 'Wall Sit, goblet', 'strength', 'Metre (default)'],
        [null, null, null, null, null, null, null, null, null, null],
        ['Mystery', 'mystery', 'live', 'Nope muscle', '', '', '', '', '', 'm'],
      ],
    },
    { sheet: 'Notes', data: [['x']] },
  ];
  const parsed = parseWorkbook(tabs, context);

  it('reads master tabs, names or codes, any case, and skips empty rows', () => {
    const [groupTab, muscleTab] = parsed.masters;
    expect(groupTab.rows).toEqual([{ row: 2, values: { code: 'zz_calves', name: 'Calves', bodyRegion: 'lower' }, errors: [] }]);
    expect(muscleTab.rows.map((r) => r.row)).toEqual([2, 4, 5]);
    expect(muscleTab.rows[2].values.muscleGroup).toBe('zz_calves');
    expect(muscleTab.rows[0].values).toEqual({ code: 'soleus', name: 'Soleus', active: true, muscleGroup: 'zz_calves' });
    expect(muscleTab.rows[1].values).toMatchObject({ active: false, muscleGroup: 'thighs' });
  });

  it('turns names into codes, rows new in the same file included, and keeps the Excel row', () => {
    const [calf, mystery] = parsed.exercises;
    expect(calf.row).toBe(2);
    expect(calf.status).toBe('published');
    expect(calf.form.primaryMuscles).toEqual(['soleus', 'quadriceps']);
    expect(calf.form.equipment).toEqual([
      { items: [{ code: 'dumbbell', quantity: 2 }, { code: 'kettlebell', quantity: 1 }] },
      { items: [{ code: 'bench', quantity: 1 }] },
    ]);
    expect(calf.form.complexity).toBe(2);
    expect(calf.form.usesBodyweight).toBe(true);
    expect(calf.form.substitutes).toEqual(['wall_sit', 'goblet']);
    expect(calf.form.distanceUnit).toBe('m');
    expect(mystery.form.distanceUnit).toBe('m');
    expect(mystery.row).toBe(4);
    // Unknown values stay as written: the service refuses them beside the cell.
    expect(mystery.form.primaryMuscles).toEqual(['Nope muscle']);
    expect(mystery.status).toBeUndefined();
  });

  it('holds back a row whose status is not one of the three', () => {
    const mystery = parsed.exercises[1];
    expect(mystery.errors).toEqual([
      { field: 'status', code: 'unreadable_cell', message: '“live” is not draft, published or archived.', level: 'error' },
    ]);
    expect(toImportRequest(parsed).exercises.map((e) => e.form.exerciseCode)).not.toContain(mystery.form.exerciseCode);
  });

  it('reports what it skipped: an unknown tab or column', () => {
    expect(parsed.problems.map((p) => p.message)).toEqual([
      'Column “colour” is not a muscles field; it was skipped.',
      '“Notes” is not the exercises tab or a master; it was skipped.',
    ]);
  });

  it('becomes the import route’s body, empty cells left alone', () => {
    const body = toImportRequest(parsed);
    expect(body.masters[1].rows[0]).toEqual({ row: 2, code: 'soleus', name: 'Soleus', active: true, muscleGroup: 'zz_calves' });
    expect(body.exercises[0]).toMatchObject({ row: 2, status: 'published', form: { exerciseCode: 'calf_raise' } });
  });
});

describe('the cell grammar', () => {
  it('reads a name with a comma in it as one value', () => {
    const known = [{ code: 'push_pull', name: 'Push, then pull' }, { code: 'squat', name: 'Squat' }];
    expect(splitList('Push, then pull, Squat', known)).toEqual(['Push, then pull', 'Squat']);
    expect(splitList('', known)).toEqual([]);
  });

  it('writes and reads equipment the same way', () => {
    const groups = [{ items: [{ code: 'dumbbell', quantity: 2 }, { code: 'kettlebell', quantity: 1 }] }];
    const known = options.masters.equipment;
    const text = equipmentText(groups, (c) => known.find((k) => k.code === c)?.name ?? c);
    expect(text).toBe('Dumbbell*2 | Kettlebell');
    expect(parseEquipment(text, known)).toEqual(groups);
    expect(parseEquipment('Dumbbell x3', known)).toEqual([{ items: [{ code: 'dumbbell', quantity: 3 }] }]);
    expect(parseEquipment('Dumbbell × 4', known)).toEqual([{ items: [{ code: 'dumbbell', quantity: 4 }] }]);
  });

  it('keeps an x or a digit that is part of a name', () => {
    const known = [{ code: 'matrix3', name: 'Matrix3' }, { code: 'box', name: 'Box' }];
    expect(parseEquipment('Matrix3 | Box', known)).toEqual([
      { items: [{ code: 'matrix3', quantity: 1 }, { code: 'box', quantity: 1 }] },
    ]);
    expect(parseEquipment('Boxx2', known)).toEqual([{ items: [{ code: 'Boxx2', quantity: 1 }] }]);
  });
});

describe('cells the service would refuse the whole file for', () => {
  const header = ['name', 'exercise_code', 'complexity', 'uses_bodyweight', 'notes', 'primary_muscles', 'name'];
  const long = 'a'.repeat(10_001);
  const many = Array.from({ length: 121 }, (_, i) => `m${i}`).join(', ');
  const parsed = parseWorkbook(
    [
      {
        sheet: 'muscles',
        data: [
          ['muscle_code', 'name', 'display_order', 'is_active', 'name'],
          ['ok_muscle', 'Fine', 3, true, 'Ignored'],
          ['bad_order', 'Bad order', 1.5, true, null],
          ['big_order', 'Big order', 40_000, true, null],
          ['bad_flag', 'Bad flag', 2, 'maybe', null],
          ['long_name', 'x'.repeat(1001), 2, true, null],
        ],
      },
      {
        sheet: 'exercises',
        data: [
          header,
          ['Good', 'good_one', 2, 'no', 'fine', 'Quadriceps', null],
          ['Half level', 'half', 2.5, null, null, null, null],
          ['Odd flag', 'odd_flag', null, 'sometimes', null, null, null],
          ['Long note', 'long_note', null, null, long, null, null],
          ['Many', 'many', null, null, null, many, null],
          ['Dated', 'dated', new Date('2026-01-02'), null, new Date('2026-01-02'), null, null],
        ],
      },
    ],
    context,
  );

  it('flags the cell on its row, and reads the rest of the file', () => {
    const muscleErrors = parsed.masters[0].rows.map((r) => [r.values.code, r.errors.map((e) => e.field)]);
    expect(muscleErrors).toEqual([
      ['ok_muscle', []],
      ['bad_order', ['displayOrder']],
      ['big_order', ['displayOrder']],
      ['bad_flag', ['active']],
      ['long_name', ['name']],
    ]);
    const exerciseErrors = parsed.exercises.map((e) => [e.form.exerciseCode, e.errors.map((x) => x.field)]);
    expect(exerciseErrors).toEqual([
      ['good_one', []],
      ['half', ['complexity']],
      ['odd_flag', ['usesBodyweight']],
      ['long_note', ['notes']],
      ['many', ['primaryMuscles']],
      ['dated', ['complexity']],
    ]);
    // A date in a text column reads as its day.
    expect(parsed.exercises[5].form.notes).toBe('2026-01-02');
    expect(parsed.exercises[0].form.usesBodyweight).toBe(false);
  });

  it('takes only the fixed logging values, by code or label, and names them when wrong', () => {
    const logging = parseWorkbook(
      [
        {
          sheet: 'exercises',
          data: [
            ['name', 'exercise_code', 'primary_metric', 'load', 'reps', 'time', 'distance'],
            ['Fine', 'fine', 'reps', 'Band level', 'Required', 'optional', null],
            ['Typos', 'typos', 'Weight', 'heavy', 'yes', 'always', 'Requird'],
          ],
        },
      ],
      context,
    );
    const [fine, typos] = logging.exercises;
    expect(fine.errors).toEqual([]);
    expect(fine.form).toMatchObject({ primaryMetric: 'REPS', load: 'band', reps: 'required', time: 'optional', distance: null });
    expect(typos.errors.map((e) => e.field)).toEqual(['primaryMetric', 'load', 'reps', 'time', 'distance']);
    expect(typos.errors[0].message).toBe('“Weight” is not one of: Load, Reps, Time, Distance.');
    expect(toImportRequest(logging).exercises.map((e) => e.form.exerciseCode)).toEqual(['fine']);
  });

  it('reads a column written twice only once, and says so', () => {
    expect(parsed.masters[0].rows[0].values.name).toBe('Fine');
    expect(parsed.problems.map((p) => p.message)).toEqual([
      'Column “name” appears twice; only the first was read.',
      'Column “name” appears twice; only the first was read.',
    ]);
  });

  it('sends only the good rows, and reports the others as not saved', () => {
    const body = toImportRequest(parsed);
    expect(body.masters[0].rows.map((r) => r.code)).toEqual(['ok_muscle']);
    expect(body.exercises.map((e) => e.form.exerciseCode)).toEqual(['good_one']);
    const held = unreadableRows(parsed);
    expect(held.map((r) => `${r.tab}:${r.row}:${r.code}`)).toEqual([
      'muscles:3:bad_order',
      'muscles:4:big_order',
      'muscles:5:bad_flag',
      'muscles:6:long_name',
      'exercises:3:half',
      'exercises:4:odd_flag',
      'exercises:5:long_note',
      'exercises:6:many',
      'exercises:7:dated',
    ]);
    const merged = withUnreadable(
      { rows: [{ tab: 'exercises', row: 2, code: 'good_one', outcome: 'created', errors: [] }], counts: { created: 1, updated: 0, unchanged: 0, failed: 0 } },
      parsed,
    );
    expect(merged.counts).toEqual({ created: 1, updated: 0, unchanged: 0, failed: 9 });
    expect(merged.rows).toHaveLength(10);
  });

  it('leaves out a master tab whose every row is held back', () => {
    const allBad = parseWorkbook([{ sheet: 'muscles', data: [['muscle_code', 'display_order'], ['a', -1]] }], context);
    expect(toImportRequest(allBad).masters).toEqual([]);
  });
});
