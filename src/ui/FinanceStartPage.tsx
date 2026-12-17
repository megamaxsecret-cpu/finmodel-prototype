export type FinanceSection = 'home' | 'investment' | 'budgeting' | 'operational';

export function FinanceStartPage({
  onOpen,
  onBackHome,
}: {
  onOpen: (section: Exclude<FinanceSection, 'home'>) => void;
  onBackHome: () => void;
}) {
  return (
    <main className="start-page finance-home">
      <button
        type="button"
        className="finance-home-back"
        onClick={onBackHome}
      >
        ← На главную
      </button>

      <div className="start-page-head">
        <div className="eyebrow">Финансовый модуль</div>
        <h1 className="start-page-title">Финансовый модуль</h1>
        <p className="muted">
          Выберите направление работы: инвестиционное моделирование,
          бюджетирование или оперативная отчётность.
        </p>
      </div>

      <div className="start-modules finance-home-modules">
        <button
          type="button"
          className="start-module"
          onClick={() => onOpen('investment')}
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
          <span className="start-module-title">
            Расчет инвестиционных проектов
          </span>
          <span className="start-module-desc">
            Финансовые модели проектов: ввод данных, отчёты P&amp;L и Cash
            Flow, баланс, мастер-данные и техническая информация
          </span>
          <span className="finance-home-card-sections">
            Отчёты · Ввод данных · Мастер-данные · Методика расчётов · Техническая
          </span>
          <span className="start-module-arrow">Открыть →</span>
        </button>

        <button
          type="button"
          className="start-module start-module-placeholder"
          onClick={() => onOpen('budgeting')}
        >
          <span className="start-module-badge">Скоро</span>
          <span className="start-icon" aria-hidden="true">
            <svg viewBox="0 0 64 64" fill="none">
              <rect x="8" y="14" width="48" height="38" rx="6" />
              <path d="M8 26h48" />
              <path d="M18 38h10M18 44h16" />
              <path d="M42 38h6M42 44h6" />
              <circle cx="46" cy="14" r="7" fill="#fff" />
              <path d="M43 14h6M46 11v6" />
            </svg>
          </span>
          <span className="start-module-title">Бюджетирование</span>
          <span className="start-module-desc">
            Планирование и контроль доходов и расходов, бюджеты ЦФО и анализ
            план-факт
          </span>
          <span className="start-module-arrow">Раздел в разработке</span>
        </button>

        <button
          type="button"
          className="start-module start-module-placeholder"
          onClick={() => onOpen('operational')}
        >
          <span className="start-module-badge">Скоро</span>
          <span className="start-icon" aria-hidden="true">
            <svg viewBox="0 0 64 64" fill="none">
              <rect x="10" y="8" width="44" height="48" rx="6" />
              <path d="M18 20h28M18 28h12M18 36h8M18 44h8" />
              <path d="M34 42l5-7 4 4 6-9" />
              <circle cx="34" cy="42" r="1.6" />
              <circle cx="45" cy="30" r="1.6" />
            </svg>
          </span>
          <span className="start-module-title">Оперативная отчетность</span>
          <span className="start-module-desc">
            Управленческая отчётность по операционной деятельности:
            показатели, отклонения и динамика
          </span>
          <span className="start-module-arrow">Раздел в разработке</span>
        </button>
      </div>
    </main>
  );
}
