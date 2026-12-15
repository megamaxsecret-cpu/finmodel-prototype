import { useState, type ReactNode } from 'react';
import type {
  CashFlowMetrics,
  EngineResult,
  OverheadCategory,
  ProductMetric,
  SgaCategory,
} from '../types';
import { collapsedByDefault } from './hierarchy';
import { FieldList, ReadOnlyTable } from './sections/common';
import { OVERHEAD_CATEGORIES } from '../overheadCategories';
import {
  SGA_CATEGORIES,
  SGA_MARKETING_CHILDREN,
  SGA_TOP_CATEGORIES,
} from '../sgaCategories';
import { fmt } from './utils';
import { ReportKpiSummary } from './ReportKpiSummary';

interface Props {
  result: EngineResult;
}

interface Line {
  label: string;
  values: number[];
  bold?: boolean;
  memo?: boolean;
  indent?: boolean;
  noValues?: boolean;
  accent?: 'blue';
  format?: 'number' | 'percent';
}

interface PlNode {
  id: string;
  label: string;
  values: number[];
  bold?: boolean;
  memo?: boolean;
  highlight?: boolean;
  format?: 'percent';
  children?: PlNode[];
}

const PL_SHORT_LABELS: Record<string, string> = {
  'Ремонт и обслуживание зданий, оборудования':
    'Ремонт зданий и оборуд.',
  'Гарантийный ремонт, рекламации': 'Гарант. ремонт и рекламации',
  'Поддержка ИТ-инфраструктуры, лицензии ПО':
    'ИТ-поддержка и лицензии',
  'Налоги и отчисления в бюджет': 'Налоги и отчисления',
  'Расходы на аренду активов': 'Аренда активов',
  'Юридические, консультационные и информационные услуги':
    'Юрид. и консульт. услуги',
  'Услуги столовой и кейтеринг': 'Столовая и кейтеринг',
  'Компенсация за использование авто': 'Компенсация за авто',
  'Прочие управленческие расходы': 'Прочие управл. расходы',
  'Дизайн и производство коммуникационных материалов, видео, сувениров, веб-ресурсы':
    'Дизайн, видео, сувениры',
};

function plShortLabel(label: string): string {
  return PL_SHORT_LABELS[label] ?? label;
}

export function ReportsPanel({ result }: Props) {
  const years = result.years;
  const r = result.rows;

  const overheadCategoryValues = new Map<OverheadCategory, number[]>();
  for (const category of OVERHEAD_CATEGORIES) {
    overheadCategoryValues.set(
      category.key,
      new Array(result.years.length).fill(0),
    );
  }
  for (const component of result.overheadBreakdown) {
    const target =
      overheadCategoryValues.get(component.category) ??
      overheadCategoryValues.get('other')!;
    for (let i = 0; i < result.years.length; i++) {
      target[i] += component.values[i] ?? 0;
    }
  }
  const otherCategory = overheadCategoryValues.get('other')!;
  r.forEach((row, i) => {
    otherCategory[i] += row.otherDirectCost ?? 0;
  });

  const overheadDetail: PlNode[] = OVERHEAD_CATEGORIES.map((category) => ({
    id: `oh-cat-${category.key}`,
    label: plShortLabel(category.label),
    values: (overheadCategoryValues.get(category.key) ?? []).map(
      (value) => -value,
    ),
  }));

  const sgaCategoryValues = new Map<SgaCategory, number[]>();
  for (const category of SGA_CATEGORIES) {
    sgaCategoryValues.set(
      category.key,
      new Array(result.years.length).fill(0),
    );
  }
  for (const component of result.sgaBreakdown) {
    const target =
      sgaCategoryValues.get(component.category) ??
      sgaCategoryValues.get('other_admin')!;
    for (let i = 0; i < result.years.length; i++) {
      target[i] += component.values[i] ?? 0;
    }
  }

  const marketingValues = (sgaCategoryValues.get('marketing') ?? []).map(
    (value, index) =>
      value +
      SGA_MARKETING_CHILDREN.reduce(
        (sum, child) =>
          sum + (sgaCategoryValues.get(child.key)?.[index] ?? 0),
        0,
      ),
  );

  const sgaDetail: PlNode[] = SGA_TOP_CATEGORIES.map((category) => {
    if (category.key === 'marketing') {
      return {
        id: 'sga-cat-marketing',
        label: 'Маркетинговые услуги',
        values: marketingValues.map((value) => -value),
        children: SGA_MARKETING_CHILDREN.map((child) => ({
          id: `sga-cat-${child.key}`,
          label: plShortLabel(child.label),
          values: (sgaCategoryValues.get(child.key) ?? []).map(
            (value) => -value,
          ),
        })),
      };
    }
    return {
      id: `sga-cat-${category.key}`,
      label: plShortLabel(category.label),
      values: (sgaCategoryValues.get(category.key) ?? []).map(
        (value) => -value,
      ),
    };
  });

  const sgaLaborChildren: PlNode[] = [
    {
      id: 'sga-payroll',
      label: 'ФОТ',
      values: r.map((x) => -x.sgaFot),
      children: [
        {
          id: 'sga-worked',
          label: 'Оплата за отработ. время',
          values: r.map((x) => -x.sgaPayrollBase),
        },
        {
          id: 'sga-incentives',
          label: 'Поощрительные выплаты',
          values: r.map((x) => -x.sgaIncentives),
        },
        {
          id: 'sga-vacation',
          label: 'Оплата отпусков',
          values: r.map((x) => -x.sgaVacation),
        },
        {
          id: 'sga-vacation-reserve',
          label: 'Резерв на отпуска',
          values: r.map((x) => -x.sgaVacationReserve),
        },
        {
          id: 'sga-nonworked',
          label: 'Оплата за неотраб. время',
          values: r.map((x) => -x.sgaNonWorked),
        },
        {
          id: 'sga-other-accruals',
          label: 'Прочие виды начислений',
          values: r.map((x) => -x.sgaOtherAccruals),
        },
      ],
    },
    {
      id: 'sga-bonus-reserve',
      label: 'Резерв на премию (ЕСН)',
      values: r.map((x) => -x.sgaBonusReserve),
    },
    {
      id: 'sga-social',
      label: 'Страховые взносы',
      values: r.map((x) => -x.sgaSocial),
    },
    {
      id: 'sga-other-personnel',
      label: 'Прочие расходы на персонал',
      values: r.map((x) => -x.sgaOtherPersonnel),
    },
  ];

  const plTree: PlNode[] = [
    { id: 'revenue', label: 'Выручка', values: r.map((x) => x.revenue), bold: true },
    {
      id: 'direct-cost',
      label: 'Прямая себестоимость',
      values: r.map((x) => -x.directCost),
      bold: true,
      children: [
        {
          id: 'materials',
          label: 'Материалы',
          values: r.map((x) => -x.materialCost),
        },
        {
          id: 'direct-labor',
          label: 'Прямой труд',
          values: r.map((x) => -x.directLabor),
        },
        {
          id: 'transport',
          label: 'Транспортные расходы',
          values: r.map((x) => -x.transportCost),
        },
      ],
    },
    {
      id: 'gross-profit',
      label: 'Валовая прибыль',
      values: r.map((x) => x.grossProfit),
      bold: true,
      highlight: true,
    },
    {
      id: 'gross-margin',
      label: 'Рент. по валовой прибыли',
      values: r.map((x) => x.grossMarginPct),
      format: 'percent',
    },
    {
      id: 'production-overhead',
      label: 'Произв. накладные расходы',
      values: r.map((x) => -x.productionOverhead),
      bold: true,
      children: [
        {
          id: 'production-personnel',
          label: 'Оплата труда, вкл. налоги',
          values: r.map((x) => -x.productionPersonnel),
        },
        {
          id: 'production-depreciation',
          label: 'Амортизация (справочно)',
          values: r.map((x) => x.productionDepreciation),
          memo: true,
        },
        {
          id: 'production-other',
          label: 'Прочие ПНР, вкл.',
          values: r.map((x) => -x.productionOther),
          children: overheadDetail,
        },
      ],
    },
    {
      id: 'marginal-profit',
      label: 'Маржинальная прибыль',
      values: r.map((x) => x.marginalProfit),
      bold: true,
      highlight: true,
    },
    {
      id: 'contribution-margin',
      label: 'Рент. по марж. прибыли',
      values: r.map((x) => x.contributionMarginPct),
      format: 'percent',
    },
    {
      id: 'sga',
      label: 'КиАР',
      values: r.map((x) => -x.sga),
      bold: true,
      children: [
        {
          id: 'sga-labor',
          label: 'Оплата труда, вкл. налоги',
          values: r.map((x) => -x.sgaPersonnel),
          children: sgaLaborChildren,
        },
        {
          id: 'sga-depreciation',
          label: 'Амортизация (SGA)',
          values: r.map((x) => x.sgaDepreciation),
          memo: true,
        },
        {
          id: 'sga-other',
          label: 'Прочие, вкл.',
          values: r.map((x) => -x.sgaOther),
          children: sgaDetail,
        },
      ],
    },
    { id: 'other-income', label: 'Прочие доходы', values: r.map((x) => x.otherIncome) },
    { id: 'other-expense', label: 'Прочие расходы', values: r.map((x) => -x.otherExpense) },
    {
      id: 'ebitda',
      label: 'EBITDA',
      values: r.map((x) => x.ebitda),
      bold: true,
      highlight: true,
    },
    {
      id: 'depreciation',
      label: 'Амортизация',
      values: r.map((x) => -x.depreciation),
    },
    {
      id: 'ebit',
      label: 'EBIT',
      values: r.map((x) => x.ebit),
      bold: true,
      highlight: true,
    },
    { id: 'interest', label: 'Проценты', values: r.map((x) => -x.interest) },
    {
      id: 'property-tax',
      label: 'Налог на имущество',
      values: r.map((x) => -x.propertyTax),
    },
    {
      id: 'ebt',
      label: 'EBT',
      values: r.map((x) => x.ebt),
      bold: true,
      highlight: true,
    },
    { id: 'income-tax', label: 'Налог на прибыль', values: r.map((x) => -x.tax) },
    {
      id: 'net-profit',
      label: 'Чистая прибыль',
      values: r.map((x) => x.netProfit),
      bold: true,
      highlight: true,
    },
  ];

  const cfoBeforeInterest = r.map(
    (x) =>
      x.ebit +
      x.depreciation -
      (x.tax + x.propertyTax) -
      x.deltaWc,
  );
  const fcfBeforeFinancing = r.map(
    (x, i) => cfoBeforeInterest[i] + x.cfi,
  );
  const cf: Line[] = [
    { label: 'EBIT', values: r.map((x) => x.ebit) },
    { label: 'Амортизация', values: r.map((x) => x.depreciation) },
    {
      label: 'Налог на прибыль',
      values: r.map((x) => -(x.tax + x.propertyTax)),
    },
    {
      label: 'Изменения в оборотном капитале',
      values: r.map((x) => -x.deltaWc),
    },
    { label: 'CFO', values: cfoBeforeInterest, bold: true },
    { label: 'НДС CAPEX', values: r.map((x) => x.vatNet) },
    {
      label: 'CAPEX',
      values: r.map((x) => -(x.capex + x.contingency)),
    },
    { label: 'CFI', values: r.map((x) => x.cfi), bold: true },
    {
      label: 'Займы',
      values: r.map(() => 0),
      bold: true,
      noValues: true,
    },
    {
      label: 'Займы выданные',
      values: r.map((x) => x.debtDrawdown),
      indent: true,
    },
    {
      label: 'Выплата тела',
      values: r.map((x) => -x.principal),
      indent: true,
    },
    {
      label: 'Выплата процентов',
      values: r.map((x) => -x.interest),
      indent: true,
    },
    { label: 'FCF', values: fcfBeforeFinancing, bold: true },
    { label: 'Чистый денежный поток', values: r.map((x) => x.netCf), bold: true },
    {
      label: 'Остатки на начало периода',
      values: result.balance.map((_, i) =>
        i === 0 ? 0 : result.balance[i - 1].cash,
      ),
    },
    {
      label: 'Остатки на конец периода',
      values: result.balance.map((b) => b.cash),
      accent: 'blue',
    },
    {
      label: 'Прибыль доступная к распределению',
      values: r.map((x) => x.netProfit),
    },
  ];

  const funding: Line[] = [
    { label: 'Equity', values: r.map((x) => x.equity) },
    { label: 'Долг (drawdown)', values: r.map((x) => x.debtDrawdown) },
    { label: 'Гранты', values: r.map((x) => x.grants) },
    { label: 'CFO', values: r.map((x) => x.cfo) },
    { label: 'CAPEX + contingency', values: r.map((x) => -(x.capex + x.contingency)) },
    { label: 'ΔWC', values: r.map((x) => -x.deltaWc) },
    {
      label: 'Сальдо',
      values: r.map(
        (x) =>
          x.equity +
          x.debtDrawdown +
          x.grants +
          x.cfo -
          (x.capex + x.contingency + x.deltaWc),
      ),
      bold: true,
    },
  ];

  const balance: Line[] = [
    { label: 'Cash', values: result.balance.map((b) => b.cash) },
    { label: 'Дебиторская задолженность', values: result.balance.map((b) => b.ar) },
    { label: 'Запасы', values: result.balance.map((b) => b.inventory) },
    { label: 'NBV (основные средства)', values: result.balance.map((b) => b.nbv) },
    { label: 'НДС к возмещению', values: result.balance.map((b) => b.vatReceivable) },
    {
      label: 'Итого активы',
      values: result.balance.map((b) => b.totalAssets),
      bold: true,
    },
    { label: 'Кредиторская задолженность', values: result.balance.map((b) => b.ap) },
    { label: 'НДС к уплате', values: result.balance.map((b) => b.vatPayable) },
    { label: 'Долг', values: result.balance.map((b) => b.debt) },
    {
      label: 'Итого обязательства',
      values: result.balance.map((b) => b.totalLiabilities),
      bold: true,
    },
    { label: 'Уставный капитал', values: result.balance.map((b) => b.shareCapital) },
    { label: 'Гранты', values: result.balance.map((b) => b.grants) },
    {
      label: 'Нераспределённая прибыль',
      values: result.balance.map((b) => b.retainedEarnings),
    },
    { label: 'Итого капитал', values: result.balance.map((b) => b.totalEquity), bold: true },
    {
      label: 'Проверка (A − L − E)',
      values: result.balance.map((b) => b.check),
      bold: true,
    },
  ];

  return (
    <div className="reports">
      <ReportKpiSummary result={result} />

      <ReportSection title="P&L">
        <PnlTable years={years} nodes={plTree} />
        <p className="muted small report-table-note">
          Амортизация в разбивке производственных и коммерческих расходов
          показана справочно («в т.ч.») и вычитается один раз в строке
          «Амортизация» после EBITDA. Детализация ФОТ и накладные расходы на
          персонал вводятся в разделе «Персонал» на одного сотрудника. Группы
          строк можно сворачивать кнопками «+» / «−».
        </p>
      </ReportSection>

      <ReportTable
        title="Cash Flow"
        years={years}
        lines={cf}
        note="Каждый заём / кредит разбивается на строки «Займы выданные», «Выплата тела» и «Выплата процентов»."
      />

      <CashFlowBlock
        title="FCFF — свободный денежный поток фирмы"
        subtitle="Unlevered: после налогов, до обслуживания долга"
        metrics={result.fcff}
        years={years}
      />
      <CashFlowBlock
        title="FCFE — свободный денежный поток на капитал"
        subtitle="Levered: после процентов и погашения долга"
        metrics={result.fcfe}
        years={years}
      />

      <ReportTable title="Источники и использование" years={years} lines={funding} />
      <ReportTable title="Баланс" years={years} lines={balance} />
      <Product360Report result={result} />
    </div>
  );
}

function Product360Report({ result }: { result: EngineResult }) {
  const [year, setYear] = useState(result.years[0]);
  const [productId, setProductId] = useState(
    result.productMetrics[0]?.products[0]?.productId ?? '',
  );

  const activeYear = result.years.includes(year) ? year : result.years[0];
  const yearData =
    result.productMetrics.find((item) => item.year === activeYear) ??
    result.productMetrics[0];
  const products = yearData?.products ?? [];
  const selected =
    products.find((item) => item.productId === productId) ?? products[0];

  const rows = products.map((metric) => metricRows(metric));

  return (
    <ReportSection
      title="Product 360"
      subtitle={`Метрики по выбранному продукту и году. Сценарий: ${result.scenarioName}.`}
      className="product-360"
    >
      <div className="toolbar">
        <label className="inline-field">
          Год:
          <select
            value={activeYear}
            onChange={(event) => setYear(Number(event.target.value))}
          >
            {result.years.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>
        <label className="inline-field">
          Продукт:
          <select
            value={selected?.productId ?? ''}
            onChange={(event) => setProductId(event.target.value)}
            disabled={products.length === 0}
          >
            {products.map((item) => (
              <option key={item.productId} value={item.productId}>
                {item.productId} — {item.productName}
              </option>
            ))}
          </select>
        </label>
      </div>

      {selected ? (
        <FieldList
          items={[
            { label: 'Объём', value: fmt(selected.volume) },
            { label: 'Цена, тыс. руб./ед.', value: fmt(selected.price) },
            { label: 'Выручка, тыс. руб.', value: fmt(selected.revenue) },
            {
              label: 'Материалы, тыс. руб./ед.',
              value: fmt(selected.materialCostPerUnit),
            },
            {
              label: 'Маржа, тыс. руб./ед.',
              value: fmt(selected.materialMarginPerUnit),
            },
            {
              label: 'Маржа, %',
              value: `${fmt(selected.materialMarginPct)}%`,
            },
            {
              label: 'Доля выручки',
              value: `${fmt(selected.revenueSharePct)}%`,
            },
            {
              label: 'Нормо-часы/ед.',
              value: fmt(selected.laborHoursPerUnit),
            },
            {
              label: 'Маш.-часы/ед.',
              value: fmt(selected.machineHoursPerUnit),
            },
          ]}
        />
      ) : (
        <p className="muted">Нет продуктов для расчёта.</p>
      )}

      {yearData ? (
        <ReadOnlyTable
          headers={[
            'Код',
            'Продукт',
            'Объём',
            'Цена, тыс. руб./ед.',
            'Выручка, тыс. руб.',
            'Материалы, тыс. руб./ед.',
            'Маржа, тыс. руб./ед.',
            'Маржа, %',
            'Доля выручки',
            'Нормо-часы/ед.',
            'Маш.-часы/ед.',
          ]}
          rows={rows}
        />
      ) : (
        <p className="muted">Нет данных за выбранный год.</p>
      )}
    </ReportSection>
  );
}

function metricRows(metric: ProductMetric): (string | number)[] {
  return [
    metric.productId,
    metric.productName,
    metric.volume,
    metric.price,
    metric.revenue,
    metric.materialCostPerUnit,
    metric.materialMarginPerUnit,
    `${fmt(metric.materialMarginPct)}%`,
    `${fmt(metric.revenueSharePct)}%`,
    metric.laborHoursPerUnit,
    metric.machineHoursPerUnit,
  ];
}

function CashFlowBlock({
  title,
  subtitle,
  metrics,
  years,
}: {
  title: string;
  subtitle: string;
  metrics: CashFlowMetrics;
  years: number[];
}) {
  const lines: Line[] = [
    { label: 'Денежный поток', values: metrics.flows },
    { label: 'Накопленный', values: metrics.cumulative },
    { label: 'Дисконтированный', values: metrics.discounted },
    {
      label: 'Накопленный дисконтированный',
      values: metrics.cumulativeDiscounted,
      bold: true,
    },
  ];

  return (
    <ReportSection
      title={title}
      subtitle={subtitle}
      className="cf-block"
      meta={
        <span>
          Ставка дисконтирования: {metrics.discountRate.toFixed(1)}%
        </span>
      }
    >
      <div className="kpi-grid compact">
        <Kpi label="NPV" value={fmt(metrics.npv)} />
        <Kpi label="IRR" value={pct(metrics.irr)} />
        <Kpi
          label="PBP"
          value={metrics.pbp === null ? '—' : `${metrics.pbp.toFixed(2)} лет`}
        />
        <Kpi
          label="DPBP"
          value={metrics.dpbp === null ? '—' : `${metrics.dpbp.toFixed(2)} лет`}
        />
      </div>

      <DataTable years={years} lines={lines} />
    </ReportSection>
  );
}

function pct(v: number | null): string {
  return v === null ? '—' : `${(v * 100).toFixed(1)}%`;
}

function Kpi({ label, value }: { label: string; value: string }) {
  return (
    <div className="kpi">
      <div className="label">{label}</div>
      <div className="value">{value}</div>
    </div>
  );
}

function PnlTable({
  years,
  nodes,
}: {
  years: number[];
  nodes: PlNode[];
}) {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>(() =>
    collapsedByDefault(nodes),
  );

  const toggle = (id: string) =>
    setCollapsed((prev) => ({ ...prev, [id]: !prev[id] }));

  const renderRows = (list: PlNode[], depth: number): ReactNode[] =>
    list.flatMap((node) => {
      const hasChildren = Boolean(node.children?.length);
      const isCollapsed = Boolean(collapsed[node.id]);

      const row = (
        <tr
          key={node.id}
          className={[
            node.bold ? 'bold' : '',
            node.memo ? 'memo' : '',
            node.highlight ? 'profit-row' : '',
          ]
            .filter(Boolean)
            .join(' ')}
        >
          <td style={{ paddingLeft: 10 + depth * 18 }}>
            {hasChildren ? (
              <button
                type="button"
                className="row-toggle"
                onClick={() => toggle(node.id)}
                aria-expanded={!isCollapsed}
                title={isCollapsed ? 'Развернуть' : 'Свернуть'}
              >
                {isCollapsed ? '+' : '−'}
              </button>
            ) : (
              <span className="row-toggle-spacer" />
            )}
            {node.label}
          </td>
          {node.values.map((value, index) => (
            <td key={index} className={value < 0 ? 'neg' : ''}>
              {node.format === 'percent'
                ? `${value.toFixed(1).replace('.', ',')}%`
                : fmt(value)}
            </td>
          ))}
        </tr>
      );

      return [
        row,
        ...(hasChildren && !isCollapsed
          ? renderRows(node.children!, depth + 1)
          : []),
      ];
    });

  return (
    <div className="table-scroll">
      <table className="report-table">
        <ReportColGroup years={years} />
        <thead>
          <tr>
            <th>Показатель</th>
            {years.map((year) => (
              <th key={year}>{year}</th>
            ))}
          </tr>
        </thead>
        <tbody>{renderRows(nodes, 0)}</tbody>
      </table>
    </div>
  );
}

function ReportColGroup({ years }: { years: number[] }) {
  return (
    <colgroup>
      <col className="report-col-label" />
      {years.map((year) => (
        <col key={year} className="report-col-year" />
      ))}
    </colgroup>
  );
}

function DataTable({ years, lines }: { years: number[]; lines: Line[] }) {
  return (
    <div className="table-scroll">
      <table className="report-table">
        <ReportColGroup years={years} />
        <thead>
          <tr>
            <th>Показатель</th>
            {years.map((y) => (
              <th key={y}>{y}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {lines.map((line, index) => (
            <tr
              key={`${line.label}-${index}`}
              className={[
                line.bold ? 'bold' : '',
                line.memo ? 'memo' : '',
                line.accent === 'blue' ? 'cash-closing' : '',
              ]
                .filter(Boolean)
                .join(' ')}
            >
              <td className={line.indent ? 'indent' : ''}>{line.label}</td>
              {line.values.map((v, i) => (
                <td key={i} className={v < 0 ? 'neg' : ''}>
                  {line.noValues
                    ? ''
                    : line.format === 'percent'
                      ? `${v.toFixed(1).replace('.', ',')}%`
                      : fmt(v)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ReportSection({
  title,
  subtitle,
  meta,
  className,
  children,
}: {
  title: string;
  subtitle?: string;
  meta?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(true);
  return (
    <section
      className={`report report-accordion${
        open ? '' : ' is-collapsed'
      }${className ? ` ${className}` : ''}`}
    >
      <div className="report-accordion-head">
        <button
          type="button"
          className="report-accordion-toggle"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
        >
          <svg
            className="report-accordion-chevron"
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <polyline points="6 9 12 15 18 9" />
          </svg>
          <span className="report-accordion-heading">
            <span className="report-accordion-title">{title}</span>
            {subtitle && (
              <span className="report-accordion-subtitle">{subtitle}</span>
            )}
          </span>
        </button>
        {meta && <div className="report-accordion-meta">{meta}</div>}
      </div>
      {open && <div className="report-accordion-body">{children}</div>}
    </section>
  );
}

function ReportTable({
  title,
  years,
  lines,
  note,
}: {
  title: string;
  years: number[];
  lines: Line[];
  note?: string;
}) {
  return (
    <ReportSection title={title}>
      <DataTable years={years} lines={lines} />
      {note && <p className="muted small report-table-note">{note}</p>}
    </ReportSection>
  );
}
