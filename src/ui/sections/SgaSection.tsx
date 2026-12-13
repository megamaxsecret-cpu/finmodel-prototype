import { useState } from 'react';
import type { SgaCategory, SgaItem } from '../../types';
import {
  SGA_CATEGORIES,
  SGA_MARKETING_CHILDREN,
  SGA_TOP_CATEGORIES,
} from '../../sgaCategories';
import { InputGrid, type GridColumn, type GridRow } from '../InputGrid';
import { yearsOf } from '../utils';
import { SectionShell, type SectionProps } from './common';

const DRIVERS: SgaItem['driver'][] = ['fixed', 'pct_revenue', 'per_unit'];
const CATEGORY_OPTIONS = SGA_CATEGORIES.map((category) => category.label);

export function SgaSection({ project, update, result }: SectionProps) {
  const years = yearsOf(project);
  const [view, setView] = useState<'structure' | 'manual'>('structure');
  const [selectedId, setSelectedId] = useState('');
  const resultRows = result?.rows ?? [];
  const breakdown = result?.sgaBreakdown ?? [];

  const visibleItems = project.sga
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => item.group !== 'transport');
  const selected = visibleItems.find(
    ({ index }) => String(index) === selectedId,
  )?.item;

  const categoryValues = new Map<SgaCategory, number[]>();
  for (const category of SGA_CATEGORIES) {
    categoryValues.set(category.key, new Array(years.length).fill(0));
  }
  for (const component of breakdown) {
    const target =
      categoryValues.get(component.category) ??
      categoryValues.get('other_admin')!;
    for (let i = 0; i < years.length; i++) {
      target[i] += component.values[i] ?? 0;
    }
  }

  const series = (values: number[]) =>
    years.map((_, index) => values[index] ?? 0);
  const zeros = years.map(() => 0);
  const laborValues = series(resultRows.map((row) => row.sgaPersonnel));
  const payrollValues = series(resultRows.map((row) => row.sgaPayrollBase));
  const socialValues = series(resultRows.map((row) => row.sgaSocial));
  const depreciationValues = series(
    resultRows.map((row) => row.sgaDepreciation),
  );
  const otherValues = series(resultRows.map((row) => row.sgaOther));
  const totalValues = years.map(
    (_, index) =>
      laborValues[index] +
      depreciationValues[index] +
      otherValues[index],
  );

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

  const marketingValues = (categoryValues.get('marketing') ?? []).map(
    (value, index) =>
      value +
      SGA_MARKETING_CHILDREN.reduce(
        (sum, child) =>
          sum + (categoryValues.get(child.key)?.[index] ?? 0),
        0,
      ),
  );

  const categoryRows: GridRow[] = [];
  for (const category of SGA_TOP_CATEGORIES) {
    if (category.key === 'marketing') {
      categoryRows.push(
        makeRow('sga-cat-marketing', '— Маркетинговые услуги', marketingValues),
      );
      for (const child of SGA_MARKETING_CHILDREN) {
        categoryRows.push(
          makeRow(
            `sga-cat-${child.key}`,
            `—— ${child.label}`,
            categoryValues.get(child.key) ?? [],
          ),
        );
      }
    } else {
      categoryRows.push(
        makeRow(
          `sga-cat-${category.key}`,
          `— ${category.label}`,
          categoryValues.get(category.key) ?? [],
        ),
      );
    }
  }

  const summaryRows: GridRow[] = [
    makeRow('sga-labor', 'Оплата труда, вкл. налоги', laborValues),
    makeRow('sga-payroll', '— ФОТ', payrollValues),
    makeRow('sga-worked', '—— Оплата за отработанное время', payrollValues),
    makeRow('sga-incentives', '—— Поощрительные выплаты', zeros),
    makeRow('sga-vacation', '—— Оплата отпусков', zeros),
    makeRow('sga-vacation-reserve', '—— Резерв на отпуска', zeros),
    makeRow(
      'sga-nonworked',
      '—— Оплата за неотработанное время (кроме отпусков)',
      zeros,
    ),
    makeRow('sga-other-accruals', '—— Прочие виды начислений', zeros),
    makeRow(
      'sga-bonus-reserve',
      '— Резерв на премию по итогам года с ЕСН',
      zeros,
    ),
    makeRow('sga-social', '— Страховые взносы', socialValues),
    makeRow('sga-other-personnel', '— Прочие расходы на персонал', zeros),
    makeRow('sga-depreciation', 'Амортизация', depreciationValues),
    makeRow('sga-other', 'Прочие, вкл.', otherValues),
    ...categoryRows,
    makeRow('sga-total', 'Итого SG&A', totalValues),
  ];

  const summaryColumns: GridColumn[] = [
    { field: 'name', header: 'Статья', width: 380 },
    ...years.map((year) => ({
      field: `y${year}`,
      header: String(year),
      numeric: true,
      width: 110,
    })),
    { field: 'total', header: 'Итого', numeric: true, width: 130 },
  ];

  const rows: GridRow[] = visibleItems.map(({ item, index }) => ({
    id: String(index),
    __selected: String(index) === selectedId ? 1 : 0,
    name: item.name,
    category: item.category ?? 'Прочие управленческие расходы',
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
      width: 260,
      options: CATEGORY_OPTIONS,
    },
    {
      field: 'driver',
      header: 'Драйвер',
      editable: true,
      width: 160,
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
      const item = p.sga[index];
      if (!item) return;

      if (field === 'name') item.name = String(value);
      else if (field === 'category') item.category = String(value);
      else if (field === 'driver') {
        item.driver = String(value) as SgaItem['driver'];
      } else if (field === 'value') item.value = Number(value);
    });
  };

  const addItem = () => {
    const index = project.sga.length;
    update((p) => {
      p.sga.push({
        name: `Новая статья ${index + 1}`,
        category: 'Прочие управленческие расходы',
        driver: 'fixed',
        value: 0,
      });
    });
    setSelectedId(String(index));
  };

  const duplicateItem = (rowId: string) => {
    const index = Number(rowId);
    const source = project.sga[index];
    if (!source) return;

    const newIndex = project.sga.length;
    update((p) => {
      p.sga.push({
        ...structuredClone(source),
        name: `${source.name} (копия)`,
      });
    });
    setSelectedId(String(newIndex));
  };

  const deleteItem = (rowId: string) => {
    const index = Number(rowId);
    if (!project.sga[index]) return;

    update((p) => {
      p.sga.splice(index, 1);
    });
    setSelectedId('');
  };

  const onClick = (rowId: string, field: string) => {
    if (field === '__select') setSelectedId(rowId);
    else if (field === '__duplicate') duplicateItem(rowId);
    else if (field === '__delete') deleteItem(rowId);
  };

  return (
    <SectionShell
      title="Коммерческие и административные"
      hint="Структура SG&A по годам: оплата труда, амортизация и прочие расходы по категориям. Ручные статьи вводятся с категорией и драйвером."
    >
      <div className="subtabs">
        <button
          type="button"
          className={view === 'structure' ? 'active' : ''}
          onClick={() => setView('structure')}
        >
          Структура SG&A
        </button>
        <button
          type="button"
          className={view === 'manual' ? 'active' : ''}
          onClick={() => setView('manual')}
        >
          Ручные статьи
        </button>
      </div>

      {view === 'structure' ? (
        <>
          <InputGrid
            rows={summaryRows}
            columns={summaryColumns}
            onCellChange={() => {}}
            autoHeight
          />
          <p className="muted small">
            Оплата труда и взносы ведутся в разделе «Персонал», категория
            «Коммерческие и административные».
            Детализация ФОТ пока справочная: базовая оплата отнесена на
            «Оплата за отработанное время», остальные компоненты равны 0.
          </p>
          <p className="muted small">
            Амортизация — из CAPEX (НМА и прочие группы). В P&L она
            показывается справочно и вычитается отдельной строкой после
            EBITDA. Прочие расходы — ручные статьи с драйверами из вкладки
            «Ручные статьи».
          </p>
          <p className="muted small">
            Транспортные расходы учитываются в прямой себестоимости P&L и в
            этой структуре не дублируются.
          </p>
        </>
      ) : (
        <>
          <div className="toolbar">
            <button onClick={addItem}>Добавить статью</button>
            <button
              onClick={() => duplicateItem(selected ? selectedId : '')}
              disabled={!selected}
            >
              Дублировать выбранную
            </button>
            <button
              onClick={() => deleteItem(selected ? selectedId : '')}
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
            height={300}
          />

          <p className="muted small">
            Драйверы: <code>fixed</code> — фиксированная сумма;{' '}
            <code>pct_revenue</code> — % от выручки;{' '}
            <code>per_unit</code> — на единицу продукции. Категория определяет
            строку в структуре SG&A.
          </p>
          <p className="muted small">
            Транспортные расходы в этой таблице не показываются — они в прямой
            себестоимости P&L.
          </p>
        </>
      )}
    </SectionShell>
  );
}
