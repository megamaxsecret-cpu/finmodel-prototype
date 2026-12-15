/** Сколько фактических денежных единиц содержит одна единица проекта. */
export function projectUnitScale(unit: string | undefined): number {
  const value = (unit ?? '').trim().toLowerCase();
  if (value === 'thousand' || value === 'тыс' || value === 'тыс.') {
    return 1000;
  }
  if (value === 'million' || value === 'млн' || value === 'млн.') {
    return 1_000_000;
  }
  return 1;
}
