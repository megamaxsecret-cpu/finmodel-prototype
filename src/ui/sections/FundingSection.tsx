import { useRef, useState } from 'react';
import type { FundingRow, FundingSourceId } from '../../types';
import {
  FUNDING_SOURCES,
  computeFundingRowPayments,
  ensureDebtRowTerms,
  fundingSourceDef,
  syncFundingLegacy,
} from '../../fundingSources';
import { SectionShell, type SectionProps } from './common';
import {
  FundingSourceModal,
  NumberDraft,
  type FundingModalState,
} from './FundingSourceModal';
import { fmt, yearsOf } from '../utils';

function roundTo(value: number, digits = 4): number {
  const factor = 10 ** digits;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

function parseAmount(raw: string): number | null {
  const cleaned = raw
    .replace(/\u00A0/g, '')
    .replace(/\s/g, '')
    .replace(',', '.');
  if (!cleaned) return 0;
  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) return null;
  const value = Number(cleaned);
  return Number.isFinite(value) ? value : null;
}

const shortFormatter = new Intl.NumberFormat('ru-RU', {
  maximumFractionDigits: 2,
});

function fmtShort(value: number): string {
  if (!value) return '0';
  return shortFormatter
    .format(value)
    .replace(/\u00A0/g, ' ')
    .replace(/\u202F/g, ' ');
}

function yearsWord(count: number): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return 'год';
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
    return 'года';
  }
  return 'лет';
}

function newFundingId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? `funding-${crypto.randomUUID()}`
    : `funding-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function SourceIcon({ source }: { source: FundingSourceId }) {
  const common = {
    width: 20,
    height: 20,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
  };
  switch (source) {
    case 'bank_credit':
      return (
        <svg {...common}>
          <path d="M3 10h18" />
          <path d="M5 10v7M9.5 10v7M14.5 10v7M19 10v7" />
          <path d="M3 19h18" />
          <path d="M12 4l9 6H3l9-6z" />
        </svg>
      );
    case 'intragroup_loan':
      return (
        <svg {...common}>
          <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
          <path d="M16 3.13a4 4 0 0 1 0 7.75" />
        </svg>
      );
    case 'frp_loan':
      return (
        <svg {...common}>
          <path d="M3 21h18" />
          <path d="M5 21V9l7-5 7 5v12" />
          <path d="M9 21v-6h6v6" />
          <path d="M9 11h.01M15 11h.01" />
        </svg>
      );
    case 'equity':
      return (
        <svg {...common}>
          <path d="M20 12V8H6a2 2 0 0 1 0-4h12v4" />
          <path d="M4 6v12a2 2 0 0 0 2 2h14v-4" />
          <path d="M18 12a2 2 0 0 0 0 4h4v-4z" />
        </svg>
      );
    default:
      return (
        <svg {...common}>
          <rect x="3" y="8" width="18" height="4" rx="1" />
          <path d="M12 8v13M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" />
          <path d="M7.5 8a2.5 2.5 0 0 1 0-5C11 3 12 8 12 8s1-5 4.5-5a2.5 2.5 0 0 1 0 5" />
        </svg>
      );
  }
}

function ScheduleCell({
  value,
  manual,
  onCommit,
}: {
  value: number;
  manual: boolean;
  onCommit: (value: number) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const cancelRef = useRef(false);

  const commit = () => {
    const parsed = parseAmount(draft);
    if (parsed !== null) {
      const next = roundTo(Math.max(0, parsed));
      if (Math.abs(next - roundTo(value)) > 1e-9) onCommit(next);
    }
    setEditing(false);
  };

  if (!editing) {
    return (
      <button
        type="button"
        className={`funding-cell-value${manual ? ' is-manual' : ''}`}
        title="Нажмите, чтобы изменить сумму вручную"
        onClick={() => {
          cancelRef.current = false;
          setDraft(value ? String(roundTo(value)) : '');
          setEditing(true);
        }}
      >
        {fmt(value)}
      </button>
    );
  }

  return (
    <input
      className="funding-cell-input"
      autoFocus
      inputMode="decimal"
      value={draft}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={() => {
        if (cancelRef.current) {
          cancelRef.current = false;
          setEditing(false);
          return;
        }
        commit();
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.currentTarget.blur();
        } else if (event.key === 'Escape') {
          cancelRef.current = true;
          event.currentTarget.blur();
        }
      }}
    />
  );
}

export function FundingSection({ project, update }: SectionProps) {
  const years = yearsOf(project);
  const funding = project.funding;
  const rows = funding.rows ?? [];
  const [modal, setModal] = useState<FundingModalState | null>(null);

  const openCreate = () => {
    const used = new Set(rows.map((row) => row.source));
    const source =
      FUNDING_SOURCES.find((item) => !used.has(item.id))?.id ?? 'bank_credit';
    const newRow: FundingRow = {
      id: newFundingId(),
      source,
      rate_pct: 0,
      amounts: {},
    };
    ensureDebtRowTerms(newRow, years);
    setModal({ mode: 'create', row: structuredClone(newRow) });
  };

  const openEdit = (row: FundingRow) => {
    setModal({ mode: 'edit', row: structuredClone(row) });
  };

  const saveSource = (row: FundingRow) => {
    update((nextProject) => {
      const target = nextProject.funding;
      target.rows = target.rows ?? [];
      target.equity = target.equity ?? [];
      target.debt = target.debt ?? [];
      target.grants = target.grants ?? [];
      const projectYears = yearsOf(nextProject);
      const nextRow = structuredClone(row);
      const def = fundingSourceDef(nextRow.source);
      if (def.kind === 'grant') nextRow.repayable = Boolean(nextRow.repayable);
      else delete nextRow.repayable;
      if (def.kind === 'debt') {
        nextRow.principal_term_years = Math.max(
          1,
          Math.round(Number(nextRow.principal_term_years) || 1),
        );
        nextRow.interest_term_years = Math.max(
          1,
          Math.round(Number(nextRow.interest_term_years) || 1),
        );
        ensureDebtRowTerms(nextRow, projectYears);
      } else {
        delete nextRow.repayment_schedule;
        delete nextRow.manual_principal;
        delete nextRow.manual_interest;
        delete nextRow.principal_start;
        delete nextRow.principal_term_years;
        delete nextRow.interest_start;
        delete nextRow.interest_term_years;
      }
      const index = target.rows.findIndex((item) => item.id === nextRow.id);
      if (index >= 0) target.rows[index] = nextRow;
      else target.rows.push(nextRow);
      syncFundingLegacy(target, projectYears);
    });
    setModal(null);
  };

  const updateRate = (rowId: string, value: number) => {
    update((nextProject) => {
      const target = nextProject.funding;
      target.rows = target.rows ?? [];
      target.equity = target.equity ?? [];
      target.debt = target.debt ?? [];
      target.grants = target.grants ?? [];
      const row = target.rows.find((item) => item.id === rowId);
      if (!row) return;
      row.rate_pct = Math.max(0, value);
      delete row.manual_interest;
      syncFundingLegacy(target, yearsOf(nextProject));
    });
  };

  const updateTerms = (
    rowId: string,
    field:
      | 'principal_start'
      | 'principal_term_years'
      | 'interest_start'
      | 'interest_term_years',
    value: string,
  ) => {
    update((nextProject) => {
      const target = nextProject.funding;
      target.rows = target.rows ?? [];
      const row = target.rows.find((item) => item.id === rowId);
      if (!row) return;
      if (field === 'principal_start' || field === 'interest_start') {
        row[field] = value || undefined;
      } else {
        row[field] = Math.max(1, Math.round(Number(value) || 1));
      }
      const projectYears = yearsOf(nextProject);
      if (field === 'principal_start' || field === 'principal_term_years') {
        delete row.manual_principal;
      } else {
        delete row.manual_interest;
      }
      ensureDebtRowTerms(row, projectYears);
      syncFundingLegacy(target, projectYears);
    });
  };

  const editManual = (
    rowId: string,
    kind: 'principal' | 'interest',
    year: number,
    value: number,
    currentValues: number[],
  ) => {
    update((nextProject) => {
      const target = nextProject.funding;
      target.rows = target.rows ?? [];
      const row = target.rows.find((item) => item.id === rowId);
      if (!row) return;
      const projectYears = yearsOf(nextProject);
      const index = projectYears.indexOf(year);
      if (index < 0) return;
      const nextValue = roundTo(Math.max(0, value));
      if (Math.abs(nextValue - roundTo(currentValues[index] ?? 0)) <= 1e-9) {
        return;
      }
      const snapshot: Record<string, number> = {};
      for (let i = 0; i < projectYears.length; i += 1) {
        snapshot[String(projectYears[i])] = roundTo(currentValues[i] ?? 0);
      }
      snapshot[String(year)] = nextValue;
      if (kind === 'principal') row.manual_principal = snapshot;
      else row.manual_interest = snapshot;
      syncFundingLegacy(target, projectYears);
    });
  };

  const resetManual = (rowId: string, kind: 'principal' | 'interest') => {
    update((nextProject) => {
      const target = nextProject.funding;
      target.rows = target.rows ?? [];
      const row = target.rows.find((item) => item.id === rowId);
      if (!row) return;
      if (kind === 'principal') delete row.manual_principal;
      else delete row.manual_interest;
      const projectYears = yearsOf(nextProject);
      ensureDebtRowTerms(row, projectYears);
      syncFundingLegacy(target, projectYears);
    });
  };

  const removeRow = (rowId: string) => {
    update((nextProject) => {
      const target = nextProject.funding;
      target.rows = (target.rows ?? []).filter((row) => row.id !== rowId);
      syncFundingLegacy(target, yearsOf(nextProject));
    });
  };

  const sourceTotals = new Map<FundingSourceId, number>();
  for (const row of rows) {
    sourceTotals.set(row.source, (sourceTotals.get(row.source) ?? 0) + 1);
  }
  const sourceSeen = new Map<FundingSourceId, number>();
  const groups = rows.map((row) => {
    const def = fundingSourceDef(row.source);
    const ordinal = (sourceSeen.get(row.source) ?? 0) + 1;
    sourceSeen.set(row.source, ordinal);
    const label =
      (sourceTotals.get(row.source) ?? 0) > 1
        ? `${def.label} ${ordinal}`
        : def.label;
    const drawdown = years.map((year) =>
      Number(row.amounts[String(year)] ?? 0),
    );
    const zero = years.map(() => 0);
    const isDebt = def.kind === 'debt';
    const payment = isDebt
      ? computeFundingRowPayments(row, years)
      : { principal: zero, interest: zero };
    return { row, def, label, isDebt, drawdown, ...payment };
  });
  const debtGroups = groups.filter((item) => item.isDebt);
  const totalIssuance = years.map((_, index) =>
    debtGroups.reduce((sum, item) => sum + item.drawdown[index], 0),
  );
  const totalPrincipal = years.map((_, index) =>
    debtGroups.reduce((sum, item) => sum + item.principal[index], 0),
  );
  const totalInterest = years.map((_, index) =>
    debtGroups.reduce((sum, item) => sum + item.interest[index], 0),
  );
  const totalPayments = years.map(
    (_, index) => totalPrincipal[index] + totalInterest[index],
  );
  const totalDebtIssuanceValue = totalIssuance.reduce(
    (sum, value) => sum + value,
    0,
  );
  const totalDebtPaymentsValue = totalPayments.reduce(
    (sum, value) => sum + value,
    0,
  );

  return (
    <SectionShell
      title="Источники финансирования"
      hint="Каждый источник — отдельный блок с параметрами, условиями погашения и графиком платежей. Единицы — тыс. руб."
      action={
        <button
          type="button"
          className="funding-primary-btn"
          onClick={openCreate}
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M12 5v14M5 12h14" />
          </svg>
          Добавить источник
        </button>
      }
    >
      {groups.length > 0 && (
        <>
          <div className="funding-stats-row">
            <div className="funding-stat">
              <span>Всего источников</span>
              <strong>{rows.length}</strong>
            </div>
            <div className="funding-stat">
              <span>Привлечено долговыми источниками</span>
              <strong>{fmt(totalDebtIssuanceValue)}</strong>
            </div>
            <div className="funding-stat">
              <span>Всего выплат по займам и кредитам</span>
              <strong>{fmt(totalDebtPaymentsValue)}</strong>
            </div>
          </div>

          <div className="funding-list-head">
            Активные источники
            <span className="funding-count-pill">{rows.length}</span>
          </div>

          {groups.map((item) => {
            const { row, label, isDebt, drawdown, principal, interest } = item;
            const manualPrincipal =
              isDebt && row.manual_principal !== undefined;
            const manualInterest = isDebt && row.manual_interest !== undefined;
            const totalDrawdown = drawdown.reduce((sum, value) => sum + value, 0);
            const totalPrincipalRow = principal.reduce(
              (sum, value) => sum + value,
              0,
            );
            const totalInterestRow = interest.reduce(
              (sum, value) => sum + value,
              0,
            );
            return (
              <section className="funding-card" key={row.id}>
                <div className="funding-card-head">
                  <div className="funding-card-id">
                    <div
                      className={`funding-card-icon${isDebt ? '' : ' neutral'}`}
                    >
                      <SourceIcon source={row.source} />
                    </div>
                    <div className="funding-card-info">
                      <div className="funding-card-title-row">
                        <span className="funding-card-title">{label}</span>
                      </div>
                      {row.description && (
                        <div className="funding-card-desc">
                          {row.description}
                        </div>
                      )}
                      <div className="funding-inline-controls">
                        <label className="funding-inline-field">
                          <span>Ставка</span>
                          <NumberDraft
                            value={Number(row.rate_pct) || 0}
                            onChange={(value) => updateRate(row.id, value)}
                            className="funding-inline-input funding-inline-rate"
                            ariaLabel={`Ставка, % — ${label}`}
                          />
                          <span>%</span>
                        </label>
                        {!isDebt && (
                          <span className="funding-badge funding-badge-note">
                            справочно
                          </span>
                        )}
                        {isDebt && (
                          <>
                            <label className="funding-inline-field">
                              <span>Тело с</span>
                              <input
                                type="date"
                                className="funding-inline-input funding-inline-date"
                                value={row.principal_start ?? ''}
                                aria-label={`Дата начала погашения тела — ${label}`}
                                onChange={(event) =>
                                  updateTerms(
                                    row.id,
                                    'principal_start',
                                    event.target.value,
                                  )
                                }
                              />
                              <span>на</span>
                              <NumberDraft
                                value={row.principal_term_years ?? 1}
                                min={1}
                                digits={0}
                                onChange={(value) =>
                                  updateTerms(
                                    row.id,
                                    'principal_term_years',
                                    String(Math.max(1, Math.round(value))),
                                  )
                                }
                                className="funding-inline-input funding-inline-term"
                                ariaLabel={`Срок погашения тела, лет — ${label}`}
                                stepper
                              />
                              <span>
                                {yearsWord(
                                  Math.max(
                                    1,
                                    Math.round(
                                      Number(row.principal_term_years) || 1,
                                    ),
                                  ),
                                )}
                              </span>
                            </label>
                            <label className="funding-inline-field">
                              <span>Проценты с</span>
                              <input
                                type="date"
                                className="funding-inline-input funding-inline-date"
                                value={row.interest_start ?? ''}
                                aria-label={`Дата начала выплаты процентов — ${label}`}
                                onChange={(event) =>
                                  updateTerms(
                                    row.id,
                                    'interest_start',
                                    event.target.value,
                                  )
                                }
                              />
                              <span>на</span>
                              <NumberDraft
                                value={row.interest_term_years ?? 1}
                                min={1}
                                digits={0}
                                onChange={(value) =>
                                  updateTerms(
                                    row.id,
                                    'interest_term_years',
                                    String(Math.max(1, Math.round(value))),
                                  )
                                }
                                className="funding-inline-input funding-inline-term"
                                ariaLabel={`Срок выплаты процентов, лет — ${label}`}
                                stepper
                              />
                              <span>
                                {yearsWord(
                                  Math.max(
                                    1,
                                    Math.round(
                                      Number(row.interest_term_years) || 1,
                                    ),
                                  ),
                                )}
                              </span>
                            </label>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="funding-card-actions">
                    <button
                      type="button"
                      className="funding-card-edit-btn"
                      onClick={() => openEdit(row)}
                    >
                      <svg
                        width="14"
                        height="14"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.9"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <path d="M12 20h9" />
                        <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z" />
                      </svg>
                      Редактировать
                    </button>
                    <button
                      type="button"
                      className="funding-card-delete-btn"
                      title="Удалить источник"
                      aria-label={`Удалить источник — ${label}`}
                      onClick={() => removeRow(row.id)}
                    >
                      <svg
                        width="15"
                        height="15"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.9"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <polyline points="3 6 5 6 21 6" />
                        <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                        <path d="M10 11v6M14 11v6" />
                        <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
                      </svg>
                    </button>
                  </div>
                </div>

                <div className="funding-card-table-wrap">
                  <table className="funding-card-table">
                    <thead>
                      <tr>
                        <th>Показатель</th>
                        {years.map((year) => (
                          <th key={year}>{year}</th>
                        ))}
                        <th>Итого</th>
                      </tr>
                    </thead>
                    <tbody>
                      {isDebt ? (
                        <>
                          <tr>
                            <td>
                              <span className="funding-row-label funding-row-label-issue">
                                <span className="funding-row-arrow">↳</span>
                                Выдача кредита или займа
                              </span>
                            </td>
                            {years.map((year, index) => (
                              <td key={year}>
                                <button
                                  type="button"
                                  className={`funding-value-chip${
                                    drawdown[index] ? '' : ' is-zero'
                                  }`}
                                  title="Редактировать источник"
                                  aria-label={`Редактировать источник — ${year}`}
                                  onClick={() => openEdit(row)}
                                >
                                  {fmtShort(drawdown[index])}
                                </button>
                              </td>
                            ))}
                            <td className="funding-card-total">
                              {fmt(totalDrawdown)}
                            </td>
                          </tr>
                          <tr>
                            <td>
                              <div className="funding-row-label-wrap">
                                <span className="funding-row-label">
                                  <span className="funding-row-arrow">↳</span>
                                  Выплата тела
                                </span>
                                {manualPrincipal && (
                                  <span className="funding-manual-tools">
                                    <span className="funding-manual-badge">
                                      ручной график
                                    </span>
                                    <button
                                      type="button"
                                      className="funding-reset-btn"
                                      onClick={() =>
                                        resetManual(row.id, 'principal')
                                      }
                                    >
                                      вернуть расчёт
                                    </button>
                                  </span>
                                )}
                              </div>
                            </td>
                            {principal.map((value, index) => (
                              <td
                                key={years[index]}
                                className={
                                  manualPrincipal ? 'is-manual' : undefined
                                }
                              >
                                <ScheduleCell
                                  value={value}
                                  manual={manualPrincipal}
                                  onCommit={(next) =>
                                    editManual(
                                      row.id,
                                      'principal',
                                      years[index],
                                      next,
                                      principal,
                                    )
                                  }
                                />
                              </td>
                            ))}
                            <td className="funding-card-total">
                              {fmt(totalPrincipalRow)}
                            </td>
                          </tr>
                          <tr>
                            <td>
                              <div className="funding-row-label-wrap">
                                <span className="funding-row-label">
                                  <span className="funding-row-arrow">↳</span>
                                  Выплата процентов
                                </span>
                                {manualInterest && (
                                  <span className="funding-manual-tools">
                                    <span className="funding-manual-badge">
                                      ручной график
                                    </span>
                                    <button
                                      type="button"
                                      className="funding-reset-btn"
                                      onClick={() =>
                                        resetManual(row.id, 'interest')
                                      }
                                    >
                                      вернуть расчёт
                                    </button>
                                  </span>
                                )}
                              </div>
                            </td>
                            {interest.map((value, index) => (
                              <td
                                key={years[index]}
                                className={
                                  manualInterest ? 'is-manual' : undefined
                                }
                              >
                                <ScheduleCell
                                  value={value}
                                  manual={manualInterest}
                                  onCommit={(next) =>
                                    editManual(
                                      row.id,
                                      'interest',
                                      years[index],
                                      next,
                                      interest,
                                    )
                                  }
                                />
                              </td>
                            ))}
                            <td className="funding-card-total">
                              {fmt(totalInterestRow)}
                            </td>
                          </tr>
                        </>
                      ) : (
                        <tr>
                          <td>
                            <span className="funding-row-label funding-row-label-issue">
                              <span className="funding-row-arrow">↳</span>
                              Поступление средств
                            </span>
                          </td>
                          {years.map((year, index) => (
                            <td key={year}>
                              <button
                                type="button"
                                className={`funding-value-chip${
                                  drawdown[index] ? '' : ' is-zero'
                                }`}
                                title="Редактировать источник"
                                aria-label={`Редактировать источник — ${year}`}
                                onClick={() => openEdit(row)}
                              >
                                {fmtShort(drawdown[index])}
                              </button>
                            </td>
                          ))}
                          <td className="funding-card-total">
                            {fmt(totalDrawdown)}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            );
          })}

          {debtGroups.length > 0 && (
            <div className="funding-totals-bar">
              <span className="funding-totals-title">
                Итого по долговым источникам
              </span>
              <span>
                Выдача <b>{fmt(totalDebtIssuanceValue)}</b>
              </span>
              <span>
                Выплата тела{' '}
                <b>
                  {fmt(totalPrincipal.reduce((sum, value) => sum + value, 0))}
                </b>
              </span>
              <span>
                Проценты{' '}
                <b>
                  {fmt(totalInterest.reduce((sum, value) => sum + value, 0))}
                </b>
              </span>
              <span>
                Всего выплат <b>{fmt(totalDebtPaymentsValue)}</b>
              </span>
            </div>
          )}
        </>
      )}

      {groups.length === 0 && (
        <div className="funding-empty">
          Источники финансирования пока не добавлены. Нажмите «Добавить
          источник», чтобы создать первый.
        </div>
      )}

      <p className="muted small funding-footnote">
        Суммы по годам, тыс. руб. Для долговых источников проценты
        рассчитываются по ставке с учётом остатка долга и точных дат начала и
        окончания выплат по телу и процентам; выплаты тела производятся в конце
        каждого года срока погашения. Для собственных средств и гранта ставка
        указывается справочно. Чтобы изменить автоматически рассчитанную
        выплату, нажмите на её сумму в карточке.
      </p>

      {modal && (
        <FundingSourceModal
          key={`${modal.mode}-${modal.row.id}`}
          mode={modal.mode}
          initial={modal.row}
          years={years}
          onSave={saveSource}
          onClose={() => setModal(null)}
        />
      )}
    </SectionShell>
  );
}
