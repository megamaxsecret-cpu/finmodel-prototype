export interface CollapsibleNode {
  id: string;
  children?: CollapsibleNode[];
}

export function collapsedByDefault(
  nodes: CollapsibleNode[],
): Record<string, boolean> {
  const collapsed: Record<string, boolean> = {};

  const walk = (list: CollapsibleNode[]) => {
    for (const node of list) {
      if (node.children && node.children.length > 0) {
        collapsed[node.id] = true;
        walk(node.children);
      }
    }
  };

  walk(nodes);
  return collapsed;
}
