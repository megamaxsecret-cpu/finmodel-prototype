import * as XLSX from 'xlsx';
import type { CapexItem, CapexPaymentMode } from './types';
import {
  CAPEX_GROUP_OPTIONS,
  capexGroupCode,
  capexGroupLabel,
  getCapexRowState,
} from './capexDistribution';

export const CAPEX_TEMPLATE_FILENAME = 'CAPEX_шаблон_импорта.xlsx';

const DATA_SHEET = 'CAPEX';
const HELP_SHEET = 'Подсказка';
const EXAMPLE_SHEET = 'Пример';

const BASE_HEADERS = [
  'Группа',
  'Актив',
  'Ввод в эксплуатацию',
  'Сумма',
  'Срок, лет',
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
    ['CAPEX — инструкция по импорту'],
    [],
    [
      'Лист для заполнения',
      `«${DATA_SHEET}». Первая строка — заголовки, их менять не нужно.`,
    ],
    ['Группа', CAPEX_GROUP_OPTIONS.map((item) => item.label).join(', ')],
    ['Ввод по годам', 'Проценты или Сумма'],
    ['Годовые колонки', yearRange],
    [],
    ['Правила заполнения'],
    ['Актив', 'Название актива (обязательно).'],
    ['Ввод в эксплуатацию', 'Год ввода в эксплуатацию, целое число.'],
    ['Сумма', 'Стоимость актива, число не меньше 0.'],
    ['Срок, лет', 'Срок полезного использования, число больше 0.'],
    [
      'Ввод по годам',
      'Проценты — распределение в % (в сумме 100). Сумма — распределение в деньгах (в сумме равно стоимости актива).',
    ],
    [
      'Годовые колонки',
      'Если оставить пустыми, вся сумма относится на год ввода в эксплуатацию.',
    ],
  ];
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [{ wch: 26 }, { wch: 110 }];
  XLSX.utils.book_append_sheet(wb, ws, HELP_SHEET);
}

function buildSheet(headers: string[], dataRows: Array<Array<string | number>>): XLSX.WorkSheet {
  const ws = XLSX.utils.aoa_to_sheet([headers, ...dataRows]);
  ws['!cols'] = [
    { wch: 22 },
    { wch: 30 },
    { wch: 18 },
    { wch: 14 },
    { wch: 10 },
    { wch: 16 },
    ...headers.slice(BASE_HEADERS.length).map(() => ({ wch: 10 })),
  ];
  return ws;
}

export function buildCapexExportWorkbook(
  items: CapexItem[],
  years: number[],
): XLSX.WorkBook {
  const headers = [...BASE_HEADERS, ...years.map(String)];
  const rows = items.map((item) => {
    const state = getCapexRowState(item, years);
    return [
      capexGroupLabel(item.group),
      item.asset,
      item.commissioning_year,
      item.amount,
      item.life,
      state.mode === 'percent' ? 'Проценты' : 'Сумма',
      ...years.map((year) => state.values[String(year)] ?? 0),
    ];
  });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, buildSheet(headers, rows), DATA_SHEET);
  addHelpSheet(wb, years);
  return wb;
}

export function buildCapexTemplateWorkbook(years: number[]): XLSX.WorkBook {
  const headers = [...BASE_HEADERS, ...years.map(String)];
  const firstYear = years[0] ?? new Date().getFullYear();
  const exampleRows: Array<Array<string | number>> = [
    [
      CAPEX_GROUP_OPTIONS[0]?.label ?? 'Оборудование',
      'Пример актива — распределение в процентах',
      firstYear,
      100000,
      10,
      'Проценты',
      ...years.map((year) => (year === firstYear ? 100 : 0)),
    ],
    [
      CAPEX_GROUP_OPTIONS[1]?.label ?? 'Здания и сооружения',
      'Пример актива — распределение в сумме',
      firstYear,
      50000,
      20,
      'Сумма',
      ...years.map((year) => (year === firstYear ? 50000 : 0)),
    ],
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    wb,
    buildSheet(headers, []),
    DATA_SHEET,
  );
  XLSX.utils.book_append_sheet(
    wb,
    buildSheet(headers, exampleRows),
    EXAMPLE_SHEET,
  );
  addHelpSheet(wb, years);
  return wb;
}

export interface CapexImportRow {
  asset: string;
  group: string;
  amount: number;
  life: number;
  commissioning_year: number;
  payment_mode: CapexPaymentMode;
  payments?: Record<string, number>;
  payment_percents?: Record<string, number>;
}

export interface CapexImportResult {
  rows: CapexImportRow[];
  errors: string[];
}

function resolveGroup(value: string): string | null {
  const normalized = normalizeText(value);
  if (!normalized) return null;
  const byLabel = CAPEX_GROUP_OPTIONS.find(
    (item) => normalizeText(item.label) === normalized,
  );
  if (byLabel) return byLabel.value;
  if (CAPEX_GROUP_OPTIONS.some((item) => item.value === normalized)) {
    return normalized;
  }
  const code = capexGroupCode(value.trim());
  if (CAPEX_GROUP_OPTIONS.some((item) => item.value === code)) return code;
  const codeNormalized = capexGroupCode(normalized);
  if (CAPEX_GROUP_OPTIONS.some((item) => item.value === codeNormalized)) {
    return codeNormalized;
  }
  return null;
}

function resolvePaymentMode(
  value: string,
): { mode: CapexPaymentMode; error?: string } {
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

export function parseCapexWorkbook(
  data: ArrayBuffer | Uint8Array,
  years: number[],
): CapexImportResult {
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
  const colAsset = findColumn([
    'актив',
    'asset',
    'наименование актива',
  ]);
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
  const colLife = findColumn([
    'срок, лет',
    'срок лет',
    'life',
    'срок полезного использования',
  ]);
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
  if (colLife < 0) missing.push('Срок, лет');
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

  const allowedGroups = CAPEX_GROUP_OPTIONS.map((item) => item.label).join(
    ', ',
  );
  const rows: CapexImportRow[] = [];
  const errors: string[] = [];

  for (let r = headerRowIndex + 1; r < matrix.length; r += 1) {
    const row = matrix[r] ?? [];
    if (!row.some((cell) => String(cell ?? '').trim() !== '')) continue;
    const excelRow = r + 1;

    const asset = String(row[colAsset] ?? '').trim();
    const groupRaw = String(row[colGroup] ?? '').trim();
    const group = resolveGroup(groupRaw);
    const amount = parseNumber(row[colAmount]);
    const lifeValue = parseNumber(row[colLife]);
    const commissioning = parseNumber(row[colCommissioning]);
    const modeValue = resolvePaymentMode(String(row[colMode] ?? ''));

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
    if (lifeValue === null || lifeValue <= 0) {
      errors.push(
        `Строка ${excelRow}: поле «Срок, лет» должно быть числом больше 0.`,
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
    if (
      group === null ||
      amount === null ||
      lifeValue === null ||
      commissioning === null
    ) {
      continue;
    }

    const importRow: CapexImportRow = {
      asset,
      group,
      amount: roundTo(amount),
      life: lifeValue,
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

export function capexExportFilename(
  projectName: string,
  date = new Date(),
): string {
  const safeName =
    projectName.replace(/[\\/:*?"<>|]+/g, '_').trim() || 'project';
  const stamp = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(
    2,
    '0',
  )}-${String(date.getDate()).padStart(2, '0')}`;
  return `CAPEX_${safeName}_${stamp}.xlsx`;
}
