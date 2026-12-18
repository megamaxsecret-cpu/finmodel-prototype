import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  ClipboardEvent as ReactClipboardEvent,
  ReactNode,
} from 'react';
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
  percent?: boolean | ((data: GridRow) => boolean);
  sortable?: boolean;
  filter?: boolean;
  cellClass?: string | ((value: unknown, data: GridRow) => string);
  renderCell?: (value: unknown, data: GridRow) => ReactNode;
  renderSummaryCell?: (value: unknown, data: GridRow) => ReactNode;
  pinned?: 'left' | 'right';
  selectAll?: boolean;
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

function formatCellValue(
  column: GridColumn,
  value: unknown,
  data: GridRow,
): string {
  if (value === null || value === undefined) return '';
  if (column.numeric) {
    const raw =
      column.groupDigits !== false
        ? formatGridNumber(value)
        : String(value);
    const showPercent =
      typeof column.percent === 'function'
        ? column.percent(data)
        : Boolean(column.percent);
    return showPercent ? `${raw}%` : raw;
  }
  return String(value);
}

interface FilterValueOption {
  key: string;
  label: string;
  sortValue: number | string;
}

interface FilterPopoverState {
  colId: string;
  header: string;
  left: number;
  top: number;
  values: FilterValueOption[];
  selected: Set<string>;
  search: string;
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
  onSelectAllChange?: (selectAll: boolean) => void;
  onPasteCells?: (changes: CellPaste[]) => void;
  pinnedBottomRowData?: GridRow[];
  height?: number;
  autoHeight?: boolean;
  headerHeight?: number;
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
  if (params.data?.__summary === 1) return null;
  return (
    <span className="row-select" title="Выбрать строку">
      <input
        type="checkbox"
        checked={params.data?.__selected === 1}
        readOnly
        tabIndex={-1}
      />
    </span>
  );
}

function SelectAllHeaderRenderer() {
  return (
    <span className="ig-header-select" title="Выбрать все / снять выделение">
      <input type="checkbox" aria-label="Выбрать все строки" />
    </span>
  );
}

function DuplicateCellRenderer(params: { data?: GridRow }) {
  if (params.data?.__summary === 1) return null;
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

function DeleteCellRenderer(params: { data?: GridRow }) {
  if (params.data?.__summary === 1) return null;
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
  onSelectAllChange,
  onPasteCells,
  pinnedBottomRowData,
  height = 280,
  autoHeight = false,
  headerHeight,
}: Props) {
  const gridApiRef = useRef<GridApi | null>(null);
  const gridRootRef = useRef<HTMLDivElement | null>(null);
  const [activeFilters, setActiveFilters] = useState<
    Record<string, Set<string>>
  >({});
  const [filterPopover, setFilterPopover] =
    useState<FilterPopoverState | null>(null);

  const flatColumns = useMemo(
    () =>
      columns.flatMap((column) =>
        'children' in column ? column.children : [column],
      ),
    [columns],
  );
  const columnMap = useMemo(() => {
    const map = new Map<string, GridColumn>();
    for (const column of flatColumns) map.set(column.field, column);
    return map;
  }, [flatColumns]);

  const activeFilterEntries = Object.entries(activeFilters).filter(
    ([, selected]) => selected.size > 0,
  );
  const displayedRows = useMemo(() => {
    if (activeFilterEntries.length === 0) return rows;
    return rows.filter((row) =>
      activeFilterEntries.every(([field, selected]) => {
        const column = columnMap.get(field);
        if (!column) return true;
        const label = formatCellValue(column, row[field], row);
        const key = label === '' ? '__blank__' : label;
        return selected.has(key);
      }),
    );
  }, [rows, activeFilters, columnMap]);

  const openFilterPopover = (
    column: GridColumn,
    anchor: HTMLElement,
    headerCell: HTMLElement,
  ) => {
    const optionMap = new Map<string, FilterValueOption>();
    for (const row of rows) {
      const formatted = formatCellValue(column, row[column.field], row);
      const key = formatted === '' ? '__blank__' : formatted;
      if (optionMap.has(key)) continue;
      const raw = row[column.field];
      const numeric = Number(raw);
      optionMap.set(key, {
        key,
        label: formatted === '' ? '(Пустые)' : formatted,
        sortValue:
          typeof raw === 'number' && Number.isFinite(numeric)
            ? numeric
            : formatted,
      });
    }
    const values = [...optionMap.values()].sort((a, b) => {
      if (
        typeof a.sortValue === 'number' &&
        typeof b.sortValue === 'number'
      ) {
        return a.sortValue - b.sortValue;
      }
      return String(a.sortValue).localeCompare(String(b.sortValue), 'ru', {
        numeric: true,
      });
    });
    const existing = activeFilters[column.field];
    const keys = new Set(values.map((value) => value.key));
    const selected = existing
      ? new Set([...existing].filter((key) => keys.has(key)))
      : keys;
    const wrapper = gridRootRef.current?.parentElement;
    const anchorRect = anchor.getBoundingClientRect();
    const wrapperRect = wrapper?.getBoundingClientRect();
    const popoverWidth = 270;
    const rawLeft = anchorRect.left - (wrapperRect?.left ?? 0) - 8;
    const maxLeft = Math.max(
      8,
      (wrapper?.clientWidth ?? popoverWidth) - popoverWidth - 8,
    );
    const left = Math.min(Math.max(8, rawLeft), maxLeft);
    const top = headerCell.getBoundingClientRect().bottom -
      (wrapperRect?.top ?? 0) + 4;
    setFilterPopover({
      colId: column.field,
      header: column.header,
      left,
      top,
      values,
      selected,
      search: '',
    });
  };

  useEffect(() => {
    const node = gridRootRef.current;
    if (!node) return;
    const handler = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      const button = target?.closest(
        '.ag-header-cell-filter-button',
      ) as HTMLElement | null;
      if (!button) return;
      const headerCell = button.closest(
        '.ag-header-cell',
      ) as HTMLElement | null;
      if (!headerCell) return;
      const colId = headerCell.getAttribute('col-id');
      if (!colId) return;
      const column = columnMap.get(colId);
      if (!column || !column.filter) return;
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      openFilterPopover(column, button, headerCell);
    };
    node.addEventListener('click', handler, true);
    return () => node.removeEventListener('click', handler, true);
  });

  const hasSelectAllColumn = useMemo(
    () =>
      flatColumns.some(
        (column) => column.field === '__select' && column.selectAll,
      ),
    [flatColumns],
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const root = gridRootRef.current;
      if (!root) return;
      root
        .querySelectorAll('.ag-header-cell-filter-button')
        .forEach((button) => {
          const colId = button
            .closest('.ag-header-cell')
            ?.getAttribute('col-id');
          const active = Boolean(
            colId &&
              activeFilters[colId] &&
              activeFilters[colId].size > 0,
          );
          button.classList.toggle('custom-filter-active', active);
        });
    }, 0);
    return () => window.clearTimeout(timer);
  });

  useEffect(() => {
    const apply = () => {
      const root = gridRootRef.current;
      if (!root) return;
      const selectable = displayedRows.filter(
        (row) => row.__summary !== 1,
      );
      const selectedCount = selectable.filter(
        (row) => row.__selected === 1,
      ).length;
      const allSelected =
        selectable.length > 0 && selectedCount === selectable.length;
      const someSelected = selectedCount > 0 && !allSelected;
      root
        .querySelectorAll<HTMLInputElement>(
          '.ig-header-select input[type="checkbox"]',
        )
        .forEach((input) => {
          input.checked = allSelected;
          input.indeterminate = someSelected;
        });
    };
    apply();
    const timer = window.setTimeout(apply, 0);
    return () => window.clearTimeout(timer);
  });

  useEffect(() => {
    const node = gridRootRef.current;
    if (!node || !hasSelectAllColumn) return;
    const handler = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target?.closest('.ig-header-select')) return;
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      const selectable = displayedRows.filter(
        (row) => row.__summary !== 1,
      );
      const allSelected =
        selectable.length > 0 &&
        selectable.every((row) => row.__selected === 1);
      onSelectAllChange?.(!allSelected);
    };
    node.addEventListener('click', handler, true);
    return () => node.removeEventListener('click', handler, true);
  }, [displayedRows, onSelectAllChange, hasSelectAllColumn]);

  useEffect(() => {
    if (!filterPopover) return;
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target?.closest('.ig-filter-popover') ||
        target?.closest('.ag-header-cell-filter-button')
      ) {
        return;
      }
      setFilterPopover(null);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setFilterPopover(null);
    };
    document.addEventListener('mousedown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [filterPopover]);

  const closeFilterPopover = () => setFilterPopover(null);

  const applyFilterPopover = () => {
    if (!filterPopover) return;
    const { colId, values, selected } = filterPopover;
    setActiveFilters((prev) => {
      const next = { ...prev };
      if (selected.size === 0) {
        next[colId] = new Set();
      } else if (selected.size >= values.length) {
        delete next[colId];
      } else {
        next[colId] = new Set(selected);
      }
      return next;
    });
    setFilterPopover(null);
  };

  const resetColumnFilter = (colId: string) => {
    setActiveFilters((prev) => {
      const next = { ...prev };
      delete next[colId];
      return next;
    });
    setFilterPopover(null);
  };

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
      const isCalculated =
        !c.editable && !isSpecial && !isFirst && !c.renderCell;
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
        editable: c.editable
          ? (params: { data?: GridRow }) => params.data?.__summary !== 1
          : false,
        sortable: c.sortable ?? false,
        filter: c.filter
          ? c.numeric
            ? 'agNumberColumnFilter'
            : 'agTextColumnFilter'
          : false,
        type: c.numeric ? 'numericColumn' : undefined,
        pinned: c.pinned,
        width: c.width,
        minWidth: c.minWidth ?? 40,
        flex: c.width === undefined ? 1 : undefined,
        valueFormatter: c.numeric
          ? (params) =>
              formatCellValue(
                c,
                params.value,
                (params.data ?? { id: '' }) as GridRow,
              )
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
        headerComponent:
          c.field === '__select' && c.selectAll
            ? SelectAllHeaderRenderer
            : undefined,
        cellRenderer:
          c.field === '__select'
            ? SelectionCellRenderer
            : c.field === '__duplicate'
              ? DuplicateCellRenderer
              : c.field === '__delete'
                ? DeleteCellRenderer
                : c.renderCell || c.renderSummaryCell
                  ? (params: {
                      value?: unknown;
                      valueFormatted?: string | null;
                      data?: GridRow;
                    }) => {
                      const rowData = (params.data ?? { id: '' }) as GridRow;
                      const fallback =
                        params.valueFormatted ??
                        (params.value == null ? '' : String(params.value));
                      if (rowData.__summary === 1) {
                        if (c.renderSummaryCell) {
                          return c.renderSummaryCell(params.value, rowData);
                        }
                        return c.renderCell ? null : fallback;
                      }
                      return c.renderCell
                        ? c.renderCell(params.value, rowData)
                        : fallback;
                    }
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
  }, [columns, onCellClicked]);

  const visibleFilterValues =
    filterPopover === null
      ? []
      : filterPopover.values.filter((option) => {
          const query = filterPopover.search.trim().toLowerCase();
          if (!query) return true;
          return option.label.toLowerCase().includes(query);
        });
  const visibleKeys =
    filterPopover === null
      ? []
      : visibleFilterValues.map((option) => option.key);
  const selectedVisibleCount =
    filterPopover === null
      ? 0
      : visibleKeys.filter((key) => filterPopover.selected.has(key)).length;
  const allVisibleSelected =
    visibleKeys.length > 0 && selectedVisibleCount === visibleKeys.length;
  const someVisibleSelected =
    selectedVisibleCount > 0 && !allVisibleSelected;

  const toggleFilterValue = (key: string) => {
    setFilterPopover((prev) => {
      if (!prev) return prev;
      const nextSelected = new Set(prev.selected);
      if (nextSelected.has(key)) nextSelected.delete(key);
      else nextSelected.add(key);
      return { ...prev, selected: nextSelected };
    });
  };

  const toggleAllVisibleFilterValues = () => {
    setFilterPopover((prev) => {
      if (!prev) return prev;
      const nextSelected = new Set(prev.selected);
      if (allVisibleSelected) {
        for (const key of visibleKeys) nextSelected.delete(key);
      } else {
        for (const key of visibleKeys) nextSelected.add(key);
      }
      return { ...prev, selected: nextSelected };
    });
  };

  return (
    <div className="input-grid-wrap">
      <div
        ref={gridRootRef}
        className="ag-theme-quartz grid-wrapper"
        style={autoHeight ? undefined : { height }}
        onPasteCapture={handlePaste}
      >
        <AgGridReact
          rowData={displayedRows}
          columnDefs={columnDefs}
          pinnedBottomRowData={pinnedBottomRowData}
          headerHeight={headerHeight}
          domLayout={autoHeight ? 'autoHeight' : 'normal'}
          localeText={{ noRowsToShow: 'Строк пока нет' }}
          defaultColDef={{ resizable: true, sortable: false, filter: false }}
          onGridReady={(e) => {
            gridApiRef.current = e.api;
          }}
          onCellValueChanged={(e) => {
            if (
              e.colDef.field &&
              e.data &&
              e.data.id &&
              (e.data as GridRow).__summary !== 1
            ) {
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

      {filterPopover && (
        <div
          className="ig-filter-popover"
          style={{ left: filterPopover.left, top: filterPopover.top }}
          role="dialog"
          aria-label={`Фильтр: ${filterPopover.header}`}
        >
          <div className="ig-filter-title">
            Фильтр: {filterPopover.header}
          </div>
          <input
            type="search"
            className="ig-filter-search"
            placeholder="Поиск значений…"
            value={filterPopover.search}
            onChange={(event) =>
              setFilterPopover({
                ...filterPopover,
                search: event.target.value,
              })
            }
          />
          <label className="ig-filter-option ig-filter-all">
            <input
              type="checkbox"
              checked={allVisibleSelected}
              ref={(element) => {
                if (element) element.indeterminate = someVisibleSelected;
              }}
              onChange={toggleAllVisibleFilterValues}
            />
            <span>Выделить все</span>
          </label>
          <div className="ig-filter-values">
            {visibleFilterValues.length === 0 ? (
              <div className="ig-filter-empty">Нет совпадений</div>
            ) : (
              visibleFilterValues.map((option) => (
                <label
                  className="ig-filter-option"
                  key={option.key}
                >
                  <input
                    type="checkbox"
                    checked={filterPopover.selected.has(option.key)}
                    onChange={() => toggleFilterValue(option.key)}
                  />
                  <span title={option.label}>{option.label}</span>
                </label>
              ))
            )}
          </div>
          <div className="ig-filter-actions">
            {activeFilters[filterPopover.colId] && (
              <button
                type="button"
                className="ig-filter-reset"
                onClick={() => resetColumnFilter(filterPopover.colId)}
              >
                Сбросить
              </button>
            )}
            <span className="ig-filter-actions-spacer" />
            <button
              type="button"
              className="ig-filter-cancel"
              onClick={closeFilterPopover}
            >
              Отмена
            </button>
            <button
              type="button"
              className="ig-filter-apply"
              onClick={applyFilterPopover}
              disabled={filterPopover.selected.size === 0}
            >
              ОК
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
