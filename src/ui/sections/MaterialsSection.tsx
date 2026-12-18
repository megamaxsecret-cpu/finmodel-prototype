import { useState } from 'react';
import type { Material } from '../../types';
import { InputGrid, type GridColumn, type GridRow } from '../InputGrid';
import { ReadOnlyTable, SectionShell, type SectionProps } from './common';
import { projectUnitScale } from '../../units';
import { SectionAccordion } from './SectionAccordion';
import { MaterialCategoryIcon } from './MaterialCategoryIcon';

const MATERIAL_CATEGORIES = [
  'Закупной компонент',
  'Основной материал',
  'Вспомогательный материал',
];

const MAKE_OR_BUY_OPTIONS = ['Make', 'Buy'];
const MATERIAL_COUNTRY_OPTIONS = ['РФ', 'Китай', 'Другое'];
const INCOTERMS_OPTIONS = [
  'EXW',
  'FCA',
  'FAS',
  'FOB',
  'CFR',
  'CIF',
  'CPT',
  'CIP',
  'DAP',
  'DPU',
  'DDP',
];

function nextMaterialNumber(materials: Array<{ id: string }>): number {
  const numbers = materials
    .map((material) => /^M(\d+)$/i.exec(material.id)?.[1])
    .filter((value): value is string => Boolean(value))
    .map(Number);
  const max = numbers.length > 0 ? Math.max(...numbers) : 0;
  return Math.max(max, materials.length);
}

export function MaterialsSection({ project, update }: SectionProps) {
  const [bomProduct, setBomProduct] = useState(project.products[0]?.id ?? '');
  const [sourceBomProduct, setSourceBomProduct] = useState(
    project.products.find((p) => p.id !== (project.products[0]?.id ?? ''))?.id ??
      '',
  );
  const [selectedIds, setSelectedIds] = useState<Set<string>>(
    () => new Set(project.materials[0] ? [project.materials[0].id] : []),
  );
  const [materialsOpen, setMaterialsOpen] = useState(true);
  const [bomOpen, setBomOpen] = useState(true);
  const [costOpen, setCostOpen] = useState(true);
  const [logisticsMode, setLogisticsMode] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const materialIds = project.materials.map((m) => m.id);
  const usedMaterials = new Set(
    Object.values(project.bom).flatMap((items) => items.map((b) => b.material)),
  );

  const unitScale = projectUnitScale(project.project.unit);
  const selectedCount = selectedIds.size;

  const materialRows: GridRow[] = project.materials.map((m) => ({
    id: m.id,
    __selected: selectedIds.has(m.id) ? 1 : 0,
    category_icon: '',
    name: m.name,
    category: m.category ?? '',
    uom: m.uom,
    currency: m.currency,
    base_price: m.base_price * unitScale,
    index: m.index,
    make_or_buy: m.make_or_buy ?? 'Buy',
    country: m.country ?? 'РФ',
    incoterms: m.incoterms ?? 'EXW',
    packaging_type: m.packaging_type ?? '',
    packaging_cost: m.packaging_cost ?? 0,
    delivery_method: m.delivery_method ?? '',
    delivery_cost: m.delivery_cost ?? 0,
    customs_clearance: m.customs_clearance ?? 0,
    transaction_costs_pct: m.transaction_costs_pct ?? 0,
    used: usedMaterials.has(m.id) ? 'Да' : 'Нет',
  }));

  const materialColumns: GridColumn[] = [
    {
      field: '__select',
      header: '',
      width: 48,
      minWidth: 40,
      pinned: 'left',
      selectAll: true,
    },
    {
      field: 'id',
      header: 'Код',
      width: 80,
      minWidth: 60,
      pinned: 'left',
      sortable: true,
      filter: true,
    },
    ...(logisticsMode
      ? []
      : ([
          {
            field: 'category_icon',
            header: '',
            width: 38,
            minWidth: 34,
            pinned: 'left',
            renderCell: (_value, data) => (
              <MaterialCategoryIcon category={String(data.category ?? '')} />
            ),
          },
          {
            field: 'category',
            header: 'Категория',
            editable: true,
            options: MATERIAL_CATEGORIES,
            width: 195,
            pinned: 'left',
            sortable: true,
            filter: true,
          },
        ] satisfies GridColumn[])),
    {
      field: 'name',
      header: 'Название',
      editable: true,
      width: 175,
      sortable: true,
      filter: true,
    },
    ...(logisticsMode
      ? []
      : ([
          {
            field: 'uom',
            header: 'UoM',
            editable: true,
            width: 95,
            sortable: true,
            filter: true,
          },
          {
            field: 'currency',
            header: 'Валюта',
            editable: true,
            options: ['RUB', 'USD', 'EUR', 'CNY'],
            width: 110,
            sortable: true,
            filter: true,
          },
          {
            field: 'base_price',
            header: 'Базовая цена, ед.',
            editable: true,
            numeric: true,
            width: 175,
            sortable: true,
            filter: true,
          },
          {
            field: 'index',
            header: 'Индекс',
            editable: true,
            options: ['CPI', 'PPI', 'NONE'],
            width: 105,
            sortable: true,
            filter: true,
          },
        ] satisfies GridColumn[])),
    {
      field: 'make_or_buy',
      header: 'Make or Buy',
      editable: true,
      options: MAKE_OR_BUY_OPTIONS,
      width: 145,
      sortable: true,
      filter: true,
    },
    {
      field: 'country',
      header: 'Страна',
      editable: true,
      options: MATERIAL_COUNTRY_OPTIONS,
      width: 115,
      sortable: true,
      filter: true,
    },
    {
      field: 'incoterms',
      header: 'Incoterms',
      editable: true,
      options: INCOTERMS_OPTIONS,
      width: 130,
      sortable: true,
      filter: true,
    },
    {
      field: 'packaging_type',
      header: 'Тип тары',
      editable: true,
      width: 140,
      sortable: true,
      filter: true,
    },
    {
      field: 'packaging_cost',
      header: 'Стоимость тары',
      editable: true,
      numeric: true,
      width: 170,
      sortable: true,
      filter: true,
    },
    {
      field: 'delivery_method',
      header: 'Метод доставки',
      editable: true,
      width: 175,
      sortable: true,
      filter: true,
    },
    {
      field: 'delivery_cost',
      header: 'Стоимость доставки',
      editable: true,
      numeric: true,
      width: 195,
      sortable: true,
      filter: true,
    },
    {
      field: 'customs_clearance',
      header: 'Таможенное оформление',
      editable: true,
      numeric: true,
      width: 230,
      sortable: true,
      filter: true,
    },
    {
      field: 'transaction_costs_pct',
      header: 'Транзакционные издержки, %',
      editable: true,
      numeric: true,
      percent: true,
      width: 270,
      sortable: true,
      filter: true,
    },
    ...(logisticsMode
      ? []
      : ([
          {
            field: 'used',
            header: 'В БОМ',
            width: 105,
            sortable: true,
            filter: true,
          },
        ] satisfies GridColumn[])),
  ];

  const bomList = project.bom[bomProduct] ?? [];
  const bomRows: GridRow[] = bomList.map((b, index) => {
    const material = project.materials.find((m) => m.id === b.material);
    return {
      id: `${bomProduct}|${index}`,
      material: b.material,
      material_name: material?.name ?? '',
      uom: material?.uom ?? '',
      category: material?.category ?? '',
      qty: b.qty,
      scrap_pct: b.scrap_pct,
      __delete: 'Удалить',
    };
  });

  const bomColumns: GridColumn[] = [
    {
      field: 'material',
      header: 'Материал',
      editable: true,
      options: materialIds,
      width: 150,
    },
    { field: 'material_name', header: 'Название материала', width: 190 },
    { field: 'uom', header: 'UoM', width: 70 },
    { field: 'category', header: 'Категория', width: 180 },
    { field: 'qty', header: 'Кол-во на ед.', editable: true, numeric: true, width: 140 },
    { field: 'scrap_pct', header: 'Scrap, %', editable: true, numeric: true, percent: true, width: 110 },
    { field: '__delete', header: '', width: 100 },
  ];

  const fxToProject = (currency: string): number => {
    const projectCurrency = project.project.currency;
    if (!currency || currency === projectCurrency) return 1;

    const direct = project.macro[`${currency}_${projectCurrency}`]?.[0];
    if (direct != null) return direct;

    const inverse = project.macro[`${projectCurrency}_${currency}`]?.[0];
    if (inverse != null && inverse !== 0) return 1 / inverse;

    return 1;
  };

  const costRows = project.products.map((p) => {
    const list = project.bom[p.id] ?? [];
    const cost = list.reduce((sum, b) => {
      const material = project.materials.find((m) => m.id === b.material);
      const price =
        (material?.base_price ?? 0) *
        fxToProject(material?.currency ?? project.project.currency);
      return sum + price * b.qty * (1 + b.scrap_pct / 100);
    }, 0);
    return [p.id, p.name, cost * unitScale];
  });

  const onMaterialChange = (id: string, field: string, value: unknown) => {
    update((p) => {
      const material = p.materials.find((m) => m.id === id);
      if (!material) return;
      if (field === 'name') material.name = String(value);
      else if (field === 'category') material.category = String(value);
      else if (field === 'uom') material.uom = String(value);
      else if (field === 'currency') material.currency = String(value);
      else if (field === 'base_price') {
        const next = Number(value);
        material.base_price = Number.isFinite(next)
          ? next / projectUnitScale(p.project.unit)
          : 0;
      } else if (field === 'index') material.index = String(value);
      else if (field === 'make_or_buy') {
        material.make_or_buy = String(value) === 'Make' ? 'Make' : 'Buy';
      } else if (field === 'country') {
        material.country = String(value) as Material['country'];
      } else if (field === 'incoterms') material.incoterms = String(value);
      else if (field === 'packaging_type') {
        material.packaging_type = String(value);
      } else if (field === 'packaging_cost') {
        const next = Number(value);
        material.packaging_cost = Number.isFinite(next) ? next : 0;
      } else if (field === 'delivery_method') {
        material.delivery_method = String(value);
      } else if (field === 'delivery_cost') {
        const next = Number(value);
        material.delivery_cost = Number.isFinite(next) ? next : 0;
      } else if (field === 'customs_clearance') {
        const next = Number(value);
        material.customs_clearance = Number.isFinite(next) ? next : 0;
      } else if (field === 'transaction_costs_pct') {
        const next = Number(value);
        material.transaction_costs_pct = Number.isFinite(next) ? next : 0;
      }
    });
  };

  const addMaterial = () => {
    const next = nextMaterialNumber(project.materials) + 1;
    const id = `M${next}`;
    update((p) => {
      p.materials.push({
        id,
        name: `Материал ${next}`,
        category: 'Основной материал',
        uom: 'kg',
        base_price: 0,
        currency: 'RUB',
        index: 'PPI',
        make_or_buy: 'Buy',
        country: 'РФ',
        incoterms: 'EXW',
        packaging_type: '',
        packaging_cost: 0,
        delivery_method: '',
        delivery_cost: 0,
        customs_clearance: 0,
        transaction_costs_pct: 0,
      });
    });
    setSelectedIds(new Set([id]));
    setMaterialsOpen(true);
    setError(null);
  };

  const duplicateSelected = () => {
    if (selectedIds.size === 0) return;
    const sources = project.materials.filter((material) =>
      selectedIds.has(material.id),
    );
    if (sources.length === 0) return;

    const existingIds = new Set(project.materials.map((m) => m.id));
    let nextNumber = nextMaterialNumber(project.materials);
    const additions = sources.map((source) => {
      let id = '';
      do {
        nextNumber += 1;
        id = `M${nextNumber}`;
      } while (existingIds.has(id));
      existingIds.add(id);
      return {
        ...structuredClone(source),
        id,
        name: `${source.name} (копия)`,
      };
    });

    update((p) => {
      p.materials.push(...structuredClone(additions));
    });
    setSelectedIds(new Set(additions.map((item) => item.id)));
    setMaterialsOpen(true);
    setError(null);
  };

  const deleteSelected = () => {
    if (selectedIds.size === 0) return;
    const idsToDelete = [...selectedIds];
    const blocked = idsToDelete.filter((id) => usedMaterials.has(id));
    if (blocked.length > 0) {
      setError(
        `Нельзя удалить ${blocked.join(', ')}: ${
          blocked.length > 1
            ? 'материалы используются'
            : 'материал используется'
        } в БОМ`,
      );
      return;
    }

    update((p) => {
      p.materials = p.materials.filter(
        (material) => !selectedIds.has(material.id),
      );
    });
    setSelectedIds(new Set());
    setError(null);
  };

  const onMaterialClick = (id: string, field: string) => {
    if (field !== '__select') return;
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectionWord =
    selectedCount === 0
      ? 'выбранные'
      : selectedCount === 1
        ? 'выбранный'
        : `выбранные (${selectedCount})`;

  const onBomChange = (rowId: string, field: string, value: unknown) => {
    const [productId, indexStr] = rowId.split('|');
    const index = Number(indexStr);
    update((p) => {
      const list = p.bom[productId];
      const item = list?.[index];
      if (!item) return;
      if (field === 'material') item.material = String(value);
      else if (field === 'qty') item.qty = Number(value);
      else if (field === 'scrap_pct') item.scrap_pct = Number(value);
    });
  };

  const onBomClick = (rowId: string, field: string) => {
    if (field !== '__delete') return;
    const [productId, indexStr] = rowId.split('|');
    const index = Number(indexStr);
    update((p) => {
      p.bom[productId] = (p.bom[productId] ?? []).filter((_, i) => i !== index);
    });
  };

  const addBomRow = () => {
    if (!bomProduct) return;
    update((p) => {
      if (!p.bom[bomProduct]) p.bom[bomProduct] = [];
      p.bom[bomProduct].push({
        material: p.materials[0]?.id ?? '',
        qty: 0,
        scrap_pct: 0,
      });
    });
    setError(null);
    setNotice(null);
  };

  const sourceOptions = project.products.filter((p) => p.id !== bomProduct);
  const effectiveSourceId = sourceOptions.some(
    (p) => p.id === sourceBomProduct,
  )
    ? sourceBomProduct
    : (sourceOptions[0]?.id ?? '');

  const copyBom = () => {
    const source = project.products.find((p) => p.id === effectiveSourceId);
    const target = project.products.find((p) => p.id === bomProduct);
    if (!source || !target || source.id === target.id) return;

    const confirmed = window.confirm(
      `Заменить БОМ продукта «${target.name}» БОМом продукта «${source.name}»?`,
    );
    if (!confirmed) return;

    update((p) => {
      p.bom[target.id] = structuredClone(p.bom[source.id] ?? []);
    });
    setError(null);
    setNotice(`БОМ скопирован из «${source.name}».`);
  };

  return (
    <SectionShell
      title="Материалы и БОМ"
      action={
        <div className="toolbar capex-toolbar">
          <button
            type="button"
            className={`icon-tool-btn${logisticsMode ? ' is-active' : ''}`}
            onClick={() => setLogisticsMode((value) => !value)}
            aria-pressed={logisticsMode}
            title={
              logisticsMode
                ? 'Вид для ввода логистики: показать все колонки'
                : 'Вид для ввода логистики: скрыть лишние колонки'
            }
            aria-label="Вид для ввода логистики"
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
              <path d="M3 6h11v9H3z" />
              <path d="M14 9h4l3 3v3h-7z" />
              <circle cx="7" cy="17.5" r="2" />
              <circle cx="17" cy="17.5" r="2" />
            </svg>
          </button>
          <span className="capex-toolbar-divider" aria-hidden="true" />
          <button
            type="button"
            className="icon-tool-btn"
            onClick={addMaterial}
            title="Добавить материал"
            aria-label="Добавить материал"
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
      <SectionAccordion
        title="Материалы"
        open={materialsOpen}
        onToggle={() => setMaterialsOpen((value) => !value)}
      >
        <div className="capex-grid-scope">
          <InputGrid
            key={
              logisticsMode
                ? 'materials-logistics-mode'
                : 'materials-full-mode'
            }
            rows={materialRows}
            columns={materialColumns}
            onCellChange={onMaterialChange}
            onCellClicked={onMaterialClick}
            onSelectAllChange={(selectAll) => {
              setSelectedIds(
                selectAll
                  ? new Set(project.materials.map((material) => material.id))
                  : new Set(),
              );
            }}
            height={420}
            headerHeight={42}
          />
        </div>

        {error && <p className="error-text materials-error">{error}</p>}

        <div className="price-unit-note">
          <strong>Цена указывается за единицу измерения (UoM).</strong>{' '}
          Стоимость материалов вводится в валюте материала в единицах, а не в
          тысячах; для отчётов пересчитывается в валюту проекта по курсу.
        </div>
      </SectionAccordion>

      <SectionAccordion
        title="БОМ"
        open={bomOpen}
        onToggle={() => setBomOpen((value) => !value)}
      >
        <div className="toolbar">
          <label className="inline-field">
            Продукт:
            <select value={bomProduct} onChange={(e) => setBomProduct(e.target.value)}>
              {project.products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <button onClick={addBomRow}>Добавить строку</button>
          <label className="inline-field">
            Скопировать из:
            <select
              value={effectiveSourceId}
              onChange={(e) => setSourceBomProduct(e.target.value)}
              disabled={sourceOptions.length === 0}
            >
              {sourceOptions.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <button onClick={copyBom} disabled={!effectiveSourceId}>
            Скопировать БОМ
          </button>
          {notice && <span className="muted small">{notice}</span>}
        </div>

        <InputGrid
          rows={bomRows}
          columns={bomColumns}
          onCellChange={onBomChange}
          onCellClicked={onBomClick}
          height={520}
        />
      </SectionAccordion>

      <SectionAccordion
        title="Материалы на единицу (валюта проекта, ед., курс 2026)"
        open={costOpen}
        onToggle={() => setCostOpen((value) => !value)}
      >
        <ReadOnlyTable
          headers={['Код', 'Продукт', 'Стоимость материалов']}
          rows={costRows}
        />
      </SectionAccordion>
    </SectionShell>
  );
}
