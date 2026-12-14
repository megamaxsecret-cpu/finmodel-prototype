export function StartPage({
  onOpen,
}: {
  onOpen: (tool: 'portfolio' | 'finance') => void;
}) {
  return (
    <main className="start-page">
      <div className="start-page-head">
        <div className="eyebrow">Инвестиционный офис</div>
        <h1>Выберите инструмент</h1>
        <p className="muted">
          Два связанных модуля: управление портфелем проектов и финансовая
          модель. Данные из финансового модуля автоматически попадают в
          карточки проектов.
        </p>
      </div>

      <div className="start-modules">
        <button
          type="button"
          className="start-module"
          onClick={() => onOpen('portfolio')}
        >
          <span className="start-icon" aria-hidden="true">
            <svg viewBox="0 0 64 64" fill="none">
              <rect x="8" y="13" width="30" height="22" rx="4" />
              <rect x="18" y="23" width="34" height="23" rx="4" />
              <path d="M24 31h22M24 37h14" />
              <path d="M38 8l7 7-7 7" />
              <path d="M31 15h14" />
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
      </div>
    </main>
  );
}
