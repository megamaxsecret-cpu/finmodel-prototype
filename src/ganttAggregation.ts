import type {
  GanttData,
  GanttLink,
  GanttReportLevel,
  GanttTask,
} from './types';
import {
  computeCriticalPath,
  type CriticalPathResult,
} from './ganttCriticalPath';

export const GANTT_TOP_LEVEL_LIMIT = 12;

export type GanttViewMode = 'top' | 'mid' | 'detail';

export const GANTT_VIEW_LEVEL: Record<GanttViewMode, GanttReportLevel> = {
  top: 1,
  mid: 2,
  detail: 3,
};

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

function clampProgress(value: unknown): number {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return 0;
  return Math.min(1, Math.max(0, numeric));
}

function rawParentKey(task: GanttTask, taskMap: Map<string, GanttTask>): string | null {
  const parent = task.parent;
  if (parent === undefined || parent === null) return null;
  const parentKey = keyOf(parent);
  if (!parentKey || parentKey === '0') return null;
  if (parentKey === keyOf(task.id)) return null;
  if (!taskMap.has(parentKey)) return null;
  return parentKey;
}

/** Корневой проект: первый проект без родителя (или первая задача без родителя). */
export function findCanonicalRootId(
  data: GanttData,
): string | number | undefined {
  const tasks = Array.isArray(data.tasks) ? data.tasks : [];
  const taskMap = new Map<string, GanttTask>();
  for (const task of tasks) taskMap.set(keyOf(task.id), task);
  const roots = tasks.filter((task) => rawParentKey(task, taskMap) === null);
  const root = roots.find((task) => task.type === 'project') ?? roots[0];
  return root?.id;
}

export interface ResolvedLevels {
  rootKey: string | null;
  levels: Map<string, number>;
}

/**
 * Эффективный уровень отчёта: 0 — корневой проект, 1 — руководство,
 * 2 — планёрки, 3 — детализированный уровень. Явный report_level
 * переопределяет уровень по структуре.
 */
export function resolveReportLevels(data: GanttData): ResolvedLevels {
  const tasks = Array.isArray(data.tasks) ? data.tasks : [];
  const taskMap = new Map<string, GanttTask>();
  for (const task of tasks) taskMap.set(keyOf(task.id), task);
  const rootId = findCanonicalRootId(data);
  const rootKey = rootId === undefined ? null : keyOf(rootId);
  const levels = new Map<string, number>();
  const visiting = new Set<string>();

  const compute = (taskKey: string): number => {
    const cached = levels.get(taskKey);
    if (cached !== undefined) return cached;
    if (taskKey === rootKey) {
      levels.set(taskKey, 0);
      return 0;
    }
    const task = taskMap.get(taskKey);
    if (!task) return 1;
    const explicit = Number(task.report_level);
    if (explicit === 1 || explicit === 2 || explicit === 3) {
      levels.set(taskKey, explicit);
      return explicit;
    }
    if (visiting.has(taskKey)) return 3;
    visiting.add(taskKey);
    const parentKey = rawParentKey(task, taskMap);
    let level = 1;
    if (parentKey) {
      const parentLevel = compute(parentKey);
      level = Math.min(3, Math.max(1, parentLevel + 1));
    }
    visiting.delete(taskKey);
    levels.set(taskKey, level);
    return level;
  };

  for (const task of tasks) compute(keyOf(task.id));
  return { rootKey, levels };
}

export function countTopLevelTasks(
  data: GanttData,
  excludeId?: string | number,
): number {
  const { levels } = resolveReportLevels(data);
  const excludeKey = excludeId === undefined ? null : keyOf(excludeId);
  let count = 0;
  for (const [taskKey, level] of levels) {
    if (level === 1 && taskKey !== excludeKey) count += 1;
  }
  return count;
}

export function isTopLevelLimitExceeded(data: GanttData): boolean {
  return countTopLevelTasks(data) > GANTT_TOP_LEVEL_LIMIT;
}

function isLeafOverdue(task: GanttTask, todayUtc: number): boolean {
  const type = task.type ?? 'task';
  if (type === 'project' || type === 'milestone') return false;
  const progress = Number(task.progress);
  if (Number.isFinite(progress) && progress >= 0.999) return false;
  const startDay = parseIsoDay(task.start_date);
  if (startDay === null) return false;
  const duration = Math.max(0, Number(task.duration) || 0);
  const dueDay = startDay + Math.max(0, duration - 1) * DAY_MS;
  return dueDay < todayUtc;
}

function todayUtcDay(): number {
  const now = new Date();
  return Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
}

export interface GanttViewResult {
  level: GanttReportLevel;
  data: GanttData;
  taskIds: Array<string | number>;
  overdueIds: Array<string | number>;
  overdueLeafCount: number;
  topLevelCount: number;
  topLevelOverLimit: boolean;
  visibleIdByTaskKey: Map<string, string | number>;
}

interface AggregateNode {
  startDay: number;
  endDay: number;
  duration: number;
  progress: number;
  hasChildren: boolean;
}

/**
 * Строит представление плана для выбранного уровня агрегации:
 * 1 — верхний (блоки), 2 — средний (рабочие пакеты), 3 — детальный.
 * Даты, длительность и прогресс контейнеров пересчитываются по всем
 * потомкам исходного детального плана; скрытые задачи не теряются.
 */
export function buildGanttView(
  source: GanttData,
  viewLevel: GanttReportLevel,
): GanttViewResult {
  const tasks = Array.isArray(source.tasks) ? source.tasks : [];
  const links = Array.isArray(source.links) ? source.links : [];
  const taskMap = new Map<string, GanttTask>();
  for (const task of tasks) taskMap.set(keyOf(task.id), task);
  const { rootKey, levels } = resolveReportLevels(source);
  const topLevelCount = [...levels.values()].filter((level) => level === 1).length;

  const children = new Map<string, string[]>();
  for (const task of tasks) {
    const parentKey = rawParentKey(task, taskMap);
    if (!parentKey) continue;
    const list = children.get(parentKey) ?? [];
    list.push(keyOf(task.id));
    children.set(parentKey, list);
  }

  const today = todayUtcDay();
  const overdueLeafKeys = new Set<string>();
  for (const task of tasks) {
    if (isLeafOverdue(task, today)) overdueLeafKeys.add(keyOf(task.id));
  }

  const aggregate = (
    taskKey: string,
    visiting: Set<string>,
    memo: Map<string, AggregateNode>,
  ): AggregateNode => {
    const cached = memo.get(taskKey);
    if (cached) return cached;
    const task = taskMap.get(taskKey);
    if (!task) {
      return { startDay: 0, endDay: 0, duration: 0, progress: 0, hasChildren: false };
    }
    const startDay = parseIsoDay(task.start_date) ?? 0;
    const duration = Math.max(0, Number(task.duration) || 0);
    const ownEnd = startDay + Math.max(0, duration - 1) * DAY_MS;
    const own: AggregateNode = {
      startDay,
      endDay: ownEnd,
      duration,
      progress: clampProgress(task.progress),
      hasChildren: false,
    };
    const kids = children.get(taskKey) ?? [];
    if (kids.length === 0 || visiting.has(taskKey)) {
      memo.set(taskKey, own);
      return own;
    }
    visiting.add(taskKey);
    let minStart = Number.POSITIVE_INFINITY;
    let maxEnd = Number.NEGATIVE_INFINITY;
    let totalWeight = 0;
    let weightedProgress = 0;
    let simpleProgress = 0;
    for (const kidKey of kids) {
      const kid = aggregate(kidKey, visiting, memo);
      const kidTask = taskMap.get(kidKey);
      minStart = Math.min(minStart, kid.startDay);
      maxEnd = Math.max(maxEnd, kid.endDay);
      const isMilestone =
        kidTask?.type === 'milestone' && !kid.hasChildren;
      const weight = isMilestone ? 0 : Math.max(1, kid.duration);
      if (weight > 0) {
        totalWeight += weight;
        weightedProgress += kid.progress * weight;
      }
      simpleProgress += kid.progress;
    }
    visiting.delete(taskKey);
    const result: AggregateNode = {
      startDay: Number.isFinite(minStart) ? minStart : startDay,
      endDay: Number.isFinite(maxEnd) ? maxEnd : ownEnd,
      duration: Math.max(
        1,
        Math.round((Math.max(maxEnd, minStart) - minStart) / DAY_MS) + 1,
      ),
      progress:
        totalWeight > 0
          ? weightedProgress / totalWeight
          : kids.length > 0
            ? simpleProgress / kids.length
            : own.progress,
      hasChildren: true,
    };
    memo.set(taskKey, result);
    return result;
  };

  const memoAgg = new Map<string, AggregateNode>();
  const aggregated = new Map<string, AggregateNode>();
  for (const task of tasks) {
    aggregated.set(keyOf(task.id), aggregate(keyOf(task.id), new Set(), memoAgg));
  }

  // Детализированный вид возвращает исходные задачи без переупаковки.
  if (viewLevel === 3) {
    const visibleIdByTaskKey = new Map<string, string | number>();
    const detailTasks = tasks.map((task) => {
      const taskKey = keyOf(task.id);
      visibleIdByTaskKey.set(taskKey, task.id);
      return {
        ...task,
        report_level: (levels.get(taskKey) || 1) as GanttReportLevel,
      };
    });
    return {
      level: 3,
      data: { tasks: detailTasks, links: links.map((link) => ({ ...link })) },
      taskIds: detailTasks.map((task) => task.id),
      overdueIds: tasks
        .filter((task) => overdueLeafKeys.has(keyOf(task.id)))
        .map((task) => task.id),
      overdueLeafCount: overdueLeafKeys.size,
      topLevelCount,
      topLevelOverLimit: topLevelCount > GANTT_TOP_LEVEL_LIMIT,
      visibleIdByTaskKey,
    };
  }

  const isVisible = (taskKey: string): boolean => {
    if (rootKey && taskKey === rootKey) return true;
    const level = levels.get(taskKey) ?? 1;
    return level <= viewLevel;
  };

  const visibleKeys = tasks
    .map((task) => keyOf(task.id))
    .filter((taskKey) => isVisible(taskKey));

  const visibleIdByTaskKey = new Map<string, string | number>();
  const nearestVisibleKey = (taskKey: string): string | null => {
    let current: string | null = taskKey;
    const seen = new Set<string>();
    while (current && !seen.has(current)) {
      if (isVisible(current)) return current;
      seen.add(current);
      const task = taskMap.get(current);
      if (!task) return null;
      current = rawParentKey(task, taskMap);
    }
    return null;
  };
  for (const task of tasks) {
    const taskKey = keyOf(task.id);
    const nearest = nearestVisibleKey(taskKey);
    const resolved = nearest ?? rootKey;
    if (resolved !== null) {
      const resolvedTask = taskMap.get(resolved);
      if (resolvedTask) visibleIdByTaskKey.set(taskKey, resolvedTask.id);
    }
  }

  const childrenByKey = children;
  const subtreeHasOverdue = (
    taskKey: string,
    memo: Map<string, boolean>,
    visiting: Set<string>,
  ): boolean => {
    const cached = memo.get(taskKey);
    if (cached !== undefined) return cached;
    if (overdueLeafKeys.has(taskKey)) {
      memo.set(taskKey, true);
      return true;
    }
    if (visiting.has(taskKey)) return false;
    visiting.add(taskKey);
    const kids = childrenByKey.get(taskKey) ?? [];
    let result = false;
    for (const kidKey of kids) {
      if (subtreeHasOverdue(kidKey, memo, visiting)) {
        result = true;
        break;
      }
    }
    visiting.delete(taskKey);
    memo.set(taskKey, result);
    return result;
  };
  const overdueMemo = new Map<string, boolean>();

  const projectedTasks: GanttTask[] = [];
  const overdueIds: Array<string | number> = [];
  for (const taskKey of visibleKeys) {
    const task = taskMap.get(taskKey);
    if (!task) continue;
    const agg = aggregated.get(taskKey)!;
    const isRoot = rootKey !== null && taskKey === rootKey;
    const item: GanttTask = {
      id: task.id,
      text: task.text,
      start_date: task.start_date,
      duration: Math.max(0, Number(task.duration) || 0),
      progress: clampProgress(task.progress),
      open: true,
      report_level: (levels.get(taskKey) || 1) as GanttReportLevel,
    };
    if (agg.hasChildren) {
      item.start_date = isoFromDay(agg.startDay);
      item.duration = agg.duration;
      item.progress = clampProgress(agg.progress);
      if (task.type !== 'milestone') item.type = 'project';
    }
    if (task.type) item.type = task.type;
    if (agg.hasChildren && task.type !== 'milestone') item.type = 'project';
    if (task.type === 'milestone') {
      item.milestone_kind =
        task.milestone_kind === 'ordinary' ? 'ordinary' : 'important';
    }
    if (task.owner !== undefined) item.owner = task.owner;
    if (task.meeting_status) item.meeting_status = task.meeting_status;
    if (task.status_note) item.status_note = task.status_note;

    if (isRoot) {
      // Корневой проект остаётся контейнером верхнего уровня.
    } else {
      let parentKey: string | null = null;
      const actualParent = rawParentKey(task, taskMap);
      if (actualParent) {
        const nearest = nearestVisibleKey(actualParent);
        if (nearest && nearest !== taskKey) parentKey = nearest;
      }
      if (!parentKey && rootKey && taskKey !== rootKey) parentKey = rootKey;
      if (parentKey) {
        const parentTask = taskMap.get(parentKey);
        if (parentTask) item.parent = parentTask.id;
      }
    }
    projectedTasks.push(item);

    if (
      !isRoot &&
      task.type !== 'milestone' &&
      subtreeHasOverdue(taskKey, overdueMemo, new Set())
    ) {
      overdueIds.push(task.id);
    }
  }

  const projectedLinks: GanttLink[] = [];
  const seenPairs = new Set<string>();
  for (const link of links) {
    const sourceVisible = visibleIdByTaskKey.get(keyOf(link.source));
    const targetVisible = visibleIdByTaskKey.get(keyOf(link.target));
    if (sourceVisible === undefined || targetVisible === undefined) continue;
    if (keyOf(sourceVisible) === keyOf(targetVisible)) continue;
    const pairKey = `${keyOf(sourceVisible)}->${keyOf(targetVisible)}`;
    if (seenPairs.has(pairKey)) continue;
    seenPairs.add(pairKey);
    projectedLinks.push({
      id: `agg-link-${projectedLinks.length + 1}`,
      source: sourceVisible,
      target: targetVisible,
      type: link.type || '0',
    });
  }

  return {
    level: viewLevel,
    data: { tasks: projectedTasks, links: projectedLinks },
    taskIds: projectedTasks.map((task) => task.id),
    overdueIds,
    overdueLeafCount: overdueLeafKeys.size,
    topLevelCount,
    topLevelOverLimit: topLevelCount > GANTT_TOP_LEVEL_LIMIT,
    visibleIdByTaskKey,
  };
}

/**
 * Критический путь для выбранного уровня: считается по полному детальному
 * графу и затем сворачивается до видимых блоков/пакетов.
 */
export function computeViewCriticalPath(
  source: GanttData,
  viewLevel: GanttReportLevel,
  requestedId: string | number | null,
): CriticalPathResult | null {
  const full = computeCriticalPath(source, requestedId);
  if (!full || viewLevel === 3) return full;
  const view = buildGanttView(source, viewLevel);
  const visibleText = new Map<string, string>();
  for (const task of view.data.tasks) {
    visibleText.set(keyOf(task.id), task.text);
  }
  const projected: Array<string | number> = [];
  for (const detailId of full.taskIds) {
    const visibleId = view.visibleIdByTaskKey.get(keyOf(detailId));
    if (visibleId === undefined) continue;
    if (projected.some((id) => keyOf(id) === keyOf(visibleId))) continue;
    projected.push(visibleId);
  }
  if (projected.length === 0) return null;
  const linkIds: Array<string | number> = [];
  for (let index = 1; index < projected.length; index += 1) {
    const from = keyOf(projected[index - 1]);
    const to = keyOf(projected[index]);
    const link = view.data.links.find(
      (item) => keyOf(item.source) === from && keyOf(item.target) === to,
    );
    if (link && !linkIds.some((id) => keyOf(id) === keyOf(link.id))) {
      linkIds.push(link.id);
    }
  }
  return {
    ...full,
    taskIds: projected,
    linkIds,
    steps: projected.map((id) => ({
      id,
      text: visibleText.get(keyOf(id)) ?? keyOf(id),
    })),
  };
}

/**
 * Безопасное слияние изменений, сделанных в агрегированном представлении,
 * обратно в полный детальный план. Структура, сроки и скрытые задачи не
 * затрагиваются; переносятся только текстовые/статусные поля и прогресс
 * листовых задач.
 */
export function mergeAggregatedEdits(
  source: GanttData,
  editedView: GanttData,
): GanttData {
  const rootId = findCanonicalRootId(source);
  const rootKey = rootId === undefined ? null : keyOf(rootId);
  const editedMap = new Map<string, GanttTask>();
  for (const task of editedView.tasks) editedMap.set(keyOf(task.id), task);
  const parentKeys = new Set<string>();
  for (const task of source.tasks) {
    if (task.parent !== undefined && task.parent !== null) {
      const parentKey = keyOf(task.parent);
      if (parentKey !== '0' && parentKey !== '' && parentKey !== keyOf(task.id)) {
        parentKeys.add(parentKey);
      }
    }
  }
  let changed = false;
  const tasks = source.tasks.map((task) => {
    const taskKey = keyOf(task.id);
    if (taskKey === rootKey) return task;
    const edit = editedMap.get(taskKey);
    if (!edit) return task;
    const next: GanttTask = { ...task };
    let taskChanged = false;
    if (edit.text !== undefined && edit.text !== task.text) {
      next.text = edit.text;
      taskChanged = true;
    }
    if (edit.owner !== undefined && edit.owner !== task.owner) {
      next.owner = edit.owner;
      taskChanged = true;
    }
    if (edit.meeting_status !== task.meeting_status) {
      if (edit.meeting_status) next.meeting_status = edit.meeting_status;
      else delete next.meeting_status;
      taskChanged = true;
    }
    const nextNote = edit.status_note ?? '';
    if ((task.status_note ?? '') !== nextNote) {
      if (nextNote.trim()) next.status_note = nextNote;
      else delete next.status_note;
      taskChanged = true;
    }
    const hasChildren = parentKeys.has(taskKey);
    if (
      !hasChildren &&
      task.type !== 'project' &&
      task.type !== 'milestone'
    ) {
      const progress = clampProgress(edit.progress);
      if (Math.abs((task.progress ?? 0) - progress) > 1e-9) {
        next.progress = progress;
        taskChanged = true;
      }
    }
    if (taskChanged) changed = true;
    return taskChanged ? next : task;
  });
  return changed ? { ...source, tasks } : source;
}
