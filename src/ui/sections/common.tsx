import type { ReactNode } from 'react';
import type { EngineResult, SampleProject } from '../../types';
import { fmt } from '../utils';
import { SectionIcon } from './SectionIcon';

export interface SectionProps {
  project: SampleProject;
  update: (fn: (p: SampleProject) => void) => void;
  result?: EngineResult;
  customers?: string[];
}

export function SectionShell({
  title,
  hint,
  action,
  children,
}: {
  title: string;
  hint?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="input-section">
      <div className="section-head">
        <div className="section-head-main">
          <SectionIcon title={title} />
          <div className="section-head-text">
            <h3>{title}</h3>
            {hint && <p className="muted small">{hint}</p>}
          </div>
        </div>
        {action && <div className="section-head-action">{action}</div>}
      </div>
      {children}
    </section>
  );
}

export function ReadOnlyTable({
  headers,
  rows,
  formats,
}: {
  headers: string[];
  rows: (string | number)[][];
  formats?: ('number' | 'integer')[];
}) {
  return (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            {headers.map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i}>
              {row.map((cell, j) => {
                const format = formats?.[j] ?? 'number';
                const display =
                  typeof cell === 'number'
                    ? format === 'integer'
                      ? String(Math.round(cell))
                      : fmt(cell)
                    : cell;
                return (
                  <td
                    key={j}
                    className={typeof cell === 'number' && cell < 0 ? 'neg' : ''}
                  >
                    {display}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function FieldList({
  items,
}: {
  items: { label: string; value: ReactNode }[];
}) {
  return (
    <div className="field-list">
      {items.map((item) => (
        <div className="field" key={item.label}>
          <div className="field-label">{item.label}</div>
          <div className="field-value">{item.value}</div>
        </div>
      ))}
    </div>
  );
}
