import { useState, type ReactNode } from 'react';
import { collapsedByDefault } from './hierarchy';

export interface SummaryNode {
  id: string;
  label: string;
  values: number[];
  bold?: boolean;
  children?: SummaryNode[];
}

const numberFormatter = new Intl.NumberFormat('ru-RU', {
  maximumFractionDigits: 4,
});

function formatValue(value: number): string {
  if (value === 0 || Object.is(value, -0)) return '0';
  return numberFormatter.format(value).replace(/\u00A0/g, ' ');
}

export function SummaryTable({
  years,
  nodes,
}: {
  years: number[];
  nodes: SummaryNode[];
}) {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>(() =>
    collapsedByDefault(nodes),
  );

  const toggle = (id: string) =>
    setCollapsed((prev) => ({ ...prev, [id]: !prev[id] }));

  const renderRows = (list: SummaryNode[], depth: number): ReactNode[] =>
    list.flatMap((node) => {
      const hasChildren = Boolean(node.children?.length);
      const isCollapsed = Boolean(collapsed[node.id]);
      const total = node.values.reduce((sum, value) => sum + value, 0);

      const row = (
        <tr key={node.id} className={node.bold ? 'bold' : ''}>
          <td style={{ paddingLeft: 10 + depth * 18 }}>
            {hasChildren ? (
              <button
                type="button"
                className="row-toggle"
                onClick={() => toggle(node.id)}
                aria-expanded={!isCollapsed}
                title={isCollapsed ? 'Развернуть' : 'Свернуть'}
              >
                {isCollapsed ? '+' : '−'}
              </button>
            ) : (
              <span className="row-toggle-spacer" />
            )}
            {node.label}
          </td>
          {node.values.map((value, index) => (
            <td key={index}>{formatValue(value)}</td>
          ))}
          <td>{formatValue(total)}</td>
        </tr>
      );

      return [
        row,
        ...(hasChildren && !isCollapsed
          ? renderRows(node.children!, depth + 1)
          : []),
      ];
    });

  return (
    <div className="table-scroll">
      <table className="summary-table">
        <colgroup>
          <col style={{ width: 380 }} />
          {years.map((year) => (
            <col key={year} style={{ width: 105 }} />
          ))}
          <col style={{ width: 125 }} />
        </colgroup>
        <thead>
          <tr>
            <th>Статья</th>
            {years.map((year) => (
              <th key={year}>{year}</th>
            ))}
            <th>Итого</th>
          </tr>
        </thead>
        <tbody>{renderRows(nodes, 0)}</tbody>
      </table>
    </div>
  );
}
