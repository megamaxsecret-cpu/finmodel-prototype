import logoRa from '../assets/logo-ra.png';

export function StartPage({
  onOpen,
}: {
  onOpen: (tool: 'portfolio' | 'finance' | 'crm' | 'operations') => void;
}) {
  return (
    <main className="start-page">
      <div className="start-page-head">
        <img
          className="start-page-logo"
          src={logoRa}
          alt="Точные автокомпоненты"
        />
        <h1 className="start-page-title">
          <span className="start-page-title-gray">Экосистема</span>{' '}
          <span className="start-page-title-dark">Точные</span>{' '}
          <span className="start-page-title-red">Автокомпоненты</span>
        </h1>
        <p className="muted">
          Объединяем инвестиции, финансы и операционную деятельность в единую
          цифровую среду, которая превращает стратегические решения в
          измеримый результат.
        </p>
      </div>

      <div className="start-modules start-modules-four">
        <button
          type="button"
          className="start-module"
          onClick={() => onOpen('portfolio')}
        >
          <span className="start-icon" aria-hidden="true">
            <svg viewBox="0 0 64 64" fill="none">
              <rect x="12" y="12" width="40" height="44" rx="6" />
              <path d="M24 9h16a3 3 0 0 1 3 3v5H21v-5a3 3 0 0 1 3-3Z" />
              <path d="M22 28l3 3 6-6" />
              <path d="M36 28h10" />
              <path d="M22 40l3 3 6-6" />
              <path d="M36 40h10" />
              <path d="M22 50h24" />
            </svg>
          </span>
          <span className="start-module-title">
            Управление инвестпроектами
          </span>
          <span className="start-module-desc">
            Реестр проектов, паспорта, экономика, сроки, риски и приоритеты
          </span>
          <span className="start-module-arrow">Открыть →</span>
        </button>

        <button
          type="button"
          className="start-module"
          onClick={() => onOpen('finance')}
        >
          <span className="start-icon" aria-hidden="true">
            <svg viewBox="0 0 64 64" fill="none">
              <rect x="8" y="10" width="48" height="44" rx="6" />
              <path d="M16 42V30M25 42V23M34 42V27M43 42V18M52 42V12" />
              <path d="M14 44h36" />
              <path d="M16 22l9-6 9 4 12-8" />
              <circle cx="46" cy="12" r="3" />
            </svg>
          </span>
          <span className="start-module-title">Финансовый модуль</span>
          <span className="start-module-desc">
            Ввод данных, расчёт, отчёты P&L, Cash Flow, FCFF/FCFE и баланс
          </span>
          <span className="start-module-arrow">Открыть →</span>
        </button>

        <button
          type="button"
          className="start-module start-module-placeholder"
          onClick={() => onOpen('crm')}
        >
          <span className="start-module-badge">Скоро</span>
          <span className="start-icon" aria-hidden="true">
            <svg viewBox="0 0 64 64" fill="none">
              <path d="M10 14h44v26H31L20 49V40H10V14Z" />
              <circle cx="23" cy="25" r="4" />
              <circle cx="41" cy="25" r="4" />
              <path d="M16 35c2-3 4.5-5 7-5s5 2 7 5M34 35c2-3 4.5-5 7-5s5 2 7 5" />
            </svg>
          </span>
          <span className="start-module-title">CRM</span>
          <span className="start-module-desc">
            Взаимодействие с заказчиками, запросы и история коммуникаций
          </span>
          <span className="start-module-arrow">Раздел в разработке</span>
        </button>

        <button
          type="button"
          className="start-module start-module-placeholder"
          onClick={() => onOpen('operations')}
        >
          <span className="start-module-badge">Скоро</span>
          <span className="start-icon" aria-hidden="true">
            <svg viewBox="0 0 64 64" fill="none">
              <g transform="translate(8 8) scale(2)" strokeWidth={1.2}>
                <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
                <circle cx="12" cy="12" r="3" />
              </g>
            </svg>
          </span>
          <span className="start-module-title">Оперативное управление</span>
          <span className="start-module-desc">
            Производственные и операционные контуры в едином ритме
          </span>
          <span className="start-module-arrow">Раздел в разработке</span>
        </button>
      </div>
    </main>
  );
}

export function ModulePlaceholder({
  title,
  description,
  onBack,
  backLabel = '← Назад',
  eyebrow = 'Раздел в разработке',
}: {
  title: string;
  description: string;
  onBack?: () => void;
  backLabel?: string;
  eyebrow?: string;
}) {
  return (
    <main className="start-page module-placeholder-page">
      <div className="module-placeholder-card">
        {onBack && (
          <button
            type="button"
            className="module-placeholder-back"
            onClick={onBack}
          >
            {backLabel}
          </button>
        )}
        <div className="eyebrow">{eyebrow}</div>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
    </main>
  );
}
