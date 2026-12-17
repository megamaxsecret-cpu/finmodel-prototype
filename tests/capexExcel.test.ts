import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import {
  buildCapexExportWorkbook,
  buildCapexTemplateWorkbook,
  capexExportFilename,
  parseCapexWorkbook,
} from '../src/capexExcel';
import type { CapexItem } from '../src/types';

const years = [2026, 2027, 2028];

function toArrayBuffer(wb: XLSX.WorkBook): ArrayBuffer {
  const data = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as
    | ArrayBuffer
    | Uint8Array;
  if (data instanceof ArrayBuffer) return data;
  return data.buffer.slice(
    data.byteOffset,
    data.byteOffset + data.byteLength,
  ) as ArrayBuffer;
}

describe('CAPEX Excel export/import', () => {
  it('builds a template workbook with CAPEX, example and help sheets', () => {
    const wb = buildCapexTemplateWorkbook(years);
    expect(wb.SheetNames).toEqual(['CAPEX', 'Пример', 'Подсказка']);
    const rows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets.CAPEX, {
      header: 1,
    });
    expect(rows[0]).toEqual([
      'Группа',
      'Актив',
      'Ввод в эксплуатацию',
      'Сумма',
      'Срок, лет',
      'Ввод по годам',
      '2026',
      '2027',
      '2028',
    ]);
    expect(rows).toHaveLength(1);
  });

  it('rejects an empty template on import', () => {
    const wb = buildCapexTemplateWorkbook(years);
    const result = parseCapexWorkbook(toArrayBuffer(wb), years);
    expect(result.rows).toHaveLength(0);
    expect(result.errors[0]).toContain('нет строк для импорта');
  });

  it('round-trips CAPEX items through export and import', () => {
    const items: CapexItem[] = [
      {
        id: 'A1',
        asset: 'Equipment',
        group: 'equipment',
        amount: 150000,
        life: 10,
        commissioning_year: 2026,
        payments: { '2026': 150000 },
      },
      {
        id: 'A2',
        asset: 'Certification',
        group: 'intangibles',
        amount: 3000,
        life: 5,
        commissioning_year: 2027,
        payment_mode: 'percent',
        payment_percents: { '2026': 40, '2027': 60 },
        payments: { '2026': 1200, '2027': 1800 },
      },
    ];
    const wb = buildCapexExportWorkbook(items, years);
    const result = parseCapexWorkbook(toArrayBuffer(wb), years);
    expect(result.errors).toEqual([]);
    expect(result.rows).toHaveLength(2);
    expect(result.rows[0]).toMatchObject({
      asset: 'Equipment',
      group: 'equipment',
      amount: 150000,
      life: 10,
      commissioning_year: 2026,
      payment_mode: 'amount',
    });
    expect(result.rows[0].payments).toEqual({
      '2026': 150000,
      '2027': 0,
      '2028': 0,
    });
    expect(result.rows[1]).toMatchObject({
      asset: 'Certification',
      group: 'intangibles',
      amount: 3000,
      life: 5,
      commissioning_year: 2027,
      payment_mode: 'percent',
    });
    expect(result.rows[1].payment_percents).toEqual({
      '2026': 40,
      '2027': 60,
      '2028': 0,
    });
    expect(result.rows[1].payments).toEqual({
      '2026': 1200,
      '2027': 1800,
      '2028': 0,
    });
  });

  it('parses rows with blank year columns as default schedule', () => {
    const headers = [
      'Группа',
      'Актив',
      'Ввод в эксплуатацию',
      'Сумма',
      'Срок, лет',
      'Ввод по годам',
      '2026',
      '2027',
    ];
    const ws = XLSX.utils.aoa_to_sheet([
      headers,
      ['Оборудование', 'Станок', 2026, '1 250,5', 8, 'Сумма', '', ''],
    ]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Лист1');
    const result = parseCapexWorkbook(toArrayBuffer(wb), years);
    expect(result.errors).toEqual([]);
    expect(result.rows[0]).toMatchObject({
      asset: 'Станок',
      group: 'equipment',
      amount: 1250.5,
      life: 8,
      commissioning_year: 2026,
      payment_mode: 'amount',
    });
    expect(result.rows[0].payments).toBeUndefined();
  });

  it('reports validation errors for invalid rows', () => {
    const ws = XLSX.utils.aoa_to_sheet([
      [
        'Группа',
        'Актив',
        'Ввод в эксплуатацию',
        'Сумма',
        'Срок, лет',
        'Ввод по годам',
        '2026',
      ],
      ['Неизвестная группа', '', 'abc', -5, 0, 'Неизвестно', 'x'],
    ]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'CAPEX');
    const result = parseCapexWorkbook(toArrayBuffer(wb), years);
    expect(result.rows).toHaveLength(0);
    expect(result.errors.length).toBeGreaterThanOrEqual(5);
    expect(result.errors.join(' ')).toContain('неверная группа');
    expect(result.errors.join(' ')).toContain('Актив');
  });

  it('builds a safe export filename', () => {
    expect(
      capexExportFilename('Project: Alpha/1', new Date(2026, 11, 16)),
    ).toBe('CAPEX_Project_ Alpha_1_2026-12-16.xlsx');
  });
});
