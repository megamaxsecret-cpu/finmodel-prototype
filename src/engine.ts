import type {
  SampleProject,
  YearRow,
  EngineResult,
  OverheadComponentBreakdown,
  BreakdownItem,
  PayrollRole,
  Scenario,
  BalanceRow,
  CashFlowMetrics,
  Product,
  ProductMetricYear,
  PersonnelCategory,
  PersonnelOverheadValues,
} from './types';
import { overheadCategoryKey } from './overheadCategories';
import { sgaCategoryKey } from './sgaCategories';
import { computeDebtSchedule } from './debtMath';
import { projectUnitScale } from './units';
import {
  normalizePersonnelOverhead,
  type PersonnelOverheadRowKey,
} from './personnelOverhead';

function yearsOf(start: number, end: number): number[] {
  const out: number[] = [];
  for (let y = start; y <= end; y++) out.push(y);
  return out;
}

/** Cumulative index factor. Year 0 is the base (factor = 1). */
function cumulativeFactor(series: number[] | undefined, n: number): number[] {
  const out = new Array<number>(n).fill(1);
  let f = 1;
  for (let i = 1; i < n; i++) {
    f *= 1 + ((series?.[i] ?? 0) / 100);
    out[i] = f;
  }
  return out;
}

function indexedSeries(base: number, series: number[] | undefined, n: number): number[] {
  return cumulativeFactor(series, n).map((f) => base * f);
}

function fxRate(input: SampleProject, currency: string, i: number): number {
  const projectCurrency = input.project.currency;
  if (!currency || currency === projectCurrency) return 1;

  const direct = input.macro[`${currency}_${projectCurrency}`];
  if (direct && direct[i] != null) return direct[i];

  const inverse = input.macro[`${projectCurrency}_${currency}`];
  if (inverse && inverse[i] != null && inverse[i] !== 0) return 1 / inverse[i];

  return 1;
}

/** Курс fromCurrency → toCurrency через валюту проекта. */
function fxPairRate(
  input: SampleProject,
  fromCurrency: string,
  toCurrency: string,
  i: number,
): number {
  if (fromCurrency === toCurrency) return 1;
  const toRate = fxRate(input, toCurrency, i);
  return toRate !== 0 ? fxRate(input, fromCurrency, i) / toRate : 1;
}

interface PricePoint {
  gross: number;
  net: number;
  grossProject: number;
  netProject: number;
  discountPct: number;
  discountAmount: number;
  discountAmountProject: number;
  priceToProject: number;
  indexFactor: number;
  fxFactor: number;
  baseFxRate: number;
  currentFxRate: number;
}

function buildPriceSeries(
  input: SampleProject,
  product: Product,
  priceMul: number,
  n: number,
): PricePoint[] {
  const rule = product.price_rule;
  const indexCode = rule?.index_indicator ?? product.price_index;
  const indexFactors = cumulativeFactor(input.macro[indexCode], n);
  const unitScale = projectUnitScale(input.project.unit);

  const projectCurrency = input.project.currency;
  const priceCurrency = rule?.price_currency ?? projectCurrency;
  const fxCurrency = rule?.fx_currency ?? projectCurrency;
  const fxPairSeries = Array.from({ length: n }, (_, i) =>
    fxPairRate(input, fxCurrency, priceCurrency, i),
  );

  const inflatable = rule?.inflatable_amount ?? product.base_price;
  const fxAmount = rule?.fx_amount ?? 0;
  const baseFxRate = fxPairSeries[0] ?? 1;
  // FX-часть задана в валюте FX: переводим её в валюту цены
  // по курсу базового года только для расчёта изменения.
  const fxAmountInPrice = fxAmount * baseFxRate;
  const discountBase = rule?.discount_base_amount ?? product.base_price;

  return Array.from({ length: n }, (_, i) => {
    const indexFactor = indexFactors[i] ?? 1;
    // Базовый год — первый год проекта. FX-фактор показывает изменение
    // курса FX-валюты к валюте цены относительно этого года.
    const currentFx = fxPairSeries[i] ?? baseFxRate;
    const fxFactor =
      baseFxRate > 0
        ? 1 + (currentFx - baseFxRate) / baseFxRate
        : 1;
    const priceToProject = fxRate(input, priceCurrency, i);
    const inflationChange = inflatable * (indexFactor - 1);
    const fxChange = fxAmountInPrice * (fxFactor - 1);
    // Базовая цена — цена базового года. Части задают только
    // изменение к ней и не обязаны суммироваться в базовую цену.
    const grossLocal =
      priceMul * (product.base_price + inflationChange + fxChange);
    const gross = grossLocal * priceToProject;
    const discountPct = rule?.discounts?.[i] ?? 0;
    const discountLocal =
      discountBase * priceMul * (discountPct / 100);
    const discountAmount = discountLocal * priceToProject;

    return {
      gross,
      net: gross - discountAmount,
      grossProject: gross / unitScale,
      netProject: (gross - discountAmount) / unitScale,
      discountPct,
      discountAmount,
      discountAmountProject: discountAmount / unitScale,
      priceToProject,
      indexFactor,
      fxFactor,
      baseFxRate,
      currentFxRate: currentFx,
    };
  });
}

function lifecycleVolume(
  input: SampleProject,
  product: Product,
  year: number,
  index: number,
  volumeMul: number,
): number {
  if ((product.status ?? 'active') === 'archived') return 0;

  const launch = product.launch_year ?? input.project.start_year;
  const end = product.end_year ?? input.project.end_year;
  if (year < launch || year > end) return 0;

  const declaredVolume = (product.volume_good[index] ?? 0) * volumeMul;
  const probability =
    (product.probability_factor_pct[index] ?? 100) / 100;

  return declaredVolume * probability;
}

function laborCostParts(
  roles: PayrollRole[],
  wageFactor: number[],
  n: number,
): { base: number[]; social: number[]; total: number[] } {
  const base = new Array<number>(n).fill(0);
  const social = new Array<number>(n).fill(0);

  for (const role of roles) {
    const alloc = (role.allocation_pct ?? 100) / 100;
    for (let i = 0; i < n; i++) {
      const gross =
        (role.headcount[i] ?? 0) *
        role.monthly_salary *
        12 *
        wageFactor[i] *
        alloc;
      base[i] += gross;
      social[i] += gross * ((role.social_pct ?? 0) / 100);
    }
  }

  return {
    base,
    social,
    total: base.map((value, i) => value + social[i]),
  };
}

function laborCost(roles: PayrollRole[], wageFactor: number[], n: number): number[] {
  const out = new Array<number>(n).fill(0);
  for (const r of roles) {
    const alloc = (r.allocation_pct ?? 100) / 100;
    for (let i = 0; i < n; i++) {
      const headcount = r.headcount[i] ?? 0;
      out[i] +=
        headcount *
        r.monthly_salary *
        12 *
        (1 + (r.social_pct ?? 0) / 100) *
        wageFactor[i] *
        alloc;
    }
  }
  return out;
}

function payback(cumulative: number[], flows: number[]): number | null {
  for (let i = 0; i < cumulative.length; i++) {
    if (cumulative[i] >= 0) {
      if (i === 0) return 0;
      const prev = cumulative[i - 1];
      const flow = flows[i];
      if (flow <= 0) return i;
      return i + -prev / flow;
    }
  }
  return null;
}

function sum(arr: number[]): number {
  return arr.reduce((a, b) => a + b, 0);
}

function buildMetrics(flows: number[], discountRatePct: number): CashFlowMetrics {
  const r = discountRatePct / 100;
  const cumulative: number[] = [];
  const discounted: number[] = [];
  const cumulativeDiscounted: number[] = [];
  let c = 0;
  let cd = 0;
  for (let i = 0; i < flows.length; i++) {
    c += flows[i];
    cumulative.push(c);
    const d = flows[i] / Math.pow(1 + r, i);
    discounted.push(d);
    cd += d;
    cumulativeDiscounted.push(cd);
  }
  return {
    discountRate: discountRatePct,
    flows,
    cumulative,
    discounted,
    cumulativeDiscounted,
    npv: cd,
    irr: irr(flows),
    pbp: payback(cumulative, flows),
    dpbp: payback(cumulativeDiscounted, discounted),
  };
}

/**
 * Excel-compatible ROUND: half away from zero.
 * JS Math.round rounds -2.5 to -2, Excel ROUND(-2.5, 0) gives -3.
 */
export function excelRound(value: number, digits = 2): number {
  if (!Number.isFinite(value)) return value;
  const factor = Math.pow(10, digits);
  return (Math.sign(value) * Math.round(Math.abs(value) * factor)) / factor;
}

function solveRate(npvAt: (rate: number) => number): number | null {
  let low = -0.9999;
  let high = 10;
  let fLow = npvAt(low);
  let fHigh = npvAt(high);
  if (!Number.isFinite(fLow) || !Number.isFinite(fHigh)) return null;
  if (fLow * fHigh > 0) return null;

  for (let i = 0; i < 200; i++) {
    const mid = (low + high) / 2;
    const fMid = npvAt(mid);
    if (Math.abs(fMid) < 1e-8) return mid;
    if (fLow * fMid <= 0) {
      high = mid;
      fHigh = fMid;
    } else {
      low = mid;
      fLow = fMid;
    }
  }
  return (low + high) / 2;
}

/** Annual IRR. Returns a decimal rate (0.10 = 10%). */
export function irr(cashflows: number[]): number | null {
  if (cashflows.length < 2) return null;
  if (!cashflows.some((v) => v < 0) || !cashflows.some((v) => v > 0)) return null;
  return solveRate((r) =>
    cashflows.reduce((s, cf, t) => s + cf / Math.pow(1 + r, t), 0),
  );
}

/** XIRR with actual/365 day count. Returns a decimal rate. */
export function xirr(cashflows: { date: string; amount: number }[]): number | null {
  if (cashflows.length < 2) return null;
  if (!cashflows.some((c) => c.amount < 0) || !cashflows.some((c) => c.amount > 0)) {
    return null;
  }
  const t0 = new Date(cashflows[0].date).getTime();
  const times = cashflows.map(
    (c) => (new Date(c.date).getTime() - t0) / (365 * 24 * 3600 * 1000),
  );
  return solveRate((r) =>
    cashflows.reduce((s, c, i) => s + c.amount / Math.pow(1 + r, times[i]), 0),
  );
}

export function computeWacc(input: SampleProject): {
  costOfEquityPct: number;
  afterTaxCostOfDebtPct: number;
  waccPct: number;
} | null {
  const w = input.wacc;
  if (!w) return null;
  const costOfEquity = w.risk_free_pct + w.beta * w.equity_premium_pct + w.country_risk_pct;
  const afterTaxDebt = w.cost_of_debt_pct * (1 - w.tax_rate_pct / 100);
  const debtShare = w.debt_share_pct / 100;
  const wacc = (1 - debtShare) * costOfEquity + debtShare * afterTaxDebt;
  return {
    costOfEquityPct: costOfEquity,
    afterTaxCostOfDebtPct: afterTaxDebt,
    waccPct: wacc,
  };
}

function resolveScenario(input: SampleProject, scenarioId: string): Scenario {
  const list = input.scenarios ?? [];
  const found = list.find((s) => s.id === scenarioId);
  if (found) return found;
  const base = list.find((s) => s.id === 'base') ?? list[0];
  if (base) return base;
  return {
    id: 'base',
    name: 'Base',
    volume_multiplier: 1,
    price_multiplier: 1,
    cost_multiplier: 1,
    capex_multiplier: 1,
  };
}

export function runModel(input: SampleProject, scenarioId = 'base'): EngineResult {
  const scenario = resolveScenario(input, scenarioId);
  const volumeMul = scenario.volume_multiplier ?? 1;
  const priceMul = scenario.price_multiplier ?? 1;
  const costMul = scenario.cost_multiplier ?? 1;
  const capexMul = scenario.capex_multiplier ?? 1;

  const wacc = computeWacc(input);
  const baseDiscount =
    input.project.use_wacc && wacc ? wacc.waccPct : input.project.discount_rate_pct;
  const discountRate = baseDiscount + (scenario.discount_rate_delta_pct ?? 0);

  const start = input.project.start_year;
  const years = yearsOf(start, input.project.end_year);
  const n = years.length;
  const iy = (year: number) => year - start;

  const cpiFactor = cumulativeFactor(input.macro['CPI'], n);
  const wageFactor = cumulativeFactor(input.macro['WAGE_INDEX'], n);

  // ---- prices (index / FX / discount rule) ----
  const pricePointsByProduct = new Map<string, PricePoint[]>();
  const priceByProduct = new Map<string, number[]>();
  for (const p of input.products) {
    const points = buildPriceSeries(input, p, priceMul, n);
    pricePointsByProduct.set(p.id, points);
    priceByProduct.set(
      p.id,
      points.map((point) => point.netProject),
    );
  }

  // ---- material prices (scenario cost multiplier + currency conversion) ----
  const materialPrice = new Map<string, number[]>();
  for (const m of input.materials) {
    const factors = cumulativeFactor(input.macro[m.index], n);
    const currency = m.currency ?? input.project.currency;
    materialPrice.set(
      m.id,
      factors.map(
        (factor, i) =>
          m.base_price * costMul * factor * fxRate(input, currency, i),
      ),
    );
  }

  // ---- volumes ----
  const volumeGross = new Map<string, number[]>();
  const totalVolume = new Array<number>(n).fill(0);
  for (const p of input.products) {
    const arr = new Array<number>(n).fill(0);
    for (let i = 0; i < n; i++) {
      const effectiveVolume = lifecycleVolume(input, p, years[i], i, volumeMul);
      arr[i] = effectiveVolume;
      totalVolume[i] += effectiveVolume;
    }
    volumeGross.set(p.id, arr);
  }

  // ---- core revenue and materials (also per product) ----
  const revenueCore = new Array<number>(n).fill(0);
  const materialCost = new Array<number>(n).fill(0);
  const productRevenue = new Map<string, number[]>();
  const productMaterialCost = new Map<string, number[]>();

  for (const p of input.products) {
    const prices = priceByProduct.get(p.id)!;
    const vg = volumeGross.get(p.id)!;
    const bom = input.bom[p.id] ?? [];
    const productRevenueSeries = new Array<number>(n).fill(0);
    const productMaterialSeries = new Array<number>(n).fill(0);

    for (let i = 0; i < n; i++) {
      const effectiveVolume = lifecycleVolume(input, p, years[i], i, volumeMul);
      const revenueValue = effectiveVolume * prices[i];
      revenueCore[i] += revenueValue;
      productRevenueSeries[i] += revenueValue;

      for (const b of bom) {
        const mp = materialPrice.get(b.material)?.[i] ?? 0;
        const materialValue = vg[i] * b.qty * (1 + b.scrap_pct / 100) * mp;
        materialCost[i] += materialValue;
        productMaterialSeries[i] += materialValue;
      }
    }

    productRevenue.set(p.id, productRevenueSeries);
    productMaterialCost.set(p.id, productMaterialSeries);
  }

  // ---- other revenue: tooling / R&D services ----
  const otherRevenue = new Array<number>(n).fill(0);
  const otherDirectCost = new Array<number>(n).fill(0);
  for (const t of input.tooling_rd_revenue) {
    const i = iy(t.year);
    if (i >= 0 && i < n) {
      otherRevenue[i] += t.revenue;
      otherDirectCost[i] += t.cost;
    }
  }
  const revenueGross = revenueCore.map((v, i) => v + otherRevenue[i]);

  // ---- VAT ----
  const vatRate = input.tax.vat_pct ?? 0;
  const pricesIncludeVat = input.tax.prices_include_vat === true;
  const revenue =
    pricesIncludeVat && vatRate > 0
      ? revenueGross.map((v) => v / (1 + vatRate / 100))
      : revenueGross;

  // ---- routing: machine and labour hours (informational unless enabled) ----
  const routing = input.project.use_routing_in_calc
    ? (input.routing ?? [])
    : [];
  const machineHours = new Array<number>(n).fill(0);
  const laborHours = new Array<number>(n).fill(0);
  for (const r of routing) {
    const vg = volumeGross.get(r.product);
    if (!vg) continue;
    for (let i = 0; i < n; i++) {
      machineHours[i] +=
        (r.machine_hours_per_unit ?? (r.run_time_min_per_unit ?? 0) / 60) * vg[i];
      laborHours[i] += ((r.run_time_min_per_unit ?? 0) / 60) * vg[i];
    }
  }

  // When routing is not used in the model, manual machine hours feed the
  // per_machine_hour overhead driver.
  if (!input.project.use_routing_in_calc) {
    for (const item of input.machine_hours ?? []) {
      const hours = item.base_hours ?? 0;
      for (let i = 0; i < n; i++) {
        machineHours[i] += hours;
      }
    }
  }

  // ---- product-level metrics ----
  const productMetrics: ProductMetricYear[] = years.map((year, i) => ({
    year,
    products: input.products.map((p) => {
      const volume = lifecycleVolume(input, p, year, i, volumeMul);
      const pricePoint = pricePointsByProduct.get(p.id)![i];
      const price = pricePoint.netProject;
      const revenueValue = productRevenue.get(p.id)![i];
      const materialValue = productMaterialCost.get(p.id)![i];
      const materialCostPerUnit = volume > 0 ? materialValue / volume : 0;
      const materialMarginPerUnit = volume > 0 ? price - materialCostPerUnit : 0;
      const materialMarginPct =
        volume > 0 && price > 0 ? (materialMarginPerUnit / price) * 100 : 0;
      const revenueSharePct =
        revenue[i] > 0 ? (revenueValue / revenue[i]) * 100 : 0;

      const productRouting = routing.filter((r) => r.product === p.id);

      const laborHoursPerUnit =
        volume > 0
          ? productRouting.reduce(
              (sum, r) => sum + (r.run_time_min_per_unit ?? 0) / 60,
              0,
            )
          : 0;

      const machineHoursPerUnit =
        volume > 0
          ? productRouting.reduce(
              (sum, r) =>
                sum +
                (r.machine_hours_per_unit ??
                  (r.run_time_min_per_unit ?? 0) / 60),
              0,
            )
          : 0;

      return {
        productId: p.id,
        productName: p.name,
        volume,
        price,
        grossPrice: pricePoint.grossProject,
        discountPct: pricePoint.discountPct,
        discountAmount: pricePoint.discountAmountProject,
        priceToProject: pricePoint.priceToProject,
        indexFactor: pricePoint.indexFactor,
        fxFactor: pricePoint.fxFactor,
        baseFxRate: pricePoint.baseFxRate,
        currentFxRate: pricePoint.currentFxRate,
        revenue: revenueValue,
        materialCostPerUnit,
        materialMarginPerUnit,
        materialMarginPct,
        revenueSharePct,
        laborHoursPerUnit,
        machineHoursPerUnit,
      };
    }),
  }));

  // ---- labor ----
  const useRouting =
    input.project.labor_method === 'routing' &&
    routing.length > 0 &&
    input.project.hourly_rate != null;

  const payrollGroups = ['direct', 'indirect', 'sga'] as const;
  const defaultCategoryByGroup: Record<
    (typeof payrollGroups)[number],
    PersonnelCategory
  > = {
    direct: 'ОПР',
    indirect: 'РПП',
    sga: 'РСС',
  };
  const personnelCategories: PersonnelCategory[] = ['ОПР', 'РПП', 'РСС'];
  const emptyCategorySeries = (): Record<PersonnelCategory, number[]> => ({
    'ОПР': new Array<number>(n).fill(0),
    'РПП': new Array<number>(n).fill(0),
    'РСС': new Array<number>(n).fill(0),
  });

  // Headcounts and role-level salary/social totals per employee category.
  // The category defaults to the role's payroll group when not set.
  const headcountByCategory = emptyCategorySeries();
  const roleSocialByCategory = emptyCategorySeries();
  for (const group of payrollGroups) {
    for (const role of input.payroll[group]) {
      const category =
        role.personnel_category &&
        personnelCategories.includes(role.personnel_category)
          ? role.personnel_category
          : defaultCategoryByGroup[group];
      const alloc = (role.allocation_pct ?? 100) / 100;
      for (let i = 0; i < n; i++) {
        const headcount = role.headcount[i] ?? 0;
        headcountByCategory[category][i] += headcount;
        const gross =
          headcount * role.monthly_salary * 12 * wageFactor[i] * alloc;
        roleSocialByCategory[category][i] +=
          gross * ((role.social_pct ?? 0) / 100);
      }
    }
  }

  const directLaborBase = useRouting
    ? laborHours.map(
        (h, i) =>
          h * (input.project.hourly_rate ?? 0) * wageFactor[i],
      )
    : laborCost(input.payroll.direct, wageFactor, n);
  const indirectLaborBase = laborCost(input.payroll.indirect, wageFactor, n);
  const sgaPayrollParts = laborCostParts(input.payroll.sga, wageFactor, n);

  const personnelOverhead = normalizePersonnelOverhead(
    input.personnel_overhead,
  );
  const overheadFactorsCache = new Map<string, number[]>();
  const overheadFactorsFor = (indicator: string | undefined) => {
    const code = indicator ?? 'WAGE_INDEX';
    let factors = overheadFactorsCache.get(code);
    if (!factors) {
      factors = cumulativeFactor(input.macro[code], n);
      overheadFactorsCache.set(code, factors);
    }
    return factors;
  };
  const overheadByCategory = (
    key: PersonnelOverheadRowKey,
  ): Record<PersonnelCategory, number[]> => {
    const amounts: PersonnelOverheadValues = personnelOverhead[key];
    const indicator =
      personnelOverhead.index_indicators?.[key] ??
      personnelOverhead.index_indicator ??
      'WAGE_INDEX';
    const factors = overheadFactorsFor(indicator);
    const perEmployee = (amount: number, headcount: number[]) =>
      factors.map((factor, i) => (amount ?? 0) * headcount[i] * factor);
    return {
      'ОПР': perEmployee(amounts['ОПР'], headcountByCategory['ОПР']),
      'РПП': perEmployee(amounts['РПП'], headcountByCategory['РПП']),
      'РСС': perEmployee(amounts['РСС'], headcountByCategory['РСС']),
    };
  };

  const incentivesByCategory = overheadByCategory('incentives');
  const vacationByCategory = overheadByCategory('vacation');
  const vacationReserveByCategory = overheadByCategory('vacation_reserve');
  const nonWorkedByCategory = overheadByCategory('non_worked');
  const otherAccrualsByCategory = overheadByCategory('other_accruals');
  const bonusReserveByCategory = overheadByCategory('bonus_reserve');
  const socialOverrideByCategory = overheadByCategory('social_override');
  const otherByCategory = overheadByCategory('other');

  const sumCategorySeries = (
    ...seriesList: Array<Record<PersonnelCategory, number[]>>
  ): Record<PersonnelCategory, number[]> => {
    const out = emptyCategorySeries();
    for (const category of personnelCategories) {
      for (let i = 0; i < n; i++) {
        out[category][i] = seriesList.reduce(
          (sum, series) => sum + (series[category][i] ?? 0),
          0,
        );
      }
    }
    return out;
  };

  const accrualsByCategory = sumCategorySeries(
    incentivesByCategory,
    vacationByCategory,
    vacationReserveByCategory,
    nonWorkedByCategory,
    otherAccrualsByCategory,
  );
  const personnelOverheadByCategory = sumCategorySeries(
    accrualsByCategory,
    bonusReserveByCategory,
    otherByCategory,
  );

  // Social contributions are computed from role salaries by default; a
  // positive per-employee override replaces them for the whole category.
  const effectiveSocialByCategory = emptyCategorySeries();
  for (const category of personnelCategories) {
    const override = socialOverrideByCategory[category];
    effectiveSocialByCategory[category] = override.map((value, i) =>
      value > 0 ? value : roleSocialByCategory[category][i],
    );
  }
  const socialDelta = (category: PersonnelCategory) =>
    effectiveSocialByCategory[category].map(
      (value, i) => value - roleSocialByCategory[category][i],
    );
  const directSocialDelta = useRouting
    ? socialOverrideByCategory['ОПР']
    : socialDelta('ОПР');
  const indirectSocialDelta = socialDelta('РПП');

  // ОПР overheads are part of direct labour, РПП overheads are part of
  // production personnel (manufacturing overhead), РСС overheads stay in SG&A.
  const directLabor = directLaborBase.map(
    (value, i) =>
      (value +
        personnelOverheadByCategory['ОПР'][i] +
        directSocialDelta[i]) *
      costMul,
  );
  const indirectLabor = indirectLaborBase.map(
    (value, i) =>
      (value +
        personnelOverheadByCategory['РПП'][i] +
        indirectSocialDelta[i]) *
      costMul,
  );

  const sgaIncentives = incentivesByCategory['РСС'];
  const sgaVacation = vacationByCategory['РСС'];
  const sgaVacationReserve = vacationReserveByCategory['РСС'];
  const sgaNonWorked = nonWorkedByCategory['РСС'];
  const sgaOtherAccruals = otherAccrualsByCategory['РСС'];
  const sgaBonusReserve = bonusReserveByCategory['РСС'];
  const sgaOtherPersonnel = otherByCategory['РСС'];
  const sgaSocial = effectiveSocialByCategory['РСС'];
  const sgaFot = sgaPayrollParts.base.map(
    (base, i) =>
      base +
      sgaIncentives[i] +
      sgaVacation[i] +
      sgaVacationReserve[i] +
      sgaNonWorked[i] +
      sgaOtherAccruals[i],
  );
  const sgaPersonnel = sgaFot.map(
    (fot, i) =>
      fot + sgaBonusReserve[i] + sgaSocial[i] + sgaOtherPersonnel[i],
  );

  // ---- electricity: equipment power × routing cycle time × volume ----
  const electricityCost = new Array<number>(n).fill(0);
  const machineByEquipment = new Map(
    (input.machine_hours ?? []).map((item) => [
      item.equipment.trim().toLowerCase(),
      item,
    ]),
  );

  for (const r of input.routing ?? []) {
    const vg = volumeGross.get(r.product);
    if (!vg) continue;

    const equipment = machineByEquipment.get(
      (r.equipment ?? '').trim().toLowerCase(),
    );
    if (!equipment) continue;

    const power = equipment.power_kw ?? 0;
    const tariff = equipment.tariff ?? 0;
    const cycleSec =
      r.cycle_time_net_sec ?? (r.run_time_min_per_unit ?? 0) * 60;
    const piecesPerCycle = Math.max(r.pieces_per_cycle ?? 1, 1);
    const cycleHours = cycleSec / 3600 / piecesPerCycle;
    const indexCode =
      equipment.indexes?.electricity ?? equipment.index_indicator ?? 'PPI';
    const factors = cumulativeFactor(input.macro[indexCode], n);

    for (let i = 0; i < n; i++) {
      electricityCost[i] +=
        (power * cycleHours * vg[i] * tariff * factors[i]) / 1000;
    }
  }

  // ---- manufacturing overhead: calculated + manual components ----
  const overheadBreakdown: OverheadComponentBreakdown[] = [];

  overheadBreakdown.push({
    key: 'electricity',
    label: 'Электроэнергия',
    type: 'calculated',
    category: 'energy',
    values: electricityCost.map((value) => value * costMul),
  });

  const machineCostCategories: Array<{
    key: 'maintenance' | 'repair' | 'auxiliary' | 'other';
    label: string;
    category: 'repair' | 'materials' | 'other';
  }> = [
    {
      key: 'maintenance',
      label: 'Обслуживание оборудования',
      category: 'repair',
    },
    { key: 'repair', label: 'Ремонт оборудования', category: 'repair' },
    {
      key: 'auxiliary',
      label: 'Вспомогательные материалы',
      category: 'materials',
    },
    { key: 'other', label: 'Прочее (машино-часы)', category: 'other' },
  ];

  for (const category of machineCostCategories) {
    const values = new Array<number>(n).fill(0);
    for (const item of input.machine_hours ?? []) {
      const annual = item[category.key] ?? 0;
      if (annual === 0) continue;
      const indexCode =
        item.indexes?.[category.key] ?? item.index_indicator ?? 'PPI';
      const factors = cumulativeFactor(input.macro[indexCode], n);
      for (let i = 0; i < n; i++) {
        values[i] += annual * factors[i] * costMul;
      }
    }
    overheadBreakdown.push({
      key: category.key,
      label: category.label,
      type: 'calculated',
      category: category.category,
      values,
    });
  }

  input.overhead.forEach((item, index) => {
    if (item.driver === 'electricity') return;
    const values = new Array<number>(n).fill(0);
    for (let i = 0; i < n; i++) {
      let value = 0;
      if (item.driver === 'fixed') value = item.value * cpiFactor[i];
      else if (item.driver === 'per_unit') {
        value = item.value * totalVolume[i];
      } else if (item.driver === 'per_machine_hour') {
        value = item.value * machineHours[i];
      } else if (item.driver === 'per_labor_hour') {
        value = item.value * laborHours[i];
      } else if (item.driver === 'pct_of_direct_labor') {
        value = (item.value / 100) * directLabor[i];
      }
      values[i] = value * costMul;
    }
    overheadBreakdown.push({
      key: `manual-${index}`,
      label: item.name,
      type: 'manual',
      category: overheadCategoryKey(item.category),
      values,
    });
  });

  const overhead = new Array<number>(n).fill(0);
  for (const component of overheadBreakdown) {
    for (let i = 0; i < n; i++) overhead[i] += component.values[i];
  }

  // ---- transport costs (direct) and SGA (sticky) ----
  const transportCost = new Array<number>(n).fill(0);
  const sga = new Array<number>(n).fill(0);
  for (let i = 0; i < n; i++) {
    let transportFixed = 0;
    let transportPct = 0;
    let transportPerUnit = 0;
    let sgaFixed = 0;
    let sgaPctRevenue = 0;
    let sgaPerUnit = 0;

    for (const s of input.sga) {
      const isTransport = s.group === 'transport';
      if (s.driver === 'fixed') {
        if (isTransport) transportFixed += s.value;
        else sgaFixed += s.value;
      } else if (s.driver === 'pct_revenue') {
        if (isTransport) transportPct += (s.value / 100) * revenue[i];
        else sgaPctRevenue += (s.value / 100) * revenue[i];
      } else if (s.driver === 'per_unit') {
        if (isTransport) transportPerUnit += s.value * totalVolume[i];
        else sgaPerUnit += s.value * totalVolume[i];
      }
    }

    transportCost[i] =
      transportFixed * cpiFactor[i] + transportPct + transportPerUnit;
    sga[i] =
      sgaFixed * cpiFactor[i] + sgaPctRevenue + sgaPerUnit + sgaPersonnel[i];
  }

  const sgaBreakdown: BreakdownItem[] = [];
  input.sga.forEach((item, index) => {
    if (item.group === 'transport') return;
    const values = new Array<number>(n).fill(0);
    for (let i = 0; i < n; i++) {
      let value = 0;
      if (item.driver === 'fixed') value = item.value * cpiFactor[i];
      else if (item.driver === 'pct_revenue') {
        value = (item.value / 100) * revenue[i];
      } else if (item.driver === 'per_unit') {
        value = item.value * totalVolume[i];
      }
      values[i] = value;
    }
    sgaBreakdown.push({
      key: `sga-${index}`,
      label: item.name,
      category: sgaCategoryKey(item.category),
      values,
    });
  });

  // ---- launch & development (opex) ----
  const launchOpex = new Array<number>(n).fill(0);
  for (const l of input.launch_dev) {
    if (l.treatment === 'opex') {
      const i = iy(l.year);
      if (i >= 0 && i < n) launchOpex[i] += l.amount;
    }
  }

  // ---- other income / expense ----
  const otherIncome = new Array<number>(n).fill(0);
  for (const o of input.other_income) {
    for (let i = 0; i < n && i < o.amount.length; i++) {
      otherIncome[i] += o.amount[i] ?? 0;
    }
  }
  const otherExpense = new Array<number>(n).fill(0);
  for (const o of input.other_expense) {
    for (let i = 0; i < n && i < o.amount.length; i++) {
      otherExpense[i] += o.amount[i] ?? 0;
    }
  }
  for (let i = 0; i < n; i++) otherExpense[i] += launchOpex[i];

  // ---- capex: contingency is capitalised and depreciated ----
  const contingencyRate = input.contingency.capex_pct / 100;
  const allCapex = [...input.capex, ...(input.tooling_assets ?? [])];
  const depreciableCapex = input.capex.filter(
    (item) => item.group !== 'tooling',
  );
  const capex = new Array<number>(n).fill(0);
  for (const c of allCapex) {
    const hasPaymentSchedule =
      c.payments != null && Object.keys(c.payments).length > 0;

    if (hasPaymentSchedule) {
      for (let i = 0; i < n; i++) {
        const payment = c.payments?.[String(years[i])] ?? 0;
        if (payment !== 0) capex[i] += payment * capexMul;
      }
    } else {
      const i = iy(c.commissioning_year);
      if (i >= 0 && i < n) capex[i] += c.amount * capexMul;
    }
  }
  const contingency = capex.map((v) => v * contingencyRate);

  // ---- depreciation: straight line on effective cost ----
  const depreciation = new Array<number>(n).fill(0);
  const productionDepreciation = new Array<number>(n).fill(0);
  const sgaDepreciation = new Array<number>(n).fill(0);
  const productionGroups = new Set(['equipment', 'building']);

  for (const c of depreciableCapex) {
    const startDep = c.commissioning_year;
    const cost = c.amount * capexMul * (1 + contingencyRate);
    const annual = cost / c.life;
    const target = productionGroups.has(c.group)
      ? productionDepreciation
      : sgaDepreciation;
    for (let y = startDep; y < startDep + c.life; y++) {
      const i = iy(y);
      if (i >= 0 && i < n) target[i] += annual;
    }
  }
  for (let i = 0; i < n; i++) {
    depreciation[i] = productionDepreciation[i] + sgaDepreciation[i];
  }

  // ---- terminal value / salvage ----
  const terminal = new Array<number>(n).fill(0);
  if (input.terminal_value) {
    const i = iy(input.terminal_value.year);
    if (i >= 0 && i < n) terminal[i] += input.terminal_value.amount;
  }

  // ---- net book value (for property tax and the balance sheet) ----
  const nbv = new Array<number>(n).fill(0);
  let terminalCumulative = 0;
  for (let i = 0; i < n; i++) {
    terminalCumulative += terminal[i];
    let assetsNbv = 0;
    for (const c of depreciableCapex) {
      const cost = c.amount * capexMul * (1 + contingencyRate);
      const startDep = c.commissioning_year;
      if (years[i] < startDep) continue;
      const annual = cost / c.life;
      const depThrough = Math.min(Math.max(0, years[i] - startDep + 1), c.life) * annual;
      assetsNbv += Math.max(0, cost - depThrough);
    }
    for (const c of input.tooling_assets ?? []) {
      const costRate = capexMul * (1 + contingencyRate);
      const payments = c.payments ?? {};
      const paidThrough = years
        .slice(0, i + 1)
        .reduce((sum, year) => sum + (payments[String(year)] ?? 0), 0);
      if (paidThrough > 0) {
        assetsNbv += paidThrough * costRate;
      } else {
        const startDep = c.commissioning_year;
        if (years[i] >= startDep) assetsNbv += c.amount * costRate;
      }
    }
    nbv[i] = Math.max(0, assetsNbv - terminalCumulative);
  }

  // ---- property tax on average net book value ----
  const propertyTax = new Array<number>(n).fill(0);
  const propertyRate = input.tax.property_pct ?? 0;
  if (propertyRate > 0) {
    for (let i = 0; i < n; i++) {
      const yearValue = years[i];
      let startNbv = 0;
      let endNbv = 0;
      for (const c of depreciableCapex) {
        if (c.group === 'intangibles') continue;
        const cost = c.amount * capexMul * (1 + contingencyRate);
        const startDep = c.commissioning_year;
        if (yearValue < startDep) continue;
        const annual = cost / c.life;
        const depBefore = Math.min(Math.max(0, yearValue - startDep), c.life) * annual;
        const depThrough = Math.min(Math.max(0, yearValue - startDep + 1), c.life) * annual;
        startNbv += Math.max(0, cost - depBefore);
        endNbv += Math.max(0, cost - depThrough);
      }
      propertyTax[i] = ((startNbv + endNbv) / 2) * (propertyRate / 100);
    }
  }

  // ---- funding ----
  const equity = new Array<number>(n).fill(0);
  for (const e of input.funding.equity) {
    const i = iy(e.year);
    if (i >= 0 && i < n) equity[i] += e.amount;
  }
  const grants = new Array<number>(n).fill(0);
  for (const g of input.funding.grants) {
    const i = iy(g.year);
    if (i >= 0 && i < n) grants[i] += g.amount;
  }

  const debtDrawdown = new Array<number>(n).fill(0);
  const principal = new Array<number>(n).fill(0);
  const interest = new Array<number>(n).fill(0);
  const debtClosing = new Array<number>(n).fill(0);

  for (const t of input.funding.debt) {
    const schedule = computeDebtSchedule({
      years,
      ratePct: Number(t.rate_pct) || 0,
      drawdown: t.drawdown,
      amount: Number(t.amount) || 0,
      tenor: t.tenor,
      grace: t.grace,
      repaymentSchedule: t.repayment_schedule,
      manualPrincipal: t.manual_principal,
      manualInterest: t.manual_interest,
      principalStart: t.principal_start,
      principalTermYears: t.principal_term_years,
      interestStart: t.interest_start,
      interestTermYears: t.interest_term_years,
      interestStartYear: t.interest_start_year,
      interestYears: t.interest_years,
    });
    for (let i = 0; i < n; i += 1) {
      debtDrawdown[i] += schedule.drawdown[i];
      principal[i] += schedule.principal[i];
      interest[i] += schedule.interest[i];
      debtClosing[i] += schedule.closingBalance[i];
    }
  }

  // ---- P&L ----
  const cogsCash = new Array<number>(n).fill(0);
  for (let i = 0; i < n; i++) {
    cogsCash[i] =
      materialCost[i] +
      directLabor[i] +
      indirectLabor[i] +
      overhead[i] +
      otherDirectCost[i];
  }

  const directCost = materialCost.map(
    (value, i) => value + directLabor[i] + transportCost[i],
  );
  const grossProfit = revenue.map((value, i) => value - directCost[i]);
  const grossMarginPct = revenue.map((value, i) =>
    value !== 0 ? (grossProfit[i] / value) * 100 : 0,
  );

  const productionPersonnel = indirectLabor;
  const productionOther = overhead.map(
    (value, i) => value + otherDirectCost[i],
  );
  const productionOverhead = productionPersonnel.map(
    (value, i) => value + productionOther[i],
  );
  const marginalProfit = grossProfit.map(
    (value, i) => value - productionOverhead[i],
  );
  const contributionMarginPct = revenue.map((value, i) =>
    value !== 0 ? (marginalProfit[i] / value) * 100 : 0,
  );

  const sgaOther = sga.map((value, i) => value - sgaPersonnel[i]);

  const ebitda = new Array<number>(n).fill(0);
  const ebit = new Array<number>(n).fill(0);
  const ebt = new Array<number>(n).fill(0);
  for (let i = 0; i < n; i++) {
    ebitda[i] = marginalProfit[i] - sga[i] + otherIncome[i] - otherExpense[i];
    ebit[i] = ebitda[i] - depreciation[i];
    ebt[i] = ebit[i] - interest[i] - propertyTax[i];
  }

  // ---- tax with loss carryforward ----
  const tax = new Array<number>(n).fill(0);
  let lossPool = 0;
  for (let i = 0; i < n; i++) {
    if (ebt[i] < 0) {
      lossPool += -ebt[i];
      tax[i] = 0;
    } else {
      const offset = Math.min(ebt[i], lossPool);
      const taxable = ebt[i] - offset;
      lossPool -= offset;
      tax[i] = taxable * (input.tax.profit_pct / 100);
    }
  }
  const netProfit = ebt.map((v, i) => v - tax[i]);

  // ---- VAT settlement (memo; cash impact only through WC lag) ----
  const vatNet = new Array<number>(n).fill(0);
  if (vatRate > 0) {
    const recoverable = input.tax.vat_recoverable !== false;
    for (let i = 0; i < n; i++) {
      const outputVat = pricesIncludeVat
        ? revenueGross[i] - revenue[i]
        : revenue[i] * (vatRate / 100);
      const inputVat = recoverable
        ? (materialCost[i] + otherDirectCost[i] + capex[i] + contingency[i]) *
          (vatRate / 100)
        : 0;
      vatNet[i] = outputVat - inputVat;
    }
  }

  // ---- working capital ----
  // A positive VAT liability is a source of cash (like payables), hence the minus.
  const vatWcDays = input.tax.vat_wc_days ?? 0;
  const vatLiability = vatNet.map((v) => v * (vatWcDays / 365));
  const ar = revenue.map((v) => v * (input.working_capital.ar_days / 365));
  const inventory = cogsCash.map((v) => v * (input.working_capital.inventory_days / 365));
  const ap = cogsCash.map((v) => v * (input.working_capital.ap_days / 365));
  const wc = ar.map((v, i) => v + inventory[i] - ap[i] - vatLiability[i]);
  const deltaWc = wc.map((v, i) => (i === 0 ? v : v - wc[i - 1]));

  // ---- cash flow ----
  const cfo = netProfit.map((v, i) => v + depreciation[i] - deltaWc[i]);
  const cfi = new Array<number>(n).fill(0);
  for (let i = 0; i < n; i++) {
    cfi[i] = -(capex[i] + contingency[i]) + terminal[i];
  }
  const cff = new Array<number>(n).fill(0);
  for (let i = 0; i < n; i++) {
    cff[i] = equity[i] + debtDrawdown[i] - principal[i] + grants[i];
  }
  const fcf = cfo.map((v, i) => v + cfi[i]);
  const netCf = fcf.map((v, i) => v + cff[i]);

  const cumFcf: number[] = [];
  const discountedFcf: number[] = [];
  const cumDiscountedFcf: number[] = [];
  const r = discountRate / 100;
  let cumulative = 0;
  let cumulativeDiscounted = 0;
  for (let i = 0; i < n; i++) {
    cumulative += fcf[i];
    cumFcf.push(cumulative);
    const discounted = fcf[i] / Math.pow(1 + r, i);
    discountedFcf.push(discounted);
    cumulativeDiscounted += discounted;
    cumDiscountedFcf.push(cumulativeDiscounted);
  }

  // ---- balance sheet ----
  const cash: number[] = [];
  let cashBalance = 0;
  for (let i = 0; i < n; i++) {
    cashBalance += netCf[i];
    cash.push(cashBalance);
  }

  const shareCapital: number[] = [];
  const grantsCumulative: number[] = [];
  const retainedEarnings: number[] = [];
  let sc = 0;
  let gc = 0;
  let re = 0;
  for (let i = 0; i < n; i++) {
    sc += equity[i];
    gc += grants[i];
    re += netProfit[i];
    shareCapital.push(sc);
    grantsCumulative.push(gc);
    retainedEarnings.push(re);
  }

  const balance: BalanceRow[] = years.map((year, i) => {
    const vatPayable = Math.max(0, vatLiability[i]);
    const vatReceivable = Math.max(0, -vatLiability[i]);
    const totalAssets = cash[i] + ar[i] + inventory[i] + nbv[i] + vatReceivable;
    const totalLiabilities = ap[i] + vatPayable + debtClosing[i];
    const totalEquity = shareCapital[i] + grantsCumulative[i] + retainedEarnings[i];
    return {
      year,
      cash: cash[i],
      ar: ar[i],
      inventory: inventory[i],
      nbv: nbv[i],
      vatReceivable,
      totalAssets,
      ap: ap[i],
      vatPayable,
      debt: debtClosing[i],
      totalLiabilities,
      shareCapital: shareCapital[i],
      grants: grantsCumulative[i],
      retainedEarnings: retainedEarnings[i],
      totalEquity,
      check: totalAssets - totalLiabilities - totalEquity,
    };
  });

  // ---- FCFF / FCFE and their metrics ----
  const profitTaxRate = input.tax.profit_pct / 100;

  // FCFF: levered FCF + after-tax interest (unlevered)
  const fcffFlows = fcf.map((v, i) => v + interest[i] * (1 - profitTaxRate));

  // FCFE: cash available to equity after debt service (grants treated as equity-like inflow)
  const fcfeFlows = fcf.map(
    (v, i) => v + debtDrawdown[i] - principal[i] + grants[i],
  );

  const fcff = buildMetrics(fcffFlows, discountRate);
  const fcfeRate =
    (wacc ? wacc.costOfEquityPct : input.project.discount_rate_pct) +
    (scenario.discount_rate_delta_pct ?? 0);
  const fcfe = buildMetrics(fcfeFlows, fcfeRate);

  const rows: YearRow[] = years.map((year, i) => ({
    year,
    revenue: revenue[i],
    cogsCash: cogsCash[i],
    materialCost: materialCost[i],
    directLabor: directLabor[i],
    transportCost: transportCost[i],
    directCost: directCost[i],
    otherDirectCost: otherDirectCost[i],
    overhead: overhead[i],
    electricityCost: electricityCost[i] * costMul,
    productionPersonnel: productionPersonnel[i],
    productionOther: productionOther[i],
    productionOverhead: productionOverhead[i],
    productionDepreciation: productionDepreciation[i],
    grossProfit: grossProfit[i],
    grossMarginPct: grossMarginPct[i],
    marginalProfit: marginalProfit[i],
    contributionMarginPct: contributionMarginPct[i],
    sga: sga[i],
    sgaPersonnel: sgaPersonnel[i],
    sgaPayrollBase: sgaPayrollParts.base[i],
    sgaFot: sgaFot[i],
    sgaIncentives: sgaIncentives[i],
    sgaVacation: sgaVacation[i],
    sgaVacationReserve: sgaVacationReserve[i],
    sgaNonWorked: sgaNonWorked[i],
    sgaOtherAccruals: sgaOtherAccruals[i],
    sgaSocial: sgaSocial[i],
    sgaBonusReserve: sgaBonusReserve[i],
    sgaOtherPersonnel: sgaOtherPersonnel[i],
    sgaOther: sgaOther[i],
    sgaDepreciation: sgaDepreciation[i],
    otherIncome: otherIncome[i],
    otherExpense: otherExpense[i],
    ebitda: ebitda[i],
    depreciation: depreciation[i],
    ebit: ebit[i],
    interest: interest[i],
    propertyTax: propertyTax[i],
    ebt: ebt[i],
    tax: tax[i],
    netProfit: netProfit[i],
    vatNet: vatNet[i],
    machineHours: machineHours[i],
    laborHours: laborHours[i],
    ar: ar[i],
    inventory: inventory[i],
    ap: ap[i],
    wc: wc[i],
    deltaWc: deltaWc[i],
    cfo: cfo[i],
    cfi: cfi[i],
    cff: cff[i],
    fcf: fcf[i],
    fcff: fcffFlows[i],
    fcfe: fcfeFlows[i],
    netCf: netCf[i],
    debtClosing: debtClosing[i],
    nbv: nbv[i],
    cumFcf: cumFcf[i],
    discountedFcf: discountedFcf[i],
    cumDiscountedFcf: cumDiscountedFcf[i],
    capex: capex[i],
    contingency: contingency[i],
    equity: equity[i],
    debtDrawdown: debtDrawdown[i],
    principal: principal[i],
    grants: grants[i],
  }));

  return {
    years,
    rows,
    scenarioId: scenario.id,
    scenarioName: scenario.name,
    discountRate,
    waccPct: wacc?.waccPct ?? null,
    costOfEquityPct: wacc?.costOfEquityPct ?? null,
    fcff,
    fcfe,
    productMetrics,
    balance,
    overheadBreakdown,
    sgaBreakdown,
    totals: {
      revenue: sum(revenue),
      ebitda: sum(ebitda),
      netProfit: sum(netProfit),
      capex: sum(capex) + sum(contingency),
      fcf: sum(fcf),
      propertyTax: sum(propertyTax),
      vatNet: sum(vatNet),
    },
  };
}
