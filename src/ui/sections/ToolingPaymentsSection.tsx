import { useState } from 'react';
import type { CapexItem } from '../../types';
import { InputGrid, type GridColumn, type GridRow } from '../InputGrid';
import { yearsOf } from '../utils';
import { CapexPaymentsGrid } from './CapexPaymentsGrid';
import { SectionShell, type SectionProps } from './common';

const money = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 });

export function ToolingPaymentsSection({ project, update }: SectionProps) {
  const years = yearsOf(project);
  const items = project.tooling_assets ?? [];
  const [selectedId, setSelectedId] = useState(items[0]?.id ?? '');
  const selected = items.find((item) => item.id === selectedId);

  const contingencyRate = project.contingency.capex_pct / 100;
  const annualDepreciation = (amount: number, life: number) =>
    life > 0 ? (amount * (1 + contingencyRate)) / life : 0;

  const rows: GridRow[] = items.map((item) => ({
    id: item.id,
    __selected: item.id === selectedId ? 1 : 0,
    asset: item.asset,
    year: item.year,
    commissioning_year: item.commissioning_year ?? item.year,
    amount: item.amount,
    life: item.life,
    depreciation_year: annualDepreciation(item.amount, item.life),
    __duplicate: '',
    __delete: '',
  }));

  const columns: GridColumn[] = [
    { field: '__select', header: '', width: 48, minWidth: 40 },
    { field: 'asset', header: 'Оснастка', editable: true, width: 200 },
    {
      field: 'year',
      header: 'Год',
      editable: true,
      numeric: true,
      width: 90,
      groupDigits: false,
    },
    {
      field: 'commissioning_year',
      header: 'Ввод в экспл.',
      editable: true,
      numeric: true,
      width: 120,
      groupDigits: false,
    },
    {
      field: 'amount',
      header: 'Стоимость',
      editable: true,
      numeric: true,
      width: 140,
    },
    {
      field: 'life',
      header: 'Срок, лет',
      editable: true,
      numeric: true,
      width: 100,
      groupDigits: false,
    },
    {
      field: 'depreciation_year',
      header: 'Амортизация/год',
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

      if (field === 'asset') item.asset = String(value);
      else if (field === 'year') item.year = Number(value);
      else if (field === 'commissioning_year') {
        item.commissioning_year = Number(value);
      } else if (field === 'amount') item.amount = Number(value);
      else if (field === 'life') item.life = Number(value);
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
          life: 5,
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
  const totalAssets = items.reduce((sum, item) => sum + item.amount, 0);
  const totalDepreciation = items.reduce(
    (sum, item) => sum + annualDepreciation(item.amount, item.life),
    0,
  );

  return (
    <SectionShell
      title="Оснастка"
      hint="Оснастка вынесена из CAPEX: здесь ведутся её стоимость, срок, ввод в эксплуатацию и платежи по годам."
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
          height={260}
        />
      ) : (
        <p className="muted small">
          Пока нет оснастки. Добавьте строку и заполните стоимость и срок.
        </p>
      )}

      <p className="muted small">
        Итого стоимость оснастки: {money.format(totalAssets)} · амортизация в
        год: {money.format(totalDepreciation)} · платежи по графику:{' '}
        {money.format(totalPayments)}.
      </p>

      <h4 className="subhead">Платежи по оснастке по годам</h4>
      {items.length > 0 ? (
        <>
          <CapexPaymentsGrid
            project={project}
            update={update}
            items={items}
            assetHeader="Оснастка"
            storeKey="tooling_assets"
          />
          <p className="muted small">
            График платежей заменяет разовый платёж года затрат: если хотя бы
            одна ячейка заполнена, в денежный поток идут указанные суммы.
            Пустой график — платёж относится на год актива. «Сумма актива» —
            полная стоимость для амортизации.
          </p>
        </>
      ) : (
        <p className="muted small">
          Добавьте оснастку, чтобы задать график платежей.
        </p>
      )}
    </SectionShell>
  );
}
