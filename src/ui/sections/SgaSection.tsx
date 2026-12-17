import { useState } from 'react';
import type { SgaCategory, SgaItem } from '../../types';
import {
  SGA_CATEGORIES,
  SGA_MARKETING_CHILDREN,
  SGA_TOP_CATEGORIES,
} from '../../sgaCategories';
import { InputGrid, type GridColumn, type GridRow } from '../InputGrid';
import { SummaryTable, type SummaryNode } from '../SummaryTable';
import { yearsOf } from '../utils';
import { SectionShell, type SectionProps } from './common';

const DRIVERS: SgaItem['driver'][] = ['fixed', 'pct_revenue', 'per_unit'];
const CATEGORY_OPTIONS = SGA_CATEGORIES.map((category) => category.label);

export function SgaSection({ project, update, result }: SectionProps) {
  const years = yearsOf(project);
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
  const laborValues = series(resultRows.map((row) => row.sgaPersonnel));
  const payrollValues = series(resultRows.map((row) => row.sgaPayrollBase));
  const fotValues = series(resultRows.map((row) => row.sgaFot));
  const incentivesValues = series(
    resultRows.map((row) => row.sgaIncentives),
  );
  const vacationValues = series(resultRows.map((row) => row.sgaVacation));
  const vacationReserveValues = series(
    resultRows.map((row) => row.sgaVacationReserve),
  );
  const nonWorkedValues = series(resultRows.map((row) => row.sgaNonWorked));
  const otherAccrualsValues = series(
    resultRows.map((row) => row.sgaOtherAccruals),
  );
  const socialValues = series(resultRows.map((row) => row.sgaSocial));
  const bonusReserveValues = series(
    resultRows.map((row) => row.sgaBonusReserve),
  );
  const otherPersonnelValues = series(
    resultRows.map((row) => row.sgaOtherPersonnel),
  );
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

  const marketingValues = (categoryValues.get('marketing') ?? []).map(
    (value, index) =>
      value +
      SGA_MARKETING_CHILDREN.reduce(
        (sum, child) =>
          sum + (categoryValues.get(child.key)?.[index] ?? 0),
        0,
      ),
  );

  const categoryNodes: SummaryNode[] = SGA_TOP_CATEGORIES.map((category) => {
    if (category.key === 'marketing') {
      return {
        id: 'sga-cat-marketing',
        label: 'Маркетинговые услуги',
        values: marketingValues,
        children: SGA_MARKETING_CHILDREN.map((child) => ({
          id: `sga-cat-${child.key}`,
          label: child.label,
          values: categoryValues.get(child.key) ?? [],
        })),
      };
    }
    return {
      id: `sga-cat-${category.key}`,
      label: category.label,
      values: categoryValues.get(category.key) ?? [],
    };
  });

  const summaryNodes: SummaryNode[] = [
    {
      id: 'sga-labor',
      label: 'Оплата труда, вкл. налоги',
      values: laborValues,
      children: [
        {
          id: 'sga-payroll',
          label: 'ФОТ',
          values: fotValues,
          children: [
            {
              id: 'sga-worked',
              label: 'Оплата за отработанное время',
              values: payrollValues,
            },
            {
              id: 'sga-incentives',
              label: 'Поощрительные выплаты',
              values: incentivesValues,
            },
            {
              id: 'sga-vacation',
              label: 'Оплата отпусков',
              values: vacationValues,
            },
            {
              id: 'sga-vacation-reserve',
              label: 'Резерв на отпуска',
              values: vacationReserveValues,
            },
            {
              id: 'sga-nonworked',
              label: 'Оплата за неотработанное время (кроме отпусков)',
              values: nonWorkedValues,
            },
            {
              id: 'sga-other-accruals',
              label: 'Прочие виды начислений',
              values: otherAccrualsValues,
            },
          ],
        },
        {
          id: 'sga-bonus-reserve',
          label: 'Резерв на премию по итогам года с ЕСН',
          values: bonusReserveValues,
        },
        {
          id: 'sga-social',
          label: 'Страховые взносы',
          values: socialValues,
        },
        {
          id: 'sga-other-personnel',
          label: 'Прочие расходы на персонал',
          values: otherPersonnelValues,
        },
      ],
    },
    {
      id: 'sga-depreciation',
      label: 'Амортизация',
      values: depreciationValues,
    },
    {
      id: 'sga-other',
      label: 'Прочие, вкл.',
      values: otherValues,
      children: categoryNodes,
    },
    {
      id: 'sga-total',
      label: 'Итого SG&A',
      values: totalValues,
      bold: true,
    },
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
      percent: (data) => data.driver === 'pct_revenue',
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
      <h4 className="subhead">Структура SG&A по годам, тыс. руб.</h4>
      <SummaryTable years={years} nodes={summaryNodes} />
      <p className="muted small">
        Оплата труда и накладные расходы на персонал ведутся в разделе
        «Персонал», категория «Коммерческие и административные», на одного
        сотрудника. Базовая оплата за отработанное время рассчитывается по
        ролям; остальные компоненты вводятся в таблице «Накладные расходы на
        персонал».
      </p>
      <p className="muted small">
        Амортизация — из CAPEX (НМА и прочие группы). В P&L она показывается
        справочно и вычитается отдельной строкой после EBITDA. Прочие расходы —
        ручные статьи с драйверами из таблицы ниже.
      </p>
      <p className="muted small">
        Транспортные расходы учитываются в прямой себестоимости P&L и в этой
        структуре не дублируются.
      </p>

      <h4 className="subhead">Ручные статьи</h4>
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
    </SectionShell>
  );
}
