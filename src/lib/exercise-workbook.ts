/**
 * The expert's workbook: the exercise library as one Excel file, shaped like
 * the database. A README tab, the `exercises` tab (the expert form, one row
 * per exercise, the same columns as the CMS sheet), and one tab per master
 * with the master's own columns. Ids, timestamps and row versions are left
 * out: the database fills them in, and the code is the key everywhere.
 *
 * `buildWorkbook` turns the library into tabs; `parseWorkbook` reads a file
 * back into what the import route takes. Pure: no React, no requests, no file
 * format (the page reads and writes the .xlsx).
 */
import type { CmsFieldError } from './cms-api';
import { emptyExercise, normalise } from './exercise-form';
import type {
  EquipmentGroup,
  ExerciseForm,
  ExerciseStatus,
  FormOptions,
  ImportResult,
  ImportRowResult,
  MasterRow,
  MasterSummary,
  MetricUnitRow,
  SheetRow,
} from './exercise-library-api';
import { columnOptions, FIXED_LABELS, SHEET_COLUMNS, type SheetColumn } from './exercise-sheet';
import type { MasterValues } from './master-sheet';

/** A cell as read from or written to a workbook. */
export type WorkbookCell = string | number | boolean | Date | null;

/** One tab: its name, its header row, its rows and column widths (characters). */
export interface WorkbookTab {
  name: string;
  header: string[];
  rows: WorkbookCell[][];
  widths: number[];
}

/** The exercises tab's name, and the README's. */
export const EXERCISES_TAB = 'exercises';
export const README_TAB = 'README';

const STATUS_COLUMN = 'status';
const EXERCISE_STATUSES: readonly ExerciseStatus[] = ['draft', 'published', 'archived'];

/** `primaryMuscles` → `primary_muscles`: the workbook's column names, as the database writes them. */
export function snakeCase(key: string): string {
  return key.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
}

/** A typed header, compared loosely: `Primary Muscles` reads as `primary_muscles`. */
function headerKey(header: unknown): string {
  return normalise(String(header ?? '')).replace(/[\s-]+/g, '_');
}

/** Every row of every master, by master name, as the workbook and its lookups need them. */
export type MasterRowsByName = Record<string, MasterRow[] | MetricUnitRow[]>;

// ---------------------------------------------------------------- building

/** The library as workbook tabs: README, exercises, then every master. */
export function buildWorkbook(input: {
  exercises: readonly SheetRow[];
  masters: readonly MasterSummary[];
  rows: MasterRowsByName;
  options: FormOptions;
}): WorkbookTab[] {
  return [
    readmeTab(input.masters),
    exercisesTab(input.exercises, input.options),
    ...input.masters.map((m) => masterTab(m, input.rows[m.name] ?? [])),
  ];
}

function exercisesTab(exercises: readonly SheetRow[], options: FormOptions): WorkbookTab {
  const header = [
    snakeCase(SHEET_COLUMNS[0].key),
    snakeCase(SHEET_COLUMNS[1].key),
    STATUS_COLUMN,
    ...SHEET_COLUMNS.slice(2).map((c) => snakeCase(c.key)),
  ];
  const rows = exercises.map((e) => {
    const cells = SHEET_COLUMNS.map((c) => exportCell(e, c, options));
    return [cells[0], cells[1], e.status, ...cells.slice(2)];
  });
  return {
    name: EXERCISES_TAB,
    header,
    rows,
    widths: [30, 28, 12, ...SHEET_COLUMNS.slice(2).map((c) => Math.round(c.width / 7))],
  };
}

/** One exercise cell: names for master values, the workbook grammar for equipment. */
function exportCell(row: ExerciseForm, column: SheetColumn, options: FormOptions): WorkbookCell {
  const value = row[column.key];
  if (value === null || value === undefined) return null;
  const names = new Map(columnOptions(column, options).map((o) => [o.code, o.name]));
  const name = (code: string) => names.get(code) ?? code;
  switch (column.kind) {
    case 'yes-no':
      return value === true;
    case 'level':
      return Number(value);
    // A unit by its code (`m`, `s`): its label carries "(default)".
    case 'unit':
    case 'fixed':
    case 'code':
    case 'text':
      return String(value);
    case 'equipment':
      return equipmentText(value as EquipmentGroup[], name);
    case 'substitutes':
      return (value as string[]).join(', ');
    case 'search-many':
    case 'pick-many':
      return (value as string[]).map(name).join(', ');
    default:
      return name(String(value));
  }
}

/** `Dumbbell*2 | Kettlebell + Bench`: `+` all needed, `|` either, `*2` how many. */
export function equipmentText(groups: readonly EquipmentGroup[], name: (code: string) => string): string {
  return groups
    .map((g) =>
      g.items.map((i) => `${name(i.code)}${(i.quantity ?? 1) > 1 ? `*${i.quantity}` : ''}`).join(' | '),
    )
    .filter((text) => text !== '')
    .join(' + ');
}

/** A master's columns: its code, name, description, order, active, then its own fields. */
export function masterHeader(master: MasterSummary): string[] {
  if (master.name === 'metric_units') return master.columns.fields.map((f) => f.column);
  return [
    master.columns.code,
    'name',
    'description',
    'display_order',
    'is_active',
    ...master.columns.fields.map((f) => f.column),
  ];
}

function masterTab(master: MasterSummary, rows: MasterRow[] | MetricUnitRow[]): WorkbookTab {
  const header = masterHeader(master);
  const data = (rows as Array<MasterRow | MetricUnitRow>).map((row): WorkbookCell[] => {
    if ('metric' in row) return [row.metric, row.unit, row.isDefault];
    return [
      row.code,
      row.name,
      row.description,
      row.displayOrder,
      row.active,
      ...master.columns.fields.map((f) =>
        f.master ? (row.parents[f.field]?.code ?? null) : (row.extras[f.field] ?? null),
      ),
    ];
  });
  return { name: master.name, header, rows: data, widths: header.map((h) => (h === 'description' ? 50 : 24)) };
}

function readmeTab(masters: readonly MasterSummary[]): WorkbookTab {
  const lines = [
    'QYNE exercise library: the expert form and every list behind it.',
    '',
    'exercises: one row per exercise. The code is the key: a new code adds an exercise, a known one updates it.',
    'Master tabs (muscles, equipment, goals, ...): one row per entry. The first column is its code; parents are named by their code.',
    '',
    'How to write a cell:',
    '  Several values: separate them with commas. Names or codes both work, in any case: "Gluteus maximus, Quadriceps".',
    '  Equipment: "+" = all of these are needed, "|" = any one of these, "*2" = how many. Example: "Dumbbell*2 | Kettlebell + Bench".',
    '  Yes/no columns: TRUE or FALSE (yes/no also work).',
    '  status: draft, published or archived. A published exercise must be complete; nothing goes back to draft.',
    '  is_active FALSE retires a master row: it is no longer offered, and exercises that hold it keep it.',
    '',
    'Importing never deletes: a row missing from the file is left as it is. Rows that cannot be saved are shown in the CMS, red, with their row number here.',
    'Codes never change once saved: lowercase letters, digits and _ (capitals for metrics).',
    '',
    `Tabs: ${[EXERCISES_TAB, ...masters.map((m) => m.name)].join(', ')}`,
  ];
  return { name: README_TAB, header: ['About this workbook'], rows: lines.map((l) => [l]), widths: [140] };
}

// ---------------------------------------------------------------- parsing

/** One master tab as read: each row's values, by field, with its Excel row. */
export interface ParsedMasterTab {
  master: string;
  /** `errors`: cells this read could not take; such a row is not sent. */
  rows: Array<{ row: number; values: MasterValues; errors: CmsFieldError[] }>;
}

export interface ParsedExerciseRow {
  row: number;
  status?: ExerciseStatus;
  form: ExerciseForm;
  /** Cells this read could not take; such a row is not sent. */
  errors: CmsFieldError[];
}

/**
 * The service's limits on one cell: text in an exercise field, a master's
 * name or description, values in one list, a display order. Past them it
 * refuses the whole request, so a row holding one is stopped here instead and
 * the rest of the file still imports.
 */
const EXERCISE_TEXT_LIMIT = 10_000;
const MASTER_TEXT_LIMIT = 1_000;
const LIST_LIMIT = 120;
const DISPLAY_ORDER_MAX = 32_767;

function cellError(field: string, message: string): CmsFieldError {
  return { field, code: 'unreadable_cell', message, level: 'error' };
}

/** A cell as text; a date typed into a text column reads as its day. */
function cellText(cell: WorkbookCell | undefined): string {
  if (cell instanceof Date) return Number.isNaN(cell.getTime()) ? '' : cell.toISOString().slice(0, 10);
  return isBlank(cell) ? '' : String(cell).trim();
}

/** Something about the file itself, not one value: a tab or a column the import skipped. */
export interface WorkbookProblem {
  tab: string;
  row?: number;
  message: string;
}

export interface ParsedWorkbook {
  masters: ParsedMasterTab[];
  exercises: ParsedExerciseRow[];
  problems: WorkbookProblem[];
}

/** What a read needs to turn names into codes: the library as it stands. */
export interface ParseContext {
  masters: readonly MasterSummary[];
  rows: MasterRowsByName;
  options: FormOptions;
  /** Every exercise's code and name, for substitutes written by name. */
  exercises: ReadonlyArray<{ exerciseCode: string; name: string }>;
}

/**
 * The workbook's tabs read back. A value written as a name becomes its code
 * (rows added in the same file count); a value that matches nothing is kept
 * as written, so the service refuses it beside the cell instead of it being
 * dropped here. Empty rows are skipped.
 */
export function parseWorkbook(
  tabs: ReadonlyArray<{ sheet: string; data: WorkbookCell[][] }>,
  context: ParseContext,
): ParsedWorkbook {
  const problems: WorkbookProblem[] = [];
  const masterByName = new Map(context.masters.map((m) => [m.name, m]));
  const masterTabs: ParsedMasterTab[] = [];
  let exerciseTab: { sheet: string; data: WorkbookCell[][] } | undefined;
  // A parent can be a row added in the same file, named by its code or name.
  const known = knownRows(tabs, masterByName, context.rows);

  for (const tab of tabs) {
    const name = headerKey(tab.sheet);
    if (name === headerKey(README_TAB)) continue;
    if (name === EXERCISES_TAB) {
      exerciseTab = tab;
      continue;
    }
    const master = masterByName.get(name);
    if (!master) {
      problems.push({ tab: tab.sheet, message: `“${tab.sheet}” is not the exercises tab or a master; it was skipped.` });
      continue;
    }
    masterTabs.push(parseMasterTab(master, tab.data, known, problems));
  }

  // Names of rows added in this file count when exercises name them.
  const lookup = buildLookup(context, masterTabs);
  const exercises = exerciseTab ? parseExerciseTab(exerciseTab.data, lookup, context, problems) : [];
  return { masters: masterTabs, exercises, problems };
}

/** Every master's codes and names: the library's rows, then the file's own. */
function knownRows(
  tabs: ReadonlyArray<{ sheet: string; data: WorkbookCell[][] }>,
  masterByName: ReadonlyMap<string, MasterSummary>,
  rows: MasterRowsByName,
): Map<string, Array<{ code: string; name: string }>> {
  const known = new Map<string, Array<{ code: string; name: string }>>();
  for (const [master, list] of Object.entries(rows)) {
    known.set(
      master,
      (list as Array<MasterRow | MetricUnitRow>).flatMap((r) => ('metric' in r ? [] : [{ code: r.code, name: r.name }])),
    );
  }
  for (const tab of tabs) {
    const master = masterByName.get(headerKey(tab.sheet));
    if (!master || master.name === 'metric_units') continue;
    const [header = [], ...body] = tab.data;
    const keys = header.map(headerKey);
    const codeAt = keys.findIndex((k) => k === master.columns.code || k === 'code');
    const nameAt = keys.indexOf('name');
    if (codeAt < 0) continue;
    const list = known.get(master.name) ?? [];
    for (const cells of body) {
      const code = cells[codeAt];
      if (isBlank(code)) continue;
      list.push({ code: String(code).trim(), name: String(cells[nameAt] ?? code).trim() });
    }
    known.set(master.name, list);
  }
  return known;
}

function parseMasterTab(
  master: MasterSummary,
  data: WorkbookCell[][],
  known: ReadonlyMap<string, Array<{ code: string; name: string }>>,
  problems: WorkbookProblem[],
): ParsedMasterTab {
  const [header = [], ...body] = data;
  const fields = new Map<string, string>();
  const isPairs = master.name === 'metric_units';
  if (!isPairs) {
    fields.set(master.columns.code, 'code');
    fields.set('code', 'code');
    fields.set('name', 'name');
    fields.set('description', 'description');
    fields.set('display_order', 'displayOrder');
    fields.set('is_active', 'active');
    fields.set('active', 'active');
  }
  for (const f of master.columns.fields) fields.set(f.column, f.field);
  const columnFields = header.map((h) => fields.get(headerKey(h)));
  header.forEach((h, i) => {
    if (h !== null && h !== '' && !columnFields[i]) {
      problems.push({ tab: master.name, message: `Column “${String(h)}” is not a ${master.label} field; it was skipped.` });
    } else if (columnFields[i] && columnFields.indexOf(columnFields[i]) < i) {
      problems.push({ tab: master.name, message: `Column “${String(h)}” appears twice; only the first was read.` });
      columnFields[i] = undefined;
    }
  });
  const parentOf = new Map(master.columns.fields.filter((f) => f.master).map((f) => [f.field, f.master ?? '']));

  const rows: ParsedMasterTab['rows'] = [];
  body.forEach((cells, i) => {
    if (cells.every(isBlank)) return;
    const values: MasterValues = {};
    const errors: CmsFieldError[] = [];
    columnFields.forEach((field, c) => {
      if (!field) return;
      const cell = cells[c] ?? null;
      if (field === 'active' || field === 'isDefault') {
        const flag = toBoolean(cell);
        if (flag !== undefined) values[field] = flag;
        else if (!isBlank(cell)) errors.push(cellError(field, `“${cellText(cell)}” is not TRUE or FALSE.`));
      } else if (field === 'displayOrder') {
        const order = isBlank(cell) ? null : Number(cell);
        if (order === null || (Number.isInteger(order) && order >= 0 && order <= DISPLAY_ORDER_MAX)) {
          values.displayOrder = order;
        } else {
          errors.push(cellError(field, `The order must be a whole number from 0 to ${DISPLAY_ORDER_MAX}.`));
        }
      } else {
        const text = cellText(cell);
        if (text.length > MASTER_TEXT_LIMIT) errors.push(cellError(field, `At most ${MASTER_TEXT_LIMIT} characters.`));
        const parent = parentOf.get(field);
        values[field] = text === '' ? null : parent ? matchCode(known.get(parent) ?? [], text) : text;
      }
    });
    rows.push({ row: i + 2, values, errors });
  });
  return { master: master.name, rows };
}

/** For each master, its rows' codes and names, the file's new rows included. */
type Lookup = Map<string, Array<{ code: string; name: string }>>;

function buildLookup(context: ParseContext, tabs: readonly ParsedMasterTab[]): Lookup {
  const lookup: Lookup = new Map();
  for (const [master, options] of Object.entries(context.options.masters)) {
    lookup.set(master, options.map((o) => ({ code: o.code, name: o.name })));
  }
  for (const tab of tabs) {
    const list = lookup.get(tab.master) ?? [];
    for (const r of tab.rows) {
      const code = r.values.code;
      if (typeof code === 'string' && !list.some((x) => x.code === code)) {
        list.push({ code, name: typeof r.values.name === 'string' ? r.values.name : code });
      }
    }
    lookup.set(tab.master, list);
  }
  return lookup;
}

function parseExerciseTab(
  data: WorkbookCell[][],
  lookup: Lookup,
  context: ParseContext,
  problems: WorkbookProblem[],
): ParsedExerciseRow[] {
  const [header = [], ...body] = data;
  const byHeader = new Map(SHEET_COLUMNS.map((c) => [snakeCase(c.key), c]));
  const columns = header.map((h) => {
    const key = headerKey(h);
    return key === STATUS_COLUMN ? STATUS_COLUMN : byHeader.get(key);
  });
  header.forEach((h, i) => {
    if (h !== null && h !== '' && !columns[i]) {
      problems.push({ tab: EXERCISES_TAB, message: `Column “${String(h)}” is not an exercise field; it was skipped.` });
    } else if (columns[i] && columns.indexOf(columns[i]) < i) {
      problems.push({ tab: EXERCISES_TAB, message: `Column “${String(h)}” appears twice; only the first was read.` });
      columns[i] = undefined;
    }
  });
  const exerciseCodes = [
    ...context.exercises.map((e) => ({ code: e.exerciseCode, name: e.name })),
  ];
  // Exercises added in the same file can be named as substitutes too.
  body.forEach((cells) => {
    const code = cellText(cells[columns.findIndex((c) => c !== STATUS_COLUMN && c?.key === 'exerciseCode')]);
    const name = cellText(cells[columns.findIndex((c) => c !== STATUS_COLUMN && c?.key === 'name')]);
    if (code !== '') exerciseCodes.push({ code, name: name || code });
  });

  const rows: ParsedExerciseRow[] = [];
  body.forEach((cells, i) => {
    if (cells.every(isBlank)) return;
    const form: ExerciseForm = emptyExercise();
    const errors: CmsFieldError[] = [];
    let status: ExerciseStatus | undefined;
    columns.forEach((column, c) => {
      const cell = cells[c] ?? null;
      if (!column) return;
      if (column === STATUS_COLUMN) {
        const text = normalise(String(cell ?? ''));
        if (EXERCISE_STATUSES.includes(text as ExerciseStatus)) status = text as ExerciseStatus;
        else if (text !== '') errors.push(cellError('status', `“${cellText(cell)}” is not draft, published or archived.`));
        return;
      }
      const read = readCell(column, cell, lookup, exerciseCodes);
      if ('error' in read) errors.push(cellError(column.key, read.error));
      else (form as unknown as Record<string, unknown>)[column.key] = read.value;
    });
    rows.push({ row: i + 2, status, form, errors });
  });
  return rows;
}

/** One exercise cell as the form holds it, or why it cannot be taken. */
function readCell(
  column: SheetColumn,
  cell: WorkbookCell,
  lookup: Lookup,
  exercises: ReadonlyArray<{ code: string; name: string }>,
): { value: unknown } | { error: string } {
  if (cell instanceof Date && column.kind !== 'text') return { error: 'A date is not a value this column takes.' };
  const text = cellText(cell);
  if (text.length > EXERCISE_TEXT_LIMIT) return { error: `At most ${EXERCISE_TEXT_LIMIT} characters.` };
  const known = column.master ? (lookup.get(column.master) ?? []) : [];
  const one = (value: string) => matchCode(known, value);
  const many = (values: string[]) => (values.length > LIST_LIMIT ? { error: `At most ${LIST_LIMIT} values.` } : { value: values });
  switch (column.kind) {
    case 'text':
      return { value: text === '' ? (column.isRequired ? '' : null) : text };
    case 'code':
      return { value: text };
    case 'yes-no': {
      const flag = toBoolean(cell);
      return flag === undefined && text !== '' ? { error: `“${text}” is not TRUE or FALSE.` } : { value: flag ?? false };
    }
    case 'level': {
      if (text === '') return { value: null };
      const level = Number(text);
      return Number.isInteger(level) ? { value: level } : { error: `“${text}” is not a whole number.` };
    }
    case 'fixed': {
      if (text === '') return { value: null };
      const values = column.values ?? [];
      const code = fixedCode(values, text);
      return values.includes(code)
        ? { value: code }
        : { error: `“${text}” is not one of: ${values.map((v) => FIXED_LABELS[v] ?? v).join(', ')}.` };
    }
    case 'unit':
      return { value: text === '' ? null : matchCode(lookup.get('units') ?? [], text.replace(/\s*\(default\)$/i, '')) };
    case 'search-one':
    case 'pick-one':
      return { value: text === '' ? null : one(text) };
    case 'search-many':
    case 'pick-many':
      return many(splitList(text, known).map(one));
    case 'substitutes':
      return many(splitList(text, exercises).map((v) => matchCode(exercises, v)));
    case 'equipment': {
      const groups = parseEquipment(text, known);
      return groups.length > LIST_LIMIT || groups.some((g) => g.items.length > LIST_LIMIT)
        ? { error: `At most ${LIST_LIMIT} items.` }
        : { value: groups };
    }
  }
}

/** The code a value names: a code, or a name (any case and spacing); else as written. */
export function matchCode(known: ReadonlyArray<{ code: string; name: string }>, value: string): string {
  const wanted = normalise(value);
  return (
    known.find((k) => k.code.toLowerCase() === wanted)?.code ??
    known.find((k) => normalise(k.name) === wanted)?.code ??
    value.trim()
  );
}

function fixedCode(values: readonly string[], text: string): string {
  const wanted = normalise(text);
  return (
    values.find((v) => v.toLowerCase() === wanted || normalise(FIXED_LABELS[v] ?? '') === wanted) ?? text
  );
}

/**
 * A comma-separated list. A name that itself holds a comma still reads as
 * one value: pieces are joined back while they spell a known name.
 */
export function splitList(text: string, known: ReadonlyArray<{ code: string; name: string }>): string[] {
  if (text === '') return [];
  const parts = text.split(',');
  const names = new Set(known.flatMap((k) => [normalise(k.name), k.code.toLowerCase()]));
  const out: string[] = [];
  for (let i = 0; i < parts.length; i++) {
    let value = parts[i];
    let j = i;
    while (!names.has(normalise(value)) && j + 1 < parts.length && names.has(normalise(`${value},${parts.slice(j + 1, j + 2)}`))) {
      j += 1;
      value = `${value},${parts[j]}`;
    }
    i = j;
    if (value.trim() !== '') out.push(value.trim());
  }
  return out;
}

/** `Dumbbell*2 | Kettlebell + Bench` back into groups of items. */
export function parseEquipment(text: string, known: ReadonlyArray<{ code: string; name: string }>): EquipmentGroup[] {
  if (text === '') return [];
  return text
    .split('+')
    .map((group) => ({
      items: group
        .split('|')
        .map((item) => item.trim())
        .filter((item) => item !== '')
        .map((item) => {
          // `Dumbbell*2`, `Dumbbell × 2`, `Dumbbell x2`; an x inside a name (`Matrix3`) stays in the name.
          const match = /^(.*?)\s*[*×]\s*(\d+)$/.exec(item) ?? /^(.*?)\s+x\s*(\d+)$/i.exec(item);
          const name = match?.[1] ?? item;
          const quantity = match?.[2] ? Number(match[2]) : 1;
          return { code: matchCode(known, name), quantity };
        }),
    }))
    .filter((g) => g.items.length > 0);
}

function isBlank(cell: WorkbookCell | undefined): boolean {
  return cell === null || cell === undefined || (typeof cell === 'string' && cell.trim() === '');
}

/** TRUE/FALSE, yes/no, 1/0; `undefined` for an empty cell. */
function toBoolean(cell: WorkbookCell | undefined): boolean | undefined {
  if (isBlank(cell)) return undefined;
  if (typeof cell === 'boolean') return cell;
  const text = normalise(String(cell));
  if (['true', 'yes', 'y', '1'].includes(text)) return true;
  if (['false', 'no', 'n', '0'].includes(text)) return false;
  return undefined;
}

/** The import route's body, from a read workbook; rows with unreadable cells are left out. */
export function toImportRequest(parsed: ParsedWorkbook): {
  masters: Array<{ master: string; rows: Array<Record<string, unknown> & { row: number }> }>;
  exercises: Array<{ row: number; status?: ExerciseStatus; form: ExerciseForm }>;
} {
  return {
    masters: parsed.masters
      .map((tab) => ({
        master: tab.master,
        rows: tab.rows.filter((r) => r.errors.length === 0).map((r) => masterRequestRow(r.row, r.values)),
      }))
      .filter((tab) => tab.rows.length > 0),
    exercises: parsed.exercises
      .filter((e) => e.errors.length === 0)
      .map((e) => ({ row: e.row, status: e.status, form: e.form })),
  };
}

function masterRequestRow(row: number, values: MasterValues): Record<string, unknown> & { row: number } {
  const out: Record<string, unknown> & { row: number } = { row };
  for (const [field, value] of Object.entries(values)) {
    if (value === null || value === '') {
      // An empty description clears it; any other empty cell leaves the field as it is.
      if (field === 'description') out.description = null;
      continue;
    }
    out[field] = value;
  }
  return out;
}

/** The rows this read could not send, as failed import rows. */
export function unreadableRows(parsed: ParsedWorkbook): ImportRowResult[] {
  const failed = (tab: string, row: number, code: string, errors: CmsFieldError[]): ImportRowResult => ({
    tab,
    row,
    code,
    outcome: 'failed',
    errors,
  });
  return [
    ...parsed.masters.flatMap((tab) =>
      tab.rows
        .filter((r) => r.errors.length > 0)
        .map((r) => {
          const pair = `${String(r.values.metric ?? '')}:${String(r.values.unit ?? '')}`;
          return failed(tab.master, r.row, typeof r.values.code === 'string' ? r.values.code : pair, r.errors);
        }),
    ),
    ...parsed.exercises
      .filter((e) => e.errors.length > 0)
      .map((e) => failed(EXERCISES_TAB, e.row, e.form.exerciseCode, e.errors)),
  ];
}

/** The service's result with the rows this read held back added as failed. */
export function withUnreadable(result: ImportResult, parsed: ParsedWorkbook): ImportResult {
  const unreadable = unreadableRows(parsed);
  return {
    rows: [...result.rows, ...unreadable],
    counts: { ...result.counts, failed: result.counts.failed + unreadable.length },
  };
}
