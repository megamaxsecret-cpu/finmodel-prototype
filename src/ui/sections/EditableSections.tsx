import { useRef, useState } from 'react';
import type { ChangeEvent, DragEvent } from 'react';
import * as XLSX from 'xlsx';
import type {
  CapexAttachment,
  CapexItem,
  PersonnelOverheadConfig,
  WaccConfig,
} from '../../types';
import {
  InputGrid,
  type CellPaste,
  type GridColumn,
  type GridRow,
} from '../InputGrid';
import { fmt, yearsOf } from '../utils';
import { shiftProjectStartYear } from '../../projectYears';
import {
  CAPEX_GROUP_OPTIONS,
  capexGroupCode,
  capexGroupLabel,
  changeCapexAmount,
  changeCapexPaymentMode,
  changeCapexYearValue,
  getCapexRowState,
} from '../../capexDistribution';
import {
  buildCapexExportWorkbook,
  buildCapexTemplateWorkbook,
  CAPEX_TEMPLATE_FILENAME,
  capexExportFilename,
  parseCapexWorkbook,
} from '../../capexExcel';
import { FieldList, SectionShell, type SectionProps } from './common';
import { CapexGroupIcon } from './CapexGroupIcon';

export function ProjectSection({ project, update, customers }: SectionProps) {
  const p = project.project;
  const scenarios = project.scenarios ?? [];
  const applications = project.applications ?? [];
  const applicationCustomers = customers ?? [];
  const firstYearOptions = Array.from(
    { length: Math.max(2045, p.start_year) - 2020 + 1 },
    (_, index) => 2020 + index,
  );

  const updateProject = (
    field:
      | 'currency'
      | 'unit'
      | 'discount_rate_pct'
      | 'use_wacc',
    value: string | number | boolean,
  ) => {
    update((prev) => {
      if (field === 'currency') prev.project.currency = String(value);
      else if (field === 'unit') prev.project.unit = String(value);
      else if (field === 'discount_rate_pct') {
        prev.project.discount_rate_pct = Number(value);
      } else if (field === 'use_wacc') {
        prev.project.use_wacc = Boolean(value);
      }
    });
  };

  const changeStartYear = (value: string) => {
    const nextYear = Number(value);
    if (!Number.isFinite(nextYear)) return;
    update((prev) => {
      shiftProjectStartYear(prev, nextYear);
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

  const applicationRows: GridRow[] = applications.map((item) => ({
    id: item.id,
    document_type: item.document_type,
    customer: item.customer,
    description: item.description,
    date: item.date,
  }));

  const applicationColumns: GridColumn[] = [
    {
      field: 'document_type',
      header: 'Тип документа',
      editable: true,
      options: ['Номинация', 'LOI', 'Протокол'],
      width: 170,
    },
    {
      field: 'customer',
      header: 'Заказчик',
      editable: applicationCustomers.length > 0,
      options: applicationCustomers,
      width: 220,
    },
    {
      field: 'description',
      header: 'Описание',
      editable: true,
    },
    {
      field: 'date',
      header: 'Дата',
      editable: true,
      width: 130,
    },
    { field: '__delete', header: '', width: 56, minWidth: 40 },
  ];

  const addApplicationRow = () => {
    const id = `app-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(
      2,
      '0',
    )}-${String(now.getDate()).padStart(2, '0')}`;
    update((prev) => {
      prev.applications = [
        ...(prev.applications ?? []),
        {
          id,
          document_type: 'Номинация',
          customer: applicationCustomers[0] ?? '',
          description: '',
          date: today,
        },
      ];
    });
  };

  const onApplicationChange = (
    id: string,
    field: string,
    value: unknown,
  ) => {
    update((prev) => {
      const item = (prev.applications ?? []).find((row) => row.id === id);
      if (!item) return;
      if (field === 'document_type') item.document_type = String(value);
      else if (field === 'customer') item.customer = String(value);
      else if (field === 'description') item.description = String(value);
      else if (field === 'date') item.date = String(value);
    });
  };

  const deleteApplicationRow = (id: string) => {
    update((prev) => {
      prev.applications = (prev.applications ?? []).filter(
        (row) => row.id !== id,
      );
    });
  };

  return (
    <>
      <SectionShell
        title="Проект и сценарии"
        hint="Базовые параметры проекта и множители сценариев. Значения можно редактировать."
      >
      <div className="edit-form-grid project-params-grid">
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
        <label className="edit-field">
          <span>Первый год расчёта</span>
          <select
            value={p.start_year}
            onChange={(event) => changeStartYear(event.target.value)}
          >
            {firstYearOptions.map((year) => (
              <option key={year} value={year}>
                {year}
              </option>
            ))}
          </select>
        </label>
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
      </div>
      <p className="muted small">
        При изменении первого года расчёта все годовые привязки (CAPEX,
        финансирование, запуск, терминальная стоимость) сдвигаются вместе с ним;
        длительность расчёта сохраняется.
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

      <section className="input-section project-applications-section">
        <div className="section-head">
          <div>
            <h3>Приложения</h3>
            <p className="muted small">
              Реестр документов по проекту: номинация, LOI, протокол. Дата — в
              формате ГГГГ-ММ-ДД.
            </p>
          </div>
          <div className="section-head-action">
            <button
              type="button"
              className="app-add-row-btn"
              onClick={addApplicationRow}
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M12 5v14M5 12h14" />
              </svg>
              Добавить строку
            </button>
          </div>
        </div>
        {applicationCustomers.length === 0 && (
          <p className="muted small">
            В карточке проекта не выбраны заказчики — список для выбора
            заказчика пуст.
          </p>
        )}
        <InputGrid
          rows={applicationRows}
          columns={applicationColumns}
          onCellChange={onApplicationChange}
          onCellClicked={(id, field) => {
            if (field === '__delete') deleteApplicationRow(id);
          }}
          autoHeight
        />
      </section>
    </>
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

  const yearColumns = (prefix: string, percent = false): GridColumn[] =>
    years.map((year) => ({
      field: `${prefix}${year}`,
      header: String(year),
      editable: true,
      numeric: true,
      percent,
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
    ...yearColumns('p', true),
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
      percent: true,
      width: 140,
    },
    {
      field: 'allocation_pct',
      header: 'Распределение, %',
      editable: true,
      numeric: true,
      percent: true,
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

const capexNumber = new Intl.NumberFormat('ru-RU', {
  maximumFractionDigits: 0,
});

const capexPercentNumber = new Intl.NumberFormat('ru-RU', {
  maximumFractionDigits: 1,
});

function formatCapexPercent(value: number): string {
  return `${capexPercentNumber.format(Number.isFinite(value) ? value : 0)}%`;
}

function formatAttachmentSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 Б';
  const units = ['Б', 'КБ', 'МБ', 'ГБ'];
  const index = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1024)),
    units.length - 1,
  );
  const value = bytes / 1024 ** index;
  return `${index === 0 || value >= 10 ? Math.round(value) : value.toFixed(1)} ${
    units[index]
  }`;
}

function readCapexAttachment(file: File): Promise<CapexAttachment> {
  return new Promise((resolve) => {
    const base: CapexAttachment = {
      id:
        typeof crypto !== 'undefined' && 'randomUUID' in crypto
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      name: file.name,
      size: file.size,
      type: file.type || 'application/octet-stream',
      uploaded_at: new Date().toISOString(),
    };
    const reader = new FileReader();
    reader.onload = () =>
      resolve({
        ...base,
        data_url: typeof reader.result === 'string' ? reader.result : undefined,
      });
    reader.onerror = () => resolve(base);
    reader.readAsDataURL(file);
  });
}

export function CapexSection({ project, update }: SectionProps) {
  const years = yearsOf(project);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(
    () => new Set(project.capex[0] ? [project.capex[0].id] : []),
  );
  const [attachmentsItemId, setAttachmentsItemId] = useState<string | null>(
    null,
  );
  const [isAttachmentsDragging, setIsAttachmentsDragging] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importMode, setImportMode] = useState<'replace' | 'append'>('replace');
  const [importErrors, setImportErrors] = useState<string[]>([]);
  const importFileRef = useRef<HTMLInputElement | null>(null);
  const selectedCount = selectedIds.size;
  const attachmentsItem =
    attachmentsItemId === null
      ? undefined
      : project.capex.find((c) => c.id === attachmentsItemId);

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
      __selected: selectedIds.has(item.id) ? 1 : 0,
      asset: item.asset,
      group: capexGroupLabel(item.group),
      group_code: item.group,
      commissioning_year: item.commissioning_year,
      amount: item.amount,
      life: item.life,
      depreciation_year: annualDepreciation(item.amount, item.life),
      payment_mode: state.mode === 'percent' ? 'Проценты' : 'Сумма',
      payment_is_percent: state.mode === 'percent' ? 1 : 0,
      attachments_count: (item.attachments ?? []).length,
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
      selectAll: true,
    },
    {
      field: 'group_icon',
      header: '',
      width: 40,
      minWidth: 36,
      pinned: 'left',
      renderCell: (_value, data) => (
        <CapexGroupIcon group={String(data.group_code ?? 'other')} />
      ),
    },
    {
      field: 'group',
      header: 'Группа',
      editable: true,
      width: 215,
      pinned: 'left',
      sortable: true,
      filter: true,
      options: CAPEX_GROUP_OPTIONS.map((item) => item.label),
    },
    {
      field: 'asset',
      header: 'Актив',
      editable: true,
      sortable: true,
      filter: true,
      width: 170,
    },
    {
      field: 'attachments',
      header: 'Вложения',
      width: 112,
      renderCell: (_value, data) => {
        const count = Number(data.attachments_count) || 0;
        return (
          <button
            type="button"
            className={`capex-attach-btn${count > 0 ? ' has-files' : ''}`}
            onClick={(event) => {
              event.stopPropagation();
              setAttachmentsItemId(String(data.id));
            }}
            title={
              count > 0
                ? `Вложения (${count}) — открыть список`
                : 'Прикрепить вложения'
            }
            aria-label={`Вложения — ${String(data.asset ?? '')}`}
          >
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48" />
            </svg>
            {count > 0 && (
              <span className="capex-attach-count">{count}</span>
            )}
          </button>
        );
      },
    },
    {
      field: 'commissioning_year',
      header: 'Ввод в экспл.',
      editable: true,
      numeric: true,
      sortable: true,
      filter: true,
      width: 100,
      groupDigits: false,
    },
    {
      field: 'amount',
      header: 'Сумма',
      editable: true,
      numeric: true,
      sortable: true,
      filter: true,
      width: 120,
    },
    {
      field: 'life',
      header: 'Срок, лет',
      editable: true,
      numeric: true,
      sortable: true,
      filter: true,
      width: 80,
      groupDigits: false,
    },
    {
      field: 'depreciation_year',
      header: 'Амортизация/год',
      numeric: true,
      sortable: true,
      filter: true,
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
      sortable: true,
      filter: true,
      percent: (data: GridRow) => data.payment_is_percent === 1,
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
      width: 112,
      cellClass: 'capex-status-cell',
      renderCell: (_value, data) =>
        data.status_kind === 'valid' ? (
          <span
            className="capex-status-check"
            title="Распределение корректно"
            aria-label="Распределение корректно"
          >
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.6"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M5 12.5l4.5 4.5L19 7" />
            </svg>
          </span>
        ) : null,
    },
  ];

  const onChange = (id: string, field: string, value: unknown) => {
    update((p) => {
      const index = p.capex.findIndex((c) => c.id === id);
      if (index < 0) return;
      const item = p.capex[index];
      const projectYears = yearsOf(p);
      if (field === 'asset') item.asset = String(value);
      else if (field === 'group') item.group = capexGroupCode(String(value));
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
    const commissioningYear = project.project.start_year;
    update((p) => {
      p.capex.push({
        id,
        asset: `Новый актив ${p.capex.length + 1}`,
        group: 'equipment',
        amount: 0,
        life: 10,
        commissioning_year: commissioningYear,
        payment_mode: 'percent',
      });
    });
    setSelectedIds(new Set([id]));
  };

  const duplicateSelected = () => {
    if (selectedIds.size === 0) return;
    const existingIds = new Set(project.capex.map((c) => c.id));
    let maxNumber = project.capex.reduce((max, c) => {
      const match = /^A(\d+)$/.exec(c.id);
      return match ? Math.max(max, Number(match[1])) : max;
    }, project.capex.length);
    const newIds: string[] = [];
    const additions = project.capex
      .filter((item) => selectedIds.has(item.id))
      .map((source) => {
        let newId = '';
        do {
          maxNumber += 1;
          newId = `A${maxNumber}`;
        } while (existingIds.has(newId));
        existingIds.add(newId);
        newIds.push(newId);
        return {
          ...structuredClone(source),
          id: newId,
          asset: `${source.asset} (копия)`,
        };
      });
    if (additions.length === 0) return;
    update((p) => {
      p.capex.push(...structuredClone(additions));
    });
    setSelectedIds(new Set(newIds));
  };

  const deleteSelected = () => {
    if (selectedIds.size === 0) return;
    const idsToDelete = new Set(selectedIds);
    update((p) => {
      p.capex = p.capex.filter((c) => !idsToDelete.has(c.id));
    });
    if (attachmentsItemId !== null && idsToDelete.has(attachmentsItemId)) {
      setAttachmentsItemId(null);
    }
    setSelectedIds(new Set());
  };

  const onClick = (id: string, field: string) => {
    if (field === '__select') {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      });
    }
  };

  const selectionWord =
    selectedCount === 0
      ? 'выбранные'
      : selectedCount === 1
        ? 'выбранный'
        : `выбранные (${selectedCount})`;

  const exportCapexToExcel = () => {
    const workbook = buildCapexExportWorkbook(project.capex, years);
    XLSX.writeFile(workbook, capexExportFilename(project.project.name));
  };

  const downloadCapexTemplate = () => {
    const workbook = buildCapexTemplateWorkbook(years);
    XLSX.writeFile(workbook, CAPEX_TEMPLATE_FILENAME);
  };

  const closeImportModal = () => {
    setImportModalOpen(false);
    setImportErrors([]);
    if (importFileRef.current) importFileRef.current.value = '';
  };

  const onImportFileSelected = async (
    event: ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setImportErrors([]);
    try {
      const buffer = await file.arrayBuffer();
      const parsed = parseCapexWorkbook(buffer, years);
      if (parsed.errors.length > 0) {
        setImportErrors(parsed.errors);
        return;
      }
      const newIds: string[] = [];
      update((p) => {
        const existing = importMode === 'append' ? p.capex : [];
        const existingIds = new Set(existing.map((item) => item.id));
        let maxNumber = existing.reduce((max, item) => {
          const match = /^A(\d+)$/.exec(item.id);
          return match ? Math.max(max, Number(match[1])) : max;
        }, existing.length);
        const imported: CapexItem[] = parsed.rows.map((row) => {
          let id = '';
          do {
            maxNumber += 1;
            id = `A${maxNumber}`;
          } while (existingIds.has(id));
          existingIds.add(id);
          newIds.push(id);
          return { id, ...row };
        });
        p.capex =
          importMode === 'append' ? [...p.capex, ...imported] : imported;
      });
      setSelectedIds(new Set(newIds));
      closeImportModal();
    } catch (error) {
      setImportErrors([
        error instanceof Error
          ? error.message
          : 'Не удалось импортировать файл Excel.',
      ]);
    }
  };

  const addAttachments = async (files: File[]) => {
    if (files.length === 0 || attachmentsItemId === null) return;
    const uploaded = await Promise.all(
      files.map((file) => readCapexAttachment(file)),
    );
    const targetId = attachmentsItemId;
    update((p) => {
      const item = p.capex.find((c) => c.id === targetId);
      if (!item) return;
      item.attachments = [...(item.attachments ?? []), ...uploaded];
    });
  };

  const onAttachmentsSelected = async (
    event: ChangeEvent<HTMLInputElement>,
  ) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    await addAttachments(files);
  };

  const hasDraggedFiles = (event: DragEvent<HTMLElement>) =>
    Array.from(event.dataTransfer?.types ?? []).includes('Files');

  const onModalDragEnter = (event: DragEvent<HTMLDivElement>) => {
    if (!hasDraggedFiles(event)) return;
    event.preventDefault();
    event.stopPropagation();
    setIsAttachmentsDragging(true);
  };

  const onModalDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (!hasDraggedFiles(event)) return;
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = 'copy';
    if (!isAttachmentsDragging) setIsAttachmentsDragging(true);
  };

  const onModalDragLeave = (event: DragEvent<HTMLDivElement>) => {
    if (!hasDraggedFiles(event)) return;
    const nextTarget = event.relatedTarget as Node | null;
    if (nextTarget && event.currentTarget.contains(nextTarget)) return;
    setIsAttachmentsDragging(false);
  };

  const onModalDrop = async (event: DragEvent<HTMLDivElement>) => {
    if (!hasDraggedFiles(event)) return;
    event.preventDefault();
    event.stopPropagation();
    setIsAttachmentsDragging(false);
    const files = Array.from(event.dataTransfer?.files ?? []);
    await addAttachments(files);
  };

  const removeAttachment = (itemId: string, attachmentId: string) => {
    update((p) => {
      const item = p.capex.find((c) => c.id === itemId);
      if (!item) return;
      item.attachments = (item.attachments ?? []).filter(
        (attachment) => attachment.id !== attachmentId,
      );
    });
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

  const totalByYear = years.map((year) =>
    rowStates.reduce(
      (sum, { state }) => sum + (state.payments[String(year)] ?? 0),
      0,
    ),
  );
  const summaryRow: GridRow = {
    id: '',
    __summary: 1,
    __selected: 0,
    group: 'Итого',
    group_code: '',
    asset: '',
    attachments_count: '',
    commissioning_year: '',
    amount: totalCapex,
    life: '',
    depreciation_year: totalDepreciation,
    payment_mode: '',
    payment_is_percent: 0,
    distributed: totalDistributed,
    status: '',
  };
  years.forEach((year, index) => {
    summaryRow[`p${year}`] = totalByYear[index] ?? 0;
  });

  return (
    <SectionShell
      title="CAPEX и амортизация"
      action={
        <div className="toolbar capex-toolbar">
        <button
          type="button"
          className="icon-tool-btn"
          onClick={addItem}
          title="Добавить актив"
          aria-label="Добавить актив"
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M12 5v14M5 12h14" />
          </svg>
        </button>
        <button
          type="button"
          className="icon-tool-btn"
          onClick={duplicateSelected}
          disabled={selectedCount === 0}
          title={`Дублировать ${selectionWord}`}
          aria-label={`Дублировать ${selectionWord}`}
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <rect x="9" y="9" width="13" height="13" rx="2" />
            <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
          </svg>
        </button>
        <button
          type="button"
          className="icon-tool-btn icon-tool-btn-danger"
          onClick={deleteSelected}
          disabled={selectedCount === 0}
          title={`Удалить ${selectionWord}`}
          aria-label={`Удалить ${selectionWord}`}
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <polyline points="3 6 5 6 21 6" />
            <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
            <path d="M10 11v6" />
            <path d="M14 11v6" />
            <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
          </svg>
        </button>
        <span className="capex-toolbar-divider" aria-hidden="true" />
        <button
          type="button"
          className="icon-tool-btn"
          onClick={() => {
            setImportErrors([]);
            setImportModalOpen(true);
          }}
          title="Импорт из Excel"
          aria-label="Импорт из Excel"
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M12 3v12" />
            <path d="M7 10l5 5 5-5" />
            <path d="M5 21h14" />
          </svg>
        </button>
        <button
          type="button"
          className="icon-tool-btn"
          onClick={exportCapexToExcel}
          title="Экспорт в Excel"
          aria-label="Экспорт в Excel"
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M12 15V3" />
            <path d="M7 8l5-5 5 5" />
            <path d="M5 21h14" />
          </svg>
        </button>
        </div>
      }
    >
      <div className="capex-grid-scope">
        <InputGrid
          rows={rows}
          columns={columns}
          onCellChange={onChange}
          onCellClicked={onClick}
          onSelectAllChange={(selectAll) => {
            setSelectedIds(
              selectAll
                ? new Set(project.capex.map((item) => item.id))
                : new Set(),
            );
          }}
          pinnedBottomRowData={rowStates.length > 0 ? [summaryRow] : []}
          height={544}
          headerHeight={42}
        />
      </div>

      <p className="capex-policy-note">
        Политика амортизации: метод — {project.depreciation.method} ·
        конвенция — {project.depreciation.convention} · Contingency CAPEX —{' '}
        {fmt(project.contingency.capex_pct)}%
      </p>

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

      {attachmentsItem && (
        <div
          className="modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setAttachmentsItemId(null);
            }
          }}
        >
          <div
            className={`capex-attachments-modal${
              isAttachmentsDragging ? ' is-dragover' : ''
            }`}
            role="dialog"
            aria-modal="true"
            aria-label="Вложения актива"
            onDragEnter={onModalDragEnter}
            onDragOver={onModalDragOver}
            onDragLeave={onModalDragLeave}
            onDrop={onModalDrop}
          >
            {isAttachmentsDragging && (
              <div className="capex-attachments-dropzone" aria-hidden="true">
                <svg
                  width="28"
                  height="28"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M12 16V4" />
                  <path d="M7 9l5-5 5 5" />
                  <path d="M20 16v3a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-3" />
                </svg>
                <span>Отпустите файлы, чтобы прикрепить их к активу</span>
              </div>
            )}
            <div className="capex-attachments-head">
              <div>
                <div className="eyebrow">Вложения CAPEX</div>
                <h3>{attachmentsItem.asset || attachmentsItem.id}</h3>
              </div>
              <button
                type="button"
                className="capex-attachments-close"
                onClick={() => setAttachmentsItemId(null)}
                aria-label="Закрыть"
              >
                ×
              </button>
            </div>
            <div className="capex-attachments-body">
              <label className="capex-attachments-add">
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M12 5v14M5 12h14" />
                </svg>
                Добавить вложения
                <input
                  type="file"
                  multiple
                  onChange={onAttachmentsSelected}
                />
              </label>

              {(attachmentsItem.attachments ?? []).length > 0 ? (
                <ul className="document-list capex-attachments-list">
                  {(attachmentsItem.attachments ?? []).map((attachment) => (
                    <li key={attachment.id}>
                      {attachment.data_url ? (
                        <a
                          href={attachment.data_url}
                          download={attachment.name}
                          className="capex-attachment-name"
                        >
                          {attachment.name}
                        </a>
                      ) : (
                        <span className="capex-attachment-name">
                          {attachment.name}
                        </span>
                      )}
                      <span className="doc-size">
                        {formatAttachmentSize(attachment.size)}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          removeAttachment(attachmentsItem.id, attachment.id)
                        }
                      >
                        Удалить
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted small capex-attachments-empty">
                  Вложений пока нет. Перетащите файлы сюда или нажмите
                  «Добавить вложения», чтобы прикрепить их к активу.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {importModalOpen && (
        <div
          className="modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeImportModal();
          }}
        >
          <div
            className="capex-attachments-modal capex-import-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Импорт CAPEX из Excel"
          >
            <div className="capex-attachments-head">
              <div>
                <div className="eyebrow">Импорт CAPEX</div>
                <h3>Импорт из Excel</h3>
              </div>
              <button
                type="button"
                className="capex-attachments-close"
                onClick={closeImportModal}
                aria-label="Закрыть"
              >
                ×
              </button>
            </div>
            <div className="capex-import-body">
              <p className="capex-import-text">
                Скачайте шаблон, заполните лист CAPEX и загрузите файл Excel.
                Годовые колонки шаблона соответствуют годам проекта:{' '}
                {years[0]}–{years[years.length - 1]}.
              </p>
              <div className="capex-import-template">
                <button
                  type="button"
                  className="capex-import-template-btn"
                  onClick={downloadCapexTemplate}
                >
                  <svg
                    width="15"
                    height="15"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M12 3v12" />
                    <path d="M7 10l5 5 5-5" />
                    <path d="M5 21h14" />
                  </svg>
                  Скачать шаблон Excel
                </button>
                <span className="capex-import-template-note">
                  Шаблон содержит листы «CAPEX», «Пример» и «Подсказка».
                </span>
              </div>

              <fieldset className="capex-import-modes">
                <legend>Режим импорта</legend>
                <label>
                  <input
                    type="radio"
                    name="capex-import-mode"
                    checked={importMode === 'replace'}
                    onChange={() => setImportMode('replace')}
                  />
                  <span>Заменить текущую таблицу CAPEX</span>
                </label>
                <label>
                  <input
                    type="radio"
                    name="capex-import-mode"
                    checked={importMode === 'append'}
                    onChange={() => setImportMode('append')}
                  />
                  <span>Добавить строки к текущим активам</span>
                </label>
              </fieldset>

              {importErrors.length > 0 && (
                <div className="capex-import-errors" role="alert">
                  <strong>Импорт не выполнен:</strong>
                  <ul>
                    {importErrors.slice(0, 12).map((error, index) => (
                      <li key={`${index}-${error}`}>{error}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="capex-import-actions">
                <label className="capex-import-upload">
                  <svg
                    width="15"
                    height="15"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M12 15V3" />
                    <path d="M7 8l5-5 5 5" />
                    <path d="M5 21h14" />
                  </svg>
                  Выбрать файл Excel
                  <input
                    ref={importFileRef}
                    type="file"
                    accept=".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
                    onChange={onImportFileSelected}
                  />
                </label>
                <button
                  type="button"
                  className="capex-import-cancel"
                  onClick={closeImportModal}
                >
                  Отмена
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </SectionShell>
  );
}
