import { useMemo, useRef } from 'react';
import type { ClipboardEvent as ReactClipboardEvent } from 'react';
import { AgGridReact } from 'ag-grid-react';
import type { ColDef, ColGroupDef, GridApi } from 'ag-grid-community';

// Standard table actions: checkbox / copy / delete.
// Before adding new table actions, see docs/ui-standards.md.

export interface GridColumn {
  field: string;
  header: string;
  editable?: boolean;
  numeric?: boolean;
  width?: number;
  minWidth?: number;
  options?: string[];
  groupDigits?: boolean;
  cellClass?: string | ((value: unknown, data: GridRow) => string);
  pinned?: 'left' | 'right';
}

export interface GridColumnGroup {
  header: string;
  children: GridColumn[];
}

const gridNumberFormatter = new Intl.NumberFormat('ru-RU', {
  maximumFractionDigits: 4,
});

function formatGridNumber(value: unknown): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return value == null ? '' : String(value);
  }
  return gridNumberFormatter
    .format(value)
    .replace(/\u00A0/g, ' ')
    .replace(/\u202F/g, ' ');
}

export interface GridRow {
  id: string;
  [key: string]: string | number;
}

export interface CellPaste {
  rowId: string;
  field: string;
  value: string | number;
}

interface Props {
  rows: GridRow[];
  columns: Array<GridColumn | GridColumnGroup>;
  onCellChange: (rowId: string, field: string, value: unknown) => void;
  onCellClicked?: (rowId: string, field: string) => void;
  onPasteCells?: (changes: CellPaste[]) => void;
  height?: number;
  autoHeight?: boolean;
}

function parsePastedValue(raw: string): string | number {
  const trimmed = raw.trim();
  if (!trimmed) return '';

  let candidate = trimmed.replace(/\u00A0/g, '').replace(/\s/g, '');
  if (candidate.endsWith('%')) candidate = candidate.slice(0, -1);

  const negative = candidate.startsWith('(') && candidate.endsWith(')');
  candidate = candidate.replace(/[()]/g, '');
  candidate = candidate.replace(/[₽$€¥]/g, '');

  if (!/^-?[\d.,]+$/.test(candidate)) return trimmed;

  const lastComma = candidate.lastIndexOf(',');
  const lastDot = candidate.lastIndexOf('.');

  if (lastComma >= 0 && lastDot >= 0) {
    if (lastComma > lastDot) {
      candidate = candidate.replace(/\./g, '').replace(/,/g, '.');
    } else {
      candidate = candidate.replace(/,/g, '');
    }
  } else if (lastComma >= 0) {
    const parts = candidate.split(',');
    if (parts.length > 2 || (parts[1]?.length === 3 && parts[0].length > 0)) {
      candidate = candidate.replace(/,/g, '');
    } else {
      candidate = candidate.replace(',', '.');
    }
  }

  if (!/^-?\d+(\.\d+)?$/.test(candidate)) return trimmed;

  const value = Number(candidate);
  return negative ? -value : value;
}

function parseTsv(text: string): string[][] {
  const normalized = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const rows = normalized.split('\n');
  if (rows[rows.length - 1] === '') rows.pop();
  return rows.map((row) => row.split('\t'));
}

function SelectionCellRenderer(params: { data?: GridRow }) {
  return (
    <span className="row-select" title="Выбрать продукт">
      <input
        type="checkbox"
        checked={params.data?.__selected === 1}
        readOnly
        tabIndex={-1}
      />
    </span>
  );
}

function DuplicateCellRenderer() {
  return (
    <span className="icon-action" title="Дублировать">
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <rect x="9" y="9" width="13" height="13" rx="2" />
        <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
      </svg>
    </span>
  );
}

function DeleteCellRenderer() {
  return (
    <span
      className="icon-action icon-action-danger"
      title="Удалить"
    >
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <polyline points="3 6 5 6 21 6" />
        <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
        <path d="M10 11v6" />
        <path d="M14 11v6" />
        <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
      </svg>
    </span>
  );
}

export function InputGrid({
  rows,
  columns,
  onCellChange,
  onCellClicked,
  onPasteCells,
  height = 280,
  autoHeight = false,
}: Props) {
  const gridApiRef = useRef<GridApi | null>(null);

  const handlePaste = (event: ReactClipboardEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement | null;
    if (target?.closest('input, textarea, select, [contenteditable="true"]')) {
      return;
    }

    const api = gridApiRef.current;
    if (!api) return;

    const text = event.clipboardData.getData('text/plain');
    if (!text) return;

    const focused = api.getFocusedCell();
    if (!focused) return;

    const columnsInOrder = api.getAllDisplayedColumns();
    const startColumnIndex = columnsInOrder.findIndex(
      (column) => column.getColId() === focused.column.getColId(),
    );
    if (startColumnIndex < 0) return;

    const matrix = parseTsv(text);
    if (matrix.length === 0) return;

    const changes: CellPaste[] = [];
    for (let r = 0; r < matrix.length; r++) {
      const rowNode = api.getDisplayedRowAtIndex(focused.rowIndex + r);
      const rowData = rowNode?.data as GridRow | undefined;
      if (!rowData?.id) continue;

      for (let c = 0; c < matrix[r].length; c++) {
        const column = columnsInOrder[startColumnIndex + c];
        if (!column) break;
        changes.push({
          rowId: String(rowData.id),
          field: column.getColId(),
          value: parsePastedValue(matrix[r][c] ?? ''),
        });
      }
    }

    if (changes.length === 0) return;
    event.preventDefault();
    event.stopPropagation();

    if (onPasteCells) {
      onPasteCells(changes);
    } else {
      for (const change of changes) {
        onCellChange(change.rowId, change.field, change.value);
      }
    }
  };

  const columnDefs = useMemo<Array<ColDef | ColGroupDef>>(() => {
    const toColDef = (c: GridColumn, isFirst: boolean): ColDef => {
      const isSpecial =
        c.field === '__select' ||
        c.field === '__duplicate' ||
        c.field === '__delete';
      const isCalculated = !c.editable && !isSpecial && !isFirst;
      const cellClasses = [
        c.field === '__select' ? 'select-cell' : '',
        c.field === '__delete' ? 'action-cell' : '',
        c.field === '__duplicate' ? 'duplicate-cell' : '',
        isCalculated ? 'calc-cell' : '',
      ].filter(Boolean);
      const customCellClass = c.cellClass;

      return {
        field: c.field,
        headerName: c.header,
        editable: c.editable ?? false,
        type: c.numeric ? 'numericColumn' : undefined,
        pinned: c.pinned,
        width: c.width,
        minWidth: c.minWidth ?? 40,
        flex: c.width === undefined ? 1 : undefined,
        valueFormatter:
          c.numeric && c.groupDigits !== false
            ? (params) => formatGridNumber(params.value)
            : undefined,
        cellEditor: c.options ? 'agSelectCellEditor' : undefined,
        cellEditorParams: c.options ? { values: c.options } : undefined,
        cellClass: customCellClass
          ? (params) => {
              const classes = [...cellClasses];
              const extra =
                typeof customCellClass === 'function'
                  ? customCellClass(params.value, params.data as GridRow)
                  : customCellClass;
              if (extra) classes.push(extra);
              return classes.join(' ');
            }
          : cellClasses.length
            ? cellClasses.join(' ')
            : undefined,
        cellRenderer:
          c.field === '__select'
            ? SelectionCellRenderer
            : c.field === '__duplicate'
              ? DuplicateCellRenderer
              : c.field === '__delete'
                ? DeleteCellRenderer
                : undefined,
      };
    };

    return columns.map((c, index) => {
      if ('children' in c) {
        return {
          headerName: c.header,
          headerClass: 'column-group-header',
          children: c.children.map((child) => toColDef(child, false)),
        };
      }
      return toColDef(c, index === 0);
    });
  }, [columns]);

  return (
    <div
      className="ag-theme-quartz grid-wrapper"
      style={autoHeight ? undefined : { height }}
      onPasteCapture={handlePaste}
    >
      <AgGridReact
        rowData={rows}
        columnDefs={columnDefs}
        domLayout={autoHeight ? 'autoHeight' : 'normal'}
        defaultColDef={{ resizable: true, sortable: false, filter: false }}
        onGridReady={(e) => {
          gridApiRef.current = e.api;
        }}
        onCellValueChanged={(e) => {
          if (e.colDef.field && e.data && e.data.id) {
            onCellChange(String(e.data.id), e.colDef.field, e.newValue);
          }
        }}
        onCellClicked={(e) => {
          if (e.colDef.field && e.data && e.data.id) {
            onCellClicked?.(String(e.data.id), e.colDef.field);
          }
        }}
      />
    </div>
  );
}
