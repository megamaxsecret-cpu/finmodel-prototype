import { useEffect, useState } from 'react';
import type { FundingRow, FundingSourceId } from '../../types';
import {
  FUNDING_SOURCES,
  ensureDebtRowTerms,
  fundingSourceDef,
} from '../../fundingSources';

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

const displayNumberFormatter = new Intl.NumberFormat('ru-RU', {
  maximumFractionDigits: 4,
});

function formatNumber(value: number): string {
  if (!value) return '';
  return displayNumberFormatter
    .format(value)
    .replace(/\u00A0/g, ' ')
    .replace(/\u202F/g, ' ');
}

export function NumberDraft({
  value,
  onChange,
  min = 0,
  digits = 4,
  className,
  ariaLabel,
  stepper = false,
}: {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  digits?: number;
  className: string;
  ariaLabel: string;
  stepper?: boolean;
}) {
  const [text, setText] = useState(() => formatNumber(value));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) setText(formatNumber(value));
  }, [value, focused]);

  const normalize = (raw: number) => {
    const next = roundTo(Math.max(min, raw), digits);
    return digits === 0 ? Math.round(next) : next;
  };

  const commit = (raw: string) => {
    const parsed = parseAmount(raw);
    if (parsed === null) return false;
    onChange(normalize(parsed));
    return true;
  };

  const stepBy = (delta: number) => {
    const parsed = parseAmount(text);
    const base =
      parsed === null
        ? Number.isFinite(value)
          ? value
          : min
        : parsed;
    const next = normalize(base + delta);
    onChange(next);
    setText(formatNumber(next));
  };

  const inputNode = (
    <input
      className={className}
      inputMode="decimal"
      value={text}
      placeholder={min > 0 ? String(min) : '0'}
      aria-label={ariaLabel}
      onFocus={() => {
        setFocused(true);
        setText(value ? String(roundTo(value)) : '');
      }}
      onChange={(event) => {
        const raw = event.target.value;
        setText(raw);
        const parsed = parseAmount(raw);
        if (parsed !== null) onChange(normalize(parsed));
      }}
      onBlur={() => {
        if (text.trim() === '') {
          onChange(normalize(min));
          setText(formatNumber(normalize(min)));
        } else if (!commit(text)) {
          setText(formatNumber(value));
        }
        setFocused(false);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.currentTarget.blur();
      }}
    />
  );

  if (!stepper) return inputNode;

  return (
    <span className="funding-stepper">
      {inputNode}
      <span className="funding-stepper-buttons">
        <button
          type="button"
          tabIndex={-1}
          aria-label={`${ariaLabel}: увеличить`}
          title="Увеличить"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => stepBy(1)}
        >
          <svg
            width="8"
            height="8"
            viewBox="0 0 10 10"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M1.5 7L5 3.5 8.5 7" />
          </svg>
        </button>
        <button
          type="button"
          tabIndex={-1}
          aria-label={`${ariaLabel}: уменьшить`}
          title="Уменьшить"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => stepBy(-1)}
        >
          <svg
            width="8"
            height="8"
            viewBox="0 0 10 10"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M1.5 3L5 6.5 8.5 3" />
          </svg>
        </button>
      </span>
    </span>
  );
}

export interface FundingModalState {
  mode: 'create' | 'edit';
  row: FundingRow;
}

export function FundingSourceModal({
  mode,
  initial,
  years,
  onSave,
  onClose,
}: {
  mode: 'create' | 'edit';
  initial: FundingRow;
  years: number[];
  onSave: (row: FundingRow) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<FundingRow>(() => {
    const clone = structuredClone(initial);
    clone.amounts = clone.amounts ?? {};
    if (fundingSourceDef(clone.source).kind === 'debt') {
      ensureDebtRowTerms(clone, years);
    }
    return clone;
  });

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [onClose]);

  const def = fundingSourceDef(draft.source);
  const isDebt = def.kind === 'debt';

  const patch = (changes: Partial<FundingRow>) => {
    setDraft((prev) => ({ ...prev, ...changes }));
  };

  const changeSource = (sourceId: FundingSourceId) => {
    setDraft((prev) => {
      const next = structuredClone(prev);
      const nextDef = fundingSourceDef(sourceId);
      next.source = sourceId;
      delete next.manual_principal;
      delete next.manual_interest;
      if (nextDef.kind === 'grant') next.repayable = Boolean(next.repayable);
      else delete next.repayable;
      if (nextDef.kind !== 'debt') {
        delete next.repayment_schedule;
        delete next.principal_start;
        delete next.principal_term_years;
        delete next.interest_start;
        delete next.interest_term_years;
      }
      ensureDebtRowTerms(next, years);
      return next;
    });
  };

  const updateAmount = (year: number, amount: number) => {
    setDraft((prev) => {
      const next = structuredClone(prev);
      const value = roundTo(Math.max(0, amount));
      if (value > 0) next.amounts[String(year)] = value;
      else delete next.amounts[String(year)];
      return next;
    });
  };

  const handleSave = () => {
    const next = structuredClone(draft);
    if (!FUNDING_SOURCES.some((source) => source.id === next.source)) {
      next.source = 'bank_credit';
    }
    const nextDef = fundingSourceDef(next.source);
    if (nextDef.kind === 'grant') next.repayable = Boolean(next.repayable);
    else delete next.repayable;

    if (nextDef.kind === 'debt') {
      next.principal_term_years = Math.max(
        1,
        Math.round(Number(next.principal_term_years) || 1),
      );
      next.interest_term_years = Math.max(
        1,
        Math.round(Number(next.interest_term_years) || 1),
      );
      ensureDebtRowTerms(next, years);
    } else {
      delete next.repayment_schedule;
      delete next.manual_principal;
      delete next.manual_interest;
      delete next.principal_start;
      delete next.principal_term_years;
      delete next.interest_start;
      delete next.interest_term_years;
    }

    if (mode === 'edit' && next.source === initial.source) {
      const keys = new Set([
        ...Object.keys(next.amounts ?? {}),
        ...Object.keys(initial.amounts ?? {}),
      ]);
      let amountsChanged = false;
      for (const key of keys) {
        if (
          Math.abs(
            (Number(next.amounts?.[key]) || 0) -
              (Number(initial.amounts?.[key]) || 0),
          ) > 1e-9
        ) {
          amountsChanged = true;
          break;
        }
      }
      const rateChanged =
        Math.abs(
          (Number(next.rate_pct) || 0) - (Number(initial.rate_pct) || 0),
        ) > 1e-9;
      const principalTermsChanged =
        next.principal_start !== initial.principal_start ||
        Number(next.principal_term_years) !==
          Number(initial.principal_term_years);
      const interestTermsChanged =
        next.interest_start !== initial.interest_start ||
        Number(next.interest_term_years) !== Number(initial.interest_term_years);

      if (amountsChanged) {
        delete next.manual_principal;
        delete next.manual_interest;
      } else {
        if (rateChanged || interestTermsChanged) delete next.manual_interest;
        if (principalTermsChanged) delete next.manual_principal;
      }
    }

    onSave(next);
  };

  return (
    <div
      className="funding-modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="funding-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="funding-modal-title"
      >
        <div className="funding-modal-head">
          <div>
            <div className="funding-modal-eyebrow">
              Источники финансирования
            </div>
            <h2 id="funding-modal-title">
              {mode === 'edit'
                ? 'Редактирование источника'
                : 'Новый источник финансирования'}
            </h2>
            <p>
              {mode === 'edit'
                ? 'Изменения сразу отразятся в карточке источника и финансовой модели.'
                : 'Укажите параметры, суммы по годам и условия погашения — источник появится на странице отдельным белым блоком.'}
            </p>
          </div>
          <button
            type="button"
            className="funding-modal-close"
            onClick={onClose}
            aria-label="Закрыть"
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.1"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>

        <div className="funding-modal-body">
          <div className="funding-modal-form-row">
            <div className="funding-modal-field">
              <label htmlFor="funding-modal-source">Тип источника</label>
              <select
                id="funding-modal-source"
                className="funding-modal-control funding-modal-select"
                value={draft.source}
                onChange={(event) =>
                  changeSource(event.target.value as FundingSourceId)
                }
              >
                {FUNDING_SOURCES.map((source) => (
                  <option key={source.id} value={source.id}>
                    {source.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="funding-modal-field">
              <label htmlFor="funding-modal-rate">Ставка, %</label>
              <div className="funding-modal-suffix">
                <NumberDraft
                  value={Number(draft.rate_pct) || 0}
                  onChange={(value) => patch({ rate_pct: value })}
                  className="funding-modal-control funding-modal-rate"
                  ariaLabel="Ставка, %"
                />
                <span>%</span>
              </div>
            </div>
            <div className="funding-modal-field">
              <label htmlFor="funding-modal-description">
                {isDebt ? 'Описание займа' : 'Описание источника'}
              </label>
              <input
                id="funding-modal-description"
                className="funding-modal-control"
                value={draft.description ?? ''}
                placeholder={
                  isDebt
                    ? 'Например, кредит на закупку оборудования'
                    : 'Например, собственный вклад в проект'
                }
                onChange={(event) =>
                  patch({ description: event.target.value || undefined })
                }
              />
            </div>
          </div>

          <div className="funding-modal-section">
            <div className="funding-modal-section-head">
              <h3>Суммы по годам, тыс. руб.</h3>
              <span>
                {isDebt ? 'Выдача кредита или займа' : 'Поступление средств'}
              </span>
            </div>
            <div className="funding-modal-years-scroll">
              <div
                className="funding-modal-years"
                style={{
                  gridTemplateColumns: `repeat(${years.length}, minmax(64px, 1fr))`,
                }}
              >
                {years.map((year) => (
                  <label key={year} className="funding-modal-year">
                    <span>{year}</span>
                    <NumberDraft
                      value={Number(draft.amounts[String(year)] || 0)}
                      onChange={(value) => updateAmount(year, value)}
                      className="funding-modal-year-input"
                      ariaLabel={`Сумма за ${year}, тыс. руб.`}
                    />
                  </label>
                ))}
              </div>
            </div>
          </div>

          {isDebt && (
            <div className="funding-modal-section">
              <div className="funding-modal-section-head">
                <h3>Условия погашения</h3>
                <span>Начало и срок выплат</span>
              </div>
              <div className="funding-modal-terms">
                <div className="funding-modal-term-card">
                  <div className="funding-modal-term-head">
                    <div className="funding-modal-term-title">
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
                        <rect x="3" y="5" width="18" height="14" rx="2" />
                        <path d="M3 10h18" />
                      </svg>
                      Тело кредита
                    </div>
                    <span>равными долями</span>
                  </div>
                  <div className="funding-modal-term-fields">
                    <label className="funding-modal-term-field">
                      <span>Начало погашения</span>
                      <input
                        type="date"
                        className="funding-modal-control"
                        value={draft.principal_start ?? ''}
                        onChange={(event) =>
                          patch({
                            principal_start: event.target.value || undefined,
                          })
                        }
                      />
                    </label>
                    <label className="funding-modal-term-field">
                      <span>Срок, лет</span>
                      <NumberDraft
                        value={draft.principal_term_years ?? 1}
                        min={1}
                        digits={0}
                        onChange={(value) =>
                          patch({ principal_term_years: Math.max(1, value) })
                        }
                        className="funding-modal-control"
                        ariaLabel="Срок погашения тела, лет"
                        stepper
                      />
                    </label>
                  </div>
                </div>

                <div className="funding-modal-term-card">
                  <div className="funding-modal-term-head">
                    <div className="funding-modal-term-title">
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
                        <line x1="19" y1="5" x2="5" y2="19" />
                        <circle cx="6.5" cy="6.5" r="2.5" />
                        <circle cx="17.5" cy="17.5" r="2.5" />
                      </svg>
                      Проценты
                    </div>
                    <span>от остатка долга</span>
                  </div>
                  <div className="funding-modal-term-fields">
                    <label className="funding-modal-term-field">
                      <span>Начало выплаты</span>
                      <input
                        type="date"
                        className="funding-modal-control"
                        value={draft.interest_start ?? ''}
                        onChange={(event) =>
                          patch({
                            interest_start: event.target.value || undefined,
                          })
                        }
                      />
                    </label>
                    <label className="funding-modal-term-field">
                      <span>Срок, лет</span>
                      <NumberDraft
                        value={draft.interest_term_years ?? 1}
                        min={1}
                        digits={0}
                        onChange={(value) =>
                          patch({ interest_term_years: Math.max(1, value) })
                        }
                        className="funding-modal-control"
                        ariaLabel="Срок выплаты процентов, лет"
                        stepper
                      />
                    </label>
                  </div>
                </div>
              </div>
            </div>
          )}

          <div className="funding-modal-hint">
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="9" />
              <path d="M12 11v5M12 8h.01" />
            </svg>
            <span>
              {isDebt
                ? 'После добавления источник появится на странице отдельным белым блоком. Строки «Выдача кредита или займа», «Выплата тела» и «Выплата процентов» рассчитаются автоматически — их можно будет посмотреть и при необходимости скорректировать в карточке источника.'
                : 'После добавления источник появится на странице отдельным белым блоком со строкой «Поступление средств». Ставка для этого типа источника указывается справочно.'}
            </span>
          </div>
        </div>

        <div className="funding-modal-foot">
          <span className="funding-modal-foot-note">
            Все суммы — в тыс. руб. Параметры можно изменить позже в карточке
            источника.
          </span>
          <div className="funding-modal-buttons">
            <button
              type="button"
              className="funding-modal-cancel"
              onClick={onClose}
            >
              Отмена
            </button>
            <button
              type="button"
              className="funding-modal-submit"
              onClick={handleSave}
            >
              {mode === 'edit'
                ? 'Сохранить изменения'
                : 'Добавить источник'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
