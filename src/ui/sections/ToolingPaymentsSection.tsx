import { useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import * as XLSX from 'xlsx';
import type { CapexAttachment, CapexItem } from '../../types';
import {
  changeCapexAmount,
  changeCapexPaymentMode,
  changeCapexYearValue,
  getCapexRowState,
} from '../../capexDistribution';
import {
  buildToolingExportWorkbook,
  buildToolingTemplateWorkbook,
  TOOLING_TEMPLATE_FILENAME,
  parseToolingWorkbook,
  toolingExportFilename,
} from '../../toolingExcel';
import {
  TOOLING_GROUPS,
  nextToolingItemId,
  toolingGroupLabel,
} from '../../toolingGroups';
import { InputGrid, type GridColumn, type GridRow } from '../InputGrid';
import { fmt, yearsOf } from '../utils';
import { SectionShell, type SectionProps } from './common';
import { ToolingGroupIcon } from './ToolingGroupIcon';
import { CapexAttachmentsModal } from './CapexAttachmentsModal';

function statusText(
  status: 'valid' | 'incomplete' | 'exceeded',
  mode: 'percent' | 'amount',
  remainingAmount: number,
  remainingPercent: number,
): string {
  if (status === 'valid') return '✓ Распределено';
  const percent = `${Math.abs(remainingPercent)
    .toFixed(1)
    .replace('.', ',')}%`;
  if (status === 'incomplete') {
    return mode === 'percent'
      ? `Осталось ${percent}`
      : `Осталось ${fmt(remainingAmount)}`;
  }
  return mode === 'percent'
    ? `Превышение ${percent}`
    : `Превышение ${fmt(Math.abs(remainingAmount))}`;
}

export function ToolingPaymentsSection({
  project,
  update,
  customers,
}: SectionProps) {
  const years = yearsOf(project);
  const items = project.tooling_assets ?? [];
  const customerOptions = customers ?? [];

  const [selectedIds, setSelectedIds] = useState<Set<string>>(
    () => new Set(items[0] ? [items[0].id] : []),
  );
  const [attachmentsItemId, setAttachmentsItemId] = useState<string | null>(
    null,
  );
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importMode, setImportMode] = useState<'replace' | 'append'>('replace');
  const [importErrors, setImportErrors] = useState<string[]>([]);
  const importFileRef = useRef<HTMLInputElement | null>(null);

  const selectedCount = selectedIds.size;
  const attachmentsItem =
    attachmentsItemId === null
      ? undefined
      : items.find((item) => item.id === attachmentsItemId);

  const rowStates = items.map((item) => ({
    item,
    state: getCapexRowState(item, years),
  }));

  const rows: GridRow[] = rowStates.map(({ item, state }) => {
    const row: GridRow = {
      id: item.id,
      __selected: selectedIds.has(item.id) ? 1 : 0,
      group: toolingGroupLabel(item.group),
      group_code: toolingGroupLabel(item.group),
      asset: item.asset,
      customer: item.customer ?? '',
      technology: item.technology ?? '',
      attachments_count: (item.attachments ?? []).length,
      commissioning_year: item.commissioning_year,
      amount: item.amount,
      payment_mode: state.mode === 'percent' ? 'Проценты' : 'Сумма',
      payment_is_percent: state.mode === 'percent' ? 1 : 0,
      distributed: state.totalDistributed,
      status_kind: state.status,
      status: statusText(
        state.status,
        state.mode,
        state.remainingAmount,
        state.remainingPercent,
      ),
    };
    for (const year of years) {
      row[`p${year}`] = state.values[String(year)] ?? 0;
    }
    return row;
  });

  const columns: GridColumn[] = [
    {
      field: '__select',
      header: '',
      width: 48,
      minWidth: 40,
      pinned: 'left',
      selectAll: true,
    },
    {
      field: 'group_icon',
      header: '',
      width: 40,
      minWidth: 36,
      pinned: 'left',
      renderCell: (_value, data) => (
        <ToolingGroupIcon group={String(data.group ?? '')} />
      ),
    },
    {
      field: 'group',
      header: 'Группа',
      editable: true,
      width: 205,
      pinned: 'left',
      sortable: true,
      filter: true,
      options: [...TOOLING_GROUPS],
    },
    {
      field: 'asset',
      header: 'Актив',
      editable: true,
      sortable: true,
      filter: true,
      width: 170,
    },
    {
      field: 'customer',
      header: 'Заказчик',
      editable: customerOptions.length > 0,
      options: customerOptions,
      sortable: true,
      filter: true,
      width: 150,
    },
    {
      field: 'technology',
      header: 'Технология',
      editable: true,
      sortable: true,
      filter: true,
      width: 170,
    },
    {
      field: 'attachments',
      header: 'Вложения',
      width: 112,
      renderCell: (_value, data) => {
        const count = Number(data.attachments_count) || 0;
        return (
          <button
            type="button"
            className={`capex-attach-btn${count > 0 ? ' has-files' : ''}`}
            onClick={(event) => {
              event.stopPropagation();
              setAttachmentsItemId(String(data.id));
            }}
            title={
              count > 0
                ? `Вложения (${count}) — открыть список`
                : 'Прикрепить вложения'
            }
            aria-label={`Вложения — ${String(data.asset ?? '')}`}
          >
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48" />
            </svg>
            {count > 0 && (
              <span className="capex-attach-count">{count}</span>
            )}
          </button>
        );
      },
    },
    {
      field: 'commissioning_year',
      header: 'Ввод в экспл.',
      editable: true,
      numeric: true,
      sortable: true,
      filter: true,
      width: 100,
      groupDigits: false,
    },
    {
      field: 'amount',
      header: 'Сумма',
      editable: true,
      numeric: true,
      sortable: true,
      filter: true,
      width: 130,
    },
    {
      field: 'payment_mode',
      header: 'Ввод по годам',
      editable: true,
      options: ['Проценты', 'Сумма'],
      width: 130,
    },
    ...years.map((year) => ({
      field: `p${year}`,
      header: String(year),
      editable: true,
      numeric: true,
      sortable: true,
      filter: true,
      percent: (data: GridRow) => data.payment_is_percent === 1,
      width: 95,
    })),
    {
      field: 'distributed',
      header: 'Распределено',
      numeric: true,
      width: 130,
    },
    {
      field: 'status',
      header: 'Проверка',
      width: 112,
      cellClass: 'capex-status-cell',
      renderCell: (_value, data) =>
        data.status_kind === 'valid' ? (
          <span
            className="capex-status-check"
            title="Распределение корректно"
            aria-label="Распределение корректно"
          >
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.6"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M5 12.5l4.5 4.5L19 7" />
            </svg>
          </span>
        ) : null,
    },
  ];

  const onChange = (id: string, field: string, value: unknown) => {
    update((p) => {
      const list = p.tooling_assets ?? (p.tooling_assets = []);
      const index = list.findIndex((item) => item.id === id);
      if (index < 0) return;
      const item = list[index];
      const projectYears = yearsOf(p);
      if (field === 'group') item.group = toolingGroupLabel(String(value));
      else if (field === 'asset') item.asset = String(value);
      else if (field === 'customer') item.customer = String(value);
      else if (field === 'technology') item.technology = String(value);
      else if (field === 'commissioning_year') {
        item.commissioning_year = Number(value);
      } else if (field === 'amount') {
        list[index] = changeCapexAmount(item, projectYears, Number(value));
      } else if (field === 'payment_mode') {
        list[index] = changeCapexPaymentMode(
          item,
          projectYears,
          value === 'Сумма' ? 'amount' : 'percent',
        );
      } else if (/^p\d+$/.test(field)) {
        const year = Number(field.slice(1));
        list[index] = changeCapexYearValue(
          item,
          projectYears,
          year,
          Number(value),
        );
      }
    });
  };

  const addItem = () => {
    const id = nextToolingItemId(items);
    const projectYears = yearsOf(project);
    const emptyByYear: Record<string, number> = {};
    for (const year of projectYears) emptyByYear[String(year)] = 0;
    update((p) => {
      const list = p.tooling_assets ?? [];
      p.tooling_assets = [
        ...list,
        {
          id,
          asset: `Оснастка ${list.length + 1}`,
          group: TOOLING_GROUPS[0],
          customer: customerOptions[0] ?? '',
          technology: '',
          amount: 0,
          life: 1,
          commissioning_year: p.project.start_year,
          payment_mode: 'percent',
          payment_percents: { ...emptyByYear },
          payments: { ...emptyByYear },
        },
      ];
    });
    setSelectedIds(new Set([id]));
  };

  const duplicateSelected = () => {
    if (selectedIds.size === 0) return;
    const existingIds = new Set(items.map((item) => item.id));
    let maxNumber = items.reduce((max, item) => {
      const match = /^T(\d+)$/.exec(item.id);
      return match ? Math.max(max, Number(match[1])) : max;
    }, items.length);
    const newIds: string[] = [];
    const additions = items
      .filter((item) => selectedIds.has(item.id))
      .map((source) => {
        let newId = '';
        do {
          maxNumber += 1;
          newId = `T${maxNumber}`;
        } while (existingIds.has(newId));
        existingIds.add(newId);
        newIds.push(newId);
        return {
          ...structuredClone(source),
          id: newId,
          asset: `${source.asset} (копия)`,
        };
      });
    if (additions.length === 0) return;
    update((p) => {
      p.tooling_assets = [
        ...(p.tooling_assets ?? []),
        ...structuredClone(additions),
      ];
    });
    setSelectedIds(new Set(newIds));
  };

  const deleteSelected = () => {
    if (selectedIds.size === 0) return;
    const idsToDelete = new Set(selectedIds);
    update((p) => {
      p.tooling_assets = (p.tooling_assets ?? []).filter(
        (item) => !idsToDelete.has(item.id),
      );
    });
    if (attachmentsItemId !== null && idsToDelete.has(attachmentsItemId)) {
      setAttachmentsItemId(null);
    }
    setSelectedIds(new Set());
  };

  const onClick = (id: string, field: string) => {
    if (field === '__select') {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      });
    }
  };

  const selectionWord =
    selectedCount === 0
      ? 'выбранные'
      : selectedCount === 1
        ? 'выбранный'
        : `выбранные (${selectedCount})`;

  const addAttachments = (targetId: string, uploaded: CapexAttachment[]) => {
    update((p) => {
      const item = (p.tooling_assets ?? []).find((row) => row.id === targetId);
      if (!item) return;
      item.attachments = [...(item.attachments ?? []), ...uploaded];
    });
  };

  const removeAttachment = (itemId: string, attachmentId: string) => {
    update((p) => {
      const item = (p.tooling_assets ?? []).find((row) => row.id === itemId);
      if (!item) return;
      item.attachments = (item.attachments ?? []).filter(
        (attachment) => attachment.id !== attachmentId,
      );
    });
  };

  const exportToolingToExcel = () => {
    const workbook = buildToolingExportWorkbook(items, years);
    XLSX.writeFile(workbook, toolingExportFilename(project.project.name));
  };

  const downloadToolingTemplate = () => {
    const workbook = buildToolingTemplateWorkbook(years, customerOptions);
    XLSX.writeFile(workbook, TOOLING_TEMPLATE_FILENAME);
  };

  const closeImportModal = () => {
    setImportModalOpen(false);
    setImportErrors([]);
    if (importFileRef.current) importFileRef.current.value = '';
  };

  const onImportFileSelected = async (
    event: ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setImportErrors([]);
    try {
      const buffer = await file.arrayBuffer();
      const parsed = parseToolingWorkbook(buffer, years);
      if (parsed.errors.length > 0) {
        setImportErrors(parsed.errors);
        return;
      }
      const newIds: string[] = [];
      update((p) => {
        const existing =
          importMode === 'append' ? p.tooling_assets ?? [] : [];
        const existingIds = new Set(existing.map((item) => item.id));
        let maxNumber = existing.reduce((max, item) => {
          const match = /^T(\d+)$/.exec(item.id);
          return match ? Math.max(max, Number(match[1])) : max;
        }, existing.length);
        const imported: CapexItem[] = parsed.rows.map((row) => {
          let id = '';
          do {
            maxNumber += 1;
            id = `T${maxNumber}`;
          } while (existingIds.has(id));
          existingIds.add(id);
          newIds.push(id);
          return {
            id,
            asset: row.asset,
            group: row.group,
            customer: row.customer,
            technology: row.technology,
            amount: row.amount,
            life: 1,
            commissioning_year: row.commissioning_year,
            payment_mode: row.payment_mode,
            ...(row.payments ? { payments: row.payments } : {}),
            ...(row.payment_percents
              ? { payment_percents: row.payment_percents }
              : {}),
          };
        });
        p.tooling_assets =
          importMode === 'append'
            ? [...(p.tooling_assets ?? []), ...imported]
            : imported;
        p.tooling_groups = [...TOOLING_GROUPS];
      });
      setSelectedIds(new Set(newIds));
      closeImportModal();
    } catch (error) {
      setImportErrors([
        error instanceof Error
          ? error.message
          : 'Не удалось импортировать файл Excel.',
      ]);
    }
  };

  const totalAmount = items.reduce((sum, item) => sum + item.amount, 0);
  const totalDistributed = rowStates.reduce(
    (sum, { state }) => sum + state.totalDistributed,
    0,
  );
  const invalidRows = rowStates.filter(
    ({ state }) => state.status !== 'valid',
  );
  const hasExceeded = rowStates.some(
    ({ state }) => state.status === 'exceeded',
  );
  const totalByYear = years.map((year) =>
    rowStates.reduce(
      (sum, { state }) => sum + (state.payments[String(year)] ?? 0),
      0,
    ),
  );

  const summaryRow: GridRow = {
    id: '',
    __summary: 1,
    __selected: 0,
    group: 'Итого',
    group_code: '',
    asset: '',
    customer: '',
    technology: '',
    attachments_count: '',
    commissioning_year: '',
    amount: totalAmount,
    payment_mode: '',
    payment_is_percent: 0,
    distributed: totalDistributed,
    status: '',
  };
  years.forEach((year, index) => {
    summaryRow[`p${year}`] = totalByYear[index] ?? 0;
  });

  return (
    <SectionShell
      title="Оснастка"
      hint="Оснастка продаётся заказчику после ввода в эксплуатацию и не амортизируется. Платежи распределяются по годам."
      action={
        <div className="toolbar capex-toolbar">
          <button
            type="button"
            className="icon-tool-btn"
            onClick={addItem}
            title="Добавить оснастку"
            aria-label="Добавить оснастку"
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
              <path d="M12 5v14M5 12h14" />
            </svg>
          </button>
          <button
            type="button"
            className="icon-tool-btn"
            onClick={duplicateSelected}
            disabled={selectedCount === 0}
            title={`Дублировать ${selectionWord}`}
            aria-label={`Дублировать ${selectionWord}`}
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
              <rect x="9" y="9" width="13" height="13" rx="2" />
              <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
            </svg>
          </button>
          <button
            type="button"
            className="icon-tool-btn icon-tool-btn-danger"
            onClick={deleteSelected}
            disabled={selectedCount === 0}
            title={`Удалить ${selectionWord}`}
            aria-label={`Удалить ${selectionWord}`}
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
          </button>
          <span className="capex-toolbar-divider" aria-hidden="true" />
          <button
            type="button"
            className="icon-tool-btn"
            onClick={() => {
              setImportErrors([]);
              setImportModalOpen(true);
            }}
            title="Импорт из Excel"
            aria-label="Импорт из Excel"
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
              <path d="M12 3v12" />
              <path d="M7 10l5 5 5-5" />
              <path d="M5 21h14" />
            </svg>
          </button>
          <button
            type="button"
            className="icon-tool-btn"
            onClick={exportToolingToExcel}
            title="Экспорт в Excel"
            aria-label="Экспорт в Excel"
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
              <path d="M12 15V3" />
              <path d="M7 8l5-5 5 5" />
              <path d="M5 21h14" />
            </svg>
          </button>
        </div>
      }
    >
      <div className="capex-grid-scope">
        <InputGrid
          rows={rows}
          columns={columns}
          onCellChange={onChange}
          onCellClicked={onClick}
          onSelectAllChange={(selectAll) => {
            setSelectedIds(
              selectAll ? new Set(items.map((item) => item.id)) : new Set(),
            );
          }}
          pinnedBottomRowData={rowStates.length > 0 ? [summaryRow] : []}
          height={544}
          headerHeight={42}
        />
      </div>

      <div
        className={`capex-validation${
          invalidRows.length === 0
            ? ' is-ok'
            : hasExceeded
              ? ' is-error'
              : ' is-warn'
        }`}
      >
        <div className="capex-validation-head">
          <strong>
            {invalidRows.length === 0
              ? '✓ Все суммы оснастки распределены по годам'
              : 'Проверка распределения оснастки'}
          </strong>
          <span>
            Распределено: {fmt(totalDistributed)} из {fmt(totalAmount)}
          </span>
        </div>
        {invalidRows.length > 0 && (
          <ul className="capex-validation-list">
            {invalidRows.map(({ item, state }) => (
              <li key={item.id}>
                <strong>{item.asset || item.id}</strong>{' '}
                {state.status === 'incomplete'
                  ? `— осталось распределить ${fmt(
                      state.remainingAmount,
                    )} (${Math.abs(state.remainingPercent)
                      .toFixed(1)
                      .replace('.', ',')}%)`
                  : `— превышение на ${fmt(
                      Math.abs(state.remainingAmount),
                    )} (${Math.abs(state.remainingPercent)
                      .toFixed(1)
                      .replace('.', ',')}%)`}
              </li>
            ))}
          </ul>
        )}
        <p className="muted small">
          В режиме «Проценты» сумма по годам должна быть 100%; в режиме «Сумма»
          — равна сумме строки. По умолчанию новая строка оснастки не
          распределена по годам — заполните годовые колонки. Оснастка не
          амортизируется.
        </p>
      </div>

      {attachmentsItem && (
        <CapexAttachmentsModal
          item={attachmentsItem}
          eyebrow="Вложения оснастки"
          onClose={() => setAttachmentsItemId(null)}
          onAdd={(uploaded) => addAttachments(attachmentsItem.id, uploaded)}
          onRemove={(attachmentId) =>
            removeAttachment(attachmentsItem.id, attachmentId)
          }
        />
      )}

      {importModalOpen && (
        <div
          className="modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeImportModal();
          }}
        >
          <div
            className="capex-attachments-modal capex-import-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Импорт оснастки из Excel"
          >
            <div className="capex-attachments-head">
              <div>
                <div className="eyebrow">Импорт оснастки</div>
                <h3>Импорт из Excel</h3>
              </div>
              <button
                type="button"
                className="capex-attachments-close"
                onClick={closeImportModal}
                aria-label="Закрыть"
              >
                ×
              </button>
            </div>
            <div className="capex-import-body">
              <p className="capex-import-text">
                Скачайте шаблон, заполните лист CAPEX и загрузите файл Excel.
                Годовые колонки шаблона соответствуют годам проекта:{' '}
                {years[0]}–{years[years.length - 1]}. Группа должна быть из
                фиксированного справочника.
              </p>
              <div className="capex-import-template">
                <button
                  type="button"
                  className="capex-import-template-btn"
                  onClick={downloadToolingTemplate}
                >
                  <svg
                    width="15"
                    height="15"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M12 3v12" />
                    <path d="M7 10l5 5 5-5" />
                    <path d="M5 21h14" />
                  </svg>
                  Скачать шаблон Excel
                </button>
                <span className="capex-import-template-note">
                  Шаблон содержит листы «CAPEX», «Пример» и «Подсказка».
                </span>
              </div>

              <fieldset className="capex-import-modes">
                <legend>Режим импорта</legend>
                <label>
                  <input
                    type="radio"
                    name="tooling-import-mode"
                    checked={importMode === 'replace'}
                    onChange={() => setImportMode('replace')}
                  />
                  <span>Заменить текущую таблицу оснастки</span>
                </label>
                <label>
                  <input
                    type="radio"
                    name="tooling-import-mode"
                    checked={importMode === 'append'}
                    onChange={() => setImportMode('append')}
                  />
                  <span>Добавить строки к текущим позициям</span>
                </label>
              </fieldset>

              {importErrors.length > 0 && (
                <div className="capex-import-errors" role="alert">
                  <strong>Импорт не выполнен:</strong>
                  <ul>
                    {importErrors.slice(0, 12).map((error, index) => (
                      <li key={`${index}-${error}`}>{error}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="capex-import-actions">
                <label className="capex-import-upload">
                  <svg
                    width="15"
                    height="15"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M12 15V3" />
                    <path d="M7 8l5-5 5 5" />
                    <path d="M5 21h14" />
                  </svg>
                  Выбрать файл Excel
                  <input
                    ref={importFileRef}
                    type="file"
                    accept=".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
                    onChange={onImportFileSelected}
                  />
                </label>
                <button
                  type="button"
                  className="capex-import-cancel"
                  onClick={closeImportModal}
                >
                  Отмена
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </SectionShell>
  );
}
