import { useMemo, useState } from 'react';
import sampleData from '../data/sample-project.json';
import { runModel } from './engine';
import type { SampleProject } from './types';
import { InputsPanel } from './ui/InputsPanel';
import { ReportsPanel } from './ui/ReportsPanel';
import { TechnicalPanel } from './ui/TechnicalPanel';
import { yearsOf } from './ui/utils';

const initial = sampleData as unknown as SampleProject;

export default function App() {
  const [project, setProject] = useState<SampleProject>(() => structuredClone(initial));
  const [tab, setTab] = useState<'reports' | 'inputs' | 'technical'>('reports');
  const [scenarioId, setScenarioId] = useState('base');

  const result = useMemo(() => runModel(project, scenarioId), [project, scenarioId]);
  const years = yearsOf(project);

  const update = (fn: (p: SampleProject) => void) => {
    setProject((prev) => {
      const next = structuredClone(prev);
      fn(next);
      return next;
    });
  };

  return (
    <div className="app">
      <header className="topbar">
        <div>
          <h1>{project.project.name}</h1>
          <div className="muted">
            {years[0]}–{years[years.length - 1]} · {project.project.currency} ·{' '}
            {project.project.unit}
          </div>
        </div>
        <nav className="tabs">
          <select
            className="scenario"
            value={scenarioId}
            onChange={(e) => setScenarioId(e.target.value)}
            title="Сценарий"
          >
            {(project.scenarios ?? []).map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <button
            className={tab === 'reports' ? 'active' : ''}
            onClick={() => setTab('reports')}
          >
            Отчёты
          </button>
          <button
            className={tab === 'inputs' ? 'active' : ''}
            onClick={() => setTab('inputs')}
          >
            Ввод данных
          </button>
          <button
            className={tab === 'technical' ? 'active' : ''}
            onClick={() => setTab('technical')}
          >
            Техническая
          </button>
          <button
            className="ghost"
            onClick={() => {
              setProject(structuredClone(initial));
              setScenarioId('base');
            }}
          >
            Сбросить
          </button>
        </nav>
      </header>

      {tab === 'reports' ? (
        <ReportsPanel result={result} />
      ) : tab === 'inputs' ? (
        <InputsPanel project={project} update={update} result={result} />
      ) : (
        <TechnicalPanel />
      )}
    </div>
  );
}
