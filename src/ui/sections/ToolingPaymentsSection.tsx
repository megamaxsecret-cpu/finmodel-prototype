import { yearsOf } from '../utils';
import { CapexPaymentsGrid } from './CapexPaymentsGrid';
import { SectionShell, type SectionProps } from './common';

const money = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 });

export function ToolingPaymentsSection({ project, update }: SectionProps) {
  const years = yearsOf(project);
  const toolingItems = project.capex.filter((c) => c.group === 'tooling');

  const totalPayments = toolingItems.reduce(
    (sum, c) =>
      sum +
      years.reduce(
        (inner, year) => inner + (c.payments?.[String(year)] ?? 0),
        0,
      ),
    0,
  );
  const totalAssets = toolingItems.reduce((sum, c) => sum + c.amount, 0);

  return (
    <SectionShell
      title="Оснастка"
      hint="Платежи по оснастке по годам. Стоимость, срок и ввод в эксплуатацию задаются в разделе «CAPEX и амортизация» (группа tooling)."
    >
      {toolingItems.length > 0 ? (
        <>
          <CapexPaymentsGrid
            project={project}
            update={update}
            items={toolingItems}
            assetHeader="Оснастка"
          />
          <p className="muted small">
            График платежей заменяет разовый платёж года затрат: если хотя бы
            одна ячейка заполнена, в денежный поток идут указанные суммы.
            Пустой график — платёж относится на год актива. «Сумма актива» —
            полная стоимость для амортизации.
          </p>
          <p className="muted small">
            Итого платежей: {money.format(totalPayments)} · стоимость активов:{' '}
            {money.format(totalAssets)}.
          </p>
        </>
      ) : (
        <p className="muted small">
          В CAPEX пока нет активов с группой <code>tooling</code>. Добавьте
          актив и выберите группу «tooling».
        </p>
      )}
    </SectionShell>
  );
}
