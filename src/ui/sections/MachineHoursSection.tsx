import { useState } from 'react';
import type {
  MachineCostCategory,
  MachineHoursItem,
  SampleProject,
} from '../../types';
import {
  InputGrid,
  type GridColumn,
  type GridColumnGroup,
  type GridRow,
} from '../InputGrid';
import { yearsOf } from '../utils';
import { SectionShell, type SectionProps } from './common';

const CATEGORIES: Array<{
  key: MachineCostCategory;
  label: string;
  short: string;
}> = [
  { key: 'electricity', label: 'Электроэнергия', short: 'Электроэнергия' },
  { key: 'maintenance', label: 'Обслуживание', short: 'Обслуживание' },
  { key: 'repair', label: 'Ремонт', short: 'Ремонт' },
  {
    key: 'auxiliary',
    label: 'Вспомогательные материалы',
    short: 'Вспом. материалы',
  },
  { key: 'depreciation', label: 'Амортизация', short: 'Амортизация' },
  {
    key: 'building',
    label: 'Амортизация и обслуживание здания и сооружений',
    short: 'Здание и сооружения',
  },
  { key: 'other', label: 'Прочее', short: 'Прочее' },
];

const INDEX_OPTIONS = ['PPI', 'CPI', 'WAGE_INDEX', 'NONE'];

function annualCost(item: MachineHoursItem, key: MachineCostCategory): number {
  if (key === 'electricity') {
    return (
      ((item.power_kw ?? 0) *
        (item.base_hours ?? 0) *
        (item.tariff ?? 0)) /
      1000
    );
  }
  return item[key] ?? 0;
}

function hourlyRate(item: MachineHoursItem, key: MachineCostCategory): number {
  if (key === 'electricity') {
    return (item.power_kw ?? 0) * (item.tariff ?? 0);
  }
  const hours = item.base_hours ?? 0;
  return hours > 0 ? (annualCost(item, key) * 1000) / hours : 0;
}

function categoryAnnualInput(
  item: MachineHoursItem,
  key: MachineCostCategory,
): number | '' {
  if (key === 'electricity') return '';
  return item[key] ?? 0;
}

function totalRate(item: MachineHoursItem): number {
  return CATEGORIES.reduce((sum, category) => sum + hourlyRate(item, category.key), 0);
}

function totalAnnual(item: MachineHoursItem): number {
  return CATEGORIES.reduce((sum, category) => sum + annualCost(item, category.key), 0);
}

function indexFactors(
  project: SampleProject,
  years: number[],
  code: string | undefined,
): number[] {
  const series = code && code !== 'NONE' ? project.macro[code] : undefined;
  const out: number[] = [1];
  for (let i = 1; i < years.length; i++) {
    out[i] = out[i - 1] * (1 + (series?.[i] ?? 0) / 100);
  }
  return out;
}

export function MachineHoursSection({ project, update }: SectionProps) {
  const years = yearsOf(project);
  const items = project.machine_hours ?? [];
  const [view, setView] = useState<'summary' | 'card'>('summary');
  const [selectedId, setSelectedId] = useState(items[0]?.id ?? '');

  const selected = items.find((item) => item.id === selectedId);
  const activeItem = selected ?? items[0];

  const summaryRows: GridRow[] = items.map((item) => {
    const row: GridRow = {
      id: item.id,
      __selected: item.id === selectedId ? 1 : 0,
      equipment: item.equipment,
      base_hours: item.base_hours ?? 0,
      total_rate: totalRate(item),
      total_annual: totalAnnual(item),
      __duplicate: '',
      __delete: '',
    };
    for (const category of CATEGORIES) {
      row[`rate_${category.key}`] = hourlyRate(item, category.key);
    }
    return row;
  });

  const summaryColumns: Array<GridColumn | GridColumnGroup> = [
    { field: '__select', header: '', width: 48, minWidth: 40 },
    { field: 'equipment', header: 'Оборудование', width: 190 },
    {
      field: 'base_hours',
      header: 'Часы/год',
      numeric: true,
      width: 110,
    },
    {
      header: 'Руб/час',
      children: CATEGORIES.map((category) => ({
        field: `rate_${category.key}`,
        header: category.short,
        numeric: true,
        width: 150,
      })),
    },
    {
      field: 'total_rate',
      header: 'Итого, руб/час',
      numeric: true,
      width: 140,
    },
    {
      field: 'total_annual',
      header: 'Итого, тыс. руб/год',
      numeric: true,
      width: 170,
    },
    { field: '__duplicate', header: '', width: 60, minWidth: 40 },
    { field: '__delete', header: '', width: 60, minWidth: 40 },
  ];

  const cardRows: GridRow[] = activeItem
    ? CATEGORIES.map((category) => ({
        id: category.key,
        category: category.label,
        annual_input: categoryAnnualInput(activeItem, category.key),
        power_kw:
          category.key === 'electricity' ? (activeItem.power_kw ?? 0) : '',
        tariff:
          category.key === 'electricity' ? (activeItem.tariff ?? 0) : '',
        index:
          activeItem.indexes?.[category.key] ??
          activeItem.index_indicator ??
          'PPI',
        rate: hourlyRate(activeItem, category.key),
        annual: annualCost(activeItem, category.key),
      }))
    : [];

  const cardColumns: GridColumn[] = [
    { field: 'category', header: 'Категория', width: 360 },
    {
      field: 'annual_input',
      header: 'Годовые затраты, тыс. руб.',
      editable: true,
      numeric: true,
      width: 190,
    },
    {
      field: 'power_kw',
      header: 'Мощность, кВт',
      editable: true,
      numeric: true,
      width: 120,
    },
    {
      field: 'tariff',
      header: 'Тариф, руб/кВт·ч',
      editable: true,
      numeric: true,
      width: 150,
    },
    {
      field: 'index',
      header: 'Индексация',
      editable: true,
      width: 110,
      options: INDEX_OPTIONS,
    },
    { field: 'rate', header: 'Руб/час', numeric: true, width: 110 },
    { field: 'annual', header: 'Тыс. руб/год', numeric: true, width: 130 },
  ];

  const cardTotalRow: GridRow | null = activeItem
    ? {
        id: '__total',
        category: 'Итого',
        annual_input: '',
        power_kw: '',
        tariff: '',
        index: '',
        rate: totalRate(activeItem),
        annual: totalAnnual(activeItem),
      }
    : null;

  const yearRow: GridRow = { id: '__year_total', category: 'Итого' };
  if (activeItem) {
    years.forEach((year, index) => {
      const total = CATEGORIES.reduce((sum, category) => {
        const code =
          activeItem.indexes?.[category.key] ??
          activeItem.index_indicator ??
          'PPI';
        const factors = indexFactors(project, years, code);
        return sum + annualCost(activeItem, category.key) * factors[index];
      }, 0);
      yearRow[`y${year}`] = total;
    });
  }

  const yearColumns: GridColumn[] = [
    { field: 'category', header: 'Оборудование', width: 200 },
    ...years.map((year) => ({
      field: `y${year}`,
      header: String(year),
      numeric: true,
      width: 110,
    })),
  ];

  const onChangeItem = (
    id: string,
    mutate: (item: MachineHoursItem) => void,
  ) => {
    update((p) => {
      const item = (p.machine_hours ?? []).find((row) => row.id === id);
      if (item) mutate(item);
    });
  };

  const onCardChange = (rowId: string, field: string, value: unknown) => {
    if (!activeItem || rowId === '__total') return;

    onChangeItem(activeItem.id, (item) => {
      if (field === 'annual_input') {
        const amount = Number(value);
        if (rowId === 'maintenance') item.maintenance = amount;
        else if (rowId === 'repair') item.repair = amount;
        else if (rowId === 'auxiliary') item.auxiliary = amount;
        else if (rowId === 'depreciation') item.depreciation = amount;
        else if (rowId === 'building') item.building = amount;
        else if (rowId === 'other') item.other = amount;
      } else if (field === 'power_kw' && rowId === 'electricity') {
        item.power_kw = Number(value);
      } else if (field === 'tariff' && rowId === 'electricity') {
        item.tariff = Number(value);
      } else if (field === 'index') {
        item.indexes = {
          ...(item.indexes ?? {}),
          [rowId as MachineCostCategory]: String(value),
        };
      }
    });
  };

  const nextId = () => {
    const numbers = items
      .map((item) => /^MH(\d+)$/.exec(item.id)?.[1])
      .filter((value): value is string => Boolean(value))
      .map(Number);
    const max = numbers.length > 0 ? Math.max(...numbers) : items.length;
    return `MH${max + 1}`;
  };

  const addItem = () => {
    const id = nextId();
    update((p) => {
      const list = p.machine_hours ?? [];
      p.machine_hours = [
        ...list,
        {
          id,
          equipment: `Оборудование ${list.length + 1}`,
          power_kw: 0,
          base_hours: 0,
          tariff: 0,
          index_indicator: 'PPI',
        },
      ];
    });
    setSelectedId(id);
  };

  const duplicateItem = (id: string) => {
    const source = items.find((item) => item.id === id);
    if (!source) return;

    const newId = nextId();
    update((p) => {
      p.machine_hours = [
        ...(p.machine_hours ?? []),
        {
          ...structuredClone(source),
          id: newId,
          equipment: `${source.equipment} (копия)`,
        },
      ];
    });
    setSelectedId(newId);
  };

  const deleteItem = (id: string) => {
    if (!items.some((item) => item.id === id)) return;

    update((p) => {
      p.machine_hours = (p.machine_hours ?? []).filter(
        (item) => item.id !== id,
      );
    });
    setSelectedId('');
  };

  const onSummaryClick = (id: string, field: string) => {
    if (field === '__select') {
      setSelectedId(id);
      return;
    }
    if (field === '__duplicate') {
      duplicateItem(id);
      return;
    }
    if (field === '__delete') {
      deleteItem(id);
      return;
    }

    setSelectedId(id);
    setView('card');
  };

  return (
    <SectionShell
      title="Машино-часы"
      hint="Клик по строке сводной таблицы открывает карточку оборудования. Ввод часов и параметров — в карточке."
    >
      <div className="subtabs">
        <button
          className={view === 'summary' ? 'active' : ''}
          onClick={() => setView('summary')}
        >
          Сводная таблица
        </button>
        <button
          className={view === 'card' ? 'active' : ''}
          onClick={() => setView('card')}
        >
          Карточка оборудования
        </button>
      </div>

      {view === 'summary' ? (
        <>
          <div className="toolbar">
            <button onClick={addItem}>Добавить оборудование</button>
            <button onClick={() => duplicateItem(selectedId)} disabled={!selected}>
              Дублировать выбранное
            </button>
            <button onClick={() => deleteItem(selectedId)} disabled={!selected}>
              Удалить выбранное
            </button>
            <button
              onClick={() => setView('card')}
              disabled={!selected && items.length === 0}
            >
              Открыть карточку
            </button>
          </div>

          {items.length > 0 ? (
            <InputGrid
              rows={summaryRows}
              columns={summaryColumns}
              onCellChange={() => {}}
              onCellClicked={onSummaryClick}
              height={320}
            />
          ) : (
            <p className="muted small">
              Пока нет оборудования. Добавьте строку и заполните карточку.
            </p>
          )}

          <p className="muted small">
            Сводная таблица только отображает расчёт: ставки — базовый год,
            руб/час. Электроэнергия = мощность × тариф; остальные категории =
            годовые затраты × 1000 / часы. Часы в год и остальные параметры
            вводятся в карточке оборудования.
          </p>
        </>
      ) : activeItem ? (
        <>
          <div className="toolbar">
            <label className="inline-field">
              Оборудование:
              <select
                value={activeItem.id}
                onChange={(e) => setSelectedId(e.target.value)}
              >
                {items.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.equipment}
                  </option>
                ))}
              </select>
            </label>
            <label className="inline-field">
              Название:
              <input
                type="text"
                value={activeItem.equipment}
                onChange={(e) =>
                  onChangeItem(activeItem.id, (item) => {
                    item.equipment = e.target.value;
                  })
                }
              />
            </label>
            <label className="inline-field">
              Часы в год:
              <input
                type="number"
                value={activeItem.base_hours ?? 0}
                onChange={(e) =>
                  onChangeItem(activeItem.id, (item) => {
                    item.base_hours = Number(e.target.value);
                  })
                }
              />
            </label>
            <button onClick={addItem}>Добавить оборудование</button>
            <button
              onClick={() => duplicateItem(activeItem.id)}
            >
              Дублировать
            </button>
          </div>

          <InputGrid
            rows={cardTotalRow ? [...cardRows, cardTotalRow] : cardRows}
            columns={cardColumns}
            onCellChange={onCardChange}
            autoHeight
          />

          <p className="muted small">
            Для электроэнергии задаются мощность и тариф; для остальных
            категорий — годовые затраты в тыс. руб. Руб/час считается
            автоматически. Индексация задаётся по каждой категории.
          </p>
          <p className="muted small">
            Электроэнергия в карточке — оценка по базовым часам. В
            производственных накладных она пересчитывается по времени цикла и
            объёму из техпроцесса.
          </p>

          <h4 className="subhead">Стоимость по годам, тыс. руб.</h4>
          <InputGrid
            rows={[yearRow]}
            columns={yearColumns}
            onCellChange={() => {}}
            autoHeight
          />
        </>
      ) : (
        <p className="muted small">
          Нет оборудования. Вернитесь в сводную таблицу и добавьте строку.
        </p>
      )}
    </SectionShell>
  );
}
