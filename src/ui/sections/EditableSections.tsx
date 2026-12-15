import { useState } from 'react';
import type { PersonnelOverheadConfig, WaccConfig } from '../../types';
import {
  InputGrid,
  type CellPaste,
  type GridColumn,
  type GridRow,
} from '../InputGrid';
import { fmt, yearsOf } from '../utils';
import {
  changeCapexAmount,
  changeCapexPaymentMode,
  changeCapexYearValue,
  getCapexRowState,
} from '../../capexDistribution';
import { FieldList, SectionShell, type SectionProps } from './common';

export function ProjectSection({ project, update }: SectionProps) {
  const p = project.project;
  const years = yearsOf(project);
  const scenarios = project.scenarios ?? [];

  const updateProject = (
    field:
      | 'name'
      | 'currency'
      | 'unit'
      | 'discount_rate_pct'
      | 'use_wacc'
      | 'labor_method'
      | 'hourly_rate',
    value: string | number | boolean,
  ) => {
    update((prev) => {
      if (field === 'name') prev.project.name = String(value);
      else if (field === 'currency') prev.project.currency = String(value);
      else if (field === 'unit') prev.project.unit = String(value);
      else if (field === 'discount_rate_pct') {
        prev.project.discount_rate_pct = Number(value);
      } else if (field === 'use_wacc') {
        prev.project.use_wacc = Boolean(value);
      } else if (field === 'labor_method') {
        prev.project.labor_method = String(value) as
          | 'headcount'
          | 'routing';
      } else if (field === 'hourly_rate') {
        prev.project.hourly_rate = Number(value);
      }
    });
  };

  const onScenarioChange = (id: string, field: string, value: unknown) => {
    update((prev) => {
      const scenario = (prev.scenarios ?? []).find((item) => item.id === id);
      if (!scenario) return;
      if (field === 'name') scenario.name = String(value);
      else if (field === 'volume_multiplier') {
        scenario.volume_multiplier = Number(value);
      } else if (field === 'price_multiplier') {
        scenario.price_multiplier = Number(value);
      } else if (field === 'cost_multiplier') {
        scenario.cost_multiplier = Number(value);
      } else if (field === 'capex_multiplier') {
        scenario.capex_multiplier = Number(value);
      } else if (field === 'discount_rate_delta_pct') {
        scenario.discount_rate_delta_pct = Number(value);
      }
    });
  };

  const scenarioRows: GridRow[] = scenarios.map((scenario) => ({
    id: scenario.id,
    code: scenario.id,
    name: scenario.name,
    volume_multiplier: scenario.volume_multiplier,
    price_multiplier: scenario.price_multiplier,
    cost_multiplier: scenario.cost_multiplier,
    capex_multiplier: scenario.capex_multiplier,
    discount_rate_delta_pct: scenario.discount_rate_delta_pct ?? 0,
  }));

  const scenarioColumns: GridColumn[] = [
    { field: 'code', header: 'ID', width: 80 },
    { field: 'name', header: 'Название', editable: true, width: 150 },
    {
      field: 'volume_multiplier',
      header: 'Объём',
      editable: true,
      numeric: true,
      width: 100,
    },
    {
      field: 'price_multiplier',
      header: 'Цена',
      editable: true,
      numeric: true,
      width: 100,
    },
    {
      field: 'cost_multiplier',
      header: 'Затраты',
      editable: true,
      numeric: true,
      width: 100,
    },
    {
      field: 'capex_multiplier',
      header: 'CAPEX',
      editable: true,
      numeric: true,
      width: 100,
    },
    {
      field: 'discount_rate_delta_pct',
      header: 'Δ ставки, п.п.',
      editable: true,
      numeric: true,
      width: 120,
    },
  ];

  return (
    <SectionShell
      title="Проект и сценарии"
      hint="Базовые параметры проекта и множители сценариев. Значения можно редактировать."
    >
      <div className="edit-form-grid">
        <label className="edit-field">
          <span>Название проекта</span>
          <input
            value={p.name}
            onChange={(event) => updateProject('name', event.target.value)}
          />
        </label>
        <label className="edit-field">
          <span>Валюта проекта</span>
          <select
            value={p.currency}
            onChange={(event) => updateProject('currency', event.target.value)}
          >
            {Array.from(new Set([p.currency, 'RUB', 'USD', 'EUR', 'CNY'])).map(
              (currency) => (
                <option key={currency} value={currency}>
                  {currency}
                </option>
              ),
            )}
          </select>
        </label>
        <label className="edit-field">
          <span>Единица отчётности</span>
          <select
            value={p.unit}
            onChange={(event) => updateProject('unit', event.target.value)}
          >
            <option value="thousand">тыс. (thousand)</option>
            <option value="million">млн (million)</option>
            <option value="unit">единицы (unit)</option>
          </select>
        </label>
        <div className="edit-field edit-field-readonly">
          <span>Горизонт</span>
          <div>
            {p.start_year}–{p.end_year} · {years.length} лет
          </div>
        </div>
        <label className="edit-field">
          <span>Ставка дисконтирования, %</span>
          <input
            type="number"
            step="0.1"
            value={p.discount_rate_pct}
            onChange={(event) =>
              updateProject('discount_rate_pct', event.target.value)
            }
          />
        </label>
        <label className="edit-field">
          <span>Использовать WACC</span>
          <select
            value={p.use_wacc ? 'yes' : 'no'}
            onChange={(event) =>
              updateProject('use_wacc', event.target.value === 'yes')
            }
          >
            <option value="yes">Да</option>
            <option value="no">Нет</option>
          </select>
        </label>
        <label className="edit-field">
          <span>Метод труда</span>
          <select
            value={p.labor_method ?? 'headcount'}
            onChange={(event) =>
              updateProject('labor_method', event.target.value)
            }
          >
            <option value="headcount">headcount — по численности</option>
            <option value="routing">routing — по техпроцессу</option>
          </select>
        </label>
        <label className="edit-field">
          <span>Ставка часа</span>
          <input
            type="number"
            step="0.01"
            value={p.hourly_rate ?? 0}
            onChange={(event) =>
              updateProject('hourly_rate', event.target.value)
            }
          />
        </label>
      </div>
      <p className="muted small">
        Горизонт проекта задаётся при создании. Для его изменения потребуется
        перестроить годовые ряды данных.
      </p>

      <h4 className="subhead">Сценарии</h4>
      <InputGrid
        rows={scenarioRows}
        columns={scenarioColumns}
        onCellChange={onScenarioChange}
        height={200}
      />
      <p className="muted small">
        Множители применяются к базовым объёмам, ценам, затратам и CAPEX.
        Δ ставки — изменение ставки дисконтирования в процентных пунктах.
      </p>
    </SectionShell>
  );
}

const DEFAULT_WACC: WaccConfig = {
  risk_free_pct: 9.5,
  equity_premium_pct: 5,
  beta: 1.2,
  country_risk_pct: 2.5,
  cost_of_debt_pct: 12,
  debt_share_pct: 40,
  tax_rate_pct: 20,
};

export function WaccSection({ project, update }: SectionProps) {
  const w = project.wacc;
  if (!w) {
    return (
      <SectionShell title="WACC" hint="Сборка ставки дисконтирования.">
        <p className="muted">
          WACC не задан — используется ручная ставка проекта.
        </p>
        <div className="toolbar">
          <button
            type="button"
            onClick={() =>
              update((prev) => {
                prev.wacc = { ...DEFAULT_WACC };
              })
            }
          >
            Задать WACC
          </button>
        </div>
      </SectionShell>
    );
  }

  const updateWacc = (field: keyof WaccConfig, value: number) => {
    update((prev) => {
      if (!prev.wacc) return;
      prev.wacc[field] = value;
    });
  };

  const fields: Array<{
    key: keyof WaccConfig;
    label: string;
    step: string;
  }> = [
    { key: 'risk_free_pct', label: 'Безрисковая ставка, %', step: '0.1' },
    { key: 'equity_premium_pct', label: 'Премия за риск, %', step: '0.1' },
    { key: 'beta', label: 'Бета', step: '0.01' },
    { key: 'country_risk_pct', label: 'Страновой риск, %', step: '0.1' },
    { key: 'cost_of_debt_pct', label: 'Стоимость долга, %', step: '0.1' },
    { key: 'debt_share_pct', label: 'Доля долга, %', step: '0.1' },
    { key: 'tax_rate_pct', label: 'Ставка налога, %', step: '0.1' },
  ];

  const costOfEquity = w.risk_free_pct + w.beta * w.equity_premium_pct + w.country_risk_pct;
  const afterTaxDebt = w.cost_of_debt_pct * (1 - w.tax_rate_pct / 100);
  const debtShare = w.debt_share_pct / 100;
  const wacc = (1 - debtShare) * costOfEquity + debtShare * afterTaxDebt;

  return (
    <SectionShell title="WACC" hint="CAPM для equity и стоимость долга после налогового щита.">
      <div className="edit-form-grid">
        {fields.map((field) => (
          <label key={field.key} className="edit-field">
            <span>{field.label}</span>
            <input
              type="number"
              step={field.step}
              value={w[field.key]}
              onChange={(event) =>
                updateWacc(field.key, Number(event.target.value))
              }
            />
          </label>
        ))}
      </div>

      <h4 className="subhead">Расчёт</h4>
      <FieldList
        items={[
          { label: 'Cost of equity', value: `${fmt(costOfEquity)}%` },
          { label: 'Долг после налога', value: `${fmt(afterTaxDebt)}%` },
          { label: 'WACC', value: `${fmt(wacc)}%` },
        ]}
      />
    </SectionShell>
  );
}

export function VolumesSection({ project, update }: SectionProps) {
  const years = yearsOf(project);

  const updateSeries = (
    productId: string,
    field: string,
    value: unknown,
    key: 'volume_good' | 'probability_factor_pct',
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

  return (
    <SectionShell
      title="Объёмы"
      hint="Две таблицы: объёмы клиента и probability factor. В расчёт идёт объём клиента × probability factor. Можно вставить диапазон из Excel: выберите ячейку и нажмите Ctrl+V."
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

      <p className="muted small">
        Мощности вынесены в отдельную вкладку «Мощности».
      </p>
    </SectionShell>
  );
}

export function MacroSection({ project, update }: SectionProps) {
  const years = yearsOf(project);
  const macroCodes = Object.keys(project.macro).filter(
    (code) => !code.endsWith('_RUB'),
  );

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

  const preferredCurrencies = ['USD', 'EUR', 'CNY'];
  const fxCurrencies = Array.from(
    new Set([
      ...preferredCurrencies,
      ...Object.keys(project.macro)
        .filter((code) => code.endsWith('_RUB'))
        .map((code) => code.slice(0, -4)),
    ]),
  ).sort((a, b) => {
    const ai = preferredCurrencies.indexOf(a);
    const bi = preferredCurrencies.indexOf(b);
    if (ai >= 0 && bi >= 0) return ai - bi;
    if (ai >= 0) return -1;
    if (bi >= 0) return 1;
    return a.localeCompare(b);
  });

  const fxRows: GridRow[] = fxCurrencies.map((currency) => {
    const rate = project.macro[`${currency}_RUB`] ?? [];
    const row: GridRow = { id: currency, label: `${currency} — курс` };
    years.forEach((year, i) => {
      row[`fx${year}`] = rate[i] ?? 0;
    });
    return row;
  });

  const fxColumns: GridColumn[] = [
    { field: 'label', header: 'Курс валюты', width: 190 },
    ...years.map((year) => ({
      field: `fx${year}`,
      header: String(year),
      editable: true,
      numeric: true,
      width: 100,
    })),
  ];

  const onFxChange = (currency: string, field: string, value: unknown) => {
    const year = Number(field.slice(2));

    update((p) => {
      const idx = year - p.project.start_year;
      if (idx < 0) return;

      const code = `${currency}_RUB`;
      const current = p.macro[code] ?? years.map(() => 0);
      const next = [...current];
      next[idx] = Number(value);
      p.macro[code] = next;
    });
  };

  return (
    <SectionShell
      title="Макропоказатели"
      hint="CPI, PPI, индексация зарплат и ключевая ставка по годам. Единые курсы валют — в таблице ниже."
    >
      <InputGrid rows={rows} columns={columns} onCellChange={onChange} autoHeight />

      <h4 className="subhead">Курсы валют, RUB за 1</h4>
      <InputGrid
        rows={fxRows}
        columns={fxColumns}
        onCellChange={onFxChange}
        autoHeight
      />
      <p className="muted small">
        Единый курс используется и для пересчёта материалов и затрат в валюту
        проекта, и для FX-индексации цен. Базой FX служит курс первого года;
        отдельная база не задаётся.
      </p>
    </SectionShell>
  );
}

const PAYROLL_GROUPS = [
  { id: 'direct', label: 'Прямые' },
  { id: 'indirect', label: 'Производственные накладные' },
  { id: 'sga', label: 'Коммерческие и административные' },
] as const;

type PayrollGroupId = (typeof PAYROLL_GROUPS)[number]['id'];

const PAYROLL_FILTERS = [
  { id: 'all', label: 'Весь персонал' },
  ...PAYROLL_GROUPS,
] as const;

type PayrollFilter = (typeof PAYROLL_FILTERS)[number]['id'];

const PERSONNEL_OVERHEAD_DEFAULTS: PersonnelOverheadConfig = {
  incentives: 0,
  vacation: 0,
  vacation_reserve: 0,
  non_worked: 0,
  other_accruals: 0,
  bonus_reserve: 0,
  social_override: 0,
  other: 0,
  index_indicator: 'WAGE_INDEX',
};

export function PersonnelSection({ project, update }: SectionProps) {
  const years = yearsOf(project);
  const [filter, setFilter] = useState<PayrollFilter>('all');
  const [selectedKey, setSelectedKey] = useState('direct|0');

  const visibleGroups: PayrollGroupId[] =
    filter === 'all' ? PAYROLL_GROUPS.map((item) => item.id) : [filter];

  const rows: GridRow[] = visibleGroups.flatMap((groupId) => {
    const groupLabel =
      PAYROLL_GROUPS.find((item) => item.id === groupId)?.label ?? groupId;
    return project.payroll[groupId].map((role, index) => {
      const key = `${groupId}|${index}`;
      const row: GridRow = {
        id: key,
        __selected: key === selectedKey ? 1 : 0,
        ...(filter === 'all' ? { group_label: groupLabel } : {}),
        role: role.role,
        salary: role.monthly_salary,
        social_pct: role.social_pct,
        allocation_pct: role.allocation_pct ?? 100,
        __duplicate: '',
        __delete: '',
      };
      years.forEach((y, i) => {
        row[`h${y}`] = role.headcount[i] ?? 0;
      });
      return row;
    });
  });

  const selectedRole = (() => {
    if (!selectedKey) return undefined;
    const [groupId, indexStr] = selectedKey.split('|');
    return project.payroll[groupId as PayrollGroupId]?.[Number(indexStr)];
  })();

  const columns: GridColumn[] = [
    { field: '__select', header: '', width: 48, minWidth: 40 },
    ...(filter === 'all'
      ? [{ field: 'group_label', header: 'Группа', width: 220 }]
      : []),
    { field: 'role', header: 'Роль', editable: true, width: 190 },
    {
      field: 'salary',
      header: 'Оклад/мес',
      editable: true,
      numeric: true,
      width: 120,
    },
    {
      field: 'social_pct',
      header: 'Соц. взносы, %',
      editable: true,
      numeric: true,
      width: 140,
    },
    {
      field: 'allocation_pct',
      header: 'Распределение, %',
      editable: true,
      numeric: true,
      width: 150,
    },
    ...years.map((y) => ({
      field: `h${y}`,
      header: String(y),
      editable: true,
      numeric: true,
      width: 95,
    })),
    { field: '__duplicate', header: '', width: 60, minWidth: 40 },
    { field: '__delete', header: '', width: 60, minWidth: 40 },
  ];

  const onChange = (rowId: string, field: string, value: unknown) => {
    const [groupId, indexStr] = rowId.split('|');
    const index = Number(indexStr);
    update((p) => {
      const list = p.payroll[groupId as PayrollGroupId];
      const role = list[index];
      if (!role) return;

      if (field === 'role') role.role = String(value);
      else if (field === 'salary') role.monthly_salary = Number(value);
      else if (field === 'social_pct') role.social_pct = Number(value);
      else if (field === 'allocation_pct') role.allocation_pct = Number(value);
      else if (field.startsWith('h')) {
        const idx = Number(field.slice(1)) - p.project.start_year;
        if (idx >= 0 && idx < years.length) {
          role.headcount[idx] = Number(value);
        }
      }
    });
  };

  const addRole = () => {
    const targetGroup: PayrollGroupId =
      filter === 'all'
        ? selectedKey
          ? (selectedKey.split('|')[0] as PayrollGroupId)
          : 'direct'
        : filter;
    const index = project.payroll[targetGroup].length;

    update((p) => {
      p.payroll[targetGroup].push({
        role: `Новая роль ${index + 1}`,
        headcount: years.map(() => 0),
        monthly_salary: 0,
        social_pct: 30,
        allocation_pct: 100,
      });
    });
    setSelectedKey(`${targetGroup}|${index}`);
  };

  const duplicateRole = (rowId: string) => {
    const [groupId, indexStr] = rowId.split('|');
    const groupIdTyped = groupId as PayrollGroupId;
    const list = project.payroll[groupIdTyped];
    const source = list[Number(indexStr)];
    if (!source) return;

    const newIndex = list.length;
    update((p) => {
      p.payroll[groupIdTyped].push({
        ...structuredClone(source),
        role: `${source.role} (копия)`,
      });
    });
    setSelectedKey(`${groupId}|${newIndex}`);
  };

  const deleteRole = (rowId: string) => {
    const [groupId, indexStr] = rowId.split('|');
    const groupIdTyped = groupId as PayrollGroupId;
    const index = Number(indexStr);
    if (!project.payroll[groupIdTyped][index]) return;

    update((p) => {
      p.payroll[groupIdTyped].splice(index, 1);
    });
    setSelectedKey('');
  };

  const onClick = (rowId: string, field: string) => {
    if (field === '__select') {
      setSelectedKey(rowId);
    } else if (field === '__duplicate') {
      duplicateRole(rowId);
    } else if (field === '__delete') {
      deleteRole(rowId);
    }
  };

  const personnelOverhead: PersonnelOverheadConfig = {
    ...PERSONNEL_OVERHEAD_DEFAULTS,
    ...(project.personnel_overhead ?? {}),
  };

  const personnelOverheadRows: GridRow[] = [
    {
      id: 'incentives',
      name: 'Поощрительные выплаты',
      amount: personnelOverhead.incentives ?? 0,
    },
    {
      id: 'vacation',
      name: 'Оплата отпусков',
      amount: personnelOverhead.vacation ?? 0,
    },
    {
      id: 'vacation_reserve',
      name: 'Резерв на отпуска',
      amount: personnelOverhead.vacation_reserve ?? 0,
    },
    {
      id: 'non_worked',
      name: 'Оплата за неотработанное время (кроме отпусков)',
      amount: personnelOverhead.non_worked ?? 0,
    },
    {
      id: 'other_accruals',
      name: 'Прочие виды начислений',
      amount: personnelOverhead.other_accruals ?? 0,
    },
    {
      id: 'bonus_reserve',
      name: 'Резерв на премию по итогам года с ЕСН',
      amount: personnelOverhead.bonus_reserve ?? 0,
    },
    {
      id: 'social_override',
      name: 'Страховые взносы',
      amount: personnelOverhead.social_override ?? 0,
    },
    {
      id: 'other',
      name: 'Прочие расходы на персонал',
      amount: personnelOverhead.other ?? 0,
    },
  ];

  const personnelOverheadColumns: GridColumn[] = [
    { field: 'name', header: 'Статья', width: 360 },
    {
      field: 'amount',
      header: 'На сотрудника, тыс. руб./год',
      editable: true,
      numeric: true,
      width: 240,
    },
  ];

  const onPersonnelOverheadChange = (
    rowId: string,
    field: string,
    value: unknown,
  ) => {
    if (field !== 'amount') return;
    const key = rowId as keyof PersonnelOverheadConfig;
    update((p) => {
      const current = {
        ...PERSONNEL_OVERHEAD_DEFAULTS,
        ...(p.personnel_overhead ?? {}),
      };
      p.personnel_overhead = { ...current, [key]: Number(value) };
    });
  };

  const onPersonnelOverheadIndexChange = (value: string) => {
    update((p) => {
      const current = {
        ...PERSONNEL_OVERHEAD_DEFAULTS,
        ...(p.personnel_overhead ?? {}),
      };
      p.personnel_overhead = { ...current, index_indicator: value };
    });
  };

  return (
    <SectionShell
      title="Персонал"
      hint="Группы соответствуют трём категориям затрат: прямые, производственные накладные, коммерческие и административные. Численность по годам, оклад в месяц (тыс. руб.), страховые взносы и распределение — по каждой роли."
    >
      <div className="toolbar">
        <label className="inline-field">
          Фильтр:
          <select
            value={filter}
            onChange={(e) => {
              setFilter(e.target.value as PayrollFilter);
              setSelectedKey('');
            }}
          >
            {PAYROLL_FILTERS.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
        <button onClick={addRole}>Добавить роль</button>
        <button
          onClick={() => duplicateRole(selectedKey)}
          disabled={!selectedRole}
        >
          Дублировать выбранную
        </button>
        <button onClick={() => deleteRole(selectedKey)} disabled={!selectedRole}>
          Удалить выбранную
        </button>
      </div>

      <InputGrid
        rows={rows}
        columns={columns}
        onCellChange={onChange}
        onCellClicked={onClick}
        height={320}
      />

      <p className="muted small">
        Оклад индексируется по индикатору <code>WAGE_INDEX</code> из раздела
        «Макро». Распределение — доля роли, относимая на проект (100% — вся).
        {project.project.labor_method === 'routing' &&
          ' Для прямого труда выбран метод по техпроцессу, поэтому прямой ФОТ в расчёте не используется.'}
      </p>

      {rows.length === 0 && (
        <p className="muted small">
          {filter === 'all'
            ? 'Список персонала пуст.'
            : 'В этой группе пока нет ролей.'}
        </p>
      )}

      <h4 className="subhead">Накладные расходы на персонал (SG&A)</h4>
      <div className="toolbar">
        <label className="inline-field">
          Индексация:
          <select
            value={personnelOverhead.index_indicator ?? 'WAGE_INDEX'}
            onChange={(event) =>
              onPersonnelOverheadIndexChange(event.target.value)
            }
          >
            <option value="WAGE_INDEX">WAGE_INDEX</option>
            <option value="CPI">CPI</option>
            <option value="NONE">NONE</option>
          </select>
        </label>
      </div>

      <InputGrid
        rows={personnelOverheadRows}
        columns={personnelOverheadColumns}
        onCellChange={onPersonnelOverheadChange}
        height={300}
      />

      <p className="muted small">
        Суммы вводятся в базовом году на одного сотрудника группы
        «Коммерческие и административные», тыс. руб./год. По годам умножаются
        на численность группы и индексируются.
      </p>
      <p className="muted small">
        «Страховые взносы»: 0 — использовать расчёт от ФОТ по ролям;
        положительное значение — задать сумму на сотрудника вручную.
      </p>
    </SectionShell>
  );
}

const CAPEX_GROUPS = ['equipment', 'building', 'intangibles', 'other'];

const capexNumber = new Intl.NumberFormat('ru-RU', {
  maximumFractionDigits: 0,
});

const capexPercentNumber = new Intl.NumberFormat('ru-RU', {
  maximumFractionDigits: 1,
});

function formatCapexPercent(value: number): string {
  return `${capexPercentNumber.format(Number.isFinite(value) ? value : 0)}%`;
}

export function CapexSection({ project, update }: SectionProps) {
  const years = yearsOf(project);
  const [selectedId, setSelectedId] = useState(project.capex[0]?.id ?? '');
  const selectedItem = project.capex.find((c) => c.id === selectedId);

  const contingencyRate = project.contingency.capex_pct / 100;
  const annualDepreciation = (amount: number, life: number) =>
    life > 0 ? (amount * (1 + contingencyRate)) / life : 0;

  const rowStates = project.capex.map((item) => ({
    item,
    state: getCapexRowState(item, years),
  }));

  const rows: GridRow[] = rowStates.map(({ item, state }) => {
    const row: GridRow = {
      id: item.id,
      __selected: item.id === selectedId ? 1 : 0,
      asset: item.asset,
      group: item.group,
      year: item.year,
      commissioning_year: item.commissioning_year ?? item.year,
      amount: item.amount,
      life: item.life,
      depreciation_year: annualDepreciation(item.amount, item.life),
      payment_mode: state.mode === 'percent' ? 'Проценты' : 'Сумма',
      distributed: state.totalDistributed,
      status_kind: state.status,
      status:
        state.status === 'valid'
          ? '✓ Распределено'
          : state.status === 'incomplete'
            ? state.mode === 'percent'
              ? `Осталось ${formatCapexPercent(state.remainingPercent)}`
              : `Осталось ${fmt(state.remainingAmount)}`
            : state.mode === 'percent'
              ? `Превышение ${formatCapexPercent(Math.abs(state.remainingPercent))}`
              : `Превышение ${fmt(Math.abs(state.remainingAmount))}`,
      __duplicate: '',
      __delete: '',
    };
    for (const year of years) {
      row[`p${year}`] = state.values[String(year)] ?? 0;
    }
    return row;
  });

  const columns: GridColumn[] = [
    {
      field: '__select',
      header: '',
      width: 48,
      minWidth: 40,
      pinned: 'left',
    },
    {
      field: 'asset',
      header: 'Актив',
      editable: true,
      width: 170,
      pinned: 'left',
    },
    {
      field: 'group',
      header: 'Группа',
      editable: true,
      width: 115,
      options: CAPEX_GROUPS,
    },
    {
      field: 'year',
      header: 'Год',
      editable: true,
      numeric: true,
      width: 75,
      groupDigits: false,
    },
    {
      field: 'commissioning_year',
      header: 'Ввод в экспл.',
      editable: true,
      numeric: true,
      width: 100,
      groupDigits: false,
    },
    { field: 'amount', header: 'Сумма', editable: true, numeric: true, width: 120 },
    {
      field: 'life',
      header: 'Срок, лет',
      editable: true,
      numeric: true,
      width: 80,
      groupDigits: false,
    },
    {
      field: 'depreciation_year',
      header: 'Амортизация/год',
      numeric: true,
      width: 130,
    },
    {
      field: 'payment_mode',
      header: 'Ввод по годам',
      editable: true,
      options: ['Проценты', 'Сумма'],
      width: 130,
    },
    ...years.map((year) => ({
      field: `p${year}`,
      header: String(year),
      editable: true,
      numeric: true,
      width: 95,
    })),
    {
      field: 'distributed',
      header: 'Распределено',
      numeric: true,
      width: 130,
    },
    {
      field: 'status',
      header: 'Проверка',
      width: 170,
      cellClass: (_value, data) => {
        const kind = data?.status_kind;
        if (kind === 'valid') return 'capex-status-ok';
        if (kind === 'exceeded') return 'capex-status-error';
        return 'capex-status-warn';
      },
    },
    { field: '__duplicate', header: '', width: 55, minWidth: 40 },
    { field: '__delete', header: '', width: 55, minWidth: 40 },
  ];

  const onChange = (id: string, field: string, value: unknown) => {
    update((p) => {
      const index = p.capex.findIndex((c) => c.id === id);
      if (index < 0) return;
      const item = p.capex[index];
      const projectYears = yearsOf(p);
      if (field === 'asset') item.asset = String(value);
      else if (field === 'group') item.group = String(value);
      else if (field === 'year') item.year = Number(value);
      else if (field === 'commissioning_year') {
        item.commissioning_year = Number(value);
      } else if (field === 'amount') {
        p.capex[index] = changeCapexAmount(item, projectYears, Number(value));
      } else if (field === 'life') item.life = Number(value);
      else if (field === 'payment_mode') {
        p.capex[index] = changeCapexPaymentMode(
          item,
          projectYears,
          value === 'Сумма' ? 'amount' : 'percent',
        );
      } else if (/^p\d+$/.test(field)) {
        const year = Number(field.slice(1));
        p.capex[index] = changeCapexYearValue(
          item,
          projectYears,
          year,
          Number(value),
        );
      }
    });
  };

  const nextId = () => {
    const numbers = project.capex
      .map((c) => /^A(\d+)$/.exec(c.id)?.[1])
      .filter((value): value is string => Boolean(value))
      .map(Number);
    const max = numbers.length > 0 ? Math.max(...numbers) : project.capex.length;
    return `A${max + 1}`;
  };

  const addItem = () => {
    const id = nextId();
    const year = project.project.start_year;
    update((p) => {
      p.capex.push({
        id,
        asset: `Новый актив ${p.capex.length + 1}`,
        group: 'equipment',
        year,
        amount: 0,
        life: 10,
        commissioning_year: year,
        payment_mode: 'percent',
      });
    });
    setSelectedId(id);
  };

  const duplicateItem = (id: string) => {
    const source = project.capex.find((c) => c.id === id);
    if (!source) return;

    const newId = nextId();
    update((p) => {
      p.capex.push({
        ...structuredClone(source),
        id: newId,
        asset: `${source.asset} (копия)`,
      });
    });
    setSelectedId(newId);
  };

  const deleteItem = (id: string) => {
    if (!project.capex.some((c) => c.id === id)) return;

    update((p) => {
      p.capex = p.capex.filter((c) => c.id !== id);
    });
    setSelectedId('');
  };

  const onClick = (id: string, field: string) => {
    if (field === '__select') setSelectedId(id);
    else if (field === '__duplicate') duplicateItem(id);
    else if (field === '__delete') deleteItem(id);
  };

  const totalCapex = project.capex.reduce((sum, c) => sum + c.amount, 0);
  const totalDepreciation = project.capex.reduce(
    (sum, c) => sum + annualDepreciation(c.amount, c.life),
    0,
  );
  const totalDistributed = rowStates.reduce(
    (sum, { state }) => sum + state.totalDistributed,
    0,
  );
  const invalidRows = rowStates.filter(({ state }) => state.status !== 'valid');
  const hasExceeded = rowStates.some(({ state }) => state.status === 'exceeded');

  return (
    <SectionShell
      title="CAPEX и амортизация"
      hint="Сумма, срок службы, ввод в эксплуатацию и распределение платежей по годам. Contingency капитализируется; амортизация считается автоматически."
    >
      <div className="toolbar">
        <button onClick={addItem}>Добавить актив</button>
        <button
          onClick={() => duplicateItem(selectedId)}
          disabled={!selectedItem}
        >
          Дублировать выбранный
        </button>
        <button onClick={() => deleteItem(selectedId)} disabled={!selectedItem}>
          Удалить выбранный
        </button>
      </div>

      <InputGrid
        rows={rows}
        columns={columns}
        onCellChange={onChange}
        onCellClicked={onClick}
        height={340}
      />

      <div
        className={`capex-validation${
          invalidRows.length === 0
            ? ' is-ok'
            : hasExceeded
              ? ' is-error'
              : ' is-warn'
        }`}
      >
        <div className="capex-validation-head">
          <strong>
            {invalidRows.length === 0
              ? '✓ Все суммы CAPEX распределены по годам'
              : 'Проверка распределения CAPEX'}
          </strong>
          <span>
            Распределено: {fmt(totalDistributed)} из {fmt(totalCapex)}
          </span>
        </div>
        {invalidRows.length > 0 && (
          <ul className="capex-validation-list">
            {invalidRows.map(({ item, state }) => (
              <li key={item.id}>
                <strong>{item.asset || item.id}</strong>{' '}
                {state.status === 'incomplete'
                  ? `— осталось распределить ${fmt(
                      state.remainingAmount,
                    )} (${formatCapexPercent(state.remainingPercent)})`
                  : `— превышение на ${fmt(
                      Math.abs(state.remainingAmount),
                    )} (${formatCapexPercent(
                      Math.abs(state.remainingPercent),
                    )})`}
              </li>
            ))}
          </ul>
        )}
        <p className="muted small">
          В режиме «Проценты» сумма по годам должна быть 100%; в режиме «Сумма»
          — равна сумме актива. Ввод по году ограничен остатком, чтобы
          распределение не превышало сумму актива. Если распределение не задано
          явно, вся сумма относится на год актива.
        </p>
      </div>

      <p className="muted small">
        Итого CAPEX (база): {capexNumber.format(totalCapex)} · амортизация в
        год: {capexNumber.format(totalDepreciation)}. Амортизация/год =
        сумма × (1 + contingency) / срок; начинается с года ввода в
        эксплуатацию.
      </p>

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
