import { useState } from 'react';
import { InputGrid, type GridColumn, type GridRow } from '../InputGrid';
import { yearsOf } from '../utils';
import { SectionShell, type SectionProps } from './common';

export function MachineHoursSection({ project, update }: SectionProps) {
  const years = yearsOf(project);
  const items = project.machine_hours ?? [];
  const [selectedId, setSelectedId] = useState(items[0]?.id ?? '');
  const selected = items.find((item) => item.id === selectedId);

  const rows: GridRow[] = items.map((item) => {
    const row: GridRow = {
      id: item.id,
      __selected: item.id === selectedId ? 1 : 0,
      equipment: item.equipment,
      __duplicate: '',
      __delete: '',
    };
    years.forEach((year, index) => {
      row[`h${year}`] = item.hours[index] ?? 0;
    });
    return row;
  });

  const columns: GridColumn[] = [
    { field: '__select', header: '', width: 48, minWidth: 40 },
    { field: 'equipment', header: 'Оборудование', editable: true, width: 220 },
    ...years.map((year) => ({
      field: `h${year}`,
      header: String(year),
      editable: true,
      numeric: true,
      width: 100,
    })),
    { field: '__duplicate', header: '', width: 60, minWidth: 40 },
    { field: '__delete', header: '', width: 60, minWidth: 40 },
  ];

  const onChange = (id: string, field: string, value: unknown) => {
    update((p) => {
      const item = (p.machine_hours ?? []).find((row) => row.id === id);
      if (!item) return;

      if (field === 'equipment') {
        item.equipment = String(value);
      } else if (field.startsWith('h')) {
        const index = Number(field.slice(1)) - p.project.start_year;
        if (index >= 0 && index < years.length) {
          item.hours[index] = Number(value);
        }
      }
    });
  };

  const nextId = () => {
    const numbers = items
      .map((item) => /^MH(\d+)$/.exec(item.id)?.[1])
      .filter((value): value is string => Boolean(value))
      .map(Number);
    const max = numbers.length > 0 ? Math.max(...numbers) : items.length;
    return `MH${max + 1}`;
  };

  const addItem = () => {
    const id = nextId();
    update((p) => {
      const list = p.machine_hours ?? [];
      p.machine_hours = [
        ...list,
        {
          id,
          equipment: `Оборудование ${list.length + 1}`,
          hours: years.map(() => 0),
        },
      ];
    });
    setSelectedId(id);
  };

  const duplicateItem = (id: string) => {
    const source = items.find((item) => item.id === id);
    if (!source) return;

    const newId = nextId();
    update((p) => {
      p.machine_hours = [
        ...(p.machine_hours ?? []),
        {
          ...structuredClone(source),
          id: newId,
          equipment: `${source.equipment} (копия)`,
        },
      ];
    });
    setSelectedId(newId);
  };

  const deleteItem = (id: string) => {
    if (!items.some((item) => item.id === id)) return;

    update((p) => {
      p.machine_hours = (p.machine_hours ?? []).filter(
        (item) => item.id !== id,
      );
    });
    setSelectedId('');
  };

  const onClick = (id: string, field: string) => {
    if (field === '__select') setSelectedId(id);
    else if (field === '__duplicate') duplicateItem(id);
    else if (field === '__delete') deleteItem(id);
  };

  return (
    <SectionShell
      title="Машино-часы"
      hint="Часы работы оборудования по годам. Используются в драйвере per_machine_hour производственных накладных, когда техпроцесс не участвует в расчёте."
    >
      <div className="toolbar">
        <button onClick={addItem}>Добавить оборудование</button>
        <button
          onClick={() => duplicateItem(selectedId)}
          disabled={!selected}
        >
          Дублировать выбранное
        </button>
        <button onClick={() => deleteItem(selectedId)} disabled={!selected}>
          Удалить выбранное
        </button>
      </div>

      <InputGrid
        rows={rows}
        columns={columns}
        onCellChange={onChange}
        onCellClicked={onClick}
        height={260}
      />

      <p className="muted small">
        Если включён расчёт по техпроцессу, машино-часы берутся из него, а эта
        таблица не используется. Стоимость машино-часа задаётся в статье
        накладных с драйвером <code>per_machine_hour</code>.
      </p>

      {items.length === 0 && (
        <p className="muted small">
          Пока нет оборудования. Добавьте строку и заполните часы по годам.
        </p>
      )}
    </SectionShell>
  );
}
