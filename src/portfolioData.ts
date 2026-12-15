import portfolioSeed from '../data/portfolio-seed.json';
import type {
  PortfolioData,
  PortfolioImage,
  PortfolioMilestone,
  PortfolioRisk,
} from './types';
import { normalizeGanttData } from './ganttData';

export const PORTFOLIO_DIRECTIONS = [
  'Новая продукция',
  'Модернизация',
  'Автоматизация',
  'Цифровизация',
  'Энергоэффективность',
  'Инфраструктура',
];

export const PORTFOLIO_STAGES = [
  'Квалификация проекта',
  'Инвестиционный комитет',
  'Подготовка производства',
  'Выход на серийное производство',
];

const LEGACY_STAGES: Record<string, string> = {
  Инициация: 'Квалификация проекта',
  Оценка: 'Квалификация проекта',
  Инвесткомитет: 'Инвестиционный комитет',
  Реализация: 'Подготовка производства',
  Завершение: 'Выход на серийное производство',
};

export const PORTFOLIO_STATUSES = [
  'Черновик',
  'Утверждено в ПАК',
  'Утверждено в БЦ',
];

const LEGACY_STATUSES: Record<string, string> = {
  Черновик: 'Черновик',
  'На рассмотрении': 'Черновик',
  Приостановлен: 'Черновик',
  Отклонён: 'Черновик',
  Утверждён: 'Утверждено в ПАК',
  'В работе': 'Утверждено в ПАК',
  Завершён: 'Утверждено в БЦ',
};

export const PORTFOLIO_PRIORITIES = ['Высокий', 'Средний', 'Низкий'];

export const PORTFOLIO_RISK_LEVELS = [
  { value: 'high', label: 'Высокий' },
  { value: 'medium', label: 'Средний' },
  { value: 'low', label: 'Низкий' },
] as const;

export const PORTFOLIO_FUNDING = [
  'Собственные средства',
  'Кредит',
  'Льготный займ ФРП',
  'Смешанное (ФРП + собственные)',
  'Кредит + собственные',
  'Лизинг',
];

export const PORTFOLIO_CUSTOMERS = [
  'Автоваз',
  'Хавал',
  'АГР',
  'DFT',
  'Соллерс',
  'НКА',
  'НЛА',
  'Белджи',
];

export const PORTFOLIO_ENTERPRISES = [
  'Шасси Системс',
  'СТЛ',
  'УЛАВКО',
  'Пластимат',
  'ТТ',
  'Новая',
];

export const CUSTOMER_LOGOS: Record<string, string> = {
  Автоваз: 'assets/logos/avtovaz.jpg',
  Хавал: 'assets/logos/haval.png',
  АГР: 'assets/logos/agr.png',
  DFT: 'assets/logos/dft.webp',
  Соллерс: 'assets/logos/sollers.png',
  НКА: 'assets/logos/nka.jpg',
  НЛА: 'assets/logos/volga.jpg',
  Белджи: 'assets/logos/belgee.svg',
};

export const MILESTONE_STATUSES = ['Предстоит', 'В работе', 'Выполнено'];

export const RISK_PROBABILITIES = ['Низкая', 'Средняя', 'Высокая'];
export const RISK_IMPACTS = ['Низкое', 'Среднее', 'Высокое'];

export const PRIORITY_CRITERIA = [
  {
    id: 'monopoly',
    label: 'Монополия ПАК',
    weight: 30,
    description:
      'Проект формирует уникальную компетенцию или монопольное положение по продукту в ПАК.',
  },
  {
    id: 'financing',
    label: 'Льготное финансирование',
    weight: 20,
    description:
      'Доступно льготное финансирование: ФРП, субсидии или специальные программы поддержки.',
  },
  {
    id: 'technology',
    label: 'Технологичный продукт',
    weight: 10,
    description:
      'Продукт технологичный, с высоким переделом и потенциалом развития компетенций.',
  },
  {
    id: 'volgaTooling',
    label: 'Бюджет на оснастку Волга',
    weight: 20,
    description:
      'В бюджете проекта предусмотрено финансирование оснастки для площадки Волга.',
  },
  {
    id: 'volgaPriority',
    label: 'Приоритет Волги',
    weight: 20,
    description: 'Проект входит в приоритетную повестку программы развития Волги.',
  },
];

export function priorityScore(portfolio: PortfolioData): number {
  return PRIORITY_CRITERIA.reduce(
    (sum, criterion) =>
      sum + (portfolio.criteria?.[criterion.id] ? criterion.weight : 0),
    0,
  );
}

function normalizeCustomer(value: string): string {
  const normalized = String(value || '')
    .trim()
    .toLowerCase()
    .replace(/ё/g, 'е');
  if (!normalized) return '';
  if (normalized.includes('автоваз')) return 'Автоваз';
  if (normalized.includes('haval') || normalized.includes('хавал')) return 'Хавал';
  if (normalized.includes('белджи')) return 'Белджи';
  if (normalized.includes('dft')) return 'DFT';
  if (normalized.includes('соллерс')) return 'Соллерс';
  if (normalized.includes('агр')) return 'АГР';
  if (normalized.includes('нла')) return 'НЛА';
  if (normalized.includes('нка')) return 'НКА';
  return '';
}

function normalizeCustomers(project: Record<string, unknown>): string[] {
  const values = Array.isArray(project.customers)
    ? (project.customers as string[])
    : String(project.customer || '').split(/[,+/]/);
  const result: string[] = [];
  for (const value of values) {
    const customer = normalizeCustomer(value);
    if (customer && !result.includes(customer)) result.push(customer);
  }
  return result;
}

function normalizeEnterprise(project: Record<string, unknown>): string {
  const current = String(project.enterprise || '').trim();
  if (PORTFOLIO_ENTERPRISES.includes(current)) return current;
  const site = String(project.site || '').toLowerCase();
  if (site.includes('площадка №1')) return 'Шасси Системс';
  if (site.includes('площадка №2')) return 'Пластимат';
  if (site.includes('все площадки')) return 'ТТ';
  return '';
}

function normalizeImages(raw: unknown): PortfolioImage[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item, index) => {
      if (typeof item === 'string') {
        return {
          id: `img-${index + 1}-${Date.now()}`,
          image: item.startsWith('data:image/') ? item : '',
          caption: '',
        };
      }
      const source = (item ?? {}) as Record<string, unknown>;
      const image =
        typeof source.image === 'string' && source.image.startsWith('data:image/')
          ? source.image
          : '';
      return {
        id: String(source.id || `img-${index + 1}-${Date.now()}`),
        image,
        caption: String(source.caption || ''),
      };
    })
    .filter((item) => item.image)
    .slice(0, 3);
}

export function createDefaultPortfolio(
  name: string,
  code = 'FM-NEW',
): PortfolioData {
  const now = new Date();
  const start = `${now.getFullYear()}-01-01`;
  const end = `${now.getFullYear() + 2}-12-31`;
  return {
    code,
    name,
    product: '',
    direction: PORTFOLIO_DIRECTIONS[0],
    stage: PORTFOLIO_STAGES[0],
    status: 'Черновик',
    priority: 'Средний',
    riskLevel: 'medium',
    owner: '',
    customers: [],
    enterprise: '',
    funding: PORTFOLIO_FUNDING[0],
    budget: 0,
    spent: 0,
    effect: 0,
    npv: 0,
    irr: 0,
    payback: 0,
    pp719Score: 0,
    startDate: start,
    endDate: end,
    goal: '',
    description: '',
    milestones: [],
    risks: [],
    criteria: Object.fromEntries(
      PRIORITY_CRITERIA.map((criterion) => [criterion.id, false]),
    ),
    productImages: [],
    programImages: [],
    updatedAt: now.toISOString(),
  };
}

export function normalizePortfolio(
  raw: Record<string, unknown>,
  fallbackName = 'Новый проект',
): PortfolioData {
  const stageRaw = String(raw.stage || '');
  const stage = PORTFOLIO_STAGES.includes(stageRaw)
    ? stageRaw
    : LEGACY_STAGES[stageRaw] || PORTFOLIO_STAGES[0];
  const riskLevel = ['high', 'medium', 'low'].includes(String(raw.riskLevel))
    ? (String(raw.riskLevel) as PortfolioData['riskLevel'])
    : 'medium';
  const criteria: Record<string, boolean> = {};
  const rawCriteria =
    raw.criteria && typeof raw.criteria === 'object'
      ? (raw.criteria as Record<string, unknown>)
      : {};
  for (const criterion of PRIORITY_CRITERIA) {
    criteria[criterion.id] = Boolean(rawCriteria[criterion.id]);
  }
  const milestones = Array.isArray(raw.milestones)
    ? (raw.milestones as PortfolioMilestone[]).map((m) => ({
        title: String(m.title || ''),
        date: String(m.date || ''),
        status: MILESTONE_STATUSES.includes(String(m.status))
          ? String(m.status)
          : 'Предстоит',
      }))
    : [];
  const risks = Array.isArray(raw.risks)
    ? (raw.risks as PortfolioRisk[]).map((r) => ({
        title: String(r.title || ''),
        probability: String(r.probability || 'Средняя'),
        impact: String(r.impact || 'Среднее'),
        mitigation: String(r.mitigation || ''),
      }))
    : [];
  const now = new Date().toISOString();
  const gantt = normalizeGanttData(raw.gantt);
  const ganttDemoVersionRaw = Number(raw.ganttDemoVersion);
  return {
    externalId: raw.externalId ? String(raw.externalId) : raw.id ? String(raw.id) : undefined,
    code: String(raw.code || 'FM-NEW'),
    name: String(raw.name || fallbackName),
    product: String(raw.product || ''),
    direction: String(raw.direction || PORTFOLIO_DIRECTIONS[0]),
    stage,
    status:
      PORTFOLIO_STATUSES.includes(String(raw.status))
        ? String(raw.status)
        : LEGACY_STATUSES[String(raw.status)] || 'Черновик',
    priority: String(raw.priority || 'Средний'),
    riskLevel,
    owner: String(raw.owner || ''),
    customers: normalizeCustomers(raw),
    enterprise: normalizeEnterprise(raw),
    funding: String(raw.funding || PORTFOLIO_FUNDING[0]),
    budget: Number(raw.budget) || 0,
    spent: Number(raw.spent) || 0,
    effect: Number(raw.effect) || 0,
    npv: Number(raw.npv) || 0,
    irr: Number(raw.irr) || 0,
    payback: Number(raw.payback) || 0,
    pp719Score: Number(raw.pp719Score) || 0,
    startDate: String(raw.startDate || ''),
    endDate: String(raw.endDate || ''),
    goal: String(raw.goal || ''),
    description: String(raw.description || ''),
    milestones,
    risks,
    criteria,
    productImages: normalizeImages(raw.productImages ?? raw.productItems),
    programImages: normalizeImages(raw.programImages),
    ...(gantt ? { gantt } : {}),
    ...(Number.isFinite(ganttDemoVersionRaw) && ganttDemoVersionRaw > 0
      ? { ganttDemoVersion: ganttDemoVersionRaw }
      : {}),
    updatedAt: String(raw.updatedAt || now),
  };
}

export const SEED_PORTFOLIO_PROJECTS: PortfolioData[] = (
  portfolioSeed as Record<string, unknown>[]
).map((project) => normalizePortfolio(project));
