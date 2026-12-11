import { useState } from 'react';
import type { Product } from '../../types';
import { InputGrid, type GridColumn, type GridRow } from '../InputGrid';
import { FieldList, ReadOnlyTable, SectionShell, type SectionProps } from './common';
import { fmt, yearsOf } from '../utils';

export function ProductsSection({ project, update, result }: SectionProps) {
  const [selectedId, setSelectedId] = useState(project.products[0]?.id ?? '');
  const [metricYear, setMetricYear] = useState(project.project.start_year);
  const [error, setError] = useState<string | null>(null);

  const years = yearsOf(project);
  const selected =
    project.products.find((p) => p.id === selectedId) ?? project.products[0];

  const metricYearData = result?.productMetrics.find((m) => m.year === metricYear);
  const selectedMetric = metricYearData?.products.find(
    (p) => p.productId === selected?.id,
  );

  const warnings = (p: Product): string => {
    const list: string[] = [];
    if ((project.bom[p.id] ?? []).length === 0) list.push('нет БОМ');
    if (!(project.routing ?? []).some((r) => r.product === p.id)) {
      list.push('нет техпроцесса');
    }
    if (
      p.launch_year != null &&
      p.end_year != null &&
      p.launch_year > p.end_year
    ) {
      list.push('запуск > снятия');
    }
    if (
      p.volume_good.some(
        (v, i) => v > (p.capacity[i] ?? Number.POSITIVE_INFINITY),
      )
    ) {
      list.push('объём > мощности');
    }
    if ((p.status ?? 'active') === 'archived') list.push('архив');
    return list.join('; ');
  };

  const rows: GridRow[] = project.products.map((p) => ({
    id: p.id,
    __selected: selected?.id === p.id ? 1 : 0,
    code: p.id,
    name: p.name,
    customer: p.customer ?? '',
    part_number: p.part_number ?? '',
    group: p.product_group ?? '',
    uom: p.uom,
    status: p.status ?? 'active',
    lifecycle: p.lifecycle_stage ?? 'mature',
    launch: p.launch_year ?? project.project.start_year,
    end: p.end_year ?? project.project.end_year,
    line: p.production_line ?? '',
    is_new: p.is_new ? 'Да' : 'Нет',
    warnings: warnings(p),
    __duplicate: '',
    __delete: '',
  }));

  const columns: GridColumn[] = [
    { field: '__select', header: '', width: 48, minWidth: 40 },
    { field: 'code', header: 'Код', width: 70, minWidth: 50 },
    { field: 'name', header: 'Название', editable: true, width: 150 },
    { field: 'customer', header: 'Заказчик', editable: true, width: 145 },
    { field: 'part_number', header: 'Номер детали', editable: true, width: 135 },
    { field: 'group', header: 'Группа', editable: true, width: 100 },
    { field: 'uom', header: 'UoM', editable: true, width: 70 },
    {
      field: 'status',
      header: 'Статус',
      editable: true,
      options: ['active', 'planned', 'archived'],
      width: 90,
    },
    {
      field: 'is_new',
      header: 'Новый',
      editable: true,
      options: ['Да', 'Нет'],
      width: 75,
    },
    { field: '__duplicate', header: '', width: 60, minWidth: 40 },
    { field: '__delete', header: '', width: 60, minWidth: 40 },
    { field: 'warnings', header: 'Проверки', width: 165 },
  ];

  const onChange = (id: string, field: string, value: unknown) => {
    update((p) => {
      const product = p.products.find((x) => x.id === id);
      if (!product) return;

      if (field === 'name') product.name = String(value);
      else if (field === 'customer') product.customer = String(value);
      else if (field === 'part_number') product.part_number = String(value);
      else if (field === 'group') product.product_group = String(value);
      else if (field === 'uom') product.uom = String(value);
      else if (field === 'status') {
        product.status = String(value) as Product['status'];
      } else if (field === 'lifecycle') {
        product.lifecycle_stage = String(value) as Product['lifecycle_stage'];
      } else if (field === 'launch') product.launch_year = Number(value);
      else if (field === 'end') product.end_year = Number(value);
      else if (field === 'line') product.production_line = String(value);
      else if (field === 'is_new') product.is_new = String(value) === 'Да';
    });
  };

  const addProduct = () => {
    const numbers = project.products
      .map((p) => Number(p.id.replace(/\D/g, '')))
      .filter((n) => Number.isFinite(n));
    const next = (numbers.length ? Math.max(...numbers) : 0) + 1;
    const id = `P${next}`;

    update((p) => {
      p.products.push({
        id,
        name: `Продукт ${next}`,
        uom: 'pcs',
        base_price: 0,
        price_index: 'CPI',
        price_rule: {
          index_indicator: 'CPI',
          fx_currency: 'RUB',
          inflatable_share_pct: 100,
          fx_share_pct: 0,
          discount_base_pct: 100,
          discounts: years.map(() => 0),
        },
        capacity: years.map(() => 0),
        volume_good: years.map(() => 0),
        probability_factor_pct: years.map(() => 100),
        ramp_up_pct: years.map(() => 100),
        product_group: 'Новая группа',
        customer: '',
        part_number: '',
        status: 'planned',
        lifecycle_stage: 'R&D',
        launch_year: p.project.start_year,
        end_year: p.project.end_year,
        production_line: '',
        is_new: true,
        notes: '',
      });
      p.bom[id] = [];
    });

    setSelectedId(id);
    setError(null);
  };

  const duplicateProduct = (sourceId?: string) => {
    const source = project.products.find((p) => p.id === sourceId) ?? selected;
    if (!source) return;

    const numbers = project.products
      .map((p) => Number(p.id.replace(/\D/g, '')))
      .filter((n) => Number.isFinite(n));
    const next = (numbers.length ? Math.max(...numbers) : 0) + 1;
    const id = `P${next}`;

    const clone: Product = structuredClone(source);
    clone.id = id;
    clone.name = `${source.name} (копия)`;
    clone.capacity = source.capacity.map(() => 0);
    clone.volume_good = source.volume_good.map(() => 0);
    clone.status = 'planned';
    clone.is_new = true;

    update((p) => {
      p.products.push(clone);
      p.bom[id] = structuredClone(p.bom[source.id] ?? []);

      const sourceRouting = (p.routing ?? []).filter(
        (r) => r.product === source.id,
      );
      p.routing = [
        ...(p.routing ?? []),
        ...sourceRouting.map((r) => ({ ...r, product: id })),
      ];
    });

    setSelectedId(id);
    setError(null);
  };

  const archiveProduct = () => {
    if (!selected) return;
    update((p) => {
      const product = p.products.find((x) => x.id === selected.id);
      if (product) product.status = 'archived';
    });
  };

  const deleteProduct = (id: string) => {
    const product = project.products.find((p) => p.id === id);
    if (!product) return;

    const hasBom = (project.bom[id] ?? []).length > 0;
    const hasRouting = (project.routing ?? []).some((r) => r.product === id);
    if (hasBom || hasRouting) {
      setError(
        `Нельзя удалить ${id}: есть БОМ или техпроцесс. Используйте архивирование.`,
      );
      return;
    }

    update((p) => {
      p.products = p.products.filter((x) => x.id !== id);
      delete p.bom[id];
    });

    setSelectedId(project.products.find((p) => p.id !== id)?.id ?? '');
    setError(null);
  };

  const onClick = (id: string, field: string) => {
    if (field === '__select') setSelectedId(id);
    else if (field === '__duplicate') duplicateProduct(id);
    else if (field === '__delete') deleteProduct(id);
  };

  const metricRows = metricYearData
    ? metricYearData.products.map((m) => [
        m.productId,
        m.productName,
        m.volume,
        m.price,
        m.revenue,
        m.materialCostPerUnit,
        m.materialMarginPerUnit,
        `${fmt(m.materialMarginPct)}%`,
        `${fmt(m.revenueSharePct)}%`,
        m.laborHoursPerUnit,
        m.machineHoursPerUnit,
      ])
    : [];

  return (
    <SectionShell
      title="Продукты"
      hint="Отметьте строку чекбоксом, затем примените «Дублировать выбранный» или «Архивировать». Дублировать и удалять можно и иконками в строке."
    >
      <div className="toolbar">
        <button onClick={addProduct}>Добавить</button>
        <button onClick={() => duplicateProduct(selected?.id)} disabled={!selected}>
          Дублировать выбранный
        </button>
        <button onClick={archiveProduct} disabled={!selected}>
          Архивировать
        </button>
        {error && <span className="error-text">{error}</span>}
      </div>

      <InputGrid
        rows={rows}
        columns={columns}
        onCellChange={onChange}
        onCellClicked={onClick}
        height={340}
      />

      <h4 className="subhead">Product 360</h4>
      <div className="toolbar">
        <label className="inline-field">
          Год:
          <select
            value={metricYear}
            onChange={(e) => setMetricYear(Number(e.target.value))}
          >
            {(result?.years ?? years).map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </label>
        {result && (
          <span className="muted small">
            Метрики по сценарию: {result.scenarioName}
          </span>
        )}
      </div>

      {selectedMetric && (
        <FieldList
          items={[
            { label: 'Объём', value: fmt(selectedMetric.volume) },
            { label: 'Цена', value: fmt(selectedMetric.price) },
            { label: 'Выручка', value: fmt(selectedMetric.revenue) },
            {
              label: 'Материалы/ед.',
              value: fmt(selectedMetric.materialCostPerUnit),
            },
            {
              label: 'Маржа/ед.',
              value: fmt(selectedMetric.materialMarginPerUnit),
            },
            {
              label: 'Маржа, %',
              value: `${fmt(selectedMetric.materialMarginPct)}%`,
            },
            {
              label: 'Доля выручки',
              value: `${fmt(selectedMetric.revenueSharePct)}%`,
            },
            {
              label: 'Нормо-часы/ед.',
              value: fmt(selectedMetric.laborHoursPerUnit),
            },
            {
              label: 'Маш.-часы/ед.',
              value: fmt(selectedMetric.machineHoursPerUnit),
            },
          ]}
        />
      )}

      {metricYearData ? (
        <ReadOnlyTable
          headers={[
            'Код',
            'Продукт',
            'Объём',
            'Цена',
            'Выручка',
            'Материалы/ед.',
            'Маржа/ед.',
            'Маржа, %',
            'Доля выручки',
            'Нормо-часы/ед.',
            'Маш.-часы/ед.',
          ]}
          rows={metricRows}
        />
      ) : (
        <p className="muted">Нет данных за выбранный год.</p>
      )}
    </SectionShell>
  );
}
