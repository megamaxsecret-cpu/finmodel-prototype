export interface DebtMathInput {
  years: number[];
  ratePct: number;
  drawdown: Record<string, number>;
  amount?: number;
  tenor?: number;
  grace?: number;
  repaymentSchedule?: Record<string, number>;
  manualPrincipal?: Record<string, number>;
  manualInterest?: Record<string, number>;
  principalStart?: string;
  principalTermYears?: number;
  interestStart?: string;
  interestTermYears?: number;
  interestStartYear?: number;
  interestYears?: number;
}

export interface DebtMathResult {
  drawdown: number[];
  principal: number[];
  interest: number[];
  closingBalance: number[];
}

const MS_PER_DAY = 86_400_000;

function cleanNumberMap(raw: unknown): Record<string, number> | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const result: Record<string, number> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const amount = Number(value);
    if (Number.isFinite(amount)) result[key] = amount;
  }
  return result;
}

export function parseIsoDate(value: string | undefined): Date | null {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return date;
}

export function toIsoDate(date: Date): string {
  const year = String(date.getUTCFullYear()).padStart(4, '0');
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function addDaysDate(date: Date, days: number): Date {
  return new Date(date.getTime() + days * MS_PER_DAY);
}

export function addYearsDate(date: Date, years: number): Date {
  const year = date.getUTCFullYear() + years;
  const month = date.getUTCMonth();
  const day = date.getUTCDate();
  const candidate = new Date(Date.UTC(year, month, day));
  if (candidate.getUTCMonth() !== month) {
    // 29 February in a non-leap target year -> last day of February.
    return new Date(Date.UTC(year, month + 1, 0));
  }
  return candidate;
}

export function daysInYear(year: number): number {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0 ? 366 : 365;
}

interface PrincipalPayment {
  date: Date;
  amount: number;
}

export function computeDebtSchedule(input: DebtMathInput): DebtMathResult {
  const years = input.years;
  const count = years.length;
  const drawdown = years.map((year) =>
    Number(input.drawdown[String(year)] ?? 0),
  );
  const sumDrawdown = drawdown.reduce((sum, value) => sum + value, 0);
  const totalAmount =
    Number.isFinite(Number(input.amount)) && Number(input.amount) > 0
      ? Number(input.amount)
      : sumDrawdown;

  const principal = years.map(() => 0);
  const yearIndex = new Map<number, number>();
  for (let i = 0; i < years.length; i += 1) yearIndex.set(years[i], i);

  const reductions = new Map<string, number>();
  const addPayment = (payment: PrincipalPayment) => {
    if (!Number.isFinite(payment.amount) || payment.amount === 0) return;
    const effectiveDate = addDaysDate(payment.date, 1);
    const key = toIsoDate(effectiveDate);
    reductions.set(key, (reductions.get(key) ?? 0) + payment.amount);
  };
  const addYearEndPayment = (year: number, amount: number) => {
    if (!Number.isFinite(amount) || amount === 0) return;
    addPayment({ date: new Date(Date.UTC(year, 11, 31)), amount });
  };

  const manualPrincipal = input.manualPrincipal
    ? cleanNumberMap(input.manualPrincipal)
    : undefined;
  const repaymentSchedule = input.repaymentSchedule
    ? cleanNumberMap(input.repaymentSchedule)
    : undefined;
  const exactPrincipalStart = parseIsoDate(input.principalStart);
  const exactPrincipalTerm =
    input.principalTermYears !== undefined &&
    Number.isFinite(Number(input.principalTermYears)) &&
    Number(input.principalTermYears) > 0
      ? Math.max(1, Math.round(Number(input.principalTermYears)))
      : undefined;

  if (manualPrincipal) {
    for (let i = 0; i < years.length; i += 1) {
      const amount = Number(manualPrincipal[String(years[i])] ?? 0);
      principal[i] += amount;
      addYearEndPayment(years[i], amount);
    }
  } else if (
    exactPrincipalStart &&
    exactPrincipalTerm &&
    totalAmount > 0
  ) {
    const perPayment = totalAmount / exactPrincipalTerm;
    for (let k = 1; k <= exactPrincipalTerm; k += 1) {
      // Each annual installment is paid at the end of its year-period:
      // principal start + k years - 1 day.
      const paymentDate = addDaysDate(
        addYearsDate(exactPrincipalStart, k),
        -1,
      );
      const paymentYear = paymentDate.getUTCFullYear();
      const index = yearIndex.get(paymentYear);
      if (index !== undefined) principal[index] += perPayment;
      addPayment({ date: paymentDate, amount: perPayment });
    }
  } else if (repaymentSchedule && Object.keys(repaymentSchedule).length > 0) {
    for (let i = 0; i < years.length; i += 1) {
      const amount = Number(repaymentSchedule[String(years[i])] ?? 0);
      principal[i] += amount;
      addYearEndPayment(years[i], amount);
    }
  } else if (Number(input.tenor) > 0) {
    const tenor = Math.max(1, Math.round(Number(input.tenor) || 1));
    const grace = Math.max(0, Math.round(Number(input.grace) || 0));
    const repayYears = Math.max(1, tenor - grace);
    const equalPrincipal =
      totalAmount > 0 ? totalAmount / repayYears : 0;
    let repayStartYear: number | null = null;
    let fallbackBalance = 0;
    for (let i = 0; i < years.length; i += 1) {
      const year = years[i];
      const currentDrawdown = drawdown[i];
      if (currentDrawdown > 0 && repayStartYear === null) {
        repayStartYear = year + grace;
      }
      const available = fallbackBalance + currentDrawdown;
      let payment = 0;
      if (repayStartYear !== null && year >= repayStartYear) {
        payment = Math.min(equalPrincipal, available);
      }
      fallbackBalance = available - payment;
      principal[i] = payment;
      addYearEndPayment(year, payment);
    }
  }

  const interest = years.map(() => 0);
  const manualInterest = input.manualInterest
    ? cleanNumberMap(input.manualInterest)
    : undefined;

  if (manualInterest) {
    for (let i = 0; i < years.length; i += 1) {
      interest[i] = Number(manualInterest[String(years[i])] ?? 0);
    }
  } else if (count > 0) {
    const rate = (Number(input.ratePct) || 0) / 100;
    const firstYear = years[0];
    const lastYear = years[count - 1];
    const horizonStart = new Date(Date.UTC(firstYear, 0, 1));
    const horizonEnd = new Date(Date.UTC(lastYear + 1, 0, 1));

    let interestStart = horizonStart;
    let interestEndExclusive = horizonEnd;
    const exactInterestStart = parseIsoDate(input.interestStart);
    if (exactInterestStart) {
      interestStart = exactInterestStart;
      const termYears = Number(input.interestTermYears);
      const legacyYears = Number(input.interestYears);
      if (Number.isFinite(termYears) && termYears > 0) {
        interestEndExclusive = addYearsDate(
          exactInterestStart,
          Math.round(termYears),
        );
      } else if (Number.isFinite(legacyYears) && legacyYears > 0) {
        interestEndExclusive = addYearsDate(
          exactInterestStart,
          Math.round(legacyYears),
        );
      }
    } else if (
      input.interestStartYear !== undefined &&
      input.interestStartYear !== null
    ) {
      interestStart = new Date(
        Date.UTC(Math.round(input.interestStartYear), 0, 1),
      );
      const legacyYears = Number(input.interestYears);
      if (Number.isFinite(legacyYears) && legacyYears > 0) {
        interestEndExclusive = addYearsDate(
          interestStart,
          Math.round(legacyYears),
        );
      }
    }

    if (rate !== 0 && interestEndExclusive.getTime() > interestStart.getTime()) {
      let balance = 0;
      for (let i = 0; i < years.length; i += 1) {
        const year = years[i];
        const yearStart = Date.UTC(year, 0, 1);
        const days = daysInYear(year);
        balance += drawdown[i];
        for (let day = 0; day < days; day += 1) {
          const date = new Date(yearStart + day * MS_PER_DAY);
          const key = toIsoDate(date);
          const reduction = reductions.get(key);
          if (reduction !== undefined) balance -= reduction;
          if (
            date.getTime() >= interestStart.getTime() &&
            date.getTime() < interestEndExclusive.getTime()
          ) {
            interest[i] += (balance * rate) / days;
          }
        }
      }
    }
  }

  const closingBalance: number[] = [];
  let runningBalance = 0;
  for (let i = 0; i < years.length; i += 1) {
    runningBalance += drawdown[i] - principal[i];
    closingBalance.push(runningBalance);
  }

  return { drawdown, principal, interest, closingBalance };
}
