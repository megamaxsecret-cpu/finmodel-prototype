import * as XLSX from 'xlsx';
import type { PayrollRole, PersonnelCategory } from './types';

export type PersonnelGroupId = 'direct' | 'indirect' | 'sga';

export interface PersonnelPayroll {
  direct: PayrollRole[];
  indirect: PayrollRole[];
  sga: PayrollRole[];
}

export const PERSONNEL_GROUP_LABELS: Record<
  PersonnelGroupId,
  { short: string; full: string }
> = {
  direct: { short: 'Прямые', full: 'Прямые' },
  indirect: { short: 'ПНР', full: 'Производственные накладные' },
  sga: { short: 'КиАР', full: 'Коммерческие и административные' },
};

export const PERSONNEL_TEMPLATE_FILENAME = 'Персонал_шаблон_импорта.xlsx';

const DATA_SHEET = 'Персонал';
const EXAMPLE_SHEET = 'Пример';
const HELP_SHEET = 'Подсказка';

const BASE_HEADERS = [
  'Группа',
  'Категория персонала',
  'Роль',
  'Смена',
  'Оклад/мес',
  'Соц. взносы, %',
  'Распределение, %',
];

const GROUP_ORDER: PersonnelGroupId[] = ['direct', 'indirect', 'sga'];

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

function defaultCategoryForGroup(group: PersonnelGroupId): PersonnelCategory {
  if (group === 'direct') return 'ОПР';
  if (group === 'indirect') return 'РПП';
  return 'РСС';
}

function resolveGroup(value: string): PersonnelGroupId | null {
  const normalized = normalizeText(value);
  if (!normalized) return null;
  if (normalized === 'прямые' || normalized === 'direct') return 'direct';
  if (
    normalized === 'пнр' ||
    normalized === 'производственные накладные' ||
    normalized === 'indirect'
  ) {
    return 'indirect';
  }
  if (
    normalized === 'киар' ||
    normalized === 'коммерческие и административные' ||
    normalized === 'sga'
  ) {
    return 'sga';
  }
  return null;
}

function resolveCategory(value: string): PersonnelCategory | null {
  const normalized = normalizeText(value);
  if (normalized === 'опр') return 'ОПР';
  if (normalized === 'рпп') return 'РПП';
  if (normalized === 'рсс') return 'РСС';
  return null;
}

function addHelpSheet(wb: XLSX.WorkBook, years: number[]): void {
  const yearRange =
    years.length > 0 ? `${years[0]}–${years[years.length - 1]}` : '—';
  const rows: Array<Array<string>> = [
    ['Персонал — инструкция по импорту'],
    [],
    [
      'Лист для заполнения',
      `«${DATA_SHEET}». Первая строка — заголовки, их менять не нужно.`,
    ],
    [
      'Группа',
      'Прямые, ПНР, КиАР (также допустимы полные названия: Производственные накладные, Коммерческие и административные).',
    ],
    ['Категория персонала', 'ОПР, РПП или РСС.'],
    ['Смена', '1, 2 или 3. Если оставить пустым — 1.'],
    ['Оклад/мес', 'Оклад в месяц, тыс. руб., число не меньше 0.'],
    ['Соц. взносы, %', 'Ставка страховых взносов, число от 0 до 100.'],
    ['Распределение, %', 'Доля роли, относимая на проект, число от 0 до 100.'],
    ['Годовые колонки', yearRange],
    [],
    ['Правила заполнения'],
    ['Роль', 'Название роли (обязательно).'],
    [
      'Годовые колонки',
      'Численность сотрудников по годам, число не меньше 0. Пустая ячейка означает 0.',
    ],
    [
      'Пример',
      'Лист «Пример» не импортируется — он показывает заполнение для трёх групп персонала.',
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
    { wch: 14 },
    { wch: 18 },
    { wch: 30 },
    { wch: 10 },
    { wch: 12 },
    { wch: 16 },
    { wch: 18 },
    ...headers.slice(BASE_HEADERS.length).map(() => ({ wch: 10 })),
  ];
  return ws;
}

export function buildPersonnelExportWorkbook(
  payroll: PersonnelPayroll,
  years: number[],
): XLSX.WorkBook {
  const headers = [...BASE_HEADERS, ...years.map(String)];
  const rows: Array<Array<string | number>> = [];
  for (const group of GROUP_ORDER) {
    for (const role of payroll[group] ?? []) {
      rows.push([
        PERSONNEL_GROUP_LABELS[group].short,
        role.personnel_category ?? defaultCategoryForGroup(group),
        role.role,
        role.shift ?? 1,
        role.monthly_salary,
        role.social_pct,
        role.allocation_pct ?? 100,
        ...years.map((_, index) => role.headcount[index] ?? 0),
      ]);
    }
  }
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, buildSheet(headers, rows), DATA_SHEET);
  addHelpSheet(wb, years);
  return wb;
}

export function buildPersonnelTemplateWorkbook(
  years: number[],
): XLSX.WorkBook {
  const headers = [...BASE_HEADERS, ...years.map(String)];
  const headcountSeries = (base: number) =>
    years.map((_, index) => (index === 0 ? base : base + Math.min(index, 2)));
  const exampleRows: Array<Array<string | number>> = [
    [
      PERSONNEL_GROUP_LABELS.direct.short,
      'ОПР',
      'Пример: оператор',
      1,
      80,
      30,
      100,
      ...headcountSeries(10),
    ],
    [
      PERSONNEL_GROUP_LABELS.indirect.short,
      'РПП',
      'Пример: вспомогательный персонал',
      1,
      90,
      30,
      100,
      ...headcountSeries(4),
    ],
    [
      PERSONNEL_GROUP_LABELS.sga.short,
      'РСС',
      'Пример: административный персонал',
      1,
      110,
      30,
      100,
      ...headcountSeries(3),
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

export interface PersonnelImportRow {
  group: PersonnelGroupId;
  role: string;
  personnel_category: PersonnelCategory;
  shift: 1 | 2 | 3;
  headcount: number[];
  monthly_salary: number;
  social_pct: number;
  allocation_pct: number;
}

export interface PersonnelImportResult {
  rows: PersonnelImportRow[];
  errors: string[];
}

export function parsePersonnelWorkbook(
  data: ArrayBuffer | Uint8Array,
  years: number[],
): PersonnelImportResult {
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
  const colCategory = findColumn([
    'категория персонала',
    'категория',
    'personnel_category',
    'category',
  ]);
  const colRole = findColumn(['роль', 'role', 'должность']);
  const colShift = findColumn(['смена', 'shift']);
  const colSalary = findColumn([
    'оклад/мес',
    'оклад',
    'оклад в месяц',
    'monthly_salary',
    'salary',
  ]);
  const colSocial = findColumn(
    [
      'соц. взносы, %',
      'соц взносы, %',
      'соц. взносы',
      'соц взносы',
      'social_pct',
    ],
    ['соц. взносы', 'соц взносы', 'соц.взносы'],
  );
  const colAllocation = findColumn(
    [
      'распределение, %',
      'распределение',
      'allocation_pct',
      'распределение на проект, %',
    ],
    ['распределение'],
  );

  const missing: string[] = [];
  if (colGroup < 0) missing.push('Группа');
  if (colCategory < 0) missing.push('Категория персонала');
  if (colRole < 0) missing.push('Роль');
  if (colShift < 0) missing.push('Смена');
  if (colSalary < 0) missing.push('Оклад/мес');
  if (colSocial < 0) missing.push('Соц. взносы, %');
  if (colAllocation < 0) missing.push('Распределение, %');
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

  const yearColumns = new Map<number, number>();
  headerRow.forEach((header, index) => {
    const match = /^\d{4}$/.exec(header.trim());
    if (!match) return;
    const year = Number(match[0]);
    if (years.includes(year) && !yearColumns.has(year)) {
      yearColumns.set(year, index);
    }
  });
  if (yearColumns.size === 0) {
    const yearRange =
      years.length > 0 ? `${years[0]}–${years[years.length - 1]}` : '—';
    return {
      rows: [],
      errors: [
        `В файле не найдены годовые колонки (${yearRange}). Скачайте шаблон и заполните его.`,
      ],
    };
  }

  const rows: PersonnelImportRow[] = [];
  const errors: string[] = [];

  for (let r = headerRowIndex + 1; r < matrix.length; r += 1) {
    const row = matrix[r] ?? [];
    if (!row.some((cell) => String(cell ?? '').trim() !== '')) continue;
    const excelRow = r + 1;

    const role = String(row[colRole] ?? '').trim();
    const groupRaw = String(row[colGroup] ?? '').trim();
    const group = resolveGroup(groupRaw);
    const categoryRaw = String(row[colCategory] ?? '').trim();
    const category = resolveCategory(categoryRaw);
    const shiftRaw = row[colShift];
    const shiftIsBlank =
      shiftRaw === '' || shiftRaw === null || shiftRaw === undefined;
    const shiftValue = shiftIsBlank ? 1 : parseNumber(shiftRaw);
    const salary = parseNumber(row[colSalary]);
    const social = parseNumber(row[colSocial]);
    const allocation = parseNumber(row[colAllocation]);

    let hasRowError = false;
    if (!role) {
      errors.push(`Строка ${excelRow}: не заполнено поле «Роль».`);
      hasRowError = true;
    }
    if (!group) {
      errors.push(
        `Строка ${excelRow}: неверная группа «${groupRaw}». Допустимо: Прямые, ПНР, КиАР (или полные названия групп).`,
      );
      hasRowError = true;
    }
    if (!category) {
      errors.push(
        `Строка ${excelRow}: неверная категория «${categoryRaw}». Допустимо: ОПР, РПП, РСС.`,
      );
      hasRowError = true;
    }
    if (
      shiftValue === null ||
      !Number.isInteger(shiftValue) ||
      (shiftValue !== 1 && shiftValue !== 2 && shiftValue !== 3)
    ) {
      errors.push(
        `Строка ${excelRow}: поле «Смена» должно быть числом 1, 2 или 3.`,
      );
      hasRowError = true;
    }
    if (salary === null || salary < 0) {
      errors.push(
        `Строка ${excelRow}: поле «Оклад/мес» должно быть числом не меньше 0.`,
      );
      hasRowError = true;
    }
    if (social === null || social < 0 || social > 100) {
      errors.push(
        `Строка ${excelRow}: поле «Соц. взносы, %» должно быть числом от 0 до 100.`,
      );
      hasRowError = true;
    }
    if (allocation === null || allocation < 0 || allocation > 100) {
      errors.push(
        `Строка ${excelRow}: поле «Распределение, %» должно быть числом от 0 до 100.`,
      );
      hasRowError = true;
    }

    const headcount = years.map((year) => {
      const columnIndex = yearColumns.get(year);
      if (columnIndex === undefined) return 0;
      const raw = row[columnIndex];
      if (raw === '' || raw === null || raw === undefined) return 0;
      const parsed = parseNumber(raw);
      if (parsed === null || parsed < 0) {
        errors.push(
          `Строка ${excelRow}: значение за ${year} год должно быть числом не меньше 0.`,
        );
        hasRowError = true;
        return 0;
      }
      return roundTo(parsed);
    });

    if (hasRowError) continue;
    if (
      !group ||
      !category ||
      shiftValue === null ||
      salary === null ||
      social === null ||
      allocation === null
    ) {
      continue;
    }

    rows.push({
      group,
      role,
      personnel_category: category,
      shift: shiftValue as 1 | 2 | 3,
      headcount,
      monthly_salary: roundTo(salary),
      social_pct: roundTo(social),
      allocation_pct: roundTo(allocation),
    });
  }

  if (errors.length > 0) return { rows: [], errors };
  if (rows.length === 0) {
    return {
      rows: [],
      errors: [
        'В файле нет строк для импорта. Заполните лист «Персонал» и повторите загрузку.',
      ],
    };
  }
  return { rows, errors: [] };
}

export function personnelExportFilename(
  projectName: string,
  date = new Date(),
): string {
  const safeName =
    projectName.replace(/[\\/:*?"<>|]+/g, '_').trim() || 'project';
  const stamp = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(
    2,
    '0',
  )}-${String(date.getDate()).padStart(2, '0')}`;
  return `Персонал_${safeName}_${stamp}.xlsx`;
}
