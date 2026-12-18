import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import {
  buildPersonnelExportWorkbook,
  buildPersonnelTemplateWorkbook,
  parsePersonnelWorkbook,
  personnelExportFilename,
  type PersonnelPayroll,
} from '../src/personnelExcel';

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

describe('Personnel Excel export/import', () => {
  it('builds a template with personnel, example and help sheets', () => {
    const wb = buildPersonnelTemplateWorkbook(years);
    expect(wb.SheetNames).toEqual(['Персонал', 'Пример', 'Подсказка']);
    const rows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets['Персонал'], {
      header: 1,
    });
    expect(rows[0]).toEqual([
      'Группа',
      'Категория персонала',
      'Роль',
      'Смена',
      'Оклад/мес',
      'Соц. взносы, %',
      'Распределение, %',
      '2026',
      '2027',
      '2028',
    ]);
    expect(rows).toHaveLength(1);
    const exampleRows = XLSX.utils.sheet_to_json<unknown[]>(
      wb.Sheets['Пример'],
      { header: 1 },
    );
    expect(exampleRows).toHaveLength(4);
    expect(exampleRows[1]?.[0]).toBe('Прямые');
    expect(exampleRows[2]?.[0]).toBe('ПНР');
    expect(exampleRows[3]?.[0]).toBe('КиАР');
  });

  it('round-trips payroll roles with groups, categories and headcounts', () => {
    const payroll: PersonnelPayroll = {
      direct: [
        {
          role: 'Операторы',
          personnel_category: 'ОПР',
          shift: 2,
          headcount: [40, 44, 48],
          monthly_salary: 80,
          social_pct: 30,
          allocation_pct: 100,
        },
      ],
      indirect: [
        {
          role: 'Вспомогательный персонал',
          personnel_category: 'РПП',
          shift: 1,
          headcount: [10, 11, 12],
          monthly_salary: 90,
          social_pct: 30,
          allocation_pct: 100,
        },
      ],
      sga: [
        {
          role: 'Коммерческий персонал',
          personnel_category: 'РСС',
          shift: 3,
          headcount: [6, 7, 8],
          monthly_salary: 120,
          social_pct: 30,
          allocation_pct: 80,
        },
        {
          role: 'Административный персонал',
          personnel_category: 'РСС',
          headcount: [9, 10, 10],
          monthly_salary: 110,
          social_pct: 30,
        },
      ],
    };

    const wb = buildPersonnelExportWorkbook(payroll, years);
    expect(wb.SheetNames).toEqual(['Персонал', 'Подсказка']);
    const sheet = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets['Персонал'], {
      header: 1,
    });
    expect(sheet).toHaveLength(5);
    expect(sheet[1]).toEqual([
      'Прямые',
      'ОПР',
      'Операторы',
      2,
      80,
      30,
      100,
      40,
      44,
      48,
    ]);
    expect(sheet[4]).toEqual([
      'КиАР',
      'РСС',
      'Административный персонал',
      1,
      110,
      30,
      100,
      9,
      10,
      10,
    ]);

    const result = parsePersonnelWorkbook(toArrayBuffer(wb), years);
    expect(result.errors).toEqual([]);
    expect(result.rows).toHaveLength(4);
    expect(result.rows[0]).toMatchObject({
      group: 'direct',
      role: 'Операторы',
      personnel_category: 'ОПР',
      shift: 2,
      monthly_salary: 80,
      social_pct: 30,
      allocation_pct: 100,
      headcount: [40, 44, 48],
    });
    expect(result.rows[2]).toMatchObject({
      group: 'sga',
      role: 'Коммерческий персонал',
      shift: 3,
      allocation_pct: 80,
    });
    expect(result.rows[3]).toMatchObject({
      group: 'sga',
      role: 'Административный персонал',
      shift: 1,
      allocation_pct: 100,
      headcount: [9, 10, 10],
    });
  });

  it('accepts full group names, blank shift and missing year cells', () => {
    const ws = XLSX.utils.aoa_to_sheet([
      [
        'Группа',
        'Категория персонала',
        'Роль',
        'Смена',
        'Оклад/мес',
        'Соц. взносы, %',
        'Распределение, %',
        '2028',
        '2026',
      ],
      [
        'Производственные накладные',
        'РПП',
        'Ремонтники',
        '',
        95,
        30,
        100,
        '',
        8,
      ],
      [
        'Коммерческие и административные',
        'РСС',
        'Бухгалтер',
        2,
        '70,5',
        30,
        50,
        3,
        2,
      ],
    ]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Персонал');
    const result = parsePersonnelWorkbook(toArrayBuffer(wb), years);
    expect(result.errors).toEqual([]);
    expect(result.rows).toHaveLength(2);
    expect(result.rows[0]).toMatchObject({
      group: 'indirect',
      role: 'Ремонтники',
      personnel_category: 'РПП',
      shift: 1,
      headcount: [8, 0, 0],
    });
    expect(result.rows[1]).toMatchObject({
      group: 'sga',
      role: 'Бухгалтер',
      shift: 2,
      monthly_salary: 70.5,
      headcount: [2, 0, 3],
    });
  });

  it('validates group, category, shift, numbers and headcounts', () => {
    const ws = XLSX.utils.aoa_to_sheet([
      [
        'Группа',
        'Категория персонала',
        'Роль',
        'Смена',
        'Оклад/мес',
        'Соц. взносы, %',
        'Распределение, %',
        '2026',
        '2027',
        '2028',
      ],
      ['Неизвестная', 'ОПР', '', 4, -1, 120, 150, -2, 'abc', 5],
    ]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Персонал');
    const result = parsePersonnelWorkbook(toArrayBuffer(wb), years);
    expect(result.rows).toEqual([]);
    expect(result.errors.length).toBeGreaterThanOrEqual(8);
    expect(result.errors.join('\n')).toContain('неверная группа');
    expect(result.errors.join('\n')).toContain('не заполнено поле «Роль»');
    expect(result.errors.join('\n')).toContain('«Смена»');
    expect(result.errors.join('\n')).toContain('«Оклад/мес»');
    expect(result.errors.join('\n')).toContain('«Соц. взносы, %»');
    expect(result.errors.join('\n')).toContain('«Распределение, %»');
    expect(result.errors.join('\n')).toContain('за 2026 год');
    expect(result.errors.join('\n')).toContain('за 2027 год');
  });

  it('reports missing required columns and year columns', () => {
    const wbMissing = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wbMissing,
      XLSX.utils.aoa_to_sheet([['Группа', 'Роль']]),
      'Персонал',
    );
    const missingResult = parsePersonnelWorkbook(
      toArrayBuffer(wbMissing),
      years,
    );
    expect(missingResult.errors[0]).toContain(
      'не найдены обязательные колонки',
    );

    const wbNoYears = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wbNoYears,
      XLSX.utils.aoa_to_sheet([
        [
          'Группа',
          'Категория персонала',
          'Роль',
          'Смена',
          'Оклад/мес',
          'Соц. взносы, %',
          'Распределение, %',
        ],
      ]),
      'Персонал',
    );
    const noYearsResult = parsePersonnelWorkbook(
      toArrayBuffer(wbNoYears),
      years,
    );
    expect(noYearsResult.errors[0]).toContain('годовые колонки');
  });

  it('builds an export filename from the project name', () => {
    expect(
      personnelExportFilename('Project Alpha', new Date(2026, 11, 17)),
    ).toBe('Персонал_Project Alpha_2026-12-17.xlsx');
  });
});
