import { useState } from 'react';
import type { Product } from '../../types';
import { InputGrid, type GridColumn, type GridRow } from '../InputGrid';
import { SectionShell, type SectionProps } from './common';
import { yearsOf } from '../utils';

function productWarnings(
  project: SectionProps['project'],
  product: Product,
): string[] {
  const list: string[] = [];
  if ((project.bom[product.id] ?? []).length === 0) list.push('нет БОМ');
  if (!(project.routing ?? []).some((r) => r.product === product.id)) {
    list.push('нет техпроцесса');
  }
  if (
    product.launch_year != null &&
    product.end_year != null &&
    product.launch_year > product.end_year
  ) {
    list.push('запуск > снятия');
  }
  if (
    product.volume_good.some(
      (value, index) =>
        value > (product.capacity[index] ?? Number.POSITIVE_INFINITY),
    )
  ) {
    list.push('объём > мощности');
  }
  if ((product.status ?? 'active') === 'archived') list.push('архив');
  return list;
}

function nextProductNumber(products: Product[]): number {
  const numbers = products
    .map((product) => Number(product.id.replace(/\D/g, '')))
    .filter((value) => Number.isFinite(value));
  return numbers.length > 0 ? Math.max(...numbers) : 0;
}

export function ProductsSection({ project, update }: SectionProps) {
  const years = yearsOf(project);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(
    () => new Set(project.products[0] ? [project.products[0].id] : []),
  );
  const [error, setError] = useState<string | null>(null);

  const warningsById = new Map(
    project.products.map((product) => [
      product.id,
      productWarnings(project, product),
    ]),
  );

  const selectedCount = selectedIds.size;

  const rows: GridRow[] = project.products.map((p) => ({
    id: p.id,
    __selected: selectedIds.has(p.id) ? 1 : 0,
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
    warnings: (warningsById.get(p.id) ?? []).join('; '),
  }));

  const columns: GridColumn[] = [
    {
      field: '__select',
      header: '',
      width: 48,
      minWidth: 40,
      pinned: 'left',
      selectAll: true,
    },
    {
      field: 'code',
      header: 'Код',
      width: 75,
      minWidth: 50,
      sortable: true,
      filter: true,
    },
    {
      field: 'name',
      header: 'Название',
      editable: true,
      width: 170,
      sortable: true,
      filter: true,
    },
    {
      field: 'customer',
      header: 'Заказчик',
      editable: true,
      width: 160,
      sortable: true,
      filter: true,
    },
    {
      field: 'part_number',
      header: 'Номер детали',
      editable: true,
      width: 145,
      sortable: true,
      filter: true,
    },
    {
      field: 'group',
      header: 'Группа',
      editable: true,
      width: 120,
      sortable: true,
      filter: true,
    },
    {
      field: 'uom',
      header: 'UoM',
      editable: true,
      width: 80,
      sortable: true,
      filter: true,
    },
    {
      field: 'status',
      header: 'Статус',
      editable: true,
      options: ['active', 'planned', 'archived'],
      width: 108,
      sortable: true,
      filter: true,
    },
    {
      field: 'is_new',
      header: 'Новый',
      editable: true,
      options: ['Да', 'Нет'],
      width: 92,
      sortable: true,
      filter: true,
    },
    {
      field: 'warnings',
      header: 'Проверки',
      width: 125,
      sortable: true,
      filter: true,
      cellClass: 'capex-status-cell',
      renderCell: (_value, data) => {
        const text = String(data.warnings ?? '').trim();
        if (!text) {
          return (
            <span
              className="capex-status-check"
              title="Проверки пройдены"
              aria-label="Проверки пройдены"
            >
              <svg
                width="15"
                height="15"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.6"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M5 12.5l4.5 4.5L19 7" />
              </svg>
            </span>
          );
        }
        return (
          <span
            className="products-warning-icon"
            title={text}
            aria-label={`Есть замечания: ${text}`}
          >
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />
              <path d="M12 9v4" />
              <path d="M12 17h.01" />
            </svg>
          </span>
        );
      },
    },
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
    const id = `P${nextProductNumber(project.products) + 1}`;

    update((p) => {
      p.products.push({
        id,
        name: `Продукт ${id.slice(1)}`,
        uom: 'pcs',
        base_price: 0,
        price_index: 'CPI',
        price_rule: {
          index_indicator: 'CPI',
          price_currency: p.project.currency,
          fx_currency: p.project.currency,
          inflatable_amount: 0,
          fx_amount: 0,
          discount_base_amount: 0,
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

    setSelectedIds(new Set([id]));
    setError(null);
  };

  const duplicateSelected = () => {
    if (selectedIds.size === 0) return;
    const sources = project.products.filter((product) =>
      selectedIds.has(product.id),
    );
    if (sources.length === 0) return;

    const existingIds = new Set(project.products.map((product) => product.id));
    let nextNumber = nextProductNumber(project.products);
    const additions = sources.map((source) => {
      let id = '';
      do {
        nextNumber += 1;
        id = `P${nextNumber}`;
      } while (existingIds.has(id));
      existingIds.add(id);
      const clone: Product = structuredClone(source);
      clone.id = id;
      clone.name = `${source.name} (копия)`;
      clone.capacity = source.capacity.map(() => 0);
      clone.volume_good = source.volume_good.map(() => 0);
      clone.status = 'planned';
      clone.is_new = true;
      return { source, clone };
    });

    update((p) => {
      additions.forEach(({ source, clone }) => {
        p.products.push(clone);
        p.bom[clone.id] = structuredClone(p.bom[source.id] ?? []);
        const sourceRouting = (p.routing ?? []).filter(
          (route) => route.product === source.id,
        );
        p.routing = [
          ...(p.routing ?? []),
          ...sourceRouting.map((route) => ({ ...route, product: clone.id })),
        ];
      });
    });

    setSelectedIds(new Set(additions.map(({ clone }) => clone.id)));
    setError(null);
  };

  const archiveSelected = () => {
    if (selectedIds.size === 0) return;
    update((p) => {
      p.products.forEach((product) => {
        if (selectedIds.has(product.id)) product.status = 'archived';
      });
    });
    setError(null);
  };

  const deleteSelected = () => {
    if (selectedIds.size === 0) return;
    const idsToDelete = [...selectedIds];
    const blocked = idsToDelete.filter((id) => {
      const hasBom = (project.bom[id] ?? []).length > 0;
      const hasRouting = (project.routing ?? []).some(
        (route) => route.product === id,
      );
      return hasBom || hasRouting;
    });
    if (blocked.length > 0) {
      setError(
        `Нельзя удалить ${blocked.join(
          ', ',
        )}: есть БОМ или техпроцесс. Используйте архивирование.`,
      );
      return;
    }

    update((p) => {
      p.products = p.products.filter(
        (product) => !selectedIds.has(product.id),
      );
      idsToDelete.forEach((id) => {
        delete p.bom[id];
      });
    });
    setSelectedIds(new Set());
    setError(null);
  };

  const onClick = (id: string, field: string) => {
    if (field === '__select') {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      });
    }
  };

  const selectionWord =
    selectedCount === 0
      ? 'выбранные'
      : selectedCount === 1
        ? 'выбранный'
        : `выбранные (${selectedCount})`;

  const productsWithWarnings = project.products
    .map((product) => ({
      product,
      warnings: warningsById.get(product.id) ?? [],
    }))
    .filter(({ warnings }) => warnings.length > 0);

  return (
    <SectionShell
      title="Продукты"
      action={
        <div className="toolbar capex-toolbar">
          <button
            type="button"
            className="icon-tool-btn"
            onClick={addProduct}
            title="Добавить продукт"
            aria-label="Добавить продукт"
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M12 5v14M5 12h14" />
            </svg>
          </button>
          <button
            type="button"
            className="icon-tool-btn"
            onClick={duplicateSelected}
            disabled={selectedCount === 0}
            title={`Дублировать ${selectionWord}`}
            aria-label={`Дублировать ${selectionWord}`}
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <rect x="9" y="9" width="13" height="13" rx="2" />
              <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
            </svg>
          </button>
          <span className="capex-toolbar-divider" aria-hidden="true" />
          <button
            type="button"
            className="icon-tool-btn"
            onClick={archiveSelected}
            disabled={selectedCount === 0}
            title={`Архивировать ${selectionWord}`}
            aria-label={`Архивировать ${selectionWord}`}
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <rect x="2" y="3" width="20" height="5" rx="1" />
              <path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8" />
              <path d="M10 12h4" />
            </svg>
          </button>
          <button
            type="button"
            className="icon-tool-btn icon-tool-btn-danger"
            onClick={deleteSelected}
            disabled={selectedCount === 0}
            title={`Удалить ${selectionWord}`}
            aria-label={`Удалить ${selectionWord}`}
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <polyline points="3 6 5 6 21 6" />
              <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
              <path d="M10 11v6" />
              <path d="M14 11v6" />
              <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
            </svg>
          </button>
        </div>
      }
    >
      {error && (
        <div className="products-error error-text" role="alert">
          {error}
        </div>
      )}

      <div className="capex-grid-scope">
        <InputGrid
          rows={rows}
          columns={columns}
          onCellChange={onChange}
          onCellClicked={onClick}
          onSelectAllChange={(selectAll) => {
            setSelectedIds(
              selectAll
                ? new Set(project.products.map((product) => product.id))
                : new Set(),
            );
          }}
          height={544}
          headerHeight={42}
        />
      </div>

      <div
        className={`capex-validation${
          productsWithWarnings.length === 0 ? ' is-ok' : ' is-warn'
        }`}
      >
        <div className="capex-validation-head">
          <strong>
            {productsWithWarnings.length === 0
              ? '✓ Все проверки продуктов пройдены'
              : 'Проверка продуктов'}
          </strong>
          <span>Продуктов: {project.products.length}</span>
        </div>
        {productsWithWarnings.length > 0 && (
          <ul className="capex-validation-list">
            {productsWithWarnings.map(({ product, warnings }) => (
              <li key={product.id}>
                <strong>
                  {product.id} — {product.name}
                </strong>
                : {warnings.join('; ')}
              </li>
            ))}
          </ul>
        )}
      </div>
    </SectionShell>
  );
}
