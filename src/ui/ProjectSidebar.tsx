import { useEffect, useRef, useState } from 'react';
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
  const [query, setQuery] = useState('');
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem('finmodel-sidebar-collapsed') === '1';
    } catch {
      return false;
    }
  });
  const [expanded, setExpanded] = useState<Set<string>>(
    () => new Set([activeProject.id]),
  );
  const asideRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const element = asideRef.current;
    if (!element) return;

    const updateOffset = () => {
      const top = Math.max(0, element.getBoundingClientRect().top);
      element.style.setProperty('--sidebar-top-offset', `${top}px`);
    };

    updateOffset();
    window.addEventListener('scroll', updateOffset, { passive: true });
    window.addEventListener('resize', updateOffset);
    return () => {
      window.removeEventListener('scroll', updateOffset);
      window.removeEventListener('resize', updateOffset);
    };
  }, [collapsed]);

  const normalizedQuery = query.trim().toLowerCase();
  const projects = [...store.projects]
    .filter((project) =>
      project.data.project.name.toLowerCase().includes(normalizedQuery),
    )
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  useEffect(() => {
    try {
      localStorage.setItem(
        'finmodel-sidebar-collapsed',
        collapsed ? '1' : '0',
      );
    } catch {
      // Настройка интерфейса не критична, если хранилище недоступно.
    }
  }, [collapsed]);

  useEffect(() => {
    setExpanded((prev) => {
      if (prev.has(activeProject.id)) return prev;
      const next = new Set(prev);
      next.add(activeProject.id);
      return next;
    });
  }, [activeProject.id]);

  if (collapsed) {
    return (
      <aside ref={asideRef} className="project-sidebar collapsed">
        <button
          type="button"
          className="sidebar-expand"
          onClick={() => setCollapsed(false)}
          title="Развернуть панель проектов"
          aria-label="Развернуть панель проектов"
          aria-expanded={false}
        >
          <span className="sidebar-spine-handle" aria-hidden="true">
            ›
          </span>
        </button>
      </aside>
    );
  }

  const toggle = (id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <aside ref={asideRef} className="project-sidebar">
      <div className="sidebar-head">
        <div>
          <div className="sidebar-title">Проекты</div>
          <div className="muted small">Проекты и версии</div>
        </div>
        <div className="sidebar-head-actions">
          <button
            type="button"
            className="sidebar-icon"
            onClick={() => setCollapsed(true)}
            title="Свернуть панель проектов"
            aria-label="Свернуть панель проектов"
            aria-expanded={true}
          >
            ‹
          </button>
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
      </div>

      <input
        className="sidebar-search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Поиск проекта"
        aria-label="Поиск проекта"
      />
      {normalizedQuery && (
        <div className="muted small sidebar-search-count">
          Найдено: {projects.length} из {store.projects.length}
        </div>
      )}

      <div className="project-tree">
        {projects.length === 0 && (
          <div className="tree-empty">Проекты не найдены</div>
        )}
        {projects.map((project) => {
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

      <div className="sidebar-footer">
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
      </div>
    </aside>
  );
}
