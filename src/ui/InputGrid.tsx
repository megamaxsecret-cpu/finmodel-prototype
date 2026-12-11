import { useMemo } from 'react';
import { AgGridReact } from 'ag-grid-react';
import type { ColDef } from 'ag-grid-community';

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
}

export interface GridRow {
  id: string;
  [key: string]: string | number;
}

interface Props {
  rows: GridRow[];
  columns: GridColumn[];
  onCellChange: (rowId: string, field: string, value: unknown) => void;
  onCellClicked?: (rowId: string, field: string) => void;
  height?: number;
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
  height = 280,
}: Props) {
  const columnDefs = useMemo<ColDef[]>(
    () =>
      columns.map((c) => ({
        field: c.field,
        headerName: c.header,
        editable: c.editable ?? false,
        type: c.numeric ? 'numericColumn' : undefined,
        width: c.width,
        minWidth: c.minWidth ?? 40,
        flex: c.width === undefined ? 1 : undefined,
        cellEditor: c.options ? 'agSelectCellEditor' : undefined,
        cellEditorParams: c.options ? { values: c.options } : undefined,
        cellClass:
          c.field === '__select'
            ? 'select-cell'
            : c.field === '__delete'
              ? 'action-cell'
              : c.field === '__duplicate'
                ? 'duplicate-cell'
                : undefined,
        cellRenderer:
          c.field === '__select'
            ? SelectionCellRenderer
            : c.field === '__duplicate'
              ? DuplicateCellRenderer
              : c.field === '__delete'
                ? DeleteCellRenderer
                : undefined,
      })),
    [columns],
  );

  return (
    <div className="ag-theme-quartz grid-wrapper" style={{ height }}>
      <AgGridReact
        rowData={rows}
        columnDefs={columnDefs}
        defaultColDef={{ resizable: true, sortable: false, filter: false }}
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
