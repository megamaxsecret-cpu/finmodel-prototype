import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { runModel } from '../src/engine';
import { shiftProjectStartYear } from '../src/projectYears';
import type { SampleProject } from '../src/types';

const input = JSON.parse(
  fs.readFileSync(path.resolve('data/sample-project.json'), 'utf8'),
) as SampleProject;

describe('project start year shift', () => {
  it('shifts absolute years, payment keys and dates while keeping results', () => {
    const baseline = runModel(input);
    const shifted = structuredClone(input);
    shiftProjectStartYear(shifted, 2028);

    expect(shifted.project.start_year).toBe(2028);
    expect(shifted.project.end_year).toBe(2037);
    expect(shifted.products[0].launch_year).toBe(2028);
    expect(shifted.products[0].end_year).toBe(2037);
    expect(shifted.capex[0].commissioning_year).toBe(2028);
    expect(shifted.capex[0].payments?.['2028']).toBe(150000);
    expect(shifted.capex[0].payments?.['2026']).toBeUndefined();
    expect(shifted.capex[2].payments?.['2029']).toBe(3000);
    expect(shifted.launch_dev[0].year).toBe(2028);
    expect(shifted.tooling_rd_revenue[0].year).toBe(2029);
    expect(shifted.terminal_value.year).toBe(2037);
    expect(shifted.funding.equity[0].year).toBe(2028);
    expect(shifted.funding.grants[0].year).toBe(2028);

    const debt = shifted.funding.debt[0];
    expect(debt.drawdown['2028']).toBe(120000);
    expect(debt.drawdown['2026']).toBeUndefined();
    expect(debt.repayment_schedule?.['2029']).toBe(40000);
    expect(debt.repayment_schedule?.['2027']).toBeUndefined();

    const shiftedResult = runModel(shifted);
    expect(shiftedResult.years[0]).toBe(2028);
    expect(shiftedResult.years[shiftedResult.years.length - 1]).toBe(2037);
    expect(shiftedResult.totals.revenue).toBeCloseTo(baseline.totals.revenue, 6);
    expect(shiftedResult.fcff.npv).toBeCloseTo(baseline.fcff.npv, 6);
    expect(shiftedResult.fcfe.npv).toBeCloseTo(baseline.fcfe.npv, 6);
  });

  it('shifts exact-date debt fields and capex payment schedules', () => {
    const data = structuredClone(input);
    data.capex[0].payments = { '2026': 100, '2027': 900 };
    data.capex[0].payment_percents = { '2026': 10, '2027': 90 };
    data.funding.debt[0].principal_start = '2026-07-01';
    data.funding.debt[0].interest_start = '2026-01-15';
    data.funding.debt[0].interest_start_year = 2027;

    shiftProjectStartYear(data, 2025); // delta = -1

    expect(data.capex[0].payments).toEqual({ '2025': 100, '2026': 900 });
    expect(data.capex[0].payment_percents).toEqual({ '2025': 10, '2026': 90 });
    expect(data.funding.debt[0].principal_start).toBe('2025-07-01');
    expect(data.funding.debt[0].interest_start).toBe('2025-01-15');
    expect(data.funding.debt[0].interest_start_year).toBe(2026);
    expect(data.project.start_year).toBe(2025);
    expect(data.project.end_year).toBe(2034);
  });
});
