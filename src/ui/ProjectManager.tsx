import { useState } from 'react';
import type { EngineResult } from '../types';
import type { ProjectRecord, ProjectStore } from '../store';
import { fmt } from './utils';

interface Props {
  store: ProjectStore;
  activeProject: ProjectRecord;
  scenarioId: string;
  result: EngineResult;
  initialTab: 'projects' | 'versions';
  onClose: () => void;
  onSwitch: (id: string) => void;
  onCreate: (name: string) => void;
  onDuplicate: (id: string, name: string) => void;
  onRename: (id: string, name: string) => void;
  onDelete: (id: string) => void;
  onSaveVersion: (label: string) => void;
  onRestoreVersion: (id: string) => void;
  onDeleteVersion: (id: string) => void;
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatIrr(irr: number | null): string {
  return irr === null ? '—' : `${(irr * 100).toFixed(1).replace('.', ',')}%`;
}

export function ProjectManager({
  store,
  activeProject,
  scenarioId,
  result,
  initialTab,
  onClose,
  onSwitch,
  onCreate,
  onDuplicate,
  onRename,
  onDelete,
  onSaveVersion,
  onRestoreVersion,
  onDeleteVersion,
}: Props) {
  const [tab, setTab] = useState<'projects' | 'versions'>(initialTab);
  const [newName, setNewName] = useState(
    `Проект ${store.projects.length + 1}`,
  );
  const [versionLabel, setVersionLabel] = useState('');
  const [projectQuery, setProjectQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');

  const normalizedQuery = projectQuery.trim().toLowerCase();
  const filteredProjects = [...store.projects]
    .filter((project) =>
      project.data.project.name.toLowerCase().includes(normalizedQuery),
    )
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  const startRename = (project: ProjectRecord) => {
    setEditingId(project.id);
    setEditingName(project.data.project.name);
  };

  const saveRename = () => {
    if (!editingId) return;
    const name = editingName.trim();
    if (name) onRename(editingId, name);
    setEditingId(null);
    setEditingName('');
  };

  const currentMetrics = [
    { label: 'Выручка', value: fmt(result.totals.revenue) },
    { label: 'EBITDA', value: fmt(result.totals.ebitda) },
    { label: 'NPV', value: fmt(result.fcff.npv) },
    { label: 'IRR', value: formatIrr(result.fcff.irr) },
  ];

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label="Проекты и версии"
      >
        <div className="modal-head">
          <div>
            <h3>Проекты и версии</h3>
            <p className="muted small">
              Данные сохраняются автоматически. Сейчас используется браузерное
              хранилище; при подключении БД хранение станет серверным. Версия
              фиксирует входные данные, сценарий и ключевые метрики.
            </p>
          </div>
          <button
            type="button"
            className="modal-close"
            onClick={onClose}
            aria-label="Закрыть"
          >
            ×
          </button>
        </div>

        <div className="modal-tabs">
          <button
            type="button"
            className={tab === 'projects' ? 'active' : ''}
            onClick={() => setTab('projects')}
          >
            Проекты
          </button>
          <button
            type="button"
            className={tab === 'versions' ? 'active' : ''}
            onClick={() => setTab('versions')}
          >
            Версии расчётов
          </button>
        </div>

        <div className="modal-body">
          {tab === 'projects' ? (
            <>
              <div className="create-row">
                <input
                  value={newName}
                  onChange={(event) => setNewName(event.target.value)}
                  placeholder="Название нового проекта"
                />
                <button
                  type="button"
                  onClick={() => {
                    onCreate(newName.trim() || 'Новый проект');
                    setNewName(`Проект ${store.projects.length + 2}`);
                  }}
                >
                  Новый проект
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onDuplicate(
                      activeProject.id,
                      newName.trim() || `${activeProject.data.project.name} (копия)`,
                    )
                  }
                >
                  Дублировать текущий
                </button>
              </div>

              <div className="search-row">
                <input
                  value={projectQuery}
                  onChange={(event) => setProjectQuery(event.target.value)}
                  placeholder="Поиск проекта по названию"
                  aria-label="Поиск проекта по названию"
                />
                <span className="muted small">
                  {filteredProjects.length} из {store.projects.length}
                </span>
              </div>

              <div className="project-list">
                {filteredProjects.length === 0 && (
                  <p className="muted small">Проекты не найдены.</p>
                )}
                {filteredProjects.map((project) => (
                  <div
                    key={project.id}
                    className={`project-row ${
                      project.id === activeProject.id ? 'active' : ''
                    }`}
                  >
                    <div className="project-info">
                      {editingId === project.id ? (
                        <div className="inline-edit">
                          <input
                            value={editingName}
                            onChange={(event) =>
                              setEditingName(event.target.value)
                            }
                            onKeyDown={(event) => {
                              if (event.key === 'Enter') saveRename();
                              if (event.key === 'Escape') setEditingId(null);
                            }}
                            autoFocus
                          />
                          <button type="button" onClick={saveRename}>
                            Сохранить
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                          >
                            Отмена
                          </button>
                        </div>
                      ) : (
                        <>
                          <div className="project-name">
                            {project.data.project.name}
                            {project.id === activeProject.id && (
                              <span className="badge">активный</span>
                            )}
                          </div>
                          <div className="muted small">
                            Обновлён {formatDate(project.updatedAt)} · версий:{' '}
                            {project.versions.length}
                          </div>
                        </>
                      )}
                    </div>

                    <div className="project-actions">
                      {project.id !== activeProject.id && (
                        <button
                          type="button"
                          onClick={() => onSwitch(project.id)}
                        >
                          Открыть
                        </button>
                      )}
                      {editingId !== project.id && (
                        <button
                          type="button"
                          onClick={() => startRename(project)}
                        >
                          Переименовать
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          onDuplicate(
                            project.id,
                            `${project.data.project.name} (копия)`,
                          )
                        }
                      >
                        Дублировать
                      </button>
                      <button
                        type="button"
                        className="danger"
                        disabled={store.projects.length <= 1}
                        onClick={() => onDelete(project.id)}
                      >
                        Удалить
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <>
              <div className="version-current">
                <div>
                  <div className="project-name">
                    {activeProject.data.project.name}
                  </div>
                  <div className="muted small">
                    Активный сценарий: {scenarioId}
                  </div>
                </div>
                <div className="version-metrics">
                  {currentMetrics.map((metric) => (
                    <span key={metric.label}>
                      {metric.label}: <b>{metric.value}</b>
                    </span>
                  ))}
                </div>
              </div>

              <div className="create-row">
                <input
                  value={versionLabel}
                  onChange={(event) => setVersionLabel(event.target.value)}
                  placeholder="Название версии (необязательно)"
                />
                <button
                  type="button"
                  onClick={() => {
                    onSaveVersion(versionLabel.trim());
                    setVersionLabel('');
                  }}
                >
                  Сохранить версию
                </button>
              </div>

              {activeProject.versions.length === 0 ? (
                <p className="muted small">
                  Версий пока нет. Сохраните текущий расчёт, чтобы вернуться к
                  нему позже.
                </p>
              ) : (
                <div className="version-list">
                  {activeProject.versions.map((version) => (
                    <div className="version-row" key={version.id}>
                      <div>
                        <div className="project-name">{version.label}</div>
                        <div className="muted small">
                          {formatDate(version.createdAt)} · сценарий:{' '}
                          {version.scenarioId}
                        </div>
                        <div className="version-metrics">
                          <span>
                            Выручка: <b>{fmt(version.metrics.revenue)}</b>
                          </span>
                          <span>
                            EBITDA: <b>{fmt(version.metrics.ebitda)}</b>
                          </span>
                          <span>
                            NPV: <b>{fmt(version.metrics.npv)}</b>
                          </span>
                          <span>
                            IRR: <b>{formatIrr(version.metrics.irr)}</b>
                          </span>
                        </div>
                      </div>
                      <div className="project-actions">
                        <button
                          type="button"
                          onClick={() => onRestoreVersion(version.id)}
                        >
                          Загрузить
                        </button>
                        <button
                          type="button"
                          className="danger"
                          onClick={() => onDeleteVersion(version.id)}
                        >
                          Удалить
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <p className="muted small">
                При загрузке версии текущие входные данные проекта заменяются
                сохранёнными. В браузерном режиме содержимое загруженных
                документов между сессиями не сохраняется.
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
