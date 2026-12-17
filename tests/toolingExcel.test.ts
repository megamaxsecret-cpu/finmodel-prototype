import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import {
  buildToolingExportWorkbook,
  buildToolingTemplateWorkbook,
  parseToolingWorkbook,
} from '../src/toolingExcel';
import {
  TOOLING_GROUPS,
  isToolingGroup,
  toolingGroupLabel,
} from '../src/toolingGroups';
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

describe('Tooling groups dictionary', () => {
  it('uses the fixed tooling group list', () => {
    expect([...TOOLING_GROUPS]).toEqual([
      'Штампы',
      'Пресс-формы',
      'Приспособления',
      'Кондукторы',
      'Калибры',
      'Измерительная оснастка',
      'Тара',
      'ГЗП',
      'Другое',
      'Скиды',
    ]);
    expect(isToolingGroup('Калибры')).toBe(true);
    expect(isToolingGroup('калибры')).toBe(true);
    expect(isToolingGroup('Литьё')).toBe(false);
  });

  it('maps legacy and unknown groups to Другое', () => {
    expect(toolingGroupLabel('tooling')).toBe('Другое');
    expect(toolingGroupLabel('')).toBe('Другое');
    expect(toolingGroupLabel('Штампы')).toBe('Штампы');
    expect(toolingGroupLabel('штампы')).toBe('Штампы');
    expect(toolingGroupLabel('Неизвестно')).toBe('Другое');
  });
});

describe('Tooling Excel export/import', () => {
  it('builds a template with CAPEX, example and help sheets', () => {
    const wb = buildToolingTemplateWorkbook(years, ['НКА']);
    expect(wb.SheetNames).toEqual(['CAPEX', 'Пример', 'Подсказка']);
    const rows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets.CAPEX, {
      header: 1,
    });
    expect(rows[0]).toEqual([
      'Группа',
      'Актив',
      'Заказчик',
      'Технология',
      'Ввод в эксплуатацию',
      'Сумма',
      'Ввод по годам',
      '2026',
      '2027',
      '2028',
    ]);
    expect(rows).toHaveLength(1);
  });

  it('round-trips tooling items with customer, technology and groups', () => {
    const items: CapexItem[] = [
      {
        id: 'T1',
        asset: 'Штамп вырубной',
        group: 'Штампы',
        customer: 'НКА',
        technology: 'Штамповка',
        amount: 100000,
        life: 1,
        commissioning_year: 2026,
        payment_mode: 'percent',
        payment_percents: { '2026': 60, '2027': 40 },
        payments: { '2026': 60000, '2027': 40000 },
      },
      {
        id: 'T2',
        asset: 'Пресс-форма',
        group: 'tooling',
        customer: 'НЛА',
        technology: 'Литьё',
        amount: 50000,
        life: 1,
        commissioning_year: 2027,
        payments: { '2027': 50000 },
      },
    ];
    const wb = buildToolingExportWorkbook(items, years);
    const result = parseToolingWorkbook(toArrayBuffer(wb), years);
    expect(result.errors).toEqual([]);
    expect(result.rows).toHaveLength(2);
    expect(result.rows[0]).toMatchObject({
      asset: 'Штамп вырубной',
      group: 'Штампы',
      customer: 'НКА',
      technology: 'Штамповка',
      amount: 100000,
      commissioning_year: 2026,
      payment_mode: 'percent',
    });
    expect(result.rows[0].payment_percents).toEqual({
      '2026': 60,
      '2027': 40,
      '2028': 0,
    });
    expect(result.rows[1]).toMatchObject({
      group: 'Другое',
      customer: 'НЛА',
      technology: 'Литьё',
      payment_mode: 'amount',
    });
    expect(result.rows[1].payments).toEqual({
      '2026': 0,
      '2027': 50000,
      '2028': 0,
    });
  });

  it('accepts a fixed group from an imported sheet', () => {
    const ws = XLSX.utils.aoa_to_sheet([
      [
        'Группа',
        'Актив',
        'Заказчик',
        'Технология',
        'Ввод в эксплуатацию',
        'Сумма',
        'Ввод по годам',
        '2026',
      ],
      ['калибры', 'Калибр', 'Заказчик X', 'Контроль', 2026, 1000, 'Сумма', 1000],
    ]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'CAPEX');
    const result = parseToolingWorkbook(toArrayBuffer(wb), years);
    expect(result.errors).toEqual([]);
    expect(result.rows[0].group).toBe('Калибры');
    expect(result.rows[0].customer).toBe('Заказчик X');
    expect(result.rows[0].technology).toBe('Контроль');
  });

  it('rejects an unknown group from an imported sheet', () => {
    const ws = XLSX.utils.aoa_to_sheet([
      [
        'Группа',
        'Актив',
        'Ввод в эксплуатацию',
        'Сумма',
        'Ввод по годам',
        '2026',
      ],
      ['Новая группа', 'Приспособление', 2026, 1000, 'Сумма', 1000],
    ]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'CAPEX');
    const result = parseToolingWorkbook(toArrayBuffer(wb), years);
    expect(result.rows).toHaveLength(0);
    expect(result.errors.join(' ')).toContain('неверная группа');
  });

  it('rejects an empty template', () => {
    const wb = buildToolingTemplateWorkbook(years);
    const result = parseToolingWorkbook(toArrayBuffer(wb), years);
    expect(result.rows).toHaveLength(0);
    expect(result.errors[0]).toContain('нет строк для импорта');
  });
});
