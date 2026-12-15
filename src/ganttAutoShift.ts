import type { GanttData, GanttLink, GanttTask } from './types';

const DAY_MS = 86_400_000;

function keyOf(id: unknown): string {
  return String(id);
}

function isoToDay(value: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return null;
  return (
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])) /
    DAY_MS
  );
}

function dayToIso(day: number): string {
  return new Date(day * DAY_MS).toISOString().slice(0, 10);
}

export interface AutoShiftResult {
  /** Полный набор задач, у листовых задач обновлена дата начала. */
  tasks: GanttTask[];
  /** Идентификаторы задач, которые были сдвинуты. */
  shiftedIds: Array<string | number>;
  /** Сдвиг в днях по строковому ключу задачи. */
  shifts: Map<string, number>;
}

export interface InitialTaskDelta {
  id: string | number;
  startDelta: number;
  endDelta: number;
}

interface EffectiveDates {
  start: number;
  end: number;
}

const EMPTY_RESULT = (data: GanttData): AutoShiftResult => ({
  tasks: Array.isArray(data.tasks) ? data.tasks : [],
  shiftedIds: [],
  shifts: new Map(),
});

/**
 * Автоматический сдвиг задач по связям.
 *
 * Для связей «окончание → начало» (тип 0) последователь сдвигается вперёд,
 * если его начало оказывается раньше окончания предшественника с учётом lag.
 * Поддержаны также типы 1 (начало → начало), 2 (окончание → окончание) и
 * 3 (начало → окончание). Задачи сдвигаются только вперёд: более ранние даты
 * не подтягиваются, ручные запасы по времени не сокращаются без нарушения
 * зависимости.
 *
 * Если передан startIds, обрабатываются только связи, выходящие из этих
 * задач и из задач, сдвинутых в процессе распространения цепочки. Это
 * позволяет не трогать старые нарушения зависимостей в других ветках плана.
 */
export function computeAutoShift(
  data: GanttData,
  startIds?: Array<string | number>,
): AutoShiftResult {
  const tasks = Array.isArray(data.tasks) ? data.tasks : [];
  const links = Array.isArray(data.links) ? data.links : [];
  if (tasks.length === 0 || links.length === 0) return EMPTY_RESULT(data);

  const taskMap = new Map<string, GanttTask>();
  const baseStart = new Map<string, number>();
  const duration = new Map<string, number>();
  for (const task of tasks) {
    const taskKey = keyOf(task.id);
    taskMap.set(taskKey, task);
    const startDay = isoToDay(task.start_date);
    if (startDay !== null) baseStart.set(taskKey, startDay);
    duration.set(taskKey, Math.max(0, Number(task.duration) || 0));
  }

  const children = new Map<string, string[]>();
  for (const task of tasks) {
    const parent = task.parent;
    if (parent === undefined || parent === null) continue;
    const parentKey = keyOf(parent);
    if (parentKey === '0' || parentKey === '') continue;
    if (!taskMap.has(parentKey) || parentKey === keyOf(task.id)) continue;
    const list = children.get(parentKey) ?? [];
    list.push(keyOf(task.id));
    children.set(parentKey, list);
  }

  const validLinks = links.filter((link: GanttLink) => {
    const sourceKey = keyOf(link.source);
    const targetKey = keyOf(link.target);
    return (
      sourceKey !== targetKey &&
      taskMap.has(sourceKey) &&
      taskMap.has(targetKey) &&
      baseStart.has(sourceKey) &&
      baseStart.has(targetKey)
    );
  });
  if (validLinks.length === 0) return EMPTY_RESULT(data);

  // Исключаем связи, участвующие в циклах: иначе автоперенос зациклится.
  const adjacency = new Map<string, string[]>();
  for (const link of validLinks) {
    const sourceKey = keyOf(link.source);
    const targetKey = keyOf(link.target);
    const list = adjacency.get(sourceKey) ?? [];
    list.push(targetKey);
    adjacency.set(sourceKey, list);
  }
  const color = new Map<string, number>();
  const stack: string[] = [];
  const stackPositions = new Map<string, number>();
  const cycleNodes = new Set<string>();
  const visit = (nodeKey: string): void => {
    color.set(nodeKey, 1);
    stackPositions.set(nodeKey, stack.length);
    stack.push(nodeKey);
    for (const nextKey of adjacency.get(nodeKey) ?? []) {
      const nextColor = color.get(nextKey) ?? 0;
      if (nextColor === 1) {
        const startIndex = stackPositions.get(nextKey) ?? 0;
        for (let index = startIndex; index < stack.length; index += 1) {
          cycleNodes.add(stack[index]);
        }
      } else if (nextColor === 0) {
        visit(nextKey);
      }
    }
    stack.pop();
    stackPositions.delete(nodeKey);
    color.set(nodeKey, 2);
  };
  for (const task of tasks) {
    const taskKey = keyOf(task.id);
    if ((color.get(taskKey) ?? 0) === 0) visit(taskKey);
  }

  const activeLinks = validLinks.filter(
    (link) =>
      !cycleNodes.has(keyOf(link.source)) &&
      !cycleNodes.has(keyOf(link.target)),
  );
  if (activeLinks.length === 0) return EMPTY_RESULT(data);

  const leafDescendantsCache = new Map<string, string[]>();
  const leafDescendants = (taskKey: string): string[] => {
    const cached = leafDescendantsCache.get(taskKey);
    if (cached) return cached;
    const kids = children.get(taskKey) ?? [];
    let result: string[];
    if (kids.length === 0) {
      result = [taskKey];
    } else {
      result = [];
      for (const kidKey of kids) {
        result.push(...leafDescendants(kidKey));
      }
    }
    leafDescendantsCache.set(taskKey, result);
    return result;
  };

  const shifts = new Map<string, number>();
  const effectiveDates = (
    taskKey: string,
    visiting: Set<string>,
  ): EffectiveDates | null => {
    const ownStart = baseStart.get(taskKey);
    if (ownStart === undefined) return null;
    const kids = children.get(taskKey) ?? [];
    if (kids.length === 0 || visiting.has(taskKey)) {
      const start = ownStart + (shifts.get(taskKey) ?? 0);
      return { start, end: start + (duration.get(taskKey) ?? 0) };
    }
    visiting.add(taskKey);
    let minStart = Number.POSITIVE_INFINITY;
    let maxEnd = Number.NEGATIVE_INFINITY;
    for (const kidKey of kids) {
      const dates = effectiveDates(kidKey, visiting);
      if (!dates) continue;
      minStart = Math.min(minStart, dates.start);
      maxEnd = Math.max(maxEnd, dates.end);
    }
    visiting.delete(taskKey);
    if (!Number.isFinite(minStart) || !Number.isFinite(maxEnd)) return null;
    return { start: minStart, end: maxEnd };
  };

  const affected = new Set<string>();
  const addWithAncestors = (startKey: string): void => {
    let currentKey: string | null = startKey;
    const seen = new Set<string>();
    while (currentKey && !seen.has(currentKey)) {
      seen.add(currentKey);
      affected.add(currentKey);
      const currentTask = taskMap.get(currentKey);
      const parent = currentTask?.parent;
      if (parent === undefined || parent === null) break;
      const parentKey = keyOf(parent);
      if (
        parentKey === '0' ||
        parentKey === '' ||
        !taskMap.has(parentKey) ||
        parentKey === currentKey
      ) {
        break;
      }
      currentKey = parentKey;
    }
  };
  if (startIds && startIds.length > 0) {
    for (const id of startIds) {
      const taskKey = keyOf(id);
      if (taskMap.has(taskKey)) addWithAncestors(taskKey);
    }
    if (affected.size === 0) return EMPTY_RESULT(data);
  }

  const maxPasses = Math.max(20, tasks.length * 2 + 5);
  for (let pass = 0; pass < maxPasses; pass += 1) {
    let changed = false;
    for (const link of activeLinks) {
      const sourceKey = keyOf(link.source);
      const targetKey = keyOf(link.target);
      if (startIds && startIds.length > 0 && !affected.has(sourceKey)) {
        continue;
      }
      const sourceDates = effectiveDates(sourceKey, new Set());
      const targetDates = effectiveDates(targetKey, new Set());
      if (!sourceDates || !targetDates) continue;
      const type = String(link.type ?? '0');
      const lag = Number(link.lag) || 0;
      let requiredStart = 0;
      let requiredEnd = 0;
      if (type === '1') {
        // start-to-start
        requiredStart = sourceDates.start + lag;
        requiredEnd = requiredStart + (targetDates.end - targetDates.start);
      } else if (type === '2') {
        // finish-to-finish
        requiredEnd = sourceDates.end + lag;
        requiredStart = requiredEnd - (targetDates.end - targetDates.start);
      } else if (type === '3') {
        // start-to-finish
        requiredEnd = sourceDates.start + lag;
        requiredStart = requiredEnd - (targetDates.end - targetDates.start);
      } else {
        // finish-to-start (по умолчанию)
        requiredStart = sourceDates.end + lag;
        requiredEnd = requiredStart + (targetDates.end - targetDates.start);
      }
      const deficit = requiredStart - targetDates.start;
      if (deficit <= 1e-9) continue;
      const deltaDays = Math.ceil(deficit - 1e-9);
      if (deltaDays <= 0) continue;
      for (const leafKey of leafDescendants(targetKey)) {
        shifts.set(leafKey, (shifts.get(leafKey) ?? 0) + deltaDays);
      }
      addWithAncestors(targetKey);
      changed = true;
    }
    if (!changed) break;
  }

  const shiftedIds: Array<string | number> = [];
  const shiftedKeySet = new Set<string>();
  const resultTasks = tasks.map((task) => {
    const taskKey = keyOf(task.id);
    const shift = shifts.get(taskKey) ?? 0;
    if (shift === 0) return task;
    const ownStart = baseStart.get(taskKey);
    if (ownStart === undefined) return task;
    shiftedIds.push(task.id);
    shiftedKeySet.add(taskKey);
    return { ...task, start_date: dayToIso(ownStart + shift) };
  });

  if (shiftedIds.length === 0) return EMPTY_RESULT(data);
  return {
    tasks: resultTasks,
    shiftedIds,
    shifts: new Map(
      [...shifts.entries()].filter(([taskKey]) => shiftedKeySet.has(taskKey)),
    ),
  };
}

/**
 * Сдвиг цепочки на ту же величину, что и изменение исходной задачи.
 *
 * В отличие от computeAutoShift, сохраняет взаимное расположение задач:
 * если предшественник сдвинулся вправо на N дней (или его окончание
 * сдвинулось на N дней из-за изменения длительности), все последующие
 * задачи цепочки также сдвигаются на N дней. При нескольких
 * предшественниках выбирается максимальный положительный сдвиг.
 * Сдвиг только положительный (вправо), отрицательные изменения не
 * подтягивают последователей.
 */
export function computeChainShift(
  data: GanttData,
  initialDeltas: InitialTaskDelta[],
): AutoShiftResult {
  const tasks = Array.isArray(data.tasks) ? data.tasks : [];
  const links = Array.isArray(data.links) ? data.links : [];
  if (tasks.length === 0 || links.length === 0 || initialDeltas.length === 0) {
    return EMPTY_RESULT(data);
  }

  const taskMap = new Map<string, GanttTask>();
  const baseStart = new Map<string, number>();
  const duration = new Map<string, number>();
  for (const task of tasks) {
    const taskKey = keyOf(task.id);
    taskMap.set(taskKey, task);
    const startDay = isoToDay(task.start_date);
    if (startDay !== null) baseStart.set(taskKey, startDay);
    duration.set(taskKey, Math.max(0, Number(task.duration) || 0));
  }

  const initialByKey = new Map<
    string,
    { startDelta: number; endDelta: number }
  >();
  for (const delta of initialDeltas) {
    const taskKey = keyOf(delta.id);
    if (!taskMap.has(taskKey)) continue;
    const startDelta = Number(delta.startDelta) || 0;
    const endDelta = Number(delta.endDelta) || 0;
    if (startDelta <= 0 && endDelta <= 0) continue;
    const previous = initialByKey.get(taskKey);
    initialByKey.set(taskKey, {
      startDelta: (previous?.startDelta ?? 0) + startDelta,
      endDelta: (previous?.endDelta ?? 0) + endDelta,
    });
  }
  if (initialByKey.size === 0) return EMPTY_RESULT(data);

  const children = new Map<string, string[]>();
  for (const task of tasks) {
    const parent = task.parent;
    if (parent === undefined || parent === null) continue;
    const parentKey = keyOf(parent);
    if (parentKey === '0' || parentKey === '') continue;
    if (!taskMap.has(parentKey) || parentKey === keyOf(task.id)) continue;
    const list = children.get(parentKey) ?? [];
    list.push(keyOf(task.id));
    children.set(parentKey, list);
  }

  const validLinks = links.filter((link: GanttLink) => {
    const sourceKey = keyOf(link.source);
    const targetKey = keyOf(link.target);
    return (
      sourceKey !== targetKey &&
      taskMap.has(sourceKey) &&
      taskMap.has(targetKey) &&
      baseStart.has(sourceKey) &&
      baseStart.has(targetKey)
    );
  });
  if (validLinks.length === 0) return EMPTY_RESULT(data);

  // Исключаем связи, участвующие в циклах.
  const adjacency = new Map<string, string[]>();
  for (const link of validLinks) {
    const sourceKey = keyOf(link.source);
    const targetKey = keyOf(link.target);
    const list = adjacency.get(sourceKey) ?? [];
    list.push(targetKey);
    adjacency.set(sourceKey, list);
  }
  const color = new Map<string, number>();
  const stack: string[] = [];
  const stackPositions = new Map<string, number>();
  const cycleNodes = new Set<string>();
  const visit = (nodeKey: string): void => {
    color.set(nodeKey, 1);
    stackPositions.set(nodeKey, stack.length);
    stack.push(nodeKey);
    for (const nextKey of adjacency.get(nodeKey) ?? []) {
      const nextColor = color.get(nextKey) ?? 0;
      if (nextColor === 1) {
        const startIndex = stackPositions.get(nextKey) ?? 0;
        for (let index = startIndex; index < stack.length; index += 1) {
          cycleNodes.add(stack[index]);
        }
      } else if (nextColor === 0) {
        visit(nextKey);
      }
    }
    stack.pop();
    stackPositions.delete(nodeKey);
    color.set(nodeKey, 2);
  };
  for (const task of tasks) {
    const taskKey = keyOf(task.id);
    if ((color.get(taskKey) ?? 0) === 0) visit(taskKey);
  }
  const activeLinks = validLinks.filter(
    (link) =>
      !cycleNodes.has(keyOf(link.source)) &&
      !cycleNodes.has(keyOf(link.target)),
  );
  if (activeLinks.length === 0) return EMPTY_RESULT(data);

  const leafDescendantsCache = new Map<string, string[]>();
  const leafDescendants = (taskKey: string): string[] => {
    const cached = leafDescendantsCache.get(taskKey);
    if (cached) return cached;
    const kids = children.get(taskKey) ?? [];
    let result: string[];
    if (kids.length === 0) {
      result = [taskKey];
    } else {
      result = [];
      for (const kidKey of kids) {
        result.push(...leafDescendants(kidKey));
      }
    }
    leafDescendantsCache.set(taskKey, result);
    return result;
  };

  const effectiveDates = (
    taskKey: string,
    shifts: Map<string, number>,
    visiting: Set<string>,
  ): EffectiveDates | null => {
    const ownStart = baseStart.get(taskKey);
    if (ownStart === undefined) return null;
    const kids = children.get(taskKey) ?? [];
    if (kids.length === 0 || visiting.has(taskKey)) {
      const start = ownStart + (shifts.get(taskKey) ?? 0);
      return { start, end: start + (duration.get(taskKey) ?? 0) };
    }
    visiting.add(taskKey);
    let minStart = Number.POSITIVE_INFINITY;
    let maxEnd = Number.NEGATIVE_INFINITY;
    for (const kidKey of kids) {
      const dates = effectiveDates(kidKey, shifts, visiting);
      if (!dates) continue;
      minStart = Math.min(minStart, dates.start);
      maxEnd = Math.max(maxEnd, dates.end);
    }
    visiting.delete(taskKey);
    if (!Number.isFinite(minStart) || !Number.isFinite(maxEnd)) return null;
    return { start: minStart, end: maxEnd };
  };

  const baseDates = new Map<string, EffectiveDates>();
  for (const task of tasks) {
    const taskKey = keyOf(task.id);
    const dates = effectiveDates(taskKey, new Map(), new Set());
    if (dates) baseDates.set(taskKey, dates);
  }

  const shifts = new Map<string, number>();
  const totalDisplacement = (
    taskKey: string,
  ): { startDelta: number; endDelta: number } => {
    const base = baseDates.get(taskKey);
    const current = effectiveDates(taskKey, shifts, new Set());
    const cascadeStart = base && current ? current.start - base.start : 0;
    const cascadeEnd = base && current ? current.end - base.end : 0;
    const initial = initialByKey.get(taskKey);
    return {
      startDelta: cascadeStart + (initial?.startDelta ?? 0),
      endDelta: cascadeEnd + (initial?.endDelta ?? 0),
    };
  };

  const maxPasses = Math.max(20, tasks.length * 2 + 5);
  for (let pass = 0; pass < maxPasses; pass += 1) {
    let changed = false;
    for (const link of activeLinks) {
      const sourceKey = keyOf(link.source);
      const targetKey = keyOf(link.target);
      const sourceDelta = totalDisplacement(sourceKey);
      const type = String(link.type ?? '0');
      const lag = Number(link.lag) || 0;
      let candidateDelta: number;
      if (type === '1' || type === '3') {
        candidateDelta = sourceDelta.startDelta + lag;
      } else {
        candidateDelta = sourceDelta.endDelta + lag;
      }
      if (candidateDelta <= 1e-9) continue;
      const targetDelta = totalDisplacement(targetKey);
      if (candidateDelta <= targetDelta.startDelta + 1e-9) continue;
      const additional = candidateDelta - targetDelta.startDelta;
      const deltaDays = Math.ceil(additional - 1e-9);
      if (deltaDays <= 0) continue;
      for (const leafKey of leafDescendants(targetKey)) {
        shifts.set(leafKey, (shifts.get(leafKey) ?? 0) + deltaDays);
      }
      changed = true;
    }
    if (!changed) break;
  }

  const shiftedIds: Array<string | number> = [];
  const shiftedKeySet = new Set<string>();
  const resultTasks = tasks.map((task) => {
    const taskKey = keyOf(task.id);
    const shift = shifts.get(taskKey) ?? 0;
    if (shift === 0) return task;
    const ownStart = baseStart.get(taskKey);
    if (ownStart === undefined) return task;
    shiftedIds.push(task.id);
    shiftedKeySet.add(taskKey);
    return { ...task, start_date: dayToIso(ownStart + shift) };
  });
  if (shiftedIds.length === 0) return EMPTY_RESULT(data);
  return {
    tasks: resultTasks,
    shiftedIds,
    shifts: new Map(
      [...shifts.entries()].filter(([taskKey]) => shiftedKeySet.has(taskKey)),
    ),
  };
}
