import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type MouseEvent as ReactMouseEvent,
} from 'react';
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

const COLUMN_WIDTHS_KEY = 'finmodel-portfolio-column-widths-v1';
const DEFAULT_CRITERION_WIDTH = 120;

const DEFAULT_COLUMN_WIDTHS: Record<string, number> = {
  code: 84,
  project: 200,
  enterprise: 115,
  stage: 170,
  status: 136,
  owner: 111,
  capex: 60,
  npv: 64,
  irr: 62,
  payback: 113,
  pp719: 95,
  risk: 50,
  priority: 104,
  actions: 50,
};

const MIN_COLUMN_WIDTHS: Record<string, number> = {
  code: 68,
  project: 150,
  enterprise: 95,
  stage: 120,
  status: 118,
  owner: 85,
  capex: 62,
  npv: 66,
  irr: 56,
  payback: 82,
  pp719: 66,
  risk: 56,
  criterion: 76,
  priority: 86,
  actions: 50,
};

function loadColumnWidths(): Record<string, number> {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(COLUMN_WIDTHS_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    const result: Record<string, number> = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
        result[key] = value;
      }
    }
    return result;
  } catch {
    return {};
  }
}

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
  const [enterpriseFilter, setEnterpriseFilter] = useState('all');
  const [customerFilters, setCustomerFilters] = useState<string[]>([]);
  const [stageFilter, setStageFilter] = useState('all');
  const [criteriaVisible, setCriteriaVisible] = useState(false);
  const [columnWidths, setColumnWidths] =
    useState<Record<string, number>>(loadColumnWidths);
  const [passportOpen, setPassportOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [passportDraft, setPassportDraft] = useState<PortfolioData | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(COLUMN_WIDTHS_KEY, JSON.stringify(columnWidths));
    } catch {
      // Настройка ширины столбцов не критична, если хранилище недоступно.
    }
  }, [columnWidths]);

  const columnWidthFor = (columnId: string): number =>
    columnWidths[columnId] ??
    DEFAULT_COLUMN_WIDTHS[columnId] ??
    DEFAULT_CRITERION_WIDTH;

  const visibleColumnIds = useMemo(() => {
    const ids = [
      'code',
      'project',
      'enterprise',
      'capex',
      'npv',
      'irr',
      'payback',
      'pp719',
      'risk',
    ];
    if (criteriaVisible) {
      for (const criterion of PRIORITY_CRITERIA) {
        ids.push(`criterion:${criterion.id}`);
      }
    }
    ids.push('priority', 'stage', 'actions');
    return ids;
  }, [criteriaVisible]);

  const tableWidth = visibleColumnIds.reduce(
    (sum, columnId) => sum + columnWidthFor(columnId),
    0,
  );

  const startColumnResize = (
    event: ReactMouseEvent<HTMLSpanElement>,
    columnId: string,
  ) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const handle = event.currentTarget;
    const header = handle.closest('th');
    const startWidth = header
      ? header.getBoundingClientRect().width
      : columnWidthFor(columnId);
    const startX = event.clientX;
    const minWidth =
      MIN_COLUMN_WIDTHS[columnId] ?? MIN_COLUMN_WIDTHS.criterion;

    const onMove = (moveEvent: MouseEvent) => {
      const nextWidth = Math.max(
        minWidth,
        Math.round(startWidth + moveEvent.clientX - startX),
      );
      setColumnWidths((prev) => ({ ...prev, [columnId]: nextWidth }));
    };
    const onUp = () => {
      handle.classList.remove('active');
      document.body.classList.remove('portfolio-col-resizing');
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };

    handle.classList.add('active');
    document.body.classList.add('portfolio-col-resizing');
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const resetColumnWidth = (
    event: ReactMouseEvent<HTMLSpanElement>,
    columnId: string,
  ) => {
    event.preventDefault();
    event.stopPropagation();
    setColumnWidths((prev) => {
      const next = { ...prev };
      delete next[columnId];
      return next;
    });
  };

  const resizeHandle = (columnId: string) => (
    <span
      className="portfolio-col-resizer"
      onMouseDown={(event) => startColumnResize(event, columnId)}
      onDoubleClick={(event) => resetColumnWidth(event, columnId)}
      title="Потяните, чтобы изменить ширину столбца. Двойной клик — сбросить"
      aria-hidden="true"
    />
  );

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
    if (enterpriseFilter !== 'all' && p.enterprise !== enterpriseFilter) {
      return false;
    }
    if (
      customerFilters.length > 0 &&
      !customerFilters.some((customer) => p.customers.includes(customer))
    ) {
      return false;
    }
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
            <h2>Портфель инвестиционных проектов</h2>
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
            value={enterpriseFilter}
            onChange={(event) => setEnterpriseFilter(event.target.value)}
            aria-label="Предприятие ПАК"
          >
            <option value="all">Все предприятия ПАК</option>
            {PORTFOLIO_ENTERPRISES.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
          <CustomerMultiSelect
            options={PORTFOLIO_CUSTOMERS}
            selected={customerFilters}
            onChange={setCustomerFilters}
          />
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
              setEnterpriseFilter('all');
              setCustomerFilters([]);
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
          <table
            className="portfolio-table"
            style={{
              width: tableWidth,
              minWidth: '100%',
              tableLayout: 'fixed',
            }}
          >
            <colgroup>
              {visibleColumnIds.map((columnId) => (
                <col
                  key={columnId}
                  style={{ width: columnWidthFor(columnId) }}
                />
              ))}
            </colgroup>
            <thead>
              <tr>
                <th>
                  Код
                  {resizeHandle('code')}
                </th>
                <th>
                  Проект
                  {resizeHandle('project')}
                </th>
                <th>
                  Предприятие ПАК
                  {resizeHandle('enterprise')}
                </th>
                <th>
                  CAPEX
                  {resizeHandle('capex')}
                </th>
                <th>
                  NPV
                  {resizeHandle('npv')}
                </th>
                <th>
                  IRR
                  {resizeHandle('irr')}
                </th>
                <th>
                  Окупаемость, лет
                  {resizeHandle('payback')}
                </th>
                <th>
                  Баллы ПП 719
                  {resizeHandle('pp719')}
                </th>
                <th className="portfolio-risk-th">
                  Риск
                  {resizeHandle('risk')}
                </th>
                {criteriaVisible &&
                  PRIORITY_CRITERIA.map((criterion) => (
                    <th key={criterion.id} className="portfolio-criteria-th">
                      <span>{criterion.label}</span>
                      <small>{criterion.weight}%</small>
                      {resizeHandle(`criterion:${criterion.id}`)}
                    </th>
                  ))}
                <th className="portfolio-priority-th">
                  Итоговый приоритет
                  {resizeHandle('priority')}
                </th>
                <th>
                  Этап
                  {resizeHandle('stage')}
                </th>
                <th aria-label="Действия" />
              </tr>
            </thead>
            <tbody>
              {filtered.map((record) => {
                const p = record.portfolio;
                const m = metricsFor(record, results.get(record.id));
                return (
                  <tr
                    key={record.id}
                    className={
                      p.status === 'Черновик' ? 'portfolio-row-draft' : undefined
                    }
                    onDoubleClick={() => openCard(record.id)}
                    title="Двойной клик — открыть карточку проекта"
                  >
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
                    <td className="num portfolio-metric-cell">
                      {numberFmt.format(m.budget)}
                    </td>
                    <td
                      className={`num portfolio-metric-cell ${m.npv < 0 ? 'neg' : ''}`}
                    >
                      {numberFmt.format(m.npv)}
                    </td>
                    <td className="num portfolio-metric-cell">
                      {fmtPct(m.irr)}
                    </td>
                    <td className="num portfolio-metric-cell">
                      {fmtPayback(m.payback)}
                    </td>
                    <td className="num">{p.pp719Score}</td>
                    <td className="portfolio-risk-cell">
                      <RiskIcon level={p.riskLevel} />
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
                      <span className="portfolio-priority-badge">
                        {priorityScore(p)}%
                      </span>
                    </td>
                    <td>{p.stage}</td>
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
                      12 + (criteriaVisible ? PRIORITY_CRITERIA.length : 0)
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
  const score = priorityScore(p);
  const [milestonesOpen, setMilestonesOpen] = useState(false);
  const [risksOpen, setRisksOpen] = useState(false);
  const totalEbit = result.rows.reduce((sum, row) => sum + row.ebit, 0);
  const ebitMarginPct =
    result.totals.revenue !== 0
      ? (totalEbit / result.totals.revenue) * 100
      : 0;
  const totalMarginalProfit = result.rows.reduce(
    (sum, row) => sum + row.marginalProfit,
    0,
  );
  const marginalMarginPct =
    result.totals.revenue !== 0
      ? (totalMarginalProfit / result.totals.revenue) * 100
      : 0;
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
      <div className="portfolio-card-nav">
        <button
          type="button"
          className="portfolio-back"
          onClick={onBack}
          title="Вернуться в реестр инвестиционных проектов"
          aria-label="Вернуться в реестр инвестиционных проектов"
        >
          ←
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
      </div>

      <div className="portfolio-tab-panel">
        {tab === 'overview' && (
          <div className="portfolio-general">
            <div className="portfolio-overview-left">
        <section className="portfolio-hero">
          <div className="portfolio-hero-top">
            <div className="portfolio-hero-info">
              <div className="eyebrow">{p.code}</div>
              <h2>{record.data.project.name}</h2>
              <div className="portfolio-hero-enterprise">
                <MetaIcon kind="enterprise" />
                <span>{p.enterprise || '—'}</span>
              </div>
            </div>
            <div className="portfolio-hero-kpis">
              <div className="portfolio-hero-kpi">
                <div className="portfolio-hero-kpi-label">
                  Размер инвестиций
                </div>
                <div className="portfolio-hero-kpi-value">
                  {fmtMln(metrics.budget)}
                </div>
                <div className="portfolio-hero-kpi-hint">
                  {metrics.source === 'model'
                    ? 'из финансовой модели'
                    : 'из паспорта проекта'}
                </div>
              </div>
              <div className="portfolio-hero-kpi">
                <div className="portfolio-hero-kpi-label">IRR</div>
                <div className="portfolio-hero-kpi-value">
                  {fmtPct(metrics.irr)}
                </div>
                <div className="portfolio-hero-kpi-hint">
                  внутренняя норма доходности
                </div>
              </div>
              <div className="portfolio-hero-kpi">
                <div className="portfolio-hero-kpi-label">
                  Рентабельность по EBIT
                </div>
                <div className="portfolio-hero-kpi-value">
                  {fmtPct(ebitMarginPct)}
                </div>
                <div className="portfolio-hero-kpi-hint">
                  доля EBIT в выручке
                </div>
              </div>
              <div className="portfolio-hero-kpi">
                <div className="portfolio-hero-kpi-label">
                  Рентабельность по маржинальной прибыли
                </div>
                <div className="portfolio-hero-kpi-value">
                  {fmtPct(marginalMarginPct)}
                </div>
                <div className="portfolio-hero-kpi-hint">
                  доля маржинальной прибыли в выручке
                </div>
              </div>
            </div>
          </div>

          <div className="portfolio-info-row">
            <div className="portfolio-info-left">
              <div className="portfolio-field">
                <div className="portfolio-field-label">
                  <MetaIcon kind="pp719" />
                  Баллы по ПП 719
                </div>
                <div className="portfolio-field-value portfolio-pp719">
                  {p.pp719Score}
                </div>
              </div>

            </div>

            <div className="portfolio-info-texts">
              <div className="portfolio-info-text">
                <div className="portfolio-field-label">Цель проекта</div>
                <p>{p.goal || 'Цель проекта пока не описана.'}</p>
              </div>
              <div className="portfolio-info-text">
                <div className="portfolio-field-label">Описание</div>
                <p>{p.description || 'Описание проекта пока не заполнено.'}</p>
              </div>
            </div>
          </div>
        </section>

        <RoadmapTimeline
          milestones={p.milestones}
          startDate={p.startDate}
          endDate={p.endDate}
          onEdit={() => setMilestonesOpen(true)}
        />

        <KeyRisksPanel
          risks={p.risks}
          onEdit={() => setRisksOpen(true)}
        />
            </div>

            <div className="portfolio-overview-right">
        <section className="portfolio-panel portfolio-customers-panel">
          <div className="portfolio-panel-head">
            <div className="portfolio-section-heading">
              <MetaIcon kind="customers" />
              <h3>Заказчики</h3>
            </div>
            <button
              type="button"
              className="portfolio-gallery-edit"
              onClick={onEdit}
              title="Редактировать паспорт"
              aria-label="Редактировать паспорт"
            >
              ✎
            </button>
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
        </section>

        <OverviewTab record={record} onUpdate={onUpdate} />

        <section className="portfolio-priority portfolio-overview-criteria">
          <div className="portfolio-section-heading portfolio-criteria-heading">
            <MetaIcon kind="criteria" />
            <h3>Критерии приоритезации</h3>
          </div>
          <div className="portfolio-criteria-editor">
            <div className="portfolio-criteria-list-edit">
              {PRIORITY_CRITERIA.map((criterion) => {
                const yes = Boolean(p.criteria?.[criterion.id]);
                return (
                  <div
                    key={criterion.id}
                    className={`portfolio-criteria-row portfolio-criteria-row-readonly ${yes ? 'checked' : ''}`}
                    title={criterion.description}
                  >
                    <span
                      className={`portfolio-criteria-check ${yes ? 'checked' : ''}`}
                      aria-hidden="true"
                    >
                      {yes && (
                        <svg viewBox="0 0 16 16">
                          <path d="m3.2 8.4 3 3 6.6-6.8" />
                        </svg>
                      )}
                    </span>
                    <span className="portfolio-criteria-row-label">
                      {criterion.label}
                    </span>
                    <span className="portfolio-criteria-row-weight">
                      {criterion.weight}%
                    </span>
                  </div>
                );
              })}
            </div>
            <div className="portfolio-priority-summary">
              <div className="portfolio-priority-summary-label">
                Итоговый приоритет
              </div>
              <div className="portfolio-priority-summary-value">{score}%</div>
              <div className="portfolio-priority-summary-sub">из 100%</div>
            </div>
          </div>
        </section>
            </div>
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
      {milestonesOpen && (
        <MilestonesModal
          milestones={p.milestones}
          startDate={p.startDate}
          onSave={(next) => {
            onUpdate((portfolio) => {
              portfolio.milestones = next;
            });
            setMilestonesOpen(false);
          }}
          onClose={() => setMilestonesOpen(false)}
        />
      )}
      {risksOpen && (
        <RisksModal
          risks={p.risks}
          onSave={(next) => {
            onUpdate((portfolio) => {
              portfolio.risks = next;
            });
            setRisksOpen(false);
          }}
          onClose={() => setRisksOpen(false)}
        />
      )}
    </div>
  );
}

function parseMilestoneDate(value: string): number | null {
  if (!value) return null;
  const parsed = Date.parse(`${value.slice(0, 10)}T00:00:00`);
  return Number.isNaN(parsed) ? null : parsed;
}

function formatRoadmapDate(timestamp: number): string {
  const date = new Date(timestamp);
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${day}.${month}.${date.getFullYear()}`;
}

function milestoneColor(status: string): string {
  if (status === 'Выполнено') return '#16a34a';
  if (status === 'В работе') return '#d92332';
  return '#9ca3af';
}

function roadmapTitleLines(title: string, maxChars = 18): string[] {
  const words = title.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return ['—'];
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (!current || candidate.length <= maxChars) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function milestonesWord(count: number): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return 'веха';
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
    return 'вехи';
  }
  return 'вех';
}

function RoadmapTimeline({
  milestones,
  startDate,
  endDate,
  onEdit,
}: {
  milestones: PortfolioMilestone[];
  startDate: string;
  endDate: string;
  onEdit: () => void;
}) {
  const items = milestones
    .map((milestone) => ({
      ...milestone,
      ts: parseMilestoneDate(milestone.date),
    }))
    .filter(
      (milestone): milestone is PortfolioMilestone & { ts: number } =>
        milestone.ts !== null,
    )
    .sort((a, b) => a.ts - b.ts);

  const width = 827;
  const xStart = 70;
  const xEnd = 755;
  const lineY = 56;

  const header = (
    <div className="portfolio-roadmap-head">
      <div className="portfolio-section-heading">
        <MetaIcon kind="criteria" />
        <h3>Дорожная карта проекта</h3>
      </div>
      <div className="portfolio-roadmap-head-right">
        {items.length > 0 && (
          <span className="portfolio-roadmap-meta">
            {`${new Date(items[0].ts).getFullYear()}–${new Date(
              items[items.length - 1].ts,
            ).getFullYear()}`}{' '}
            · {items.length} {milestonesWord(items.length)}
          </span>
        )}
        <button
          type="button"
          className="portfolio-gallery-edit"
          onClick={onEdit}
          title="Редактировать вехи во вкладке «План-график»"
          aria-label="Редактировать вехи во вкладке «План-график»"
        >
          ✎
        </button>
      </div>
    </div>
  );

  if (items.length === 0) {
    return (
      <section className="portfolio-panel portfolio-placeholder-panel portfolio-roadmap-panel">
        {header}
        <div className="portfolio-roadmap-empty">
          <div>Ключевые вехи пока не добавлены</div>
          <span>Добавьте их во вкладке «План-график»</span>
        </div>
      </section>
    );
  }

  const parsedStart = parseMilestoneDate(startDate);
  const parsedEnd = parseMilestoneDate(endDate);
  const timestamps = [
    ...items.map((item) => item.ts),
    ...(parsedStart !== null ? [parsedStart] : []),
    ...(parsedEnd !== null ? [parsedEnd] : []),
  ];
  const minTs = Math.min(...timestamps);
  let maxTs = Math.max(...timestamps);
  if (maxTs <= minTs) maxTs = minTs + 365 * 24 * 60 * 60 * 1000;

  const xFor = (timestamp: number) =>
    xStart + ((timestamp - minTs) / (maxTs - minTs)) * (xEnd - xStart);

  const rawXs = items.map((item) => xFor(item.ts));
  const minGap = Math.min(
    170,
    (xEnd - xStart) / Math.max(1, items.length - 1),
  );
  const spacedXs = [...rawXs];
  for (let index = 1; index < spacedXs.length; index += 1) {
    spacedXs[index] = Math.max(
      spacedXs[index],
      spacedXs[index - 1] + minGap,
    );
  }
  if (spacedXs.length > 0 && spacedXs[spacedXs.length - 1] > xEnd) {
    spacedXs[spacedXs.length - 1] = xEnd;
    for (let index = spacedXs.length - 2; index >= 0; index -= 1) {
      spacedXs[index] = Math.min(
        spacedXs[index],
        spacedXs[index + 1] - minGap,
      );
    }
  }
  if (spacedXs.length > 0 && spacedXs[0] < xStart) {
    const shift = xStart - spacedXs[0];
    for (let index = 0; index < spacedXs.length; index += 1) {
      spacedXs[index] = Math.min(xEnd, spacedXs[index] + shift);
    }
  }

  const nodes = items.map((item, index) => {
    const x = spacedXs[index];
    const lines = roadmapTitleLines(item.title);
    const color = milestoneColor(item.status);
    return {
      ...item,
      x,
      lines,
      color,
      labelX: x,
      labelAnchor: 'middle' as const,
    };
  });

  const doneNodes = nodes.filter((node) => node.status === 'Выполнено');
  const lastDoneX =
    doneNodes.length > 0
      ? Math.max(...doneNodes.map((node) => node.x))
      : xStart;
  const activeNode = nodes.find(
    (node) => node.status === 'В работе' && node.x > lastDoneX,
  );

  const maxLines = Math.max(...nodes.map((node) => node.lines.length));
  const titleStartY = 126;
  const statusY = titleStartY + (maxLines - 1) * 14 + 18;
  const svgHeight = statusY + 16;

  const nextMilestone =
    nodes.find((node) => node.status !== 'Выполнено') ?? nodes[nodes.length - 1];

  const yearStart = new Date(Math.min(minTs, ...items.map((i) => i.ts))).getFullYear();
  const yearEnd = new Date(Math.max(maxTs, ...items.map((i) => i.ts))).getFullYear();
  const rangeLabel = yearStart === yearEnd ? `${yearStart}` : `${yearStart}–${yearEnd}`;

  return (
    <section className="portfolio-panel portfolio-placeholder-panel portfolio-roadmap-panel">
      <div className="portfolio-roadmap-head">
        <div className="portfolio-section-heading">
          <MetaIcon kind="criteria" />
          <h3>Дорожная карта проекта</h3>
        </div>
        <div className="portfolio-roadmap-head-right">
          <span className="portfolio-roadmap-meta">
            {rangeLabel} · {items.length} {milestonesWord(items.length)}
          </span>
          <button
            type="button"
            className="portfolio-gallery-edit"
            onClick={onEdit}
            title="Редактировать вехи во вкладке «План-график»"
            aria-label="Редактировать вехи во вкладке «План-график»"
          >
            ✎
          </button>
        </div>
      </div>

      <svg
        className="portfolio-roadmap-svg"
        viewBox={`0 0 ${width} ${svgHeight}`}
        role="img"
        aria-label="Дорожная карта проекта"
      >
        <line
          x1={xStart}
          y1={lineY}
          x2={xEnd}
          y2={lineY}
          stroke="#e5e7eb"
          strokeWidth="3"
          strokeLinecap="round"
        />
        {lastDoneX > xStart && (
          <line
            x1={xStart}
            y1={lineY}
            x2={lastDoneX}
            y2={lineY}
            stroke="#16a34a"
            strokeWidth="3"
            strokeLinecap="round"
          />
        )}
        {activeNode && activeNode.x > xStart && (
          <line
            x1={Math.max(xStart, lastDoneX)}
            y1={lineY}
            x2={activeNode.x}
            y2={lineY}
            stroke="#d92332"
            strokeWidth="3"
            strokeLinecap="round"
          />
        )}

        {nodes.map((node) => (
          <line
            key={`connector-${node.ts}-${node.title}`}
            x1={node.x}
            y1={lineY + 10}
            x2={node.x}
            y2={lineY + 30}
            stroke="#e5e7eb"
            strokeWidth="1"
          />
        ))}

        {nodes.map((node) => {
          if (node.status === 'Выполнено') {
            return (
              <g key={`node-${node.ts}-${node.title}`}>
                <circle cx={node.x} cy={lineY} r="9" fill="#16a34a" />
                <path
                  d={`m${node.x - 3.6} ${lineY + 0.2} 2.5 2.5 4.8-5`}
                  fill="none"
                  stroke="#ffffff"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </g>
            );
          }
          if (node.status === 'В работе') {
            return (
              <g key={`node-${node.ts}-${node.title}`}>
                <circle
                  cx={node.x}
                  cy={lineY}
                  r="13"
                  fill="#d92332"
                  opacity="0.14"
                />
                <circle
                  cx={node.x}
                  cy={lineY}
                  r="8"
                  fill="#ffffff"
                  stroke="#d92332"
                  strokeWidth="2.6"
                />
                <circle cx={node.x} cy={lineY} r="3" fill="#d92332" />
              </g>
            );
          }
          return (
            <circle
              key={`node-${node.ts}-${node.title}`}
              cx={node.x}
              cy={lineY}
              r="8"
              fill="#ffffff"
              stroke="#9ca3af"
              strokeWidth="2.2"
            />
          );
        })}

        {nodes.map((node) => (
          <g key={`labels-${node.ts}-${node.title}`}>
            <text
              x={node.labelX}
              y="108"
              textAnchor={node.labelAnchor}
              fontSize="11"
              fontWeight="500"
              fill="#9ca3af"
            >
              {formatRoadmapDate(node.ts)}
            </text>
            {node.lines.map((line, index) => (
              <text
                key={index}
                x={node.labelX}
                y={titleStartY + index * 14}
                textAnchor={node.labelAnchor}
                fontSize="12.5"
                fontWeight="600"
                fill="#1f2937"
              >
                {line}
              </text>
            ))}
            <text
              x={node.labelX}
              y={titleStartY + (node.lines.length - 1) * 14 + 18}
              textAnchor={node.labelAnchor}
              fontSize="10.5"
              fontWeight="600"
              fill={node.color}
            >
              {node.status}
            </text>
          </g>
        ))}
      </svg>

      <div className="portfolio-roadmap-footer">
        <span
          className="portfolio-roadmap-dot"
          style={{ background: nextMilestone.color }}
        />
        {nextMilestone.status !== 'Выполнено' ? 'Ближайшая веха: ' : 'Последняя веха: '}
        <b>{nextMilestone.title}</b> — {formatRoadmapDate(nextMilestone.ts)}
      </div>
    </section>
  );
}

function MilestonesModal({
  milestones,
  startDate,
  onSave,
  onClose,
}: {
  milestones: PortfolioMilestone[];
  startDate: string;
  onSave: (milestones: PortfolioMilestone[]) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<PortfolioMilestone[]>(() =>
    structuredClone(milestones),
  );
  const [error, setError] = useState('');

  const addRow = () => {
    setDraft((prev) => [
      ...prev,
      {
        title: 'Новый этап',
        date: startDate || new Date().toISOString().slice(0, 10),
        status: 'Предстоит',
      },
    ]);
    setError('');
  };

  const updateRow = (
    index: number,
    field: keyof PortfolioMilestone,
    value: string,
  ) => {
    setDraft((prev) =>
      prev.map((item, itemIndex) =>
        itemIndex === index ? { ...item, [field]: value } : item,
      ),
    );
  };

  const removeRow = (index: number) => {
    setDraft((prev) => prev.filter((_, itemIndex) => itemIndex !== index));
  };

  const save = () => {
    if (draft.some((item) => !item.title.trim())) {
      setError('Укажите название каждого этапа.');
      return;
    }
    if (draft.some((item) => !item.date)) {
      setError('Укажите дату для каждого этапа.');
      return;
    }
    const next = draft
      .map((item) => ({
        ...item,
        title: item.title.trim(),
        status: MILESTONE_STATUSES.includes(item.status)
          ? item.status
          : 'Предстоит',
      }))
      .sort((a, b) => a.date.localeCompare(b.date));
    onSave(next);
  };

  return (
    <div className="portfolio-modal-backdrop" role="presentation">
      <div
        className="portfolio-modal portfolio-milestones-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Редактирование ключевых вех"
      >
        <div className="portfolio-modal-head">
          <div>
            <div className="eyebrow">Редактирование</div>
            <h2>Ключевые вехи</h2>
          </div>
          <button
            type="button"
            className="portfolio-modal-close"
            onClick={onClose}
            aria-label="Закрыть"
          >
            ×
          </button>
        </div>
        <div className="portfolio-modal-body">
          {error && <div className="portfolio-form-error">{error}</div>}
          <p className="portfolio-milestones-hint muted small">
            Добавьте ключевые этапы проекта: название, дату и статус. Они
            отобразятся на дорожной карте и во вкладке «План-график».
          </p>

          {draft.length > 0 ? (
            <div className="portfolio-milestones-editor">
              <div className="portfolio-milestones-head">
                <span>Название этапа</span>
                <span>Дата</span>
                <span>Статус</span>
                <span />
              </div>
              {draft.map((item, index) => (
                <div key={index} className="portfolio-milestone-edit-row">
                  <input
                    value={item.title}
                    onChange={(event) =>
                      updateRow(index, 'title', event.target.value)
                    }
                    placeholder="Например, завершение НИОКР"
                    aria-label="Название этапа"
                  />
                  <input
                    type="date"
                    value={item.date}
                    onChange={(event) =>
                      updateRow(index, 'date', event.target.value)
                    }
                    aria-label="Дата этапа"
                  />
                  <select
                    value={item.status}
                    onChange={(event) =>
                      updateRow(index, 'status', event.target.value)
                    }
                    aria-label="Статус этапа"
                  >
                    {MILESTONE_STATUSES.map((status) => (
                      <option key={status} value={status}>
                        {status}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="portfolio-milestone-remove"
                    onClick={() => removeRow(index)}
                    title="Удалить этап"
                    aria-label="Удалить этап"
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <div className="portfolio-milestones-empty muted">
              Ключевые вехи пока не добавлены. Нажмите «Добавить этап», чтобы
              создать первую.
            </div>
          )}

          <button
            type="button"
            className="portfolio-milestone-add"
            onClick={addRow}
          >
            ＋ Добавить этап
          </button>
        </div>
        <div className="portfolio-modal-foot">
          <button type="button" className="portfolio-secondary" onClick={onClose}>
            Отмена
          </button>
          <button type="button" className="portfolio-primary" onClick={save}>
            Сохранить вехи
          </button>
        </div>
      </div>
    </div>
  );
}

type RiskSeverity = 'high' | 'medium' | 'low';

function riskSeverity(risk: PortfolioRisk): RiskSeverity {
  const probability = Math.max(1, RISK_PROBABILITIES.indexOf(risk.probability) + 1);
  const impact = Math.max(1, RISK_IMPACTS.indexOf(risk.impact) + 1);
  const score = probability * impact;
  if (score >= 6) return 'high';
  if (score >= 3) return 'medium';
  return 'low';
}

const RISK_SEVERITY_RANK: Record<RiskSeverity, number> = {
  high: 3,
  medium: 2,
  low: 1,
};

function risksWord(count: number): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return 'риск';
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return 'риска';
  return 'рисков';
}

function KeyRisksPanel({
  risks,
  onEdit,
}: {
  risks: PortfolioRisk[];
  onEdit: () => void;
}) {
  const sorted = risks
    .map((risk, index) => ({ risk, index, severity: riskSeverity(risk) }))
    .sort(
      (a, b) =>
        RISK_SEVERITY_RANK[b.severity] - RISK_SEVERITY_RANK[a.severity] ||
        a.index - b.index,
    );
  const keyRisks = sorted.slice(0, 3);
  const meta =
    risks.length > 3
      ? `Топ-3 из ${risks.length}`
      : `${risks.length} ${risksWord(risks.length)}`;

  return (
    <section className="portfolio-panel portfolio-placeholder-panel portfolio-extra-panel portfolio-key-risks-panel">
      <div className="portfolio-roadmap-head">
        <div className="portfolio-section-heading">
          <MetaIcon kind="risk" />
          <h3>Ключевые риски</h3>
        </div>
        <div className="portfolio-roadmap-head-right">
          {risks.length > 0 && (
            <span className="portfolio-roadmap-meta">{meta}</span>
          )}
          <button
            type="button"
            className="portfolio-gallery-edit"
            onClick={onEdit}
            title="Редактировать ключевые риски"
            aria-label="Редактировать ключевые риски"
          >
            ✎
          </button>
        </div>
      </div>

      {keyRisks.length > 0 ? (
        <div className="portfolio-key-risks-list">
          {keyRisks.map(({ risk, index, severity }) => (
            <article
              key={`${index}-${risk.title}`}
              className={`portfolio-key-risk-card severity-${severity}`}
              title={risk.mitigation || risk.title}
            >
              <div className="portfolio-key-risk-title">{risk.title}</div>
              <div className="portfolio-key-risk-meta">
                Вероятность: {risk.probability.toLowerCase()} · Влияние:{' '}
                {risk.impact.toLowerCase()}
              </div>
              {risk.mitigation.trim() && (
                <div className="portfolio-key-risk-mitigation">
                  {risk.mitigation}
                </div>
              )}
            </article>
          ))}
        </div>
      ) : (
        <div className="portfolio-key-risks-empty">
          Ключевые риски пока не добавлены. Нажмите на карандаш, чтобы
          добавить риски.
        </div>
      )}
    </section>
  );
}

function RisksModal({
  risks,
  onSave,
  onClose,
}: {
  risks: PortfolioRisk[];
  onSave: (risks: PortfolioRisk[]) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<PortfolioRisk[]>(() =>
    structuredClone(risks),
  );
  const [error, setError] = useState('');

  const addRow = () => {
    setDraft((prev) => [
      ...prev,
      {
        title: 'Новый риск',
        probability: 'Средняя',
        impact: 'Среднее',
        mitigation: '',
      },
    ]);
    setError('');
  };

  const updateRow = (
    index: number,
    field: keyof PortfolioRisk,
    value: string,
  ) => {
    setDraft((prev) =>
      prev.map((item, itemIndex) =>
        itemIndex === index ? { ...item, [field]: value } : item,
      ),
    );
  };

  const removeRow = (index: number) => {
    setDraft((prev) => prev.filter((_, itemIndex) => itemIndex !== index));
  };

  const save = () => {
    if (draft.some((item) => !item.title.trim())) {
      setError('Укажите название каждого риска.');
      return;
    }
    onSave(
      draft.map((item) => ({
        ...item,
        title: item.title.trim(),
        mitigation: item.mitigation.trim(),
        probability: RISK_PROBABILITIES.includes(item.probability)
          ? item.probability
          : 'Средняя',
        impact: RISK_IMPACTS.includes(item.impact) ? item.impact : 'Среднее',
      })),
    );
  };

  return (
    <div className="portfolio-modal-backdrop" role="presentation">
      <div
        className="portfolio-modal portfolio-risks-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Редактирование ключевых рисков"
      >
        <div className="portfolio-modal-head">
          <div>
            <div className="eyebrow">Редактирование</div>
            <h2>Ключевые риски</h2>
          </div>
          <button
            type="button"
            className="portfolio-modal-close"
            onClick={onClose}
            aria-label="Закрыть"
          >
            ×
          </button>
        </div>
        <div className="portfolio-modal-body">
          {error && <div className="portfolio-form-error">{error}</div>}
          <p className="portfolio-milestones-hint muted small">
            Добавьте ключевые риски проекта: описание, вероятность, влияние и
            меры управления. На карточке проекта отображаются три наиболее
            значимых риска.
          </p>

          {draft.length > 0 ? (
            <div className="portfolio-risk-list portfolio-risks-list">
              {draft.map((risk, index) => (
                <div
                  className="portfolio-risk-card"
                  key={`${index}-${risk.title}`}
                >
                  <div className="portfolio-risk-row">
                    <label>
                      Риск
                      <input
                        value={risk.title}
                        onChange={(event) =>
                          updateRow(index, 'title', event.target.value)
                        }
                        placeholder="Например, задержка поставки оснастки"
                      />
                    </label>
                    <label>
                      Вероятность
                      <select
                        value={risk.probability}
                        onChange={(event) =>
                          updateRow(index, 'probability', event.target.value)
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
                          updateRow(index, 'impact', event.target.value)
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
                      onClick={() => removeRow(index)}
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
                        updateRow(index, 'mitigation', event.target.value)
                      }
                    />
                  </label>
                </div>
              ))}
            </div>
          ) : (
            <div className="portfolio-milestones-empty muted">
              Риски пока не добавлены. Нажмите «Добавить риск», чтобы создать
              первый.
            </div>
          )}

          <button
            type="button"
            className="portfolio-milestone-add"
            onClick={addRow}
          >
            ＋ Добавить риск
          </button>
        </div>
        <div className="portfolio-modal-foot">
          <button type="button" className="portfolio-secondary" onClick={onClose}>
            Отмена
          </button>
          <button type="button" className="portfolio-primary" onClick={save}>
            Сохранить риски
          </button>
        </div>
      </div>
    </div>
  );
}

function RiskIcon({ level }: { level: PortfolioData['riskLevel'] }) {
  const label = riskLabel(level).toLowerCase();
  return (
    <span
      className={`portfolio-risk-icon ${level}`}
      title={`Риск: ${label}`}
      aria-label={`Риск: ${label}`}
      role="img"
    >
      {level === 'high' ? (
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M12 3.6 21.4 20H2.6L12 3.6Z" />
          <path d="M12 9.4v4.8" />
          <circle cx="12" cy="17" r="0.9" fill="currentColor" stroke="none" />
        </svg>
      ) : level === 'medium' ? (
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <circle cx="12" cy="12" r="8.8" />
          <path d="M12 7.4v5.4" />
          <circle cx="12" cy="16.2" r="0.9" fill="currentColor" stroke="none" />
        </svg>
      ) : (
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M12 3 4.6 5.9v5.6c0 4.4 3 7.7 7.4 9.5 4.4-1.8 7.4-5.1 7.4-9.5V5.9L12 3Z" />
          <path d="m8.6 12 2.3 2.3 4.5-4.6" />
        </svg>
      )}
    </span>
  );
}

function CustomerMultiSelect({
  options,
  selected,
  onChange,
}: {
  options: string[];
  selected: string[];
  onChange: (next: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDocumentMouseDown = (event: MouseEvent) => {
      if (
        rootRef.current &&
        event.target instanceof Node &&
        !rootRef.current.contains(event.target)
      ) {
        setOpen(false);
      }
    };
    const onDocumentKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocumentMouseDown);
    document.addEventListener('keydown', onDocumentKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocumentMouseDown);
      document.removeEventListener('keydown', onDocumentKeyDown);
    };
  }, [open]);

  const toggleCustomer = (customer: string) => {
    onChange(
      selected.includes(customer)
        ? selected.filter((item) => item !== customer)
        : [...selected, customer],
    );
  };

  const label =
    selected.length === 0
      ? 'Все заказчики'
      : selected.length === 1
        ? `Заказчик: ${selected[0]}`
        : `Заказчики: ${selected.length}`;

  return (
    <div className="portfolio-multiselect" ref={rootRef}>
      <button
        type="button"
        className={`portfolio-multiselect-toggle ${selected.length > 0 ? 'active' : ''}`}
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Фильтр по заказчикам"
      >
        <span>{label}</span>
        <span className="portfolio-multiselect-caret" aria-hidden="true">
          ▾
        </span>
      </button>
      {open && (
        <div
          className="portfolio-multiselect-menu"
          role="listbox"
          aria-multiselectable="true"
        >
          {options.map((customer) => {
            const checked = selected.includes(customer);
            return (
              <label
                key={customer}
                className={`portfolio-multiselect-option ${checked ? 'checked' : ''}`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleCustomer(customer)}
                />
                <span>{customer}</span>
              </label>
            );
          })}
          {selected.length > 0 && (
            <button
              type="button"
              className="portfolio-multiselect-clear"
              onClick={() => onChange([])}
            >
              Сбросить выбор
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function MetaIcon({
  kind,
}: {
  kind:
    | 'product'
    | 'customers'
    | 'pp719'
    | 'enterprise'
    | 'program'
    | 'criteria'
    | 'finance'
    | 'risk';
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
  if (kind === 'program') {
    return (
      <span className="portfolio-meta-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none">
          <path d="M12 4 4 8l8 4 8-4-8-4Z" />
          <path d="m4 12 8 4 8-4" />
          <path d="m4 16 8 4 8-4" />
        </svg>
      </span>
    );
  }
  if (kind === 'criteria') {
    return (
      <span className="portfolio-meta-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none">
          <path d="M5 7h5M14 7h5M5 17h9M18 17h1M5 12h2M11 12h8" />
          <circle cx="12" cy="7" r="2" />
          <circle cx="16" cy="17" r="2" />
          <circle cx="9" cy="12" r="2" />
        </svg>
      </span>
    );
  }
  if (kind === 'finance') {
    return (
      <span className="portfolio-meta-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none">
          <rect x="4" y="4" width="16" height="16" rx="3" />
          <path d="M8.5 15.5v-3M12 15.5V9M15.5 15.5v-4.5" />
        </svg>
      </span>
    );
  }
  if (kind === 'risk') {
    return (
      <span className="portfolio-meta-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none">
          <path d="M12 3.6 21.4 20H2.6L12 3.6Z" />
          <path d="M12 9.4v4.8" />
          <circle cx="12" cy="17" r="0.9" fill="currentColor" stroke="none" />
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
const MAX_GALLERY_IMAGES = 3;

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
  icon,
  images,
  onEdit,
}: {
  title: string;
  icon: 'product' | 'program';
  images?: PortfolioImage[];
  onEdit: () => void;
}) {
  const list = images ?? [];
  return (
    <section className="portfolio-panel portfolio-gallery-panel">
      <div className="portfolio-panel-head">
        <div className="portfolio-section-heading">
          <MetaIcon kind={icon} />
          <h3>{title}</h3>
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
          Изображения не добавлены. Нажмите карандаш, чтобы добавить до 3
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
          icon="product"
          images={p.productImages}
          onEdit={() => setEditingField('productImages')}
        />
        <GalleryBlock
          title="Программа"
          icon="program"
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
    structuredClone(images).slice(0, MAX_GALLERY_IMAGES),
  );
  const [busy, setBusy] = useState(false);

  const addFiles = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []).slice(
      0,
      MAX_GALLERY_IMAGES - draft.length,
    );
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
      [...prev, ...uploaded.filter((item) => item.image)].slice(
        0,
        MAX_GALLERY_IMAGES,
      ),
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
            {draft.length < MAX_GALLERY_IMAGES && (
              <label className="portfolio-gallery-add">
                <span aria-hidden="true">＋</span>
                <strong>Добавить изображения</strong>
                <small>
                  До {MAX_GALLERY_IMAGES - draft.length} шт. · JPG, PNG, WebP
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
            Можно добавить до 3 изображений. Подпись отображается под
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
            onClick={() => onSave(draft.slice(0, MAX_GALLERY_IMAGES))}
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
              <label className="full">
                Продукт
                <input
                  value={draft.product ?? ''}
                  onChange={(event) => set('product', event.target.value)}
                  placeholder="Например, корпус ГБЦ"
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
