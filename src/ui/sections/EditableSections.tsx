import type { PayrollRole, Product } from '../../types';
import { InputGrid, type GridColumn, type GridRow } from '../InputGrid';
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

type VolumeMetric = {
  key: 'volume' | 'capacity' | 'yield' | 'ramp';
  label: string;
  pick: (p: Product) => number[];
};

const volumeMetrics: VolumeMetric[] = [
  { key: 'volume', label: 'Объём годного выпуска', pick: (p) => p.volume_good },
  { key: 'capacity', label: 'Мощность', pick: (p) => p.capacity },
  { key: 'yield', label: 'Yield, %', pick: (p) => p.yield_pct },
  { key: 'ramp', label: 'Ramp-up, %', pick: (p) => p.ramp_up_pct },
];

export function VolumesSection({ project, update }: SectionProps) {
  const years = yearsOf(project);

  const rows: GridRow[] = [];
  for (const product of project.products) {
    for (const metric of volumeMetrics) {
      const row: GridRow = {
        id: `${product.id}|${metric.key}`,
        label: `${product.name} — ${metric.label}`,
      };
      years.forEach((y, i) => {
        row[`y${y}`] = metric.pick(product)[i] ?? 0;
      });
      rows.push(row);
    }
  }

  const columns: GridColumn[] = [
    { field: 'label', header: 'Продукт / показатель', width: 280 },
    ...years.map((y) => ({
      field: `y${y}`,
      header: String(y),
      editable: true,
      numeric: true,
      width: 110,
    })),
  ];

  const onChange = (id: string, field: string, value: unknown) => {
    const [productId, metric] = id.split('|');
    const year = Number(field.slice(1));
    update((p) => {
      const product = p.products.find((x) => x.id === productId);
      if (!product) return;
      const idx = year - p.project.start_year;
      if (idx < 0) return;
      const target =
        metric === 'volume'
          ? product.volume_good
          : metric === 'capacity'
            ? product.capacity
            : metric === 'yield'
              ? product.yield_pct
              : product.ramp_up_pct;
      if (idx < target.length) target[idx] = Number(value);
    });
  };

  return (
    <SectionShell
      title="Объёмы и мощность"
      hint="Объём, мощность, yield и ramp-up по годам. Все поля редактируются."
    >
      <InputGrid rows={rows} columns={columns} onCellChange={onChange} height={380} />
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
