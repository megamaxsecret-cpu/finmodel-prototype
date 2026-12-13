import { useState } from 'react';

interface Term {
  abbr: string;
  full: string;
  description: string;
}

interface TermGroup {
  title: string;
  terms: Term[];
}

const groups: TermGroup[] = [
  {
    title: 'Отчёты и прибыль',
    terms: [
      {
        abbr: 'P&L',
        full: 'Profit and Loss statement',
        description: 'Отчёт о прибылях и убытках: выручка, затраты, прибыль.',
      },
      {
        abbr: 'CF',
        full: 'Cash Flow',
        description: 'Отчёт о денежных потоках: операционный, инвестиционный и финансовый.',
      },
      {
        abbr: 'BS',
        full: 'Balance Sheet',
        description: 'Баланс: активы = обязательства + капитал.',
      },
      {
        abbr: 'Revenue',
        full: 'Выручка',
        description: 'Доход от продажи продукции, оснастки и услуг НИОКР.',
      },
      {
        abbr: 'COGS',
        full: 'Cost of Goods Sold',
        description:
          'Себестоимость продаж. В модели — денежная себестоимость без амортизации.',
      },
      {
        abbr: 'Gross Profit',
        full: 'Валовая прибыль',
        description: 'Выручка минус денежная себестоимость.',
      },
      {
        abbr: 'SGA',
        full: 'Selling, General and Administrative',
        description: 'Коммерческие, общие и административные расходы.',
      },
      {
        abbr: 'EBITDA',
        full: 'Earnings Before Interest, Taxes, Depreciation and Amortization',
        description: 'Прибыль до процентов, налогов и амортизации.',
      },
      {
        abbr: 'EBIT',
        full: 'Earnings Before Interest and Taxes',
        description: 'Прибыль до процентов и налога на прибыль.',
      },
      {
        abbr: 'EBT',
        full: 'Earnings Before Tax',
        description: 'Прибыль до налога на прибыль.',
      },
      {
        abbr: 'D&A',
        full: 'Depreciation and Amortization',
        description: 'Амортизация основных средств и нематериальных активов.',
      },
      {
        abbr: 'Net Profit',
        full: 'Чистая прибыль',
        description: 'Прибыль после всех расходов, процентов и налогов.',
      },
      {
        abbr: 'OPEX',
        full: 'Operating Expenses',
        description: 'Операционные расходы периода.',
      },
      {
        abbr: 'CAPEX',
        full: 'Capital Expenditure',
        description: 'Капитальные затраты: оборудование, здания, оснастка, НМА.',
      },
    ],
  },
  {
    title: 'Денежные потоки и оценка',
    terms: [
      {
        abbr: 'CFO',
        full: 'Cash Flow from Operations',
        description: 'Операционный денежный поток: прибыль + амортизация − изменение оборотного капитала.',
      },
      {
        abbr: 'CFI',
        full: 'Cash Flow from Investing',
        description: 'Инвестиционный поток: CAPEX, продажа активов, терминальная стоимость.',
      },
      {
        abbr: 'CFF',
        full: 'Cash Flow from Financing',
        description: 'Финансовый поток: equity, выборка и погашение долга, гранты.',
      },
      {
        abbr: 'FCF',
        full: 'Free Cash Flow',
        description:
          'Свободный поток в модели: CFO + CFI, после процентов и до финансирования.',
      },
      {
        abbr: 'FCFF',
        full: 'Free Cash Flow to Firm',
        description:
          'Поток фирмы (unlevered): FCF + проценты × (1 − налог). Дисконтируется по WACC.',
      },
      {
        abbr: 'FCFE',
        full: 'Free Cash Flow to Equity',
        description:
          'Поток на капитал (levered): FCF + выборка долга − погашение + гранты. Дисконтируется по стоимости equity.',
      },
      {
        abbr: 'NPV',
        full: 'Net Present Value',
        description: 'Чистая приведённая стоимость: сумма дисконтированных денежных потоков.',
      },
      {
        abbr: 'IRR',
        full: 'Internal Rate of Return',
        description: 'Внутренняя норма доходности: ставка, при которой NPV = 0.',
      },
      {
        abbr: 'XIRR',
        full: 'Extended Internal Rate of Return',
        description: 'IRR с учётом конкретных дат и day count actual/365.',
      },
      {
        abbr: 'PBP',
        full: 'Payback Period',
        description: 'Простой срок окупаемости: когда накопленный поток меняет знак.',
      },
      {
        abbr: 'DPBP',
        full: 'Discounted Payback Period',
        description: 'Дисконтированный срок окупаемости: то же по дисконтированному потоку.',
      },
      {
        abbr: 'DCF',
        full: 'Discounted Cash Flow',
        description: 'Метод оценки на дисконтированных денежных потоках.',
      },
      {
        abbr: 'WACC',
        full: 'Weighted Average Cost of Capital',
        description:
          'Средневзвешенная стоимость капитала: доля equity × Ke + доля долга × Kd × (1 − налог).',
      },
      {
        abbr: 'Ke',
        full: 'Cost of Equity',
        description:
          'Стоимость собственного капитала. В модели: безрисковая ставка + β × премия за риск + страновой риск.',
      },
      {
        abbr: 'Kd',
        full: 'Cost of Debt',
        description: 'Стоимость долга; после налога умножается на (1 − ставка налога).',
      },
      {
        abbr: 'CAPM',
        full: 'Capital Asset Pricing Model',
        description: 'Модель оценки капитальных активов, используемая для расчёта Ke.',
      },
      {
        abbr: 'TV',
        full: 'Terminal Value',
        description:
          'Стоимость на конец горизонта. В модели уменьшает NBV и приходит денежным потоком в CFI.',
      },
      {
        abbr: 'Salvage',
        full: 'Salvage Value',
        description: 'Ликвидационная стоимость активов в конце проекта.',
      },
    ],
  },
  {
    title: 'Финансирование и баланс',
    terms: [
      {
        abbr: 'Equity',
        full: 'Собственный капитал',
        description: 'Вклад акционеров в проект.',
      },
      {
        abbr: 'Debt',
        full: 'Долг',
        description: 'Долговое финансирование: кредиты, займы, лизинг.',
      },
      {
        abbr: 'Tranche',
        full: 'Транш',
        description: 'Отдельная часть финансирования со своими условиями.',
      },
      {
        abbr: 'Drawdown',
        full: 'Выборка',
        description: 'Получение кредита по графику.',
      },
      {
        abbr: 'Principal',
        full: 'Основной долг',
        description: 'Погашение тела кредита.',
      },
      {
        abbr: 'Interest',
        full: 'Проценты',
        description: 'Плата за пользование долгом.',
      },
      {
        abbr: 'Grace',
        full: 'Grace Period',
        description: 'Льготный период, когда основной долг не погашается.',
      },
      {
        abbr: 'Annuity',
        full: 'Аннуитет',
        description: 'Равные периодические платежи по кредиту.',
      },
      {
        abbr: 'Equal Principal',
        full: 'Равный основной долг',
        description: 'Равные суммы погашения тела кредита.',
      },
      {
        abbr: 'Bullet',
        full: 'Буллет',
        description: 'Погашение всего основного долга в конце срока.',
      },
      {
        abbr: 'Sculpted',
        full: 'Скульптурированный график',
        description: 'График погашения, подстроенный под денежный поток.',
      },
      {
        abbr: 'DSCR',
        full: 'Debt Service Coverage Ratio',
        description: 'Коэффициент покрытия обслуживания долга.',
      },
      {
        abbr: 'Grant',
        full: 'Грант',
        description: 'Безвозмездное или возвратное финансирование.',
      },
      {
        abbr: 'AR',
        full: 'Accounts Receivable',
        description: 'Дебиторская задолженность.',
      },
      {
        abbr: 'AP',
        full: 'Accounts Payable',
        description: 'Кредиторская задолженность.',
      },
      {
        abbr: 'Inventory',
        full: 'Запасы',
        description: 'Сырьё, незавершённое производство и готовая продукция.',
      },
      {
        abbr: 'WC',
        full: 'Working Capital',
        description: 'Оборотный капитал: AR + запасы − AP − НДС к уплате.',
      },
      {
        abbr: 'NBV',
        full: 'Net Book Value',
        description: 'Остаточная балансовая стоимость активов.',
      },
      {
        abbr: 'VAT',
        full: 'Value Added Tax',
        description:
          'НДС. В модели — справочная строка; на денежный поток влияет через лаг в оборотном капитале.',
      },
      {
        abbr: 'Loss Carryforward',
        full: 'Перенос убытков',
        description: 'Учёт убытков прошлых лет для уменьшения налога на прибыль.',
      },
      {
        abbr: 'Property Tax',
        full: 'Налог на имущество',
        description: 'Налог от средней остаточной стоимости имущества.',
      },
      {
        abbr: 'Contingency',
        full: 'Резерв на непредвиденные расходы',
        description: 'Надбавка к CAPEX; в модели капитализируется и амортизируется.',
      },
    ],
  },
  {
    title: 'Производство и затраты',
    terms: [
      {
        abbr: 'BOM',
        full: 'Bill of Materials',
        description: 'Спецификация материалов и комплектующих на единицу продукции.',
      },
      {
        abbr: 'Routing',
        full: 'Техпроцесс',
        description:
          'Маршрут операций с оборудованием, временем цикла, OEE и ФРВ. В текущей версии — справочно.',
      },
      {
        abbr: 'OEE',
        full: 'Overall Equipment Effectiveness',
        description:
          'Общая эффективность оборудования: доступность × производительность × качество.',
      },
      {
        abbr: 'FRV',
        full: 'Фонд рабочего времени',
        description: 'Доступные часы работы оборудования на одну смену.',
      },
      {
        abbr: 'Cycle time',
        full: 'Время цикла',
        description:
          'Net — чистое время на единицу; gross — с учётом OEE.',
      },
      {
        abbr: 'Probability factor',
        full: 'Фактор вероятности объёма клиента',
        description:
          'Наша оценка вероятности заявленного клиентом объёма. Расчётный объём = объём клиента × фактор / 100.',
      },
      {
        abbr: 'Scrap',
        full: 'Потери и брак',
        description: 'Доля отходов материала в БОМ.',
      },
      {
        abbr: 'Ramp-up',
        full: 'Кривая освоения',
        description:
          'Выход на проектную мощность по годам. В текущей версии — справочно.',
      },
      {
        abbr: 'Capacity',
        full: 'Мощность',
        description:
          'Максимальный выпуск продукции в год. В текущей версии — справочно, не ограничивает расчёт.',
      },
      {
        abbr: 'Utilization',
        full: 'Загрузка мощности',
        description: 'Доля использования мощности.',
      },
      {
        abbr: 'Machine Hours',
        full: 'Машино-часы',
        description: 'База для накладных с драйвером per_machine_hour.',
      },
      {
        abbr: 'Labor Hours',
        full: 'Нормо-часы',
        description: 'База для труда и накладных с драйвером per_labor_hour.',
      },
      {
        abbr: 'Direct Labor',
        full: 'Прямой труд',
        description: 'Труд, непосредственно связанный с производством.',
      },
      {
        abbr: 'Indirect Labor',
        full: 'Вспомогательный труд',
        description: 'Труд вспомогательных и обслуживающих подразделений.',
      },
      {
        abbr: 'Overhead',
        full: 'Производственные накладные',
        description: 'Энергия, ремонт, аренда, качество и другие накладные расходы.',
      },
      {
        abbr: 'Allocation',
        full: 'Аллокация',
        description: 'Отнесение затрат на проект, например доля SGA.',
      },
      {
        abbr: 'UoM',
        full: 'Unit of Measure',
        description: 'Единица измерения: шт, кг, ч, комплект.',
      },
      {
        abbr: 'Customer',
        full: 'Заказчик',
        description: 'Контрагент, для которого выпускается продукт.',
      },
      {
        abbr: 'Part Number',
        full: 'Номер детали',
        description: 'Идентификатор или артикул продукта у заказчика.',
      },
      {
        abbr: 'Tooling',
        full: 'Оснастка',
        description: 'Инструмент, пресс-формы, штампы и специальная оснастка.',
      },
      {
        abbr: 'R&D',
        full: 'Research and Development',
        description: 'НИОКР: исследования и разработки.',
      },
    ],
  },
  {
    title: 'Макро и индексация',
    terms: [
      {
        abbr: 'CPI',
        full: 'Consumer Price Index',
        description:
          'Индекс потребительских цен. Используется для индексации цен готовой продукции и зарплат.',
      },
      {
        abbr: 'PPI',
        full: 'Producer Price Index',
        description:
          'Индекс цен производителей. Используется для индексации стоимости материалов.',
      },
      {
        abbr: 'FX',
        full: 'Foreign Exchange',
        description:
          'Курс валют. В модели — USD_RUB, EUR_RUB, CNY_RUB. Валюта FX-части цены задаётся отдельно от валюты цены.',
      },
      {
        abbr: 'Key Rate',
        full: 'Ключевая ставка',
        description: 'Ставка центрального банка; ориентир для стоимости долга.',
      },
      {
        abbr: 'Wage Index',
        full: 'Индекс заработных плат',
        description: 'Индекс для ежегодной индексации окладов.',
      },
      {
        abbr: 'Indexation',
        full: 'Индексация',
        description: 'Пересчёт цен или затрат по выбранному индексу.',
      },
      {
        abbr: 'Price rule',
        full: 'Правило пересмотра цены',
        description:
          'Формула цены: базовая цена базового года, валюта цены, отдельная валюта FX-части, инфлируемая часть, FX-часть и годовые скидки.',
      },
      {
        abbr: 'Inflatable amount',
        full: 'Инфлируемая часть',
        description:
          'Абсолютная часть, задающая изменение цены к базовому году; не входит в сумму базовой цены.',
      },
      {
        abbr: 'Price currency',
        full: 'Валюта цены',
        description:
          'Валюта базовой цены, абсолютных частей и базы скидки. Пересчитывается в валюту проекта.',
      },
      {
        abbr: 'FX currency',
        full: 'Валюта FX-части',
        description:
          'Отдельная валюта, по разнице курса которой индексируется FX-часть цены.',
      },
      {
        abbr: 'FX amount',
        full: 'FX-часть',
        description:
          'Абсолютная часть в валюте FX, задающая изменение цены к базовому году; не входит в сумму базовой цены.',
      },
      {
        abbr: 'Discount base',
        full: 'База скидки',
        description: 'Абсолютная сумма, от которой рассчитывается обещанная скидка.',
      },
      {
        abbr: 'FX factor',
        full: 'FX-фактор',
        description:
          'Изменение курса FX-валюты к валюте цены относительно базового года: 1 + (курс года − курс базы) / курс базы.',
      },
      {
        abbr: 'Promised discount',
        full: 'Обещанная скидка',
        description: 'Скидка по годам, задаваемая в процентах от базы скидки.',
      },
      {
        abbr: 'Base Year',
        full: 'Базовый год',
        description: 'Год, к которому привязана базовая цена; в модели — 2026.',
      },
      {
        abbr: 'Floor / Cap',
        full: 'Нижний / верхний предел',
        description: 'Ограничения на величину индексации или ставки.',
      },
      {
        abbr: 'Lag',
        full: 'Лаг индексации',
        description: 'Задержка применения индекса к цене или затратам.',
      },
      {
        abbr: 'Scenario',
        full: 'Сценарий',
        description: 'Набор множителей к объёму, цене, затратам, CAPEX и ставке.',
      },
      {
        abbr: 'Base / Downside / Upside',
        full: 'Базовый / пессимистичный / оптимистичный',
        description: 'Три сценария проекта.',
      },
      {
        abbr: 'Scenario Multipliers',
        full: 'Множители сценария',
        description: 'Коэффициенты, применяемые к базовым данным сценария.',
      },
    ],
  },
  {
    title: 'Валюты, единицы и интерфейс',
    terms: [
      {
        abbr: 'RUB',
        full: 'Российский рубль',
        description: 'Базовая валюта проекта в эталонном примере.',
      },
      {
        abbr: 'USD',
        full: 'Доллар США',
        description: 'Валюта материала или проекта; пересчёт по USD_RUB.',
      },
      {
        abbr: 'EUR',
        full: 'Евро',
        description: 'Валюта материала или проекта; пересчёт по EUR_RUB.',
      },
      {
        abbr: 'CNY',
        full: 'Китайский юань',
        description: 'Валюта материала или проекта; пересчёт по CNY_RUB.',
      },
      {
        abbr: 'Thousand',
        full: 'Тысяча',
        description: 'Единица проекта: суммы в тыс. руб.',
      },
      {
        abbr: 'Unit',
        full: 'Единица',
        description: 'Натуральная единица измерения продукта или материала.',
      },
      {
        abbr: 'Project Card',
        full: 'Карточка проекта',
        description: 'Экран проекта в веб-инструменте с вводом и отчётами.',
      },
      {
        abbr: 'Product 360',
        full: 'Сводка по продукту',
        description:
          'Выручка, материалы, маржа, доля выручки, нормо- и машино-часы по продукту.',
      },
      {
        abbr: 'Lifecycle',
        full: 'Жизненный цикл',
        description: 'Стадии продукта: R&D → ramp-up → mature → phase-out.',
      },
      {
        abbr: 'Archived',
        full: 'Архивный статус',
        description: 'Продукт исключается из объёмов и расчёта.',
      },
      {
        abbr: 'Duplicate',
        full: 'Дублирование продукта',
        description:
          'Копирует паспорт, БОМ и техпроцесс выбранной строки; объёмы обнуляются.',
      },
      {
        abbr: 'Provenance',
        full: 'Источник данных',
        description: 'Файл, лист, ячейка или версия, откуда взято значение.',
      },
      {
        abbr: 'Golden Test',
        full: 'Эталонный тест',
        description: 'Тест, сверяющий расчёт с заранее известным эталоном.',
      },
    ],
  },
];

export function TechnicalPanel() {
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();

  const filtered = groups
    .map((group) => ({
      ...group,
      terms: group.terms.filter((term) =>
        `${term.abbr} ${term.full} ${term.description}`.toLowerCase().includes(q),
      ),
    }))
    .filter((group) => group.terms.length > 0);

  return (
    <div className="technical">
      <div className="technical-head">
        <h2>Техническая справка</h2>
        <p className="muted">
          Сокращения и термины, используемые в модели. Поиск работает по названию
          и описанию.
        </p>
        <input
          type="search"
          placeholder="Поиск: NPV, BOM, WACC, FCFF…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      {filtered.length === 0 && <p className="muted">Ничего не найдено.</p>}

      {filtered.map((group) => (
        <section className="report" key={group.title}>
          <h3>{group.title}</h3>
          <div className="term-list">
            {group.terms.map((term) => (
              <div className="term" key={`${group.title}-${term.abbr}`}>
                <div className="term-abbr">{term.abbr}</div>
                <div>
                  <div className="term-full">{term.full}</div>
                  <div className="term-desc">{term.description}</div>
                </div>
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
