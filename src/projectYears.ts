import type { CapexItem, FundingRow, SampleProject } from './types';

function shiftYearMap(
  values: Record<string, number> | undefined,
  delta: number,
): Record<string, number> | undefined {
  if (!values) return values;
  const shifted: Record<string, number> = {};
  for (const [key, value] of Object.entries(values)) {
    shifted[/^\d{4}$/.test(key) ? String(Number(key) + delta) : key] = value;
  }
  return shifted;
}

function shiftDateYear(value: string | undefined, delta: number): string | undefined {
  if (!value) return value;
  const match = /^(\d{4})(-\d{2}-\d{2}.*)$/.exec(value);
  if (!match) return value;
  return `${Number(match[1]) + delta}${match[2]}`;
}

function shiftCapexItem(item: CapexItem, delta: number): void {
  item.commissioning_year += delta;
  if (item.payments) item.payments = shiftYearMap(item.payments, delta);
  if (item.payment_percents) {
    item.payment_percents = shiftYearMap(item.payment_percents, delta);
  }
}

function shiftFundingRow(row: FundingRow, delta: number): void {
  if (row.amounts) row.amounts = shiftYearMap(row.amounts, delta) ?? row.amounts;
  if (row.repayment_schedule) {
    row.repayment_schedule = shiftYearMap(row.repayment_schedule, delta);
  }
  if (row.manual_principal) {
    row.manual_principal = shiftYearMap(row.manual_principal, delta);
  }
  if (row.manual_interest) {
    row.manual_interest = shiftYearMap(row.manual_interest, delta);
  }
  if (row.principal_start) {
    row.principal_start = shiftDateYear(row.principal_start, delta);
  }
  if (row.interest_start) {
    row.interest_start = shiftDateYear(row.interest_start, delta);
  }
}

/**
 * Сдвигает весь проект на новую дату начала расчёта, сохраняя длину
 * горизонта и относительное расположение всех событий и платежей.
 * Годовые массивы (индексы, объёмы, численность) остаются привязанными
 * к номеру года горизонта; абсолютные годы и даты сдвигаются на delta.
 */
export function shiftProjectStartYear(
  data: SampleProject,
  newStartYear: number,
): void {
  const oldStartYear = data.project.start_year;
  const delta = Math.round(newStartYear) - oldStartYear;
  if (!Number.isFinite(delta) || delta === 0) return;
  const horizon = data.project.end_year - oldStartYear;

  data.project.start_year = oldStartYear + delta;
  data.project.end_year = oldStartYear + delta + horizon;

  for (const product of data.products) {
    if (product.launch_year !== undefined) product.launch_year += delta;
    if (product.end_year !== undefined) product.end_year += delta;
  }

  for (const item of data.capex) shiftCapexItem(item, delta);
  for (const item of data.tooling_assets ?? []) shiftCapexItem(item, delta);

  for (const item of data.launch_dev) item.year += delta;
  for (const item of data.tooling_rd_revenue) item.year += delta;
  data.terminal_value.year += delta;

  for (const item of data.funding.equity) item.year += delta;
  for (const item of data.funding.grants) item.year += delta;
  for (const tranche of data.funding.debt) {
    tranche.drawdown = shiftYearMap(tranche.drawdown, delta) ?? tranche.drawdown;
    if (tranche.repayment_schedule) {
      tranche.repayment_schedule = shiftYearMap(tranche.repayment_schedule, delta);
    }
    if (tranche.manual_principal) {
      tranche.manual_principal = shiftYearMap(tranche.manual_principal, delta);
    }
    if (tranche.manual_interest) {
      tranche.manual_interest = shiftYearMap(tranche.manual_interest, delta);
    }
    if (tranche.interest_start_year !== undefined) {
      tranche.interest_start_year += delta;
    }
    if (tranche.principal_start) {
      tranche.principal_start = shiftDateYear(tranche.principal_start, delta);
    }
    if (tranche.interest_start) {
      tranche.interest_start = shiftDateYear(tranche.interest_start, delta);
    }
  }
  for (const row of data.funding.rows ?? []) shiftFundingRow(row, delta);
}
