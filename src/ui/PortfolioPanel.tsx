import { useMemo, useState, type ChangeEvent } from 'react';
import { runModel } from '../engine';
import { ReportKpiSummary } from './ReportKpiSummary';
import type {
  EngineResult,
  PortfolioData,
  PortfolioImage,
  PortfolioMilestone,
  PortfolioRisk,
} from '../types';
import type { ProjectRecord, ProjectStore } from '../store';
import {
  CUSTOMER_LOGOS,
  MILESTONE_STATUSES,
  PORTFOLIO_CUSTOMERS,
  PORTFOLIO_DIRECTIONS,
  PORTFOLIO_ENTERPRISES,
  PORTFOLIO_FUNDING,
  PORTFOLIO_RISK_LEVELS,
  PORTFOLIO_STAGES,
  PORTFOLIO_STATUSES,
  PRIORITY_CRITERIA,
  RISK_IMPACTS,
  RISK_PROBABILITIES,
  createDefaultPortfolio,
  priorityScore,
} from '../portfolioData';

interface Props {
  store: ProjectStore;
  activeProject: ProjectRecord;
  onSwitch: (id: string) => void;
  onCreate: (portfolio: PortfolioData) => string;
  onUpdatePortfolio: (
    projectId: string,
    updater: (portfolio: PortfolioData) => void,
  ) => void;
  onOpenModel: (projectId: string) => void;
}

interface PortfolioMetrics {
  budget: number;
  npv: number;
  irr: number;
  payback: number;
  avgRevenue: number;
  source: 'model' | 'passport';
}

type CardTab = 'overview' | 'economics' | 'schedule' | 'risks';

const numberFmt = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 });

function fmtMln(value: number): string {
  return `${numberFmt.format(Number.isFinite(value) ? value : 0)} млн ₽`;
}

function fmtPct(value: number): string {
  return `${numberFmt.format(Number.isFinite(value) ? value : 0)}%`;
}

function yearsWord(years: number): string {
  const rounded = Math.round(Math.abs(years));
  const last2 = rounded % 100;
  const last = rounded % 10;
  if (last2 >= 11 && last2 <= 14) return 'лет';
  if (last === 1) return 'год';
  if (last >= 2 && last <= 4) return 'года';
  return 'лет';
}

function fmtPayback(months: number): string {
  if (!Number.isFinite(months) || months <= 0) return '—';
  const years = months / 12;
  const hasFraction = Math.abs(years - Math.round(years)) > 0.05;
  const word = hasFraction ? 'года' : yearsWord(years);
  return `${numberFmt.format(years)} ${word}`;
}

function fmtDate(value: string): string {
  if (!value) return '—';
  const date = new Date(`${value.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString('ru-RU', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function statusClass(status: string): string {
  if (status === 'Утверждено в ПАК') return 'done';
  if (status === 'Утверждено в БЦ') return 'approved';
  return 'draft';
}

function riskLabel(level: PortfolioData['riskLevel']): string {
  return (
    PORTFOLIO_RISK_LEVELS.find((item) => item.value === level)?.label ??
    'Средний'
  );
}

function hasFinancialModel(record: ProjectRecord): boolean {
  return (
    record.data.products.length > 0 ||
    record.data.capex.length > 0 ||
    record.data.funding.equity.length > 0 ||
    record.data.funding.debt.length > 0
  );
}

function metricsFor(
  record: ProjectRecord,
  result: EngineResult | undefined,
): PortfolioMetrics {
  if (result && hasFinancialModel(record)) {
    const years = Math.max(1, result.years.length);
    return {
      budget: result.totals.capex / 1000,
      npv: result.fcff.npv / 1000,
      irr: result.fcff.irr != null ? result.fcff.irr * 100 : 0,
      payback: result.fcff.pbp != null ? result.fcff.pbp * 12 : 0,
      avgRevenue: result.totals.revenue / years / 1000,
      source: 'model',
    };
  }
  return {
    budget: record.portfolio.budget,
    npv: record.portfolio.npv,
    irr: record.portfolio.irr,
    payback: record.portfolio.payback,
    avgRevenue: record.portfolio.effect,
    source: 'passport',
  };
}

export function PortfolioPanel({
  store,
  activeProject,
  onSwitch,
  onCreate,
  onUpdatePortfolio,
  onOpenModel,
}: Props) {
  const [view, setView] = useState<'registry' | 'card'>('registry');
  const [selectedId, setSelectedId] = useState(activeProject.id);
  const [cardTab, setCardTab] = useState<CardTab>('overview');
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [directionFilter, setDirectionFilter] = useState('all');
  const [stageFilter, setStageFilter] = useState('all');
  const [criteriaVisible, setCriteriaVisible] = useState(false);
  const [passportOpen, setPassportOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [passportDraft, setPassportDraft] = useState<PortfolioData | null>(null);

  const results = useMemo(() => {
    const map = new Map<string, EngineResult>();
    for (const record of store.projects) {
      map.set(record.id, runModel(record.data, record.scenarioId));
    }
    return map;
  }, [store.projects]);

  const selected =
    store.projects.find((record) => record.id === selectedId) ??
    activeProject ??
    store.projects[0];

  const normalizedQuery = query.trim().toLowerCase();
  const filtered = store.projects.filter((record) => {
    const p = record.portfolio;
    if (statusFilter !== 'all' && p.status !== statusFilter) return false;
    if (directionFilter !== 'all' && p.direction !== directionFilter) return false;
    if (stageFilter !== 'all' && p.stage !== stageFilter) return false;
    if (!normalizedQuery) return true;
    return `${p.code} ${record.data.project.name} ${p.owner} ${p.direction} ${p.customers.join(' ')}`
      .toLowerCase()
      .includes(normalizedQuery);
  });

  const stats = store.projects.reduce(
    (acc, record) => {
      const m = metricsFor(record, results.get(record.id));
      acc.capex += m.budget;
      acc.npv += m.npv;
      if (record.portfolio.status !== 'Черновик') {
        acc.active += 1;
      }
      return acc;
    },
    { active: 0, capex: 0, npv: 0 },
  );

  const openCard = (id: string) => {
    onSwitch(id);
    setSelectedId(id);
    setView('card');
    setCardTab('overview');
  };

  const openNew = () => {
    const year = new Date().getFullYear();
    const draft = createDefaultPortfolio(
      'Новый инвестиционный проект',
      `FM-${year}-${String(store.projects.length + 1).padStart(2, '0')}`,
    );
    setPassportDraft(draft);
    setEditingId(null);
    setPassportOpen(true);
  };

  const openEdit = (record: ProjectRecord) => {
    setPassportDraft(structuredClone(record.portfolio));
    setEditingId(record.id);
    setPassportOpen(true);
  };

  const savePassport = (draft: PortfolioData) => {
    if (editingId) {
      onUpdatePortfolio(editingId, (portfolio) => {
        Object.assign(portfolio, draft);
        portfolio.updatedAt = new Date().toISOString();
      });
      setSelectedId(editingId);
    } else {
      const id = onCreate(draft);
      setSelectedId(id);
      setView('card');
      setCardTab('overview');
    }
    setPassportOpen(false);
    setPassportDraft(null);
  };

  const updateSelected = (updater: (portfolio: PortfolioData) => void) => {
    if (!selected) return;
    onUpdatePortfolio(selected.id, (portfolio) => {
      updater(portfolio);
      portfolio.updatedAt = new Date().toISOString();
    });
  };

  if (view === 'card' && selected) {
    return (
      <>
        <ProjectCard
          record={selected}
          metrics={metricsFor(selected, results.get(selected.id))}
          result={results.get(selected.id)!}
          tab={cardTab}
          onTab={setCardTab}
          onBack={() => setView('registry')}
          onEdit={() => openEdit(selected)}
          onOpenModel={() => onOpenModel(selected.id)}
          onUpdate={updateSelected}
        />
        {passportOpen && passportDraft && (
          <PassportModal
            key={editingId ?? 'new'}
            initial={passportDraft}
            isNew={!editingId}
            onSave={savePassport}
            onClose={() => setPassportOpen(false)}
          />
        )}
      </>
    );
  }

  return (
    <>
      <div className="portfolio-page">
        <div className="portfolio-page-head">
          <div>
            <div className="eyebrow">Управление инвестициями</div>
            <h2>Портфель инвестиционных проектов</h2>
            <p className="muted">
              Паспорта, экономика, сроки и риски проектов — в одном контуре с
              финансовой моделью.
            </p>
          </div>
          <button className="portfolio-primary" onClick={openNew}>
            + Новый проект
          </button>
        </div>

        <div className="portfolio-kpi-grid">
          <div className="portfolio-kpi">
            <div className="portfolio-kpi-label">Проектов в портфеле</div>
            <div className="portfolio-kpi-value">{store.projects.length}</div>
            <div className="portfolio-kpi-hint">реестр и карточки</div>
          </div>
          <div className="portfolio-kpi">
            <div className="portfolio-kpi-label">Утверждено расчётов</div>
            <div className="portfolio-kpi-value">{stats.active}</div>
            <div className="portfolio-kpi-hint">в ПАК или БЦ</div>
          </div>
          <div className="portfolio-kpi">
            <div className="portfolio-kpi-label">CAPEX портфеля</div>
            <div className="portfolio-kpi-value">{fmtMln(stats.capex)}</div>
            <div className="portfolio-kpi-hint">по финмодели или паспорту</div>
          </div>
          <div className="portfolio-kpi">
            <div className="portfolio-kpi-label">NPV портфеля</div>
            <div className="portfolio-kpi-value">{fmtMln(stats.npv)}</div>
            <div className="portfolio-kpi-hint">суммарно по проектам</div>
          </div>
        </div>

        <div className="portfolio-filters">
          <input
            type="search"
            placeholder="Поиск по коду, названию, куратору..."
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <select
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
            aria-label="Статус"
          >
            <option value="all">Все статусы</option>
            {PORTFOLIO_STATUSES.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
          <select
            value={directionFilter}
            onChange={(event) => setDirectionFilter(event.target.value)}
            aria-label="Направление"
          >
            <option value="all">Все направления</option>
            {PORTFOLIO_DIRECTIONS.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
          <select
            value={stageFilter}
            onChange={(event) => setStageFilter(event.target.value)}
            aria-label="Этап"
          >
            <option value="all">Все этапы</option>
            {PORTFOLIO_STAGES.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
          <button
            type="button"
            className={`portfolio-criteria-toggle ${criteriaVisible ? 'active' : ''}`}
            onClick={() => setCriteriaVisible((prev) => !prev)}
            aria-pressed={criteriaVisible}
          >
            <span aria-hidden="true">◉</span>
            {criteriaVisible ? 'Скрыть критерии' : 'Показать критерии'}
          </button>
          <button
            type="button"
            className="portfolio-link-btn"
            onClick={() => {
              setQuery('');
              setStatusFilter('all');
              setDirectionFilter('all');
              setStageFilter('all');
            }}
          >
            Сбросить
          </button>
          <span className="muted small">
            Показано: {filtered.length} из {store.projects.length}
          </span>
        </div>

        <div className="portfolio-table-wrap">
          <table className="portfolio-table">
            <thead>
              <tr>
                <th>Код</th>
                <th>Проект</th>
                <th>Предприятие ПАК</th>
                <th>Этап</th>
                <th>Статус</th>
                <th>Куратор</th>
                <th>CAPEX</th>
                <th>NPV</th>
                <th>IRR</th>
                <th>Окупаемость, лет</th>
                <th>Баллы ПП 719</th>
                <th>Риск</th>
                {criteriaVisible &&
                  PRIORITY_CRITERIA.map((criterion) => (
                    <th key={criterion.id} className="portfolio-criteria-th">
                      <span>{criterion.label}</span>
                      <small>{criterion.weight}%</small>
                    </th>
                  ))}
                <th className="portfolio-priority-th">Итоговый приоритет</th>
                <th aria-label="Действия" />
              </tr>
            </thead>
            <tbody>
              {filtered.map((record) => {
                const p = record.portfolio;
                const m = metricsFor(record, results.get(record.id));
                return (
                  <tr key={record.id} onClick={() => openCard(record.id)}>
                    <td className="portfolio-code">{p.code}</td>
                    <td>
                      <div className="portfolio-project-name">
                        {record.data.project.name}
                      </div>
                      <div className="portfolio-project-sub">
                        {p.customers.join(', ') || 'Заказчики не указаны'}
                      </div>
                    </td>
                    <td>{p.enterprise || '—'}</td>
                    <td>{p.stage}</td>
                    <td>
                      <span className={`portfolio-pill ${statusClass(p.status)}`}>
                        {p.status}
                      </span>
                    </td>
                    <td>{p.owner || '—'}</td>
                    <td className="num">{numberFmt.format(m.budget)}</td>
                    <td className={`num ${m.npv < 0 ? 'neg' : ''}`}>
                      {numberFmt.format(m.npv)}
                    </td>
                    <td className="num">{fmtPct(m.irr)}</td>
                    <td className="num">{fmtPayback(m.payback)}</td>
                    <td className="num">{p.pp719Score}</td>
                    <td>
                      <span className={`portfolio-risk-dot ${p.riskLevel}`} />
                      {riskLabel(p.riskLevel)}
                    </td>
                    {criteriaVisible &&
                      PRIORITY_CRITERIA.map((criterion) => {
                        const on = Boolean(p.criteria?.[criterion.id]);
                        return (
                          <td
                            key={criterion.id}
                            className={`num portfolio-criterion-cell ${on ? 'on' : ''}`}
                          >
                            {on ? `✓ ${criterion.weight}%` : ''}
                          </td>
                        );
                      })}
                    <td className="num portfolio-priority-cell">
                      {priorityScore(p)}%
                    </td>
                    <td className="portfolio-row-actions">
                      <button
                        type="button"
                        className="portfolio-edit-btn"
                        onClick={(event) => {
                          event.stopPropagation();
                          openEdit(record);
                        }}
                        title="Редактировать проект"
                        aria-label="Редактировать проект"
                      >
                        <span aria-hidden="true">✎</span>
                      </button>
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td
                    colSpan={
                      14 + (criteriaVisible ? PRIORITY_CRITERIA.length : 0)
                    }
                    className="portfolio-empty"
                  >
                    Проекты не найдены. Измените фильтры или создайте новый проект.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {passportOpen && passportDraft && (
        <PassportModal
          key={editingId ?? 'new'}
          initial={passportDraft}
          isNew={!editingId}
          onSave={savePassport}
          onClose={() => setPassportOpen(false)}
        />
      )}
    </>
  );
}

function ProjectCard({
  record,
  metrics,
  result,
  tab,
  onTab,
  onBack,
  onEdit,
  onOpenModel,
  onUpdate,
}: {
  record: ProjectRecord;
  metrics: PortfolioMetrics;
  result: EngineResult;
  tab: CardTab;
  onTab: (tab: CardTab) => void;
  onBack: () => void;
  onEdit: () => void;
  onOpenModel: () => void;
  onUpdate: (updater: (portfolio: PortfolioData) => void) => void;
}) {
  const p = record.portfolio;
  const spentPct = p.budget > 0 ? Math.min(100, (p.spent / p.budget) * 100) : 0;
  const score = priorityScore(p);
  const riskCount = p.risks.length;
  const milestoneCount = p.milestones.length;

  const tabs: Array<{ id: CardTab; label: string; count?: number }> = [
    { id: 'overview', label: 'Общая информация' },
    { id: 'economics', label: 'Экономика' },
    { id: 'schedule', label: 'План-график', count: milestoneCount },
    { id: 'risks', label: 'Риски', count: riskCount },
  ];

  return (
    <div className="portfolio-page">
      <button type="button" className="portfolio-back" onClick={onBack}>
        ← Реестр инвестиционных проектов
      </button>

      <div className="portfolio-tabs">
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            className={tab === item.id ? 'active' : ''}
            onClick={() => onTab(item.id)}
          >
            {item.label}
            {typeof item.count === 'number' && (
              <span className="portfolio-tab-count">{item.count}</span>
            )}
          </button>
        ))}
      </div>

      <div className="portfolio-tab-panel">
        {tab === 'overview' && (
          <div className="portfolio-general">
            {/* General information keeps the hero, metrics and priority blocks */}
        <section className="portfolio-hero">
          <div className="portfolio-hero-top">
            <div>
              <div className="eyebrow">
                {p.code}
                {p.enterprise ? ` · ${p.enterprise}` : ''}
              </div>
              <h2>{record.data.project.name}</h2>
              <p className="portfolio-hero-goal">
                {p.goal || 'Цель проекта пока не описана.'}
              </p>
              <div className="portfolio-badges">
                <span className={`portfolio-pill ${statusClass(p.status)}`}>
                  {p.status}
                </span>
                <span className={`portfolio-pill risk-${p.riskLevel}`}>
                  Риск: {riskLabel(p.riskLevel).toLowerCase()}
                </span>
              </div>
            </div>
            <div className="portfolio-hero-actions">
              <button type="button" className="portfolio-secondary" onClick={onEdit}>
                Редактировать паспорт
              </button>
            </div>
          </div>

          <div className="portfolio-meta-grid portfolio-meta-grid-focus">
            <div>
              <div className="portfolio-meta-label">
                <MetaIcon kind="product" />
                Продукт
              </div>
              {record.data.products.length > 0 ? (
                <div className="portfolio-product-chips">
                  {record.data.products.map((product) => (
                    <span key={product.id} className="portfolio-product-chip">
                      {product.name}
                    </span>
                  ))}
                </div>
              ) : (
                <div className="portfolio-meta-value muted">—</div>
              )}
            </div>

            <div>
              <div className="portfolio-meta-label">
                <MetaIcon kind="customers" />
                Заказчики
              </div>
              {p.customers.length > 0 ? (
                <div className="portfolio-customer-icons">
                  {p.customers.map((customer) => (
                    <span
                      key={customer}
                      className="portfolio-customer-icon"
                      title={customer}
                      aria-label={customer}
                    >
                      {CUSTOMER_LOGOS[customer] ? (
                        <img src={CUSTOMER_LOGOS[customer]} alt={customer} />
                      ) : (
                        <span className="portfolio-customer-fallback">
                          {customer.slice(0, 1)}
                        </span>
                      )}
                    </span>
                  ))}
                </div>
              ) : (
                <div className="portfolio-meta-value muted">—</div>
              )}
            </div>

            <div>
              <div className="portfolio-meta-label">
                <MetaIcon kind="pp719" />
                Баллы по ПП 719
              </div>
              <div className="portfolio-meta-value portfolio-pp719">
                {p.pp719Score}
              </div>
            </div>

            <div>
              <div className="portfolio-meta-label">
                <MetaIcon kind="enterprise" />
                Предприятие ПАК
              </div>
              <div className="portfolio-meta-value">{p.enterprise || '—'}</div>
            </div>
          </div>
        </section>

        <section className="portfolio-metrics-grid">
          <Metric
            label="CAPEX"
            value={fmtMln(metrics.budget)}
            hint={
              metrics.source === 'model'
                ? 'из финансовой модели'
                : 'из паспорта проекта'
            }
          />
          <Metric
            label="Освоено"
            value={`${numberFmt.format(spentPct)}%`}
            hint={fmtMln(p.spent)}
          />
          <Metric
            label="NPV"
            value={fmtMln(metrics.npv)}
            hint="чистая приведённая стоимость"
            negative={metrics.npv < 0}
          />
          <Metric label="IRR" value={fmtPct(metrics.irr)} hint="внутренняя норма доходности" />
          <Metric
            label="Окупаемость"
            value={fmtPayback(metrics.payback)}
            hint="простой срок в годах"
          />
          <Metric
            label="Среднегодовая выручка"
            value={fmtMln(metrics.avgRevenue)}
            hint="в среднем за год горизонта"
          />
        </section>

        <section className="portfolio-priority">
          <div className="portfolio-priority-head">
            <div>
              <h3>Критерии приоритезации</h3>
              <p className="muted small">
                Сумма весов критериев, отмеченных «Да».
              </p>
            </div>
            <div className="portfolio-priority-score">
              <strong>{score}%</strong>
              <span>из 100%</span>
            </div>
          </div>
          <div className="portfolio-progress">
            <span style={{ width: `${score}%` }} />
          </div>
          <div className="portfolio-criteria">
            {PRIORITY_CRITERIA.map((criterion) => {
              const yes = Boolean(p.criteria?.[criterion.id]);
              return (
                <span
                  key={criterion.id}
                  className={`portfolio-criterion ${yes ? 'on' : ''}`}
                  title={criterion.description}
                >
                  <b>{yes ? '✓' : '·'}</b>
                  {criterion.label}
                  {yes && <em>+{criterion.weight}%</em>}
                </span>
              );
            })}
          </div>
        </section>
            <OverviewTab record={record} onUpdate={onUpdate} />
          </div>
        )}
        {tab === 'economics' && (
          <EconomicsTab result={result} onOpenModel={onOpenModel} />
        )}
        {tab === 'schedule' && (
          <ScheduleTab record={record} onUpdate={onUpdate} />
        )}
        {tab === 'risks' && <RisksTab record={record} onUpdate={onUpdate} />}
      </div>
    </div>
  );
}

function MetaIcon({
  kind,
}: {
  kind: 'product' | 'customers' | 'pp719' | 'enterprise';
}) {
  if (kind === 'product') {
    return (
      <span className="portfolio-meta-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none">
          <path d="M12 3 3 7.5v9L12 21l9-4.5v-9L12 3Z" />
          <path d="M3 7.5 12 12l9-4.5M12 12v9" />
        </svg>
      </span>
    );
  }
  if (kind === 'customers') {
    return (
      <span className="portfolio-meta-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none">
          <circle cx="9" cy="8" r="3" />
          <path d="M3 20c0-3 2.5-5 6-5s6 2 6 5" />
          <path d="M16 5.5a3 3 0 0 1 0 5.8M17 15c2.5.4 4 2.2 4 5" />
        </svg>
      </span>
    );
  }
  if (kind === 'pp719') {
    return (
      <span className="portfolio-meta-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none">
          <circle cx="12" cy="9" r="5" />
          <path d="m9 13-1 7 4-2 4 2-1-7" />
          <path d="m10.5 9 1 1 2-2" />
        </svg>
      </span>
    );
  }
  return (
    <span className="portfolio-meta-icon" aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="none">
        <path d="M3 21V10l6 3V9l6 4V6l6 3v12H3Z" />
        <path d="M7 17h2M12 17h2M17 17h1" />
      </svg>
    </span>
  );
}

function Meta({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="portfolio-meta-label">{label}</div>
      <div className="portfolio-meta-value">{value}</div>
    </div>
  );
}

function Metric({
  label,
  value,
  hint,
  negative,
}: {
  label: string;
  value: string;
  hint: string;
  negative?: boolean;
}) {
  return (
    <div className="portfolio-metric">
      <div className="portfolio-metric-label">{label}</div>
      <div className={`portfolio-metric-value ${negative ? 'neg' : ''}`}>
        {value}
      </div>
      <div className="portfolio-metric-hint">{hint}</div>
    </div>
  );
}

type GalleryField = 'productImages' | 'programImages';

function newImageId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `img-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function imageFileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      const source = typeof reader.result === 'string' ? reader.result : '';
      if (!source) {
        resolve('');
        return;
      }
      const img = new Image();
      img.onload = () => {
        const maxSide = 1000;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(source);
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.78));
      };
      img.onerror = () => resolve(source);
      img.src = source;
    };
    reader.onerror = () => resolve('');
    reader.readAsDataURL(file);
  });
}

function GalleryBlock({
  title,
  images,
  onEdit,
}: {
  title: string;
  images?: PortfolioImage[];
  onEdit: () => void;
}) {
  const list = images ?? [];
  return (
    <section className="portfolio-panel portfolio-gallery-panel">
      <div className="portfolio-panel-head">
        <div>
          <h3>{title}</h3>
          <p className="muted small">До 5 изображений с подписями</p>
        </div>
        <button
          type="button"
          className="portfolio-gallery-edit"
          onClick={onEdit}
          title={`Редактировать блок «${title}»`}
          aria-label={`Редактировать блок «${title}»`}
        >
          ✎
        </button>
      </div>
      {list.length > 0 ? (
        <div className="portfolio-gallery">
          {list.map((item) => (
            <figure key={item.id} className="portfolio-gallery-item">
              <img src={item.image} alt={item.caption || title} />
              <figcaption className="portfolio-gallery-caption">
                {item.caption || '—'}
              </figcaption>
            </figure>
          ))}
        </div>
      ) : (
        <div className="portfolio-gallery-empty">
          Изображения не добавлены. Нажмите карандаш, чтобы добавить до 5
          изображений с подписями.
        </div>
      )}
    </section>
  );
}

function OverviewTab({
  record,
  onUpdate,
}: {
  record: ProjectRecord;
  onUpdate: (updater: (portfolio: PortfolioData) => void) => void;
}) {
  const p = record.portfolio;
  const [editingField, setEditingField] = useState<GalleryField | null>(null);

  return (
    <>
      <div className="portfolio-overview">
        <GalleryBlock
          title="Продукт"
          images={p.productImages}
          onEdit={() => setEditingField('productImages')}
        />
        <GalleryBlock
          title="Программа"
          images={p.programImages}
          onEdit={() => setEditingField('programImages')}
        />
      </div>

      {editingField && (
        <GalleryEditorModal
          key={editingField}
          title={
            editingField === 'productImages'
              ? 'Редактирование блока «Продукт»'
              : 'Редактирование блока «Программа»'
          }
          images={p[editingField] ?? []}
          onSave={(images) => {
            onUpdate((portfolio) => {
              portfolio[editingField] = images;
            });
            setEditingField(null);
          }}
          onClose={() => setEditingField(null)}
        />
      )}
    </>
  );
}

function GalleryEditorModal({
  title,
  images,
  onSave,
  onClose,
}: {
  title: string;
  images: PortfolioImage[];
  onSave: (images: PortfolioImage[]) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<PortfolioImage[]>(() =>
    structuredClone(images),
  );
  const [busy, setBusy] = useState(false);

  const addFiles = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []).slice(0, 5 - draft.length);
    if (files.length === 0) {
      event.target.value = '';
      return;
    }
    setBusy(true);
    const uploaded = await Promise.all(
      files.map(async (file) => ({
        id: newImageId(),
        image: await imageFileToDataUrl(file),
        caption: '',
      })),
    );
    setDraft((prev) =>
      [...prev, ...uploaded.filter((item) => item.image)].slice(0, 5),
    );
    setBusy(false);
    event.target.value = '';
  };

  const updateCaption = (id: string, caption: string) => {
    setDraft((prev) =>
      prev.map((item) => (item.id === id ? { ...item, caption } : item)),
    );
  };

  const removeImage = (id: string) => {
    setDraft((prev) => prev.filter((item) => item.id !== id));
  };

  return (
    <div className="portfolio-modal-backdrop" role="presentation">
      <div
        className="portfolio-modal portfolio-gallery-modal"
        role="dialog"
        aria-modal="true"
      >
        <div className="portfolio-modal-head">
          <div>
            <div className="eyebrow">Изображения</div>
            <h2>{title}</h2>
          </div>
          <button
            type="button"
            className="portfolio-modal-close"
            onClick={onClose}
          >
            ×
          </button>
        </div>
        <div className="portfolio-modal-body">
          <div className="portfolio-gallery-editor">
            {draft.map((item) => (
              <div key={item.id} className="portfolio-gallery-editor-item">
                <img src={item.image} alt="" />
                <label>
                  Подпись
                  <input
                    value={item.caption}
                    onChange={(event) =>
                      updateCaption(item.id, event.target.value)
                    }
                    placeholder="Название изображения"
                  />
                </label>
                <button
                  type="button"
                  className="portfolio-danger-link"
                  onClick={() => removeImage(item.id)}
                >
                  Удалить
                </button>
              </div>
            ))}
            {draft.length < 5 && (
              <label className="portfolio-gallery-add">
                <span aria-hidden="true">＋</span>
                <strong>Добавить изображения</strong>
                <small>
                  До {5 - draft.length} шт. · JPG, PNG, WebP
                </small>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={addFiles}
                  disabled={busy}
                />
              </label>
            )}
          </div>
          <p className="muted small">
            Можно добавить до 5 изображений. Подпись отображается под
            изображением. Изображения сохраняются в проекте.
          </p>
        </div>
        <div className="portfolio-modal-foot">
          <button type="button" className="portfolio-secondary" onClick={onClose}>
            Отмена
          </button>
          <button
            type="button"
            className="portfolio-primary"
            onClick={() => onSave(draft)}
            disabled={busy}
          >
            {busy ? 'Обработка…' : 'Сохранить'}
          </button>
        </div>
      </div>
    </div>
  );
}

function EconomicsTab({
  result,
  onOpenModel,
}: {
  result: EngineResult;
  onOpenModel: () => void;
}) {
  return (
    <div className="portfolio-economics">
      <div className="portfolio-economics-actions">
        <button type="button" className="portfolio-primary" onClick={onOpenModel}>
          Открыть финмодель →
        </button>
      </div>
      <ReportKpiSummary result={result} />
      <div className="portfolio-charts">
        <RevenueEbitdaChart result={result} />
        <ProductRevenueDonut result={result} />
      </div>
    </div>
  );
}

function RevenueEbitdaChart({ result }: { result: EngineResult }) {
  const years = result.years;
  const revenue = result.rows.map((row) => row.revenue / 1000);
  const ebitda = result.rows.map((row) => row.ebitda / 1000);
  const values = [...revenue, ...ebitda];
  const min = Math.min(0, ...values);
  const max = Math.max(0, ...values);
  const span = max - min || 1;
  const w = 640;
  const h = 250;
  const pad = { l: 54, r: 18, t: 18, b: 30 };
  const innerW = w - pad.l - pad.r;
  const innerH = h - pad.t - pad.b;
  const x = (index: number) =>
    pad.l + (years.length > 1 ? (index / (years.length - 1)) * innerW : innerW / 2);
  const y = (value: number) => pad.t + innerH - ((value - min) / span) * innerH;
  const points = (series: number[]) =>
    series.map((value, index) => `${x(index)},${y(value)}`).join(' ');
  const grid = [0, 0.25, 0.5, 0.75, 1];

  return (
    <section className="portfolio-chart-card">
      <div className="portfolio-chart-head">
        <div>
          <h3>Динамика выручки и EBITDA</h3>
          <p className="muted small">млн ₽ по годам</p>
        </div>
        <div className="portfolio-chart-legend">
          <span className="legend-revenue">Выручка</span>
          <span className="legend-ebitda">EBITDA</span>
        </div>
      </div>
      <svg
        className="portfolio-chart-svg"
        viewBox={`0 0 ${w} ${h}`}
        role="img"
        aria-label="Динамика выручки и EBITDA по годам"
      >
        {grid.map((t) => {
          const value = min + span * t;
          return (
            <g key={t}>
              <line
                x1={pad.l}
                x2={w - pad.r}
                y1={y(value)}
                y2={y(value)}
                className="chart-grid"
              />
              <text
                x={pad.l - 8}
                y={y(value) + 3}
                textAnchor="end"
                className="chart-axis-label"
              >
                {numberFmt.format(value)}
              </text>
            </g>
          );
        })}
        {years.map((year, index) => (
          <text
            key={year}
            x={x(index)}
            y={h - 8}
            textAnchor="middle"
            className="chart-axis-label"
          >
            {year}
          </text>
        ))}
        <polyline
          points={points(revenue)}
          className="chart-line chart-line-revenue"
        />
        <polyline
          points={points(ebitda)}
          className="chart-line chart-line-ebitda"
        />
        {revenue.map((value, index) => (
          <circle
            key={`r-${index}`}
            cx={x(index)}
            cy={y(value)}
            r="2.6"
            className="chart-dot chart-dot-revenue"
          />
        ))}
        {ebitda.map((value, index) => (
          <circle
            key={`e-${index}`}
            cx={x(index)}
            cy={y(value)}
            r="2.6"
            className="chart-dot chart-dot-ebitda"
          />
        ))}
      </svg>
      <div className="portfolio-chart-insight">
        Выручка за горизонт: {fmtMln(result.totals.revenue / 1000)} · EBITDA:{' '}
        {fmtMln(result.totals.ebitda / 1000)}
      </div>
    </section>
  );
}

const DONUT_COLORS = ['#d92332', '#1b1d22', '#9aa0a8', '#6b7079', '#f0a3aa'];

function ProductRevenueDonut({ result }: { result: EngineResult }) {
  const yearData = result.productMetrics[result.productMetrics.length - 1];
  const products = (yearData?.products ?? []).filter((item) => item.revenue > 0);
  const total = products.reduce((sum, item) => sum + item.revenue, 0);
  const radius = 48;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;
  const segments = products.map((item, index) => {
    const share = total > 0 ? item.revenue / total : 0;
    const dash = share * circumference;
    const segment = {
      id: item.productId,
      color: DONUT_COLORS[index % DONUT_COLORS.length],
      dash,
      offset,
    };
    offset += dash;
    return segment;
  });

  return (
    <section className="portfolio-chart-card">
      <div className="portfolio-chart-head">
        <div>
          <h3>Структура выручки по продуктам</h3>
          <p className="muted small">
            {yearData ? `${yearData.year} год · доля в выручке` : 'нет данных'}
          </p>
        </div>
      </div>
      {total > 0 ? (
        <div className="portfolio-donut-wrap">
          <svg
            className="portfolio-donut"
            viewBox="0 0 120 120"
            role="img"
            aria-label="Структура выручки по продуктам"
          >
            <circle
              cx="60"
              cy="60"
              r={radius}
              fill="none"
              stroke="#eef0f3"
              strokeWidth="16"
            />
            {segments.map((segment) => (
              <circle
                key={segment.id}
                cx="60"
                cy="60"
                r={radius}
                fill="none"
                stroke={segment.color}
                strokeWidth="16"
                strokeDasharray={`${segment.dash} ${circumference - segment.dash}`}
                strokeDashoffset={-segment.offset}
                transform="rotate(-90 60 60)"
              />
            ))}
          </svg>
          <ul className="portfolio-donut-legend">
            {products.map((item, index) => (
              <li key={item.productId}>
                <span
                  className="portfolio-donut-dot"
                  style={{
                    background: DONUT_COLORS[index % DONUT_COLORS.length],
                  }}
                />
                <span className="portfolio-donut-name">{item.productName}</span>
                <b>{numberFmt.format(item.revenueSharePct)}%</b>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div className="portfolio-donut-empty">
          Нет данных о выручке за последний год.
        </div>
      )}
      {total > 0 && (
        <div className="portfolio-chart-insight">
          Выручка за {yearData?.year}: {fmtMln(total / 1000)}
        </div>
      )}
    </section>
  );
}

function ScheduleTab({
  record,
  onUpdate,
}: {
  record: ProjectRecord;
  onUpdate: (updater: (portfolio: PortfolioData) => void) => void;
}) {
  const p = record.portfolio;
  const addMilestone = () => {
    onUpdate((portfolio) => {
      const milestone: PortfolioMilestone = {
        title: 'Новый этап',
        date: portfolio.startDate || new Date().toISOString().slice(0, 10),
        status: 'Предстоит',
      };
      portfolio.milestones = [...portfolio.milestones, milestone];
    });
  };
  const updateMilestone = (
    index: number,
    field: keyof PortfolioMilestone,
    value: string,
  ) => {
    onUpdate((portfolio) => {
      const item = portfolio.milestones[index];
      if (item) item[field] = value;
    });
  };
  const removeMilestone = (index: number) => {
    onUpdate((portfolio) => {
      portfolio.milestones = portfolio.milestones.filter((_, i) => i !== index);
    });
  };
  return (
    <div className="portfolio-overview">
      <section className="portfolio-panel">
        <div className="portfolio-panel-head">
          <div>
            <h3>План-график</h3>
            <p className="muted small">
              Контрольные точки и статус их выполнения.
            </p>
          </div>
          <button type="button" className="portfolio-secondary" onClick={addMilestone}>
            + Добавить этап
          </button>
        </div>
        {p.milestones.length === 0 ? (
          <p className="muted">Этапы пока не добавлены.</p>
        ) : (
          <div className="portfolio-edit-table-wrap">
            <table className="portfolio-edit-table">
              <thead>
                <tr>
                  <th>Этап</th>
                  <th>Дата</th>
                  <th>Статус</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {p.milestones.map((milestone, index) => (
                  <tr key={`${index}-${milestone.title}`}>
                    <td>
                      <input
                        value={milestone.title}
                        onChange={(event) =>
                          updateMilestone(index, 'title', event.target.value)
                        }
                      />
                    </td>
                    <td>
                      <input
                        type="date"
                        value={milestone.date}
                        onChange={(event) =>
                          updateMilestone(index, 'date', event.target.value)
                        }
                      />
                    </td>
                    <td>
                      <select
                        value={milestone.status}
                        onChange={(event) =>
                          updateMilestone(index, 'status', event.target.value)
                        }
                      >
                        {MILESTONE_STATUSES.map((status) => (
                          <option key={status} value={status}>
                            {status}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="portfolio-danger-link"
                        onClick={() => removeMilestone(index)}
                      >
                        Удалить
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function RisksTab({
  record,
  onUpdate,
}: {
  record: ProjectRecord;
  onUpdate: (updater: (portfolio: PortfolioData) => void) => void;
}) {
  const p = record.portfolio;
  const addRisk = () => {
    onUpdate((portfolio) => {
      const risk: PortfolioRisk = {
        title: 'Новый риск',
        probability: 'Средняя',
        impact: 'Среднее',
        mitigation: '',
      };
      portfolio.risks = [...portfolio.risks, risk];
    });
  };
  const updateRisk = (
    index: number,
    field: keyof PortfolioRisk,
    value: string,
  ) => {
    onUpdate((portfolio) => {
      const item = portfolio.risks[index];
      if (item) item[field] = value;
    });
  };
  const removeRisk = (index: number) => {
    onUpdate((portfolio) => {
      portfolio.risks = portfolio.risks.filter((_, i) => i !== index);
    });
  };
  return (
    <div className="portfolio-overview">
      <section className="portfolio-panel">
        <div className="portfolio-panel-head">
          <div>
            <h3>Реестр рисков</h3>
            <p className="muted small">
              Вероятность, влияние и меры управления рисками.
            </p>
          </div>
          <button type="button" className="portfolio-secondary" onClick={addRisk}>
            + Добавить риск
          </button>
        </div>
        {p.risks.length === 0 ? (
          <p className="muted">Риски пока не добавлены.</p>
        ) : (
          <div className="portfolio-risk-list">
            {p.risks.map((risk, index) => (
              <div className="portfolio-risk-card" key={`${index}-${risk.title}`}>
                <div className="portfolio-risk-row">
                  <label>
                    Риск
                    <input
                      value={risk.title}
                      onChange={(event) =>
                        updateRisk(index, 'title', event.target.value)
                      }
                    />
                  </label>
                  <label>
                    Вероятность
                    <select
                      value={risk.probability}
                      onChange={(event) =>
                        updateRisk(index, 'probability', event.target.value)
                      }
                    >
                      {RISK_PROBABILITIES.map((item) => (
                        <option key={item} value={item}>
                          {item}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Влияние
                    <select
                      value={risk.impact}
                      onChange={(event) =>
                        updateRisk(index, 'impact', event.target.value)
                      }
                    >
                      {RISK_IMPACTS.map((item) => (
                        <option key={item} value={item}>
                          {item}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    type="button"
                    className="portfolio-danger-link"
                    onClick={() => removeRisk(index)}
                  >
                    Удалить
                  </button>
                </div>
                <label className="portfolio-risk-mitigation">
                  Меры управления
                  <textarea
                    rows={2}
                    value={risk.mitigation}
                    onChange={(event) =>
                      updateRisk(index, 'mitigation', event.target.value)
                    }
                  />
                </label>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function PassportModal({
  initial,
  isNew,
  onSave,
  onClose,
}: {
  initial: PortfolioData;
  isNew: boolean;
  onSave: (portfolio: PortfolioData) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<PortfolioData>(() => structuredClone(initial));
  const [error, setError] = useState('');
  const priorityTotal = PRIORITY_CRITERIA.reduce(
    (sum, criterion) =>
      sum + (draft.criteria?.[criterion.id] ? criterion.weight : 0),
    0,
  );

  const set = <K extends keyof PortfolioData>(
    field: K,
    value: PortfolioData[K],
  ) => {
    setDraft((prev) => ({ ...prev, [field]: value }));
  };

  const submit = () => {
    if (!draft.code.trim()) {
      setError('Укажите код проекта.');
      return;
    }
    if (!draft.name.trim()) {
      setError('Укажите название проекта.');
      return;
    }
    if (!draft.owner.trim()) {
      setError('Укажите куратора проекта.');
      return;
    }
    onSave(draft);
  };

  return (
    <div className="portfolio-modal-backdrop" role="presentation">
      <div className="portfolio-modal" role="dialog" aria-modal="true">
        <div className="portfolio-modal-head">
          <div>
            <div className="eyebrow">
              {isNew ? 'Создание' : 'Редактирование'}
            </div>
            <h2>Паспорт инвестиционного проекта</h2>
          </div>
          <button type="button" className="portfolio-modal-close" onClick={onClose}>
            ×
          </button>
        </div>
        <div className="portfolio-modal-body">
          {error && <div className="portfolio-form-error">{error}</div>}

          <fieldset>
            <legend>Основное</legend>
            <div className="portfolio-form-grid">
              <label>
                Код проекта *
                <input
                  value={draft.code}
                  onChange={(event) => set('code', event.target.value)}
                />
              </label>
              <label className="full">
                Название проекта *
                <input
                  value={draft.name}
                  onChange={(event) => set('name', event.target.value)}
                />
              </label>
              <label>
                Направление
                <select
                  value={draft.direction}
                  onChange={(event) => set('direction', event.target.value)}
                >
                  {PORTFOLIO_DIRECTIONS.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Этап инвестпроекта
                <select
                  value={draft.stage}
                  onChange={(event) => set('stage', event.target.value)}
                >
                  {PORTFOLIO_STAGES.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Статус расчета
                <select
                  value={draft.status}
                  onChange={(event) => set('status', event.target.value)}
                >
                  {PORTFOLIO_STATUSES.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Уровень риска
                <select
                  value={draft.riskLevel}
                  onChange={(event) =>
                    set(
                      'riskLevel',
                      event.target.value as PortfolioData['riskLevel'],
                    )
                  }
                >
                  {PORTFOLIO_RISK_LEVELS.map((item) => (
                    <option key={item.value} value={item.value}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Баллы по ПП 719
                <input
                  type="number"
                  min={0}
                  value={draft.pp719Score}
                  onChange={(event) =>
                    set('pp719Score', Number(event.target.value))
                  }
                />
              </label>
              <label>
                Куратор *
                <input
                  value={draft.owner}
                  onChange={(event) => set('owner', event.target.value)}
                />
              </label>
              <label>
                Предприятие ПАК
                <select
                  value={draft.enterprise}
                  onChange={(event) => set('enterprise', event.target.value)}
                >
                  <option value="">Не выбрано</option>
                  {PORTFOLIO_ENTERPRISES.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Источник финансирования
                <select
                  value={draft.funding}
                  onChange={(event) => set('funding', event.target.value)}
                >
                  {PORTFOLIO_FUNDING.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </fieldset>

          <p className="portfolio-form-note">
            Финансовые показатели — CAPEX, NPV, IRR, окупаемость и
            среднегодовая выручка — рассчитываются в финансовом модуле и
            подтягиваются в карточку проекта автоматически.
          </p>

          <fieldset>
            <legend>Сроки</legend>
            <div className="portfolio-form-grid">
              <label>
                Дата старта
                <input
                  type="date"
                  value={draft.startDate}
                  onChange={(event) => set('startDate', event.target.value)}
                />
              </label>
              <label>
                Дата завершения
                <input
                  type="date"
                  value={draft.endDate}
                  onChange={(event) => set('endDate', event.target.value)}
                />
              </label>
            </div>
          </fieldset>

          <fieldset>
            <legend>Заказчики</legend>
            <div className="portfolio-check-grid">
              {PORTFOLIO_CUSTOMERS.map((customer) => {
                const checked = draft.customers.includes(customer);
                return (
                  <label key={customer} className="portfolio-check">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(event) =>
                        set(
                          'customers',
                          event.target.checked
                            ? [...draft.customers, customer]
                            : draft.customers.filter((item) => item !== customer),
                        )
                      }
                    />
                    {customer}
                  </label>
                );
              })}
            </div>
          </fieldset>

          <fieldset className="portfolio-criteria-fieldset">
            <legend>Критерии приоритезации</legend>
            <div className="portfolio-criteria-editor">
              <div className="portfolio-criteria-list-edit">
                {PRIORITY_CRITERIA.map((criterion) => {
                  const checked = Boolean(draft.criteria?.[criterion.id]);
                  return (
                    <label
                      key={criterion.id}
                      className={`portfolio-criteria-row ${checked ? 'checked' : ''}`}
                      title={criterion.description}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(event) =>
                          set('criteria', {
                            ...draft.criteria,
                            [criterion.id]: event.target.checked,
                          })
                        }
                      />
                      <span className="portfolio-criteria-row-label">
                        {criterion.label}
                      </span>
                      <span className="portfolio-criteria-row-weight">
                        {criterion.weight}%
                      </span>
                    </label>
                  );
                })}
              </div>
              <div className="portfolio-priority-summary">
                <div className="portfolio-priority-summary-label">
                  Итоговый приоритет
                </div>
                <div className="portfolio-priority-summary-value">
                  {priorityTotal}%
                </div>
                <div className="portfolio-priority-summary-sub">из 100%</div>
              </div>
            </div>
          </fieldset>

          <fieldset>
            <legend>Цель и описание</legend>
            <label className="portfolio-textarea-label">
              Цель проекта
              <textarea
                rows={2}
                value={draft.goal}
                onChange={(event) => set('goal', event.target.value)}
              />
            </label>
            <label className="portfolio-textarea-label">
              Описание
              <textarea
                rows={3}
                value={draft.description}
                onChange={(event) => set('description', event.target.value)}
              />
            </label>
          </fieldset>
        </div>
        <div className="portfolio-modal-foot">
          <button type="button" className="portfolio-secondary" onClick={onClose}>
            Отмена
          </button>
          <button type="button" className="portfolio-primary" onClick={submit}>
            Сохранить проект
          </button>
        </div>
      </div>
    </div>
  );
}
