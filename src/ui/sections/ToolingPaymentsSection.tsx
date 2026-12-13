import { useState } from 'react';
import { InputGrid, type GridColumn, type GridRow } from '../InputGrid';
import { yearsOf } from '../utils';
import { SectionShell, type SectionProps } from './common';

const money = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 });

export function ToolingPaymentsSection({ project, update }: SectionProps) {
  const years = yearsOf(project);
  const items = project.tooling_assets ?? [];
  const [selectedId, setSelectedId] = useState(items[0]?.id ?? '');
  const selected = items.find((item) => item.id === selectedId);

  const rows: GridRow[] = items.map((item) => {
    const row: GridRow = {
      id: item.id,
      __selected: item.id === selectedId ? 1 : 0,
      asset: item.asset,
      payments_total: years.reduce(
        (sum, year) => sum + (item.payments?.[String(year)] ?? 0),
        0,
      ),
      __duplicate: '',
      __delete: '',
    };
    years.forEach((year) => {
      row[`p${year}`] = item.payments?.[String(year)] ?? 0;
    });
    return row;
  });

  const columns: GridColumn[] = [
    { field: '__select', header: '', width: 48, minWidth: 40 },
    { field: 'asset', header: 'Оснастка', editable: true, width: 220 },
    ...years.map((year) => ({
      field: `p${year}`,
      header: String(year),
      editable: true,
      numeric: true,
      width: 110,
    })),
    {
      field: 'payments_total',
      header: 'Итого платежей',
      numeric: true,
      width: 150,
    },
    { field: '__duplicate', header: '', width: 60, minWidth: 40 },
    { field: '__delete', header: '', width: 60, minWidth: 40 },
  ];

  const onChange = (id: string, field: string, value: unknown) => {
    update((p) => {
      const item = (p.tooling_assets ?? []).find((row) => row.id === id);
      if (!item) return;

      if (field === 'asset') {
        item.asset = String(value);
        return;
      }
      if (!field.startsWith('p')) return;

      const year = field.slice(1);
      const payments = { ...(item.payments ?? {}) };
      const amount = Number(value);
      if (amount === 0) delete payments[year];
      else payments[year] = amount;
      item.payments = payments;
      item.amount = Object.values(payments).reduce(
        (sum, payment) => sum + payment,
        0,
      );
    });
  };

  const nextId = () => {
    const numbers = items
      .map((item) => /^T(\d+)$/.exec(item.id)?.[1])
      .filter((value): value is string => Boolean(value))
      .map(Number);
    const max = numbers.length > 0 ? Math.max(...numbers) : items.length;
    return `T${max + 1}`;
  };

  const addItem = () => {
    const id = nextId();
    const year = project.project.start_year;
    update((p) => {
      const list = p.tooling_assets ?? [];
      p.tooling_assets = [
        ...list,
        {
          id,
          asset: `Оснастка ${list.length + 1}`,
          group: 'tooling',
          year,
          amount: 0,
          life: 1,
          commissioning_year: year,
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
      p.tooling_assets = [
        ...(p.tooling_assets ?? []),
        {
          ...structuredClone(source),
          id: newId,
          asset: `${source.asset} (копия)`,
        },
      ];
    });
    setSelectedId(newId);
  };

  const deleteItem = (id: string) => {
    if (!items.some((item) => item.id === id)) return;

    update((p) => {
      p.tooling_assets = (p.tooling_assets ?? []).filter(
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

  const totalPayments = items.reduce(
    (sum, item) =>
      sum +
      years.reduce(
        (inner, year) => inner + (item.payments?.[String(year)] ?? 0),
        0,
      ),
    0,
  );

  return (
    <SectionShell
      title="Оснастка"
      hint="Оснастка продаётся заказчику после ввода в эксплуатацию и не амортизируется. Здесь ведутся только платежи по годам."
    >
      <div className="toolbar">
        <button onClick={addItem}>Добавить оснастку</button>
        <button
          onClick={() => duplicateItem(selectedId)}
          disabled={!selected}
        >
          Дублировать выбранную
        </button>
        <button onClick={() => deleteItem(selectedId)} disabled={!selected}>
          Удалить выбранную
        </button>
      </div>

      {items.length > 0 ? (
        <InputGrid
          rows={rows}
          columns={columns}
          onCellChange={onChange}
          onCellClicked={onClick}
          height={280}
        />
      ) : (
        <p className="muted small">
          Пока нет оснастки. Добавьте строку и заполните платежи по годам.
        </p>
      )}

      <p className="muted small">
        Итого платежей по оснастке: {money.format(totalPayments)}. Амортизация
        по оснастке не начисляется. Выручка от продажи оснастки учитывается в
        разделе «Оснастка и НИОКР».
      </p>
      <p className="muted small">
        Если график платежей пуст, строка не создаёт денежный поток. Платежи
        уменьшают CFI в соответствующих годах.
      </p>
    </SectionShell>
  );
}
