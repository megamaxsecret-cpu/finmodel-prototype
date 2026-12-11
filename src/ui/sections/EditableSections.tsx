import { useState } from 'react';
import type { PayrollRole } from '../../types';
import {
  InputGrid,
  type CellPaste,
  type GridColumn,
  type GridRow,
} from '../InputGrid';
import { fmt, yearsOf } from '../utils';
import { FieldList, ReadOnlyTable, SectionShell, type SectionProps } from './common';

export function ProjectSection({ project }: SectionProps) {
  const p = project.project;
  const scenarios = project.scenarios ?? [];

  return (
    <SectionShell
      title="Проект и сценарии"
      hint="Базовые параметры проекта и множители сценариев. Редактирование — в следующих итерациях."
    >
      <FieldList
        items={[
          { label: 'Название', value: p.name },
          { label: 'Валюта', value: p.currency },
          { label: 'Единица', value: p.unit },
          { label: 'Горизонт', value: `${p.start_year}–${p.end_year}` },
          { label: 'Ставка дисконтирования', value: `${fmt(p.discount_rate_pct)}%` },
          { label: 'Использовать WACC', value: p.use_wacc ? 'Да' : 'Нет' },
          { label: 'Метод труда', value: p.labor_method ?? 'headcount' },
          { label: 'Ставка часа', value: p.hourly_rate ?? '—' },
        ]}
      />

      <h4 className="subhead">Сценарии</h4>
      <ReadOnlyTable
        headers={['ID', 'Название', 'Объём', 'Цена', 'Затраты', 'CAPEX', 'Δ ставки']}
        rows={scenarios.map((s) => [
          s.id,
          s.name,
          s.volume_multiplier,
          s.price_multiplier,
          s.cost_multiplier,
          s.capex_multiplier,
          s.discount_rate_delta_pct ?? 0,
        ])}
      />
    </SectionShell>
  );
}

export function WaccSection({ project }: SectionProps) {
  const w = project.wacc;
  if (!w) {
    return (
      <SectionShell title="WACC" hint="Сборка ставки дисконтирования.">
        <p className="muted">WACC не задан — используется ручная ставка проекта.</p>
      </SectionShell>
    );
  }

  const costOfEquity = w.risk_free_pct + w.beta * w.equity_premium_pct + w.country_risk_pct;
  const afterTaxDebt = w.cost_of_debt_pct * (1 - w.tax_rate_pct / 100);
  const debtShare = w.debt_share_pct / 100;
  const wacc = (1 - debtShare) * costOfEquity + debtShare * afterTaxDebt;

  return (
    <SectionShell title="WACC" hint="CAPM для equity и стоимость долга после налогового щита.">
      <FieldList
        items={[
          { label: 'Безрисковая ставка', value: `${fmt(w.risk_free_pct)}%` },
          { label: 'Премия за риск', value: `${fmt(w.equity_premium_pct)}%` },
          { label: 'Бета', value: w.beta },
          { label: 'Страновой риск', value: `${fmt(w.country_risk_pct)}%` },
          { label: 'Стоимость долга', value: `${fmt(w.cost_of_debt_pct)}%` },
          { label: 'Доля долга', value: `${fmt(w.debt_share_pct)}%` },
          { label: 'Ставка налога', value: `${fmt(w.tax_rate_pct)}%` },
          { label: 'Cost of equity', value: `${fmt(costOfEquity)}%` },
          { label: 'Долг после налога', value: `${fmt(afterTaxDebt)}%` },
          { label: 'WACC', value: `${fmt(wacc)}%` },
        ]}
      />
    </SectionShell>
  );
}

export function VolumesSection({ project, update, result }: SectionProps) {
  const years = yearsOf(project);
  const [utilizationYear, setUtilizationYear] = useState(
    project.project.start_year,
  );

  const updateSeries = (
    productId: string,
    field: string,
    value: unknown,
    key: 'volume_good' | 'probability_factor_pct' | 'capacity',
  ) => {
    const year = Number(field.slice(1));
    update((p) => {
      const product = p.products.find((x) => x.id === productId);
      if (!product) return;
      const idx = year - p.project.start_year;
      const series = product[key];
      if (idx >= 0 && idx < series.length) series[idx] = Number(value);
    });
  };

  const applyPaste = (changes: CellPaste[]) => {
    update((p) => {
      for (const change of changes) {
        const product = p.products.find((x) => x.id === change.rowId);
        if (!product) continue;

        const year = Number(change.field.slice(1));
        if (!Number.isFinite(year)) continue;
        const idx = year - p.project.start_year;
        if (idx < 0) continue;

        const value = Number(change.value);
        if (!Number.isFinite(value)) continue;

        const series = change.field.startsWith('v')
          ? product.volume_good
          : change.field.startsWith('p')
            ? product.probability_factor_pct
            : change.field.startsWith('c')
              ? product.capacity
              : null;

        if (series && idx < series.length) series[idx] = value;
      }
    });
  };

  const baseProductColumns = (): GridColumn[] => [
    { field: 'code', header: 'Код', width: 60, minWidth: 50 },
    { field: 'name', header: 'Продукт', width: 140 },
    { field: 'uom', header: 'UoM', width: 70 },
  ];

  const yearColumns = (prefix: string): GridColumn[] =>
    years.map((year) => ({
      field: `${prefix}${year}`,
      header: String(year),
      editable: true,
      numeric: true,
      width: 90,
    }));

  const volumeRows: GridRow[] = project.products.map((product) => {
    const row: GridRow = {
      id: product.id,
      customer: product.customer ?? '',
      code: product.id,
      name: product.name,
      uom: product.uom,
    };
    years.forEach((year, i) => {
      row[`v${year}`] = product.volume_good[i] ?? 0;
    });
    return row;
  });

  const volumeColumns: GridColumn[] = [
    { field: 'customer', header: 'Заказчик', width: 140 },
    ...baseProductColumns(),
    ...yearColumns('v'),
  ];

  const probabilityRows: GridRow[] = project.products.map((product) => {
    const row: GridRow = {
      id: product.id,
      customer: product.customer ?? '',
      code: product.id,
      name: product.name,
      uom: product.uom,
    };
    years.forEach((year, i) => {
      row[`p${year}`] = product.probability_factor_pct[i] ?? 0;
    });
    return row;
  });

  const probabilityColumns: GridColumn[] = [
    { field: 'customer', header: 'Заказчик', width: 140 },
    ...baseProductColumns(),
    ...yearColumns('p'),
  ];

  const capacityRows: GridRow[] = project.products.map((product) => {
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

  const capacityColumns: GridColumn[] = [
    { field: 'customer', header: 'Заказчик', width: 140 },
    ...baseProductColumns(),
    ...yearColumns('c'),
  ];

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

    return { product, effective, capacity, utilizationPct, free, rampLimit, status };
  });

  const totalCapacity = utilization.reduce((sum, item) => sum + item.capacity, 0);
  const totalEffective = utilization.reduce((sum, item) => sum + item.effective, 0);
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
      title="Объёмы и мощность"
      hint="Три отдельные таблицы: объёмы клиента, probability factor и мощности. В расчёт идёт объём клиента × probability factor. Мощность — справочно, не влияет на расчёт. Можно вставить диапазон из Excel: выберите ячейку и нажмите Ctrl+V."
    >
      <h4 className="subhead">Объёмы клиента</h4>
      <InputGrid
        rows={volumeRows}
        columns={volumeColumns}
        onCellChange={(id, field, value) =>
          updateSeries(id, field, value, 'volume_good')
        }
        onPasteCells={applyPaste}
        height={220}
      />

      <h4 className="subhead">Probability factor, %</h4>
      <InputGrid
        rows={probabilityRows}
        columns={probabilityColumns}
        onCellChange={(id, field, value) =>
          updateSeries(id, field, value, 'probability_factor_pct')
        }
        onPasteCells={applyPaste}
        height={220}
      />

      <h4 className="subhead">Мощности (справочно)</h4>
      <InputGrid
        rows={capacityRows}
        columns={capacityColumns}
        onCellChange={(id, field, value) =>
          updateSeries(id, field, value, 'capacity')
        }
        onPasteCells={applyPaste}
        height={220}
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

export function PricesSection({ project, update }: SectionProps) {
  const rows: GridRow[] = project.products.map((p) => ({
    id: p.id,
    name: p.name,
    base_price: p.base_price,
    price_index: p.price_index,
  }));

  const columns: GridColumn[] = [
    { field: 'id', header: 'Код', width: 90 },
    { field: 'name', header: 'Продукт', width: 180 },
    { field: 'base_price', header: 'Базовая цена', editable: true, numeric: true, width: 150 },
    { field: 'price_index', header: 'Индекс', width: 120 },
  ];

  const onChange = (id: string, field: string, value: unknown) => {
    if (field !== 'base_price') return;
    update((p) => {
      const product = p.products.find((x) => x.id === id);
      if (product) product.base_price = Number(value);
    });
  };

  return (
    <SectionShell
      title="Цены и индексация"
      hint="Цена 2026 = базовая; индексация начинается с 2027 по указанному индексу."
    >
      <InputGrid rows={rows} columns={columns} onCellChange={onChange} height={220} />
      <p className="muted small">
        Правило пересмотра (частота, floor/cap, лаг) будет редактироваться отдельно.
      </p>
    </SectionShell>
  );
}

export function MacroSection({ project, update }: SectionProps) {
  const years = yearsOf(project);
  const macroCodes = [
    'CPI',
    'PPI',
    'WAGE_INDEX',
    'USD_RUB',
    'EUR_RUB',
    'CNY_RUB',
    'KEY_RATE',
  ];

  const rows: GridRow[] = macroCodes
    .filter((code) => project.macro[code])
    .map((code) => {
      const row: GridRow = { id: code, code };
      years.forEach((y, i) => {
        row[`m${y}`] = project.macro[code][i] ?? 0;
      });
      return row;
    });

  const columns: GridColumn[] = [
    { field: 'code', header: 'Показатель', width: 150 },
    ...years.map((y) => ({
      field: `m${y}`,
      header: String(y),
      editable: true,
      numeric: true,
      width: 100,
    })),
  ];

  const onChange = (code: string, field: string, value: unknown) => {
    const year = Number(field.slice(1));
    update((p) => {
      const arr = p.macro[code];
      if (!arr) return;
      const idx = year - p.project.start_year;
      if (idx >= 0 && idx < arr.length) arr[idx] = Number(value);
    });
  };

  return (
    <SectionShell
      title="Макропоказатели, %"
      hint="CPI, PPI, индексация зарплат, курсы и ключевая ставка по годам."
    >
      <InputGrid rows={rows} columns={columns} onCellChange={onChange} height={280} />
    </SectionShell>
  );
}

export function PersonnelSection({ project, update }: SectionProps) {
  const years = yearsOf(project);

  const rows: GridRow[] = [];
  const addRoles = (roles: PayrollRole[], group: string) => {
    for (const role of roles) {
      const row: GridRow = {
        id: `${group}-${role.role}`,
        role: role.role,
        group,
        salary: role.monthly_salary,
      };
      years.forEach((y, i) => {
        row[`h${y}`] = role.headcount[i] ?? 0;
      });
      rows.push(row);
    }
  };
  addRoles(project.payroll.direct, 'direct');
  addRoles(project.payroll.indirect, 'indirect');
  addRoles(project.payroll.sga, 'sga');

  const columns: GridColumn[] = [
    { field: 'role', header: 'Роль', width: 150 },
    { field: 'group', header: 'Группа', width: 110 },
    { field: 'salary', header: 'Оклад/мес', editable: true, numeric: true, width: 120 },
    ...years.map((y) => ({
      field: `h${y}`,
      header: String(y),
      editable: true,
      numeric: true,
      width: 100,
    })),
  ];

  const onChange = (id: string, field: string, value: unknown) => {
    const [group, ...rest] = id.split('-');
    const roleName = rest.join('-');
    const year = Number(field.slice(1));
    update((p) => {
      const roles =
        group === 'direct'
          ? p.payroll.direct
          : group === 'indirect'
            ? p.payroll.indirect
            : p.payroll.sga;
      const role = roles.find((r) => r.role === roleName);
      if (!role) return;
      if (field === 'salary') {
        role.monthly_salary = Number(value);
      } else if (field.startsWith('h')) {
        const idx = year - p.project.start_year;
        if (idx >= 0 && idx < role.headcount.length) {
          role.headcount[idx] = Number(value);
        }
      }
    });
  };

  return (
    <SectionShell
      title="Персонал"
      hint="Численность по годам и оклад в месяц (тыс. руб.). Страховые взносы — 30%."
    >
      <InputGrid rows={rows} columns={columns} onCellChange={onChange} height={320} />
    </SectionShell>
  );
}

export function CapexSection({ project, update }: SectionProps) {
  const rows: GridRow[] = project.capex.map((c) => ({
    id: c.id,
    asset: c.asset,
    group: c.group,
    year: c.year,
    amount: c.amount,
    life: c.life,
  }));

  const columns: GridColumn[] = [
    { field: 'asset', header: 'Актив', width: 160 },
    { field: 'group', header: 'Группа', editable: true, width: 120 },
    { field: 'year', header: 'Год', editable: true, numeric: true, width: 90 },
    { field: 'amount', header: 'Сумма', editable: true, numeric: true, width: 130 },
    { field: 'life', header: 'Срок', editable: true, numeric: true, width: 90 },
  ];

  const onChange = (id: string, field: string, value: unknown) => {
    update((p) => {
      const item = p.capex.find((c) => c.id === id);
      if (!item) return;
      if (field === 'asset') item.asset = String(value);
      else if (field === 'group') item.group = String(value);
      else if (field === 'year') item.year = Number(value);
      else if (field === 'amount') item.amount = Number(value);
      else if (field === 'life') item.life = Number(value);
      else if (field === 'commissioning_year') item.commissioning_year = Number(value);
    });
  };

  return (
    <SectionShell
      title="CAPEX и амортизация"
      hint="Сумма и срок службы. Contingency капитализируется; амортизация считается автоматически."
    >
      <InputGrid rows={rows} columns={columns} onCellChange={onChange} height={240} />
      <h4 className="subhead">Политика амортизации</h4>
      <FieldList
        items={[
          { label: 'Метод', value: project.depreciation.method },
          { label: 'Конвенция', value: project.depreciation.convention },
          { label: 'Contingency CAPEX', value: `${fmt(project.contingency.capex_pct)}%` },
        ]}
      />
    </SectionShell>
  );
}
