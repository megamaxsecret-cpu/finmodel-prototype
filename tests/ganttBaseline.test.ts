import { describe, expect, it } from 'vitest';
import {
  computeBaselineSummaries,
  createGanttBaseline,
  normalizeGanttBaseline,
} from '../src/ganttBaseline';
import { normalizeGanttData } from '../src/ganttData';
import { buildGanttView } from '../src/ganttAggregation';
import type { GanttData, GanttTask } from '../src/types';

function makeTask(
  id: number,
  text: string,
  start_date: string,
  duration: number,
  parent?: number,
  type?: GanttTask['type'],
): GanttTask {
  return {
    id,
    text,
    start_date,
    duration,
    progress: 0,
    ...(parent !== undefined ? { parent } : {}),
    ...(type ? { type } : {}),
    ...(id !== 1 ? { report_level: 1 as const } : {}),
  };
}

function makePlan(): GanttData {
  return {
    tasks: [
      makeTask(1, 'Проект', '2026-02-02', 200, undefined, 'project'),
      makeTask(2, 'Этап', '2026-02-02', 120, 1, 'project'),
      makeTask(3, 'Задача А', '2026-02-02', 30, 2),
      makeTask(4, 'Задача Б', '2026-03-16', 45, 2),
    ],
    links: [],
  };
}

describe('Gantt baseline plan', () => {
  it('creates and normalizes a baseline snapshot', () => {
    const plan = makePlan();
    const baseline = createGanttBaseline(
      plan.tasks,
      '2026-12-17T10:00:00.000Z',
    );
    expect(baseline.tasks['3']).toEqual({
      start_date: '2026-02-02',
      duration: 30,
    });
    const normalized = normalizeGanttBaseline(
      JSON.parse(JSON.stringify(baseline)),
    );
    expect(normalized).toEqual(baseline);
    expect(normalizeGanttData({ ...plan, baseline })?.baseline).toEqual(
      baseline,
    );
  });

  it('computes start/end and end-date deviation for detail tasks', () => {
    const plan = makePlan();
    const baseline = createGanttBaseline(plan.tasks);
    const current: GanttData = {
      ...plan,
      tasks: plan.tasks.map((task) => {
        if (task.id === 3) {
          return { ...task, duration: 40 };
        }
        if (task.id === 4) {
          return { ...task, duration: 40 };
        }
        return task;
      }),
      baseline,
    };
    const detail = buildGanttView(current, 3);
    const summaries = computeBaselineSummaries(
      current,
      detail.data.tasks,
      baseline,
    );
    const late = summaries.get('3')!;
    expect(late.baseline_start).toBe('2026-02-02');
    expect(late.baseline_end).toBe('2026-03-03');
    expect(late.baseline_delta).toBe(10);
    const early = summaries.get('4')!;
    expect(early.baseline_start).toBe('2026-03-16');
    expect(early.baseline_end).toBe('2026-04-29');
    expect(early.baseline_delta).toBe(-5);
  });

  it('rolls up baseline dates for aggregated views', () => {
    const plan = makePlan();
    const baseline = createGanttBaseline(plan.tasks);
    const current: GanttData = {
      ...plan,
      tasks: plan.tasks.map((task) =>
        task.id === 4 ? { ...task, duration: 55 } : task,
      ),
      baseline,
    };
    const top = buildGanttView(current, 1);
    const summaries = computeBaselineSummaries(
      current,
      top.data.tasks,
      baseline,
      true,
    );
    // The stage baseline is rolled up from child tasks 3 and 4:
    // 2026-02-02 .. 2026-04-29 (87 days).
    const stage = summaries.get('2')!;
    expect(stage.baseline_start).toBe('2026-02-02');
    expect(stage.baseline_end).toBe('2026-04-29');
    expect(stage.baseline_duration).toBe(87);
    // Current stage end is 10 days later because task 4 became 55 days long.
    expect(stage.baseline_delta).toBe(10);
  });

  it('returns empty summary for tasks added after baseline fixation', () => {
    const plan = makePlan();
    const baseline = createGanttBaseline(plan.tasks);
    const current: GanttData = {
      ...plan,
      tasks: [
        ...plan.tasks,
        makeTask(5, 'Новая задача', '2026-05-01', 10, 2),
      ],
      baseline,
    };
    const detail = buildGanttView(current, 3);
    const summaries = computeBaselineSummaries(
      current,
      detail.data.tasks,
      baseline,
    );
    const newTask = summaries.get('5')!;
    expect(newTask.baseline_start).toBeNull();
    expect(newTask.baseline_end).toBeNull();
    expect(newTask.baseline_delta).toBeNull();
  });
});
