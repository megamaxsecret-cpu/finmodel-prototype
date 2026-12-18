import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { computeWacc, excelRound, irr, runModel, xirr } from '../src/engine';
import {
  computeFundingRowPayments,
  ensureDebtRowTerms,
  normalizeFundingData,
} from '../src/fundingSources';
import {
  changeCapexAmount,
  changeCapexPaymentMode,
  changeCapexYearValue,
  getCapexRowState,
} from '../src/capexDistribution';
import type { CapexItem, FundingRow, SampleProject } from '../src/types';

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
      incentives: { 'ОПР': 0, 'РПП': 0, 'РСС': 10 },
      vacation: { 'ОПР': 0, 'РПП': 0, 'РСС': 2 },
      vacation_reserve: { 'ОПР': 0, 'РПП': 0, 'РСС': 1 },
      non_worked: { 'ОПР': 0, 'РПП': 0, 'РСС': 1 },
      other_accruals: { 'ОПР': 0, 'РПП': 0, 'РСС': 1 },
      bonus_reserve: { 'ОПР': 0, 'РПП': 0, 'РСС': 20 },
      social_override: { 'ОПР': 0, 'РПП': 0, 'РСС': 0 },
      other: { 'ОПР': 0, 'РПП': 0, 'РСС': 5 },
      index_indicator: 'WAGE_INDEX',
    };

    const overheadResult = runModel(overheadInput);
    const row = overheadResult.rows[0];
    const base = result.rows[0];

    // 2026 РСС headcount = 6 commercial + 9 admin = 15
    expect(row.sgaIncentives).toBeCloseTo(150, 6);
    expect(row.sgaFot).toBeCloseTo(base.sgaPayrollBase + 225, 6);
    expect(row.sgaBonusReserve).toBeCloseTo(300, 6);
    expect(row.sgaOtherPersonnel).toBeCloseTo(75, 6);
    expect(row.sgaSocial).toBeCloseTo(base.sgaSocial, 6);
    expect(row.sgaPersonnel).toBeCloseTo(
      row.sgaFot + row.sgaBonusReserve + row.sgaSocial + row.sgaOtherPersonnel,
      6,
    );
    expect(row.directLabor).toBeCloseTo(base.directLabor, 6);
    expect(row.productionPersonnel).toBeCloseTo(base.productionPersonnel, 6);

    overheadInput.personnel_overhead.social_override = {
      'ОПР': 0,
      'РПП': 0,
      'РСС': 500,
    };
    const overrideResult = runModel(overheadInput);
    const overrideRow = overrideResult.rows[0];
    expect(overrideRow.sgaSocial).toBeCloseTo(7500, 6);
    expect(overrideRow.sgaPersonnel - row.sgaPersonnel).toBeCloseTo(
      7500 - base.sgaSocial,
      6,
    );
  });

  it('applies per-employee personnel overhead by employee category', () => {
    const categoryInput = structuredClone(input);
    categoryInput.personnel_overhead = {
      incentives: { 'ОПР': 5, 'РПП': 7, 'РСС': 10 },
      vacation: { 'ОПР': 0, 'РПП': 0, 'РСС': 0 },
      vacation_reserve: { 'ОПР': 0, 'РПП': 0, 'РСС': 0 },
      non_worked: { 'ОПР': 0, 'РПП': 0, 'РСС': 0 },
      other_accruals: { 'ОПР': 0, 'РПП': 0, 'РСС': 0 },
      bonus_reserve: { 'ОПР': 2, 'РПП': 3, 'РСС': 20 },
      social_override: { 'ОПР': 0, 'РПП': 0, 'РСС': 0 },
      other: { 'ОПР': 1, 'РПП': 4, 'РСС': 5 },
      index_indicator: 'WAGE_INDEX',
    };

    const categoryResult = runModel(categoryInput);
    const row = categoryResult.rows[0];
    const base = result.rows[0];

    // 2026 headcounts: ОПР = 40, РПП = 10, РСС = 6 + 9 = 15
    expect(row.directLabor - base.directLabor).toBeCloseTo(
      (5 + 2 + 1) * 40,
      6,
    );
    expect(row.productionPersonnel - base.productionPersonnel).toBeCloseTo(
      (7 + 3 + 4) * 10,
      6,
    );
    expect(row.sgaIncentives).toBeCloseTo(10 * 15, 6);
    expect(row.sgaPersonnel - base.sgaPersonnel).toBeCloseTo(
      (10 + 20 + 5) * 15,
      6,
    );
    expect(row.cogsCash).toBeCloseTo(
      base.cogsCash +
        (5 + 2 + 1) * 40 +
        (7 + 3 + 4) * 10,
      6,
    );
  });

  it('indexes each personnel overhead row by its own indicator', () => {
    const indexedInput = structuredClone(input);
    indexedInput.personnel_overhead = {
      incentives: { 'ОПР': 0, 'РПП': 0, 'РСС': 10 },
      vacation: { 'ОПР': 0, 'РПП': 0, 'РСС': 10 },
      vacation_reserve: { 'ОПР': 0, 'РПП': 0, 'РСС': 0 },
      non_worked: { 'ОПР': 0, 'РПП': 0, 'РСС': 0 },
      other_accruals: { 'ОПР': 0, 'РПП': 0, 'РСС': 0 },
      bonus_reserve: { 'ОПР': 0, 'РПП': 0, 'РСС': 0 },
      social_override: { 'ОПР': 0, 'РПП': 0, 'РСС': 0 },
      other: { 'ОПР': 0, 'РПП': 0, 'РСС': 0 },
      index_indicators: { incentives: 'CPI', vacation: 'NONE' },
    };
    const indexedResult = runModel(indexedInput);
    const row2027 = indexedResult.rows.find((r) => r.year === 2027)!;
    // 2027 РСС headcount = 7 + 9 = 16; CPI factor for 2027 = 4%, NONE = 1
    expect(row2027.sgaIncentives).toBeCloseTo(10 * 16 * 1.04, 6);
    expect(row2027.sgaVacation).toBeCloseTo(10 * 16, 6);

    // Without per-row indicators the legacy single indicator applies to all rows.
    const legacyInput = structuredClone(indexedInput);
    legacyInput.personnel_overhead!.index_indicators = undefined;
    legacyInput.personnel_overhead!.index_indicator = 'CPI';
    const legacyResult = runModel(legacyInput);
    const legacy2027 = legacyResult.rows.find((r) => r.year === 2027)!;
    expect(legacy2027.sgaIncentives).toBeCloseTo(10 * 16 * 1.04, 6);
    expect(legacy2027.sgaVacation).toBeCloseTo(10 * 16 * 1.04, 6);
  });

  it('migrates legacy scalar personnel overhead to the РСС category', () => {
    const legacyInput = structuredClone(input) as unknown as {
      personnel_overhead: Record<string, number | string>;
    };
    legacyInput.personnel_overhead = {
      incentives: 10,
      vacation: 0,
      vacation_reserve: 0,
      non_worked: 0,
      other_accruals: 0,
      bonus_reserve: 0,
      social_override: 0,
      other: 0,
      index_indicator: 'WAGE_INDEX',
    };

    const legacyResult = runModel(
      legacyInput as unknown as SampleProject,
    );
    expect(legacyResult.rows[0].sgaIncentives).toBeCloseTo(150, 6);
    expect(legacyResult.rows[0].directLabor).toBeCloseTo(
      result.rows[0].directLabor,
      6,
    );
    expect(legacyResult.rows[0].productionPersonnel).toBeCloseTo(
      result.rows[0].productionPersonnel,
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

  it('applies separate interest start and term to a debt tranche', () => {
    const custom = structuredClone(input);
    const debt = custom.funding.debt[0];
    debt.interest_start_year = 2028;
    debt.interest_years = 1;
    const customResult = runModel(custom);
    expect(byYear(2026).interest).toBeCloseTo(14400, 1);
    expect(byYear(2027).interest).toBeCloseTo(14400, 1);
    // 2028 opening balance 80000 * 12% = 9600, 2029+ no interest
    expect(byYear(2028).interest).toBeCloseTo(9600, 1);
    expect(
      customResult.rows.find((r) => r.year === 2029)!.interest,
    ).toBeCloseTo(0, 6);
  });

  it('builds principal schedule from start date and term years', () => {
    const years = [2026, 2027, 2028, 2029, 2030, 2031];
    const row: FundingRow = {
      id: 'loan',
      source: 'bank_credit',
      rate_pct: 10,
      amounts: { '2026': 1200 },
      principal_start: '2028-01-01',
      principal_term_years: 2,
      interest_start: '2027-01-01',
      interest_term_years: 1,
    };

    ensureDebtRowTerms(row, years);
    expect(row.repayment_schedule).toEqual({ '2028': 600, '2029': 600 });

    const payments = computeFundingRowPayments(row, years);
    expect(payments.principal).toEqual([0, 0, 600, 600, 0, 0]);
    // Interest only in 2027: 1200 * 10% = 120
    const expectedInterest = [0, 120, 0, 0, 0, 0];
    payments.interest.forEach((value, index) => {
      expect(value).toBeCloseTo(expectedInterest[index], 6);
    });
  });

  it('prorates interest by exact start and end dates', () => {
    const years = [2026, 2027, 2028];
    const row: FundingRow = {
      id: 'loan-exact-interest',
      source: 'bank_credit',
      rate_pct: 12,
      amounts: { '2026': 120000 },
      principal_start: '2030-01-01',
      principal_term_years: 1,
      interest_start: '2026-07-01',
      interest_term_years: 1,
    };
    const payments = computeFundingRowPayments(row, years);
    expect(payments.principal).toEqual([0, 0, 0]);
    // 01.07.2026–31.12.2026: 184 days; 01.01.2027–30.06.2027: 181 days.
    expect(payments.interest[0]).toBeCloseTo(
      120000 * 0.12 * (184 / 365),
      6,
    );
    expect(payments.interest[1]).toBeCloseTo(
      120000 * 0.12 * (181 / 365),
      6,
    );
    expect(payments.interest[2]).toBeCloseTo(0, 8);
    expect(payments.interest[0] + payments.interest[1]).toBeCloseTo(
      14400,
      6,
    );
  });

  it('accounts for exact principal payment dates in interest', () => {
    const years = [2026, 2027, 2028, 2029, 2030];
    const row: FundingRow = {
      id: 'loan-exact-principal',
      source: 'bank_credit',
      rate_pct: 12,
      amounts: { '2026': 120000 },
      principal_start: '2027-07-01',
      principal_term_years: 2,
      interest_start: '2026-01-01',
      interest_term_years: 10,
    };
    ensureDebtRowTerms(row, years);
    expect(row.repayment_schedule).toEqual({ '2028': 60000, '2029': 60000 });

    const payments = computeFundingRowPayments(row, years);
    // Payments are made on 30.06.2028 and 30.06.2029.
    expect(payments.principal).toEqual([0, 0, 60000, 60000, 0]);
    expect(payments.interest[0]).toBeCloseTo(14400, 6);
    expect(payments.interest[1]).toBeCloseTo(14400, 6);
    // 2028 is a leap year: 182 days before 01.07 at 120000, 184 days at 60000.
    expect(payments.interest[2]).toBeCloseTo(
      120000 * 0.12 * (182 / 366) + 60000 * 0.12 * (184 / 366),
      6,
    );
    // 2029: 181 days before 01.07 at 60000, then the loan is repaid.
    expect(payments.interest[3]).toBeCloseTo(
      60000 * 0.12 * (181 / 365),
      6,
    );
    expect(payments.interest[4]).toBeCloseTo(0, 8);
  });

  it('uses exact dates for debt interest in the engine', () => {
    const custom = structuredClone(input);
    const debt = custom.funding.debt[0];
    debt.amount = 120000;
    debt.drawdown = { '2026': 120000 };
    debt.principal_start = '2030-01-01';
    debt.principal_term_years = 1;
    debt.interest_start = '2026-07-01';
    debt.interest_term_years = 1;
    const customResult = runModel(custom);
    const interestOf = (year: number) =>
      customResult.rows.find((r) => r.year === year)!.interest;
    expect(interestOf(2026)).toBeCloseTo(120000 * 0.12 * (184 / 365), 6);
    expect(interestOf(2027)).toBeCloseTo(120000 * 0.12 * (181 / 365), 6);
    expect(interestOf(2026) + interestOf(2027)).toBeCloseTo(14400, 6);
    expect(interestOf(2028)).toBeCloseTo(0, 8);
  });

  it('uses manual principal and interest schedules in engine', () => {
    const custom = structuredClone(input);
    const debt = custom.funding.debt[0];
    debt.repayment_schedule = {
      '2026': 0,
      '2027': 60000,
      '2028': 60000,
      '2029': 0,
    };
    debt.manual_interest = {
      '2026': 5000,
      '2027': 0,
      '2028': 0,
      '2029': 0,
    };
    const customResult = runModel(custom);
    const customByYear = (year: number) =>
      customResult.rows.find((r) => r.year === year)!;
    expect(customByYear(2026).interest).toBeCloseTo(5000, 6);
    expect(customByYear(2027).interest).toBeCloseTo(0, 6);
    expect(customByYear(2027).principal).toBeCloseTo(60000, 6);
    expect(customByYear(2028).principal).toBeCloseTo(60000, 6);
    expect(customByYear(2029).principal).toBeCloseTo(0, 6);
  });

  it('uses manual schedules for funding row payments', () => {
    const years = [2026, 2027, 2028];
    const row: FundingRow = {
      id: 'loan-manual',
      source: 'bank_credit',
      rate_pct: 10,
      amounts: { '2026': 1200 },
      principal_start: '2027-01-01',
      principal_term_years: 2,
      interest_start: '2026-01-01',
      interest_term_years: 3,
      manual_principal: { '2026': 0, '2027': 500, '2028': 700 },
      manual_interest: { '2026': 100, '2027': 0, '2028': 0 },
    };
    const payments = computeFundingRowPayments(row, years);
    expect(payments.principal).toEqual([0, 500, 700]);
    expect(payments.interest).toEqual([100, 0, 0]);
  });

  it('preserves manual schedules after funding normalization', () => {
    const years = [2026, 2027];
    const normalized = normalizeFundingData(
      {
        equity: [],
        debt: [],
        grants: [],
        rows: [
          {
            id: 'loan',
            source: 'bank_credit',
            rate_pct: 10,
            amounts: { '2026': 1000 },
            description: 'Тестовый кредит',
            principal_start: '2026-01-01',
            principal_term_years: 2,
            interest_start: '2026-01-01',
            interest_term_years: 2,
            manual_principal: { '2026': 300, '2027': 700 },
            manual_interest: { '2026': 50, '2027': 0 },
          },
        ],
      },
      years,
    );
    expect(normalized.rows?.[0].description).toBe('Тестовый кредит');
    expect(normalized.rows?.[0].manual_principal).toEqual({
      '2026': 300,
      '2027': 700,
    });
    expect(normalized.rows?.[0].manual_interest).toEqual({
      '2026': 50,
      '2027': 0,
    });
    expect(normalized.debt[0].repayment_schedule).toEqual({
      '2026': 300,
      '2027': 700,
    });
    expect(normalized.debt[0].manual_interest).toEqual({
      '2026': 50,
      '2027': 0,
    });
  });

  it('distributes CAPEX by percent with consistency validation', () => {
    const years = [2026, 2027, 2028];
    const item: CapexItem = {
      id: 'A1',
      asset: 'Line',
      group: 'equipment',
      amount: 100000,
      life: 10,
      commissioning_year: 2026,
    };
    let state = getCapexRowState(item, years);
    expect(state.mode).toBe('percent');
    expect(state.explicit).toBe(false);
    expect(state.values['2026']).toBe(100);
    expect(state.totalDistributed).toBeCloseTo(100000, 6);
    expect(state.status).toBe('valid');

    // Shifting 30% to 2027 automatically leaves 70% in the asset year.
    const moved = changeCapexYearValue(item, years, 2027, 30);
    state = getCapexRowState(moved, years);
    expect(state.explicit).toBe(true);
    expect(state.values['2026']).toBeCloseTo(70, 6);
    expect(state.values['2027']).toBeCloseTo(30, 6);
    expect(state.payments['2026']).toBeCloseTo(70000, 6);
    expect(state.payments['2027']).toBeCloseTo(30000, 6);
    expect(state.status).toBe('valid');

    // Reducing 2026 to 40% leaves 30% unallocated.
    const reduced = changeCapexYearValue(moved, years, 2026, 40);
    const reducedState = getCapexRowState(reduced, years);
    expect(reducedState.status).toBe('incomplete');
    expect(reducedState.remainingPercent).toBeCloseTo(30, 6);

    // Trying to enter 90% into 2028 clamps it to the remaining 30%.
    const filled = changeCapexYearValue(reduced, years, 2028, 90);
    const filledState = getCapexRowState(filled, years);
    expect(filledState.values['2028']).toBeCloseTo(30, 6);
    expect(filledState.status).toBe('valid');
  });

  it('supports absolute CAPEX amounts and rescales on amount change', () => {
    const years = [2026, 2027, 2028];
    const item: CapexItem = {
      id: 'A1',
      asset: 'Line',
      group: 'equipment',
      amount: 100000,
      life: 10,
      commissioning_year: 2026,
    };
    const amountMode = changeCapexPaymentMode(item, years, 'amount');
    let state = getCapexRowState(amountMode, years);
    expect(state.mode).toBe('amount');
    expect(state.explicit).toBe(false);
    expect(state.values['2026']).toBe(100000);

    const moved = changeCapexYearValue(amountMode, years, 2027, 40000);
    state = getCapexRowState(moved, years);
    expect(state.values['2026']).toBeCloseTo(60000, 6);
    expect(state.values['2027']).toBeCloseTo(40000, 6);
    expect(state.status).toBe('valid');

    // A value above the remaining amount is clamped.
    const clamped = changeCapexYearValue(moved, years, 2028, 90000);
    const clampedState = getCapexRowState(clamped, years);
    expect(clampedState.values['2028']).toBeCloseTo(0, 6);
    expect(clampedState.status).toBe('valid');

    const rescaled = changeCapexAmount(moved, years, 200000);
    const rescaledState = getCapexRowState(rescaled, years);
    expect(rescaledState.payments['2026']).toBeCloseTo(120000, 6);
    expect(rescaledState.payments['2027']).toBeCloseTo(80000, 6);
    expect(rescaledState.totalDistributed).toBeCloseTo(200000, 6);
    expect(rescaledState.status).toBe('valid');
  });

  it('recalculates percent-based CAPEX payments when amount changes', () => {
    const years = [2026, 2027];
    const item: CapexItem = {
      id: 'A1',
      asset: 'Line',
      group: 'equipment',
      amount: 100000,
      life: 10,
      commissioning_year: 2026,
      payment_mode: 'percent',
      payment_percents: { '2026': 60, '2027': 40 },
      payments: { '2026': 60000, '2027': 40000 },
    };
    const changed = changeCapexAmount(item, years, 150000);
    const state = getCapexRowState(changed, years);
    expect(state.percents['2026']).toBeCloseTo(60, 6);
    expect(state.percents['2027']).toBeCloseTo(40, 6);
    expect(state.payments['2026']).toBeCloseTo(90000, 6);
    expect(state.payments['2027']).toBeCloseTo(60000, 6);
    expect(state.status).toBe('valid');
  });

  it('converts explicit CAPEX schedule between amount and percent modes', () => {
    const years = [2026, 2027];
    const item: CapexItem = {
      id: 'A1',
      asset: 'Line',
      group: 'equipment',
      amount: 100000,
      life: 10,
      commissioning_year: 2026,
      payment_mode: 'amount',
      payments: { '2026': 60000, '2027': 40000 },
    };
    const percent = changeCapexPaymentMode(item, years, 'percent');
    const state = getCapexRowState(percent, years);
    expect(state.mode).toBe('percent');
    expect(state.percents['2026']).toBeCloseTo(60, 6);
    expect(state.percents['2027']).toBeCloseTo(40, 6);
    expect(state.payments['2026']).toBeCloseTo(60000, 6);
    expect(state.payments['2027']).toBeCloseTo(40000, 6);
    expect(state.status).toBe('valid');
  });

  it('treats empty payments as no CAPEX schedule and honors explicit zeros', () => {
    const custom = structuredClone(input);
    const equipment = custom.capex.find((c) => c.id === 'A1')!;
    equipment.payments = {};
    const fallback = runModel(custom);
    expect(
      fallback.rows.find((r) => r.year === 2026)!.capex,
    ).toBeCloseTo(byYear(2026).capex, 6);

    equipment.payments = { '2026': 0 };
    const zeroSchedule = runModel(custom);
    expect(
      zeroSchedule.rows.find((r) => r.year === 2026)!.capex,
    ).toBeCloseTo(byYear(2026).capex - equipment.amount, 6);
  });
});
