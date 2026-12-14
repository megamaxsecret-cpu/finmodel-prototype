import { useMemo, useState } from 'react';
import { runModel } from '../engine';
import type {
  EngineResult,
  PortfolioData,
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
  PORTFOLIO_PRIORITIES,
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
  effect: number;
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

function fmtMonths(value: number): string {
  return value > 0 ? `${Math.round(value)} мес.` : '—';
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
  if (status === 'В работе') return 'active';
  if (status === 'Утверждён') return 'approved';
  if (status === 'Завершён') return 'done';
  if (status === 'Отклонён') return 'rejected';
  if (status === 'Приостановлен') return 'paused';
  if (status === 'На рассмотрении') return 'review';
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
      effect: result.totals.ebitda / years / 1000,
      source: 'model',
    };
  }
  return {
    budget: record.portfolio.budget,
    npv: record.portfolio.npv,
    irr: record.portfolio.irr,
    payback: record.portfolio.payback,
    effect: record.portfolio.effect,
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
      if (record.portfolio.status === 'В работе' || record.portfolio.status === 'Утверждён') {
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
            <div className="portfolio-kpi-label">Активных / утверждённых</div>
            <div className="portfolio-kpi-value">{stats.active}</div>
            <div className="portfolio-kpi-hint">в работе или утверждены</div>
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
                <th>Направление</th>
                <th>Этап</th>
                <th>Статус</th>
                <th>Приоритет</th>
                <th>Куратор</th>
                <th>CAPEX</th>
                <th>NPV</th>
                <th>IRR</th>
                <th>Окупаемость</th>
                <th>Риск</th>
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
                    <td>{p.direction}</td>
                    <td>{p.stage}</td>
                    <td>
                      <span className={`portfolio-pill ${statusClass(p.status)}`}>
                        {p.status}
                      </span>
                    </td>
                    <td>{p.priority}</td>
                    <td>{p.owner || '—'}</td>
                    <td className="num">{numberFmt.format(m.budget)}</td>
                    <td className={`num ${m.npv < 0 ? 'neg' : ''}`}>
                      {numberFmt.format(m.npv)}
                    </td>
                    <td className="num">{fmtPct(m.irr)}</td>
                    <td className="num">{fmtMonths(m.payback)}</td>
                    <td>
                      <span className={`portfolio-risk-dot ${p.riskLevel}`} />
                      {riskLabel(p.riskLevel)}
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
                  <td colSpan={13} className="portfolio-empty">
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
  tab,
  onTab,
  onBack,
  onEdit,
  onOpenModel,
  onUpdate,
}: {
  record: ProjectRecord;
  metrics: PortfolioMetrics;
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
    { id: 'overview', label: 'Обзор' },
    { id: 'economics', label: 'Экономика' },
    { id: 'schedule', label: 'План-график', count: milestoneCount },
    { id: 'risks', label: 'Риски', count: riskCount },
  ];

  return (
    <div className="portfolio-page">
      <button type="button" className="portfolio-back" onClick={onBack}>
        ← Реестр инвестиционных проектов
      </button>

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
              <span className="portfolio-pill neutral">{p.priority} приоритет</span>
              <span className={`portfolio-pill risk-${p.riskLevel}`}>
                Риск: {riskLabel(p.riskLevel).toLowerCase()}
              </span>
            </div>
          </div>
          <div className="portfolio-hero-actions">
            <button type="button" className="portfolio-secondary" onClick={onEdit}>
              Редактировать паспорт
            </button>
            <button type="button" className="portfolio-primary" onClick={onOpenModel}>
              Открыть финмодель →
            </button>
          </div>
        </div>

        <div className="portfolio-meta-grid">
          <Meta label="Этап инвестпроекта" value={p.stage} />
          <Meta label="Куратор" value={p.owner || '—'} />
          <Meta label="Заказчики" value={p.customers.join(', ') || '—'} />
          <Meta label="Предприятие ПАК" value={p.enterprise || '—'} />
          <Meta label="Финансирование" value={p.funding || '—'} />
          <Meta label="Обновлён" value={fmtDate(p.updatedAt)} />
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
          value={fmtMonths(metrics.payback)}
          hint="простой срок"
        />
        <Metric
          label="Годовой эффект"
          value={fmtMln(metrics.effect)}
          hint="после выхода на мощность"
        />
      </section>

      <section className="portfolio-priority">
        <div className="portfolio-priority-head">
          <div>
            <div className="eyebrow">Приоритезация</div>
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
          <OverviewTab record={record} onUpdate={onUpdate} />
        )}
        {tab === 'economics' && (
          <EconomicsTab record={record} metrics={metrics} />
        )}
        {tab === 'schedule' && (
          <ScheduleTab record={record} onUpdate={onUpdate} />
        )}
        {tab === 'risks' && <RisksTab record={record} onUpdate={onUpdate} />}
      </div>
    </div>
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

function OverviewTab({
  record,
  onUpdate,
}: {
  record: ProjectRecord;
  onUpdate: (updater: (portfolio: PortfolioData) => void) => void;
}) {
  const p = record.portfolio;
  return (
    <div className="portfolio-overview">
      <section className="portfolio-panel">
        <h3>О проекте</h3>
        <div className="portfolio-field-label">Цель проекта</div>
        <p>{p.goal || 'Цель проекта пока не описана.'}</p>
        <div className="portfolio-field-label">Описание</div>
        <p>{p.description || 'Описание проекта пока не заполнено.'}</p>
      </section>

      <section className="portfolio-panel">
        <h3>Заказчики</h3>
        <div className="portfolio-customer-logos">
          {p.customers.length === 0 && (
            <span className="muted">Заказчики не выбраны.</span>
          )}
          {p.customers.map((customer) => (
            <div key={customer} className="portfolio-customer">
              {CUSTOMER_LOGOS[customer] ? (
                <img src={CUSTOMER_LOGOS[customer]} alt={customer} />
              ) : (
                <span className="portfolio-customer-fallback">
                  {customer.slice(0, 1)}
                </span>
              )}
              <span>{customer}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="portfolio-panel">
        <h3>Ключевые параметры</h3>
        <div className="portfolio-detail-grid">
          <Meta label="Направление" value={p.direction} />
          <Meta label="Этап" value={p.stage} />
          <Meta label="Предприятие" value={p.enterprise || '—'} />
          <Meta label="Источник финансирования" value={p.funding || '—'} />
          <Meta label="Старт" value={fmtDate(p.startDate)} />
          <Meta label="Завершение" value={fmtDate(p.endDate)} />
          <Meta label="Баллы по ПП 719" value={String(p.pp719Score)} />
          <Meta label="Куратор" value={p.owner || '—'} />
        </div>
        <div className="toolbar">
          <button
            type="button"
            onClick={() => {
              onUpdate((portfolio) => {
                portfolio.goal = window.prompt(
                  'Цель проекта',
                  portfolio.goal,
                ) ?? portfolio.goal;
              });
            }}
          >
            Изменить цель
          </button>
          <button
            type="button"
            onClick={() => {
              onUpdate((portfolio) => {
                portfolio.description = window.prompt(
                  'Описание проекта',
                  portfolio.description,
                ) ?? portfolio.description;
              });
            }}
          >
            Изменить описание
          </button>
        </div>
      </section>
    </div>
  );
}

function EconomicsTab({
  record,
  metrics,
}: {
  record: ProjectRecord;
  metrics: PortfolioMetrics;
}) {
  const p = record.portfolio;
  const sourceText =
    metrics.source === 'model'
      ? 'CAPEX, NPV, IRR, окупаемость и эффект рассчитаны финансовой моделью.'
      : 'Показатели взяты из паспорта проекта. После заполнения финансовой модели они обновятся автоматически.';
  return (
    <div className="portfolio-overview">
      <section className="portfolio-panel">
        <h3>Экономика проекта</h3>
        <p className="muted small">{sourceText}</p>
        <div className="portfolio-economics-grid">
          <Meta label="CAPEX" value={fmtMln(metrics.budget)} />
          <Meta label="Освоено" value={fmtMln(p.spent)} />
          <Meta label="Годовой эффект" value={fmtMln(metrics.effect)} />
          <Meta label="NPV" value={fmtMln(metrics.npv)} />
          <Meta label="IRR" value={fmtPct(metrics.irr)} />
          <Meta label="Окупаемость" value={fmtMonths(metrics.payback)} />
          <Meta label="Бюджет по паспорту" value={fmtMln(p.budget)} />
          <Meta label="Баллы по ПП 719" value={String(p.pp719Score)} />
        </div>
      </section>
      <section className="portfolio-panel">
        <h3>Связь с финансовой моделью</h3>
        <p>
          Проект использует финансовую модель из раздела «Отчёты» и «Ввод
          данных». Изменения в модели автоматически обновляют CAPEX, NPV, IRR,
          окупаемость и годовой эффект в портфеле.
        </p>
        <p className="muted small">
          В финансовой модели ведётся детальный расчёт P&L, Cash Flow, FCFF/FCFE,
          баланса и версий расчёта.
        </p>
      </section>
    </div>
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
            <div className="eyebrow">Паспорт проекта</div>
            <h2>{isNew ? 'Новый проект' : 'Редактирование паспорта'}</h2>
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
                Статус проекта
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
                Уровень приоритета
                <select
                  value={draft.priority}
                  onChange={(event) => set('priority', event.target.value)}
                >
                  {PORTFOLIO_PRIORITIES.map((item) => (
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

          <fieldset>
            <legend>Экономика</legend>
            <div className="portfolio-form-grid three">
              <label>
                CAPEX, млн ₽
                <input
                  type="number"
                  step="0.1"
                  value={draft.budget}
                  onChange={(event) => set('budget', Number(event.target.value))}
                />
              </label>
              <label>
                Освоено, млн ₽
                <input
                  type="number"
                  step="0.1"
                  value={draft.spent}
                  onChange={(event) => set('spent', Number(event.target.value))}
                />
              </label>
              <label>
                Годовой эффект, млн ₽
                <input
                  type="number"
                  step="0.1"
                  value={draft.effect}
                  onChange={(event) => set('effect', Number(event.target.value))}
                />
              </label>
              <label>
                NPV, млн ₽
                <input
                  type="number"
                  step="0.1"
                  value={draft.npv}
                  onChange={(event) => set('npv', Number(event.target.value))}
                />
              </label>
              <label>
                IRR, %
                <input
                  type="number"
                  step="0.1"
                  value={draft.irr}
                  onChange={(event) => set('irr', Number(event.target.value))}
                />
              </label>
              <label>
                Окупаемость, мес.
                <input
                  type="number"
                  step="1"
                  value={draft.payback}
                  onChange={(event) =>
                    set('payback', Number(event.target.value))
                  }
                />
              </label>
            </div>
          </fieldset>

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

          <fieldset>
            <legend>Критерии приоритезации</legend>
            <div className="portfolio-criteria-edit">
              {PRIORITY_CRITERIA.map((criterion) => (
                <label key={criterion.id} title={criterion.description}>
                  <input
                    type="checkbox"
                    checked={Boolean(draft.criteria?.[criterion.id])}
                    onChange={(event) =>
                      set('criteria', {
                        ...draft.criteria,
                        [criterion.id]: event.target.checked,
                      })
                    }
                  />
                  <span>
                    {criterion.label}
                    <small>+{criterion.weight}%</small>
                  </span>
                </label>
              ))}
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
