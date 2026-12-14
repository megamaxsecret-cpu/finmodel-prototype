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
  const paybackText = (value: number | null) =>
    value === null ? '—' : `${value.toFixed(2)} лет`;

  return (
    <>
      <div className="kpi-groups">
        <section className="kpi-group kpi-group-fcff">
          <div className="kpi-group-title">Окупаемость для проекта (FCFF)</div>
          <div className="kpi-group-grid">
            <Kpi
              label="NPV, FCFF, тыс. руб."
              value={fmt(result.fcff.npv)}
            />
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
        </section>

        <section className="kpi-group kpi-group-fcfe">
          <div className="kpi-group-title">Окупаемость для акционера (FCFE)</div>
          <div className="kpi-group-grid">
            <Kpi
              label="NPV, FCFE, тыс. руб."
              value={fmt(result.fcfe.npv)}
            />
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
        </section>
      </div>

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
      </div>
    </>
  );
}
