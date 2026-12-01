/**
 * A master as a sheet: its columns (from what the service says the master
 * holds) and how a row's cell values become the service's fields. Pure.
 */
import type { GridColumn } from './data-grid';
import type { MasterFields, MasterSummary } from './exercise-library-api';

/** A cell's value in a master row. */
export type MasterValue = string | number | boolean | null;
/** A master row's values, by field: `code`, `name`, `muscleGroup`, ... */
export type MasterValues = Record<string, MasterValue>;

/** Column headings for the master fields. */
export const FIELD_LABELS: Record<string, string> = {
  code: 'Code',
  name: 'Name',
  description: 'Description',
  displayOrder: 'Order',
  active: 'Active',
  dimension: 'Dimension',
  bodyRegion: 'Body region',
  muscleGroup: 'Muscle group',
  category: 'Category',
  loadEntry: 'Load entry',
  tagGroup: 'Tag group',
  factorToCanonical: 'Factor to base unit',
  metric: 'Metric',
  unit: 'Unit',
  isDefault: 'Default unit',
};

/** The grid columns of one master, from what the service says it holds. */
export function masterColumns(master: MasterSummary): GridColumn[] {
  if (master.name === 'metric_units') {
    return [
      { key: 'metric', label: 'Metric', group: 'Pair', width: 160, isRequired: true, isMono: true, edit: 'panel' },
      { key: 'unit', label: 'Unit', group: 'Pair', width: 160, isRequired: true, isMono: true, edit: 'panel' },
      { key: 'isDefault', label: 'Default unit', group: 'Pair', width: 130, edit: 'toggle' },
    ];
  }
  return [
    { key: 'code', label: 'Code', group: 'Row', width: 200, isRequired: true, isMono: true, edit: 'text' },
    { key: 'name', label: 'Name', group: 'Row', width: 240, isRequired: true, edit: 'text' },
    { key: 'description', label: 'Description', group: 'Details', width: 300, edit: 'text' },
    { key: 'displayOrder', label: 'Order', group: 'Details', width: 90, edit: 'text' },
    { key: 'active', label: 'Active', group: 'Details', width: 90, edit: 'toggle' },
    ...master.columns.fields.map(
      (f): GridColumn => ({
        key: f.field,
        label: FIELD_LABELS[f.field] ?? f.field,
        group: f.master ? 'Belongs to' : 'Values',
        width: 190,
        isRequired: true,
        edit: f.master ? 'panel' : 'text',
      }),
    ),
  ];
}

/** A master row's values as the service's fields: text trimmed, empty = none. */
export function toFields(values: MasterValues): MasterFields & { code?: string; active?: boolean } {
  const out: Record<string, unknown> = {};
  for (const [field, value] of Object.entries(values)) {
    if (field === 'displayOrder') {
      out.displayOrder = value === null || value === '' ? undefined : Number(value);
    } else if (field === 'description') {
      out.description = typeof value === 'string' && value.trim() !== '' ? value : null;
    } else if (typeof value === 'string') {
      out[field] = value.trim() === '' ? undefined : value.trim();
    } else if (value !== null) {
      out[field] = value;
    }
  }
  return out as MasterFields & { code?: string; active?: boolean };
}

