import { useMemo } from 'react';
import { AgGridReact } from 'ag-grid-react';
import type { ColDef } from 'ag-grid-community';

export interface GridColumn {
  field: string;
  header: string;
  editable?: boolean;
  numeric?: boolean;
  width?: number;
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
        minWidth: c.width,
        flex: c.width === undefined ? 1 : undefined,
        cellEditor: c.options ? 'agSelectCellEditor' : undefined,
        cellEditorParams: c.options ? { values: c.options } : undefined,
        cellClass:
          c.field === '__delete'
            ? 'action-cell'
            : c.field === '__duplicate'
              ? 'duplicate-cell'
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
