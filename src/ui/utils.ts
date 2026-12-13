import type { SampleProject } from '../types';

export function yearsOf(project: SampleProject): number[] {
  const out: number[] = [];
  for (let y = project.project.start_year; y <= project.project.end_year; y++) out.push(y);
  return out;
}

const nf = new Intl.NumberFormat('ru-RU', {
  maximumFractionDigits: 1,
  minimumFractionDigits: 1,
});

export function fmt(v: number): string {
  if (v === 0 || Object.is(v, -0)) return '0,0';
  return nf.format(v);
}
