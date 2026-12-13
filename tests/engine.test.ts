import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { computeWacc, excelRound, irr, runModel, xirr } from '../src/engine';
import type { SampleProject } from '../src/types';

const input = JSON.parse(
  fs.readFileSync(path.resolve('data/sample-project.json'), 'utf8'),
) as SampleProject;

const result = runModel(input);
const byYear = (year: number) => result.rows.find((r) => r.year === year)!;

describe('sample project', () => {
  it('computes revenue for 2026 and 2027', () => {
    // P1: 60000*0.95*5 + P2: 15000*0.92*12 = 450600
    expect(byYear(2026).revenue).toBeCloseTo(450600, 1);
    // P1: 76000*5.20 + P2: 23250*12.48 + tooling 10000 = 695360
    expect(byYear(2027).revenue).toBeCloseTo(695360, 1);
  });

  it('computes straight-line depreciation on effective capex', () => {
    // capex 220000 * 1.1 contingency = 242000; tooling is not depreciated
    // 165000/10 + 55000/20 = 19250
    expect(byYear(2026).depreciation).toBeCloseTo(19250, 1);
    // + certification 3300/5 = 660 from 2027
    expect(byYear(2027).depreciation).toBeCloseTo(19910, 1);
  });

  it('uses a tooling payment schedule across years', () => {
    const scheduled = structuredClone(input);
    expect(scheduled.capex.some((c) => c.group === 'tooling')).toBe(false);
    expect(
      scheduled.tooling_assets?.some((c) => c.group === 'tooling'),
    ).toBe(true);

    const tooling = scheduled.tooling_assets!.find(
      (c) => c.group === 'tooling',
    )!;
    tooling.payments = { '2026': 10000, '2027': 10000 };

    const scheduledResult = runModel(scheduled);
    const row2026 = scheduledResult.rows.find((r) => r.year === 2026)!;
    const row2027 = scheduledResult.rows.find((r) => r.year === 2027)!;

    // 2026: 150000 + 50000 + 10000 = 210000
    expect(row2026.capex).toBeCloseTo(210000, 1);
    // 2027: certification 3000 + tooling 10000 = 13000
    expect(row2027.capex).toBeCloseTo(13000, 1);
    // tooling is not depreciated
    expect(row2026.depreciation).toBeCloseTo(byYear(2026).depreciation, 6);
  });

  it('spreads capex payments across years for any asset', () => {
    const scheduled = structuredClone(input);
    const equipment = scheduled.capex.find((c) => c.id === 'A1')!;
    equipment.payments = {
      '2026': 50000,
      '2027': 50000,
      '2028': 50000,
    };

    const scheduledResult = runModel(scheduled);
    const row2026 = scheduledResult.rows.find((r) => r.year === 2026)!;
    const row2027 = scheduledResult.rows.find((r) => r.year === 2027)!;
    const row2028 = scheduledResult.rows.find((r) => r.year === 2028)!;

    // 2026: 50000 + tooling 20000 + building 50000 = 120000
    expect(row2026.capex).toBeCloseTo(120000, 1);
    // 2027: 50000 + certification 3000 = 53000
    expect(row2027.capex).toBeCloseTo(53000, 1);
    expect(row2028.capex).toBeCloseTo(50000, 1);
  });

  it('uses base-year machine hours for overhead when routing is off', () => {
    const manual = structuredClone(input);
    manual.machine_hours = [
      {
        id: 'MH1',
        equipment: 'CNC-1',
        power_kw: 10,
        base_hours: 1000,
        tariff: 5,
        index_indicator: 'PPI',
      },
    ];

    const baseline = structuredClone(manual);
    baseline.machine_hours = baseline.machine_hours!.map((item) => ({
      ...item,
      base_hours: 0,
    }));
    const baselineResult = runModel(baseline);

    const manualResult = runModel(manual);
    const row2026 = manualResult.rows.find((r) => r.year === 2026)!;
    const row2027 = manualResult.rows.find((r) => r.year === 2027)!;

    expect(row2026.machineHours).toBeCloseTo(1000, 0);
    expect(row2027.machineHours).toBeCloseTo(1000, 0);
    // per_machine_hour = 0.1, CPI factor in 2026 = 1
    expect(row2026.overhead - baselineResult.rows[0].overhead).toBeCloseTo(
      100,
      1,
    );
  });

  it('calculates electricity from routing cycle time and equipment power', () => {
    // 2026:
    // CNC-1: 12 kW * 30/3600 h * 57000 * 5 / 1000 = 28.5
    // Assembly: 3 * 18/3600/2 * 57000 * 5 / 1000 = 2.1375
    // CNC-2: 18 * 48/3600 * 13800 * 5 / 1000 = 16.56
    // Assembly: 3 * 24/3600 * 13800 * 5 / 1000 = 1.38
    expect(byYear(2026).electricityCost).toBeCloseTo(48.5775, 3);
  });

  it('recalculates electricity when equipment power changes', () => {
    const stronger = structuredClone(input);
    const cnc1 = stronger.machine_hours!.find(
      (item) => item.equipment === 'CNC-1',
    )!;
    cnc1.power_kw = 24;

    const strongerResult = runModel(stronger);
    expect(
      strongerResult.rows[0].electricityCost - byYear(2026).electricityCost,
    ).toBeCloseTo(28.5, 3);
  });

  it('builds the structured P&L with transport and overhead breakdowns', () => {
    const row = byYear(2026);

    // transport = 2% of revenue (450600)
    expect(row.transportCost).toBeCloseTo(9012, 1);
    expect(row.directCost).toBeCloseTo(
      row.materialCost + row.directLabor + row.transportCost,
      6,
    );
    expect(row.grossProfit).toBeCloseTo(row.revenue - row.directCost, 6);
    expect(row.grossMarginPct).toBeCloseTo(
      (row.grossProfit / row.revenue) * 100,
      6,
    );
    expect(row.productionOverhead).toBeCloseTo(
      row.productionPersonnel + row.productionOther,
      6,
    );
    expect(row.marginalProfit).toBeCloseTo(
      row.grossProfit - row.productionOverhead,
      6,
    );
    expect(row.contributionMarginPct).toBeCloseTo(
      (row.marginalProfit / row.revenue) * 100,
      6,
    );
    expect(row.sga).toBeCloseTo(row.sgaPersonnel + row.sgaOther, 6);
    expect(row.sgaPayrollBase + row.sgaSocial).toBeCloseTo(
      row.sgaPersonnel,
      6,
    );
    expect(row.ebitda).toBeCloseTo(
      row.marginalProfit - row.sga + row.otherIncome - row.otherExpense,
      6,
    );
    expect(row.productionDepreciation + row.sgaDepreciation).toBeCloseTo(
      row.depreciation,
      6,
    );

    const overheadDetail = result.overheadBreakdown.reduce(
      (sum, component) => sum + component.values[0],
      0,
    );
    expect(overheadDetail + row.otherDirectCost).toBeCloseTo(
      row.productionOther,
      6,
    );
    const sgaDetail = result.sgaBreakdown.reduce(
      (sum, component) => sum + component.values[0],
      0,
    );
    expect(sgaDetail).toBeCloseTo(row.sgaOther, 6);
    expect(
      result.sgaBreakdown.find((component) => component.label === 'marketing')
        ?.category,
    ).toBe('marketing');
    expect(
      result.sgaBreakdown.find((component) => component.label === 'it')
        ?.category,
    ).toBe('it');
  });

  it('adds per-employee personnel overhead to SG&A', () => {
    const overheadInput = structuredClone(input);
    overheadInput.personnel_overhead = {
      incentives: 10,
      vacation: 2,
      vacation_reserve: 1,
      non_worked: 1,
      other_accruals: 1,
      bonus_reserve: 20,
      social_override: 0,
      other: 5,
      index_indicator: 'WAGE_INDEX',
    };

    const overheadResult = runModel(overheadInput);
    const row = overheadResult.rows[0];
    const base = result.rows[0];

    // 2026 SGA headcount = 6 commercial + 9 admin = 15
    expect(row.sgaIncentives).toBeCloseTo(150, 6);
    expect(row.sgaFot).toBeCloseTo(base.sgaPayrollBase + 225, 6);
    expect(row.sgaBonusReserve).toBeCloseTo(300, 6);
    expect(row.sgaOtherPersonnel).toBeCloseTo(75, 6);
    expect(row.sgaSocial).toBeCloseTo(base.sgaSocial, 6);
    expect(row.sgaPersonnel).toBeCloseTo(
      row.sgaFot + row.sgaBonusReserve + row.sgaSocial + row.sgaOtherPersonnel,
      6,
    );

    overheadInput.personnel_overhead.social_override = 500;
    const overrideResult = runModel(overheadInput);
    const overrideRow = overrideResult.rows[0];
    expect(overrideRow.sgaSocial).toBeCloseTo(7500, 6);
    expect(overrideRow.sgaPersonnel - row.sgaPersonnel).toBeCloseTo(
      7500 - base.sgaSocial,
      6,
    );
  });

  it('splits overhead into calculated and manual components', () => {
    const keys = result.overheadBreakdown.map((component) => component.key);
    expect(keys).toContain('electricity');
    expect(keys).toContain('maintenance');
    expect(keys).toContain('repair');
    expect(keys).toContain('auxiliary');
    expect(keys).toContain('other');
    expect(result.overheadBreakdown.some((c) => c.type === 'manual')).toBe(
      true,
    );

    for (const row of result.rows) {
      const index = result.years.indexOf(row.year);
      const total = result.overheadBreakdown.reduce(
        (sum, component) => sum + (component.values[index] ?? 0),
        0,
      );
      expect(row.overhead).toBeCloseTo(total, 6);
    }
  });

  it('computes debt interest and principal', () => {
    expect(byYear(2026).interest).toBeCloseTo(14400, 1);
    expect(byYear(2026).principal).toBeCloseTo(0, 1);
    expect(byYear(2027).principal).toBeCloseTo(40000, 1);
  });

  it('keeps the cash-flow identity', () => {
    for (const r of result.rows) {
      expect(r.netCf).toBeCloseTo(r.fcf + r.cff, 6);
      expect(r.fcf).toBeCloseTo(r.cfo + r.cfi, 6);
    }
  });

  it('produces a positive FCFF NPV and a finite payback', () => {
    expect(result.fcff.npv).toBeGreaterThan(0);
    expect(result.fcff.pbp).not.toBeNull();
    expect(result.fcff.pbp!).toBeGreaterThan(0);
    expect(result.fcff.pbp!).toBeLessThan(input.project.end_year - input.project.start_year + 1);
  });

  it('computes property tax on average net book value', () => {
    // non-tooling assets: 220000 + (220000 - 19250) = 420750
    // 420750 / 2 * 2.2% = 4628.25
    expect(byYear(2026).propertyTax).toBeCloseTo(4628.25, 1);
  });

  it('computes net VAT for 2026', () => {
    // output 90120 - input (materials 136988 + capex 242000) * 20% = 14322.37
    expect(byYear(2026).vatNet).toBeCloseTo(14322.37, 1);
  });

  it('computes machine hours from routing when enabled', () => {
    const routingInput = structuredClone(input);
    routingInput.project.use_routing_in_calc = true;
    const routingResult = runModel(routingInput);

    const noManual = structuredClone(input);
    noManual.machine_hours = [];
    const noManualResult = runModel(noManual);

    // P1: 57000*0.8 + P2: 13800*1.2 = 62160
    expect(routingResult.rows[0].machineHours).toBeCloseTo(62160, 0);
    expect(noManualResult.rows[0].machineHours).toBeCloseTo(0, 0);
  });

  it('supports routing-based direct labour', () => {
    const routingInput = structuredClone(input);
    routingInput.project.labor_method = 'routing';
    routingInput.project.use_routing_in_calc = true;
    const routingResult = runModel(routingInput);
    // 62160 h * 0.65 = 40404
    expect(routingResult.rows[0].directLabor).toBeCloseTo(40404, 0);
    expect(routingResult.rows[0].directLabor).not.toBeCloseTo(result.rows[0].directLabor, 0);
  });

  it('applies downside scenario multipliers', () => {
    const downside = runModel(input, 'downside');
    // P1: 51000*0.95*4.75 + P2: 12750*0.92*11.4 = 363859.5
    expect(downside.rows[0].revenue).toBeCloseTo(363859.5, 1);
    expect(downside.fcff.npv).toBeLessThan(result.fcff.npv);
  });

  it('rounds half away from zero like Excel', () => {
    expect(excelRound(2.675, 2)).toBeCloseTo(2.68, 10);
    expect(excelRound(-2.675, 2)).toBeCloseTo(-2.68, 10);
    expect(excelRound(2.5, 0)).toBe(3);
    expect(excelRound(-2.5, 0)).toBe(-3);
  });

  it('builds WACC from CAPM and after-tax debt', () => {
    const wacc = computeWacc(input)!;
    expect(wacc.costOfEquityPct).toBeCloseTo(18, 6); // 9.5 + 1.2*5 + 2.5
    expect(wacc.afterTaxCostOfDebtPct).toBeCloseTo(9.6, 6); // 12 * (1 - 0.2)
    expect(wacc.waccPct).toBeCloseTo(14.64, 6); // 0.6*18 + 0.4*9.6
    expect(result.discountRate).toBeCloseTo(14.64, 6);
  });

  it('computes IRR and XIRR', () => {
    expect(irr([-100, 110])!).toBeCloseTo(0.1, 8);
    expect(
      xirr([
        { date: '2026-12-31', amount: -100 },
        { date: '2027-12-31', amount: 110 },
      ])!,
    ).toBeCloseTo(0.1, 8);
    expect(result.fcff.irr).not.toBeNull();
    expect(result.fcfe.irr).not.toBeNull();
  });

  it('builds FCFF and FCFE metric blocks', () => {
    expect(result.fcff.flows).toHaveLength(result.years.length);
    expect(result.fcfe.flows).toHaveLength(result.years.length);
    expect(result.fcff.discountRate).toBeCloseTo(14.64, 6);
    expect(result.fcfe.discountRate).toBeCloseTo(18, 6);
    expect(result.fcff.dpbp).not.toBeNull();
    expect(result.fcfe.dpbp).not.toBeNull();

    const manual = result.fcff.flows.reduce(
      (s, cf, i) => s + cf / Math.pow(1 + result.fcff.discountRate / 100, i),
      0,
    );
    expect(result.fcff.npv).toBeCloseTo(manual, 6);
  });

  it('builds product-level metrics', () => {
    const metrics2026 = result.productMetrics.find((m) => m.year === 2026)!;
    expect(metrics2026.products).toHaveLength(2);

    const p1 = metrics2026.products.find((p) => p.productId === 'P1')!;
    const p2 = metrics2026.products.find((p) => p.productId === 'P2')!;

    expect(p1.revenue).toBeCloseTo(285000, 1);
    expect(p2.revenue).toBeCloseTo(165600, 1);
    expect(p1.revenueSharePct + p2.revenueSharePct).toBeCloseTo(100, 5);
    expect(p1.materialMarginPerUnit).toBeGreaterThan(0);
  });

  it('respects product lifecycle and archived status', () => {
    const lateInput = structuredClone(input);
    lateInput.products.find((p) => p.id === 'P2')!.launch_year = 2028;
    const late = runModel(lateInput);
    expect(late.rows[0].revenue).toBeCloseTo(285000, 1);

    const archivedInput = structuredClone(input);
    archivedInput.products.find((p) => p.id === 'P2')!.status = 'archived';
    const archived = runModel(archivedInput);
    expect(archived.rows[0].revenue).toBeCloseTo(285000, 1);
  });

  it('applies mixed index, FX and discount price rule', () => {
    const priced = structuredClone(input);
    const p1 = priced.products.find((p) => p.id === 'P1')!;
    p1.base_price = 10000;
    p1.price_rule = {
      index_indicator: 'CPI',
      price_currency: 'RUB',
      fx_currency: 'USD',
      inflatable_amount: 4000,
      fx_amount: 2,
      discount_base_amount: 5000,
      discounts: [0, 10, 0, 0, 0, 0, 0, 0, 0, 0],
    };

    const pricedResult = runModel(priced);
    const y2027 = pricedResult.productMetrics
      .find((m) => m.year === 2027)!
      .products.find((p) => p.productId === 'P1')!;

    const gross =
      (10000 + 4000 * 0.04 + 2 * 90 * (92 / 90 - 1)) / 1000;
    expect(y2027.grossPrice).toBeCloseTo(gross, 4);
    expect(y2027.discountPct).toBeCloseTo(10, 4);
    expect(y2027.discountAmount).toBeCloseTo(0.5, 4);
    expect(y2027.price).toBeCloseTo(gross - 0.5, 4);
  });

  it('converts product price from its price currency to project currency', () => {
    const custom = structuredClone(input);
    const p1 = custom.products.find((p) => p.id === 'P1')!;
    p1.base_price = 5000;
    p1.price_rule = {
      index_indicator: 'CPI',
      price_currency: 'USD',
      fx_currency: 'USD',
      inflatable_amount: 5000,
      fx_amount: 0,
      discount_base_amount: 5000,
      discounts: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    };

    const metric = runModel(custom).productMetrics
      .find((m) => m.year === 2027)!
      .products.find((p) => p.productId === 'P1')!;

    expect(metric.grossPrice).toBeCloseTo((5000 * 1.04 * 92) / 1000, 4);
    expect(metric.price).toBeCloseTo((5000 * 1.04 * 92) / 1000, 4);
  });

  it('uses separate price and FX currencies for the FX part', () => {
    const custom = structuredClone(input);
    const p1 = custom.products.find((p) => p.id === 'P1')!;
    p1.base_price = 5000;
    p1.price_rule = {
      index_indicator: 'CPI',
      price_currency: 'USD',
      fx_currency: 'EUR',
      inflatable_amount: 0,
      fx_amount: 5000,
      discount_base_amount: 5000,
      discounts: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    };

    const metric = runModel(custom).productMetrics
      .find((m) => m.year === 2027)!
      .products.find((p) => p.productId === 'P1')!;

    const basePair = 100 / 90;
    const currentPair = 102 / 92;
    const gross =
      ((5000 + 5000 * (currentPair - basePair)) * 92) / 1000;
    expect(metric.grossPrice).toBeCloseTo(gross, 4);
    expect(metric.price).toBeCloseTo(gross, 4);
  });

  it('uses the first-year exchange rate as the price FX base', () => {
    const custom = structuredClone(input);
    custom.macro.USD_RUB = [85, 92, 95, 97, 100, 102, 104, 106, 108, 110];

    const p1 = custom.products.find((p) => p.id === 'P1')!;
    p1.price_rule = {
      ...(p1.price_rule ?? {}),
      index_indicator: 'CPI',
      price_currency: 'RUB',
      fx_currency: 'USD',
      inflatable_amount: 2500,
      fx_amount: 25,
      discount_base_amount: 5000,
      discounts: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    };

    const metric = runModel(custom).productMetrics
      .find((m) => m.year === 2027)!
      .products.find((p) => p.productId === 'P1')!;

    const fxFactor = 1 + (92 - 85) / 85;
    const gross =
      (5000 + 2500 * 0.04 + 25 * 85 * (fxFactor - 1)) / 1000;
    expect(metric.fxFactor).toBeCloseTo(fxFactor, 4);
    expect(metric.grossPrice).toBeCloseTo(gross, 4);
  });

  it('produces a balanced balance sheet every year', () => {
    for (const b of result.balance) {
      expect(Math.abs(b.check)).toBeLessThan(1e-6);
    }
  });

  it('converts material prices from material currency to project currency', () => {
    const usdInput = structuredClone(input);
    const m1 = usdInput.materials.find((m) => m.id === 'M1')!;
    m1.currency = 'USD';
    m1.base_price = 1;
    m1.index = 'NONE';

    const usd = runModel(usdInput);
    // M1 price goes from 1.2 RUB to 1 USD * 90 RUB/USD = 90 RUB
    expect(usd.rows[0].materialCost).toBeGreaterThan(result.rows[0].materialCost * 10);

    const cnyInput = structuredClone(input);
    const cnyM1 = cnyInput.materials.find((m) => m.id === 'M1')!;
    cnyM1.currency = 'CNY';
    cnyM1.base_price = 1;
    cnyM1.index = 'NONE';

    const cny = runModel(cnyInput);
    // CNY is supported: 1 CNY * 12.5 RUB/CNY = 12.5 RUB
    expect(cny.rows[0].materialCost).toBeGreaterThan(result.rows[0].materialCost);
    expect(cny.rows[0].materialCost).toBeLessThan(usd.rows[0].materialCost);
  });
});
