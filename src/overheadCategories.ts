import type { OverheadCategory } from './types';

export interface OverheadCategoryInfo {
  key: OverheadCategory;
  label: string;
}

export const OVERHEAD_CATEGORIES: OverheadCategoryInfo[] = [
  { key: 'materials', label: 'Материалы' },
  { key: 'energy', label: 'Энергоресурсы' },
  {
    key: 'repair',
    label: 'Ремонт и обслуживание зданий, оборудования',
  },
  { key: 'tools', label: 'Инструмент и оснастка' },
  { key: 'labor_protection', label: 'Охрана труда' },
  { key: 'transport', label: 'Транспортные расходы' },
  { key: 'rent', label: 'Аренда' },
  { key: 'defects', label: 'Брак' },
  { key: 'warranty', label: 'Гарантийный ремонт, рекламации' },
  { key: 'insurance', label: 'Страхование' },
  { key: 'laboratories', label: 'Лаборатории и качество' },
  {
    key: 'it',
    label: 'Поддержка ИТ-инфраструктуры, лицензии ПО',
  },
  { key: 'waste', label: 'Вывоз отходов' },
  { key: 'cleaning', label: 'Клининговые услуги' },
  { key: 'security', label: 'Услуги по охране' },
  { key: 'other', label: 'Прочие' },
];

export function overheadCategoryLabel(key: OverheadCategory): string {
  return (
    OVERHEAD_CATEGORIES.find((category) => category.key === key)?.label ??
    'Прочие'
  );
}

export function overheadCategoryKey(value: string | undefined): OverheadCategory {
  const normalized = value?.trim().toLowerCase();
  if (!normalized) return 'other';

  const byKey = OVERHEAD_CATEGORIES.find(
    (category) => category.key === normalized,
  );
  if (byKey) return byKey.key;

  const byLabel = OVERHEAD_CATEGORIES.find(
    (category) => category.label.toLowerCase() === normalized,
  );
  return byLabel?.key ?? 'other';
}

const CATEGORY_HINTS: Array<[RegExp, string]> = [
  [/аренд/i, 'Аренда'],
  [/качеств|лаборатор/i, 'Лаборатории и качество'],
  [/энерг|электро/i, 'Энергоресурсы'],
  [/ремонт|обслуж/i, 'Ремонт и обслуживание зданий, оборудования'],
  [/транспорт|логист/i, 'Транспортные расходы'],
  [/страх/i, 'Страхование'],
  [/брак|дефект/i, 'Брак'],
  [/гарант/i, 'Гарантийный ремонт, рекламации'],
  [/охрана труда|спецодежд/i, 'Охрана труда'],
  [/инструмент|оснастк/i, 'Инструмент и оснастка'],
  [/ит-|лиценз|software/i, 'Поддержка ИТ-инфраструктуры, лицензии ПО'],
  [/отход/i, 'Вывоз отходов'],
  [/клининг|уборк/i, 'Клининговые услуги'],
  [/охран/i, 'Услуги по охране'],
  [/материал/i, 'Материалы'],
];

export function inferOverheadCategory(name: string): string {
  for (const [pattern, label] of CATEGORY_HINTS) {
    if (pattern.test(name)) return label;
  }
  return 'Прочие';
}
