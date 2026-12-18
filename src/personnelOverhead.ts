import type {
  PersonnelCategory,
  PersonnelOverheadConfig,
  PersonnelOverheadRowKey,
  PersonnelOverheadValues,
} from './types';

export type { PersonnelOverheadRowKey } from './types';

export const PERSONNEL_CATEGORIES: readonly PersonnelCategory[] = [
  'ОПР',
  'РПП',
  'РСС',
];

export const PERSONNEL_OVERHEAD_ROW_KEYS: readonly PersonnelOverheadRowKey[] = [
  'incentives',
  'vacation',
  'vacation_reserve',
  'non_worked',
  'other_accruals',
  'bonus_reserve',
  'social_override',
  'other',
];

export function emptyPersonnelOverheadValues(): PersonnelOverheadValues {
  return { 'ОПР': 0, 'РПП': 0, 'РСС': 0 };
}

/**
 * Accepts both the new per-category shape and legacy scalar values.
 * A legacy scalar used to be a per-employee amount for the SGA group, so it is
 * mapped to the РСС category.
 */
export function normalizePersonnelOverheadValues(
  value: unknown,
): PersonnelOverheadValues {
  if (typeof value === 'number') {
    return {
      'ОПР': 0,
      'РПП': 0,
      'РСС': Number.isFinite(value) ? value : 0,
    };
  }
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const read = (key: PersonnelCategory) => {
      const numeric = Number(record[key] ?? 0);
      return Number.isFinite(numeric) ? numeric : 0;
    };
    return { 'ОПР': read('ОПР'), 'РПП': read('РПП'), 'РСС': read('РСС') };
  }
  return emptyPersonnelOverheadValues();
}

export function normalizePersonnelOverhead(
  value: unknown,
): PersonnelOverheadConfig {
  const record =
    value && typeof value === 'object'
      ? (value as Record<string, unknown>)
      : {};
  const readString = (key: string) => {
    const raw = record[key];
    return typeof raw === 'string' && raw.trim() !== '' ? raw : undefined;
  };
  const legacyIndex = readString('index_indicator');
  const rawIndicators =
    record.index_indicators &&
    typeof record.index_indicators === 'object'
      ? (record.index_indicators as Record<string, unknown>)
      : {};
  const index_indicators = {} as Record<PersonnelOverheadRowKey, string>;
  for (const key of PERSONNEL_OVERHEAD_ROW_KEYS) {
    const raw = rawIndicators[key];
    index_indicators[key] =
      typeof raw === 'string' && raw.trim() !== ''
        ? raw
        : (legacyIndex ?? 'WAGE_INDEX');
  }
  return {
    incentives: normalizePersonnelOverheadValues(record.incentives),
    vacation: normalizePersonnelOverheadValues(record.vacation),
    vacation_reserve: normalizePersonnelOverheadValues(record.vacation_reserve),
    non_worked: normalizePersonnelOverheadValues(record.non_worked),
    other_accruals: normalizePersonnelOverheadValues(record.other_accruals),
    bonus_reserve: normalizePersonnelOverheadValues(record.bonus_reserve),
    social_override: normalizePersonnelOverheadValues(record.social_override),
    other: normalizePersonnelOverheadValues(record.other),
    index_indicators,
  };
}
