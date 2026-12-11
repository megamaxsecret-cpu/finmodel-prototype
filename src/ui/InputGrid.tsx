import { useMemo } from 'react';
import { AgGridReact } from 'ag-grid-react';
import type { ColDef } from 'ag-grid-community';

export interface GridColumn {
  field: string;
  header: string;
  editable?: boolean;
  numeric?: boolean;
  width?: number;
}

export interface GridRow {
  id: string;
  [key: string]: string | number;
}

interface Props {
  rows: GridRow[];
  columns: GridColumn[];
  onCellChange: (rowId: string, field: string, value: unknown) => void;
  height?: number;
}

export function InputGrid({ rows, columns, onCellChange, height = 280 }: Props) {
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
      />
    </div>
  );
}
