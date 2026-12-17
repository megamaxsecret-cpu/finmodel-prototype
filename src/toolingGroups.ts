export const TOOLING_GROUPS = [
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
] as const;

export const DEFAULT_TOOLING_GROUPS = [...TOOLING_GROUPS];

export function toolingGroupLabel(group?: string): string {
  const value = String(group ?? '').trim();
  if (!value || value === 'tooling') return 'Другое';
  const found = TOOLING_GROUPS.find(
    (item) => item.toLowerCase() === value.toLowerCase(),
  );
  return found ?? 'Другое';
}

export function isToolingGroup(group: string): boolean {
  return TOOLING_GROUPS.some(
    (item) => item.toLowerCase() === group.trim().toLowerCase(),
  );
}

export function nextToolingItemId(items: Array<{ id: string }>): string {
  const numbers = items
    .map((item) => /^T(\d+)$/.exec(item.id)?.[1])
    .filter((value): value is string => Boolean(value))
    .map(Number);
  const max = numbers.length > 0 ? Math.max(...numbers) : items.length;
  return `T${max + 1}`;
}
