import { useState } from 'react';
import type {
  CapexAttachment,
  OverheadCategory,
  OverheadItem,
} from '../../types';
import { OVERHEAD_CATEGORIES } from '../../overheadCategories';
import { InputGrid, type GridColumn, type GridRow } from '../InputGrid';
import { SummaryTable, type SummaryNode } from '../SummaryTable';
import { yearsOf } from '../utils';
import { SectionShell, type SectionProps } from './common';
import { CapexAttachmentsModal } from './CapexAttachmentsModal';
import { OverheadItemIcon } from './OverheadItemIcon';

const DRIVERS: OverheadItem['driver'][] = [
  'fixed',
  'per_unit',
  'per_machine_hour',
  'per_labor_hour',
  'pct_of_direct_labor',
];

const DRIVER_LABELS: Record<string, string> = {
  fixed: 'Фиксированная сумма',
  per_unit: 'На единицу продукции',
  per_machine_hour: 'На машино-час',
  per_labor_hour: 'На нормо-час',
  pct_of_direct_labor: '% от прямого труда',
  electricity: 'Электроэнергия',
};

const DRIVER_OPTIONS = DRIVERS.map((driver) => DRIVER_LABELS[driver]);
const DRIVER_CODE_BY_LABEL = new Map(
  DRIVERS.map((driver) => [DRIVER_LABELS[driver], driver]),
);

function driverLabel(driver: string): string {
  return DRIVER_LABELS[driver] ?? driver;
}

const CATEGORY_OPTIONS = OVERHEAD_CATEGORIES.map((category) => category.label);

const METHODOLOGY: string[][] = [
  [
    'Оплата труда, вкл. налоги',
    'Численность ролей категории «Производственные накладные» × оклад × 12 × (1 + страховые взносы) × индекс зарплат.',
  ],
  [
    'Амортизация',
    'Прямолинейная амортизация производственных активов CAPEX (оборудование, оснастка, здания).',
  ],
  [
    'Энергоресурсы',
    'Мощность (кВт) × цикл net (с) / 3600 / штук за цикл × объём × тариф / 1000. Оборудование и цикл — из «Техпроцесса», мощность и тариф — из «Машино-часов».',
  ],
  [
    'Материалы',
    'Вспомогательные материалы из карточки оборудования × индекс категории.',
  ],
  [
    'Ремонт и обслуживание зданий, оборудования',
    'Обслуживание и ремонт из карточки оборудования × индекс категории.',
  ],
  [
    'Остальные категории',
    'Ручной ввод в таблице «Ручные накладные»; сумма попадает в выбранную категорию.',
  ],
];

export function OverheadSection({ project, update, result }: SectionProps) {
  const years = yearsOf(project);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(
    () => new Set(project.overhead[0] ? ['0'] : []),
  );
  const [attachmentsIndex, setAttachmentsIndex] = useState<number | null>(null);

  const items = project.overhead;
  const selectedCount = selectedIds.size;
  const attachmentsItem =
    attachmentsIndex === null ? undefined : items[attachmentsIndex];
  const resultRows = result?.rows ?? [];
  const breakdown = result?.overheadBreakdown ?? [];

  const categoryValues = new Map<OverheadCategory, number[]>();
  for (const category of OVERHEAD_CATEGORIES) {
    categoryValues.set(category.key, new Array(years.length).fill(0));
  }
  for (const component of breakdown) {
    const target =
      categoryValues.get(component.category) ?? categoryValues.get('other')!;
    for (let i = 0; i < years.length; i++) {
      target[i] += component.values[i] ?? 0;
    }
  }
  const otherValues = categoryValues.get('other')!;
  resultRows.forEach((row, i) => {
    otherValues[i] += row.otherDirectCost ?? 0;
  });

  const series = (values: number[]) =>
    years.map((_, index) => values[index] ?? 0);

  const laborValues = series(
    resultRows.map((row) => row.productionPersonnel),
  );
  const depreciationValues = series(
    resultRows.map((row) => row.productionDepreciation),
  );
  const otherTotalValues = series(
    resultRows.map((row) => row.productionOther),
  );
  const totalValues = years.map(
    (_, index) =>
      laborValues[index] +
      depreciationValues[index] +
      otherTotalValues[index],
  );

  const summaryNodes: SummaryNode[] = [
    {
      id: 'labor',
      label: 'Оплата труда, вкл. налоги',
      values: laborValues,
    },
    {
      id: 'depreciation',
      label: 'Амортизация',
      values: depreciationValues,
    },
    {
      id: 'other-total',
      label: 'Прочие ПНР, вкл.',
      values: otherTotalValues,
      children: OVERHEAD_CATEGORIES.map((category) => ({
        id: `cat-${category.key}`,
        label: category.label,
        values: categoryValues.get(category.key) ?? [],
      })),
    },
    {
      id: 'total',
      label: 'Итого ПНР',
      values: totalValues,
      bold: true,
    },
  ];

  const rows: GridRow[] = items.map((item, index) => ({
    id: String(index),
    __selected: selectedIds.has(String(index)) ? 1 : 0,
    article_icon: '',
    name: item.name,
    category: item.category ?? 'Прочие',
    driver: driverLabel(item.driver),
    driver_code: item.driver,
    value: item.value,
    attachments_count: (item.attachments ?? []).length,
  }));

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
      field: 'article_icon',
      header: '',
      width: 40,
      minWidth: 36,
      pinned: 'left',
      renderCell: (_value, data) => (
        <OverheadItemIcon category={String(data.category ?? 'Прочие')} />
      ),
    },
    {
      field: 'category',
      header: 'Статья',
      editable: true,
      width: 220,
      pinned: 'left',
      options: CATEGORY_OPTIONS,
      sortable: true,
      filter: true,
    },
    {
      field: 'name',
      header: 'Описание',
      editable: true,
      width: 230,
      sortable: true,
      filter: true,
    },
    {
      field: 'driver',
      header: 'Драйвер',
      editable: true,
      width: 195,
      options: DRIVER_OPTIONS,
      sortable: true,
      filter: true,
    },
    {
      field: 'value',
      header: 'Значение',
      editable: true,
      numeric: true,
      percent: (data) => data.driver_code === 'pct_of_direct_labor',
      width: 130,
      sortable: true,
      filter: true,
    },
    {
      field: 'attachments',
      header: 'Вложения',
      width: 105,
      renderCell: (_value, data) => {
        const count = Number(data.attachments_count) || 0;
        return (
          <button
            type="button"
            className={`capex-attach-btn${count > 0 ? ' has-files' : ''}`}
            onClick={(event) => {
              event.stopPropagation();
              setAttachmentsIndex(Number(data.id));
            }}
            title={
              count > 0
                ? `Вложения (${count}) — открыть список`
                : 'Прикрепить вложения'
            }
            aria-label={`Вложения — ${String(data.name ?? '')}`}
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
  ];

  const onChange = (rowId: string, field: string, value: unknown) => {
    const index = Number(rowId);
    update((p) => {
      const item = p.overhead[index];
      if (!item) return;

      if (field === 'name') item.name = String(value);
      else if (field === 'category') item.category = String(value);
      else if (field === 'driver') {
        const raw = String(value);
        const mapped =
          DRIVER_CODE_BY_LABEL.get(raw) ??
          (DRIVERS.includes(raw as OverheadItem['driver'])
            ? (raw as OverheadItem['driver'])
            : undefined);
        if (mapped) item.driver = mapped;
      } else if (field === 'value') item.value = Number(value);
    });
  };

  const addItem = () => {
    const index = items.length;
    update((p) => {
      p.overhead.push({
        name: `Новая статья ${index + 1}`,
        category: 'Прочие',
        driver: 'fixed',
        value: 0,
      });
    });
    setSelectedIds(new Set([String(index)]));
  };

  const duplicateSelected = () => {
    if (selectedIds.size === 0) return;
    const sourceIndices = items
      .map((_, index) => index)
      .filter((index) => selectedIds.has(String(index)));
    if (sourceIndices.length === 0) return;
    const startIndex = items.length;
    update((p) => {
      sourceIndices.forEach((index) => {
        const source = p.overhead[index];
        if (!source) return;
        p.overhead.push({
          ...structuredClone(source),
          name: `${source.name} (копия)`,
        });
      });
    });
    setSelectedIds(
      new Set(sourceIndices.map((_, offset) => String(startIndex + offset))),
    );
  };

  const deleteSelected = () => {
    if (selectedIds.size === 0) return;
    update((p) => {
      p.overhead = p.overhead.filter(
        (_, index) => !selectedIds.has(String(index)),
      );
    });
    setSelectedIds(new Set());
    setAttachmentsIndex(null);
  };

  const addAttachments = (
    index: number,
    uploaded: CapexAttachment[],
  ) => {
    update((p) => {
      const item = p.overhead[index];
      if (!item) return;
      item.attachments = [...(item.attachments ?? []), ...uploaded];
    });
  };

  const removeAttachment = (index: number, attachmentId: string) => {
    update((p) => {
      const item = p.overhead[index];
      if (!item) return;
      item.attachments = (item.attachments ?? []).filter(
        (attachment) => attachment.id !== attachmentId,
      );
    });
  };

  const onClick = (rowId: string, field: string) => {
    if (field === '__select') {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        if (next.has(rowId)) next.delete(rowId);
        else next.add(rowId);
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

  return (
    <SectionShell
      title="Производственные накладные"
      hint="Структура ПНР: оплата труда, амортизация и прочие ПНР по категориям. Расчётные статьи формируются из техпроцесса и машино-часов, остальные вводятся вручную."
    >
      <div className="overhead-manual-head">
        <h4 className="subhead">Ручные накладные</h4>
        <div className="toolbar capex-toolbar">
          <button
            type="button"
            className="icon-tool-btn"
            onClick={addItem}
            title="Добавить статью"
            aria-label="Добавить статью"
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
        </div>
      </div>

      <div className="capex-grid-scope">
        <InputGrid
          rows={rows}
          columns={columns}
          onCellChange={onChange}
          onCellClicked={onClick}
          onSelectAllChange={(selectAll) => {
            setSelectedIds(
              selectAll
                ? new Set(items.map((_, index) => String(index)))
                : new Set(),
            );
          }}
          height={280}
          headerHeight={42}
        />
      </div>

      <p className="muted small">
        Драйверы: «Фиксированная сумма» — фиксированная сумма; «На единицу
        продукции» — на единицу продукции; «На машино-час» — на машино-час
        (базовые часы из «Машино-часов»); «На нормо-час» — на нормо-час; «% от
        прямого труда» — процент от прямого труда.
      </p>
      <p className="muted small">
        Техпроцесс сейчас справочный, поэтому драйвер «На нормо-час» в расчёте
        даёт 0. Электроэнергия рассчитывается автоматически.
      </p>

      <h4 className="subhead">Структура ПНР по годам, тыс. руб.</h4>
      <SummaryTable years={years} nodes={summaryNodes} />

      <h4 className="subhead">Методика расчётных статей</h4>
      <div className="table-scroll method-wrap">
        <table>
          <thead>
            <tr>
              <th>Статья</th>
              <th>Методика расчёта</th>
            </tr>
          </thead>
          <tbody>
            {METHODOLOGY.map(([name, description]) => (
              <tr key={name}>
                <td>{name}</td>
                <td>{description}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted small">
        Амортизация в P&L вычитается отдельной строкой после EBITDA; в этой
        таблице она показана в составе начисленных ПНР.
      </p>

      {attachmentsIndex !== null && attachmentsItem && (
        <CapexAttachmentsModal
          item={{
            id: String(attachmentsIndex),
            attachments: attachmentsItem.attachments,
          }}
          title={attachmentsItem.name}
          eyebrow="Вложения статьи"
          onClose={() => setAttachmentsIndex(null)}
          onAdd={(uploaded) => addAttachments(attachmentsIndex, uploaded)}
          onRemove={(attachmentId) =>
            removeAttachment(attachmentsIndex, attachmentId)
          }
        />
      )}
    </SectionShell>
  );
}
