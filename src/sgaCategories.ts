import type { SgaCategory } from './types';

export interface SgaCategoryInfo {
  key: SgaCategory;
  label: string;
  parent?: SgaCategory;
}

export const SGA_CATEGORIES: SgaCategoryInfo[] = [
  { key: 'taxes', label: 'Налоги и отчисления в бюджет' },
  { key: 'insurance', label: 'Страхование' },
  { key: 'rent', label: 'Расходы на аренду активов' },
  { key: 'security', label: 'Охранные услуги' },
  { key: 'communications', label: 'Услуги связи' },
  { key: 'corporate_events', label: 'Корпоративные мероприятия' },
  { key: 'business_travel', label: 'Командировочные расходы' },
  { key: 'representation', label: 'Представительские расходы' },
  {
    key: 'legal',
    label: 'Юридические, консультационные и информационные услуги',
  },
  { key: 'it', label: 'Расходы на ИТ' },
  { key: 'transportation', label: 'Услуги перевозки' },
  { key: 'catering', label: 'Услуги столовой и кейтеринг' },
  { key: 'materials', label: 'Материальные затраты' },
  { key: 'car_compensation', label: 'Компенсация за использование авто' },
  { key: 'vehicle_maintenance', label: 'Услуги обслуживания ТС' },
  { key: 'marketing', label: 'Маркетинговые услуги' },
  {
    key: 'marketing_design',
    label:
      'Дизайн и производство коммуникационных материалов, видео, сувениров, веб-ресурсы',
    parent: 'marketing',
  },
  {
    key: 'marketing_events',
    label: 'Выставки, конференции',
    parent: 'marketing',
  },
  {
    key: 'marketing_advertising',
    label: 'Расходы на рекламу',
    parent: 'marketing',
  },
  {
    key: 'marketing_other',
    label: 'Прочие расходы (маркетинг)',
    parent: 'marketing',
  },
  { key: 'commissions', label: 'Услуги комиссионеров' },
  { key: 'other_admin', label: 'Прочие управленческие расходы' },
];

export const SGA_TOP_CATEGORIES = SGA_CATEGORIES.filter(
  (category) => !category.parent,
);

export const SGA_MARKETING_CHILDREN = SGA_CATEGORIES.filter(
  (category) => category.parent === 'marketing',
);

export function sgaCategoryLabel(key: SgaCategory): string {
  return (
    SGA_CATEGORIES.find((category) => category.key === key)?.label ??
    'Прочие управленческие расходы'
  );
}

export function sgaCategoryKey(value: string | undefined): SgaCategory {
  const normalized = value?.trim().toLowerCase();
  if (!normalized) return 'other_admin';

  const byKey = SGA_CATEGORIES.find(
    (category) => category.key === normalized,
  );
  if (byKey) return byKey.key;

  const byLabel = SGA_CATEGORIES.find(
    (category) => category.label.toLowerCase() === normalized,
  );
  return byLabel?.key ?? 'other_admin';
}

const CATEGORY_HINTS: Array<[RegExp, string]> = [
  [/налог|бюджет/i, 'Налоги и отчисления в бюджет'],
  [/страх/i, 'Страхование'],
  [/аренд/i, 'Расходы на аренду активов'],
  [/охран/i, 'Охранные услуги'],
  [/связ|телеком/i, 'Услуги связи'],
  [/корпоратив|мероприят/i, 'Корпоративные мероприятия'],
  [/командиров/i, 'Командировочные расходы'],
  [/представительск/i, 'Представительские расходы'],
  [
    /юрид|консульт|информацион/i,
    'Юридические, консультационные и информационные услуги',
  ],
  [/\bit\b|ит-|ит |лиценз|software|computer/i, 'Расходы на ИТ'],
  [
    /выставк|конференц/i,
    'Выставки, конференции',
  ],
  [
    /реклам/i,
    'Расходы на рекламу',
  ],
  [
    /дизайн|видео|сувенир|веб-ресурс/i,
    'Дизайн и производство коммуникационных материалов, видео, сувениров, веб-ресурсы',
  ],
  [/маркет|marketing/i, 'Маркетинговые услуги'],
  [
    /перевозк|транспорт|логист|logistics|transport/i,
    'Услуги перевозки',
  ],
  [/столов|кейтеринг|catering/i, 'Услуги столовой и кейтеринг'],
  [/материальн|material/i, 'Материальные затраты'],
  [/компенсац.*авто|автомоб/i, 'Компенсация за использование авто'],
  [/обслуживан.*тс|автопарк/i, 'Услуги обслуживания ТС'],
  [/комиссион|commission/i, 'Услуги комиссионеров'],
];

export function inferSgaCategory(name: string): string {
  for (const [pattern, label] of CATEGORY_HINTS) {
    if (pattern.test(name)) return label;
  }
  return 'Прочие управленческие расходы';
}
