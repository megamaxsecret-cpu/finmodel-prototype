import fs from 'node:fs';
import path from 'node:path';
import { runModel } from './engine';
import type { CashFlowMetrics, SampleProject } from './types';

const file = process.argv[2] ?? 'data/sample-project.json';
const abs = path.resolve(process.cwd(), file);
const input = JSON.parse(fs.readFileSync(abs, 'utf8')) as SampleProject;
const result = runModel(input);

const fmt = (v: number): string =>
  v.toLocaleString('ru-RU', { maximumFractionDigits: 1, minimumFractionDigits: 1 });

function pad(s: string, width: number): string {
  return s.padStart(width);
}

function table(title: string, headers: string[], rows: string[][]): void {
  console.log(`\n${title}`);
  const widths = headers.map((h, i) =>
    Math.max(h.length, ...rows.map((r) => r[i]?.length ?? 0)),
  );
  console.log(headers.map((h, i) => pad(h, widths[i])).join(' | '));
  console.log(widths.map((w) => '-'.repeat(w)).join('-+-'));
  for (const row of rows) {
    console.log(row.map((c, i) => pad(c, widths[i])).join(' | '));
  }
}

console.log(
  `Модель: ${input.project.name} (${input.project.start_year}–${input.project.end_year}), ` +
    `${input.project.currency}, ${input.project.unit}`,
);

table(
  'P&L',
  ['Год', 'Выручка', 'COGS', 'Вал.прибыль', 'SGA', 'EBITDA', 'D&A', 'EBIT', 'Проценты', 'Имущ.налог', 'Налог', 'ЧП'],
  result.rows.map((r) => [
    String(r.year),
    fmt(r.revenue),
    fmt(r.cogsCash),
    fmt(r.grossProfit),
    fmt(r.sga),
    fmt(r.ebitda),
    fmt(r.depreciation),
    fmt(r.ebit),
    fmt(r.interest),
    fmt(r.propertyTax),
    fmt(r.tax),
    fmt(r.netProfit),
  ]),
);

table(
  'Cash Flow',
  ['Год', 'CFO', 'НДС к уплате (memo)', 'CFI', 'CFF', 'FCF', 'Net CF'],
  result.rows.map((r) => [
    String(r.year),
    fmt(r.cfo),
    fmt(r.vatNet),
    fmt(r.cfi),
    fmt(r.cff),
    fmt(r.fcf),
    fmt(r.netCf),
  ]),
);

const pct = (v: number | null): string =>
  v === null ? '—' : `${(v * 100).toFixed(1)}%`;
const yearsStr = (v: number | null): string =>
  v === null ? 'не достигается' : `${v.toFixed(2)} лет`;

function printMetrics(title: string, m: CashFlowMetrics): void {
  table(title, ['Показатель', 'Значение'], [
    ['Ставка дисконтирования', `${m.discountRate.toFixed(1)}%`],
    ['NPV', fmt(m.npv)],
    ['IRR', pct(m.irr)],
    ['PBP', yearsStr(m.pbp)],
    ['DPBP', yearsStr(m.dpbp)],
  ]);
}

function printFlows(title: string, m: CashFlowMetrics): void {
  table(
    title,
    ['Год', 'Поток', 'Накопленный', 'Дисконтированный', 'Накопл. диск.'],
    result.years.map((year, i) => [
      String(year),
      fmt(m.flows[i]),
      fmt(m.cumulative[i]),
      fmt(m.discounted[i]),
      fmt(m.cumulativeDiscounted[i]),
    ]),
  );
}

console.log('\nСводка по ставкам');
console.log(`  WACC (FCFF): ${result.waccPct === null ? '—' : result.waccPct.toFixed(1) + '%'}`);
console.log(
  `  Cost of equity (FCFE): ${
    result.costOfEquityPct === null ? '—' : result.costOfEquityPct.toFixed(1) + '%'
  }`,
);

printMetrics('FCFF — метрики', result.fcff);
printFlows('FCFF по годам', result.fcff);
printMetrics('FCFE — метрики', result.fcfe);
printFlows('FCFE по годам', result.fcfe);

table(
  'Источники и использование (тыс.)',
  ['Год', 'Equity', 'Долг', 'Гранты', 'CFO', 'CAPEX', 'ΔWC', 'Сальдо'],
  result.rows.map((r) => {
    const sources = r.equity + r.debtDrawdown + r.grants + r.cfo;
    const uses = r.capex + r.contingency + r.deltaWc;
    return [
      String(r.year),
      fmt(r.equity),
      fmt(r.debtDrawdown),
      fmt(r.grants),
      fmt(r.cfo),
      fmt(-(r.capex + r.contingency)),
      fmt(-r.deltaWc),
      fmt(sources - uses),
    ];
  }),
);

table(
  'Баланс',
  ['Год', 'Активы', 'Обязательства', 'Капитал', 'Проверка'],
  result.balance.map((b) => [
    String(b.year),
    fmt(b.totalAssets),
    fmt(b.totalLiabilities),
    fmt(b.totalEquity),
    fmt(b.check),
  ]),
);

console.log('\nИтоги за горизонт (тыс.):');
console.log(`  Выручка:      ${fmt(result.totals.revenue)}`);
console.log(`  EBITDA:       ${fmt(result.totals.ebitda)}`);
console.log(`  Чистая прибыль: ${fmt(result.totals.netProfit)}`);
console.log(`  CAPEX (с contingency): ${fmt(result.totals.capex)}`);
console.log(`  Проектный FCF: ${fmt(result.totals.fcf)}`);
