import type {
  GanttData,
  GanttLink,
  GanttMeetingStatus,
  GanttReportLevel,
  GanttTask,
  GanttTaskType,
} from './types';
import { normalizeGanttBaseline } from './ganttBaseline';

const DAY_MS = 86_400_000;

export const DEMO_GANTT_VERSION = 2;

function asDate(iso: string): Date {
  const [year, month, day] = iso.split('-').map(Number);
  return new Date(year, (month || 1) - 1, day || 1);
}

function durationDays(startIso: string, endIso: string): number {
  return Math.max(
    1,
    Math.round(
      (asDate(endIso).getTime() - asDate(startIso).getTime()) / DAY_MS,
    ) + 1,
  );
}

function demoTask(
  id: number,
  text: string,
  startIso: string,
  endIso: string,
  progress: number,
  parent: number,
  owner: string,
  type?: GanttTaskType,
): GanttTask {
  const task: GanttTask = {
    id,
    text,
    start_date: startIso,
    duration: durationDays(startIso, endIso),
    progress: Math.min(1, Math.max(0, progress / 100)),
    owner,
  };
  if (parent) task.parent = parent;
  if (type === 'project') {
    task.type = 'project';
    task.open = true;
  } else if (type === 'milestone') {
    task.type = 'milestone';
    task.duration = 0;
  }
  return task;
}

/**
 * Демонстрационное наполнение диаграммы Ганта только для первого проекта.
 * Горизонт — два года (февраль 2026 — февраль 2028), 33 задачи для проверки
 * вертикальной и горизонтальной прокрутки.
 */
export function createDemoGantt(): GanttData {
  const tasks: GanttTask[] = [
    demoTask(
      1,
      'Project Alpha — запуск производства',
      '2026-02-02',
      '2028-02-02',
      35,
      0,
      'Смирнов А.',
      'project',
    ),

    demoTask(
      2,
      '1. Подготовка и согласования',
      '2026-02-02',
      '2026-04-30',
      90,
      1,
      'Смирнов А.',
      'project',
    ),
    demoTask(3, 'Разработка бизнес-плана', '2026-02-02', '2026-03-13', 100, 2, 'Смирнов А.'),
    demoTask(4, 'Финансовая модель и бюджет', '2026-02-02', '2026-02-27', 100, 2, 'Финансы'),
    demoTask(5, 'Согласование с банком', '2026-03-16', '2026-04-10', 75, 2, 'Финансы'),
    demoTask(6, 'Экологическая экспертиза', '2026-03-02', '2026-04-03', 90, 2, 'HSE'),
    demoTask(7, 'Утверждение на ИК', '2026-04-15', '2026-04-15', 0, 2, 'ИК', 'milestone'),

    demoTask(
      8,
      '2. Проектирование и закупки',
      '2026-04-01',
      '2026-11-30',
      35,
      1,
      'Главный инженер',
      'project',
    ),
    demoTask(9, 'Техническое задание', '2026-04-01', '2026-04-30', 80, 8, 'Главный инженер'),
    demoTask(10, 'Тендер на оборудование', '2026-05-04', '2026-06-12', 45, 8, 'Закупки'),
    demoTask(11, 'Выбор поставщиков оснастки', '2026-05-12', '2026-06-26', 30, 8, 'Инструментальный цех'),
    demoTask(12, 'Поставка оборудования', '2026-06-15', '2026-09-18', 10, 8, 'Логистика'),
    demoTask(13, 'Изготовление пресс-форм', '2026-07-01', '2026-10-30', 35, 8, 'Инструментальный цех'),
    demoTask(14, 'Логистика и таможня', '2026-09-21', '2026-11-20', 0, 8, 'Логистика'),

    demoTask(
      15,
      '3. Строительство и монтаж',
      '2026-07-01',
      '2027-04-30',
      12,
      1,
      'Директор завода',
      'project',
    ),
    demoTask(16, 'Подготовка площадки', '2026-07-01', '2026-08-31', 40, 15, 'Подрядчик'),
    demoTask(17, 'Фундамент и инженерные сети', '2026-09-01', '2026-11-30', 15, 15, 'Подрядчик'),
    demoTask(18, 'Строительно-монтажные работы', '2026-07-01', '2026-10-30', 0, 15, 'Подрядчик'),
    demoTask(19, 'Монтаж литейных комплексов', '2026-12-01', '2027-02-26', 0, 15, 'Сервис'),
    demoTask(20, 'Пусконаладка', '2027-03-01', '2027-04-30', 0, 15, 'Сервис'),

    demoTask(
      21,
      '4. Оснастка и валидация',
      '2026-10-01',
      '2027-09-30',
      8,
      1,
      'Технолог',
      'project',
    ),
    demoTask(22, 'Изготовление оснастки', '2026-10-01', '2027-03-31', 25, 21, 'Инструментальный цех'),
    demoTask(23, 'Испытания образцов', '2027-04-01', '2027-05-29', 0, 21, 'Лаборатория'),
    demoTask(24, 'Валидация у заказчика', '2027-06-01', '2027-07-30', 0, 21, 'Качество'),
    demoTask(25, 'Корректировка технологии', '2027-08-02', '2027-09-30', 0, 21, 'Технолог'),

    demoTask(
      26,
      '5. Запуск серии и масштабирование',
      '2027-01-11',
      '2028-02-02',
      0,
      1,
      'Директор завода',
      'project',
    ),
    demoTask(27, 'Подготовка персонала', '2027-01-11', '2027-03-31', 0, 26, 'HR'),
    demoTask(28, 'Опытная партия', '2027-04-01', '2027-06-30', 0, 26, 'Производство'),
    demoTask(29, 'SOP Volga', '2027-07-15', '2027-07-15', 0, 26, 'Производство', 'milestone'),
    demoTask(30, 'SOP Haval', '2027-09-30', '2027-09-30', 0, 26, 'Производство', 'milestone'),
    demoTask(31, 'Выход на проектную мощность', '2027-10-01', '2027-12-31', 0, 26, 'Производство'),
    demoTask(32, 'Серийное производство', '2028-01-10', '2028-02-02', 0, 26, 'Производство'),
    demoTask(33, 'Завершение проекта', '2028-02-02', '2028-02-02', 0, 26, 'Смирнов А.', 'milestone'),
  ];

  const links: GanttLink[] = [
    { id: 1, source: 3, target: 5, type: '0' },
    { id: 2, source: 4, target: 5, type: '0' },
    { id: 3, source: 5, target: 7, type: '0' },
    { id: 4, source: 7, target: 9, type: '0' },
    { id: 5, source: 9, target: 10, type: '0' },
    { id: 6, source: 10, target: 12, type: '0' },
    { id: 7, source: 11, target: 13, type: '0' },
    { id: 8, source: 9, target: 16, type: '0' },
    { id: 9, source: 16, target: 17, type: '0' },
    { id: 10, source: 17, target: 19, type: '0' },
    { id: 11, source: 12, target: 19, type: '0' },
    { id: 12, source: 13, target: 22, type: '0' },
    { id: 13, source: 19, target: 20, type: '0' },
    { id: 14, source: 20, target: 28, type: '0' },
    { id: 15, source: 22, target: 23, type: '0' },
    { id: 16, source: 23, target: 24, type: '0' },
    { id: 17, source: 24, target: 25, type: '0' },
    { id: 18, source: 27, target: 28, type: '0' },
    { id: 19, source: 28, target: 29, type: '0' },
    { id: 20, source: 29, target: 30, type: '0' },
    { id: 21, source: 30, target: 31, type: '0' },
    { id: 22, source: 31, target: 32, type: '0' },
    { id: 23, source: 32, target: 33, type: '0' },
    { id: 24, source: 25, target: 32, type: '0' },
  ];

  return { tasks, links };
}

function normalizeId(value: unknown): string | number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) return value;
  return undefined;
}

function normalizeIsoDate(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim());
  if (!match) return undefined;
  return `${match[1]}-${match[2]}-${match[3]}`;
}

export function normalizeGanttData(raw: unknown): GanttData | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const source = raw as {
    tasks?: unknown;
    links?: unknown;
    baseline?: unknown;
  };
  if (!Array.isArray(source.tasks) && !Array.isArray(source.links)) {
    return undefined;
  }

  const tasks: GanttTask[] = [];
  if (Array.isArray(source.tasks)) {
    for (const item of source.tasks) {
      if (!item || typeof item !== 'object') continue;
      const task = item as Record<string, unknown>;
      const id = normalizeId(task.id);
      const startDate = normalizeIsoDate(task.start_date);
      if (id === undefined || !startDate) continue;
      const durationRaw = Number(task.duration);
      const progressRaw = Number(task.progress);
      const parent = normalizeId(task.parent);
      const type =
        task.type === 'project' || task.type === 'milestone'
          ? task.type
          : task.type === 'task'
            ? 'task'
            : undefined;
      const normalized: GanttTask = {
        id,
        text: String(task.text ?? ''),
        start_date: startDate,
        duration: Number.isFinite(durationRaw) ? Math.max(0, durationRaw) : 0,
        progress: Number.isFinite(progressRaw)
          ? Math.min(1, Math.max(0, progressRaw))
          : 0,
      };
      if (parent !== undefined && parent !== 0 && parent !== '0') {
        normalized.parent = parent;
      }
      if (type && type !== 'task') normalized.type = type;
      if (
        type === 'milestone' &&
        (task.milestone_kind === 'important' ||
          task.milestone_kind === 'ordinary')
      ) {
        normalized.milestone_kind = task.milestone_kind;
      }
      if (task.owner !== undefined) normalized.owner = String(task.owner);
      const reportLevel = Number(task.report_level);
      if (reportLevel === 1 || reportLevel === 2 || reportLevel === 3) {
        normalized.report_level = reportLevel as GanttReportLevel;
      }
      const meetingStatuses: GanttMeetingStatus[] = [
        'on_track',
        'at_risk',
        'blocked',
        'done',
      ];
      if (
        typeof task.meeting_status === 'string' &&
        meetingStatuses.includes(task.meeting_status as GanttMeetingStatus)
      ) {
        normalized.meeting_status =
          task.meeting_status as GanttMeetingStatus;
      }
      if (typeof task.status_note === 'string' && task.status_note.trim()) {
        normalized.status_note = task.status_note;
      }
      if (task.open === false) normalized.open = false;
      tasks.push(normalized);
    }
  }

  const links: GanttLink[] = [];
  if (Array.isArray(source.links)) {
    for (const item of source.links) {
      if (!item || typeof item !== 'object') continue;
      const link = item as Record<string, unknown>;
      const id = normalizeId(link.id);
      const sourceId = normalizeId(link.source);
      const targetId = normalizeId(link.target);
      if (
        id === undefined ||
        sourceId === undefined ||
        targetId === undefined
      ) {
        continue;
      }
      const lag = Number(link.lag);
      const normalized: GanttLink = {
        id,
        source: sourceId,
        target: targetId,
        type: String(link.type ?? '0'),
      };
      if (Number.isFinite(lag) && lag !== 0) normalized.lag = lag;
      links.push(normalized);
    }
  }

  const baseline = normalizeGanttBaseline(source.baseline);
  return baseline ? { tasks, links, baseline } : { tasks, links };
}
