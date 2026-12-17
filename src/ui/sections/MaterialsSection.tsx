import { useState } from 'react';
import { InputGrid, type GridColumn, type GridRow } from '../InputGrid';
import { ReadOnlyTable, SectionShell, type SectionProps } from './common';
import { projectUnitScale } from '../../units';

const MATERIAL_CATEGORIES = [
  'Закупной компонент',
  'Основной материал',
  'Вспомогательный материал',
];

export function MaterialsSection({ project, update }: SectionProps) {
  const [bomProduct, setBomProduct] = useState(project.products[0]?.id ?? '');
  const [sourceBomProduct, setSourceBomProduct] = useState(
    project.products.find((p) => p.id !== (project.products[0]?.id ?? ''))?.id ??
      '',
  );
  const [selectedMaterialId, setSelectedMaterialId] = useState(
    project.materials[0]?.id ?? '',
  );
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const selectedMaterial =
    project.materials.find((m) => m.id === selectedMaterialId) ??
    project.materials[0];

  const materialIds = project.materials.map((m) => m.id);
  const usedMaterials = new Set(
    Object.values(project.bom).flatMap((items) => items.map((b) => b.material)),
  );

  const unitScale = projectUnitScale(project.project.unit);

  const materialRows: GridRow[] = project.materials.map((m) => ({
    id: m.id,
    __selected: selectedMaterial?.id === m.id ? 1 : 0,
    name: m.name,
    category: m.category ?? '',
    uom: m.uom,
    currency: m.currency,
    base_price: m.base_price * unitScale,
    index: m.index,
    used: usedMaterials.has(m.id) ? 'Да' : 'Нет',
    __duplicate: '',
    __delete: '',
  }));

  const materialColumns: GridColumn[] = [
    { field: '__select', header: '', width: 48, minWidth: 40 },
    { field: 'id', header: 'Код', width: 90 },
    { field: 'name', header: 'Название', editable: true, width: 180 },
    {
      field: 'category',
      header: 'Категория',
      editable: true,
      options: MATERIAL_CATEGORIES,
      width: 180,
    },
    { field: 'uom', header: 'UoM', editable: true, width: 80 },
    {
      field: 'currency',
      header: 'Валюта',
      editable: true,
      options: ['RUB', 'USD', 'EUR', 'CNY'],
      width: 90,
    },
    {
      field: 'base_price',
      header: 'Базовая цена, ед.',
      editable: true,
      numeric: true,
      width: 150,
    },
    {
      field: 'index',
      header: 'Индекс',
      editable: true,
      options: ['CPI', 'PPI', 'NONE'],
      width: 100,
    },
    { field: 'used', header: 'В БОМ', width: 80 },
    { field: '__duplicate', header: '', width: 60, minWidth: 40 },
    { field: '__delete', header: '', width: 60, minWidth: 40 },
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
    });
  };

  const deleteMaterial = (id: string) => {
    if (!id) return;
    if (usedMaterials.has(id)) {
      setError(`Нельзя удалить ${id}: материал используется в БОМ`);
      return;
    }
    update((p) => {
      p.materials = p.materials.filter((m) => m.id !== id);
    });
    if (selectedMaterial?.id === id) {
      setSelectedMaterialId(
        project.materials.find((m) => m.id !== id)?.id ?? '',
      );
    }
    setError(null);
  };

  const duplicateMaterial = (sourceId: string) => {
    const source = project.materials.find((m) => m.id === sourceId);
    if (!source) return;

    const numbers = project.materials
      .map((m) => Number(m.id.replace(/\D/g, '')))
      .filter((n) => Number.isFinite(n));
    const next = (numbers.length ? Math.max(...numbers) : 0) + 1;
    const id = `M${next}`;

    update((p) => {
      p.materials.push({
        ...structuredClone(source),
        id,
        name: `${source.name} (копия)`,
      });
    });
    setSelectedMaterialId(id);
    setError(null);
  };

  const onMaterialClick = (id: string, field: string) => {
    if (field === '__select') setSelectedMaterialId(id);
    else if (field === '__duplicate') duplicateMaterial(id);
    else if (field === '__delete') deleteMaterial(id);
  };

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

  const addMaterial = () => {
    const numbers = project.materials
      .map((m) => Number(m.id.replace(/\D/g, '')))
      .filter((n) => Number.isFinite(n));
    const next = (numbers.length ? Math.max(...numbers) : 0) + 1;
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
      });
    });
    setSelectedMaterialId(id);
    setError(null);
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
    <SectionShell title="Материалы и БОМ">
      <div className="price-unit-note">
        <strong>Цена указывается за единицу измерения (UoM).</strong> Стоимость
        материалов вводится в валюте материала в единицах, а не в тысячах; для
        отчётов пересчитывается в валюту проекта по курсу.
      </div>
      <div className="toolbar">
        <button onClick={addMaterial}>Добавить материал</button>
        <button
          onClick={() => duplicateMaterial(selectedMaterial?.id ?? '')}
          disabled={!selectedMaterial}
        >
          Дублировать выбранный
        </button>
        <button
          onClick={() => deleteMaterial(selectedMaterial?.id ?? '')}
          disabled={!selectedMaterial}
        >
          Удалить выбранный
        </button>
        {error && <span className="error-text">{error}</span>}
      </div>

      <InputGrid
        rows={materialRows}
        columns={materialColumns}
        onCellChange={onMaterialChange}
        onCellClicked={onMaterialClick}
        height={260}
      />

      <h4 className="subhead">БОМ</h4>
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
        height={260}
      />

      <h4 className="subhead">
        Материалы на единицу (валюта проекта, ед., курс 2026)
      </h4>
      <ReadOnlyTable
        headers={['Код', 'Продукт', 'Стоимость материалов']}
        rows={costRows}
      />
    </SectionShell>
  );
}
