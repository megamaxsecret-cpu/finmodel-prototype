import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { createDemoGantt, normalizeGanttData } from '../src/ganttData';
import { computeCriticalPath } from '../src/ganttCriticalPath';
import {
  GANTT_TOP_LEVEL_LIMIT,
  buildGanttView,
  computeViewCriticalPath,
  countTopLevelTasks,
  mergeAggregatedEdits,
  resolveReportLevels,
} from '../src/ganttAggregation';
import { computeAutoShift, computeChainShift } from '../src/ganttAutoShift';
import { normalizePortfolio } from '../src/portfolioData';
import { loadStore } from '../src/store';
import type { SampleProject } from '../src/types';

const input = JSON.parse(
  fs.readFileSync(path.resolve('data/sample-project.json'), 'utf8'),
) as SampleProject;

describe('Gantt schedule data', () => {
  it('builds demo Gantt content for the first project', () => {
    const gantt = createDemoGantt();
    expect(gantt.tasks).toHaveLength(33);
    expect(gantt.links).toHaveLength(24);
    expect(gantt.tasks.some((task) => task.type === 'project')).toBe(true);
    expect(gantt.tasks.filter((task) => task.type === 'milestone')).toHaveLength(4);
    expect(
      gantt.tasks.every((task) => /^\d{4}-\d{2}-\d{2}$/.test(task.start_date)),
    ).toBe(true);
    const dates = gantt.tasks.map((task) => task.start_date).sort();
    expect(dates[0]).toBe('2026-02-02');
    expect(dates[dates.length - 1]).toBe('2028-02-02');
  });

  it('normalizes and preserves stored Gantt data', () => {
    const normalized = normalizeGanttData({
      tasks: [
        {
          id: 1,
          text: 'Project',
          start_date: '2026-01-10',
          duration: 10,
          progress: 1.4,
          type: 'project',
          owner: 'Иванов',
          open: false,
        },
        {
          id: 2,
          text: 'Bad task without date',
          duration: 2,
        },
      ],
      links: [
        { id: 1, source: 1, target: 2, type: '0', lag: 2 },
        { id: 2, source: 1, target: 99, type: '1', lag: 0 },
      ],
    });
    expect(normalized).toBeDefined();
    expect(normalized!.tasks).toHaveLength(1);
    expect(normalized!.tasks[0].progress).toBe(1);
    expect(normalized!.tasks[0].open).toBe(false);
    expect(normalized!.links).toEqual([
      { id: 1, source: 1, target: 2, type: '0', lag: 2 },
      { id: 2, source: 1, target: 99, type: '1' },
    ]);

    const portfolio = normalizePortfolio({
      code: 'T-1',
      name: 'Test',
      gantt: { tasks: normalized!.tasks, links: normalized!.links },
    });
    expect(portfolio.gantt?.tasks).toHaveLength(1);
    expect(portfolio.gantt?.links).toHaveLength(2);
  });

  it('seeds Gantt content only for the first project', () => {
    const store = loadStore(input);
    expect(store.projects.length).toBeGreaterThan(1);
    expect(store.projects[0].portfolio.gantt?.tasks).toHaveLength(33);
    expect(store.projects[0].portfolio.ganttDemoVersion).toBe(2);
    expect(
      store.projects.slice(1).every((record) => !record.portfolio.gantt),
    ).toBe(true);
  });

  it('builds the longest dependency path to the selected task', () => {
    const graph = {
      tasks: [
        { id: 1, text: 'A', start_date: '2026-01-01', duration: 10 },
        { id: 2, text: 'B', start_date: '2026-01-01', duration: 5 },
        { id: 3, text: 'C', start_date: '2026-01-11', duration: 3 },
        { id: 4, text: 'D', start_date: '2026-01-14', duration: 0, type: 'milestone' as const },
      ],
      links: [
        { id: 1, source: 1, target: 3, type: '0' },
        { id: 2, source: 2, target: 3, type: '0' },
        { id: 3, source: 3, target: 4, type: '0' },
      ],
    };
    const path = computeCriticalPath(graph, 4);
    expect(path?.taskIds).toEqual([1, 3, 4]);
    expect(path?.linkIds).toEqual([1, 3]);
    expect(path?.steps.map((step) => step.text)).toEqual(['A', 'C', 'D']);
    expect(path?.totalDays).toBeCloseTo(13, 6);
  });

  it('resolves a selected parent group to its latest finishing leaf', () => {
    const graph = {
      tasks: [
        {
          id: 10,
          text: 'Parent',
          start_date: '2026-01-01',
          duration: 20,
          type: 'project' as const,
        },
        { id: 1, text: 'Early', start_date: '2026-01-01', duration: 5, parent: 10 },
        { id: 2, text: 'Late', start_date: '2026-01-10', duration: 15, parent: 10 },
      ],
      links: [],
    };
    const path = computeCriticalPath(graph, 10);
    expect(path?.targetId).toBe(2);
    expect(path?.steps.map((step) => step.text)).toEqual(['Late']);
  });

  it('returns the task itself when it has no predecessors', () => {
    const demo = createDemoGantt();
    const path = computeCriticalPath(demo, 3);
    expect(path?.taskIds).toEqual([3]);
    expect(path?.totalDays).toBeCloseTo(40, 6);
  });

  it('builds a critical path to the demo project completion milestone', () => {
    const demo = createDemoGantt();
    const path = computeCriticalPath(demo, 33);
    expect(path?.steps.length).toBeGreaterThan(1);
    expect(path?.steps[path.steps.length - 1].text).toBe('Завершение проекта');
    expect(path?.linkIds.length).toBe(path!.taskIds.length - 1);
  });

  it('preserves aggregation fields when normalizing', () => {
    const normalized = normalizeGanttData({
      tasks: [
        {
          id: 1,
          text: 'Root',
          start_date: '2026-01-01',
          duration: 10,
          type: 'project',
        },
        {
          id: 2,
          text: 'Block',
          start_date: '2026-01-01',
          duration: 10,
          parent: 1,
          report_level: 1,
          meeting_status: 'at_risk',
          status_note: 'Ждём согласование',
        },
      ],
      links: [],
    });
    expect(normalized?.tasks[1].report_level).toBe(1);
    expect(normalized?.tasks[1].meeting_status).toBe('at_risk');
    expect(normalized?.tasks[1].status_note).toBe('Ждём согласование');
  });

  it('builds top, middle and detailed views of the demo plan', () => {
    const demo = createDemoGantt();
    const top = buildGanttView(demo, 1);
    const mid = buildGanttView(demo, 2);
    const detail = buildGanttView(demo, 3);

    expect(top.taskIds).toHaveLength(6); // корень + 5 этапов
    expect(top.topLevelCount).toBe(5);
    expect(top.topLevelOverLimit).toBe(false);
    expect(mid.taskIds).toHaveLength(33);
    expect(detail.taskIds).toHaveLength(33);
    expect(detail.data.tasks.every((task) => !task.type)).toBe(false);
    for (const link of top.data.links) {
      expect(top.taskIds).toContain(link.source);
      expect(top.taskIds).toContain(link.target);
    }
  });

  it('rolls up descendant dates, progress and overdue status in aggregated views', () => {
    const pad = (value: number) => String(value).padStart(2, '0');
    const isoFromToday = (offsetDays: number) => {
      const date = new Date();
      date.setHours(12, 0, 0, 0);
      date.setDate(date.getDate() + offsetDays);
      return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
        date.getDate(),
      )}`;
    };
    const graph = {
      tasks: [
        {
          id: 1,
          text: 'Root',
          start_date: isoFromToday(-20),
          duration: 40,
          type: 'project' as const,
        },
        {
          id: 2,
          text: 'Block A',
          start_date: isoFromToday(-20),
          duration: 40,
          parent: 1,
          type: 'project' as const,
        },
        {
          id: 3,
          text: 'Package 1',
          start_date: isoFromToday(-20),
          duration: 15,
          parent: 2,
          type: 'project' as const,
        },
        {
          id: 4,
          text: 'Done leaf',
          start_date: isoFromToday(-20),
          duration: 10,
          parent: 3,
          progress: 1,
        },
        {
          id: 5,
          text: 'Overdue leaf',
          start_date: isoFromToday(-10),
          duration: 5,
          parent: 3,
          progress: 0.2,
        },
        {
          id: 6,
          text: 'Future package',
          start_date: isoFromToday(10),
          duration: 5,
          parent: 2,
          progress: 0,
        },
      ],
      links: [],
    };
    const mid = buildGanttView(graph, 2);
    const top = buildGanttView(graph, 1);
    const packageTask = mid.data.tasks.find((task) => task.id === 3)!;
    const blockMid = mid.data.tasks.find((task) => task.id === 2)!;
    expect(packageTask.start_date).toBe(isoFromToday(-20));
    expect(packageTask.duration).toBe(15);
    expect(packageTask.progress).toBeCloseTo((1 * 10 + 0.2 * 5) / 15, 6);
    expect(blockMid.start_date).toBe(isoFromToday(-20));
    expect(blockMid.duration).toBe(35);
    expect(mid.overdueIds).toContain(3);
    expect(mid.overdueIds).toContain(2);
    expect(mid.overdueIds).not.toContain(4); // детальная задача скрыта на среднем уровне
    expect(mid.overdueIds).not.toContain(5);
    const blockTop = top.data.tasks.find((task) => task.id === 2)!;
    expect(blockTop.type).toBe('project');
    expect(top.overdueIds).toContain(2);
    expect(top.overdueIds).not.toContain(1); // корневой проект не подсвечиваем
    expect(top.overdueLeafCount).toBe(1);
  });

  it('enforces the top-level limit of 12 blocks excluding the root', () => {
    expect(GANTT_TOP_LEVEL_LIMIT).toBe(12);
    const tasks = [
      {
        id: 1,
        text: 'Root',
        start_date: '2026-01-01',
        duration: 30,
        type: 'project' as const,
      },
      ...Array.from({ length: 12 }, (_, index) => ({
        id: index + 2,
        text: `Block ${index + 1}`,
        start_date: '2026-01-01',
        duration: 5,
        parent: 1,
      })),
    ];
    const atLimit = { tasks, links: [] };
    expect(countTopLevelTasks(atLimit)).toBe(12);
    expect(buildGanttView(atLimit, 1).topLevelOverLimit).toBe(false);
    const overLimit = {
      tasks: [
        ...tasks,
        {
          id: 100,
          text: 'Block 13',
          start_date: '2026-01-01',
          duration: 5,
          parent: 1,
        },
      ],
      links: [],
    };
    expect(countTopLevelTasks(overLimit)).toBe(13);
    expect(countTopLevelTasks(overLimit, 100)).toBe(12);
    expect(buildGanttView(overLimit, 1).topLevelOverLimit).toBe(true);
    // Явное назначение уровня 1 для вложенной задачи тоже учитывается в лимите.
    const nestedTop = {
      tasks: [
        ...tasks,
        {
          id: 101,
          text: 'Promoted',
          start_date: '2026-01-01',
          duration: 5,
          parent: 2,
          report_level: 1 as const,
        },
      ],
      links: [],
    };
    expect(countTopLevelTasks(nestedTop)).toBe(13);
    const levels = resolveReportLevels(nestedTop);
    expect(levels.levels.get('101')).toBe(1);
    expect(levels.levels.get('1')).toBe(0);
  });

  it('projects hidden tasks and links onto visible containers', () => {
    const graph = {
      tasks: [
        {
          id: 1,
          text: 'Root',
          start_date: '2026-01-01',
          duration: 20,
          type: 'project' as const,
        },
        {
          id: 2,
          text: 'Block A',
          start_date: '2026-01-01',
          duration: 10,
          parent: 1,
          type: 'project' as const,
        },
        {
          id: 3,
          text: 'Block B',
          start_date: '2026-01-11',
          duration: 10,
          parent: 1,
          type: 'project' as const,
        },
        {
          id: 4,
          text: 'Task A1',
          start_date: '2026-01-01',
          duration: 10,
          parent: 2,
          type: 'project' as const,
        },
        {
          id: 5,
          text: 'Sub A1',
          start_date: '2026-01-01',
          duration: 10,
          parent: 4,
        },
        {
          id: 6,
          text: 'Task B1',
          start_date: '2026-01-11',
          duration: 10,
          parent: 3,
          type: 'project' as const,
        },
        {
          id: 7,
          text: 'Sub B1',
          start_date: '2026-01-11',
          duration: 10,
          parent: 6,
        },
      ],
      links: [
        { id: 10, source: 5, target: 7, type: '0' },
        { id: 11, source: 4, target: 5, type: '0' },
      ],
    };
    const top = buildGanttView(graph, 1);
    expect(top.taskIds).toEqual([1, 2, 3]);
    expect(top.data.links).toHaveLength(1);
    expect(top.data.links[0].source).toBe(2);
    expect(top.data.links[0].target).toBe(3);
    const mid = buildGanttView(graph, 2);
    const taskA1 = mid.data.tasks.find((task) => task.id === 4)!;
    expect(taskA1.start_date).toBe('2026-01-01');
    expect(taskA1.duration).toBe(10);
    expect(taskA1.type).toBe('project');
    expect(mid.data.links.some((link) => link.source === 4 && link.target === 6)).toBe(true);
    expect(mid.data.links.some((link) => link.target === 5 || link.target === 7)).toBe(false);
  });

  it('computes critical path on the detailed graph and projects it to blocks', () => {
    const demo = createDemoGantt();
    const full = computeCriticalPath(demo, 26)!;
    const top = computeViewCriticalPath(demo, 1, 26)!;
    expect(top.steps[top.steps.length - 1].text).toBe(
      '5. Запуск серии и масштабирование',
    );
    expect(
      top.taskIds.every((id) =>
        [1, 2, 8, 15, 21, 26].includes(id as number),
      ),
    ).toBe(true);
    expect(top.steps.length).toBeLessThan(full.steps.length);
    expect(top.totalDays).toBeCloseTo(full.totalDays, 6);
    expect(top.requestedId).toBe(26);
    expect(top.targetId).toBe(full.targetId);
  });

  it('merges meeting edits from an aggregated view into the full plan safely', () => {
    const source = createDemoGantt();
    const mid = buildGanttView(source, 2);
    const edited = {
      tasks: mid.data.tasks.map((task) => {
        if (task.id === 5) {
          return {
            ...task,
            text: 'Согласование с банком (обновлено)',
            owner: 'Иванов',
            progress: 0.4,
            meeting_status: 'at_risk' as const,
            status_note: 'Ждём решения кредитного комитета',
            start_date: '2030-01-01',
          };
        }
        if (task.id === 2) {
          return { ...task, progress: 0.01, meeting_status: 'blocked' as const };
        }
        return task;
      }),
      links: [{ id: 'broken', source: 3, target: 5, type: '0' }],
    };
    const merged = mergeAggregatedEdits(source, edited);
    expect(merged.tasks).toHaveLength(source.tasks.length);
    const updated = merged.tasks.find((task) => task.id === 5)!;
    expect(updated.text).toBe('Согласование с банком (обновлено)');
    expect(updated.owner).toBe('Иванов');
    expect(updated.progress).toBeCloseTo(0.4, 6);
    expect(updated.meeting_status).toBe('at_risk');
    expect(updated.status_note).toBe('Ждём решения кредитного комитета');
    expect(updated.start_date).toBe('2026-03-16');
    const container = merged.tasks.find((task) => task.id === 2)!;
    expect(container.progress).toBeCloseTo(0.9, 6);
    expect(container.meeting_status).toBe('blocked');
    expect(merged.links).toEqual(source.links);
    // Скрытые подзадачи и прочие детали не пострадали.
    expect(merged.tasks.find((task) => task.id === 4)?.progress).toBe(1);
  });

  it('auto-shifts a sequential chain only forward when a predecessor moves later', () => {
    const tasks = [
      {
        id: 1,
        text: 'A',
        start_date: '2026-01-01',
        duration: 8, // окончание 09.01
      },
      { id: 2, text: 'B', start_date: '2026-01-06', duration: 3 },
      { id: 3, text: 'C', start_date: '2026-01-09', duration: 2 },
    ];
    const links = [
      { id: 1, source: 1, target: 2, type: '0' },
      { id: 2, source: 2, target: 3, type: '0' },
    ];
    const result = computeAutoShift({ tasks, links }, [1]);
    expect(result.shiftedIds).toEqual([2, 3]);
    expect(result.tasks.find((task) => task.id === 2)?.start_date).toBe(
      '2026-01-09',
    );
    expect(result.tasks.find((task) => task.id === 3)?.start_date).toBe(
      '2026-01-12',
    );
    expect(result.tasks.find((task) => task.id === 1)?.start_date).toBe(
      '2026-01-01',
    );
    expect(result.shifts.get('2')).toBe(3);
    expect(result.shifts.get('3')).toBe(3);
  });

  it('does not pull successors earlier and keeps enough slack', () => {
    const tasks = [
      { id: 1, text: 'A', start_date: '2026-01-01', duration: 2 },
      { id: 2, text: 'B', start_date: '2026-01-10', duration: 2 },
    ];
    const links = [{ id: 1, source: 1, target: 2, type: '0' }];
    // A ends 03.01, B starts 10.01 — запас достаточный.
    expect(computeAutoShift({ tasks, links }, [1]).shiftedIds).toEqual([]);
    // A ends 11.01 — B сдвигается только на необходимый минимум.
    const late = [
      { ...tasks[0], duration: 10 },
      tasks[1],
    ];
    const result = computeAutoShift({ tasks: late, links }, [1]);
    expect(result.shiftedIds).toEqual([2]);
    expect(result.tasks.find((task) => task.id === 2)?.start_date).toBe(
      '2026-01-11',
    );
  });

  it('shifts milestones and supports SS, FF and SF link types', () => {
    const milestone = computeAutoShift(
      {
        tasks: [
          { id: 1, text: 'A', start_date: '2026-01-01', duration: 5 },
          {
            id: 2,
            text: 'M',
            start_date: '2026-01-04',
            duration: 0,
            type: 'milestone' as const,
          },
        ],
        links: [{ id: 1, source: 1, target: 2, type: '0' }],
      },
      [1],
    );
    expect(milestone.tasks.find((task) => task.id === 2)?.start_date).toBe(
      '2026-01-06',
    );

    const ss = computeAutoShift(
      {
        tasks: [
          { id: 1, text: 'A', start_date: '2026-01-10', duration: 5 },
          { id: 2, text: 'B', start_date: '2026-01-05', duration: 2 },
        ],
        links: [{ id: 1, source: 1, target: 2, type: '1' }],
      },
      [1],
    );
    expect(ss.tasks.find((task) => task.id === 2)?.start_date).toBe(
      '2026-01-10',
    );

    const ff = computeAutoShift(
      {
        tasks: [
          { id: 1, text: 'A', start_date: '2026-01-05', duration: 5 },
          { id: 2, text: 'B', start_date: '2026-01-01', duration: 3 },
        ],
        links: [{ id: 1, source: 1, target: 2, type: '2' }],
      },
      [1],
    );
    expect(ff.tasks.find((task) => task.id === 2)?.start_date).toBe(
      '2026-01-07',
    );

    const sf = computeAutoShift(
      {
        tasks: [
          { id: 1, text: 'A', start_date: '2026-01-10', duration: 5 },
          { id: 2, text: 'B', start_date: '2026-01-01', duration: 3 },
        ],
        links: [{ id: 1, source: 1, target: 2, type: '3' }],
      },
      [1],
    );
    expect(sf.tasks.find((task) => task.id === 2)?.start_date).toBe(
      '2026-01-07',
    );
  });

  it('propagates changes through parent containers and ignores unrelated branches', () => {
    const data = {
      tasks: [
        {
          id: 1,
          text: 'Root',
          start_date: '2026-01-01',
          duration: 30,
          type: 'project' as const,
        },
        {
          id: 2,
          text: 'Block',
          start_date: '2026-01-01',
          duration: 10,
          parent: 1,
          type: 'project' as const,
        },
        { id: 3, text: 'Child', start_date: '2026-01-06', duration: 5, parent: 2 },
        { id: 4, text: 'After block', start_date: '2026-01-05', duration: 2 },
        { id: 5, text: 'Unrelated A', start_date: '2026-01-01', duration: 5 },
        { id: 6, text: 'Unrelated B', start_date: '2026-01-02', duration: 2 },
      ],
      links: [
        { id: 1, source: 2, target: 4, type: '0' },
        // Старое нарушение в другой ветке не должно исправляться само.
        { id: 2, source: 5, target: 6, type: '0' },
      ],
    };
    const result = computeAutoShift(data, [3]);
    // Ребёнок сдвинулся? Нет: Block end = 11.01, задача 4 начинается 05.01 → сдвиг на 6 дней.
    expect(result.shiftedIds).toEqual([4]);
    expect(result.tasks.find((task) => task.id === 4)?.start_date).toBe(
      '2026-01-11',
    );
    expect(result.tasks.find((task) => task.id === 6)?.start_date).toBe(
      '2026-01-02',
    );
  });

  it('does not loop on cyclic links', () => {
    const result = computeAutoShift({
      tasks: [
        { id: 1, text: 'A', start_date: '2026-01-01', duration: 5 },
        { id: 2, text: 'B', start_date: '2026-01-01', duration: 5 },
      ],
      links: [
        { id: 1, source: 1, target: 2, type: '0' },
        { id: 2, source: 2, target: 1, type: '0' },
      ],
    });
    expect(result.shiftedIds).toEqual([]);
  });

  it('shifts the whole chain by the same delta, keeping gaps and existing offsets', () => {
    // A перемещена вправо на 5 дней (была 01.01–06.01, стала 06.01–11.01).
    // B и C имеют разрывы и даже старое нарушение — они должны сдвинуться
    // ровно на +5, а не «схлопнуться» к концу предшественника.
    const data = {
      tasks: [
        { id: 1, text: 'A', start_date: '2026-01-06', duration: 5 },
        { id: 2, text: 'B', start_date: '2026-01-10', duration: 3 },
        { id: 3, text: 'C', start_date: '2026-01-20', duration: 2 },
        { id: 4, text: 'D', start_date: '2026-01-11', duration: 1 },
      ],
      links: [
        { id: 1, source: 1, target: 2, type: '0' },
        { id: 2, source: 2, target: 3, type: '0' },
        { id: 3, source: 2, target: 4, type: '0' },
      ],
    };
    const result = computeChainShift(data, [
      { id: 1, startDelta: 5, endDelta: 5 },
    ]);
    expect(result.shiftedIds).toEqual([2, 3, 4]);
    expect(result.tasks.find((task) => task.id === 2)?.start_date).toBe(
      '2026-01-15',
    );
    expect(result.tasks.find((task) => task.id === 3)?.start_date).toBe(
      '2026-01-25',
    );
    expect(result.tasks.find((task) => task.id === 4)?.start_date).toBe(
      '2026-01-16',
    );
    // A уже сдвинута пользователем и повторно не меняется.
    expect(result.tasks.find((task) => task.id === 1)?.start_date).toBe(
      '2026-01-06',
    );
  });

  it('uses the end-date delta when a predecessor duration grows', () => {
    // Старая длительность A — 5 дней, новая — 10 дней: окончание ушло на +5.
    const data = {
      tasks: [
        { id: 1, text: 'A', start_date: '2026-01-01', duration: 10 },
        { id: 2, text: 'B', start_date: '2026-01-10', duration: 3 },
        { id: 3, text: 'C', start_date: '2026-01-25', duration: 2 },
      ],
      links: [
        { id: 1, source: 1, target: 2, type: '0' },
        { id: 2, source: 2, target: 3, type: '0' },
      ],
    };
    const result = computeChainShift(data, [
      { id: 1, startDelta: 0, endDelta: 5 },
    ]);
    expect(result.tasks.find((task) => task.id === 2)?.start_date).toBe(
      '2026-01-15',
    );
    expect(result.tasks.find((task) => task.id === 3)?.start_date).toBe(
      '2026-01-30',
    );
  });

  it('shifts a diamond dependency once and picks the largest positive delta', () => {
    const data = {
      tasks: [
        { id: 1, text: 'A', start_date: '2026-01-06', duration: 2 },
        { id: 2, text: 'B', start_date: '2026-01-06', duration: 2 },
        { id: 3, text: 'C', start_date: '2026-01-20', duration: 2 },
        { id: 4, text: 'D', start_date: '2026-01-20', duration: 2 },
        { id: 5, text: 'E', start_date: '2026-01-25', duration: 2 },
      ],
      links: [
        { id: 1, source: 1, target: 3, type: '0' },
        { id: 2, source: 2, target: 4, type: '0' },
        { id: 3, source: 3, target: 5, type: '0' },
        { id: 4, source: 4, target: 5, type: '0' },
      ],
    };
    const result = computeChainShift(data, [
      { id: 1, startDelta: 5, endDelta: 5 },
      { id: 2, startDelta: 2, endDelta: 2 },
    ]);
    expect(result.tasks.find((task) => task.id === 3)?.start_date).toBe(
      '2026-01-25',
    );
    expect(result.tasks.find((task) => task.id === 4)?.start_date).toBe(
      '2026-01-22',
    );
    // E сдвигается на 5, а не на 5 + 2.
    expect(result.tasks.find((task) => task.id === 5)?.start_date).toBe(
      '2026-01-30',
    );
  });

  it('ignores leftward movement and shifts chains through containers', () => {
    const left = computeChainShift(
      {
        tasks: [
          { id: 1, text: 'A', start_date: '2026-01-01', duration: 5 },
          { id: 2, text: 'B', start_date: '2026-01-10', duration: 2 },
        ],
        links: [{ id: 1, source: 1, target: 2, type: '0' }],
      },
      [{ id: 1, startDelta: -3, endDelta: -3 }],
    );
    expect(left.shiftedIds).toEqual([]);

    const container = computeChainShift(
      {
        tasks: [
          {
            id: 1,
            text: 'Root',
            start_date: '2026-01-01',
            duration: 30,
            type: 'project' as const,
          },
          {
            id: 2,
            text: 'Block',
            start_date: '2026-01-06',
            duration: 10,
            parent: 1,
            type: 'project' as const,
          },
          { id: 3, text: 'Child', start_date: '2026-01-06', duration: 5, parent: 2 },
          { id: 4, text: 'Other child', start_date: '2026-01-12', duration: 4, parent: 2 },
          { id: 5, text: 'After', start_date: '2026-01-20', duration: 2 },
        ],
        links: [{ id: 1, source: 2, target: 5, type: '0' }],
      },
      [{ id: 2, startDelta: 4, endDelta: 4 }],
    );
    expect(container.tasks.find((task) => task.id === 5)?.start_date).toBe(
      '2026-01-24',
    );
  });
});
