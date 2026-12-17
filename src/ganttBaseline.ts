import type {
  GanttBaseline,
  GanttBaselineTask,
  GanttData,
  GanttTask,
} from './types';

const DAY_MS = 86_400_000;

function keyOf(id: unknown): string {
  return String(id);
}

function parseIsoDay(value: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return null;
  return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

function isoFromDay(day: number): string {
  return new Date(day).toISOString().slice(0, 10);
}

function normalizeIsoDate(value: unknown): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value ?? ''));
  if (!match) return null;
  const day = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Number.isFinite(day) ? isoFromDay(day) : null;
}

function rawParentKey(
  task: GanttTask,
  taskMap: Map<string, GanttTask>,
): string | null {
  const parent = task.parent;
  if (parent === undefined || parent === null) return null;
  const parentKey = keyOf(parent);
  if (!parentKey || parentKey === '0') return null;
  if (parentKey === keyOf(task.id)) return null;
  if (!taskMap.has(parentKey)) return null;
  return parentKey;
}

export function formatBaselineIsoDate(value: string | undefined): string {
  if (!value) return '';
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return value;
  return `${match[3]}.${match[2]}.${match[1]}`;
}

export function formatBaselineSavedAt(value: string | undefined): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${day}.${month}.${date.getFullYear()}`;
}

export function createGanttBaseline(
  tasks: GanttTask[],
  savedAt: string = new Date().toISOString(),
): GanttBaseline {
  const snapshot: Record<string, GanttBaselineTask> = {};
  for (const task of tasks) {
    const start = normalizeIsoDate(task.start_date);
    if (!start) continue;
    snapshot[keyOf(task.id)] = {
      start_date: start,
      duration: Math.max(0, Number(task.duration) || 0),
    };
  }
  return { savedAt, tasks: snapshot };
}

export function normalizeGanttBaseline(raw: unknown): GanttBaseline | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const source = raw as { savedAt?: unknown; tasks?: unknown };
  if (!source.tasks || typeof source.tasks !== 'object') return undefined;
  const tasks: Record<string, GanttBaselineTask> = {};
  for (const [id, value] of Object.entries(
    source.tasks as Record<string, unknown>,
  )) {
    if (!id || !value || typeof value !== 'object') continue;
    const item = value as Record<string, unknown>;
    const start = normalizeIsoDate(item.start_date);
    if (!start) continue;
    const duration = Number(item.duration);
    tasks[id] = {
      start_date: start,
      duration: Number.isFinite(duration) ? Math.max(0, duration) : 0,
    };
  }
  if (Object.keys(tasks).length === 0) return undefined;
  const savedAt =
    typeof source.savedAt === 'string' && source.savedAt.trim()
      ? source.savedAt
      : new Date().toISOString();
  return { savedAt, tasks };
}

export interface BaselineSummary {
  baseline_start: string | null;
  baseline_end: string | null;
  baseline_duration: number;
  baseline_delta: number | null;
}

function ownBaselineRange(
  taskKey: string,
  baseline: GanttBaseline,
): GanttBaselineTask | null {
  const item = baseline.tasks[taskKey];
  if (!item) return null;
  const startDay = parseIsoDay(item.start_date);
  if (startDay === null) return null;
  const duration = Math.max(0, Number(item.duration) || 0);
  const endDay = startDay + Math.max(0, duration - 1) * DAY_MS;
  return {
    start_date: isoFromDay(startDay),
    duration: Math.max(1, Math.round((endDay - startDay) / DAY_MS) + 1),
  };
}

function baselineRangeForTasks(
  source: GanttData,
  baseline: GanttBaseline,
  rollup: boolean,
): Map<string, GanttBaselineTask> {
  const tasks = Array.isArray(source.tasks) ? source.tasks : [];
  if (!rollup) {
    const own = new Map<string, GanttBaselineTask>();
    for (const task of tasks) {
      const taskKey = keyOf(task.id);
      const range = ownBaselineRange(taskKey, baseline);
      if (range) own.set(taskKey, range);
    }
    return own;
  }
  const taskMap = new Map<string, GanttTask>();
  for (const task of tasks) taskMap.set(keyOf(task.id), task);

  const children = new Map<string, string[]>();
  for (const task of tasks) {
    const parentKey = rawParentKey(task, taskMap);
    if (!parentKey) continue;
    const list = children.get(parentKey) ?? [];
    list.push(keyOf(task.id));
    children.set(parentKey, list);
  }

  const ownRange = (taskKey: string): GanttBaselineTask | null =>
    ownBaselineRange(taskKey, baseline);

  const memo = new Map<string, GanttBaselineTask | null>();
  const compute = (
    taskKey: string,
    visiting: Set<string>,
  ): GanttBaselineTask | null => {
    if (memo.has(taskKey)) return memo.get(taskKey) ?? null;
    if (visiting.has(taskKey)) return null;
    const kids = children.get(taskKey) ?? [];
    const own = ownRange(taskKey);
    if (kids.length === 0) {
      memo.set(taskKey, own);
      return own;
    }
    visiting.add(taskKey);
    let minStart = Number.POSITIVE_INFINITY;
    let maxEnd = Number.NEGATIVE_INFINITY;
    let hasAny = false;
    for (const kidKey of kids) {
      const kidRange = compute(kidKey, visiting);
      if (!kidRange) continue;
      const kidStart = parseIsoDay(kidRange.start_date);
      if (kidStart === null) continue;
      const kidEnd =
        kidStart + Math.max(0, kidRange.duration - 1) * DAY_MS;
      minStart = Math.min(minStart, kidStart);
      maxEnd = Math.max(maxEnd, kidEnd);
      hasAny = true;
    }
    visiting.delete(taskKey);
    const result = hasAny
      ? {
          start_date: isoFromDay(minStart),
          duration: Math.max(
            1,
            Math.round((maxEnd - minStart) / DAY_MS) + 1,
          ),
        }
      : own;
    memo.set(taskKey, result);
    return result;
  };

  const result = new Map<string, GanttBaselineTask>();
  for (const task of tasks) {
    const taskKey = keyOf(task.id);
    const range = compute(taskKey, new Set());
    if (range) result.set(taskKey, range);
  }
  return result;
}

export function computeBaselineSummaries(
  source: GanttData,
  viewTasks: GanttTask[],
  baseline: GanttBaseline | undefined,
  rollupContainers = false,
): Map<string, BaselineSummary> {
  const summaries = new Map<string, BaselineSummary>();
  const ranges = baseline
    ? baselineRangeForTasks(source, baseline, rollupContainers)
    : new Map<string, GanttBaselineTask>();

  for (const task of viewTasks) {
    const taskKey = keyOf(task.id);
    const range = ranges.get(taskKey);
    if (!range) {
      summaries.set(taskKey, {
        baseline_start: null,
        baseline_end: null,
        baseline_duration: 0,
        baseline_delta: null,
      });
      continue;
    }
    const baseStartDay = parseIsoDay(range.start_date);
    const currentStartDay = parseIsoDay(task.start_date);
    if (baseStartDay === null || currentStartDay === null) {
      summaries.set(taskKey, {
        baseline_start: null,
        baseline_end: null,
        baseline_duration: 0,
        baseline_delta: null,
      });
      continue;
    }
    const baseDuration = Math.max(0, Number(range.duration) || 0);
    const baseEndDay =
      baseStartDay + Math.max(0, baseDuration - 1) * DAY_MS;
    const currentDuration = Math.max(0, Number(task.duration) || 0);
    const currentEndDay =
      currentStartDay + Math.max(0, currentDuration - 1) * DAY_MS;
    const deltaDays = Math.round((currentEndDay - baseEndDay) / DAY_MS);
    summaries.set(taskKey, {
      baseline_start: range.start_date,
      baseline_end: isoFromDay(baseEndDay),
      baseline_duration: baseDuration,
      baseline_delta: deltaDays,
    });
  }
  return summaries;
}

export function attachBaselineFields(
  data: GanttData,
  summaries: Map<string, BaselineSummary>,
): GanttData {
  if (summaries.size === 0) return data;
  return {
    ...data,
    tasks: data.tasks.map((task) => {
      const summary = summaries.get(keyOf(task.id));
      if (!summary) return task;
      const withBaseline: GanttTask & Record<string, unknown> = {
        ...task,
        baseline_start: summary.baseline_start,
        baseline_end: summary.baseline_end,
        baseline_delta: summary.baseline_delta,
        baseline_duration: summary.baseline_duration,
      };
      return withBaseline;
    }),
  };
}
