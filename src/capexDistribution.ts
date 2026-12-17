import type { CapexItem, CapexPaymentMode } from './types';

function roundTo(value: number, digits = 6): number {
  const factor = 10 ** digits;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function hasScheduleMap(map: Record<string, number> | undefined): boolean {
  return Boolean(map && Object.keys(map).length > 0);
}

export const CAPEX_GROUP_OPTIONS = [
  { value: 'equipment', label: 'Оборудование' },
  { value: 'building', label: 'Здания и сооружения' },
  { value: 'intangibles', label: 'Нематериальные активы' },
  { value: 'other', label: 'Прочее' },
] as const;

export function capexGroupLabel(value: string): string {
  const found = CAPEX_GROUP_OPTIONS.find((item) => item.value === value);
  if (found) return found.label;
  if (value === 'tooling') return 'Оснастка';
  return value;
}

export function capexGroupCode(label: string): string {
  const found = CAPEX_GROUP_OPTIONS.find((item) => item.label === label);
  if (found) return found.value;
  if (label === 'Оснастка') return 'tooling';
  return label;
}

export function capexPaymentMode(item: CapexItem): CapexPaymentMode {
  if (item.payment_mode === 'percent' || item.payment_mode === 'amount') {
    return item.payment_mode;
  }
  if (hasScheduleMap(item.payment_percents)) return 'percent';
  if (hasScheduleMap(item.payments)) return 'amount';
  return 'percent';
}

export function hasExplicitCapexSchedule(item: CapexItem): boolean {
  return hasScheduleMap(item.payments) || hasScheduleMap(item.payment_percents);
}

/**
 * Совместимость со старыми данными: если у актива ещё нет явного графика
 * платежей, переносит сумму в год из устаревшего поля year (если оно было)
 * или в год ввода в эксплуатацию. Используется при загрузке/миграции данных.
 */
export function ensureCapexPayments<
  T extends CapexItem & { year?: number },
>(item: T, fallbackYear: number): CapexItem {
  const legacyYear =
    item.year !== undefined && Number.isFinite(Number(item.year))
      ? Number(item.year)
      : undefined;
  if (
    item.commissioning_year === undefined ||
    item.commissioning_year === null ||
    !Number.isFinite(Number(item.commissioning_year))
  ) {
    item.commissioning_year = legacyYear ?? fallbackYear;
  }
  const hasPayments = hasScheduleMap(item.payments);
  const hasPercents = hasScheduleMap(item.payment_percents);
  if (!hasPayments && !hasPercents && Number(item.amount) > 0) {
    item.payments = {
      [String(legacyYear ?? item.commissioning_year)]: Number(item.amount),
    };
  }
  delete item.year;
  return item;
}

export interface CapexRowState {
  mode: CapexPaymentMode;
  explicit: boolean;
  /** Values displayed in year columns: % for percent mode, amount for amount mode. */
  values: Record<string, number>;
  /** Effective cash-flow payments in project currency units (thousands). */
  payments: Record<string, number>;
  /** Effective percentages of the asset amount for each year. */
  percents: Record<string, number>;
  totalDistributed: number;
  totalPercent: number;
  remainingAmount: number;
  remainingPercent: number;
  status: 'valid' | 'incomplete' | 'exceeded';
}

export function getCapexRowState(
  item: CapexItem,
  years: number[],
): CapexRowState {
  const mode = capexPaymentMode(item);
  const explicit = hasExplicitCapexSchedule(item);
  const amount = Math.max(0, Number(item.amount) || 0);
  const commissioningYear = Number(item.commissioning_year);
  const defaultYear = years.includes(commissioningYear)
    ? String(commissioningYear)
    : years[0] !== undefined
      ? String(years[0])
      : '';
  const values: Record<string, number> = {};
  const payments: Record<string, number> = {};
  const percents: Record<string, number> = {};

  for (const year of years) {
    const key = String(year);
    if (!explicit) {
      if (mode === 'percent') {
        const pct = key === defaultYear ? 100 : 0;
        values[key] = pct;
        percents[key] = pct;
        payments[key] = roundTo((amount * pct) / 100);
      } else {
        const paid = key === defaultYear ? amount : 0;
        values[key] = paid;
        payments[key] = paid;
        percents[key] = amount > 0 ? (paid / amount) * 100 : 0;
      }
      continue;
    }

    if (mode === 'percent') {
      let pct = Number(item.payment_percents?.[key]);
      if (!Number.isFinite(pct)) {
        const storedPayment = Number(item.payments?.[key]) || 0;
        pct = amount > 0 ? (storedPayment / amount) * 100 : 0;
      }
      pct = Math.max(0, pct);
      percents[key] = pct;
      values[key] = pct;
      payments[key] = roundTo((amount * pct) / 100);
    } else {
      let paid = Number(item.payments?.[key]);
      if (!Number.isFinite(paid)) {
        const storedPct = Number(item.payment_percents?.[key]);
        paid = Number.isFinite(storedPct) ? (amount * storedPct) / 100 : 0;
      }
      paid = Math.max(0, paid);
      payments[key] = paid;
      values[key] = paid;
      percents[key] = amount > 0 ? (paid / amount) * 100 : 0;
    }
  }

  const totalDistributed = years.reduce(
    (sum, year) => sum + (payments[String(year)] ?? 0),
    0,
  );
  const tolerance = Math.max(0.01, amount * 1e-5);
  const status: CapexRowState['status'] =
    amount <= tolerance
      ? totalDistributed <= tolerance
        ? 'valid'
        : 'exceeded'
      : totalDistributed > amount + tolerance
        ? 'exceeded'
        : totalDistributed < amount - tolerance
          ? 'incomplete'
          : 'valid';
  const totalPercent =
    amount > tolerance
      ? (totalDistributed / amount) * 100
      : status === 'valid'
        ? 100
        : 0;
  return {
    mode,
    explicit,
    values,
    payments,
    percents,
    totalDistributed,
    totalPercent,
    remainingAmount: amount - totalDistributed,
    remainingPercent: 100 - totalPercent,
    status,
  };
}

function buildExplicitItem(
  item: CapexItem,
  mode: CapexPaymentMode,
  values: Record<string, number>,
  years: number[],
): CapexItem {
  const amount = Math.max(0, Number(item.amount) || 0);
  const payments: Record<string, number> = {};
  if (mode === 'percent') {
    const percents: Record<string, number> = {};
    for (const year of years) {
      const key = String(year);
      const pct = roundTo(Math.max(0, values[key] ?? 0));
      percents[key] = pct;
      payments[key] = roundTo((amount * pct) / 100);
    }
    return {
      ...item,
      payment_mode: 'percent',
      payment_percents: percents,
      payments,
    };
  }
  for (const year of years) {
    const key = String(year);
    payments[key] = roundTo(Math.max(0, values[key] ?? 0));
  }
  const next: CapexItem = {
    ...item,
    payment_mode: 'amount',
    payments,
  };
  delete next.payment_percents;
  return next;
}

export function changeCapexYearValue(
  item: CapexItem,
  years: number[],
  year: number,
  value: number,
): CapexItem {
  const key = String(year);
  if (!years.some((y) => String(y) === key)) return item;
  const mode = capexPaymentMode(item);
  const state = getCapexRowState(item, years);
  const target =
    mode === 'percent' ? 100 : Math.max(0, Number(item.amount) || 0);
  const input = Number.isFinite(Number(value)) ? Number(value) : 0;
  const values: Record<string, number> = {};
  for (const y of years) {
    const k = String(y);
    values[k] = Math.max(0, state.values[k] ?? 0);
  }

  if (!state.explicit) {
    const commissioningYear = Number(item.commissioning_year);
    const defaultYear = years.includes(commissioningYear)
      ? String(commissioningYear)
      : String(years[0] ?? '');
    const next = clamp(input, 0, target);
    if (key === defaultYear) {
      values[key] = next;
    } else {
      values[key] = next;
      if (Object.prototype.hasOwnProperty.call(values, defaultYear)) {
        values[defaultYear] = Math.max(0, target - next);
      }
    }
  } else {
    let others = 0;
    for (const y of years) {
      const k = String(y);
      if (k !== key) others += values[k] ?? 0;
    }
    const allowed = Math.max(0, target - others);
    values[key] = clamp(input, 0, allowed);
  }

  return buildExplicitItem(item, mode, values, years);
}

export function changeCapexPaymentMode(
  item: CapexItem,
  years: number[],
  nextMode: CapexPaymentMode,
): CapexItem {
  const currentMode = capexPaymentMode(item);
  if (!hasExplicitCapexSchedule(item)) {
    return { ...item, payment_mode: nextMode };
  }
  if (currentMode === nextMode) {
    return { ...item, payment_mode: nextMode };
  }
  const state = getCapexRowState(item, years);
  const amount = Math.max(0, Number(item.amount) || 0);
  const values: Record<string, number> = {};
  for (const year of years) {
    const key = String(year);
    if (nextMode === 'percent') {
      values[key] =
        amount > 0 ? ((state.payments[key] ?? 0) / amount) * 100 : 0;
    } else {
      values[key] = state.payments[key] ?? 0;
    }
  }
  return buildExplicitItem(item, nextMode, values, years);
}

export function changeCapexAmount(
  item: CapexItem,
  years: number[],
  newAmount: number,
): CapexItem {
  const amount = Math.max(0, Number(newAmount) || 0);
  const oldAmount = Math.max(0, Number(item.amount) || 0);
  if (!hasExplicitCapexSchedule(item)) {
    return { ...item, amount };
  }
  const mode = capexPaymentMode(item);
  const state = getCapexRowState(item, years);
  const values: Record<string, number> = {};
  if (mode === 'percent') {
    for (const year of years) {
      const key = String(year);
      values[key] = state.percents[key] ?? 0;
    }
    return buildExplicitItem({ ...item, amount }, 'percent', values, years);
  }
  const sumPaid = years.reduce(
    (sum, year) => sum + (state.payments[String(year)] ?? 0),
    0,
  );
  const scale =
    oldAmount > 0 && sumPaid > 0 && amount !== oldAmount
      ? amount / oldAmount
      : 1;
  for (const year of years) {
    const key = String(year);
    values[key] = roundTo((state.payments[key] ?? 0) * scale);
  }
  return buildExplicitItem({ ...item, amount }, 'amount', values, years);
}
