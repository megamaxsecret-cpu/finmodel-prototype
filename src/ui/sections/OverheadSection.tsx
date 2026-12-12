import { useState } from 'react';
import type { OverheadItem } from '../../types';
import { InputGrid, type GridColumn, type GridRow } from '../InputGrid';
import { yearsOf } from '../utils';
import { SectionShell, type SectionProps } from './common';

const DRIVERS: OverheadItem['driver'][] = [
  'fixed',
  'per_unit',
  'per_machine_hour',
  'per_labor_hour',
  'pct_of_direct_labor',
];

const METHODOLOGY: string[][] = [
  [
    'Электроэнергия',
    'Мощность (кВт) × цикл net (с) / 3600 / штук за цикл × объём × тариф / 1000. Оборудование и цикл — из «Техпроцесса», мощность и тариф — из «Машино-часов».',
  ],
  [
    'Обслуживание оборудования',
    'Годовые затраты из карточки оборудования (категория «Обслуживание») × индекс категории.',
  ],
  [
    'Ремонт оборудования',
    'Годовые затраты из карточки оборудования (категория «Ремонт») × индекс категории.',
  ],
  [
    'Вспомогательные материалы',
    'Годовые затраты из карточки оборудования (категория «Вспомогательные материалы») × индекс категории.',
  ],
  [
    'Прочее (машино-часы)',
    'Годовые затраты из карточки оборудования (категория «Прочее») × индекс категории.',
  ],
];

export function OverheadSection({ project, update, result }: SectionProps) {
  const years = yearsOf(project);
  const [selectedIndex, setSelectedIndex] = useState(0);

  const items = project.overhead;
  const selected = items[selectedIndex];

  const breakdown = result?.overheadBreakdown ?? [];

  const summaryRows: GridRow[] = breakdown.map((component, index) => {
    const row: GridRow = {
      id: component.key || `component-${index}`,
      name: component.label,
      type: component.type === 'calculated' ? 'Расчётная' : 'Ручная',
      total: component.values.reduce((sum, value) => sum + value, 0),
    };
    years.forEach((year, i) => {
      row[`y${year}`] = component.values[i] ?? 0;
    });
    return row;
  });

  const totalRow: GridRow = { id: '__total', name: 'Итого', type: '' };
  years.forEach((year, i) => {
    totalRow[`y${year}`] = breakdown.reduce(
      (sum, component) => sum + (component.values[i] ?? 0),
      0,
    );
  });
  totalRow.total = breakdown.reduce(
    (sum, component) =>
      sum + component.values.reduce((inner, value) => inner + value, 0),
    0,
  );

  const summaryColumns: GridColumn[] = [
    { field: 'name', header: 'Статья', width: 280 },
    { field: 'type', header: 'Тип', width: 110 },
    ...years.map((year) => ({
      field: `y${year}`,
      header: String(year),
      numeric: true,
      width: 110,
    })),
    { field: 'total', header: 'Итого', numeric: true, width: 130 },
  ];

  const rows: GridRow[] = items.map((item, index) => ({
    id: String(index),
    __selected: index === selectedIndex ? 1 : 0,
    name: item.name,
    driver: item.driver,
    value: item.value,
    __duplicate: '',
    __delete: '',
  }));

  const columns: GridColumn[] = [
    { field: '__select', header: '', width: 48, minWidth: 40 },
    { field: 'name', header: 'Статья', editable: true, width: 250 },
    {
      field: 'driver',
      header: 'Драйвер',
      editable: true,
      width: 200,
      options: DRIVERS,
    },
    {
      field: 'value',
      header: 'Значение',
      editable: true,
      numeric: true,
      width: 140,
    },
    { field: '__duplicate', header: '', width: 60, minWidth: 40 },
    { field: '__delete', header: '', width: 60, minWidth: 40 },
  ];

  const onChange = (rowId: string, field: string, value: unknown) => {
    const index = Number(rowId);
    update((p) => {
      const item = p.overhead[index];
      if (!item) return;

      if (field === 'name') item.name = String(value);
      else if (field === 'driver') {
        item.driver = String(value) as OverheadItem['driver'];
      } else if (field === 'value') item.value = Number(value);
    });
  };

  const addItem = () => {
    const index = items.length;
    update((p) => {
      p.overhead.push({
        name: `Новая статья ${index + 1}`,
        driver: 'fixed',
        value: 0,
      });
    });
    setSelectedIndex(index);
  };

  const duplicateItem = (rowId: string) => {
    const source = items[Number(rowId)];
    if (!source) return;

    const index = items.length;
    update((p) => {
      p.overhead.push({
        ...structuredClone(source),
        name: `${source.name} (копия)`,
      });
    });
    setSelectedIndex(index);
  };

  const deleteItem = (rowId: string) => {
    const index = Number(rowId);
    if (!items[index]) return;

    update((p) => {
      p.overhead.splice(index, 1);
    });
    setSelectedIndex(0);
  };

  const onClick = (rowId: string, field: string) => {
    if (field === '__select') setSelectedIndex(Number(rowId));
    else if (field === '__duplicate') duplicateItem(rowId);
    else if (field === '__delete') deleteItem(rowId);
  };

  return (
    <SectionShell
      title="Производственные накладные"
      hint="Производственные накладные по годам: расчётные статьи из техпроцесса и машино-часов плюс ручные статьи на этой вкладке."
    >
      <h4 className="subhead">Сводная таблица по годам, тыс. руб.</h4>
      <InputGrid
        rows={[...summaryRows, totalRow]}
        columns={summaryColumns}
        onCellChange={() => {}}
        autoHeight
      />

      <h4 className="subhead">Расчётные накладные: методика</h4>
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
        Амортизация оборудования и здания в накладные не включается, чтобы не
        дублировать отдельную строку «Амортизация» в отчёте о прибыли.
      </p>

      <h4 className="subhead">Ручные накладные</h4>
      <div className="toolbar">
        <button onClick={addItem}>Добавить статью</button>
        <button
          onClick={() => duplicateItem(selected ? String(selectedIndex) : '')}
          disabled={!selected}
        >
          Дублировать выбранную
        </button>
        <button
          onClick={() => deleteItem(selected ? String(selectedIndex) : '')}
          disabled={!selected}
        >
          Удалить выбранную
        </button>
      </div>

      <InputGrid
        rows={rows}
        columns={columns}
        onCellChange={onChange}
        onCellClicked={onClick}
        height={280}
      />

      <p className="muted small">
        Драйверы: <code>fixed</code> — фиксированная сумма;{' '}
        <code>per_unit</code> — на единицу продукции;{' '}
        <code>per_machine_hour</code> — на машино-час (базовые часы из
        «Машино-часов»); <code>per_labor_hour</code> — на нормо-час;{' '}
        <code>pct_of_direct_labor</code> — % от прямого труда.
      </p>
      <p className="muted small">
        Техпроцесс сейчас справочный, поэтому <code>per_labor_hour</code> в
        расчёте даёт 0. Электроэнергия рассчитывается автоматически и в ручной
        таблице не задаётся.
      </p>
    </SectionShell>
  );
}
