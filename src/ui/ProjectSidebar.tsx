import { useEffect, useState } from 'react';
import type { ProjectRecord, ProjectStore } from '../store';

interface Props {
  store: ProjectStore;
  activeProject: ProjectRecord;
  onSwitch: (id: string) => void;
  onRestoreVersion: (projectId: string, versionId: string) => void;
  onOpenManager: (tab: 'projects' | 'versions') => void;
}

function shortDate(iso: string): string {
  return new Date(iso).toLocaleDateString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
  });
}

export function ProjectSidebar({
  store,
  activeProject,
  onSwitch,
  onRestoreVersion,
  onOpenManager,
}: Props) {
  const [expanded, setExpanded] = useState<Set<string>>(
    () => new Set([activeProject.id]),
  );

  useEffect(() => {
    setExpanded((prev) => {
      if (prev.has(activeProject.id)) return prev;
      const next = new Set(prev);
      next.add(activeProject.id);
      return next;
    });
  }, [activeProject.id]);

  const toggle = (id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <aside className="project-sidebar">
      <div className="sidebar-head">
        <div>
          <div className="sidebar-title">Проекты</div>
          <div className="muted small">Проекты и версии</div>
        </div>
        <button
          type="button"
          className="sidebar-icon"
          onClick={() => onOpenManager('projects')}
          title="Управление проектами"
          aria-label="Управление проектами"
        >
          ⋯
        </button>
      </div>

      <div className="project-tree">
        {store.projects.map((project) => {
          const isActive = project.id === activeProject.id;
          const isExpanded = expanded.has(project.id);
          const hasVersions = project.versions.length > 0;

          return (
            <div
              key={project.id}
              className={`tree-project ${isActive ? 'active' : ''}`}
            >
              <div className="tree-project-row">
                <button
                  type="button"
                  className="tree-toggle"
                  onClick={() => toggle(project.id)}
                  aria-expanded={isExpanded}
                  title={isExpanded ? 'Свернуть' : 'Развернуть'}
                >
                  {hasVersions ? (isExpanded ? '▾' : '▸') : '·'}
                </button>
                <button
                  type="button"
                  className="tree-project-name"
                  onClick={() => onSwitch(project.id)}
                  title={project.data.project.name}
                >
                  {project.data.project.name}
                </button>
                <span className="tree-count" title="Количество версий">
                  {project.versions.length}
                </span>
              </div>

              {isExpanded && (
                <div className="tree-versions">
                  {project.versions.length === 0 ? (
                    <div className="tree-empty">Нет версий</div>
                  ) : (
                    project.versions.map((version) => (
                      <button
                        key={version.id}
                        type="button"
                        className="tree-version"
                        onClick={() =>
                          onRestoreVersion(project.id, version.id)
                        }
                        title={`Загрузить версию «${version.label}»`}
                      >
                        <span className="tree-version-dot">•</span>
                        <span className="tree-version-label">
                          {version.label}
                        </span>
                        <span className="tree-version-date">
                          {shortDate(version.createdAt)}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <button
        type="button"
        className="sidebar-save-version"
        onClick={() => onOpenManager('versions')}
      >
        ＋ Версия текущего проекта
      </button>
      <button
        type="button"
        className="sidebar-manage"
        onClick={() => onOpenManager('projects')}
      >
        Управление проектами
      </button>
    </aside>
  );
}
