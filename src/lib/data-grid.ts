/**
 * The spreadsheet grid's model: its columns, how it shows a row, and the
 * group bands over the headers. Pure types and helpers, shared by the grid
 * component and the sheets built on it.
 */
import type { ReactNode } from 'react';
import type { CmsFieldError } from './cms-api';

/** One column of a grid. */
export interface GridColumn {
  key: string;
  label: string;
  /** The band above the headers: columns with the same group sit under one. */
  group: string;
  width: number;
  /** Needed to publish (exercises) or to save (masters): a dot in the header. */
  isRequired?: boolean;
  /** Shown in a fixed-width font: codes. */
  isMono?: boolean;
  /** How the cell is edited: typed, picked in a panel, or flipped. */
  edit: 'text' | 'search' | 'panel' | 'toggle' | 'none';
}

/** How the grid shows one row; the page owns the row itself. */
export interface GridRowView {
  key: string;
  /** The number in the left gutter (a row's place, or its Excel row). */
  label: string;
  state: 'clean' | 'dirty' | 'saving' | 'error';
  errors: CmsFieldError[];
  warnings: CmsFieldError[];
  /** A refusal not about one cell, and what can be done about it. */
  problem?: { message: string; action?: ReactNode };
  /** Shown in a quieter tone: a retired master row. */
  isMuted?: boolean;
}

/** Tell the grid to select (and maybe edit) a cell: `nonce` makes a repeat count. */
export interface GridFocusRequest {
  rowKey: string;
  column: number;
  edit: boolean;
  nonce: number;
}

/** The bands over the headers: runs of columns with the same group. */
export function columnGroups(columns: ReadonlyArray<{ group: string }>): Array<{ group: string; span: number }> {
  const groups: Array<{ group: string; span: number }> = [];
  for (const column of columns) {
    const last = groups[groups.length - 1];
    if (last?.group === column.group) last.span += 1;
    else groups.push({ group: column.group, span: 1 });
  }
  return groups;
}
