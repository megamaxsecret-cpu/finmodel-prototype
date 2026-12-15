import type { EngineResult } from '../types';
import { fmt } from './utils';

function pct(value: number | null): string {
  return value === null ? '—' : `${(value * 100).toFixed(1)}%`;
}

function Kpi({ label, value }: { label: string; value: string }) {
  return (
    <div className="kpi">
      <div className="label">{label}</div>
      <div className="value">{value}</div>
    </div>
  );
}

export function ReportKpiSummary({ result }: { result: EngineResult }) {
  const years = result.years;
  const rows = result.rows;
  const avgRevenue =
    years.length > 0 ? result.totals.revenue / years.length : 0;
  const totalEbit = rows.reduce((sum, row) => sum + row.ebit, 0);
  const ebitMarginPct =
    result.totals.revenue !== 0
      ? (totalEbit / result.totals.revenue) * 100
      : 0;
  const totalMarginalProfit = rows.reduce(
    (sum, row) => sum + row.marginalProfit,
    0,
  );
  const marginalMarginPct =
    result.totals.revenue !== 0
      ? (totalMarginalProfit / result.totals.revenue) * 100
      : 0;
  const netMarginPct =
    result.totals.revenue !== 0
      ? (result.totals.netProfit / result.totals.revenue) * 100
      : 0;
  const paybackText = (value: number | null) =>
    value === null ? '—' : `${value.toFixed(2)} лет`;

  return (
    <section className="kpi-summary" aria-label="Ключевые показатели проекта">
      <div className="kpi-summary-block kpi-summary-block-fcff">
        <div className="kpi-summary-title">
          Окупаемость для проекта (FCFF)
        </div>
        <div className="kpi-group-grid">
          <Kpi label="NPV, FCFF, тыс. руб." value={fmt(result.fcff.npv)} />
          <Kpi label="IRR, FCFF" value={pct(result.fcff.irr)} />
          <Kpi
            label="Срок окупаемости, FCFF"
            value={paybackText(result.fcff.pbp)}
          />
          <Kpi
            label="Дисконтированный срок окупаемости, FCFF"
            value={paybackText(result.fcff.dpbp)}
          />
        </div>
      </div>

      <div className="kpi-summary-block kpi-summary-block-fcfe">
        <div className="kpi-summary-title">
          Окупаемость для проекта (FCFE)
        </div>
        <div className="kpi-group-grid">
          <Kpi label="NPV, FCFE, тыс. руб." value={fmt(result.fcfe.npv)} />
          <Kpi label="IRR, FCFE" value={pct(result.fcfe.irr)} />
          <Kpi
            label="Срок окупаемости, FCFE"
            value={paybackText(result.fcfe.pbp)}
          />
          <Kpi
            label="Дисконтированный срок окупаемости, FCFE"
            value={paybackText(result.fcfe.dpbp)}
          />
        </div>
      </div>

      <div className="kpi-summary-block kpi-summary-block-common">
        <div className="kpi-summary-title">Выручка и прибыль</div>
        <div className="kpi-grid kpi-grid-common">
          <Kpi
            label="Среднегодовая выручка, тыс. руб."
            value={fmt(avgRevenue)}
          />
          <Kpi
            label="Рентабельность по EBIT"
            value={`${fmt(ebitMarginPct)}%`}
          />
          <Kpi
            label="Рентабельность по маржинальной прибыли"
            value={`${fmt(marginalMarginPct)}%`}
          />
          <Kpi
            label="Рентабельность по чистой прибыли"
            value={`${fmt(netMarginPct)}%`}
          />
        </div>
      </div>
    </section>
  );
}
