import type {
  CapexAttachment,
  EngineResult,
  PortfolioData,
  PriceRule,
  SampleProject,
} from './types';
import { fundingYears, normalizeFundingData } from './fundingSources';
import { inferOverheadCategory } from './overheadCategories';
import { inferSgaCategory } from './sgaCategories';
import {
  SEED_PORTFOLIO_PROJECTS,
  createDefaultPortfolio,
  normalizePortfolio,
} from './portfolioData';
import { DEMO_GANTT_VERSION, createDemoGantt } from './ganttData';
import { ensureCapexPayments } from './capexDistribution';
import { normalizePersonnelOverhead } from './personnelOverhead';
import {
  DEFAULT_TOOLING_GROUPS,
  toolingGroupLabel,
} from './toolingGroups';

type LegacyPriceRule = PriceRule & {
  inflatable_share_pct?: number;
  fx_share_pct?: number;
  discount_base_pct?: number;
};

export interface VersionMetrics {
  revenue: number;
  ebitda: number;
  netProfit: number;
  npv: number;
  irr: number | null;
}

export interface ProjectVersion {
  id: string;
  label: string;
  createdAt: string;
  scenarioId: string;
  data: SampleProject;
  metrics: VersionMetrics;
}

export interface ProjectRecord {
  id: string;
  data: SampleProject;
  portfolio: PortfolioData;
  scenarioId: string;
  createdAt: string;
  updatedAt: string;
  versions: ProjectVersion[];
}

export interface ProjectStore {
  activeId: string;
  projects: ProjectRecord[];
  stubsSeeded?: boolean;
  portfolioSeeded?: boolean;
}

const STORAGE_KEY = 'finmodel-store-v1';

export function newId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `id-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function createProjectRecord(
  source: SampleProject,
  name: string,
  scenarioId = 'base',
): ProjectRecord {
  const now = new Date().toISOString();
  const id = newId();
  const data = structuredClone(source);
  data.project.name = name;
  normalizeFundingData(data.funding, fundingYears(data));
  return {
    id,
    data,
    portfolio: createDefaultPortfolio(
      name,
      `FM-${id.slice(0, 4).toUpperCase()}`,
    ),
    scenarioId,
    createdAt: now,
    updatedAt: now,
    versions: [],
  };
}

export function createInitialStore(template: SampleProject): ProjectStore {
  const record = createProjectRecord(template, template.project.name);
  return { activeId: record.id, projects: [record] };
}

function withStubProjects(
  store: ProjectStore,
  template: SampleProject,
): ProjectStore {
  if (store.stubsSeeded) return store;
  if (store.projects.length > 1) {
    return { ...store, stubsSeeded: true };
  }

  return {
    ...store,
    stubsSeeded: true,
    projects: [
      ...store.projects,
      ...Array.from({ length: 5 }, (_, index) =>
        createBlankProjectRecord(template, `Проект-заглушка ${index + 1}`),
      ),
    ],
  };
}

function loadLegacyPortfolio(): PortfolioData[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem('autocomp_invest_projects_v1');
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return [];
    return parsed.map((item) =>
      normalizePortfolio(item as Record<string, unknown>),
    );
  } catch {
    return [];
  }
}

function withPortfolioSeed(
  store: ProjectStore,
  template: SampleProject,
): ProjectStore {
  if (store.portfolioSeeded) return store;

  const legacy = loadLegacyPortfolio();
  const source = legacy.length > 0 ? legacy : SEED_PORTFOLIO_PROJECTS;
  const existingCodes = new Set(store.projects.map((p) => p.portfolio.code));
  const imported = source
    .filter((portfolio) => !existingCodes.has(portfolio.code))
    .map((portfolio) => {
      const record = createBlankProjectRecord(template, portfolio.name);
      record.portfolio = structuredClone(portfolio);
      record.data.project.name = portfolio.name;
      return record;
    });

  return {
    ...store,
    portfolioSeeded: true,
    projects: [...store.projects, ...imported],
  };
}

function migrateRecord(record: ProjectRecord): void {
  migrateProject(record.data);
  record.versions.forEach((version) => migrateProject(version.data));

  const fallback = createDefaultPortfolio(
    record.data.project.name,
    `FM-${record.id.slice(0, 4).toUpperCase()}`,
  );
  const portfolio = record.portfolio
    ? normalizePortfolio(
        record.portfolio as unknown as Record<string, unknown>,
        record.data.project.name,
      )
    : fallback;
  portfolio.name = record.data.project.name;
  record.portfolio = portfolio;
}

export function createBlankProjectRecord(
  template: SampleProject,
  name: string,
): ProjectRecord {
  const data = structuredClone(template);
  data.project.name = name;
  data.products = [];
  data.materials = [];
  data.bom = {};
  data.routing = [];
  data.tech_process_documents = [];
  data.price_documents = [];
  data.applications = [];
  data.machine_hours = [];
  data.payroll = { direct: [], indirect: [], sga: [] };
  data.overhead = [];
  data.sga = [];
  data.capex = [];
  data.tooling_assets = [];
  data.tooling_groups = [...DEFAULT_TOOLING_GROUPS];
  data.funding = {
    equity: [],
    debt: [],
    grants: [],
    rows: [],
    source_rates: {
      bank_credit: 0,
      intragroup_loan: 0,
      equity: 0,
      frp_loan: 0,
      grant: 0,
    },
  };
  data.other_income = [];
  data.other_expense = [];
  data.launch_dev = [];
  data.tooling_rd_revenue = [];
  data.terminal_value = {
    year: data.project.start_year,
    amount: 0,
  };
  return createProjectRecord(data, name);
}

function stripCapexAttachments<T extends { attachments?: CapexAttachment[] }>(
  items: T[] | undefined,
): T[] | undefined {
  if (!items) return items;
  return items.map((item) =>
    item.attachments && item.attachments.length > 0
      ? {
          ...item,
          attachments: item.attachments.map(({ data_url: _dataUrl, ...meta }) => meta),
        }
      : item,
  );
}

function stripDocumentContent(data: SampleProject): SampleProject {
  return {
    ...data,
    tech_process_documents: (data.tech_process_documents ?? []).map((doc) => ({
      id: doc.id,
      name: doc.name,
      size: doc.size,
      type: doc.type,
      uploaded_at: doc.uploaded_at,
    })),
    price_documents: (data.price_documents ?? []).map((doc) => ({
      id: doc.id,
      name: doc.name,
      size: doc.size,
      type: doc.type,
      uploaded_at: doc.uploaded_at,
      document_type: doc.document_type,
    })),
    capex: stripCapexAttachments(data.capex) ?? [],
    tooling_assets: stripCapexAttachments(data.tooling_assets),
    overhead: stripCapexAttachments(data.overhead) ?? [],
  };
}

export function sanitizeForStorage(store: ProjectStore): ProjectStore {
  return {
    ...store,
    projects: store.projects.map((project) => ({
      ...project,
      data: stripDocumentContent(project.data),
      versions: project.versions.map((version) => ({
        ...version,
        data: stripDocumentContent(version.data),
      })),
    })),
  };
}

function migrateProject(project: SampleProject): void {
  normalizeFundingData(project.funding, fundingYears(project));
  const scalePriceInputs = !project.project.price_inputs_in_rub;

  const readNumberOrZero = (value: unknown): number => {
    const numeric = Number(value ?? 0);
    return Number.isFinite(numeric) ? numeric : 0;
  };
  project.materials = (project.materials ?? []).map((material) => ({
    ...material,
    make_or_buy: material.make_or_buy === 'Make' ? 'Make' : 'Buy',
    country:
      material.country === 'Китай' || material.country === 'Другое'
        ? material.country
        : 'РФ',
    incoterms: material.incoterms || 'EXW',
    packaging_type: material.packaging_type ?? '',
    packaging_cost: readNumberOrZero(material.packaging_cost),
    delivery_method: material.delivery_method ?? '',
    delivery_cost: readNumberOrZero(material.delivery_cost),
    customs_clearance: readNumberOrZero(material.customs_clearance),
    transaction_costs_pct: readNumberOrZero(material.transaction_costs_pct),
  }));

  project.products.forEach((product) => {
    const rule = product.price_rule as LegacyPriceRule | undefined;

    if (rule) {
      if (rule.price_currency == null) {
        rule.price_currency = project.project.currency;
      }
      if (rule.inflatable_amount == null) {
        rule.inflatable_amount =
          product.base_price * ((rule.inflatable_share_pct ?? 100) / 100);
      }
      if (rule.fx_amount == null) {
        rule.fx_amount =
          product.base_price * ((rule.fx_share_pct ?? 0) / 100);
      }
      if (rule.discount_base_amount == null) {
        rule.discount_base_amount =
          product.base_price * ((rule.discount_base_pct ?? 100) / 100);
      }
    }

    if (scalePriceInputs) {
      product.base_price *= 1000;
      if (rule) {
        rule.inflatable_amount *= 1000;
        rule.discount_base_amount *= 1000;
      }
    }

    if (rule) {
      delete rule.inflatable_share_pct;
      delete rule.fx_share_pct;
      delete rule.discount_base_pct;
    }
  });

  project.project.price_inputs_in_rub = true;

  const toolingFromCapex = project.capex.filter(
    (item) => item.group === 'tooling',
  );
  if (toolingFromCapex.length > 0) {
    project.capex = project.capex.filter(
      (item) => item.group !== 'tooling',
    );
    project.tooling_assets = [
      ...(project.tooling_assets ?? []),
      ...toolingFromCapex,
    ];
  }
  project.capex = project.capex.map((item) =>
    ensureCapexPayments(
      item as typeof item & { year?: number },
      project.project.start_year,
    ),
  );
  project.tooling_assets = (project.tooling_assets ?? []).map((item) => {
    const normalized = ensureCapexPayments(
      item as typeof item & { year?: number },
      project.project.start_year,
    );
    return {
      ...normalized,
      group: toolingGroupLabel(normalized.group),
      customer: normalized.customer ?? '',
      technology: normalized.technology ?? '',
    };
  });
  project.tooling_groups = [...DEFAULT_TOOLING_GROUPS];

  project.applications = (project.applications ?? []).map((item) => ({
    id: item.id || newId(),
    document_type: item.document_type || 'Номинация',
    customer: item.customer ?? '',
    description: item.description ?? '',
    date: item.date ?? '',
  }));

  project.personnel_overhead = normalizePersonnelOverhead(
    project.personnel_overhead,
  );

  const personnelCategoryByGroup: Record<
    'direct' | 'indirect' | 'sga',
    'ОПР' | 'РПП' | 'РСС'
  > = {
    direct: 'ОПР',
    indirect: 'РПП',
    sga: 'РСС',
  };
  (['direct', 'indirect', 'sga'] as const).forEach((group) => {
    project.payroll[group].forEach((role) => {
      if (
        role.personnel_category !== 'ОПР' &&
        role.personnel_category !== 'РПП' &&
        role.personnel_category !== 'РСС'
      ) {
        role.personnel_category = personnelCategoryByGroup[group];
      }
      if (role.shift !== 1 && role.shift !== 2 && role.shift !== 3) {
        role.shift = 1;
      }
    });
  });

  project.overhead.forEach((item) => {
    if (!item.category) {
      item.category = inferOverheadCategory(item.name);
    }
  });
  project.sga.forEach((item) => {
    const inferred = inferSgaCategory(item.name);
    if (
      !item.category ||
      (item.category === 'Прочие управленческие расходы' &&
        inferred !== 'Прочие управленческие расходы')
    ) {
      item.category = inferred;
    }
  });
}

function withGanttSeed(store: ProjectStore): ProjectStore {
  const first = store.projects[0];
  if (!first) return store;
  const currentVersion =
    first.portfolio.ganttDemoVersion !== undefined
      ? Number(first.portfolio.ganttDemoVersion)
      : 0;
  if (first.portfolio.gantt && currentVersion >= DEMO_GANTT_VERSION) {
    return store;
  }
  return {
    ...store,
    projects: store.projects.map((record, index) =>
      index === 0
        ? {
            ...record,
            portfolio: {
              ...record.portfolio,
              gantt: createDemoGantt(),
              ganttDemoVersion: DEMO_GANTT_VERSION,
            },
          }
        : record,
    ),
  };
}

export function loadStore(template: SampleProject): ProjectStore {
  const finalize = (store: ProjectStore): ProjectStore =>
    withGanttSeed(
      withPortfolioSeed(withStubProjects(store, template), template),
    );

  if (typeof localStorage === 'undefined') {
    return finalize(createInitialStore(template));
  }

  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return finalize(createInitialStore(template));
    }

    const parsed = JSON.parse(raw) as ProjectStore;
    if (!parsed.projects?.length || !parsed.activeId) {
      return finalize(createInitialStore(template));
    }
    if (!parsed.projects.some((project) => project.id === parsed.activeId)) {
      parsed.activeId = parsed.projects[0].id;
    }

    parsed.projects.forEach(migrateRecord);
    return finalize(parsed);
  } catch {
    return finalize(createInitialStore(template));
  }
}

export function saveStore(store: ProjectStore): { ok: boolean; error?: string } {
  if (typeof localStorage === 'undefined') return { ok: false, error: 'localStorage недоступен' };

  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(sanitizeForStorage(store)));
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error
          ? error.message
          : 'Не удалось сохранить данные в браузере',
    };
  }
}

export function makeVersion(
  result: EngineResult,
  data: SampleProject,
  scenarioId: string,
  label: string,
): ProjectVersion {
  return {
    id: newId(),
    label,
    createdAt: new Date().toISOString(),
    scenarioId,
    data: structuredClone(data),
    metrics: {
      revenue: result.totals.revenue,
      ebitda: result.totals.ebitda,
      netProfit: result.totals.netProfit,
      npv: result.fcff.npv,
      irr: result.fcff.irr,
    },
  };
}
