import { FieldList, ReadOnlyTable, SectionShell, type SectionProps } from './common';
import { fmt, yearsOf } from '../utils';

export function ProductsSection({ project }: SectionProps) {
  return (
    <SectionShell
      title="Продукты"
      hint="Номенклатура. Базовая цена редактируется во вкладке «Цены»."
    >
      <ReadOnlyTable
        headers={['Код', 'Название', 'UoM', 'Базовая цена', 'Индекс', 'Объём 2026']}
        rows={project.products.map((p) => [
          p.id,
          p.name,
          p.uom,
          p.base_price,
          p.price_index,
          p.volume_good[0] ?? 0,
        ])}
      />
    </SectionShell>
  );
}

export function MaterialsSection({ project }: SectionProps) {
  const bomRows = Object.entries(project.bom).flatMap(([product, items]) =>
    items.map((b) => [product, b.material, b.qty, b.scrap_pct]),
  );

  return (
    <SectionShell
      title="Материалы и БОМ"
      hint="Справочник материалов и расход на единицу продукции."
    >
      <h4 className="subhead">Материалы</h4>
      <ReadOnlyTable
        headers={['Код', 'Название', 'UoM', 'Базовая цена', 'Индекс']}
        rows={project.materials.map((m) => [m.id, m.name, m.uom, m.base_price, m.index])}
      />

      <h4 className="subhead">БОМ</h4>
      <ReadOnlyTable
        headers={['Продукт', 'Материал', 'Кол-во на ед.', 'Scrap, %']}
        rows={bomRows}
      />
    </SectionShell>
  );
}

export function RoutingSection({ project }: SectionProps) {
  const routing = project.routing ?? [];
  return (
    <SectionShell
      title="Техпроцесс"
      hint="Маршруты операций, нормо-часы и машино-часы на единицу продукции."
    >
      <ReadOnlyTable
        headers={['Продукт', 'Опер.', 'Операция', 'Нормо-часы/ед.', 'Маш.-часы/ед.']}
        rows={routing.map((r) => [
          r.product,
          r.operation_no,
          r.operation_name,
          r.run_time_min_per_unit / 60,
          r.machine_hours_per_unit,
        ])}
        formats={['number', 'integer', 'number', 'number', 'number']}
      />
    </SectionShell>
  );
}

export function OverheadSection({ project }: SectionProps) {
  return (
    <SectionShell
      title="Производственные накладные"
      hint="Статьи и драйверы: fixed, per unit, per machine hour, % от труда."
    >
      <ReadOnlyTable
        headers={['Статья', 'Драйвер', 'Значение']}
        rows={project.overhead.map((o) => [o.name, o.driver, o.value])}
      />
    </SectionShell>
  );
}

export function SgaSection({ project }: SectionProps) {
  return (
    <SectionShell
      title="Коммерческие и административные"
      hint="SGA-статьи и драйверы: fixed, % от выручки, per unit."
    >
      <ReadOnlyTable
        headers={['Статья', 'Драйвер', 'Значение']}
        rows={project.sga.map((s) => [s.name, s.driver, s.value])}
      />
    </SectionShell>
  );
}

export function FundingSection({ project }: SectionProps) {
  const years = yearsOf(project);
  const debt = project.funding.debt;

  const scheduleRows = years.map((year) => [
    year,
    debt.reduce((sum, t) => sum + (t.drawdown[String(year)] ?? 0), 0),
    debt.reduce((sum, t) => sum + (t.repayment_schedule?.[String(year)] ?? 0), 0),
  ]);

  const sourceRows = [
    ...project.funding.equity.map((e) => ['Equity', e.year, e.amount]),
    ...project.funding.grants.map((g) => ['Грант', g.year, g.amount]),
  ];

  return (
    <SectionShell
      title="Источники финансирования"
      hint="Транши, графики выборки и погашения, equity и гранты."
    >
      <h4 className="subhead">Транши</h4>
      <ReadOnlyTable
        headers={['ID', 'Тип', 'Сумма', 'Ставка', 'Срок', 'Льготный', 'Погашение']}
        rows={debt.map((t) => [
          t.id,
          'debt',
          t.amount,
          t.rate_pct,
          t.tenor,
          t.grace,
          t.repayment,
        ])}
        formats={['number', 'number', 'number', 'number', 'integer', 'integer', 'number']}
      />

      <h4 className="subhead">График долга</h4>
      <ReadOnlyTable
        headers={['Год', 'Выборка', 'Погашение']}
        rows={scheduleRows}
        formats={['integer', 'number', 'number']}
      />

      <h4 className="subhead">Equity и гранты</h4>
      <ReadOnlyTable
        headers={['Источник', 'Год', 'Сумма']}
        rows={sourceRows}
        formats={['number', 'integer', 'number']}
      />
    </SectionShell>
  );
}

export function WorkingCapitalSection({ project }: SectionProps) {
  const wc = project.working_capital;
  return (
    <SectionShell
      title="Оборотный капитал"
      hint="Дни оборота дебиторки, кредиторки и запасов; лаг уплаты НДС."
    >
      <FieldList
        items={[
          { label: 'Дебиторка, дней', value: fmt(wc.ar_days) },
          { label: 'Кредиторка, дней', value: fmt(wc.ap_days) },
          { label: 'Запасы, дней', value: fmt(wc.inventory_days) },
          { label: 'НДС, дней', value: fmt(project.tax.vat_wc_days ?? 0) },
        ]}
      />
    </SectionShell>
  );
}

export function TaxesSection({ project }: SectionProps) {
  const tax = project.tax;
  return (
    <SectionShell
      title="Налоги"
      hint="Налог на прибыль, имущество, НДС и перенос убытков."
    >
      <FieldList
        items={[
          { label: 'Налог на прибыль', value: `${fmt(tax.profit_pct)}%` },
          { label: 'Налог на имущество', value: `${fmt(tax.property_pct ?? 0)}%` },
          { label: 'НДС', value: `${fmt(tax.vat_pct ?? 0)}%` },
          { label: 'НДС возмещается', value: tax.vat_recoverable === false ? 'Нет' : 'Да' },
          { label: 'Цены включают НДС', value: tax.prices_include_vat ? 'Да' : 'Нет' },
          { label: 'НДС в WC, дней', value: fmt(tax.vat_wc_days ?? 0) },
          { label: 'Перенос убытков, лет', value: tax.loss_carryforward_years },
        ]}
      />
    </SectionShell>
  );
}

export function OtherSection({ project }: SectionProps) {
  const years = yearsOf(project);
  const rows = [
    ...project.other_income.map((o) => [
      `Доход: ${o.name}`,
      ...years.map((_, i) => o.amount[i] ?? 0),
    ]),
    ...project.other_expense.map((o) => [
      `Расход: ${o.name}`,
      ...years.map((_, i) => o.amount[i] ?? 0),
    ]),
  ];

  return (
    <SectionShell
      title="Прочие доходы и расходы"
      hint="Разовые и регулярные статьи вне основной операционной деятельности."
    >
      <ReadOnlyTable
        headers={['Статья', ...years.map(String)]}
        rows={rows}
      />
    </SectionShell>
  );
}

export function LaunchSection({ project }: SectionProps) {
  return (
    <SectionShell
      title="Запуск и разработка"
      hint="R&D, проектирование, испытания, сертификация, обучение, пуск."
    >
      <ReadOnlyTable
        headers={['Название', 'Год', 'Сумма', 'Тип']}
        rows={project.launch_dev.map((l) => [l.name, l.year, l.amount, l.treatment])}
        formats={['number', 'integer', 'number', 'number']}
      />
    </SectionShell>
  );
}

export function ToolingSection({ project }: SectionProps) {
  return (
    <SectionShell
      title="Оснастка и услуги НИОКР"
      hint="Отдельные потоки выручки: продажа оснастки и контрактные НИОКР."
    >
      <ReadOnlyTable
        headers={['Тип', 'Год', 'Выручка', 'Себестоимость']}
        rows={project.tooling_rd_revenue.map((t) => [
          t.type,
          t.year,
          t.revenue,
          t.cost,
        ])}
        formats={['number', 'integer', 'number', 'number']}
      />
    </SectionShell>
  );
}

export function GrantsSection({ project }: SectionProps) {
  return (
    <SectionShell
      title="Гранты"
      hint="Сумма, год получения и возвратность."
    >
      <ReadOnlyTable
        headers={['Год', 'Сумма', 'Возвратный']}
        rows={project.funding.grants.map((g) => [g.year, g.amount, g.repayable ? 'Да' : 'Нет'])}
        formats={['integer', 'number', 'number']}
      />
    </SectionShell>
  );
}

export function TerminalSection({ project }: SectionProps) {
  return (
    <SectionShell
      title="Терминал и контингенси"
      hint="Ликвидационная стоимость на конце горизонта и резерв на CAPEX."
    >
      <FieldList
        items={[
          { label: 'Terminal value, год', value: project.terminal_value.year },
          { label: 'Terminal value, сумма', value: fmt(project.terminal_value.amount) },
          { label: 'Contingency CAPEX', value: `${fmt(project.contingency.capex_pct)}%` },
        ]}
      />
    </SectionShell>
  );
}
