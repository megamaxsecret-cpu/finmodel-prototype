import type { ReactNode } from 'react';
import type { PayrollRole, SampleProject } from '../types';
import { InputGrid, type GridColumn, type GridRow } from './InputGrid';
import { yearsOf } from './utils';

interface Props {
  project: SampleProject;
  update: (fn: (p: SampleProject) => void) => void;
}

export function InputsPanel({ project, update }: Props) {
  const years = yearsOf(project);

  // ---- products ----
  const productRows: GridRow[] = project.products.map((p) => {
    const row: GridRow = { id: p.id, name: p.name, base_price: p.base_price };
    years.forEach((y, i) => {
      row[`v${y}`] = p.volume_good[i] ?? 0;
    });
    return row;
  });
  const productCols: GridColumn[] = [
    { field: 'id', header: 'Код', width: 90 },
    { field: 'name', header: 'Продукт', width: 160 },
    { field: 'base_price', header: 'База цена', editable: true, numeric: true, width: 130 },
    ...years.map((y) => ({
      field: `v${y}`,
      header: String(y),
      editable: true,
      numeric: true,
      width: 110,
    })),
  ];

  // ---- macro ----
  const macroCodes = ['CPI', 'PPI', 'WAGE_INDEX', 'USD_RUB', 'KEY_RATE'];
  const macroRows: GridRow[] = macroCodes
    .filter((code) => project.macro[code])
    .map((code) => {
      const row: GridRow = { id: code, code };
      years.forEach((y, i) => {
        row[`m${y}`] = project.macro[code][i] ?? 0;
      });
      return row;
    });
  const macroCols: GridColumn[] = [
    { field: 'code', header: 'Показатель', width: 150 },
    ...years.map((y) => ({
      field: `m${y}`,
      header: String(y),
      editable: true,
      numeric: true,
      width: 100,
    })),
  ];

  // ---- personnel ----
  const roleRows: GridRow[] = [];
  const addRoles = (roles: PayrollRole[], group: string) => {
    for (const r of roles) {
      const row: GridRow = {
        id: `${group}-${r.role}`,
        role: r.role,
        group,
        salary: r.monthly_salary,
      };
      years.forEach((y, i) => {
        row[`h${y}`] = r.headcount[i] ?? 0;
      });
      roleRows.push(row);
    }
  };
  addRoles(project.payroll.direct, 'direct');
  addRoles(project.payroll.indirect, 'indirect');
  addRoles(project.payroll.sga, 'sga');

  const roleCols: GridColumn[] = [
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

  // ---- capex ----
  const capexRows: GridRow[] = project.capex.map((c) => ({
    id: c.id,
    asset: c.asset,
    group: c.group,
    year: c.year,
    amount: c.amount,
    life: c.life,
  }));
  const capexCols: GridColumn[] = [
    { field: 'asset', header: 'Актив', width: 160 },
    { field: 'group', header: 'Группа', editable: true, width: 120 },
    { field: 'year', header: 'Год', editable: true, numeric: true, width: 90 },
    { field: 'amount', header: 'Сумма', editable: true, numeric: true, width: 130 },
    { field: 'life', header: 'Срок', editable: true, numeric: true, width: 90 },
  ];

  // ---- handlers ----
  const onProductChange = (id: string, field: string, value: unknown) => {
    update((p) => {
      const prod = p.products.find((x) => x.id === id);
      if (!prod) return;
      if (field === 'base_price') {
        prod.base_price = Number(value);
      } else if (field.startsWith('v')) {
        const year = Number(field.slice(1));
        const idx = year - p.project.start_year;
        if (idx >= 0 && idx < prod.volume_good.length) {
          prod.volume_good[idx] = Number(value);
        }
      }
    });
  };

  const onMacroChange = (code: string, field: string, value: unknown) => {
    update((p) => {
      const arr = p.macro[code];
      if (!arr) return;
      const year = Number(field.slice(1));
      const idx = year - p.project.start_year;
      if (idx >= 0 && idx < arr.length) arr[idx] = Number(value);
    });
  };

  const onRoleChange = (id: string, field: string, value: unknown) => {
    update((p) => {
      const [group, ...rest] = id.split('-');
      const roleName = rest.join('-');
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
        const year = Number(field.slice(1));
        const idx = year - p.project.start_year;
        if (idx >= 0 && idx < role.headcount.length) {
          role.headcount[idx] = Number(value);
        }
      }
    });
  };

  const onCapexChange = (id: string, field: string, value: unknown) => {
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
    <div className="inputs">
      <Section
        title="Продукты и объёмы"
        hint="Базовая цена и годовой объём годного выпуска. Цена 2026 = базовая, индексация с 2027."
      >
        <InputGrid rows={productRows} columns={productCols} onCellChange={onProductChange} />
      </Section>

      <Section
        title="Макропоказатели, %"
        hint="CPI, PPI, индексация зарплат, курсы и ключевая ставка. Меняются по годам."
      >
        <InputGrid rows={macroRows} columns={macroCols} onCellChange={onMacroChange} />
      </Section>

      <Section
        title="Персонал"
        hint="Численность по годам и оклад в месяц (тыс. руб.). Страховые взносы — 30%."
      >
        <InputGrid rows={roleRows} columns={roleCols} onCellChange={onRoleChange} height={320} />
      </Section>

      <Section
        title="CAPEX"
        hint="Сумма и срок службы. Амортизация и денежный поток пересчитываются автоматически."
      >
        <InputGrid rows={capexRows} columns={capexCols} onCellChange={onCapexChange} height={240} />
      </Section>

      <p className="muted small">
        Редактирование цен, объёмов, макро, персонала и CAPEX уже пересчитывает отчёты.
        Финансирование и оборотный капитал — следующий шаг.
      </p>
    </div>
  );
}

function Section({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <section className="input-section">
      <h3>{title}</h3>
      {hint && <p className="muted small">{hint}</p>}
      {children}
    </section>
  );
}
