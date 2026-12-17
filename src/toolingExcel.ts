import * as XLSX from 'xlsx';
import type { CapexItem, CapexPaymentMode } from './types';
import { getCapexRowState } from './capexDistribution';
import { TOOLING_GROUPS, toolingGroupLabel } from './toolingGroups';

export const TOOLING_TEMPLATE_FILENAME = 'Оснастка_шаблон_импорта.xlsx';

const DATA_SHEET = 'CAPEX';
const EXAMPLE_SHEET = 'Пример';
const HELP_SHEET = 'Подсказка';

const BASE_HEADERS = [
  'Группа',
  'Актив',
  'Заказчик',
  'Технология',
  'Ввод в эксплуатацию',
  'Сумма',
  'Ввод по годам',
];

function roundTo(value: number, digits = 6): number {
  const factor = 10 ** digits;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseNumber(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  const raw = String(value ?? '').trim();
  if (!raw) return null;
  const normalized = raw
    .replace(/\u00A0/g, '')
    .replace(/\s/g, '')
    .replace(',', '.');
  if (!/^-?\d+(\.\d+)?$/.test(normalized)) return null;
  const num = Number(normalized);
  return Number.isFinite(num) ? num : null;
}

function addHelpSheet(wb: XLSX.WorkBook, years: number[]): void {
  const yearRange =
    years.length > 0 ? `${years[0]}–${years[years.length - 1]}` : '—';
  const rows: Array<Array<string>> = [
    ['Оснастка — инструкция по импорту'],
    [],
    [
      'Лист для заполнения',
      `«${DATA_SHEET}». Первая строка — заголовки, их менять не нужно.`,
    ],
    ['Группа', TOOLING_GROUPS.join(', ')],
    ['Заказчик', 'Заказчик оснастки (текст, необязательно).'],
    ['Технология', 'Технология изготовления/применения (текст, необязательно).'],
    [
      'Ввод по годам',
      'Проценты — распределение в % (в сумме 100). Сумма — распределение в деньгах (в сумме равно стоимости).',
    ],
    ['Годовые колонки', yearRange],
    [
      'Годовые колонки',
      'Если оставить пустыми, вся сумма относится на год ввода в эксплуатацию.',
    ],
  ];
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [{ wch: 26 }, { wch: 110 }];
  XLSX.utils.book_append_sheet(wb, ws, HELP_SHEET);
}

function buildSheet(
  headers: string[],
  dataRows: Array<Array<string | number>>,
): XLSX.WorkSheet {
  const ws = XLSX.utils.aoa_to_sheet([headers, ...dataRows]);
  ws['!cols'] = [
    { wch: 20 },
    { wch: 30 },
    { wch: 22 },
    { wch: 24 },
    { wch: 18 },
    { wch: 14 },
    { wch: 16 },
    ...headers.slice(BASE_HEADERS.length).map(() => ({ wch: 10 })),
  ];
  return ws;
}

export function buildToolingExportWorkbook(
  items: CapexItem[],
  years: number[],
): XLSX.WorkBook {
  const headers = [...BASE_HEADERS, ...years.map(String)];
  const rows = items.map((item) => {
    const state = getCapexRowState(item, years);
    return [
      toolingGroupLabel(item.group),
      item.asset,
      item.customer ?? '',
      item.technology ?? '',
      item.commissioning_year,
      item.amount,
      state.mode === 'percent' ? 'Проценты' : 'Сумма',
      ...years.map((year) => state.values[String(year)] ?? 0),
    ];
  });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, buildSheet(headers, rows), DATA_SHEET);
  addHelpSheet(wb, years);
  return wb;
}

export function buildToolingTemplateWorkbook(
  years: number[],
  customers: string[] = [],
): XLSX.WorkBook {
  const headers = [...BASE_HEADERS, ...years.map(String)];
  const firstYear = years[0] ?? new Date().getFullYear();
  const customer = customers[0] ?? 'Заказчик';
  const exampleRows: Array<Array<string | number>> = [
    [
      'Штампы',
      'Пример: штамп вырубной',
      customer,
      'Штамповка',
      firstYear,
      100000,
      'Проценты',
      ...years.map((year) => (year === firstYear ? 100 : 0)),
    ],
    [
      'Пресс-формы',
      'Пример: пресс-форма литьевая',
      customer,
      'Литьё под давлением',
      firstYear,
      50000,
      'Сумма',
      ...years.map((year) => (year === firstYear ? 50000 : 0)),
    ],
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, buildSheet(headers, []), DATA_SHEET);
  XLSX.utils.book_append_sheet(
    wb,
    buildSheet(headers, exampleRows),
    EXAMPLE_SHEET,
  );
  addHelpSheet(wb, years);
  return wb;
}

export interface ToolingImportRow {
  asset: string;
  group: string;
  customer: string;
  technology: string;
  amount: number;
  commissioning_year: number;
  payment_mode: CapexPaymentMode;
  payments?: Record<string, number>;
  payment_percents?: Record<string, number>;
}

export interface ToolingImportResult {
  rows: ToolingImportRow[];
  errors: string[];
}

function resolveMode(value: string): {
  mode: CapexPaymentMode;
  error?: string;
} {
  const normalized = normalizeText(value);
  if (
    !normalized ||
    normalized === 'проценты' ||
    normalized === 'процент' ||
    normalized === '%'
  ) {
    return { mode: 'percent' };
  }
  if (
    normalized === 'сумма' ||
    normalized === 'суммы' ||
    normalized === 'деньги'
  ) {
    return { mode: 'amount' };
  }
  return {
    mode: 'percent',
    error: `неизвестный режим «${value}». Укажите «Проценты» или «Сумма»`,
  };
}

export function parseToolingWorkbook(
  data: ArrayBuffer | Uint8Array,
  years: number[],
): ToolingImportResult {
  let wb: XLSX.WorkBook;
  try {
    wb = XLSX.read(data, { type: 'array' });
  } catch {
    return {
      rows: [],
      errors: [
        'Не удалось прочитать файл Excel. Убедитесь, что это файл .xlsx или .xls.',
      ],
    };
  }

  const sheetName = wb.SheetNames.includes(DATA_SHEET)
    ? DATA_SHEET
    : wb.SheetNames[0];
  const sheet = sheetName ? wb.Sheets[sheetName] : undefined;
  if (!sheet) {
    return { rows: [], errors: ['В файле нет листов для импорта.'] };
  }

  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: '',
    raw: true,
    blankrows: false,
  });
  const headerRowIndex = matrix.findIndex(
    (row) =>
      Array.isArray(row) &&
      row.some((cell) => String(cell ?? '').trim() !== ''),
  );
  if (headerRowIndex < 0) {
    return {
      rows: [],
      errors: ['Файл пуст: не найдена строка заголовков.'],
    };
  }

  const headerRow = (matrix[headerRowIndex] ?? []).map((cell) =>
    String(cell ?? '').trim(),
  );
  const normalizedHeaders = headerRow.map(normalizeText);
  const findColumn = (candidates: string[], prefixes: string[] = []) =>
    normalizedHeaders.findIndex(
      (header) =>
        candidates.includes(header) ||
        prefixes.some((prefix) => header.startsWith(prefix)),
    );

  const colGroup = findColumn(['группа', 'group']);
  const colAsset = findColumn(['актив', 'asset', 'наименование']);
  const colCustomer = findColumn(['заказчик', 'customer']);
  const colTechnology = findColumn(['технология', 'technology']);
  const colCommissioning = findColumn(
    [
      'ввод в эксплуатацию',
      'ввод в экспл.',
      'ввод в экспл',
      'commissioning_year',
      'год ввода в эксплуатацию',
    ],
    ['ввод в эксплуат'],
  );
  const colAmount = findColumn(['сумма', 'amount', 'стоимость']);
  const colMode = findColumn([
    'ввод по годам',
    'режим',
    'payment_mode',
    'режим ввода',
  ]);

  const missing: string[] = [];
  if (colGroup < 0) missing.push('Группа');
  if (colAsset < 0) missing.push('Актив');
  if (colCommissioning < 0) missing.push('Ввод в эксплуатацию');
  if (colAmount < 0) missing.push('Сумма');
  if (colMode < 0) missing.push('Ввод по годам');
  if (missing.length > 0) {
    return {
      rows: [],
      errors: [
        `В файле не найдены обязательные колонки: ${missing.join(
          ', ',
        )}. Скачайте шаблон и заполните его.`,
      ],
    };
  }

  const yearColumns: Array<{ year: number; index: number }> = [];
  headerRow.forEach((header, index) => {
    const match = /^\d{4}$/.exec(header.trim());
    if (!match) return;
    const year = Number(match[0]);
    if (years.includes(year)) yearColumns.push({ year, index });
  });

  const rows: ToolingImportRow[] = [];
  const errors: string[] = [];

  for (let r = headerRowIndex + 1; r < matrix.length; r += 1) {
    const row = matrix[r] ?? [];
    if (!row.some((cell) => String(cell ?? '').trim() !== '')) continue;
    const excelRow = r + 1;

    const asset = String(row[colAsset] ?? '').trim();
    const groupRaw = String(row[colGroup] ?? '').trim();
    const group = groupRaw
      ? TOOLING_GROUPS.find(
          (item) => item.toLowerCase() === groupRaw.toLowerCase(),
        ) ?? null
      : 'Другое';
    const allowedGroups = TOOLING_GROUPS.join(', ');
    const customer = String(row[colCustomer] ?? '').trim();
    const technology = String(row[colTechnology] ?? '').trim();
    const amount = parseNumber(row[colAmount]);
    const commissioning = parseNumber(row[colCommissioning]);
    const modeValue = resolveMode(String(row[colMode] ?? ''));

    let hasRowError = false;
    if (!asset) {
      errors.push(`Строка ${excelRow}: не заполнено поле «Актив».`);
      hasRowError = true;
    }
    if (!group) {
      errors.push(
        `Строка ${excelRow}: неверная группа «${groupRaw}». Допустимо: ${allowedGroups}.`,
      );
      hasRowError = true;
    }
    if (amount === null || amount < 0) {
      errors.push(
        `Строка ${excelRow}: поле «Сумма» должно быть числом не меньше 0.`,
      );
      hasRowError = true;
    }
    if (
      commissioning === null ||
      !Number.isInteger(commissioning) ||
      commissioning < 1900 ||
      commissioning > 2200
    ) {
      errors.push(
        `Строка ${excelRow}: поле «Ввод в эксплуатацию» должно быть годом (целое число).`,
      );
      hasRowError = true;
    }
    if (modeValue.error) {
      errors.push(`Строка ${excelRow}: ${modeValue.error}.`);
      hasRowError = true;
    }

    const values: Record<string, number> = {};
    let hasYearValues = false;
    for (const { year, index } of yearColumns) {
      const raw = row[index];
      if (raw === '' || raw === null || raw === undefined) {
        values[String(year)] = 0;
        continue;
      }
      const parsed = parseNumber(raw);
      if (parsed === null || parsed < 0) {
        errors.push(
          `Строка ${excelRow}: значение за ${year} год должно быть числом не меньше 0.`,
        );
        hasRowError = true;
        continue;
      }
      values[String(year)] = roundTo(parsed);
      if (parsed !== 0) hasYearValues = true;
    }

    if (hasRowError) continue;
    if (amount === null || commissioning === null || !group) continue;

    const importRow: ToolingImportRow = {
      asset,
      group,
      customer,
      technology,
      amount: roundTo(amount),
      commissioning_year: commissioning,
      payment_mode: modeValue.mode,
    };

    if (yearColumns.length > 0 && hasYearValues) {
      if (modeValue.mode === 'percent') {
        const percents: Record<string, number> = {};
        const payments: Record<string, number> = {};
        for (const year of years) {
          const key = String(year);
          const pct = roundTo(Math.max(0, values[key] ?? 0));
          percents[key] = pct;
          payments[key] = roundTo((amount * pct) / 100);
        }
        importRow.payment_percents = percents;
        importRow.payments = payments;
      } else {
        const payments: Record<string, number> = {};
        for (const year of years) {
          const key = String(year);
          payments[key] = roundTo(Math.max(0, values[key] ?? 0));
        }
        importRow.payments = payments;
      }
    }

    rows.push(importRow);
  }

  if (errors.length > 0) return { rows: [], errors };
  if (rows.length === 0) {
    return {
      rows: [],
      errors: [
        'В файле нет строк для импорта. Заполните лист CAPEX и повторите загрузку.',
      ],
    };
  }
  return { rows, errors: [] };
}

export function toolingExportFilename(
  projectName: string,
  date = new Date(),
): string {
  const safeName =
    projectName.replace(/[\\/:*?"<>|]+/g, '_').trim() || 'project';
  const stamp = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(
    2,
    '0',
  )}-${String(date.getDate()).padStart(2, '0')}`;
  return `Оснастка_${safeName}_${stamp}.xlsx`;
}
