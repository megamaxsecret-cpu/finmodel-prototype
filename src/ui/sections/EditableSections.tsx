import { useState } from 'react';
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

  const fxCurrencies = ['USD', 'EUR', 'CNY'];
  const fxRows: GridRow[] = fxCurrencies.map((currency) => {
    const row: GridRow = { id: currency, currency };
    years.forEach((year, i) => {
      row[`fx${year}`] =
        project.fx_bases?.[currency]?.[i] ??
        project.macro[`${currency}_RUB`]?.[0] ??
        0;
    });
    return row;
  });

  const fxColumns: GridColumn[] = [
    { field: 'currency', header: 'Валюта', width: 100 },
    ...years.map((year) => ({
      field: `fx${year}`,
      header: String(year),
      editable: true,
      numeric: true,
      width: 100,
    })),
  ];

  const onFxBaseChange = (currency: string, field: string, value: unknown) => {
    const year = Number(field.slice(2));
    update((p) => {
      const existing = p.fx_bases?.[currency];
      const current = Array.isArray(existing)
        ? existing
        : years.map(() => p.macro[`${currency}_RUB`]?.[0] ?? 0);
      const next = [...current];
      const idx = year - p.project.start_year;
      if (idx >= 0 && idx < next.length) {
        next[idx] = Number(value);
        p.fx_bases = { ...(p.fx_bases ?? {}), [currency]: next };
      }
    });
  };

  return (
    <SectionShell
      title="Макропоказатели, %"
      hint="CPI, PPI, индексация зарплат, курсы и ключевая ставка по годам."
    >
      <InputGrid rows={rows} columns={columns} onCellChange={onChange} autoHeight />

      <h4 className="subhead">База FX, RUB за 1</h4>
      <InputGrid
        rows={fxRows}
        columns={fxColumns}
        onCellChange={onFxBaseChange}
        autoHeight
      />
      <p className="muted small">
        База FX задаётся по годам. FX-фактор = курс года / база года. Если база
        не задана — берётся курс первого года.
      </p>
    </SectionShell>
  );
}

const PAYROLL_GROUPS = [
  { id: 'direct', label: 'Прямой' },
  { id: 'indirect', label: 'Косвенный' },
  { id: 'sga', label: 'АУП' },
] as const;

type PayrollGroupId = (typeof PAYROLL_GROUPS)[number]['id'];

const PAYROLL_FILTERS = [
  { id: 'all', label: 'Весь персонал' },
  ...PAYROLL_GROUPS,
] as const;

type PayrollFilter = (typeof PAYROLL_FILTERS)[number]['id'];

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
      ? [{ field: 'group_label', header: 'Группа', width: 120 }]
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

  return (
    <SectionShell
      title="Персонал"
      hint="Численность по годам, оклад в месяц (тыс. руб.), страховые взносы и распределение — по каждой роли."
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
    </SectionShell>
  );
}

const CAPEX_GROUPS = ['equipment', 'tooling', 'building', 'intangibles', 'other'];

const capexNumber = new Intl.NumberFormat('ru-RU', {
  maximumFractionDigits: 0,
});

export function CapexSection({ project, update }: SectionProps) {
  const years = yearsOf(project);
  const [selectedId, setSelectedId] = useState(project.capex[0]?.id ?? '');
  const selectedItem = project.capex.find((c) => c.id === selectedId);

  const contingencyRate = project.contingency.capex_pct / 100;
  const annualDepreciation = (amount: number, life: number) =>
    life > 0 ? (amount * (1 + contingencyRate)) / life : 0;

  const rows: GridRow[] = project.capex.map((c) => ({
    id: c.id,
    __selected: c.id === selectedId ? 1 : 0,
    asset: c.asset,
    group: c.group,
    year: c.year,
    commissioning_year: c.commissioning_year ?? c.year,
    amount: c.amount,
    life: c.life,
    depreciation_year: annualDepreciation(c.amount, c.life),
    __duplicate: '',
    __delete: '',
  }));

  const columns: GridColumn[] = [
    { field: '__select', header: '', width: 48, minWidth: 40 },
    { field: 'asset', header: 'Актив', editable: true, width: 190 },
    {
      field: 'group',
      header: 'Группа',
      editable: true,
      width: 130,
      options: CAPEX_GROUPS,
    },
    {
      field: 'year',
      header: 'Год',
      editable: true,
      numeric: true,
      width: 90,
      groupDigits: false,
    },
    {
      field: 'commissioning_year',
      header: 'Ввод в экспл.',
      editable: true,
      numeric: true,
      width: 120,
      groupDigits: false,
    },
    { field: 'amount', header: 'Сумма', editable: true, numeric: true, width: 130 },
    {
      field: 'life',
      header: 'Срок, лет',
      editable: true,
      numeric: true,
      width: 100,
      groupDigits: false,
    },
    {
      field: 'depreciation_year',
      header: 'Амортизация/год',
      numeric: true,
      width: 150,
    },
    { field: '__duplicate', header: '', width: 60, minWidth: 40 },
    { field: '__delete', header: '', width: 60, minWidth: 40 },
  ];

  const toolingItems = project.capex.filter((c) => c.group === 'tooling');

  const toolingRows: GridRow[] = toolingItems.map((c) => {
    const row: GridRow = {
      id: c.id,
      asset: c.asset,
      amount: c.amount,
      payments_total: years.reduce(
        (sum, year) => sum + (c.payments?.[String(year)] ?? 0),
        0,
      ),
    };
    years.forEach((year) => {
      row[`p${year}`] = c.payments?.[String(year)] ?? 0;
    });
    return row;
  });

  const toolingColumns: GridColumn[] = [
    { field: 'asset', header: 'Оснастка', width: 190 },
    ...years.map((year) => ({
      field: `p${year}`,
      header: String(year),
      editable: true,
      numeric: true,
      width: 100,
    })),
    {
      field: 'payments_total',
      header: 'Итого платежей',
      numeric: true,
      width: 140,
    },
    { field: 'amount', header: 'Сумма актива', numeric: true, width: 130 },
  ];

  const onChange = (id: string, field: string, value: unknown) => {
    update((p) => {
      const item = p.capex.find((c) => c.id === id);
      if (!item) return;
      if (field === 'asset') item.asset = String(value);
      else if (field === 'group') {
        item.group = String(value);
        if (item.group !== 'tooling') delete item.payments;
      } else if (field === 'year') item.year = Number(value);
      else if (field === 'commissioning_year') item.commissioning_year = Number(value);
      else if (field === 'amount') item.amount = Number(value);
      else if (field === 'life') item.life = Number(value);
    });
  };

  const onToolingPaymentChange = (
    id: string,
    field: string,
    value: unknown,
  ) => {
    if (!field.startsWith('p')) return;
    const year = field.slice(1);

    update((p) => {
      const item = p.capex.find((c) => c.id === id);
      if (!item) return;

      const payments = { ...(item.payments ?? {}) };
      const amount = Number(value);
      if (amount === 0) delete payments[year];
      else payments[year] = amount;
      item.payments = payments;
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

  return (
    <SectionShell
      title="CAPEX и амортизация"
      hint="Сумма, срок службы и ввод в эксплуатацию. Contingency капитализируется; амортизация считается автоматически."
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
        height={280}
      />

      <h4 className="subhead">Платежи по оснастке по годам</h4>
      {toolingItems.length > 0 ? (
        <>
          <InputGrid
            rows={toolingRows}
            columns={toolingColumns}
            onCellChange={onToolingPaymentChange}
            autoHeight
          />
          <p className="muted small">
            График платежей заменяет разовый платёж года затрат: если хотя бы
            одна ячейка заполнена, в денежный поток идут указанные суммы.
            Пустой график — платёж относится на год актива. «Сумма актива» —
            полная стоимость для амортизации.
          </p>
        </>
      ) : (
        <p className="muted small">
          Добавьте актив с группой <code>tooling</code>, чтобы задать платежи
          по годам.
        </p>
      )}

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
