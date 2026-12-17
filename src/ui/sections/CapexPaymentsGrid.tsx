import type { CapexItem, SampleProject } from '../../types';
import { capexGroupLabel } from '../../capexDistribution';
import { InputGrid, type GridColumn, type GridRow } from '../InputGrid';
import { yearsOf } from '../utils';

interface Props {
  project: SampleProject;
  update: (fn: (p: SampleProject) => void) => void;
  items: CapexItem[];
  showGroup?: boolean;
  assetHeader?: string;
}

export function CapexPaymentsGrid({
  project,
  update,
  items,
  showGroup = false,
  assetHeader = 'Актив',
}: Props) {
  const years = yearsOf(project);

  const rows: GridRow[] = items.map((c) => {
    const row: GridRow = {
      id: c.id,
      asset: c.asset,
      group: capexGroupLabel(c.group),
      amount: c.amount,
      payments_total: years.reduce(
        (sum, year) => sum + (c.payments?.[String(year)] ?? 0),
        0,
      ),
    };
    years.forEach((year) => {
      row[`p${year}`] = c.payments?.[String(year)] ?? 0;
    });
    return row;
  });

  const columns: GridColumn[] = [
    { field: 'asset', header: assetHeader, width: 190 },
    ...(showGroup
      ? [{ field: 'group', header: 'Группа', width: 120 }]
      : []),
    ...years.map((year) => ({
      field: `p${year}`,
      header: String(year),
      editable: true,
      numeric: true,
      width: 100,
    })),
    {
      field: 'payments_total',
      header: 'Итого платежей',
      numeric: true,
      width: 140,
    },
    { field: 'amount', header: 'Сумма актива', numeric: true, width: 130 },
  ];

  const onChange = (id: string, field: string, value: unknown) => {
    if (!field.startsWith('p')) return;
    const year = field.slice(1);

    update((p) => {
      const item = p.capex.find((c) => c.id === id);
      if (!item) return;

      const payments = { ...(item.payments ?? {}) };
      const amount = Number(value);
      if (amount === 0) delete payments[year];
      else payments[year] = amount;
      item.payments = payments;
    });
  };

  return (
    <InputGrid
      rows={rows}
      columns={columns}
      onCellChange={onChange}
      autoHeight
    />
  );
}
