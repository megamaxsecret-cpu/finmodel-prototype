import { useState, type ChangeEvent } from 'react';
import {
  InputGrid,
  type GridColumn,
  type GridColumnGroup,
  type GridRow,
} from '../InputGrid';
import type { TechProcessDocument } from '../../types';
import { SectionShell, type SectionProps } from './common';

const WEEKS_PER_YEAR = 52;

function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 Б';
  const units = ['Б', 'КБ', 'МБ', 'ГБ'];
  const index = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1024)),
    units.length - 1,
  );
  const value = bytes / 1024 ** index;
  return `${index === 0 || value >= 10 ? Math.round(value) : value.toFixed(1)} ${
    units[index]
  }`;
}

function readFile(file: File): Promise<TechProcessDocument> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () =>
      resolve({
        id:
          typeof crypto !== 'undefined' && 'randomUUID' in crypto
            ? crypto.randomUUID()
            : `${Date.now()}-${Math.random().toString(36).slice(2)}`,
        name: file.name,
        size: file.size,
        type: file.type || 'application/octet-stream',
        uploaded_at: new Date().toISOString(),
        data_url: typeof reader.result === 'string' ? reader.result : undefined,
      });
    reader.onerror = () =>
      resolve({
        id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
        name: file.name,
        size: file.size,
        type: file.type || 'application/octet-stream',
        uploaded_at: new Date().toISOString(),
      });
    reader.readAsDataURL(file);
  });
}

export function RoutingSection({ project, update }: SectionProps) {
  const [routingProduct, setRoutingProduct] = useState(
    project.products[0]?.id ?? '',
  );
  const [selectedKey, setSelectedKey] = useState('');

  const operations = (project.routing ?? []).filter(
    (operation) => operation.product === routingProduct,
  );

  const powerByEquipment = new Map(
    (project.machine_hours ?? []).map((item) => [
      item.equipment.trim().toLowerCase(),
      item.power_kw ?? 0,
    ]),
  );

  const selectedOperation = operations.find(
    (_, index) => `${routingProduct}|${index}` === selectedKey,
  );

  const rows: GridRow[] = operations.map((operation, index) => {
    const netCycle = operation.cycle_time_net_sec ?? 0;
    const piecesPerCycle = operation.pieces_per_cycle ?? 1;
    const equipmentUnits = operation.equipment_units ?? 1;
    const oee = operation.oee_pct ?? 0;
    const frv = operation.frv_hours ?? 0;
    const grossCycle = oee > 0 ? netCycle / (oee / 100) : 0;
    const piecesPerHour =
      grossCycle > 0 ? (3600 / grossCycle) * piecesPerCycle : 0;
    const weekly = (shifts: number) =>
      piecesPerHour * frv * shifts * equipmentUnits;
    const annual = (shifts: number) => weekly(shifts) * WEEKS_PER_YEAR;

    return {
      id: `${routingProduct}|${index}`,
      __selected: `${routingProduct}|${index}` === selectedKey ? 1 : 0,
      operation_no: operation.operation_no,
      operation_name: operation.operation_name,
      equipment: operation.equipment ?? '',
      equipment_units: equipmentUnits,
      power_kw:
        powerByEquipment.get(
          (operation.equipment ?? '').trim().toLowerCase(),
        ) ?? 0,
      cycle_time_net_sec: netCycle,
      pieces_per_cycle: piecesPerCycle,
      oee_pct: oee,
      frv_hours: frv,
      cycle_time_gross_sec: Math.round(grossCycle * 10) / 10,
      pieces_per_hour_gross: Math.round(piecesPerHour * 10) / 10,
      capacity_week_15: Math.round(weekly(15)),
      capacity_week_18: Math.round(weekly(18)),
      capacity_week_21: Math.round(weekly(21)),
      capacity_year_15: Math.round(annual(15)),
      capacity_year_18: Math.round(annual(18)),
      capacity_year_21: Math.round(annual(21)),
      __duplicate: '',
      __delete: '',
    };
  });

  const columns: Array<GridColumn | GridColumnGroup> = [
    { field: '__select', header: '', width: 48, minWidth: 40 },
    {
      field: 'operation_no',
      header: '№',
      editable: true,
      numeric: true,
      width: 80,
      groupDigits: false,
    },
    { field: 'operation_name', header: 'Операция', editable: true, width: 200 },
    { field: 'equipment', header: 'Оборудование', editable: true, width: 160 },
    {
      field: 'equipment_units',
      header: 'Ед. оборуд.',
      editable: true,
      numeric: true,
      width: 110,
      groupDigits: false,
    },
    {
      field: 'power_kw',
      header: 'Мощность, кВт',
      numeric: true,
      width: 140,
    },
    {
      field: 'cycle_time_net_sec',
      header: 'Цикл net, с',
      editable: true,
      numeric: true,
      width: 110,
    },
    {
      field: 'pieces_per_cycle',
      header: 'Шт/цикл',
      editable: true,
      numeric: true,
      width: 100,
    },
    {
      field: 'oee_pct',
      header: 'OEE, %',
      editable: true,
      numeric: true,
      percent: true,
      width: 90,
    },
    {
      field: 'frv_hours',
      header: 'ФРВ, ч/смену',
      editable: true,
      numeric: true,
      width: 120,
    },
    {
      field: 'cycle_time_gross_sec',
      header: 'Цикл gross, с',
      numeric: true,
      width: 120,
    },
    {
      field: 'pieces_per_hour_gross',
      header: 'Шт/час gross',
      numeric: true,
      width: 120,
    },
    {
      header: 'Мощность в неделю, шт',
      children: [
        { field: 'capacity_week_15', header: '15', numeric: true, width: 110 },
        { field: 'capacity_week_18', header: '18', numeric: true, width: 110 },
        { field: 'capacity_week_21', header: '21', numeric: true, width: 110 },
      ],
    },
    {
      header: 'Мощность в год, шт',
      children: [
        { field: 'capacity_year_15', header: '15', numeric: true, width: 120 },
        { field: 'capacity_year_18', header: '18', numeric: true, width: 120 },
        { field: 'capacity_year_21', header: '21', numeric: true, width: 120 },
      ],
    },
    { field: '__duplicate', header: '', width: 60, minWidth: 40 },
    { field: '__delete', header: '', width: 60, minWidth: 40 },
  ];

  const onChange = (rowId: string, field: string, value: unknown) => {
    const [productId, indexStr] = rowId.split('|');
    const index = Number(indexStr);
    update((p) => {
      const list = (p.routing ?? []).filter(
        (operation) => operation.product === productId,
      );
      const operation = list[index];
      if (!operation) return;

      if (field === 'operation_no') operation.operation_no = Number(value);
      else if (field === 'operation_name') {
        operation.operation_name = String(value);
      } else if (field === 'equipment') {
        operation.equipment = String(value);
      } else if (field === 'equipment_units') {
        operation.equipment_units = Number(value);
      } else if (field === 'cycle_time_net_sec') {
        operation.cycle_time_net_sec = Number(value);
      } else if (field === 'pieces_per_cycle') {
        operation.pieces_per_cycle = Number(value);
      } else if (field === 'oee_pct') {
        operation.oee_pct = Number(value);
      } else if (field === 'frv_hours') {
        operation.frv_hours = Number(value);
      }
    });
  };

  const addOperation = () => {
    if (!routingProduct) return;

    const maxOperation = Math.max(
      0,
      ...operations.map((operation) => operation.operation_no),
    );
    const nextNumber = maxOperation > 0 ? maxOperation + 10 : 10;
    const newIndex = operations.length;

    update((p) => {
      p.routing = [
        ...(p.routing ?? []),
        {
          product: routingProduct,
          operation_no: nextNumber,
          operation_name: `Операция ${nextNumber}`,
          run_time_min_per_unit: 0,
          machine_hours_per_unit: 0,
          equipment: '',
          equipment_units: 1,
          cycle_time_net_sec: 0,
          pieces_per_cycle: 1,
          oee_pct: 100,
          frv_hours: 8,
        },
      ];
    });

    setSelectedKey(`${routingProduct}|${newIndex}`);
  };

  const duplicateOperation = (rowId: string) => {
    const [, indexStr] = rowId.split('|');
    const source = operations[Number(indexStr)];
    if (!source) return;

    const maxOperation = Math.max(
      0,
      ...operations.map((operation) => operation.operation_no),
    );
    const nextNumber = maxOperation > 0 ? maxOperation + 10 : 10;
    const newIndex = operations.length;

    update((p) => {
      p.routing = [
        ...(p.routing ?? []),
        {
          ...structuredClone(source),
          operation_no: nextNumber,
          operation_name: `${source.operation_name} (копия)`,
        },
      ];
    });

    setSelectedKey(`${routingProduct}|${newIndex}`);
  };

  const deleteOperation = (rowId: string) => {
    const [productId, indexStr] = rowId.split('|');
    const index = Number(indexStr);

    update((p) => {
      let seen = -1;
      p.routing = (p.routing ?? []).filter((operation) => {
        if (operation.product !== productId) return true;
        seen += 1;
        return seen !== index;
      });
    });

    setSelectedKey('');
  };

  const onClick = (rowId: string, field: string) => {
    if (field === '__select') setSelectedKey(rowId);
    else if (field === '__duplicate') duplicateOperation(rowId);
    else if (field === '__delete') deleteOperation(rowId);
  };

  const documents = project.tech_process_documents ?? [];

  const onDocumentsSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;

    const uploaded = await Promise.all(files.map(readFile));
    update((p) => {
      p.tech_process_documents = [...(p.tech_process_documents ?? []), ...uploaded];
    });
    e.target.value = '';
  };

  const removeDocument = (id: string) => {
    update((p) => {
      p.tech_process_documents = (p.tech_process_documents ?? []).filter(
        (document) => document.id !== id,
      );
    });
  };

  return (
    <SectionShell
      title="Техпроцесс"
      hint="Справочно: техпроцесс не влияет на финансовый расчёт. Выберите продукт и ведите операции."
    >
      <div className="toolbar">
        <label className="inline-field">
          Продукт:
          <select
            value={routingProduct}
            onChange={(e) => {
              setRoutingProduct(e.target.value);
              setSelectedKey('');
            }}
          >
            {project.products.map((product) => (
              <option key={product.id} value={product.id}>
                {product.name}
              </option>
            ))}
          </select>
        </label>
        <button onClick={addOperation}>Добавить операцию</button>
        <button
          onClick={() => duplicateOperation(selectedKey)}
          disabled={!selectedOperation}
        >
          Дублировать выбранную
        </button>
        <button
          onClick={() => deleteOperation(selectedKey)}
          disabled={!selectedOperation}
        >
          Удалить выбранную
        </button>
      </div>

      <InputGrid
        rows={rows}
        columns={columns}
        onCellChange={onChange}
        onCellClicked={onClick}
        height={320}
      />

      <p className="muted small">
        Цикл gross = цикл net / OEE. Шт/час gross = 3600 / цикл gross × шт/цикл.
        Мощность/нед = шт/час × ФРВ × смены/нед × ед. оборудования. Мощность/год
        = мощность/нед × 52. ФРВ — доступные часы на одну смену.
      </p>
      <p className="muted small">
        Мощность оборудования (кВт) подтягивается из раздела «Машино-часы» по
        названию оборудования.
      </p>

      {operations.length === 0 && (
        <p className="muted small">Для выбранного продукта пока нет операций.</p>
      )}

      <div className="documents-block">
        <div className="documents-head">
          <label className="documents-label" htmlFor="tech-process-documents">
            Описание технологического процесса
          </label>
          <span className="muted small">
            Общее для всех продуктов · документы любого формата
          </span>
        </div>

        <input
          id="tech-process-documents"
          type="file"
          multiple
          onChange={onDocumentsSelected}
        />

        {documents.length > 0 && (
          <ul className="document-list">
            {documents.map((document) => (
              <li key={document.id}>
                {document.data_url ? (
                  <a href={document.data_url} download={document.name}>
                    {document.name}
                  </a>
                ) : (
                  <span>{document.name}</span>
                )}
                <span className="doc-size">
                  {formatFileSize(document.size)}
                </span>
                <button
                  type="button"
                  onClick={() => removeDocument(document.id)}
                >
                  Удалить
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </SectionShell>
  );
}
