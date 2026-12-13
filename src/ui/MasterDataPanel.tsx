import { useState } from 'react';
import type { ComponentType } from 'react';
import { MachineHoursSection } from './sections/MachineHoursSection';
import type { SectionProps } from './sections/common';

interface NavItem {
  id: string;
  label: string;
  component: ComponentType<SectionProps>;
}

const groups: { title: string; items: NavItem[] }[] = [
  {
    title: 'Оборудование',
    items: [
      {
        id: 'machine_hours',
        label: 'Машино-часы',
        component: MachineHoursSection,
      },
    ],
  },
];

export function MasterDataPanel({ project, update, result }: SectionProps) {
  const [active, setActive] = useState('machine_hours');
  const allItems = groups.flatMap((group) => group.items);
  const Active =
    allItems.find((item) => item.id === active)?.component ??
    MachineHoursSection;

  return (
    <div className="inputs-layout">
      <aside className="input-nav">
        {groups.map((group) => (
          <div className="input-nav-group" key={group.title}>
            <h4>{group.title}</h4>
            {group.items.map((item) => (
              <button
                key={item.id}
                className={active === item.id ? 'active' : ''}
                onClick={() => setActive(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
        ))}
      </aside>

      <div className="input-content">
        <Active project={project} update={update} result={result} />
      </div>
    </div>
  );
}
