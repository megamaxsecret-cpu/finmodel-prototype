import { useState } from 'react';
import type { MachineHoursItem, SampleProject } from '../../types';
import { InputGrid, type GridColumn, type GridRow } from '../InputGrid';
import { yearsOf } from '../utils';
import { SectionShell, type SectionProps } from './common';

const INDEX_OPTIONS = ['PPI', 'CPI', 'WAGE_INDEX', 'NONE'];

function indexFactors(
  project: SampleProject,
  years: number[],
  code: string | undefined,
): number[] {
  const series =
    code && code !== 'NONE' ? project.macro[code] : undefined;
  const out: number[] = [1];
  for (let i = 1; i < years.length; i++) {
    out[i] = out[i - 1] * (1 + (series?.[i] ?? 0) / 100);
  }
  return out;
}

function baseElectricityCost(item: MachineHoursItem): number {
  return ((item.power_kw ?? 0) * (item.base_hours ?? 0) * (item.tariff ?? 0)) / 1000;
}

export function MachineHoursSection({ project, update }: SectionProps) {
  const years = yearsOf(project);
  const items = project.machine_hours ?? [];
  const [selectedId, setSelectedId] = useState(items[0]?.id ?? '');
  const selected = items.find((item) => item.id === selectedId);

  const rows: GridRow[] = items.map((item) => ({
    id: item.id,
    __selected: item.id === selectedId ? 1 : 0,
    equipment: item.equipment,
    power_kw: item.power_kw ?? 0,
    base_hours: item.base_hours ?? 0,
    tariff: item.tariff ?? 0,
    index_indicator: item.index_indicator ?? 'PPI',
    base_cost: baseElectricityCost(item),
    __duplicate: '',
    __delete: '',
  }));

  const columns: GridColumn[] = [
    { field: '__select', header: '', width: 48, minWidth: 40 },
    { field: 'equipment', header: 'Оборудование', editable: true, width: 200 },
    {
      field: 'power_kw',
      header: 'Мощность, кВт',
      editable: true,
      numeric: true,
      width: 130,
    },
    {
      field: 'base_hours',
      header: 'Часы в базовом году',
      editable: true,
      numeric: true,
      width: 160,
    },
    {
      field: 'tariff',
      header: 'Тариф, руб/кВт·ч',
      editable: true,
      numeric: true,
      width: 150,
    },
    {
      field: 'index_indicator',
      header: 'Индексация',
      editable: true,
      width: 130,
      options: INDEX_OPTIONS,
    },
    {
      field: 'base_cost',
      header: 'Электроэнергия, базовый год',
      numeric: true,
      width: 190,
    },
    { field: '__duplicate', header: '', width: 60, minWidth: 40 },
    { field: '__delete', header: '', width: 60, minWidth: 40 },
  ];

  const electricityRows: GridRow[] = items.map((item) => {
    const factors = indexFactors(project, years, item.index_indicator);
    const base = baseElectricityCost(item);
    const row: GridRow = { id: `e-${item.id}`, equipment: item.equipment };
    years.forEach((year, index) => {
      row[`e${year}`] = base * factors[index];
    });
    return row;
  });

  const totalRow: GridRow = { id: 'e-total', equipment: 'Итого' };
  years.forEach((year, index) => {
    totalRow[`e${year}`] = items.reduce((sum, item) => {
      const factors = indexFactors(project, years, item.index_indicator);
      return sum + baseElectricityCost(item) * factors[index];
    }, 0);
  });

  const electricityColumns: GridColumn[] = [
    { field: 'equipment', header: 'Оборудование', width: 200 },
    ...years.map((year) => ({
      field: `e${year}`,
      header: String(year),
      numeric: true,
      width: 110,
    })),
  ];

  const onChange = (id: string, field: string, value: unknown) => {
    update((p) => {
      const item = (p.machine_hours ?? []).find((row) => row.id === id);
      if (!item) return;

      if (field === 'equipment') item.equipment = String(value);
      else if (field === 'power_kw') item.power_kw = Number(value);
      else if (field === 'base_hours') item.base_hours = Number(value);
      else if (field === 'tariff') item.tariff = Number(value);
      else if (field === 'index_indicator') {
        item.index_indicator = String(value);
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

  const onClick = (id: string, field: string) => {
    if (field === '__select') setSelectedId(id);
    else if (field === '__duplicate') duplicateItem(id);
    else if (field === '__delete') deleteItem(id);
  };

  return (
    <SectionShell
      title="Машино-часы"
      hint="Расчёт для базового года: мощность, часы и тариф. По годам стоимость электроэнергии индексируется."
    >
      <div className="toolbar">
        <button onClick={addItem}>Добавить оборудование</button>
        <button onClick={() => duplicateItem(selectedId)} disabled={!selected}>
          Дублировать выбранное
        </button>
        <button onClick={() => deleteItem(selectedId)} disabled={!selected}>
          Удалить выбранное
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
        Электроэнергия (базовый год) = мощность × часы × тариф / 1000, тыс.
        руб. Часы берутся за базовый год ({years[0]}) и не задаются по годам.
        Мощность подтягивается в «Техпроцесс» по названию оборудования.
      </p>

      <h4 className="subhead">Электроэнергия по годам, тыс. руб.</h4>
      {items.length > 0 ? (
        <InputGrid
          rows={[...electricityRows, totalRow]}
          columns={electricityColumns}
          onCellChange={() => {}}
          autoHeight
        />
      ) : (
        <p className="muted small">
          Пока нет оборудования. Добавьте строку и заполните базовые параметры.
        </p>
      )}

      <p className="muted small">
        Стоимость по годам = стоимость базового года × индекс. Индекс задаётся
        по статье: <code>PPI</code>, <code>CPI</code>,{' '}
        <code>WAGE_INDEX</code> или <code>NONE</code>. Стоимость
        электроэнергии — справочный расчёт и пока не включается в COGS.
      </p>
    </SectionShell>
  );
}
