import { useState } from 'react';
import type { OverheadItem } from '../../types';
import { InputGrid, type GridColumn, type GridRow } from '../InputGrid';
import { fmt } from '../utils';
import { SectionShell, type SectionProps } from './common';

const DRIVERS: OverheadItem['driver'][] = [
  'fixed',
  'per_unit',
  'per_machine_hour',
  'per_labor_hour',
  'pct_of_direct_labor',
  'electricity',
];

export function OverheadSection({ project, update, result }: SectionProps) {
  const [selectedIndex, setSelectedIndex] = useState(0);

  const items = project.overhead;
  const selected = items[selectedIndex];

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
    { field: 'name', header: 'Статья', editable: true, width: 240 },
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
      hint="Статьи и драйверы начисления. Значения индексируются по CPI, электроэнергия — по индексу из карточки оборудования."
    >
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
        height={300}
      />

      <p className="muted small">
        Драйверы: <code>fixed</code> — фиксированная сумма;{' '}
        <code>per_unit</code> — на единицу продукции;{' '}
        <code>per_machine_hour</code> — на машино-час;{' '}
        <code>per_labor_hour</code> — на нормо-час;{' '}
        <code>pct_of_direct_labor</code> — % от прямого труда;{' '}
        <code>electricity</code> — расчёт по техпроцессу и машино-часам
        (значение не используется).
      </p>
      {result?.rows[0] && (
        <p className="muted small">
          Электроэнергия за {result.rows[0].year}:{' '}
          {fmt(result.rows[0].electricityCost)} тыс. руб. Оборудование и время
          цикла берутся из «Техпроцесса», мощность и тариф — из «Машино-часов».
        </p>
      )}
      <p className="muted small">
        Техпроцесс сейчас справочный, поэтому драйверы{' '}
        <code>per_machine_hour</code> и <code>per_labor_hour</code> в расчёте
        дают 0.
      </p>
    </SectionShell>
  );
}
