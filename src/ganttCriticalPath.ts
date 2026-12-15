import type { GanttData, GanttLink, GanttTask } from './types';

const DAY_MS = 86_400_000;

function keyOf(id: unknown): string {
  return String(id);
}

function startTime(task: GanttTask): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(task.start_date);
  if (!match) return 0;
  return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

function endTime(task: GanttTask): number {
  return startTime(task) + Math.max(0, Number(task.duration) || 0) * DAY_MS;
}

export interface CriticalPathStep {
  id: string | number;
  text: string;
}

export interface CriticalPathResult {
  requestedId: string | number;
  targetId: string | number;
  targetLabel: string;
  taskIds: Array<string | number>;
  linkIds: Array<string | number>;
  steps: CriticalPathStep[];
  totalDays: number;
}

/**
 * Строит критический путь по зависимостям от стартовых задач проекта
 * до выбранной задачи или вехи. Для выбранного этапа/группы берётся
 * самый поздний по окончанию дочерний лист.
 */
export function computeCriticalPath(
  data: GanttData,
  requestedId: string | number | null,
): CriticalPathResult | null {
  if (requestedId === null || requestedId === undefined) return null;
  const tasks = Array.isArray(data.tasks) ? data.tasks : [];
  const links = Array.isArray(data.links) ? data.links : [];
  const taskMap = new Map<string, GanttTask>();
  for (const task of tasks) taskMap.set(keyOf(task.id), task);
  const requested = taskMap.get(keyOf(requestedId));
  if (!requested) return null;

  const children = new Map<string, GanttTask[]>();
  for (const task of tasks) {
    if (
      task.parent === undefined ||
      task.parent === null ||
      keyOf(task.parent) === '0' ||
      keyOf(task.parent) === ''
    ) {
      continue;
    }
    const parentKey = keyOf(task.parent);
    if (!taskMap.has(parentKey)) continue;
    const list = children.get(parentKey) ?? [];
    list.push(task);
    children.set(parentKey, list);
  }

  const resolveEndpoint = (task: GanttTask): GanttTask => {
    const list = children.get(keyOf(task.id));
    if (!list || list.length === 0) return task;
    let best = resolveEndpoint(list[0]);
    let bestEnd = endTime(best);
    for (let index = 1; index < list.length; index += 1) {
      const candidate = resolveEndpoint(list[index]);
      const candidateEnd = endTime(candidate);
      if (candidateEnd > bestEnd) {
        best = candidate;
        bestEnd = candidateEnd;
      }
    }
    return best;
  };
  const endpoint = resolveEndpoint(requested);

  const incoming = new Map<string, GanttLink[]>();
  for (const link of links) {
    const sourceKey = keyOf(link.source);
    const targetKey = keyOf(link.target);
    if (
      sourceKey === targetKey ||
      !taskMap.has(sourceKey) ||
      !taskMap.has(targetKey)
    ) {
      continue;
    }
    const list = incoming.get(targetKey) ?? [];
    list.push(link);
    incoming.set(targetKey, list);
  }

  interface PathState {
    score: number;
    totalDays: number;
    taskIds: Array<string | number>;
    linkIds: Array<string | number>;
  }

  const memo = new Map<string, PathState>();
  const visiting = new Set<string>();

  const solve = (taskKey: string): PathState => {
    const cached = memo.get(taskKey);
    if (cached) return cached;
    if (visiting.has(taskKey)) {
      return { score: 0, totalDays: 0, taskIds: [], linkIds: [] };
    }
    visiting.add(taskKey);
    const task = taskMap.get(taskKey);
    if (!task) {
      visiting.delete(taskKey);
      return { score: 0, totalDays: 0, taskIds: [], linkIds: [] };
    }
    const duration = Math.max(0, Number(task.duration) || 0);
    let best: PathState = {
      score: duration,
      totalDays: duration,
      taskIds: [task.id],
      linkIds: [],
    };
    const predLinks = incoming.get(taskKey) ?? [];
    for (const link of predLinks) {
      const sourceKey = keyOf(link.source);
      if (visiting.has(sourceKey)) continue;
      const predecessor = solve(sourceKey);
      if (predecessor.taskIds.length === 0) continue;
      const lag = Math.max(0, Number(link.lag) || 0);
      const score = predecessor.score + lag + duration;
      const longerTasks = predecessor.taskIds.length + 1 > best.taskIds.length;
      if (score > best.score + 1e-9 || (Math.abs(score - best.score) <= 1e-9 && longerTasks)) {
        best = {
          score,
          totalDays: predecessor.totalDays + lag + duration,
          taskIds: [...predecessor.taskIds, task.id],
          linkIds: [...predecessor.linkIds, link.id],
        };
      }
    }
    visiting.delete(taskKey);
    memo.set(taskKey, best);
    return best;
  };

  const solved = solve(keyOf(endpoint.id));
  const steps: CriticalPathStep[] = solved.taskIds.map((id) => ({
    id,
    text: taskMap.get(keyOf(id))?.text ?? keyOf(id),
  }));

  return {
    requestedId: requested.id,
    targetId: endpoint.id,
    targetLabel: endpoint.text,
    taskIds: solved.taskIds,
    linkIds: solved.linkIds,
    steps,
    totalDays: solved.totalDays,
  };
}
