import type { CashFlowMetrics, EngineResult } from '../types';
import { fmt } from './utils';

interface Props {
  result: EngineResult;
}

interface Line {
  label: string;
  values: number[];
  bold?: boolean;
  memo?: boolean;
  indent?: boolean;
  format?: 'number' | 'percent';
}

export function ReportsPanel({ result }: Props) {
  const years = result.years;
  const r = result.rows;

  const pl: Line[] = [
    { label: 'Выручка', values: r.map((x) => x.revenue), bold: true },
    { label: 'Материалы', values: r.map((x) => -x.materialCost) },
    { label: 'Прямой труд', values: r.map((x) => -x.directLabor) },
    { label: 'Транспортные расходы', values: r.map((x) => -x.transportCost) },
    {
      label: 'Прямая себестоимость',
      values: r.map((x) => -x.directCost),
      bold: true,
    },
    { label: 'Валовая прибыль', values: r.map((x) => x.grossProfit), bold: true },
    {
      label: 'Рентабельность по валовой прибыли',
      values: r.map((x) => x.grossMarginPct),
      format: 'percent',
    },
    {
      label: 'Производственные накладные расходы',
      values: r.map((x) => -x.productionOverhead),
      bold: true,
    },
    {
      label: 'в т.ч. затраты на персонал (производство)',
      values: r.map((x) => -x.productionPersonnel),
      indent: true,
    },
    {
      label: 'в т.ч. амортизация (производство, справочно)',
      values: r.map((x) => x.productionDepreciation),
      indent: true,
      memo: true,
    },
    {
      label: 'в т.ч. прочие производственные накладные',
      values: r.map((x) => -x.productionOther),
      indent: true,
    },
    {
      label: 'Маржинальная прибыль',
      values: r.map((x) => x.marginalProfit),
      bold: true,
    },
    {
      label: 'Рентабельность по маржинальной прибыли',
      values: r.map((x) => x.contributionMarginPct),
      format: 'percent',
    },
    {
      label: 'Коммерческие и административные расходы',
      values: r.map((x) => -x.sga),
      bold: true,
    },
    {
      label: 'в т.ч. затраты на персонал (SGA)',
      values: r.map((x) => -x.sgaPersonnel),
      indent: true,
    },
    {
      label: 'в т.ч. амортизация (SGA, справочно)',
      values: r.map((x) => x.sgaDepreciation),
      indent: true,
      memo: true,
    },
    {
      label: 'в т.ч. прочие коммерческие и административные',
      values: r.map((x) => -x.sgaOther),
      indent: true,
    },
    { label: 'Прочие доходы', values: r.map((x) => x.otherIncome) },
    { label: 'Прочие расходы', values: r.map((x) => -x.otherExpense) },
    { label: 'EBITDA', values: r.map((x) => x.ebitda), bold: true },
    { label: 'Амортизация', values: r.map((x) => -x.depreciation) },
    { label: 'EBIT', values: r.map((x) => x.ebit), bold: true },
    { label: 'Проценты', values: r.map((x) => -x.interest) },
    { label: 'Налог на имущество', values: r.map((x) => -x.propertyTax) },
    { label: 'EBT', values: r.map((x) => x.ebt), bold: true },
    { label: 'Налог на прибыль', values: r.map((x) => -x.tax) },
    { label: 'Чистая прибыль', values: r.map((x) => x.netProfit), bold: true },
  ];

  const cf: Line[] = [
    { label: 'CFO', values: r.map((x) => x.cfo) },
    { label: 'НДС к уплате (memo)', values: r.map((x) => x.vatNet) },
    { label: 'CFI', values: r.map((x) => x.cfi) },
    { label: 'CFF', values: r.map((x) => x.cff) },
    { label: 'FCF (после процентов)', values: r.map((x) => x.fcf), bold: true },
    { label: 'Net CF', values: r.map((x) => x.netCf) },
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
      <div className="kpi-grid">
        <Kpi label="Сценарий" value={result.scenarioName} />
        <Kpi
          label="WACC (для FCFF)"
          value={result.waccPct === null ? '—' : `${result.waccPct.toFixed(1)}%`}
        />
        <Kpi
          label="Cost of equity (для FCFE)"
          value={
            result.costOfEquityPct === null
              ? '—'
              : `${result.costOfEquityPct.toFixed(1)}%`
          }
        />
        <Kpi label="Выручка за горизонт" value={fmt(result.totals.revenue)} />
        <Kpi label="EBITDA за горизонт" value={fmt(result.totals.ebitda)} />
      </div>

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

      <ReportTable title="P&L" years={years} lines={pl} />
      <p className="muted small">
        Амортизация в разбивке производственных и коммерческих расходов
        показана справочно («в т.ч.») и вычитается один раз в строке
        «Амортизация» после EBITDA.
      </p>
      <ReportTable title="Cash Flow" years={years} lines={cf} />
      <ReportTable title="Источники и использование" years={years} lines={funding} />
      <ReportTable title="Баланс" years={years} lines={balance} />
    </div>
  );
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
    <section className="report cf-block">
      <div className="block-head">
        <div>
          <h3>{title}</h3>
          <p className="muted small">{subtitle}</p>
        </div>
        <span className="muted small">
          Ставка дисконтирования: {metrics.discountRate.toFixed(1)}%
        </span>
      </div>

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
    </section>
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

function DataTable({ years, lines }: { years: number[]; lines: Line[] }) {
  return (
    <div className="table-scroll">
      <table>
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
              className={[line.bold ? 'bold' : '', line.memo ? 'memo' : '']
                .filter(Boolean)
                .join(' ')}
            >
              <td className={line.indent ? 'indent' : ''}>{line.label}</td>
              {line.values.map((v, i) => (
                <td key={i} className={v < 0 ? 'neg' : ''}>
                  {line.format === 'percent'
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

function ReportTable({
  title,
  years,
  lines,
}: {
  title: string;
  years: number[];
  lines: Line[];
}) {
  return (
    <section className="report">
      <h3>{title}</h3>
      <DataTable years={years} lines={lines} />
    </section>
  );
}
