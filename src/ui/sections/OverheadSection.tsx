import { useState } from 'react';
import type { OverheadCategory, OverheadItem } from '../../types';
import { OVERHEAD_CATEGORIES } from '../../overheadCategories';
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
  const [selectedIndex, setSelectedIndex] = useState(0);

  const items = project.overhead;
  const selected = items[selectedIndex];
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

  const indent = (level: number) => '\u00A0\u00A0'.repeat(level);

  const makeRow = (id: string, name: string, values: number[]): GridRow => {
    const row: GridRow = {
      id,
      name,
      total: values.reduce((sum, value) => sum + value, 0),
    };
    years.forEach((year, index) => {
      row[`y${year}`] = values[index] ?? 0;
    });
    return row;
  };

  const summaryRows: GridRow[] = [
    makeRow('labor', 'Оплата труда, вкл. налоги', laborValues),
    makeRow('depreciation', 'Амортизация', depreciationValues),
    makeRow('other-total', 'Прочие ПНР, вкл.', otherTotalValues),
    ...OVERHEAD_CATEGORIES.map((category) =>
      makeRow(
        `cat-${category.key}`,
        `${indent(1)}${category.label}`,
        categoryValues.get(category.key) ?? [],
      ),
    ),
    makeRow('total', 'Итого ПНР', totalValues),
  ];

  const summaryColumns: GridColumn[] = [
    { field: 'name', header: 'Статья', width: 330 },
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
    category: item.category ?? 'Прочие',
    driver: item.driver,
    value: item.value,
    __duplicate: '',
    __delete: '',
  }));

  const columns: GridColumn[] = [
    { field: '__select', header: '', width: 48, minWidth: 40 },
    { field: 'name', header: 'Статья', editable: true, width: 230 },
    {
      field: 'category',
      header: 'Категория',
      editable: true,
      width: 240,
      options: CATEGORY_OPTIONS,
    },
    {
      field: 'driver',
      header: 'Драйвер',
      editable: true,
      width: 190,
      options: DRIVERS,
    },
    {
      field: 'value',
      header: 'Значение',
      editable: true,
      numeric: true,
      width: 130,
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
      else if (field === 'category') item.category = String(value);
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
        category: 'Прочие',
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
      hint="Структура ПНР: оплата труда, амортизация и прочие ПНР по категориям. Расчётные статьи формируются из техпроцесса и машино-часов, остальные вводятся вручную."
    >
      <h4 className="subhead">Структура ПНР по годам, тыс. руб.</h4>
      <InputGrid
        rows={summaryRows}
        columns={summaryColumns}
        onCellChange={() => {}}
        autoHeight
      />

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
        расчёте даёт 0. Электроэнергия рассчитывается автоматически.
      </p>
    </SectionShell>
  );
}
