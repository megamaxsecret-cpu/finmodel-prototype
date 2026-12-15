import type {
  DebtTranche,
  Funding,
  FundingRow,
  FundingSourceId,
  SampleProject,
} from './types';
import {
  addDaysDate,
  addYearsDate,
  computeDebtSchedule,
  parseIsoDate,
} from './debtMath';

export type FundingSourceKind = 'debt' | 'equity' | 'grant';

export const FUNDING_SOURCES: {
  id: FundingSourceId;
  label: string;
  kind: FundingSourceKind;
}[] = [
  { id: 'bank_credit', label: 'Банковский кредит', kind: 'debt' },
  { id: 'intragroup_loan', label: 'Внутригрупповой заём', kind: 'debt' },
  { id: 'equity', label: 'Собственные средства', kind: 'equity' },
  { id: 'frp_loan', label: 'Заём ФРП', kind: 'debt' },
  { id: 'grant', label: 'Грант', kind: 'grant' },
];

const DEBT_SOURCE_IDS: FundingSourceId[] = [
  'bank_credit',
  'intragroup_loan',
  'frp_loan',
];

export function fundingSourceDef(id: FundingSourceId): (typeof FUNDING_SOURCES)[number] {
  return FUNDING_SOURCES.find((item) => item.id === id) ?? FUNDING_SOURCES[0];
}

export function fundingYears(project: SampleProject): number[] {
  const out: number[] = [];
  for (let year = project.project.start_year; year <= project.project.end_year; year += 1) {
    out.push(year);
  }
  return out;
}

function cleanAmounts(raw: unknown): Record<string, number> {
  const result: Record<string, number> = {};
  if (!raw || typeof raw !== 'object') return result;
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const amount = Number(value);
    if (Number.isFinite(amount) && amount !== 0) result[key] = amount;
  }
  return result;
}

function cleanSchedule(raw: unknown): Record<string, number> | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const result: Record<string, number> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const amount = Number(value);
    if (Number.isFinite(amount)) result[key] = amount;
  }
  return result;
}

function totalAmounts(amounts: Record<string, number>, years: number[]): number {
  return years.reduce((sum, year) => sum + (Number(amounts[String(year)]) || 0), 0);
}

export function buildRepaymentSchedule(
  drawdown: Record<string, number>,
  years: number[],
): Record<string, number> {
  const schedule: Record<string, number> = {};
  const lastIndex = years.length - 1;
  if (lastIndex < 0) return schedule;
  for (let index = 0; index < years.length; index += 1) {
    const amount = Number(drawdown[String(years[index])] ?? 0);
    if (amount <= 0) continue;
    const repayStart = Math.min(index + 1, lastIndex);
    const repayYears = Math.max(1, years.length - repayStart);
    for (let offset = 0; offset < repayYears; offset += 1) {
      const targetYear = years[repayStart + offset];
      if (targetYear === undefined) break;
      const key = String(targetYear);
      schedule[key] = (schedule[key] ?? 0) + amount / repayYears;
    }
  }
  return schedule;
}

function defaultTenor(amounts: Record<string, number>, years: number[]): number {
  const firstIndex = years.findIndex(
    (year) => (Number(amounts[String(year)]) || 0) > 0,
  );
  const remaining = firstIndex >= 0 ? years.length - firstIndex : years.length;
  return Math.max(1, remaining);
}

function defaultGrace(tenor: number): number {
  return tenor > 1 ? 1 : 0;
}

export function parseFundingDateYear(value: string | undefined): number | null {
  if (!value) return null;
  const match = /^(\d{4})/.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  return Number.isFinite(year) ? year : null;
}

function replaceDateYear(value: string | undefined, year: number): string {
  const monthDay = /^\d{4}-\d{2}-\d{2}/.test(value ?? '')
    ? (value as string).slice(4)
    : '-01-01';
  return `${year}${monthDay}`;
}

function firstDrawdownYear(
  amounts: Record<string, number>,
  years: number[],
): number {
  const index = years.findIndex(
    (year) => (Number(amounts[String(year)]) || 0) > 0,
  );
  return index >= 0 ? years[index] : (years[0] ?? new Date().getFullYear());
}

function applyPrincipalSchedule(row: FundingRow, years: number[]): void {
  const amounts = cleanAmounts(row.amounts);
  const total = totalAmounts(amounts, years);
  const drawYear = firstDrawdownYear(amounts, years);
  const lastYear = years[years.length - 1] ?? drawYear;
  let startYear = parseFundingDateYear(row.principal_start) ?? drawYear;
  if (startYear < drawYear) {
    startYear = drawYear;
    row.principal_start = replaceDateYear(row.principal_start, startYear);
  }
  if (startYear > lastYear) {
    startYear = lastYear;
    row.principal_start = replaceDateYear(row.principal_start, startYear);
  }
  const term = Math.max(1, Math.round(Number(row.principal_term_years) || 1));
  const schedule: Record<string, number> = {};
  const startDate =
    parseIsoDate(row.principal_start) ??
    new Date(Date.UTC(startYear, 0, 1));
  if (total > 0) {
    const perPayment = total / term;
    for (let k = 1; k <= term; k += 1) {
      const paymentDate = addDaysDate(addYearsDate(startDate, k), -1);
      const year = paymentDate.getUTCFullYear();
      if (!years.includes(year)) continue;
      const key = String(year);
      schedule[key] = (schedule[key] ?? 0) + perPayment;
    }
  }
  row.repayment_schedule =
    Object.keys(schedule).length > 0 ? schedule : undefined;
  row.tenor = term;
  row.grace = Math.max(0, startYear - drawYear);
}

export function ensureDebtRowTerms(row: FundingRow, years: number[]): void {
  if (fundingSourceDef(row.source).kind !== 'debt') return;
  const amounts = cleanAmounts(row.amounts);
  const drawYear = firstDrawdownYear(amounts, years);
  const lastYear = years[years.length - 1] ?? drawYear;
  const schedule = row.repayment_schedule
    ? cleanAmounts(row.repayment_schedule)
    : undefined;
  const scheduleYears = schedule
    ? Object.keys(schedule)
        .map(Number)
        .filter(
          (year) => Number.isFinite(year) && (schedule[String(year)] || 0) > 0,
        )
        .sort((a, b) => a - b)
    : [];

  if (!row.principal_start || !row.principal_term_years) {
    if (scheduleYears.length > 0) {
      if (!row.principal_start) {
        row.principal_start = `${scheduleYears[0]}-01-01`;
      }
      if (!row.principal_term_years) {
        row.principal_term_years =
          scheduleYears[scheduleYears.length - 1] - scheduleYears[0] + 1;
      }
    } else {
      const tenor =
        row.tenor && row.tenor > 0 ? row.tenor : defaultTenor(amounts, years);
      const grace =
        row.grace !== undefined ? Math.max(0, row.grace) : defaultGrace(tenor);
      const startYear = Math.min(drawYear + grace, lastYear);
      if (!row.principal_start) row.principal_start = `${startYear}-01-01`;
      if (!row.principal_term_years) {
        row.principal_term_years = Math.max(1, tenor - grace);
      }
    }
  }

  if (!row.principal_start) row.principal_start = `${drawYear}-01-01`;
  const principalStartYear =
    parseFundingDateYear(row.principal_start) ?? drawYear;
  if (principalStartYear < drawYear) {
    row.principal_start = replaceDateYear(row.principal_start, drawYear);
  }
  if (!row.principal_term_years) row.principal_term_years = 1;

  if (!row.interest_start) row.interest_start = `${drawYear}-01-01`;
  if (!row.interest_term_years) {
    const startYear =
      parseFundingDateYear(row.principal_start) ?? drawYear;
    const term = Math.max(1, row.principal_term_years ?? 1);
    const lastInterestYear = Math.max(
      drawYear,
      scheduleYears.length > 0
        ? scheduleYears[scheduleYears.length - 1]
        : startYear + term - 1,
    );
    row.interest_term_years = Math.max(1, lastInterestYear - drawYear + 1);
  }

  applyPrincipalSchedule(row, years);
}

export function canonicalDebtSourceId(rawId: unknown): FundingSourceId {
  const value = String(rawId || '').trim().toLowerCase();
  if (
    value === 'bank_credit' ||
    value === 'intragroup_loan' ||
    value === 'frp_loan'
  ) {
    return value;
  }
  if (value.includes('frp') || value.includes('фрп')) return 'frp_loan';
  if (
    value.includes('intra') ||
    value.includes('внутри') ||
    value.includes('групп')
  ) {
    return 'intragroup_loan';
  }
  return 'bank_credit';
}

function rowFromLegacyDebt(
  raw: DebtTranche,
  index: number,
  existingIds: Set<string>,
): FundingRow {
  const source = canonicalDebtSourceId(raw.id);
  let id = String(raw.id || `funding-debt-${index + 1}`);
  if (!id || existingIds.has(id)) {
    id = `funding-debt-${index + 1}-${Date.now()}`;
  }
  existingIds.add(id);
  return {
    id,
    source,
    rate_pct: Number(raw.rate_pct) || 0,
    amounts: cleanAmounts(raw.drawdown),
    tenor: Math.max(1, Number(raw.tenor) || 1),
    grace: Math.max(0, Number(raw.grace) || 0),
    repayment_schedule: raw.repayment_schedule
      ? cleanAmounts(raw.repayment_schedule)
      : undefined,
  };
}

export function rowsFromLegacyFunding(
  funding: Funding,
  years: number[],
): FundingRow[] {
  const rows: FundingRow[] = [];
  const existingIds = new Set<string>();

  for (let index = 0; index < funding.debt.length; index += 1) {
    const raw = funding.debt[index];
    const row = rowFromLegacyDebt(raw, index, existingIds);
    if (
      Object.keys(row.amounts).length === 0 &&
      (Number(raw.amount) || 0) > 0 &&
      years.length > 0
    ) {
      row.amounts[String(years[0])] = Number(raw.amount);
    }
    rows.push(row);
  }

  if (funding.equity.length > 0) {
    const amounts: Record<string, number> = {};
    for (const item of funding.equity) {
      const year = String(item.year);
      amounts[year] = (amounts[year] ?? 0) + (Number(item.amount) || 0);
    }
    rows.push({
      id: 'funding-equity',
      source: 'equity',
      rate_pct: Number(funding.source_rates?.equity ?? 0),
      amounts: cleanAmounts(amounts),
    });
    existingIds.add('funding-equity');
  }

  if (funding.grants.length > 0) {
    const amounts: Record<string, number> = {};
    let repayable = false;
    for (const item of funding.grants) {
      const year = String(item.year);
      amounts[year] = (amounts[year] ?? 0) + (Number(item.amount) || 0);
      repayable = repayable || Boolean(item.repayable);
    }
    rows.push({
      id: 'funding-grant',
      source: 'grant',
      rate_pct: Number(funding.source_rates?.grant ?? 0),
      amounts: cleanAmounts(amounts),
      repayable,
    });
  }

  return rows;
}

export function syncFundingLegacy(funding: Funding, years: number[]): void {
  const rows = funding.rows ?? [];
  const debt: DebtTranche[] = [];
  const equity: { year: number; amount: number }[] = [];
  const grants: { year: number; amount: number; repayable: boolean }[] = [];

  for (const row of rows) {
    const def = fundingSourceDef(row.source);
    const amounts = cleanAmounts(row.amounts);
    const total = totalAmounts(amounts, years);
    if (total <= 0) continue;

    if (def.kind === 'debt') {
      const tenor =
        row.tenor && row.tenor > 0 ? row.tenor : defaultTenor(amounts, years);
      const grace =
        row.grace !== undefined ? Math.max(0, row.grace) : defaultGrace(tenor);
      const interestStartYear = parseFundingDateYear(row.interest_start);
      const interestYears =
        row.interest_term_years && row.interest_term_years > 0
          ? Math.max(1, Math.round(row.interest_term_years))
          : undefined;
      const manualPrincipal = row.manual_principal
        ? cleanSchedule(row.manual_principal)
        : undefined;
      const manualInterest = row.manual_interest
        ? cleanSchedule(row.manual_interest)
        : undefined;
      const autoSchedule =
        row.repayment_schedule && Object.keys(row.repayment_schedule).length > 0
          ? cleanAmounts(row.repayment_schedule)
          : undefined;
      debt.push({
        id: row.id,
        amount: total,
        rate_pct: Number(row.rate_pct) || 0,
        tenor,
        grace,
        repayment: 'equal_principal',
        drawdown: amounts,
        repayment_schedule: manualPrincipal ?? autoSchedule,
        manual_principal: manualPrincipal,
        manual_interest: manualInterest,
        principal_start: row.principal_start,
        principal_term_years: row.principal_term_years,
        interest_start: row.interest_start,
        interest_term_years: row.interest_term_years,
        interest_start_year: interestStartYear ?? undefined,
        interest_years: interestYears,
      });
    } else if (def.kind === 'equity') {
      for (const [year, amount] of Object.entries(amounts)) {
        if (amount > 0) equity.push({ year: Number(year), amount });
      }
    } else {
      for (const [year, amount] of Object.entries(amounts)) {
        if (amount > 0) {
          grants.push({
            year: Number(year),
            amount,
            repayable: Boolean(row.repayable),
          });
        }
      }
    }
  }

  debt.sort((a, b) => a.id.localeCompare(b.id));
  equity.sort((a, b) => a.year - b.year);
  grants.sort((a, b) => a.year - b.year);
  funding.debt = debt;
  funding.equity = equity;
  funding.grants = grants;

  const rates: Partial<Record<FundingSourceId, number>> = {
    bank_credit: 0,
    intragroup_loan: 0,
    equity: 0,
    frp_loan: 0,
    grant: 0,
  };
  for (const row of rows) {
    if (rates[row.source] === undefined) rates[row.source] = Number(row.rate_pct) || 0;
  }
  funding.source_rates = rates;
}

export function normalizeFundingData(
  funding: Funding | undefined,
  years: number[],
): Funding {
  const target: Funding = funding ?? { equity: [], debt: [], grants: [] };
  target.equity = Array.isArray(target.equity) ? target.equity : [];
  target.debt = Array.isArray(target.debt) ? target.debt : [];
  target.grants = Array.isArray(target.grants) ? target.grants : [];

  const existingRows = Array.isArray(target.rows) ? target.rows : [];
  if (existingRows.length > 0) {
    target.rows = existingRows.map((raw, index) => {
      const source = FUNDING_SOURCES.some((item) => item.id === raw.source)
        ? raw.source
        : 'bank_credit';
      return {
        id: String(raw.id || `funding-row-${index + 1}`),
        source,
        rate_pct: Number(raw.rate_pct) || 0,
        amounts: cleanAmounts(raw.amounts),
        description: raw.description ? String(raw.description) : undefined,
        repayable: raw.repayable,
        tenor: raw.tenor,
        grace: raw.grace,
        repayment_schedule: raw.repayment_schedule
          ? cleanAmounts(raw.repayment_schedule)
          : undefined,
        manual_principal: cleanSchedule(raw.manual_principal),
        manual_interest: cleanSchedule(raw.manual_interest),
        principal_start: raw.principal_start
          ? String(raw.principal_start)
          : undefined,
        principal_term_years:
          raw.principal_term_years !== undefined
            ? Number(raw.principal_term_years) || undefined
            : undefined,
        interest_start: raw.interest_start
          ? String(raw.interest_start)
          : undefined,
        interest_term_years:
          raw.interest_term_years !== undefined
            ? Number(raw.interest_term_years) || undefined
            : undefined,
      };
    });
  } else {
    target.rows = rowsFromLegacyFunding(target, years);
  }

  for (const row of target.rows) {
    ensureDebtRowTerms(row, years);
  }
  syncFundingLegacy(target, years);
  return target;
}

export interface FundingRowPayments {
  principal: number[];
  interest: number[];
}

export function computeFundingRowPayments(
  row: FundingRow,
  years: number[],
): FundingRowPayments {
  const def = fundingSourceDef(row.source);
  if (def.kind !== 'debt') {
    return { principal: years.map(() => 0), interest: years.map(() => 0) };
  }
  const amounts = cleanAmounts(row.amounts);
  const result = computeDebtSchedule({
    years,
    ratePct: Number(row.rate_pct) || 0,
    drawdown: amounts,
    amount: totalAmounts(amounts, years),
    tenor: row.tenor,
    grace: row.grace,
    repaymentSchedule: row.repayment_schedule,
    manualPrincipal: row.manual_principal
      ? cleanSchedule(row.manual_principal)
      : undefined,
    manualInterest: row.manual_interest
      ? cleanSchedule(row.manual_interest)
      : undefined,
    principalStart: row.principal_start,
    principalTermYears: row.principal_term_years,
    interestStart: row.interest_start,
    interestTermYears: row.interest_term_years,
  });
  return { principal: result.principal, interest: result.interest };
}
