import { Fragment, useEffect, useRef, useState } from 'react';
import { Gantt, type GanttStatic } from 'dhtmlx-gantt';
import 'dhtmlx-gantt/codebase/dhtmlxgantt.css';
import type {
  GanttBaseline,
  GanttData,
  GanttLink,
  GanttMeetingStatus,
  GanttReportLevel,
  GanttTask,
  GanttTaskType,
} from '../types';
import {
  attachBaselineFields,
  computeBaselineSummaries,
  createGanttBaseline,
  formatBaselineIsoDate,
  formatBaselineSavedAt,
  type BaselineSummary,
} from '../ganttBaseline';
import type { CriticalPathResult } from '../ganttCriticalPath';
import {
  computeAutoShift,
  computeChainShift,
  type AutoShiftResult,
  type InitialTaskDelta,
} from '../ganttAutoShift';
import {
  GANTT_TOP_LEVEL_LIMIT,
  GANTT_VIEW_LEVEL,
  buildGanttView,
  computeViewCriticalPath,
  countTopLevelTasks,
  findCanonicalRootId,
  mergeAggregatedEdits,
  type GanttViewMode,
} from '../ganttAggregation';

type ScaleMode = 'weeks' | 'months' | 'quarters' | 'years';

const RU_MONTHS = [
  'янв',
  'фев',
  'мар',
  'апр',
  'май',
  'июн',
  'июл',
  'авг',
  'сен',
  'окт',
  'ноя',
  'дек',
];

const MS_PER_DAY = 86_400_000;

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function formatDate(date: Date | null | undefined): string {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return '';
  return `${pad2(date.getDate())}.${pad2(date.getMonth() + 1)}.${date.getFullYear()}`;
}

function formatIsoDate(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

function isoToDisplayDate(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return value;
  return `${match[3]}.${match[2]}.${match[1]}`;
}

function isoToLocalDate(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return null;
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

function dateDayNumber(date: Date): number {
  return Math.floor(
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / MS_PER_DAY,
  );
}

function isoDayNumber(value: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return null;
  return Math.floor(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])) /
      MS_PER_DAY,
  );
}

function formatTaskEnd(task: { start_date?: Date; duration?: number }): string {
  if (!(task.start_date instanceof Date)) return '';
  const duration = Math.max(0, Number(task.duration) || 0);
  const end = new Date(
    task.start_date.getTime() + Math.max(0, duration - 1) * MS_PER_DAY,
  );
  return formatDate(end);
}

function stepsWord(count: number): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return 'шаг';
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
    return 'шага';
  }
  return 'шагов';
}

function monthLabel(date: Date): string {
  return `${RU_MONTHS[date.getMonth()]} ${String(date.getFullYear()).slice(2)}`;
}

function quarterLabel(date: Date): string {
  const quarter = Math.floor(date.getMonth() / 3) + 1;
  return `${quarter} кв. ${String(date.getFullYear()).slice(2)}`;
}

function isoWeekNumber(date: Date): { week: number; year: number } {
  const target = new Date(
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()),
  );
  const dayNumber = (target.getUTCDay() + 6) % 7; // понедельник = 0
  target.setUTCDate(target.getUTCDate() - dayNumber + 3); // четверг этой недели
  const weekYear = target.getUTCFullYear();
  const firstThursday = new Date(Date.UTC(weekYear, 0, 4));
  const firstDayNumber = (firstThursday.getUTCDay() + 6) % 7;
  firstThursday.setUTCDate(firstThursday.getUTCDate() - firstDayNumber + 3);
  const week =
    1 +
    Math.round(
      (target.getTime() - firstThursday.getTime()) / (7 * MS_PER_DAY),
    );
  return { week, year: weekYear };
}

function weekLabel(date: Date): string {
  const { week, year } = isoWeekNumber(date);
  return `КН${pad2(week)} ${String(year).slice(2)}`;
}

function scalesFor(mode: ScaleMode) {
  if (mode === 'weeks') {
    return [{ unit: 'week', step: 1, format: (date: Date) => weekLabel(date) }];
  }
  if (mode === 'quarters') {
    return [
      { unit: 'month', step: 3, format: (date: Date) => quarterLabel(date) },
    ];
  }
  if (mode === 'years') {
    return [
      { unit: 'year', step: 1, format: (date: Date) => String(date.getFullYear()) },
    ];
  }
  return [{ unit: 'month', step: 1, format: (date: Date) => monthLabel(date) }];
}

function minColumnWidthFor(mode: ScaleMode): number {
  if (mode === 'weeks') return 76;
  if (mode === 'quarters') return 82;
  if (mode === 'years') return 130;
  return 51;
}

const ZOOM_LEVELS = [0.75, 0.9, 1, 1.2, 1.45, 1.75, 2.1];
const DEFAULT_ZOOM_INDEX = 2;
const GANTT_HIDDEN_COLUMNS_KEY = 'finmodel-gantt-hidden-columns-v1';
const DEFAULT_HIDDEN_GANTT_COLUMNS = [
  'start_date',
  'owner',
  'progress',
  'baseline_start',
] as const;

interface GanttColumnCatalogItem {
  name: string;
  label: string;
  locked?: boolean;
}

function availableGanttColumns(
  mode: GanttViewMode,
  showBaseline: boolean,
): GanttColumnCatalogItem[] {
  const items: GanttColumnCatalogItem[] = [
    { name: 'text', label: 'Задача', locked: true },
    { name: 'start_date', label: 'Начало' },
    { name: 'end_date', label: 'Окончание' },
    { name: 'owner', label: 'Ответственный' },
    { name: 'progress', label: 'Готово' },
  ];
  if (mode !== 'detail') {
    items.push({ name: 'meeting_status', label: 'Статус' });
  }
  if (showBaseline) {
    items.push(
      { name: 'baseline_start', label: 'База: начало' },
      { name: 'baseline_end', label: 'База: окончание' },
      { name: 'baseline_delta', label: 'Δ, дн.' },
    );
  }
  return items;
}

function defaultHiddenColumns(): Set<string> {
  return new Set(DEFAULT_HIDDEN_GANTT_COLUMNS);
}

function readHiddenColumns(): Set<string> {
  try {
    if (typeof localStorage === 'undefined') return defaultHiddenColumns();
    const raw = localStorage.getItem(GANTT_HIDDEN_COLUMNS_KEY);
    if (raw === null) return defaultHiddenColumns();
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return defaultHiddenColumns();
    return new Set(
      parsed.filter(
        (value): value is string =>
          typeof value === 'string' && value !== '' && value !== 'text',
      ),
    );
  } catch {
    return defaultHiddenColumns();
  }
}

function persistHiddenColumns(hidden: Set<string>): void {
  try {
    if (typeof localStorage === 'undefined') return;
    // Always store the explicit selection (including an empty list) so that
    // "Показать все" stays in effect after reload instead of falling back to
    // the default hidden columns.
    localStorage.setItem(GANTT_HIDDEN_COLUMNS_KEY, JSON.stringify([...hidden]));
  } catch {
    // Preferences can be unavailable in private mode.
  }
}

function columnWidthFor(mode: ScaleMode, zoomIndex: number): number {
  const factor = ZOOM_LEVELS[zoomIndex] ?? 1;
  return Math.max(24, Math.round(minColumnWidthFor(mode) * factor));
}

function hasTaskParent(parent: unknown): boolean {
  return (
    parent !== undefined &&
    parent !== null &&
    parent !== 0 &&
    parent !== '0' &&
    parent !== ''
  );
}

const MEETING_STATUS_OPTIONS: Array<{
  value: GanttMeetingStatus;
  label: string;
}> = [
  { value: 'on_track', label: 'В графике' },
  { value: 'at_risk', label: 'Под риском' },
  { value: 'blocked', label: 'Заблокировано' },
  { value: 'done', label: 'Выполнено' },
];

const MEETING_STATUS_LABELS: Record<GanttMeetingStatus, string> = {
  on_track: 'В графике',
  at_risk: 'Под риском',
  blocked: 'Заблокировано',
  done: 'Выполнено',
};

function normalizeMeetingStatus(value: unknown): GanttMeetingStatus | undefined {
  if (
    value === 'on_track' ||
    value === 'at_risk' ||
    value === 'blocked' ||
    value === 'done'
  ) {
    return value;
  }
  return undefined;
}

function normalizeReportLevel(value: unknown): GanttReportLevel | undefined {
  const numeric = Number(value);
  if (numeric === 1 || numeric === 2 || numeric === 3) return numeric;
  return undefined;
}

function formatMeetingStatus(value: unknown): string {
  const status = normalizeMeetingStatus(value);
  if (!status) return '—';
  return `<span class="gantt-status-badge gantt-status-${status}">${
    MEETING_STATUS_LABELS[status]
  }</span>`;
}

function setsEqual(a: Set<string>, b: Set<string>): boolean {
  if (a.size !== b.size) return false;
  for (const value of a) {
    if (!b.has(value)) return false;
  }
  return true;
}

function buildColumns(
  mode: GanttViewMode,
  showBaseline: boolean,
  hiddenColumns: Set<string>,
) {
  const columns: Array<Record<string, unknown>> = [
    { name: 'text', label: 'Задача', tree: true, width: 225, resize: true },
    {
      name: 'start_date',
      label: 'Начало',
      align: 'center',
      width: 82,
      template: (task: { start_date?: Date }) => formatDate(task.start_date),
    },
    {
      name: 'end_date',
      label: 'Окончание',
      align: 'center',
      width: 86,
      template: (task: { start_date?: Date; duration?: number }) =>
        formatTaskEnd(task),
    },
    {
      name: 'owner',
      label: 'Ответственный',
      align: 'left',
      width: 112,
      template: (task: Record<string, unknown>) => String(task.owner ?? ''),
    },
    {
      name: 'progress',
      label: 'Готово',
      align: 'center',
      width: 55,
      template: (task: { progress?: number }) =>
        `${Math.round((task.progress || 0) * 100)}%`,
    },
  ];
  if (mode !== 'detail') {
    columns.push({
      name: 'meeting_status',
      label: 'Статус',
      align: 'center',
      width: 100,
      template: (task: Record<string, unknown>) =>
        formatMeetingStatus(task.meeting_status),
    });
  }
  if (showBaseline) {
    columns.push(
      {
        name: 'baseline_start',
        label: 'База: начало',
        align: 'center',
        width: 82,
        template: (task: Record<string, unknown>) => {
          const value = task.baseline_start;
          if (!value) return '<span class="gantt-baseline-na">—</span>';
          return `<span class="gantt-baseline-date" title="Базовый план: начало">${formatBaselineIsoDate(
            String(value),
          )}</span>`;
        },
      },
      {
        name: 'baseline_end',
        label: 'База: окончание',
        align: 'center',
        width: 86,
        template: (task: Record<string, unknown>) => {
          const value = task.baseline_end;
          if (!value) return '<span class="gantt-baseline-na">—</span>';
          return `<span class="gantt-baseline-date" title="Базовый план: окончание">${formatBaselineIsoDate(
            String(value),
          )}</span>`;
        },
      },
      {
        name: 'baseline_delta',
        label: 'Δ, дн.',
        align: 'center',
        width: 58,
        template: (task: Record<string, unknown>) => {
          const raw = task.baseline_delta;
          if (
            raw === null ||
            raw === undefined ||
            raw === '' ||
            !Number.isFinite(Number(raw))
          ) {
            return '<span class="gantt-baseline-delta na">—</span>';
          }
          const delta = Number(raw);
          const kind = delta > 0 ? 'late' : delta < 0 ? 'early' : 'zero';
          const label =
            delta > 0
              ? `+${delta}`
              : delta < 0
                ? `−${Math.abs(delta)}`
                : '0';
          const title =
            delta > 0
              ? `Просрочка относительно базового плана: +${delta} дн.`
              : delta < 0
                ? `Опережение базового плана: ${Math.abs(delta)} дн.`
                : 'Отклонение отсутствует: 0 дн.';
          return `<span class="gantt-baseline-delta ${kind}" title="${title}">${label}</span>`;
        },
      },
    );
  }
  const visibleColumns = columns.filter((column) => {
    const name = String(column.name ?? '');
    return name === 'text' || !hiddenColumns.has(name);
  });
  return visibleColumns;
}

function applyChartViewConfig(
  chart: GanttStatic,
  mode: GanttViewMode,
  showBaseline: boolean,
  hiddenColumns: Set<string> = new Set(),
): void {
  const editable = mode === 'detail';
  const columns = buildColumns(mode, showBaseline, hiddenColumns);
  chart.config.columns = columns as unknown as GanttStatic['config']['columns'];
  const totalWidth = columns.reduce(
    (sum, column) => sum + (Number(column.width) || 0),
    0,
  );
  chart.config.grid_width = Math.max(160, totalWidth);
  chart.config.drag_move = editable;
  chart.config.drag_resize = editable;
  chart.config.drag_progress = editable;
  chart.config.drag_links = editable;
  chart.config.order_branch = editable;
  chart.config.order_branch_free = editable;
  chart.config.details_on_dblclick = editable;
  chart.config.readonly = false;
}

function parentSection() {
  return {
    name: 'parent',
    height: 44,
    map_to: 'parent',
    type: 'parent',
    allow_root: true,
    root_label: 'Верхний уровень (без родителя)',
    filter: (_id: string | number, taskItem: { type?: string }) =>
      taskItem.type !== 'milestone',
  };
}

function typeSection() {
  return {
    name: 'type',
    height: 44,
    map_to: 'type',
    type: 'select',
    options: [
      { key: 'task', label: 'Задача' },
      { key: 'milestone', label: 'Веха' },
    ],
  };
}

function milestoneKindSection() {
  return {
    name: 'milestone_kind',
    height: 44,
    map_to: 'milestone_kind',
    type: 'select',
    default_value: 'important',
    options: [
      { key: 'important', label: 'Важная — красная' },
      { key: 'ordinary', label: 'Обычная — серая' },
    ],
  };
}

function reportLevelSection() {
  return {
    name: 'report_level',
    height: 44,
    map_to: 'report_level',
    type: 'select',
    default_value: '1',
    options: [
      { key: '1', label: '1 — Руководство (до 12 блоков)' },
      { key: '2', label: '2 — Планёрки' },
      { key: '3', label: '3 — Детально' },
    ],
  };
}

function buildTaskSections() {
  return [
    {
      name: 'description',
      height: 60,
      map_to: 'text',
      type: 'textarea',
      focus: true,
    },
    typeSection(),
    milestoneKindSection(),
    { name: 'time', height: 72, type: 'duration', map_to: 'auto' },
    parentSection(),
    reportLevelSection(),
    { name: 'progress', height: 44, map_to: 'progress', type: 'progress' },
    { name: 'owner', height: 44, map_to: 'owner', type: 'text' },
  ];
}

function buildProjectSections() {
  return [
    {
      name: 'description',
      height: 60,
      map_to: 'text',
      type: 'textarea',
      focus: true,
    },
    { name: 'type', height: 44, map_to: 'type', type: 'typeselect' },
    { name: 'time', height: 72, type: 'duration', map_to: 'auto', readonly: true },
    parentSection(),
    reportLevelSection(),
    { name: 'owner', height: 44, map_to: 'owner', type: 'text' },
  ];
}

function isTopTwoHierarchyLevels(
  chart: GanttStatic,
  task: { parent?: unknown },
): boolean {
  if (!hasTaskParent(task.parent)) return true;
  try {
    const parent = chart.getTask(task.parent as string | number) as
      | { parent?: unknown }
      | undefined;
    if (!parent) return true;
    return !hasTaskParent(parent.parent);
  } catch {
    return false;
  }
}

function configureChart(
  chart: GanttStatic,
  criticalPathRef: { current: CriticalPathResult | null },
  overdueActiveRef: { current: boolean },
  overdueIdsRef: { current: Set<string> },
  showBaseline: boolean,
  hiddenColumns: Set<string>,
): void {
  chart.config.date_format = '%d.%m.%Y';
  chart.config.xml_date = '%d.%m.%Y';
  chart.config.start_on_monday = true;
  chart.config.scales = scalesFor('months') as unknown as GanttStatic['config']['scales'];
  chart.config.min_column_width = minColumnWidthFor('months');
  chart.config.row_height = 36;
  chart.config.bar_height = 20;
  chart.config.grid_width = 560;
  chart.config.grid_resize = true;
  chart.config.show_chart = true;
  chart.config.readonly = false;
  chart.config.drag_move = true;
  chart.config.drag_resize = true;
  chart.config.drag_progress = true;
  chart.config.drag_links = true;
  chart.config.show_links = true;
  chart.config.link_line_width = 1.25;
  chart.config.link_arrow_size = 2;
  chart.config.link_radius = 2;
  chart.config.open_tree_initially = true;
  chart.config.round_dnd_dates = false;
  chart.config.select_task = true;
  chart.config.details_on_dblclick = true;
  chart.config.order_branch = true;
  chart.config.order_branch_free = true;
  chart.config.auto_types = true;

  const labels = chart.locale.labels as unknown as Record<string, string>;
  Object.assign(labels, {
    section_description: 'Название задачи',
    section_time: 'Сроки',
    section_progress: 'Готовность, %',
    section_owner: 'Ответственный',
    section_parent: 'Родительская задача',
    section_milestone_kind: 'Вид вехи',
    section_type: 'Тип',
    section_report_level: 'Уровень отчёта',
    gantt_save_btn: 'Сохранить',
    gantt_cancel_btn: 'Отмена',
    gantt_delete_btn: 'Удалить',
    new_task: 'Новая задача',
    confirm_deleting: 'Удалить задачу безвозвратно?',
    type_task: 'Задача',
    type_project: 'Этап / проект',
    type_milestone: 'Веха',
    days: 'дн.',
  });
  const localeDate = chart.locale.date as unknown as {
    month_full: string[];
    month_short: string[];
    day_full: string[];
    day_short: string[];
  };
  localeDate.month_full = [
    'Январь',
    'Февраль',
    'Март',
    'Апрель',
    'Май',
    'Июнь',
    'Июль',
    'Август',
    'Сентябрь',
    'Октябрь',
    'Ноябрь',
    'Декабрь',
  ];
  localeDate.month_short = RU_MONTHS.map(
    (month) => month.charAt(0).toUpperCase() + month.slice(1),
  );
  localeDate.day_full = [
    'Воскресенье',
    'Понедельник',
    'Вторник',
    'Среда',
    'Четверг',
    'Пятница',
    'Суббота',
  ];
  localeDate.day_short = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
  (chart.templates as unknown as Record<string, unknown>).task_end_date = (
    date: Date,
  ) => formatDate(date);

  applyChartViewConfig(chart, 'detail', showBaseline, hiddenColumns);

  chart.config.lightbox.sections =
    buildTaskSections() as unknown as GanttStatic['config']['lightbox']['sections'];
  chart.config.lightbox.milestone_sections =
    buildTaskSections() as unknown as GanttStatic['config']['lightbox']['milestone_sections'];
  chart.config.lightbox.project_sections =
    buildProjectSections() as unknown as GanttStatic['config']['lightbox']['project_sections'];

  chart.templates.timeline_cell_class = (_task, date) => {
    if (date.getDay() === 0 || date.getDay() === 6) return 'mock-weekend';
    return '';
  };
  chart.templates.grid_row_class = (_start, _end, task) => {
    const classes: string[] = [];
    if (
      isTopTwoHierarchyLevels(chart, task as unknown as { parent?: unknown })
    ) {
      classes.push('gantt-bold-row');
    }
    const taskId = (task as { id?: string | number }).id;
    const path = criticalPathRef.current;
    const onPath =
      path !== null &&
      taskId !== undefined &&
      path.taskIds.some((id) => String(id) === String(taskId));
    const isOverdue =
      overdueActiveRef.current &&
      taskId !== undefined &&
      overdueIdsRef.current.has(String(taskId));
    if (isOverdue && (!path || onPath)) {
      classes.push('gantt-overdue-row');
    }
    if (onPath) {
      classes.push('gantt-critical-row');
    }
    return classes.join(' ');
  };
  chart.templates.task_class = (_start, _end, task) => {
    const classes: string[] = [];
    if (task.type === 'milestone') {
      const kind = (task as unknown as { milestone_kind?: string })
        .milestone_kind;
      classes.push(
        kind === 'ordinary'
          ? 'gantt-milestone-ordinary'
          : 'gantt-milestone-important',
      );
    } else if (
      isTopTwoHierarchyLevels(chart, task as unknown as { parent?: unknown })
    ) {
      classes.push('gantt-top-level-bar');
    }
    const taskId = (task as { id?: string | number }).id;
    const path = criticalPathRef.current;
    const onPath =
      path !== null &&
      taskId !== undefined &&
      path.taskIds.some((id) => String(id) === String(taskId));
    const isOverdue =
      overdueActiveRef.current &&
      taskId !== undefined &&
      overdueIdsRef.current.has(String(taskId));
    if (isOverdue && (!path || onPath)) {
      classes.push('gantt-overdue');
    }
    if (path && taskId !== undefined) {
      classes.push(onPath ? 'gantt-critical-bar' : 'gantt-path-dimmed');
    } else if (
      overdueActiveRef.current &&
      taskId !== undefined &&
      !isOverdue
    ) {
      classes.push('gantt-overdue-dimmed');
    }
    return classes.join(' ');
  };
  chart.templates.link_class = (link) => {
    const path = criticalPathRef.current;
    if (path) {
      const linkId = (link as { id?: string | number }).id;
      const onPath =
        linkId !== undefined &&
        path.linkIds.some((id) => String(id) === String(linkId));
      return onPath ? 'gantt-critical-link' : 'gantt-link-dimmed';
    }
    if (overdueActiveRef.current) {
      const item = link as {
        source?: string | number;
        target?: string | number;
      };
      const hasOverdueEndpoint =
        (item.source !== undefined &&
          overdueIdsRef.current.has(String(item.source))) ||
        (item.target !== undefined &&
          overdueIdsRef.current.has(String(item.target)));
      return hasOverdueEndpoint ? '' : 'gantt-link-dimmed';
    }
    return '';
  };
}

function parseChartData(chart: GanttStatic, data: GanttData): void {
  const tasks = data.tasks.map((task) => {
    const item: Record<string, unknown> = {
      id: task.id,
      text: task.text,
      start_date: isoToDisplayDate(task.start_date),
      duration: Math.max(0, Number(task.duration) || 0),
      progress: Math.min(1, Math.max(0, Number(task.progress) || 0)),
      open: task.open !== false,
    };
    if (task.parent !== undefined) item.parent = task.parent;
    if (task.type) item.type = task.type;
    if (task.type === 'milestone') {
      item.milestone_kind =
        task.milestone_kind === 'ordinary' ? 'ordinary' : 'important';
    }
    if (task.owner !== undefined) item.owner = task.owner;
    if (task.report_level !== undefined) {
      item.report_level = String(task.report_level);
    }
    if (task.meeting_status) item.meeting_status = task.meeting_status;
    if (task.status_note) item.status_note = task.status_note;
    const derived = task as GanttTask & {
      baseline_start?: string | null;
      baseline_end?: string | null;
      baseline_delta?: number | null;
      baseline_duration?: number | null;
    };
    item.baseline_start = derived.baseline_start ?? null;
    item.baseline_end = derived.baseline_end ?? null;
    item.baseline_delta = derived.baseline_delta ?? null;
    item.baseline_duration = derived.baseline_duration ?? null;
    return item;
  });
  const links = data.links.map((link) => ({
    id: link.id,
    source: link.source,
    target: link.target,
    type: link.type || '0',
    ...(link.lag ? { lag: link.lag } : {}),
  }));
  chart.parse({ data: tasks, links });
}

function collectChartData(chart: GanttStatic): GanttData {
  const tasks: GanttTask[] = [];
  chart.eachTask((rawTask) => {
    const task = rawTask as unknown as Record<string, unknown>;
    const id = task.id as string | number;
    const startDate = task.start_date instanceof Date ? task.start_date : null;
    const item: GanttTask = {
      id,
      text: String(task.text ?? ''),
      start_date: startDate ? formatIsoDate(startDate) : '',
      duration: Math.max(0, Number(task.duration) || 0),
      progress: Math.min(1, Math.max(0, Number(task.progress) || 0)),
    };
    if (!item.start_date) return;
    const parent = task.parent;
    if (
      (typeof parent === 'number' && parent !== 0) ||
      (typeof parent === 'string' && parent !== '0' && parent !== '')
    ) {
      item.parent = parent as string | number;
    }
    if (task.type === 'project' || task.type === 'milestone') {
      item.type = task.type as GanttTaskType;
    }
    if (task.type === 'milestone') {
      item.milestone_kind =
        task.milestone_kind === 'ordinary' ? 'ordinary' : 'important';
    }
    if (task.owner !== undefined && task.owner !== null) {
      item.owner = String(task.owner);
    }
    const reportLevel = normalizeReportLevel(task.report_level);
    if (reportLevel) item.report_level = reportLevel;
    const meetingStatus = normalizeMeetingStatus(task.meeting_status);
    if (meetingStatus) item.meeting_status = meetingStatus;
    if (typeof task.status_note === 'string' && task.status_note.trim()) {
      item.status_note = task.status_note;
    }
    if (task.open === false) item.open = false;
    tasks.push(item);
  });

  const links: GanttLink[] = chart.getLinks().map((link) => {
    const item: GanttLink = {
      id: link.id,
      source: link.source,
      target: link.target,
      type: String(link.type ?? '0'),
    };
    const lag = Number(link.lag);
    if (Number.isFinite(lag) && lag !== 0) item.lag = lag;
    return item;
  });

  return { tasks, links };
}

interface ViewStats {
  topRows: number;
  midRows: number;
  detailRows: number;
  topLevelCount: number;
  topLevelOverLimit: boolean;
  overdueLeafCount: number;
}

function withBaseline(
  data: GanttData,
  baseline: GanttBaseline | undefined,
): GanttData {
  return baseline ? { ...data, baseline } : data;
}

function computeViewStats(source: GanttData): ViewStats {
  const top = buildGanttView(source, 1);
  const mid = buildGanttView(source, 2);
  return {
    topRows: top.taskIds.length,
    midRows: mid.taskIds.length,
    detailRows: Array.isArray(source.tasks) ? source.tasks.length : 0,
    topLevelCount: top.topLevelCount,
    topLevelOverLimit: top.topLevelOverLimit,
    overdueLeafCount: top.overdueLeafCount,
  };
}

interface StatusDraft {
  id: string | number;
  text: string;
  owner: string;
  progressPct: number;
  meeting_status: GanttMeetingStatus;
  status_note: string;
  hasChildren: boolean;
  isMilestone: boolean;
  progressEditable: boolean;
}

export function GanttSchedule({
  ganttData,
  onChange,
}: {
  ganttData: GanttData | undefined;
  onChange: (next: GanttData) => void;
}) {
  const initialSource: GanttData = ganttData ?? { tasks: [], links: [] };
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<GanttStatic | null>(null);
  const baselineSummaryRef = useRef<Map<string, BaselineSummary>>(new Map());
  const baselineRef = useRef<GanttBaseline | undefined>(initialSource.baseline);
  const baselineVisibleRef = useRef(Boolean(initialSource.baseline));
  const [baseline, setBaseline] = useState<GanttBaseline | undefined>(
    initialSource.baseline,
  );
  const [baselineVisible, setBaselineVisible] = useState(
    Boolean(initialSource.baseline),
  );
  const [confirmBaselineUpdate, setConfirmBaselineUpdate] = useState(false);
  const [hiddenColumns, setHiddenColumns] = useState<Set<string>>(() =>
    readHiddenColumns(),
  );
  const hiddenColumnsRef = useRef<Set<string>>(hiddenColumns);
  const [columnsMenuOpen, setColumnsMenuOpen] = useState(false);
  const columnsWrapRef = useRef<HTMLDivElement | null>(null);
  const pendingNewTaskIdRef = useRef<string | number | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const readyRef = useRef(false);
  const switchingViewRef = useRef(false);
  const sourceDataRef = useRef<GanttData>(initialSource);
  const [viewMode, setViewMode] = useState<GanttViewMode>('detail');
  const viewModeRef = useRef<GanttViewMode>('detail');
  const [scaleMode, setScaleMode] = useState<ScaleMode>('months');
  const scaleModeRef = useRef<ScaleMode>('months');
  const [zoomIndex, setZoomIndex] = useState(DEFAULT_ZOOM_INDEX);
  const zoomIndexRef = useRef(DEFAULT_ZOOM_INDEX);
  const [stats, setStats] = useState<ViewStats>(() =>
    computeViewStats(initialSource),
  );
  const [selectedTaskId, setSelectedTaskId] = useState<string | number | null>(
    null,
  );
  const [selectedTaskIsMilestone, setSelectedTaskIsMilestone] = useState(false);
  const [overdueActive, setOverdueActive] = useState(false);
  const overdueActiveRef = useRef(false);
  const overdueIdsRef = useRef<Set<string>>(
    new Set(
      buildGanttView(initialSource, 3).overdueIds.map((id) => String(id)),
    ),
  );
  const [criticalPathActive, setCriticalPathActive] = useState(false);
  const [criticalPath, setCriticalPath] = useState<CriticalPathResult | null>(
    null,
  );
  const criticalPathRef = useRef<CriticalPathResult | null>(null);
  const criticalPathKeyRef = useRef('');
  const criticalPathActiveRef = useRef(false);
  const selectedTaskIdRef = useRef<string | number | null>(null);
  const applyCriticalPathRef = useRef<(force?: boolean) => void>(() => {});
  const renderViewRef = useRef<
    (
      mode: GanttViewMode,
      opts?: {
        selectedId?: string | number | null;
        revealId?: string | number | null;
      },
    ) => void
  >(() => {});
  const switchViewRef = useRef<
    (
      mode: GanttViewMode,
      opts?: {
        selectedId?: string | number | null;
        revealId?: string | number | null;
      },
    ) => void
  >(() => {});
  const openStatusModalRef = useRef<(id: string | number) => void>(() => {});
  const pendingMoveRef = useRef<{
    id: string | number;
    oldParent: string | number | null;
    oldLevel: number;
  } | null>(null);
  const nowMarkerRef = useRef<HTMLDivElement | null>(null);
  const updateNowMarkerRef = useRef<() => void>(() => {});
  const updateBaselineLayerRef = useRef<() => void>(() => {});
  const updateBaselineFieldsRef = useRef<
    (source: GanttData, mode: GanttViewMode) => void
  >(() => {});
  const [limitMessage, setLimitMessage] = useState('');
  const [statusDraft, setStatusDraft] = useState<StatusDraft | null>(null);
  const [autoShiftActive, setAutoShiftActive] = useState(true);
  const autoShiftActiveRef = useRef(true);
  const cascadeBusyRef = useRef(false);
  const pendingCascadeRootsRef = useRef<Set<string>>(new Set());
  const pendingCascadeDeltasRef = useRef<
    Map<string, { startDelta: number; endDelta: number }>
  >(new Map());

  function notifyLimit(text: string): void {
    setLimitMessage(text);
    window.setTimeout(() => {
      const lightbox = document.querySelector('.gantt_cal_light');
      if (!lightbox) return;
      let inline = lightbox.querySelector(
        '.gantt-limit-inline',
      ) as HTMLElement | null;
      if (!inline) {
        inline = document.createElement('div');
        inline.className = 'gantt-limit-inline';
        const host =
          (lightbox.querySelector('.gantt_cal_light_content') as HTMLElement | null) ??
          (lightbox as HTMLElement);
        host.prepend(inline);
      }
      inline.textContent = text;
    }, 0);
  }

  function clearLimitMessage(): void {
    setLimitMessage('');
    document
      .querySelectorAll('.gantt-limit-inline')
      .forEach((node) => node.remove());
  }

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const chart = Gantt.getGanttInstance();
    chartRef.current = chart;
    const initialView = buildGanttView(sourceDataRef.current, 3);
    overdueIdsRef.current = new Set(
      initialView.overdueIds.map((id) => String(id)),
    );
    configureChart(
      chart,
      criticalPathRef,
      overdueActiveRef,
      overdueIdsRef,
      Boolean(baselineRef.current),
      hiddenColumnsRef.current,
    );

    const updateNowMarker = () => {
      const currentChart = chartRef.current;
      const currentContainer = containerRef.current;
      const marker = nowMarkerRef.current;
      if (!currentChart || !currentContainer || !marker) return;
      try {
        const timeline = currentContainer.querySelector(
          '.gantt_task',
        ) as HTMLElement | null;
        if (!timeline) {
          marker.style.display = 'none';
          return;
        }
        const wrap = marker.parentElement;
        if (!wrap) return;
        const wrapRect = wrap.getBoundingClientRect();
        const timelineRect = timeline.getBoundingClientRect();
        const scroll = currentChart.getScrollState();
        const pos = currentChart.posFromDate(new Date());
        const left = timelineRect.left - wrapRect.left;
        const right = timelineRect.right - wrapRect.left;
        const x = left + pos - scroll.x;
        if (
          !Number.isFinite(x) ||
          x < left ||
          x > right ||
          timelineRect.height <= 0
        ) {
          marker.style.display = 'none';
          return;
        }
        marker.style.display = 'block';
        marker.style.left = `${Math.round(x)}px`;
        marker.style.top = `${Math.round(timelineRect.top - wrapRect.top)}px`;
        marker.style.height = `${Math.round(timelineRect.height)}px`;
      } catch {
        marker.style.display = 'none';
      }
    };
    updateNowMarkerRef.current = updateNowMarker;

    let hoveredTaskId: string | null = null;
    const clearRowHover = () => {
      if (hoveredTaskId === null) return;
      hoveredTaskId = null;
      container
        .querySelectorAll('.gantt-row-hover')
        .forEach((node) => node.classList.remove('gantt-row-hover'));
    };
    const handleRowHover = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) {
        clearRowHover();
        return;
      }
      const holder = target.closest(
        '.gantt_row, .gantt_task_row, .gantt_task_line',
      ) as HTMLElement | null;
      if (!holder || !container.contains(holder)) {
        clearRowHover();
        return;
      }
      const taskId =
        holder.getAttribute('data-task-id') ?? holder.getAttribute('task_id');
      if (!taskId) {
        clearRowHover();
        return;
      }
      if (taskId === hoveredTaskId) return;
      hoveredTaskId = taskId;
      container
        .querySelectorAll('.gantt_row, .gantt_task_row')
        .forEach((node) => {
          if (node.getAttribute('data-task-id') === taskId) {
            node.classList.add('gantt-row-hover');
          } else {
            node.classList.remove('gantt-row-hover');
          }
        });
    };
    container.addEventListener('mouseover', handleRowHover);
    container.addEventListener('mouseleave', clearRowHover);

    const pathKeyOf = (path: CriticalPathResult | null): string =>
      path
        ? `${String(path.requestedId)}|${path.taskIds
            .map(String)
            .join(',')}|${path.linkIds.map(String).join(',')}`
        : '';

    const applyCriticalPath = (source?: GanttData, force = false) => {
      const currentChart = chartRef.current;
      if (!currentChart) return;
      const active = criticalPathActiveRef.current;
      const targetId = selectedTaskIdRef.current;
      const sourceNow = source ?? sourceDataRef.current;
      const viewLevel = GANTT_VIEW_LEVEL[viewModeRef.current];
      const next =
        active && targetId !== null
          ? computeViewCriticalPath(sourceNow, viewLevel, targetId)
          : null;
      const nextKey = pathKeyOf(next);
      const changed = force || nextKey !== criticalPathKeyRef.current;
      criticalPathRef.current = next;
      criticalPathKeyRef.current = nextKey;
      setCriticalPath(next);
      if (changed) {
        try {
          currentChart.refreshData();
        } catch {
          // The chart may be refreshing already.
        }
      }
    };
    applyCriticalPathRef.current = (force?: boolean) =>
      applyCriticalPath(sourceDataRef.current, Boolean(force));

    const updateOverdueIds = (
      source: GanttData,
      mode: GanttViewMode,
      refresh: boolean,
    ) => {
      const view = buildGanttView(source, GANTT_VIEW_LEVEL[mode]);
      const nextSet = new Set(view.overdueIds.map((id) => String(id)));
      const changed = !setsEqual(nextSet, overdueIdsRef.current);
      overdueIdsRef.current = nextSet;
      if (changed && refresh && overdueActiveRef.current) {
        try {
          chartRef.current?.refreshData();
        } catch {
          // The chart may be refreshing already.
        }
      }
    };

    const updateBaselineFields = (
      source: GanttData,
      mode: GanttViewMode,
    ) => {
      if (!baselineRef.current || !chartRef.current) return;
      const currentChart = chartRef.current;
      const view = buildGanttView(source, GANTT_VIEW_LEVEL[mode]);
      const summaries = computeBaselineSummaries(
        source,
        view.data.tasks,
        baselineRef.current,
        mode !== 'detail',
      );
      baselineSummaryRef.current = summaries;
      let changed = false;
      try {
        currentChart.eachTask((rawTask) => {
          const taskRecord = rawTask as unknown as Record<string, unknown>;
          const summary = summaries.get(String(taskRecord.id));
          if (!summary) return;
          taskRecord.baseline_start = summary.baseline_start;
          taskRecord.baseline_end = summary.baseline_end;
          taskRecord.baseline_delta = summary.baseline_delta;
          taskRecord.baseline_duration = summary.baseline_duration;
          changed = true;
        });
      } catch {
        changed = false;
      }
      if (changed) {
        try {
          currentChart.refreshData();
        } catch {
          // The chart may be refreshing already.
        }
      }
      window.setTimeout(() => updateBaselineLayerRef.current(), 0);
    };
    updateBaselineFieldsRef.current = updateBaselineFields;

    const syncFromChart = () => {
      if (!readyRef.current || switchingViewRef.current || !chartRef.current) {
        return;
      }
      const currentChart = chartRef.current;
      const mode = viewModeRef.current;
      if (mode === 'detail') {
        const next = withBaseline(
          collectChartData(currentChart),
          baselineRef.current,
        );
        sourceDataRef.current = next;
        setStats(computeViewStats(next));
        updateOverdueIds(next, 'detail', true);
        onChangeRef.current(next);
        updateBaselineFields(next, 'detail');
        applyCriticalPath(next);
      } else {
        const edited = collectChartData(currentChart);
        const mergedRaw = mergeAggregatedEdits(sourceDataRef.current, edited);
        if (mergedRaw !== sourceDataRef.current) {
          const merged = withBaseline(mergedRaw, baselineRef.current);
          sourceDataRef.current = merged;
          setStats(computeViewStats(merged));
          updateOverdueIds(merged, mode, true);
          onChangeRef.current(merged);
          updateBaselineFields(merged, mode);
          applyCriticalPath(merged);
        }
      }
    };

    let syncTimer: number | null = null;
    const scheduleSync = () => {
      if (syncTimer !== null) window.clearTimeout(syncTimer);
      syncTimer = window.setTimeout(() => {
        syncTimer = null;
        syncFromChart();
      }, 0);
    };

    const attachSync = (eventName: string) => {
      (
        chart as unknown as {
          attachEvent: (name: string, handler: () => boolean) => void;
        }
      ).attachEvent(eventName, () => {
        scheduleSync();
        return true;
      });
    };

    const ganttApi = chart as unknown as {
      attachEvent: (
        name: string,
        handler: (...args: any[]) => boolean | void,
      ) => void;
      getTask: (id: string | number) => Record<string, any> | undefined;
      deleteTask: (id: string | number) => void;
      getChildren: (id: string | number) => any[];
      updateTask: (id: string | number, patch: Record<string, unknown>) => void;
    };
    const idsEqual = (a: unknown, b: unknown) => String(a) === String(b);
    const isDescendant = (ancestorId: unknown, nodeId: unknown): boolean => {
      let current = ganttApi.getTask(nodeId as string | number);
      let guard = 0;
      while (
        current &&
        current.parent !== undefined &&
        current.parent !== null &&
        !idsEqual(current.parent, 0) &&
        !idsEqual(current.parent, '') &&
        guard < 1000
      ) {
        if (idsEqual(current.parent, ancestorId)) return true;
        current = ganttApi.getTask(current.parent as string | number);
        guard += 1;
      }
      return false;
    };

    const taskScheduleDelta = (
      id: string | number,
    ): { startDelta: number; endDelta: number } | null => {
      const sourceTask = sourceDataRef.current.tasks.find(
        (task) => String(task.id) === String(id),
      );
      const raw = ganttApi.getTask(id);
      if (
        !sourceTask ||
        !raw ||
        !(raw.start_date instanceof Date)
      ) {
        return null;
      }
      const oldStartDay = isoDayNumber(sourceTask.start_date);
      if (oldStartDay === null) return null;
      const oldDuration = Math.max(0, Number(sourceTask.duration) || 0);
      const oldEndDay = oldStartDay + oldDuration;
      const newStartDay = dateDayNumber(raw.start_date);
      const newDuration = Math.max(0, Number(raw.duration) || 0);
      const newEndDay = newStartDay + newDuration;
      const startDelta = newStartDay - oldStartDay;
      const endDelta = newEndDay - oldEndDay;
      if (startDelta === 0 && endDelta === 0) return null;
      return { startDelta, endDelta };
    };
    let cascadeTimer: number | null = null;
    const applyShiftResult = (
      currentChart: GanttStatic,
      result: AutoShiftResult,
    ) => {
      const resultMap = new Map<string, GanttTask>();
      for (const task of result.tasks) resultMap.set(String(task.id), task);
      for (const id of result.shiftedIds) {
        const nextTask = resultMap.get(String(id));
        if (!nextTask) continue;
        const nextStart = isoToLocalDate(nextTask.start_date);
        if (!nextStart) continue;
        const raw = ganttApi.getTask(id);
        if (!raw) continue;
        const nextDuration = Math.max(0, Number(raw.duration) || 0);
        const nextEnd = new Date(
          nextStart.getFullYear(),
          nextStart.getMonth(),
          nextStart.getDate() + nextDuration,
        );
        raw.start_date = nextStart;
        raw.duration = nextDuration;
        raw.end_date = nextEnd;
        ganttApi.updateTask(id, raw);
      }
    };
    const runAutoShift = (
      deltas: InitialTaskDelta[],
      constraintRoots: string[],
    ) => {
      if (
        !autoShiftActiveRef.current ||
        cascadeBusyRef.current ||
        !readyRef.current ||
        switchingViewRef.current ||
        viewModeRef.current !== 'detail' ||
        !chartRef.current
      ) {
        return;
      }
      const currentChart = chartRef.current;
      let appliedAny = false;
      cascadeBusyRef.current = true;
      try {
        if (deltas.length > 0) {
          const data = collectChartData(currentChart);
          const result = computeChainShift(data, deltas);
          if (result.shiftedIds.length > 0) {
            applyShiftResult(currentChart, result);
            appliedAny = true;
          }
        }
        if (constraintRoots.length > 0) {
          const data = collectChartData(currentChart);
          const result = computeAutoShift(data, constraintRoots);
          if (result.shiftedIds.length > 0) {
            applyShiftResult(currentChart, result);
            appliedAny = true;
          }
        }
      } catch (error) {
        console.error('Не удалось применить автосдвиг по связям', error);
      } finally {
        cascadeBusyRef.current = false;
      }
      if (appliedAny) scheduleSync();
    };
    const queueCascade = () => {
      if (cascadeTimer !== null) window.clearTimeout(cascadeTimer);
      cascadeTimer = window.setTimeout(() => {
        cascadeTimer = null;
        const deltas: InitialTaskDelta[] = [
          ...pendingCascadeDeltasRef.current.entries(),
        ].map(([id, delta]) => ({
          id,
          startDelta: delta.startDelta,
          endDelta: delta.endDelta,
        }));
        const roots = [...pendingCascadeRootsRef.current];
        pendingCascadeDeltasRef.current.clear();
        pendingCascadeRootsRef.current.clear();
        runAutoShift(deltas, roots);
      }, 0);
    };
    const canAutoShiftNow = () =>
      autoShiftActiveRef.current &&
      !cascadeBusyRef.current &&
      readyRef.current &&
      !switchingViewRef.current &&
      viewModeRef.current === 'detail';
    const attachTaskCascade = (eventName: string) => {
      ganttApi.attachEvent(eventName, (id: string | number) => {
        if (!canAutoShiftNow()) return true;
        const delta = taskScheduleDelta(id);
        if (!delta) return true;
        pendingCascadeDeltasRef.current.set(String(id), delta);
        queueCascade();
        return true;
      });
    };
    const attachLinkCascade = (eventName: string) => {
      ganttApi.attachEvent(eventName, (_id: string | number, link: any) => {
        if (!canAutoShiftNow()) return true;
        const source = link?.source;
        if (source === undefined || source === null) return true;
        pendingCascadeRootsRef.current.add(String(source));
        queueCascade();
        return true;
      });
    };

    [
      'onAfterTaskAdd',
      'onAfterTaskUpdate',
      'onAfterTaskDelete',
      'onAfterTaskDrag',
      'onAfterTaskMove',
      'onAfterLinkAdd',
      'onAfterLinkUpdate',
      'onAfterLinkDelete',
    ].forEach(attachSync);

    attachTaskCascade('onAfterTaskUpdate');
    attachTaskCascade('onAfterTaskDrag');
    attachLinkCascade('onAfterLinkAdd');
    attachLinkCascade('onAfterLinkUpdate');

    ganttApi.attachEvent('onTaskSelected', (id: string | number) => {
      selectedTaskIdRef.current = id;
      setSelectedTaskId(id);
      try {
        const selected = ganttApi.getTask(id);
        setSelectedTaskIsMilestone(selected?.type === 'milestone');
      } catch {
        setSelectedTaskIsMilestone(false);
      }
      applyCriticalPath(sourceDataRef.current);
      return true;
    });
    ganttApi.attachEvent('onTaskUnselected', (id: string | number) => {
      if (
        selectedTaskIdRef.current !== null &&
        idsEqual(selectedTaskIdRef.current, id)
      ) {
        selectedTaskIdRef.current = null;
        setSelectedTaskId(null);
        setSelectedTaskIsMilestone(false);
        applyCriticalPath(sourceDataRef.current);
      }
      return true;
    });
    ganttApi.attachEvent('onAfterTaskDelete', (id: string | number) => {
      if (
        pendingNewTaskIdRef.current !== null &&
        idsEqual(pendingNewTaskIdRef.current, id)
      ) {
        pendingNewTaskIdRef.current = null;
      }
      if (
        selectedTaskIdRef.current !== null &&
        idsEqual(selectedTaskIdRef.current, id)
      ) {
        selectedTaskIdRef.current = null;
        setSelectedTaskId(null);
        setSelectedTaskIsMilestone(false);
        applyCriticalPath(sourceDataRef.current);
      }
      return true;
    });
    ganttApi.attachEvent('onLightboxCancel', (id: string | number) => {
      clearLimitMessage();
      if (
        pendingNewTaskIdRef.current !== null &&
        idsEqual(pendingNewTaskIdRef.current, id)
      ) {
        pendingNewTaskIdRef.current = null;
        try {
          ganttApi.deleteTask(id);
        } catch {
          // The task may already be removed.
        }
      }
      return true;
    });
    ganttApi.attachEvent('onBeforeLightbox', () => {
      if (viewModeRef.current !== 'detail') return false;
      return true;
    });
    ganttApi.attachEvent(
      'onTaskDblClick',
      (id: string | number) => {
        const mode = viewModeRef.current;
        const rootId = findCanonicalRootId(sourceDataRef.current);
        const isRoot = rootId !== undefined && idsEqual(rootId, id);
        if (mode === 'top') {
          if (!isRoot) {
            switchViewRef.current('mid', {
              selectedId: id,
              revealId: id,
            });
          }
          return false;
        }
        if (mode === 'mid') {
          if (!isRoot) openStatusModalRef.current(id);
          return false;
        }
        return true;
      },
    );
    ganttApi.attachEvent(
      'onBeforeTaskMove',
      (id: string | number, parent: string | number) => {
        if (idsEqual(id, parent) || isDescendant(id, parent)) return false;
        const rawTask = ganttApi.getTask(id);
        const pending = {
          id,
          oldParent:
            rawTask && rawTask.parent !== undefined && rawTask.parent !== null
              ? (rawTask.parent as string | number)
              : null,
          oldLevel: normalizeReportLevel(rawTask?.report_level) ?? 1,
        };
        if (viewModeRef.current === 'detail') {
          const rootId = findCanonicalRootId(sourceDataRef.current);
          const movingToRoot =
            !hasTaskParent(parent) ||
            (rootId !== undefined && idsEqual(parent, rootId));
          if (movingToRoot && pending.oldLevel !== 1) {
            if (
              countTopLevelTasks(sourceDataRef.current, id) >=
              GANTT_TOP_LEVEL_LIMIT
            ) {
              notifyLimit(
                `Лимит верхнего уровня — ${GANTT_TOP_LEVEL_LIMIT} блоков. Новый блок не добавлен: сначала объедините или перенесите существующие.`,
              );
              return false;
            }
          }
        }
        pendingMoveRef.current = pending;
        return true;
      },
    );
    ganttApi.attachEvent(
      'onAfterTaskMove',
      (id: string | number, parent: string | number) => {
        const pending = pendingMoveRef.current;
        pendingMoveRef.current = null;
        if (viewModeRef.current !== 'detail') return true;
        if (!pending || !idsEqual(pending.id, id)) return true;
        const oldParentKey = hasTaskParent(pending.oldParent)
          ? String(pending.oldParent)
          : null;
        const newParentKey = hasTaskParent(parent) ? String(parent) : null;
        if (oldParentKey === newParentKey) return true;
        const rawTask = ganttApi.getTask(id);
        if (!rawTask) return true;
        const rootId = findCanonicalRootId(sourceDataRef.current);
        const parentIsRoot =
          !newParentKey ||
          (rootId !== undefined && idsEqual(rootId, newParentKey));
        const parentRaw = newParentKey
          ? ganttApi.getTask(newParentKey)
          : undefined;
        const parentLevel = parentIsRoot
          ? 0
          : (normalizeReportLevel(parentRaw?.report_level) ?? 2);
        const newLevel = Math.min(3, Math.max(1, parentLevel + 1));
        const delta = newLevel - pending.oldLevel;
        const setLevel = (
          taskId: string | number,
          raw: Record<string, any>,
          level: number,
        ) => {
          const normalized = Math.min(
            3,
            Math.max(1, level),
          ) as GanttReportLevel;
          if (normalizeReportLevel(raw.report_level) === normalized) return;
          raw.report_level = String(normalized);
          try {
            ganttApi.updateTask(taskId, raw);
          } catch {
            // The task may already be refreshed.
          }
        };
        setLevel(id, rawTask, newLevel);
        if (delta !== 0) {
          const descendants: Array<{
            id: string | number;
            raw: Record<string, any>;
          }> = [];
          const walk = (parentId: string | number) => {
            let kids: any[] = [];
            try {
              kids = ganttApi.getChildren(parentId) ?? [];
            } catch {
              kids = [];
            }
            for (const kid of kids) {
              const kidId =
                kid && typeof kid === 'object'
                  ? (kid.id as string | number)
                  : (kid as string | number);
              const kidRaw = ganttApi.getTask(kidId);
              if (kidRaw) {
                descendants.push({ id: kidId, raw: kidRaw });
                walk(kidId);
              }
            }
          };
          walk(id);
          for (const item of descendants) {
            const currentLevel =
              normalizeReportLevel(item.raw.report_level) ?? 3;
            setLevel(item.id, item.raw, currentLevel + delta);
          }
        }
        return true;
      },
    );

    const syncMilestoneLightboxClass = () => {
      const lightbox = document.querySelector('.gantt_cal_light');
      if (!lightbox) return;
      const typeInput = lightbox.querySelector(
        '.gantt_section_type input',
      ) as HTMLInputElement | null;
      if (!typeInput) {
        lightbox.classList.remove('gantt-lightbox-milestone');
        return;
      }
      const value = typeInput.value.trim();
      lightbox.classList.toggle(
        'gantt-lightbox-milestone',
        value === 'Веха' || value === 'milestone',
      );
    };
    const milestoneClassTimer = window.setInterval(
      syncMilestoneLightboxClass,
      100,
    );
    ganttApi.attachEvent('onLightbox', () => {
      window.setTimeout(syncMilestoneLightboxClass, 0);
      return true;
    });
    ganttApi.attachEvent(
      'onLightboxSave',
      (id: string | number, task: Record<string, any>) => {
        const parent = task.parent;
        if (
          parent !== undefined &&
          parent !== null &&
          (idsEqual(id, parent) || isDescendant(id, parent))
        ) {
          return false;
        }
        const rootId = findCanonicalRootId(sourceDataRef.current);
        const isRootTask = rootId !== undefined && idsEqual(rootId, id);
        const existingRaw = ganttApi.getTask(id);
        const requestedLevel = normalizeReportLevel(task.report_level);
        const effectiveLevel =
          requestedLevel ??
          normalizeReportLevel(existingRaw?.report_level) ??
          1;
        if (!isRootTask && effectiveLevel === 1) {
          if (
            countTopLevelTasks(sourceDataRef.current, id) >=
            GANTT_TOP_LEVEL_LIMIT
          ) {
            notifyLimit(
              `Лимит верхнего уровня — ${GANTT_TOP_LEVEL_LIMIT} блоков. Нельзя назначить ещё один блок уровня «Руководство»: сначала объедините или перенесите существующие.`,
            );
            return false;
          }
        }
        if (requestedLevel) task.report_level = requestedLevel;
        if (task.type === 'milestone') {
          task.duration = 0;
          task.progress = 0;
          task.milestone_kind =
            task.milestone_kind === 'ordinary' ? 'ordinary' : 'important';
        } else {
          delete task.milestone_kind;
          if (task.type === 'task') {
            const duration = Number(task.duration);
            if (!Number.isFinite(duration) || duration < 1) {
              task.duration = 1;
            }
          }
        }
        if (
          pendingNewTaskIdRef.current !== null &&
          idsEqual(pendingNewTaskIdRef.current, id)
        ) {
          pendingNewTaskIdRef.current = null;
        }
        clearLimitMessage();
        return true;
      },
    );

    const renderView = (
      mode: GanttViewMode,
      opts?: {
        selectedId?: string | number | null;
        revealId?: string | number | null;
      },
    ) => {
      const currentChart = chartRef.current;
      if (!currentChart) return;
      const selectedId = opts?.selectedId ?? null;
      const view = buildGanttView(
        sourceDataRef.current,
        GANTT_VIEW_LEVEL[mode],
      );
      const summaries = computeBaselineSummaries(
        sourceDataRef.current,
        view.data.tasks,
        baselineRef.current,
        mode !== 'detail',
      );
      baselineSummaryRef.current = summaries;
      const viewData = attachBaselineFields(view.data, summaries);
      overdueIdsRef.current = new Set(
        view.overdueIds.map((id) => String(id)),
      );
      selectedTaskIdRef.current = selectedId;
      setSelectedTaskId(selectedId);
      setSelectedTaskIsMilestone(false);
      criticalPathRef.current = null;
      criticalPathKeyRef.current = '';
      setCriticalPath(null);
      readyRef.current = false;
      switchingViewRef.current = true;
      try {
        (
          currentChart as unknown as { hideLightbox?: () => void }
        ).hideLightbox?.();
      } catch {
        // The lightbox may not be open.
      }
      applyChartViewConfig(
        currentChart,
        mode,
        Boolean(baselineRef.current),
        hiddenColumnsRef.current,
      );
      try {
        currentChart.clearAll();
      } catch {
        // Ignore clear errors while re-rendering.
      }
      try {
        parseChartData(currentChart, viewData);
      } catch (error) {
        console.error('Не удалось построить представление плана', error);
      }
      try {
        currentChart.config.scales = scalesFor(
          scaleModeRef.current,
        ) as unknown as GanttStatic['config']['scales'];
        currentChart.config.min_column_width = columnWidthFor(
          scaleModeRef.current,
          zoomIndexRef.current,
        );
        currentChart.render();
      } catch {
        // Ignore render errors; the chart will refresh on the next tick.
      }
      window.setTimeout(() => {
        switchingViewRef.current = false;
        readyRef.current = true;
        if (selectedId !== null) {
          try {
            const selected = currentChart.getTask(selectedId);
            if (selected) {
              setSelectedTaskIsMilestone(selected.type === 'milestone');
            }
          } catch {
            setSelectedTaskIsMilestone(false);
          }
          try {
            if (opts?.revealId !== undefined && opts?.revealId !== null) {
              currentChart.showTask(selectedId);
            }
          } catch {
            // Scrolling to the task is optional.
          }
          try {
            currentChart.selectTask(selectedId);
          } catch {
            // Selection is optional.
          }
        } else {
          setSelectedTaskIsMilestone(false);
        }
        applyCriticalPath(sourceDataRef.current, true);
        updateNowMarker();
        updateBaselineLayerRef.current();
      }, 0);
    };
    renderViewRef.current = renderView;

    const initialSummaries = computeBaselineSummaries(
      sourceDataRef.current,
      initialView.data.tasks,
      baselineRef.current,
      false,
    );
    baselineSummaryRef.current = initialSummaries;
    const initialViewData = attachBaselineFields(
      initialView.data,
      initialSummaries,
    );

    chart.init(container);
    readyRef.current = false;
    switchingViewRef.current = true;

    let baselineLayer: HTMLDivElement | null = null;
    const updateBaselineLayer = () => {
      const currentChart = chartRef.current;
      const currentContainer = containerRef.current;
      if (!currentChart || !currentContainer) return;
      const dataArea = currentContainer.querySelector(
        '.gantt_data_area',
      ) as HTMLElement | null;
      if (!dataArea) return;
      if (
        !baselineLayer ||
        !baselineLayer.isConnected ||
        baselineLayer.parentElement !== dataArea
      ) {
        dataArea
          .querySelectorAll('.gantt-baseline-layer')
          .forEach((node) => node.remove());
        baselineLayer = document.createElement('div');
        baselineLayer.className = 'gantt-baseline-layer';
        const barsArea = dataArea.querySelector('.gantt_bars_area');
        if (barsArea && barsArea.parentElement === dataArea) {
          dataArea.insertBefore(baselineLayer, barsArea);
        } else {
          dataArea.appendChild(baselineLayer);
        }
      }
      baselineLayer.innerHTML = '';
      baselineLayer.style.display = baselineVisibleRef.current
        ? 'block'
        : 'none';
      if (!baselineVisibleRef.current) return;
      const summaries = baselineSummaryRef.current;
      if (summaries.size === 0) return;
      for (const [taskId, summary] of summaries) {
        if (!summary.baseline_start) continue;
        let rawTask: Record<string, unknown> | undefined;
        try {
          rawTask = currentChart.getTask(taskId) as unknown as
            | Record<string, unknown>
            | undefined;
        } catch {
          rawTask = undefined;
        }
        if (!rawTask) continue;
        let isVisible = true;
        try {
          isVisible = currentChart.isTaskVisible(taskId);
        } catch {
          isVisible = true;
        }
        if (!isVisible) continue;
        const startDate = isoToLocalDate(summary.baseline_start);
        if (!startDate) continue;
        const duration = Math.max(
          0,
          Number(summary.baseline_duration) || 0,
        );
        const isMilestone =
          duration === 0 || rawTask.type === 'milestone';
        const endExclusive = new Date(
          startDate.getFullYear(),
          startDate.getMonth(),
          startDate.getDate() + Math.max(1, duration),
        );
        let pos: {
          left?: number;
          top?: number;
          width?: number;
          height?: number;
        };
        try {
          pos = currentChart.getTaskPosition(
            rawTask as never,
            startDate,
            endExclusive,
          );
        } catch {
          continue;
        }
        if (
          !pos ||
          !Number.isFinite(Number(pos.left)) ||
          !Number.isFinite(Number(pos.top))
        ) {
          continue;
        }
        const element = document.createElement('div');
        element.className = 'gantt-baseline-bar';
        if (isMilestone) {
          element.classList.add('gantt-baseline-milestone');
        }
        if (rawTask.type === 'project') {
          element.classList.add('gantt-baseline-summary');
        }
        const barHeight = Number(pos.height) || 20;
        const rowHeight = Number(currentChart.config.row_height) || 36;
        const barTop =
          (Number(pos.top) || 0) + Math.max(0, (rowHeight - barHeight) / 2);
        const top = barTop + barHeight + 1;
        const left = Number(pos.left) || 0;
        element.style.left = `${Math.round(
          isMilestone ? left - 4 : left,
        )}px`;
        element.style.top = `${Math.round(top)}px`;
        element.style.width = isMilestone
          ? '8px'
          : `${Math.max(2, Math.round(Number(pos.width) || 0))}px`;
        element.title = `Базовый план: ${formatBaselineIsoDate(
          summary.baseline_start,
        )} — ${formatBaselineIsoDate(summary.baseline_end ?? '')}`;
        baselineLayer.appendChild(element);
      }
    };
    updateBaselineLayerRef.current = updateBaselineLayer;

    try {
      parseChartData(chart, initialViewData);
    } catch (error) {
      console.error('Не удалось построить план-график', error);
    }
    window.setTimeout(() => {
      switchingViewRef.current = false;
      readyRef.current = true;
      updateNowMarker();
      updateBaselineLayer();
    }, 0);

    ganttApi.attachEvent('onGanttScroll', () => {
      updateNowMarker();
      updateBaselineLayer();
      return true;
    });
    ganttApi.attachEvent('onGanttRender', () => {
      window.setTimeout(() => {
        updateNowMarker();
        updateBaselineLayer();
      }, 0);
      return true;
    });
    ganttApi.attachEvent('onAfterRefreshAll', () => {
      window.setTimeout(() => {
        updateNowMarker();
        updateBaselineLayer();
      }, 0);
      return true;
    });
    const nowMarkerTimer = window.setInterval(updateNowMarker, 30000);

    const onResize = () => {
      try {
        chart.setSizes();
      } catch {
        // Ignore resize errors when the chart is being torn down.
      }
    };
    window.addEventListener('resize', onResize);

    return () => {
      container.removeEventListener('mouseover', handleRowHover);
      container.removeEventListener('mouseleave', clearRowHover);
      clearRowHover();
      window.removeEventListener('resize', onResize);
      window.clearInterval(milestoneClassTimer);
      window.clearInterval(nowMarkerTimer);
      if (baselineLayer?.isConnected) baselineLayer.remove();
      baselineLayer = null;
      updateNowMarkerRef.current = () => {};
      updateBaselineLayerRef.current = () => {};
      renderViewRef.current = () => {};
      if (syncTimer !== null) window.clearTimeout(syncTimer);
      if (cascadeTimer !== null) window.clearTimeout(cascadeTimer);
      pendingCascadeRootsRef.current.clear();
      pendingCascadeDeltasRef.current.clear();
      cascadeBusyRef.current = false;
      readyRef.current = false;
      switchingViewRef.current = true;
      chartRef.current = null;
      try {
        chart.destructor();
      } catch {
        // The instance may already be destroyed.
      }
      container.innerHTML = '';
    };
    // The component is keyed by project id, so the chart is created once per project.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const getTimelineViewport = (): {
    chart: GanttStatic;
    width: number;
    scrollState: { x: number; y: number };
    centerDate: Date | null;
  } | null => {
    const chart = chartRef.current;
    if (!chart) return null;
    const timeline = containerRef.current?.querySelector(
      '.gantt_task',
    ) as HTMLElement | null;
    const width = timeline?.clientWidth ?? 0;
    const scrollState = chart.getScrollState();
    let centerDate: Date | null = null;
    if (width > 0) {
      try {
        centerDate = chart.dateFromPos(scrollState.x + width / 2);
      } catch {
        centerDate = null;
      }
    }
    return { chart, width, scrollState, centerDate };
  };

  const restoreTimelineFocus = (
    chart: GanttStatic,
    width: number,
    centerDate: Date | null,
    scrollY: number,
  ) => {
    if (!centerDate || width <= 0) return;
    try {
      const nextX = chart.posFromDate(centerDate) - width / 2;
      chart.scrollTo(Math.max(0, nextX), scrollY);
    } catch {
      // Keeping the scroll position is optional.
    }
  };

  const applyScale = (mode: ScaleMode) => {
    setScaleMode(mode);
    scaleModeRef.current = mode;
    const viewport = getTimelineViewport();
    if (!viewport) return;
    const { chart, width, scrollState, centerDate } = viewport;
    chart.config.scales = scalesFor(mode) as unknown as GanttStatic['config']['scales'];
    chart.config.min_column_width = columnWidthFor(mode, zoomIndexRef.current);
    chart.render();
    restoreTimelineFocus(chart, width, centerDate, scrollState.y);
    window.setTimeout(() => {
      updateNowMarkerRef.current();
      updateBaselineLayerRef.current();
    }, 0);
  };

  const applyZoom = (delta: number) => {
    const nextIndex = Math.min(
      ZOOM_LEVELS.length - 1,
      Math.max(0, zoomIndexRef.current + delta),
    );
    if (nextIndex === zoomIndexRef.current) return;
    zoomIndexRef.current = nextIndex;
    setZoomIndex(nextIndex);
    const viewport = getTimelineViewport();
    if (!viewport) return;
    const { chart, width, scrollState, centerDate } = viewport;
    chart.config.min_column_width = columnWidthFor(
      scaleModeRef.current,
      nextIndex,
    );
    chart.render();
    restoreTimelineFocus(chart, width, centerDate, scrollState.y);
    window.setTimeout(() => {
      updateNowMarkerRef.current();
      updateBaselineLayerRef.current();
    }, 0);
  };

  const scrollToToday = () => {
    chartRef.current?.showDate(new Date());
    window.setTimeout(() => {
      updateNowMarkerRef.current();
      updateBaselineLayerRef.current();
    }, 0);
  };

  const switchView = (
    mode: GanttViewMode,
    opts?: {
      selectedId?: string | number | null;
      revealId?: string | number | null;
    },
  ) => {
    clearLimitMessage();
    setStatusDraft(null);
    if (viewModeRef.current === mode && !opts) return;
    viewModeRef.current = mode;
    setViewMode(mode);
    renderViewRef.current(mode, {
      selectedId: opts?.selectedId ?? null,
      revealId: opts?.revealId ?? null,
    });
  };
  switchViewRef.current = switchView;

  const openStatusModal = (id: string | number) => {
    const source = sourceDataRef.current;
    const rootId = findCanonicalRootId(source);
    if (rootId !== undefined && String(rootId) === String(id)) return;
    const task = source.tasks.find((item) => String(item.id) === String(id));
    if (!task) return;
    const hasChildren = source.tasks.some(
      (item) =>
        item.parent !== undefined &&
        item.parent !== null &&
        String(item.parent) === String(id),
    );
    const isMilestone = task.type === 'milestone';
    setStatusDraft({
      id: task.id,
      text: task.text,
      owner: task.owner ?? '',
      progressPct: Math.round((task.progress ?? 0) * 100),
      meeting_status: normalizeMeetingStatus(task.meeting_status) ?? 'on_track',
      status_note: task.status_note ?? '',
      hasChildren,
      isMilestone,
      progressEditable:
        !hasChildren && task.type !== 'project' && !isMilestone,
    });
  };
  openStatusModalRef.current = openStatusModal;

  const saveStatusDraft = () => {
    if (!statusDraft) return;
    const draft = statusDraft;
    const source = sourceDataRef.current;
    let anyChanged = false;
    const tasks = source.tasks.map((task) => {
      if (String(task.id) !== String(draft.id)) return task;
      const next: GanttTask = { ...task };
      let changed = false;
      const owner = draft.owner.trim();
      if ((task.owner ?? '') !== owner) {
        if (owner) next.owner = owner;
        else delete next.owner;
        changed = true;
      }
      if (draft.progressEditable) {
        const progress = Math.min(1, Math.max(0, draft.progressPct / 100));
        if (Math.abs((task.progress ?? 0) - progress) > 1e-9) {
          next.progress = progress;
          changed = true;
        }
      }
      if (next.meeting_status !== draft.meeting_status) {
        next.meeting_status = draft.meeting_status;
        changed = true;
      }
      const note = draft.status_note.trim();
      if ((task.status_note ?? '') !== note) {
        if (note) next.status_note = note;
        else delete next.status_note;
        changed = true;
      }
      if (changed) anyChanged = true;
      return changed ? next : task;
    });
    let nextSource = source;
    if (anyChanged) {
      nextSource = { ...source, tasks };
      sourceDataRef.current = nextSource;
      setStats(computeViewStats(nextSource));
      onChangeRef.current(nextSource);
    }
    setStatusDraft(null);
    clearLimitMessage();
    renderViewRef.current(viewModeRef.current, { selectedId: draft.id });
  };

  const syncAfterCreate = (newId: string | number | undefined) => {
    if (newId === undefined) return;
    pendingNewTaskIdRef.current = newId;
    window.setTimeout(() => {
      if (!readyRef.current || !chartRef.current) return;
      const next = withBaseline(
        collectChartData(chartRef.current),
        baselineRef.current,
      );
      sourceDataRef.current = next;
      setStats(computeViewStats(next));
      overdueIdsRef.current = new Set(
        buildGanttView(next, 3).overdueIds.map((id) => String(id)),
      );
      onChangeRef.current(next);
      updateBaselineFieldsRef.current(next, 'detail');
      applyCriticalPathRef.current?.();
    }, 0);
  };

  const toggleCriticalPath = () => {
    const next = !criticalPathActive;
    criticalPathActiveRef.current = next;
    setCriticalPathActive(next);
    applyCriticalPathRef.current?.(true);
  };

  const toggleAutoShift = () => {
    const next = !autoShiftActive;
    autoShiftActiveRef.current = next;
    setAutoShiftActive(next);
    if (!next) {
      pendingCascadeRootsRef.current.clear();
      pendingCascadeDeltasRef.current.clear();
    }
  };

  const toggleOverdue = () => {
    const next = !overdueActive;
    overdueActiveRef.current = next;
    setOverdueActive(next);
    try {
      chartRef.current?.refreshData();
    } catch {
      // The chart may be refreshing already.
    }
  };

  const saveBaseline = () => {
    const source = sourceDataRef.current;
    const nextBaseline = createGanttBaseline(source.tasks);
    const nextSource: GanttData = { ...source, baseline: nextBaseline };
    sourceDataRef.current = nextSource;
    baselineRef.current = nextBaseline;
    baselineVisibleRef.current = true;
    setBaseline(nextBaseline);
    setBaselineVisible(true);
    setConfirmBaselineUpdate(false);
    onChangeRef.current(nextSource);
    clearLimitMessage();
    renderViewRef.current(viewModeRef.current, {
      selectedId: selectedTaskIdRef.current,
    });
  };

  const toggleBaselineVisibility = () => {
    if (!baselineRef.current) return;
    const next = !baselineVisibleRef.current;
    baselineVisibleRef.current = next;
    setBaselineVisible(next);
    updateBaselineLayerRef.current();
  };

  const applyHiddenColumns = (next: Set<string>) => {
    hiddenColumnsRef.current = next;
    setHiddenColumns(next);
    persistHiddenColumns(next);
    const currentChart = chartRef.current;
    if (!currentChart) return;
    applyChartViewConfig(
      currentChart,
      viewModeRef.current,
      Boolean(baselineRef.current),
      next,
    );
    try {
      currentChart.render();
    } catch {
      try {
        currentChart.refreshData();
      } catch {
        // The chart may be refreshing already.
      }
    }
    window.setTimeout(() => {
      updateNowMarkerRef.current();
      updateBaselineLayerRef.current();
    }, 0);
  };

  const toggleColumn = (name: string) => {
    if (name === 'text') return;
    const next = new Set(hiddenColumnsRef.current);
    if (next.has(name)) next.delete(name);
    else next.add(name);
    applyHiddenColumns(next);
  };

  const showAllColumns = () => {
    if (hiddenColumnsRef.current.size === 0) return;
    applyHiddenColumns(new Set());
  };

  useEffect(() => {
    if (!columnsMenuOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      const wrap = columnsWrapRef.current;
      if (
        wrap &&
        event.target instanceof Node &&
        !wrap.contains(event.target)
      ) {
        setColumnsMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setColumnsMenuOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown, true);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown, true);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [columnsMenuOpen]);

  const addTask = () => {
    if (viewModeRef.current !== 'detail') return;
    const chart = chartRef.current;
    if (!chart) return;
    const source = sourceDataRef.current;
    const rootId = findCanonicalRootId(source);
    if (
      rootId !== undefined &&
      countTopLevelTasks(source) >= GANTT_TOP_LEVEL_LIMIT
    ) {
      notifyLimit(
        `Лимит верхнего уровня — ${GANTT_TOP_LEVEL_LIMIT} блоков. Новая задача не добавлена: сначала объедините или перенесите существующие блоки.`,
      );
      return;
    }
    if (rootId !== undefined) {
      try {
        chart.open(rootId);
      } catch {
        // Opening is optional.
      }
    }
    const newId = chart.createTask(
      {
        text: 'Новая задача',
        start_date: new Date(),
        duration: 3,
        progress: 0,
        report_level: '1',
      },
      rootId,
    );
    syncAfterCreate(newId);
  };

  const addSubtask = () => {
    const chart = chartRef.current;
    if (
      !chart ||
      selectedTaskId === null ||
      selectedTaskIsMilestone ||
      viewModeRef.current !== 'detail'
    ) {
      return;
    }
    const source = sourceDataRef.current;
    const rootId = findCanonicalRootId(source);
    const isRoot =
      rootId !== undefined && String(rootId) === String(selectedTaskId);
    const rawParent = chart.getTask(selectedTaskId) as
      | Record<string, any>
      | undefined;
    const parentLevel = isRoot
      ? 0
      : (normalizeReportLevel(rawParent?.report_level) ?? 1);
    const newLevel = Math.min(3, Math.max(1, parentLevel + 1));
    if (
      newLevel === 1 &&
      countTopLevelTasks(source) >= GANTT_TOP_LEVEL_LIMIT
    ) {
      notifyLimit(
        `Лимит верхнего уровня — ${GANTT_TOP_LEVEL_LIMIT} блоков. Новая подзадача не добавлена: сначала объедините или перенесите существующие блоки.`,
      );
      return;
    }
    try {
      chart.open(selectedTaskId);
    } catch {
      // Opening is optional.
    }
    const newId = chart.createTask(
      {
        text: 'Новая подзадача',
        start_date: new Date(),
        duration: 3,
        progress: 0,
        report_level: String(newLevel),
      },
      selectedTaskId,
    );
    syncAfterCreate(newId);
  };

  const rootIdForUi = findCanonicalRootId(sourceDataRef.current);
  const selectedIsRoot =
    rootIdForUi !== undefined &&
    selectedTaskId !== null &&
    String(rootIdForUi) === String(selectedTaskId);
  const columnCatalog = availableGanttColumns(
    viewMode,
    Boolean(baseline),
  );
  const hiddenAvailableCount = columnCatalog.filter(
    (item) => !item.locked && hiddenColumns.has(item.name),
  ).length;

  return (
    <section className="portfolio-gantt-panel">
      <div className="portfolio-gantt-head">
        <h2>План-график проекта</h2>
        <div className="portfolio-gantt-head-actions">
          {viewMode === 'top' && (
            <button
              type="button"
              className="portfolio-gantt-iconbtn"
              onClick={() => {
                if (selectedTaskId !== null && !selectedIsRoot) {
                  switchView('mid', {
                    selectedId: selectedTaskId,
                    revealId: selectedTaskId,
                  });
                }
              }}
              disabled={selectedTaskId === null || selectedIsRoot}
              title={
                selectedTaskId === null
                  ? 'Сначала выберите блок верхнего уровня'
                  : selectedIsRoot
                    ? 'Выберите блок верхнего уровня, чтобы открыть его на уровне планёрок'
                    : 'Детализировать: открыть выбранный блок на уровне планёрок'
              }
              aria-label="Детализировать блок"
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M5 12h14M13 6l6 6-6 6" />
              </svg>
            </button>
          )}
          {viewMode === 'mid' && (
            <button
              type="button"
              className="portfolio-gantt-iconbtn"
              onClick={() => {
                if (selectedTaskId !== null) openStatusModal(selectedTaskId);
              }}
              disabled={selectedTaskId === null || selectedIsRoot}
              title={
                selectedTaskId === null
                  ? 'Сначала выберите задачу или рабочий пакет в таблице или на диаграмме'
                  : selectedIsRoot
                    ? 'Корневой проект нельзя редактировать в режиме планёрок'
                    : 'Статус задачи: изменить статус, ответственного, готовность и комментарий'
              }
              aria-label="Статус задачи"
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <rect x="5" y="4" width="14" height="17" rx="2" />
                <path d="M9 4V2.8h6V4" />
                <path d="M9 10h6M9 14h6M9 18h4" />
              </svg>
            </button>
          )}
          {viewMode === 'detail' && (
            <>
              <button
                type="button"
                className="portfolio-gantt-iconbtn"
                onClick={addSubtask}
                disabled={selectedTaskId === null || selectedTaskIsMilestone}
                title={
                  selectedTaskId === null
                    ? 'Сначала выберите задачу или этап в таблице или на диаграмме'
                    : selectedTaskIsMilestone
                      ? 'Веха не может быть родительской задачей'
                      : 'Добавить подзадачу к выбранной задаче'
                }
                aria-label="Добавить подзадачу"
              >
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M6 4v10a2 2 0 0 0 2 2h6" />
                  <path d="M14 12l4 4-4 4" />
                </svg>
              </button>
              <button
                type="button"
                className="portfolio-gantt-btn primary"
                onClick={addTask}
                title="Добавить задачу"
              >
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <path d="M12 5v14M5 12h14" />
                </svg>
                Добавить задачу
              </button>
            </>
          )}
        </div>
      </div>

      <div
        className="portfolio-gantt-toolbar"
        role="toolbar"
        aria-label="Управление планом-графиком"
      >
        <div className="portfolio-gantt-toolbar-lead">
          <div
            className="portfolio-gantt-views"
            role="tablist"
            aria-label="Уровень агрегации плана"
          >
            {(
              [
                [
                  'top',
                  'Руководство',
                  stats.topRows,
                  'Уровень руководства: только блоки верхнего уровня (до 12), просмотр',
                ],
                [
                  'mid',
                  'Планёрки',
                  stats.midRows,
                  'Уровень планёрок: рабочие пакеты и ответственные; двойной клик по строке — статус задачи',
                ],
                [
                  'detail',
                  'Детально',
                  stats.detailRows,
                  'Детализированный план: все задачи, подзадачи, сроки и зависимости',
                ],
              ] as Array<[GanttViewMode, string, number, string]>
            ).map(([mode, label, count, hint]) => (
              <button
                key={mode}
                type="button"
                role="tab"
                aria-selected={viewMode === mode}
                className={viewMode === mode ? 'active' : ''}
                onClick={() => switchView(mode)}
                title={hint}
              >
                {label}
                <span className="portfolio-gantt-view-count">{count}</span>
              </button>
            ))}
          </div>
          {viewMode === 'top' && (
            <span
              className={`portfolio-gantt-limit${
                stats.topLevelOverLimit ? ' over' : ''
              }`}
              title={`Блоки верхнего уровня: ${stats.topLevelCount} из ${GANTT_TOP_LEVEL_LIMIT}`}
            >
              Блоки: {stats.topLevelCount} / {GANTT_TOP_LEVEL_LIMIT}
            </span>
          )}
        </div>

        <div className="portfolio-gantt-toolbar-controls">
          <div className="portfolio-gantt-group" aria-label="Шкала времени">
            <div className="portfolio-gantt-scale" aria-label="Гранулярность шкалы">
              {(
                [
                  ['weeks', 'Недели'],
                  ['months', 'Месяцы'],
                  ['quarters', 'Кварталы'],
                  ['years', 'Годы'],
                ] as Array<[ScaleMode, string]>
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  className={scaleMode === mode ? 'active' : ''}
                  onClick={() => applyScale(mode)}
                  title={`Шкала времени: ${label.toLowerCase()}`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="portfolio-gantt-zoom" aria-label="Зум диаграммы">
              <button
                type="button"
                className="portfolio-gantt-zoom-btn"
                onClick={() => applyZoom(-1)}
                disabled={zoomIndex === 0}
                title="Уменьшить масштаб шкалы времени"
                aria-label="Уменьшить масштаб"
              >
                −
              </button>
              <span
                className="portfolio-gantt-zoom-value"
                title="Текущий масштаб шкалы времени"
              >
                {Math.round(ZOOM_LEVELS[zoomIndex] * 100)}%
              </span>
              <button
                type="button"
                className="portfolio-gantt-zoom-btn"
                onClick={() => applyZoom(1)}
                disabled={zoomIndex === ZOOM_LEVELS.length - 1}
                title="Увеличить масштаб шкалы времени"
                aria-label="Увеличить масштаб"
              >
                +
              </button>
            </div>
            <button
              type="button"
              className="portfolio-gantt-iconbtn"
              onClick={scrollToToday}
              title="Перейти к текущей дате"
              aria-label="Перейти к текущей дате"
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <rect x="3" y="5" width="18" height="16" rx="2" />
                <path d="M16 3v4M8 3v4M3 11h18" />
                <circle cx="12" cy="16" r="1.5" fill="currentColor" />
              </svg>
            </button>
          </div>

          <span className="portfolio-gantt-toolbar-divider" aria-hidden="true" />

          <div className="portfolio-gantt-group" aria-label="Подсветка и анализ">
            <button
              type="button"
              className={`portfolio-gantt-iconbtn overdue${
                overdueActive ? ' active' : ''
              }`}
              onClick={toggleOverdue}
              aria-pressed={overdueActive}
              aria-label="Подсветить просроченные"
              title={
                overdueActive
                  ? 'Скрыть подсветку просроченных задач'
                  : 'Подсветить просроченные задачи: срок окончания раньше сегодняшнего дня при готовности меньше 100%'
              }
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <circle cx="12" cy="12" r="9" />
                <path d="M12 7v5l3 2" />
              </svg>
            </button>
            <button
              type="button"
              className={`portfolio-gantt-iconbtn critical${
                criticalPathActive ? ' active' : ''
              }`}
              onClick={toggleCriticalPath}
              aria-pressed={criticalPathActive}
              aria-label="Критический путь"
              title={
                criticalPathActive
                  ? 'Скрыть критический путь'
                  : 'Показать критический путь от начала проекта до выбранной задачи или вехи'
              }
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <circle cx="5" cy="6" r="2" />
                <circle cx="19" cy="18" r="2" />
                <path d="M7 6h5a4 4 0 0 1 4 4v0a4 4 0 0 1-4 4H9a4 4 0 0 0-4 4v0" />
              </svg>
            </button>
            {viewMode === 'detail' && (
              <button
                type="button"
                className={`portfolio-gantt-iconbtn autoshift${
                  autoShiftActive ? ' active' : ''
                }`}
                onClick={toggleAutoShift}
                aria-pressed={autoShiftActive}
                aria-label="Автосдвиг по связям"
                title={
                  autoShiftActive
                    ? 'Автосдвиг по связям включён: последующие задачи цепочки сдвигаются вправо вместе с предшественником. Нажмите, чтобы отключить'
                    : 'Автосдвиг по связям выключен. Нажмите, чтобы включить автоматический сдвиг последующих задач по связям'
                }
              >
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M10 13a5 5 0 0 0 7.07 0l2-2a5 5 0 0 0-7.07-7.07l-1.1 1.1" />
                  <path d="M14 11a5 5 0 0 0-7.07 0l-2 2a5 5 0 0 0 7.07 7.07l1.1-1.1" />
                </svg>
              </button>
            )}

            <div className="portfolio-gantt-columns-wrap" ref={columnsWrapRef}>
              <button
                type="button"
                className={`portfolio-gantt-iconbtn columns-toggle${
                  columnsMenuOpen || hiddenAvailableCount > 0 ? ' active' : ''
                }`}
                onClick={() => setColumnsMenuOpen((open) => !open)}
                aria-expanded={columnsMenuOpen}
                aria-haspopup="dialog"
                aria-label="Колонки таблицы"
                title={
                  hiddenAvailableCount > 0
                    ? `Показать или скрыть колонки левой таблицы (скрыто: ${hiddenAvailableCount})`
                    : 'Показать или скрыть колонки левой таблицы'
                }
              >
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <rect x="3" y="4" width="18" height="16" rx="2" />
                  <path d="M9 4v16M15 4v16" />
                </svg>
              </button>
              {columnsMenuOpen && (
                <div
                  className="portfolio-gantt-columns-popover"
                  role="dialog"
                  aria-label="Колонки таблицы"
                >
                  <div className="portfolio-gantt-columns-head">
                    <strong>Колонки таблицы</strong>
                    <button
                      type="button"
                      onClick={showAllColumns}
                      disabled={hiddenAvailableCount === 0}
                    >
                      Показать все
                    </button>
                  </div>
                  <div className="portfolio-gantt-columns-list">
                    {columnCatalog.map((column) => {
                      const visible =
                        column.locked || !hiddenColumns.has(column.name);
                      return (
                        <label
                          key={column.name}
                          className={`portfolio-gantt-columns-item${
                            column.locked ? ' locked' : ''
                          }`}
                          title={
                            column.locked
                              ? 'Колонка «Задача» всегда отображается'
                              : visible
                                ? `Скрыть колонку «${column.label}»`
                                : `Показать колонку «${column.label}»`
                          }
                        >
                          <input
                            type="checkbox"
                            checked={visible}
                            disabled={column.locked}
                            onChange={() => toggleColumn(column.name)}
                          />
                          <span>{column.label}</span>
                          {column.locked && <small>всегда</small>}
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <span className="portfolio-gantt-toolbar-divider" aria-hidden="true" />

            <div className="portfolio-gantt-group portfolio-gantt-baseline-group">
              {baseline ? (
                <>
                  <button
                    type="button"
                    className={`portfolio-gantt-iconbtn baseline${
                      baselineVisible ? ' active' : ''
                    }`}
                    onClick={toggleBaselineVisibility}
                    aria-pressed={baselineVisible}
                    aria-label="Показать или скрыть полосы базового плана"
                    title={
                      baselineVisible
                        ? 'Скрыть полосы базового плана'
                        : 'Показать полосы базового плана'
                    }
                  >
                    <svg
                      width="16"
                      height="16"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <rect x="3" y="5" width="18" height="4" rx="1" />
                      <rect
                        x="3"
                        y="15"
                        width="12"
                        height="4"
                        rx="1"
                        opacity="0.45"
                      />
                    </svg>
                  </button>
                  <span
                    className="portfolio-gantt-baseline-chip"
                    title={`Базовый план зафиксирован ${formatBaselineSavedAt(
                      baseline.savedAt,
                    )}`}
                  >
                    <span className="portfolio-gantt-baseline-chip-text">
                      Базовый план:{' '}
                      <strong>{formatBaselineSavedAt(baseline.savedAt)}</strong>
                    </span>
                    {confirmBaselineUpdate ? (
                      <>
                        <button
                          type="button"
                          className="portfolio-gantt-baseline-chip-btn primary"
                          onClick={saveBaseline}
                          title="Подтвердить обновление базового плана текущими датами"
                        >
                          Подтвердить
                        </button>
                        <button
                          type="button"
                          className="portfolio-gantt-baseline-chip-btn"
                          onClick={() => setConfirmBaselineUpdate(false)}
                        >
                          Отмена
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        className="portfolio-gantt-baseline-chip-btn"
                        onClick={() => setConfirmBaselineUpdate(true)}
                        title="Зафиксировать текущие даты как новый базовый план"
                      >
                        Обновить
                      </button>
                    )}
                  </span>
                </>
              ) : (
                <button
                  type="button"
                  className="portfolio-gantt-btn baseline-save"
                  onClick={saveBaseline}
                  title="Зафиксировать текущие даты задач как базовый план"
                >
                  <svg
                    width="15"
                    height="15"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <rect x="3" y="5" width="18" height="4" rx="1" />
                    <rect
                      x="3"
                      y="15"
                      width="12"
                      height="4"
                      rx="1"
                      opacity="0.45"
                    />
                  </svg>
                  Зафиксировать базовый план
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {limitMessage && (
        <div className="portfolio-gantt-limit-error" role="alert">
          <span>{limitMessage}</span>
          <button
            type="button"
            onClick={clearLimitMessage}
            aria-label="Скрыть сообщение"
          >
            ×
          </button>
        </div>
      )}

      {viewMode === 'top' && stats.topLevelOverLimit && (
        <div className="portfolio-gantt-limit-error" role="alert">
          <span>
            Блоков верхнего уровня {stats.topLevelCount}, а лимит —{' '}
            {GANTT_TOP_LEVEL_LIMIT}. Новые блоки добавлять нельзя, пока
            количество не будет сокращено: объедините или перенесите
            существующие.
          </span>
        </div>
      )}

      {overdueActive && (
        <div className="portfolio-gantt-overdue-info">
          {stats.overdueLeafCount === 0 ? (
            <span>
              Просроченных задач нет — все задачи с истёкшим сроком уже
              завершены или отсутствуют.
            </span>
          ) : (
            <>
              <strong>Просрочено задач: {stats.overdueLeafCount}</strong>
              <span>
                {criticalPathActive && criticalPath
                  ? 'В режиме критического пути красным выделены только просроченные задачи, лежащие на критическом пути; остальные затемнены.'
                  : viewMode === 'detail'
                    ? 'Строки и бары выделены красным. Просрочка — срок окончания раньше сегодняшнего дня при готовности меньше 100%.'
                    : 'Красным выделены видимые блоки и пакеты, в которых есть просроченные задачи.'}
              </span>
            </>
          )}
        </div>
      )}

      {criticalPathActive && (
        <div className="portfolio-gantt-critical-info">
          {selectedTaskId === null ? (
            <span className="portfolio-gantt-critical-hint">
              {viewMode === 'detail'
                ? 'Выберите задачу или веху в таблице или на диаграмме — будет показан критический путь от начала проекта до неё.'
                : 'Выберите задачу, пакет, блок или веху — будет показан критический путь от начала проекта до неё.'}
            </span>
          ) : criticalPath ? (
            <>
              <div className="portfolio-gantt-critical-title">
                <strong>Критический путь</strong>
                <span>
                  {Math.round(criticalPath.totalDays)} дн. ·{' '}
                  {criticalPath.steps.length}{' '}
                  {stepsWord(criticalPath.steps.length)}
                </span>
                {String(criticalPath.targetId) !==
                  String(criticalPath.requestedId) && (
                  <span className="portfolio-gantt-critical-note">
                    {viewMode === 'detail'
                      ? 'до последней задачи выбранного этапа'
                      : 'до последней задачи выбранного блока / пакета'}
                  </span>
                )}
              </div>
              <div className="portfolio-gantt-critical-chain">
                {criticalPath.steps.map((step, index) => (
                  <Fragment key={String(step.id)}>
                    {index > 0 && (
                      <span className="portfolio-gantt-critical-arrow">→</span>
                    )}
                    <span className="portfolio-gantt-critical-step">
                      {step.text}
                    </span>
                  </Fragment>
                ))}
              </div>
            </>
          ) : (
            <span className="portfolio-gantt-critical-hint">
              Не удалось построить критический путь для выбранной задачи.
            </span>
          )}
        </div>
      )}

      <div className="portfolio-gantt-wrap">
        <div ref={containerRef} className="portfolio-gantt-chart" />
        <div
          ref={nowMarkerRef}
          className="portfolio-gantt-now-marker"
          aria-hidden="true"
        >
          <span>Сейчас</span>
        </div>
        {stats.detailRows === 0 && (
          <div className="portfolio-gantt-empty">
            <strong>План-график пока пуст</strong>
            <span>
              Нажмите «Добавить задачу», чтобы создать первую задачу.
            </span>
          </div>
        )}
      </div>

      <div className="portfolio-gantt-footer">
        <div className="portfolio-gantt-legend">
          <span>
            <i className="bar" /> Задача и прогресс
          </span>
          <span>
            <i className="summary" /> Этап / проект
          </span>
          {baseline && (
            <span>
              <i className="baseline" /> Базовый план
            </span>
          )}
          <span>
            <i className="milestone important" /> Важная веха
          </span>
          <span>
            <i className="milestone ordinary" /> Обычная веха
          </span>
          <span>
            <i className="overdue" /> Просрочено
          </span>
          <span>
            <i className="now" /> Текущий момент
          </span>
          <span>
            <i className="link" /> Зависимость
          </span>
        </div>
        <span className="portfolio-gantt-edition">
          DHTMLX Gantt Community Edition (MIT)
        </span>
      </div>

      {statusDraft && (
        <div
          className="portfolio-gantt-modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setStatusDraft(null);
          }}
        >
          <div
            className="portfolio-gantt-status-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Статус задачи"
          >
            <div className="portfolio-gantt-status-head">
              <div>
                <h3>Статус задачи</h3>
                <p>{statusDraft.text}</p>
              </div>
              <button
                type="button"
                className="portfolio-gantt-modal-close"
                onClick={() => setStatusDraft(null)}
                aria-label="Закрыть"
              >
                ×
              </button>
            </div>
            <div className="portfolio-gantt-status-body">
              <label>
                Статус
                <select
                  value={statusDraft.meeting_status}
                  onChange={(event) =>
                    setStatusDraft({
                      ...statusDraft,
                      meeting_status: event.target
                        .value as GanttMeetingStatus,
                    })
                  }
                >
                  {MEETING_STATUS_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Ответственный
                <input
                  type="text"
                  value={statusDraft.owner}
                  onChange={(event) =>
                    setStatusDraft({
                      ...statusDraft,
                      owner: event.target.value,
                    })
                  }
                />
              </label>
              {statusDraft.progressEditable ? (
                <label>
                  Готовность, %
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={statusDraft.progressPct}
                    onChange={(event) =>
                      setStatusDraft({
                        ...statusDraft,
                        progressPct: Math.min(
                          100,
                          Math.max(0, Number(event.target.value) || 0),
                        ),
                      })
                    }
                  />
                </label>
              ) : !statusDraft.isMilestone ? (
                <div className="portfolio-gantt-status-hint">
                  Готовность рассчитывается по дочерним задачам:{' '}
                  {statusDraft.progressPct}%
                </div>
              ) : null}
              <label>
                Комментарий / следующий шаг
                <textarea
                  rows={3}
                  value={statusDraft.status_note}
                  onChange={(event) =>
                    setStatusDraft({
                      ...statusDraft,
                      status_note: event.target.value,
                    })
                  }
                />
              </label>
            </div>
            <div className="portfolio-gantt-status-actions">
              <button
                type="button"
                className="portfolio-gantt-btn"
                onClick={() => setStatusDraft(null)}
              >
                Отмена
              </button>
              <button
                type="button"
                className="portfolio-gantt-btn primary"
                onClick={saveStatusDraft}
              >
                Сохранить
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
