import { useEffect, useMemo, useState } from 'react';
import sampleData from '../data/sample-project.json';
import logoRa from './assets/logo-ra.png';
import { runModel } from './engine';
import type { PortfolioData, SampleProject } from './types';
import {
  createBlankProjectRecord,
  createInitialStore,
  createProjectRecord,
  makeVersion,
  type ProjectStore,
} from './store';
import { projectStorage } from './storage';
import { InputsPanel } from './ui/InputsPanel';
import { MasterDataPanel } from './ui/MasterDataPanel';
import { MethodologyPanel } from './ui/MethodologyPanel';
import { PortfolioPanel } from './ui/PortfolioPanel';
import { ProjectManager } from './ui/ProjectManager';
import { ProjectSidebar } from './ui/ProjectSidebar';
import { ReportsPanel } from './ui/ReportsPanel';
import { ModulePlaceholder, StartPage } from './ui/StartPage';
import {
  FinanceStartPage,
  type FinanceSection,
} from './ui/FinanceStartPage';
import { TechnicalPanel } from './ui/TechnicalPanel';
import { yearsOf } from './ui/utils';

const initial = sampleData as unknown as SampleProject;

type StoreUpdater = (updater: (prev: ProjectStore) => ProjectStore) => void;

export default function App() {
  const [store, setStore] = useState<ProjectStore | null>(null);
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    let cancelled = false;
    projectStorage
      .load(initial)
      .then((loaded) => {
        if (!cancelled) setStore(loaded);
      })
      .catch((error) => {
        if (cancelled) return;
        setLoadError(
          error instanceof Error ? error.message : 'Не удалось загрузить проекты',
        );
        setStore(createInitialStore(initial));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!store) {
    return (
      <div className="app">
        <div className="muted">Загрузка проектов…</div>
        {loadError && <div className="save-error">{loadError}</div>}
      </div>
    );
  }

  const updateStore: StoreUpdater = (updater) => {
    setStore((prev) => (prev ? updater(prev) : prev));
  };

  return <Workspace store={store} setStore={updateStore} />;
}

function Workspace({
  store,
  setStore,
}: {
  store: ProjectStore;
  setStore: StoreUpdater;
}) {
  const activeProject =
    store.projects.find((project) => project.id === store.activeId) ??
    store.projects[0]!;
  const project = activeProject.data;

  const [tool, setTool] = useState<
    'home' | 'portfolio' | 'finance' | 'crm' | 'operations'
  >('home');
  const [financeSection, setFinanceSection] = useState<FinanceSection>('home');
  const [financeTab, setFinanceTab] = useState<
    'reports' | 'inputs' | 'master' | 'methodology' | 'technical'
  >('reports');
  const [scenarioId, setScenarioId] = useState(
    activeProject.scenarioId ?? 'base',
  );
  const [manager, setManager] = useState<'projects' | 'versions' | null>(null);
  const [saveError, setSaveError] = useState('');

  const result = useMemo(
    () => runModel(project, scenarioId),
    [project, scenarioId],
  );
  const years = yearsOf(project);

  useEffect(() => {
    setScenarioId(activeProject.scenarioId ?? 'base');
  }, [activeProject.id]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      projectStorage
        .save(store)
        .then((saved) => {
          setSaveError(saved.ok ? '' : saved.error ?? 'Ошибка сохранения');
        })
        .catch((error) => {
          setSaveError(
            error instanceof Error ? error.message : 'Ошибка сохранения',
          );
        });
    }, 350);
    return () => window.clearTimeout(timer);
  }, [store]);

  const update = (fn: (p: SampleProject) => void) => {
    setStore((prev) => {
      const active = prev.projects.find(
        (record) => record.id === prev.activeId,
      );
      if (!active) return prev;

      const data = structuredClone(active.data);
      fn(data);
      const now = new Date().toISOString();
      const portfolio =
        data.project.name !== active.portfolio.name
          ? { ...active.portfolio, name: data.project.name, updatedAt: now }
          : active.portfolio;
      return {
        ...prev,
        projects: prev.projects.map((record) =>
          record.id === active.id
            ? {
                ...record,
                data,
                portfolio,
                updatedAt: now,
              }
            : record,
        ),
      };
    });
  };

  const changeScenario = (id: string) => {
    setScenarioId(id);
    setStore((prev) => ({
      ...prev,
      projects: prev.projects.map((record) =>
        record.id === prev.activeId ? { ...record, scenarioId: id } : record,
      ),
    }));
  };

  const switchProject = (id: string) => {
    const target = store.projects.find((record) => record.id === id);
    setStore((prev) => ({ ...prev, activeId: id }));
    if (target) setScenarioId(target.scenarioId ?? 'base');
    setManager(null);
  };

  const createProject = (name: string) => {
    const record = createProjectRecord(initial, name);
    setStore((prev) => ({
      ...prev,
      projects: [...prev.projects, record],
      activeId: record.id,
    }));
    setScenarioId(record.scenarioId);
    setManager(null);
  };

  const createPortfolioProject = (portfolio: PortfolioData) => {
    const record = createBlankProjectRecord(initial, portfolio.name);
    record.portfolio = structuredClone(portfolio);
    record.data.project.name = portfolio.name;
    setStore((prev) => ({
      ...prev,
      projects: [...prev.projects, record],
      activeId: record.id,
    }));
    setScenarioId(record.scenarioId);
    setManager(null);
    setTool('portfolio');
    return record.id;
  };

  const updatePortfolio = (
    projectId: string,
    updater: (portfolio: PortfolioData) => void,
  ) => {
    setStore((prev) => ({
      ...prev,
      projects: prev.projects.map((record) => {
        if (record.id !== projectId) return record;
        const data = structuredClone(record.data);
        const portfolio = structuredClone(record.portfolio);
        updater(portfolio);
        if (portfolio.name && portfolio.name !== data.project.name) {
          data.project.name = portfolio.name;
        }
        return {
          ...record,
          data,
          portfolio,
          updatedAt: new Date().toISOString(),
        };
      }),
    }));
  };

  const duplicateProject = (id: string, name: string) => {
    const source = store.projects.find((record) => record.id === id);
    if (!source) return;

    const record = createProjectRecord(source.data, name, source.scenarioId);
    record.portfolio = {
      ...structuredClone(source.portfolio),
      name,
      code: `${source.portfolio.code}-COPY`,
      updatedAt: new Date().toISOString(),
    };
    setStore((prev) => ({
      ...prev,
      projects: [...prev.projects, record],
      activeId: record.id,
    }));
    setScenarioId(record.scenarioId);
    setManager(null);
  };

  const renameProject = (id: string, name: string) => {
    setStore((prev) => ({
      ...prev,
      projects: prev.projects.map((record) =>
        record.id === id
          ? {
              ...record,
              data: {
                ...record.data,
                project: { ...record.data.project, name },
              },
              portfolio: {
                ...record.portfolio,
                name,
                updatedAt: new Date().toISOString(),
              },
              updatedAt: new Date().toISOString(),
            }
          : record,
      ),
    }));
  };

  const deleteProject = (id: string) => {
    if (store.projects.length <= 1) return;
    if (!window.confirm('Удалить проект и все его версии?')) return;

    const remaining = store.projects.filter((record) => record.id !== id);
    setStore((prev) => ({
      ...prev,
      projects: prev.projects.filter((record) => record.id !== id),
      activeId: prev.activeId === id ? remaining[0].id : prev.activeId,
    }));

    if (activeProject.id === id) {
      setScenarioId(remaining[0].scenarioId ?? 'base');
    }
  };

  const saveVersion = (label: string) => {
    const version = makeVersion(
      result,
      project,
      scenarioId,
      label || `Версия ${activeProject.versions.length + 1}`,
    );
    setStore((prev) => ({
      ...prev,
      projects: prev.projects.map((record) =>
        record.id === prev.activeId
          ? { ...record, versions: [version, ...record.versions] }
          : record,
      ),
    }));
  };

  const restoreVersion = (projectId: string, versionId: string) => {
    const targetProject = store.projects.find(
      (record) => record.id === projectId,
    );
    const version = targetProject?.versions.find(
      (item) => item.id === versionId,
    );
    if (!targetProject || !version) return;
    if (
      !window.confirm(
        'Загрузить версию? Текущие входные данные проекта будут заменены.',
      )
    ) {
      return;
    }

    const restoredData = structuredClone(version.data);
    restoredData.project.name = targetProject.data.project.name;

    setStore((prev) => ({
      ...prev,
      projects: prev.projects.map((record) =>
        record.id === projectId
          ? {
              ...record,
              data: restoredData,
              scenarioId: version.scenarioId,
              updatedAt: new Date().toISOString(),
            }
          : record,
      ),
      activeId: projectId,
    }));
    setScenarioId(version.scenarioId);
    setManager(null);
  };

  const restoreActiveVersion = (versionId: string) => {
    restoreVersion(activeProject.id, versionId);
  };

  const deleteVersion = (versionId: string) => {
    if (!window.confirm('Удалить версию?')) return;
    setStore((prev) => ({
      ...prev,
      projects: prev.projects.map((record) =>
        record.id === prev.activeId
          ? {
              ...record,
              versions: record.versions.filter(
                (version) => version.id !== versionId,
              ),
            }
          : record,
      ),
    }));
  };

  const resetProject = () => {
    if (
      !window.confirm(
        'Сбросить текущий проект к шаблону? Сохранённые версии останутся.',
      )
    ) {
      return;
    }

    setStore((prev) => {
      const active = prev.projects.find(
        (record) => record.id === prev.activeId,
      );
      if (!active) return prev;

      const fresh = structuredClone(initial);
      fresh.project.name = active.data.project.name;
      return {
        ...prev,
        projects: prev.projects.map((record) =>
          record.id === active.id
            ? {
                ...record,
                data: fresh,
                scenarioId: 'base',
                updatedAt: new Date().toISOString(),
              }
            : record,
        ),
      };
    });
    setScenarioId('base');
  };

  return (
    <div className="app">
      <header className="topbar">
        <button
          type="button"
          className="brand"
          onClick={() => setTool('home')}
          title="На главную"
        >
          <img className="brand-logo" src={logoRa} alt="" aria-hidden="true" />
        </button>

        <nav className="topnav" aria-label="Инструменты">
          <button
            className={tool === 'home' ? 'active' : ''}
            onClick={() => setTool('home')}
          >
            Главная
          </button>
          <button
            className={tool === 'portfolio' ? 'active' : ''}
            onClick={() => setTool('portfolio')}
          >
            Управление инвестпроектами
          </button>
          <button
            className={tool === 'finance' ? 'active' : ''}
            onClick={() => {
              setTool('finance');
              setFinanceSection('home');
            }}
          >
            Финансовый модуль
          </button>
          <button
            className={tool === 'crm' ? 'active' : ''}
            onClick={() => setTool('crm')}
          >
            CRM
          </button>
          <button
            className={tool === 'operations' ? 'active' : ''}
            onClick={() => setTool('operations')}
          >
            Оперативное управление
          </button>
        </nav>

        <div className="user-chip">
          <span className="user-avatar">АС</span>
          <span className="user-text">
            <strong>Алексей Смирнов</strong>
            <small>Директор по развитию</small>
          </span>
        </div>
      </header>

      {tool === 'finance' && financeSection === 'investment' && (
        <div className="finance-invest-top">
          <button
            type="button"
            className="finance-section-back finance-section-back-icon"
            onClick={() => setFinanceSection('home')}
            title="Назад в Финансовый модуль"
            aria-label="Назад в Финансовый модуль"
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
              <path d="M19 12H5" />
              <path d="M12 19l-7-7 7-7" />
            </svg>
          </button>
          <nav
            className="finance-subnav"
            aria-label="Разделы расчета инвестиционных проектов"
          >
            <div className="finance-subnav-tabs">
              <button
                className={financeTab === 'reports' ? 'active' : ''}
                onClick={() => setFinanceTab('reports')}
              >
                Отчёты
              </button>
              <button
                className={financeTab === 'inputs' ? 'active' : ''}
                onClick={() => setFinanceTab('inputs')}
              >
                Ввод данных
              </button>
              <button
                className={financeTab === 'master' ? 'active' : ''}
                onClick={() => setFinanceTab('master')}
              >
                Мастер-данные
              </button>
              <button
                className={financeTab === 'methodology' ? 'active' : ''}
                onClick={() => setFinanceTab('methodology')}
              >
                Методика расчётов
              </button>
              <button
                className={financeTab === 'technical' ? 'active' : ''}
                onClick={() => setFinanceTab('technical')}
              >
                Техническая
              </button>
            </div>
            <div className="finance-subnav-actions">
              <span className="finance-project-name">
                {project.project.name}
                <small>
                  {years[0]}–{years[years.length - 1]} · {project.project.currency} ·{' '}
                  {project.project.unit}
                </small>
              </span>
              <select
                className="scenario"
                value={scenarioId}
                onChange={(event) => changeScenario(event.target.value)}
                title="Сценарий"
              >
                {(project.scenarios ?? []).map((scenario) => (
                  <option key={scenario.id} value={scenario.id}>
                    {scenario.name}
                  </option>
                ))}
              </select>
              <button className="ghost" onClick={resetProject}>
                Сбросить проект
              </button>
            </div>
          </nav>
        </div>
      )}

      {saveError && (
        <div className="save-error">
          Не удалось сохранить данные: {saveError}
        </div>
      )}

      {tool === 'home' && (
        <StartPage
          onOpen={(nextTool) => {
            setTool(nextTool);
            if (nextTool === 'finance') {
              setFinanceSection('home');
              setFinanceTab('reports');
            }
          }}
        />
      )}

      {tool === 'finance' && financeSection === 'home' && (
        <FinanceStartPage
          onBackHome={() => setTool('home')}
          onOpen={(section) => {
            setFinanceSection(section);
            if (section === 'investment') setFinanceTab('reports');
          }}
        />
      )}

      {tool === 'finance' && financeSection === 'budgeting' && (
        <ModulePlaceholder
          eyebrow="Финансовый модуль · Бюджетирование"
          title="Бюджетирование"
          description="Раздел пока пуст. Здесь появится планирование и контроль бюджета: доходы и расходы, бюджеты ЦФО, план-факт и сценарии бюджета."
          backLabel="← Финансовый модуль"
          onBack={() => setFinanceSection('home')}
        />
      )}

      {tool === 'finance' && financeSection === 'operational' && (
        <ModulePlaceholder
          eyebrow="Финансовый модуль · Оперативная отчетность"
          title="Оперативная отчетность"
          description="Раздел пока пуст. Здесь появится управленческая отчётность по операционной деятельности: ключевые показатели, отклонения, динамика и расшифровки."
          backLabel="← Финансовый модуль"
          onBack={() => setFinanceSection('home')}
        />
      )}

      {tool === 'crm' && (
        <ModulePlaceholder
          title="CRM"
          description="Раздел пока пуст. Здесь появится работа с заказчиками, запросами, коммуникациями и историей взаимодействия по проектам."
        />
      )}

      {tool === 'operations' && (
        <ModulePlaceholder
          title="Оперативное управление"
          description="Раздел пока пуст. Здесь будут собраны производственные и операционные контуры: план-факт, загрузка, исполнение и отклонения."
        />
      )}

      {tool === 'portfolio' && (
        <main className="workspace-main portfolio-tool">
          <PortfolioPanel
            store={store}
            activeProject={activeProject}
            onSwitch={switchProject}
            onCreate={createPortfolioProject}
            onUpdatePortfolio={updatePortfolio}
            onOpenModel={(projectId) => {
              switchProject(projectId);
              setTool('finance');
              setFinanceSection('investment');
              setFinanceTab('reports');
            }}
          />
        </main>
      )}

      {tool === 'finance' && financeSection === 'investment' && (
        <div className="workspace">
          <ProjectSidebar
            store={store}
            activeProject={activeProject}
            onSwitch={switchProject}
            onRestoreVersion={restoreVersion}
            onOpenManager={(managerTab) => setManager(managerTab)}
          />
          <main className="workspace-main">
            {financeTab === 'reports' ? (
              <ReportsPanel result={result} />
            ) : financeTab === 'inputs' ? (
              <InputsPanel
                key={activeProject.id}
                project={project}
                update={update}
                result={result}
                customers={activeProject.portfolio.customers}
              />
            ) : financeTab === 'master' ? (
              <MasterDataPanel
                project={project}
                update={update}
                result={result}
              />
            ) : financeTab === 'methodology' ? (
              <MethodologyPanel />
            ) : (
              <TechnicalPanel />
            )}
          </main>
        </div>
      )}

      {manager && (
        <ProjectManager
          store={store}
          activeProject={activeProject}
          scenarioId={scenarioId}
          result={result}
          initialTab={manager}
          onClose={() => setManager(null)}
          onSwitch={switchProject}
          onCreate={createProject}
          onDuplicate={duplicateProject}
          onRename={renameProject}
          onDelete={deleteProject}
          onSaveVersion={saveVersion}
          onRestoreVersion={restoreActiveVersion}
          onDeleteVersion={deleteVersion}
        />
      )}
    </div>
  );
}
