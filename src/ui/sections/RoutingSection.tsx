import { useState } from 'react';
import { InputGrid, type GridColumn, type GridRow } from '../InputGrid';
import { SectionShell, type SectionProps } from './common';

export function RoutingSection({ project, update }: SectionProps) {
  const [routingProduct, setRoutingProduct] = useState(
    project.products[0]?.id ?? '',
  );
  const [selectedKey, setSelectedKey] = useState('');

  const operations = (project.routing ?? []).filter(
    (operation) => operation.product === routingProduct,
  );

  const selectedOperation = operations.find(
    (_, index) => `${routingProduct}|${index}` === selectedKey,
  );

  const rows: GridRow[] = operations.map((operation, index) => ({
    id: `${routingProduct}|${index}`,
    __selected: `${routingProduct}|${index}` === selectedKey ? 1 : 0,
    operation_no: operation.operation_no,
    operation_name: operation.operation_name,
    run_time_min_per_unit: operation.run_time_min_per_unit,
    machine_hours_per_unit: operation.machine_hours_per_unit,
    __duplicate: '',
    __delete: '',
  }));

  const columns: GridColumn[] = [
    { field: '__select', header: '', width: 48, minWidth: 40 },
    { field: 'operation_no', header: '№', editable: true, numeric: true, width: 90 },
    { field: 'operation_name', header: 'Операция', editable: true, width: 240 },
    {
      field: 'run_time_min_per_unit',
      header: 'Нормо-часы/ед.',
      editable: true,
      numeric: true,
      width: 170,
    },
    {
      field: 'machine_hours_per_unit',
      header: 'Маш.-часы/ед.',
      editable: true,
      numeric: true,
      width: 170,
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
      } else if (field === 'run_time_min_per_unit') {
        operation.run_time_min_per_unit = Number(value);
      } else if (field === 'machine_hours_per_unit') {
        operation.machine_hours_per_unit = Number(value);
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
        height={280}
      />

      {operations.length === 0 && (
        <p className="muted small">Для выбранного продукта пока нет операций.</p>
      )}
    </SectionShell>
  );
}
