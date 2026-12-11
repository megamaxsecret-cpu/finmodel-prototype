import { useState } from 'react';
import {
  InputGrid,
  type CellPaste,
  type GridColumn,
  type GridRow,
} from '../InputGrid';
import { ReadOnlyTable, SectionShell, type SectionProps } from './common';
import { fmt, yearsOf } from '../utils';

export function CapacitySection({ project, update, result }: SectionProps) {
  const years = yearsOf(project);
  const [utilizationYear, setUtilizationYear] = useState(
    project.project.start_year,
  );

  const rows: GridRow[] = project.products.map((product) => {
    const row: GridRow = {
      id: product.id,
      customer: product.customer ?? '',
      code: product.id,
      name: product.name,
      uom: product.uom,
    };
    years.forEach((year, i) => {
      row[`c${year}`] = product.capacity[i] ?? 0;
    });
    return row;
  });

  const columns: GridColumn[] = [
    { field: 'customer', header: 'Заказчик', width: 140 },
    { field: 'code', header: 'Код', width: 60, minWidth: 50 },
    { field: 'name', header: 'Продукт', width: 140 },
    { field: 'uom', header: 'UoM', width: 70 },
    ...years.map((year) => ({
      field: `c${year}`,
      header: String(year),
      editable: true,
      numeric: true,
      width: 90,
    })),
  ];

  const onChange = (id: string, field: string, value: unknown) => {
    const year = Number(field.slice(1));
    update((p) => {
      const product = p.products.find((x) => x.id === id);
      if (!product) return;
      const idx = year - p.project.start_year;
      if (idx >= 0 && idx < product.capacity.length) {
        product.capacity[idx] = Number(value);
      }
    });
  };

  const applyPaste = (changes: CellPaste[]) => {
    update((p) => {
      for (const change of changes) {
        if (!change.field.startsWith('c')) continue;

        const year = Number(change.field.slice(1));
        if (!Number.isFinite(year)) continue;

        const product = p.products.find((x) => x.id === change.rowId);
        if (!product) continue;

        const idx = year - p.project.start_year;
        const value = Number(change.value);
        if (
          idx >= 0 &&
          idx < product.capacity.length &&
          Number.isFinite(value)
        ) {
          product.capacity[idx] = value;
        }
      }
    });
  };

  const utilizationIndex = utilizationYear - project.project.start_year;
  const yearMetrics = result?.productMetrics.find(
    (metricYear) => metricYear.year === utilizationYear,
  );

  const utilization = project.products.map((product) => {
    const metric = yearMetrics?.products.find(
      (item) => item.productId === product.id,
    );
    const effective = metric?.volume ?? 0;
    const capacity = product.capacity[utilizationIndex] ?? 0;
    const utilizationPct = capacity > 0 ? (effective / capacity) * 100 : 0;
    const free = capacity - effective;
    const rampLimit =
      capacity * ((product.ramp_up_pct[utilizationIndex] ?? 100) / 100);
    const status =
      capacity <= 0 && effective > 0
        ? 'нет мощности'
        : effective > capacity
          ? 'перегруз'
          : 'OK';

    return {
      product,
      effective,
      capacity,
      utilizationPct,
      free,
      rampLimit,
      status,
    };
  });

  const totalCapacity = utilization.reduce(
    (sum, item) => sum + item.capacity,
    0,
  );
  const totalEffective = utilization.reduce(
    (sum, item) => sum + item.effective,
    0,
  );
  const averageUtilization =
    totalCapacity > 0 ? (totalEffective / totalCapacity) * 100 : 0;
  const overCapacityCount = utilization.filter(
    (item) => item.effective > item.capacity,
  ).length;

  const utilizationRows = utilization.map((item) => [
    item.product.customer ?? '',
    item.product.id,
    item.product.name,
    item.effective,
    item.capacity,
    `${fmt(item.utilizationPct)}%`,
    item.free,
    item.rampLimit,
    item.status,
  ]);

  return (
    <SectionShell
      title="Мощности"
      hint="Справочно: мощность не влияет на финансовый расчёт. Ramp-up используется как справочный лимит."
    >
      <InputGrid
        rows={rows}
        columns={columns}
        onCellChange={onChange}
        onPasteCells={applyPaste}
        height={260}
      />

      <h4 className="subhead">Загрузка мощности (справочно)</h4>
      <div className="toolbar">
        <label className="inline-field">
          Год:
          <select
            value={utilizationYear}
            onChange={(e) => setUtilizationYear(Number(e.target.value))}
          >
            {(result?.years ?? years).map((year) => (
              <option key={year} value={year}>
                {year}
              </option>
            ))}
          </select>
        </label>
        {result && (
          <span className="muted small">Сценарий: {result.scenarioName}</span>
        )}
      </div>

      <div className="kpi-grid compact">
        <div className="kpi">
          <div className="label">Суммарная мощность</div>
          <div className="value">{fmt(totalCapacity)}</div>
        </div>
        <div className="kpi">
          <div className="label">Эффективный объём</div>
          <div className="value">{fmt(totalEffective)}</div>
        </div>
        <div className="kpi">
          <div className="label">Средняя загрузка</div>
          <div className="value">{fmt(averageUtilization)}%</div>
        </div>
        <div className="kpi">
          <div className="label">Продукты с перегрузом</div>
          <div className="value">{overCapacityCount}</div>
        </div>
      </div>

      <ReadOnlyTable
        headers={[
          'Заказчик',
          'Код',
          'Продукт',
          'Эфф. объём',
          'Мощность',
          'Загрузка',
          'Свободно',
          'Ramp-up лимит',
          'Статус',
        ]}
        rows={utilizationRows}
      />

      <p className="muted small">
        Мощность и ramp-up не влияют на финансовый расчёт. Загрузка =
        эффективный объём / мощность. Ramp-up лимит = мощность × ramp-up.
        Суммарные KPI корректны при одинаковых единицах измерения.
      </p>
    </SectionShell>
  );
}
