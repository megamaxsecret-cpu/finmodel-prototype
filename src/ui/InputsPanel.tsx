import { useState } from 'react';
import type { ComponentType } from 'react';
import type { EngineResult, SampleProject } from '../types';
import {
  CapexSection,
  MacroSection,
  PersonnelSection,
  ProjectSection,
  VolumesSection,
  WaccSection,
} from './sections/EditableSections';
import {
  GrantsSection,
  LaunchSection,
  OtherSection,
  TaxesSection,
  TerminalSection,
  ToolingSection,
  WorkingCapitalSection,
} from './sections/ReadOnlySections';
import { FundingSection } from './sections/FundingSection';
import { OverheadSection } from './sections/OverheadSection';
import { SgaSection } from './sections/SgaSection';
import { MaterialsSection } from './sections/MaterialsSection';
import { ProductsSection } from './sections/ProductsSection';
import { CapacitySection } from './sections/CapacitySection';
import { PricesSection } from './sections/PricesSection';
import { RoutingSection } from './sections/RoutingSection';
import { ToolingPaymentsSection } from './sections/ToolingPaymentsSection';
import type { SectionProps } from './sections/common';

interface Props {
  project: SampleProject;
  update: (fn: (p: SampleProject) => void) => void;
  result: EngineResult;
  customers?: string[];
}

interface NavItem {
  id: string;
  label: string;
  component: ComponentType<SectionProps>;
  pale?: boolean;
}

interface NavGroup {
  title: string;
  items: NavItem[];
}

const groups: NavGroup[] = [
  {
    title: 'Проект',
    items: [
      { id: 'project', label: 'Проект и сценарии', component: ProjectSection },
      { id: 'wacc', label: 'WACC', component: WaccSection },
      { id: 'macro', label: 'Макро', component: MacroSection },
    ],
  },
  {
    title: 'Продукт',
    items: [
      { id: 'products', label: 'Продукты', component: ProductsSection },
      { id: 'volumes', label: 'Объёмы', component: VolumesSection },
      {
        id: 'capacity',
        label: 'Мощности',
        component: CapacitySection,
        pale: true,
      },
      { id: 'prices', label: 'Цены и индексация', component: PricesSection },
      { id: 'materials', label: 'Материалы и БОМ', component: MaterialsSection },
      {
        id: 'routing',
        label: 'Техпроцесс',
        component: RoutingSection,
        pale: true,
      },
    ],
  },
  {
    title: 'Затраты',
    items: [
      { id: 'personnel', label: 'Персонал', component: PersonnelSection },
      { id: 'overhead', label: 'Производственные накладные', component: OverheadSection },
      { id: 'sga', label: 'Коммерческие и административные', component: SgaSection },
      { id: 'capex', label: 'CAPEX и амортизация', component: CapexSection },
      { id: 'tooling_payments', label: 'Оснастка', component: ToolingPaymentsSection },
    ],
  },
  {
    title: 'Финансы',
    items: [
      { id: 'funding', label: 'Источники финансирования', component: FundingSection },
      { id: 'wc', label: 'Оборотный капитал', component: WorkingCapitalSection },
      { id: 'taxes', label: 'Налоги', component: TaxesSection },
    ],
  },
  {
    title: 'Прочее',
    items: [
      { id: 'other', label: 'Прочие доходы/расходы', component: OtherSection },
      { id: 'launch', label: 'Запуск и разработка', component: LaunchSection },
      { id: 'tooling', label: 'Оснастка и НИОКР', component: ToolingSection },
      { id: 'grants', label: 'Гранты', component: GrantsSection },
      { id: 'terminal', label: 'Терминал и контингенси', component: TerminalSection },
    ],
  },
];

export function InputsPanel({ project, update, result, customers }: Props) {
  const [active, setActive] = useState('project');
  const allItems = groups.flatMap((g) => g.items);
  const Active = allItems.find((item) => item.id === active)?.component ?? ProjectSection;

  return (
    <div className="inputs-layout">
      <aside className="input-nav">
        {groups.map((group) => (
          <div className="input-nav-group" key={group.title}>
            <h4>{group.title}</h4>
            {group.items.map((item) => (
              <button
                key={item.id}
                className={[
                  active === item.id ? 'active' : '',
                  item.pale ? 'nav-item-pale' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                onClick={() => setActive(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
        ))}
      </aside>

      <div className="input-content">
        <Active
          project={project}
          update={update}
          result={result}
          customers={customers}
        />
      </div>
    </div>
  );
}
