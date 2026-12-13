import { useState } from 'react';
import type { PriceRule, Product } from '../../types';
import { InputGrid, type GridColumn, type GridRow } from '../InputGrid';
import { ReadOnlyTable, SectionShell, type SectionProps } from './common';
import { fmt, yearsOf } from '../utils';

const CURRENCY_OPTIONS = ['RUB', 'USD', 'EUR', 'CNY'];

export function PricesSection({ project, update, result }: SectionProps) {
  const years = yearsOf(project);
  const currencyOptions = Array.from(
    new Set([project.project.currency, ...CURRENCY_OPTIONS]),
  );
  const [previewId, setPreviewId] = useState(project.products[0]?.id ?? '');

  const ensureRule = (product: Product): PriceRule => {
    if (!product.price_rule) {
      product.price_rule = {
        index_indicator: product.price_index,
        price_currency: project.project.currency,
        fx_currency: project.project.currency,
        inflatable_amount: product.base_price,
        fx_amount: 0,
        discount_base_amount: product.base_price,
        discounts: years.map(() => 0),
      };
    }

    if (product.price_rule.discounts.length !== years.length) {
      product.price_rule.discounts = years.map(
        (_, i) => product.price_rule?.discounts[i] ?? 0,
      );
    }

    return product.price_rule;
  };

  const ruleRows: GridRow[] = project.products.map((p) => {
    const rule = p.price_rule;
    const inflatable = rule?.inflatable_amount ?? p.base_price;
    const fxAmount = rule?.fx_amount ?? 0;
    const discountBase = rule?.discount_base_amount ?? p.base_price;
    return {
      id: p.id,
      code: p.id,
      name: p.name,
      base_price: p.base_price,
      price_currency: rule?.price_currency ?? project.project.currency,
      index_indicator: rule?.index_indicator ?? p.price_index,
      fx_currency: rule?.fx_currency ?? project.project.currency,
      inflatable_amount: inflatable,
      fx_amount: fxAmount,
      discount_base_amount: discountBase,
    };
  });

  const ruleColumns: GridColumn[] = [
    { field: 'code', header: 'Код', width: 60, minWidth: 50 },
    { field: 'name', header: 'Продукт', width: 140 },
    {
      field: 'base_price',
      header: 'База цена',
      editable: true,
      numeric: true,
      width: 110,
    },
    {
      field: 'price_currency',
      header: 'Валюта цены',
      editable: true,
      options: currencyOptions,
      width: 110,
    },
    {
      field: 'index_indicator',
      header: 'Индекс',
      editable: true,
      options: ['CPI', 'PPI'],
      width: 90,
    },
    {
      field: 'fx_currency',
      header: 'Валюта FX',
      editable: true,
      options: currencyOptions,
      width: 105,
    },
    {
      field: 'inflatable_amount',
      header: 'Инфл. часть',
      editable: true,
      numeric: true,
      width: 120,
    },
    {
      field: 'fx_amount',
      header: 'FX-часть, валюта FX',
      editable: true,
      numeric: true,
      width: 150,
    },
    {
      field: 'discount_base_amount',
      header: 'База скидки',
      editable: true,
      numeric: true,
      width: 130,
    },
  ];

  const onRuleChange = (id: string, field: string, value: unknown) => {
    update((p) => {
      const product = p.products.find((x) => x.id === id);
      if (!product) return;
      const rule = ensureRule(product);

      if (field === 'base_price') {
        const previousBase = product.base_price;
        product.base_price = Number(value);
        if (rule.inflatable_amount === previousBase && rule.fx_amount === 0) {
          rule.inflatable_amount = product.base_price;
        }
        if (rule.discount_base_amount === previousBase) {
          rule.discount_base_amount = product.base_price;
        }
      } else if (field === 'index_indicator') {
        rule.index_indicator = String(value);
        product.price_index = String(value);
      } else if (field === 'price_currency') {
        rule.price_currency = String(value);
      } else if (field === 'fx_currency') {
        rule.fx_currency = String(value);
      } else if (field === 'inflatable_amount') {
        rule.inflatable_amount = Number(value);
      } else if (field === 'fx_amount') {
        rule.fx_amount = Number(value);
      } else if (field === 'discount_base_amount') {
        rule.discount_base_amount = Number(value);
      }
    });
  };

  const discountRows: GridRow[] = project.products.map((p) => {
    const row: GridRow = { id: p.id, code: p.id, name: p.name };
    years.forEach((year, i) => {
      row[`d${year}`] = p.price_rule?.discounts?.[i] ?? 0;
    });
    return row;
  });

  const discountColumns: GridColumn[] = [
    { field: 'code', header: 'Код', width: 60, minWidth: 50 },
    { field: 'name', header: 'Продукт', width: 140 },
    ...years.map((year) => ({
      field: `d${year}`,
      header: String(year),
      editable: true,
      numeric: true,
      width: 90,
    })),
  ];

  const onDiscountChange = (id: string, field: string, value: unknown) => {
    const year = Number(field.slice(1));
    update((p) => {
      const product = p.products.find((x) => x.id === id);
      if (!product) return;
      const rule = ensureRule(product);
      const idx = year - p.project.start_year;
      if (idx >= 0 && idx < rule.discounts.length) {
        rule.discounts[idx] = Number(value);
      }
    });
  };

  const previewProduct =
    project.products.find((p) => p.id === previewId) ?? project.products[0];
  const previewRule = previewProduct?.price_rule;
  const previewBasePrice = previewProduct?.base_price ?? 0;
  const previewInflatable =
    previewRule?.inflatable_amount ?? previewBasePrice;
  const previewFxAmount = previewRule?.fx_amount ?? 0;
  const previewDiscountBase =
    previewRule?.discount_base_amount ?? previewBasePrice;
  const previewPriceCurrency =
    previewRule?.price_currency ?? project.project.currency;
  const previewFxCurrency =
    previewRule?.fx_currency ?? project.project.currency;
  const projectCurrency = project.project.currency;
  const fxPairLabel = `${previewFxCurrency}/${previewPriceCurrency}`;
  const priceMultiplier =
    project.scenarios?.find(
      (scenario) => scenario.id === result?.scenarioId,
    )?.price_multiplier ?? 1;

  const previewRows = years.map((year) => {
    const metric = result?.productMetrics
      .find((metricYear) => metricYear.year === year)
      ?.products.find((item) => item.productId === previewProduct?.id);

    const indexFactor = metric?.indexFactor ?? 1;
    const fxFactor = metric?.fxFactor ?? 1;
    const baseFxRate = metric?.baseFxRate ?? 1;
    const currentFxRate = metric?.currentFxRate ?? baseFxRate;
    const inflationChange = previewInflatable * (indexFactor - 1);
    const fxAmountInPrice = previewFxAmount * baseFxRate;
    const fxChange = fxAmountInPrice * (fxFactor - 1);
    const grossLocal =
      priceMultiplier *
      (previewBasePrice + inflationChange + fxChange);
    const grossPrice = metric?.grossPrice ?? grossLocal;
    const priceToProject = grossLocal !== 0 ? grossPrice / grossLocal : 1;

    return [
      year,
      previewBasePrice,
      previewInflatable,
      indexFactor,
      inflationChange,
      previewFxAmount,
      fxFactor,
      baseFxRate,
      currentFxRate,
      fxChange,
      priceMultiplier,
      grossLocal,
      priceToProject,
      grossPrice,
      previewDiscountBase,
      `${fmt(metric?.discountPct ?? 0)}%`,
      metric?.discountAmount ?? 0,
      metric?.price ?? 0,
    ];
  });

  return (
    <SectionShell
      title="Цены и индексация"
      hint="Цена = базовая цена + изменение инфляции + изменение FX − скидка. Инфлируемая и FX-части задают только изменение к базовой цене."
    >
      <h4 className="subhead">Правило пересмотра</h4>
      <InputGrid
        rows={ruleRows}
        columns={ruleColumns}
        onCellChange={onRuleChange}
        height={260}
      />
      <p className="muted small">
        Валюта цены определяет, в какой валюте заданы базовая цена,
        инфлируемая часть и база скидки. FX-часть задаётся в валюте FX и
        пересчитывается в валюту цены по курсу базового года. Базовая цена —
        цена базового года; инфлируемая и FX-части не суммируются в неё,
        а задают изменение: цена = базовая цена + инфлируемая часть ×
        (индекс − 1) + FX-часть в валюте цены × (FX-фактор − 1). Итоговая
        цена пересчитывается в валюту проекта. Сумма скидки = база скидки ×
        процент скидки. FX-фактор = 1 + (курс FX/цены года − курс FX/цены
        базового года) / курс FX/цены базового года; базовый год — первый
        год проекта. Курсы задаются во вкладке «Макро».
      </p>

      <h4 className="subhead">Обещанные скидки, %</h4>
      <InputGrid
        rows={discountRows}
        columns={discountColumns}
        onCellChange={onDiscountChange}
        height={220}
      />

      <h4 className="subhead">Предпросмотр цены</h4>
      <div className="toolbar">
        <label className="inline-field">
          Продукт:
          <select
            value={previewProduct?.id ?? ''}
            onChange={(e) => setPreviewId(e.target.value)}
          >
            {project.products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        {result && (
          <span className="muted small">Сценарий: {result.scenarioName}</span>
        )}
      </div>

      <ReadOnlyTable
        headers={[
          'Год',
          `Базовая цена, ${previewPriceCurrency}`,
          `Инфл. часть, ${previewPriceCurrency}`,
          'Индекс-фактор',
          `Изменение инфляции, ${previewPriceCurrency}`,
          `FX-часть, ${previewFxCurrency}`,
          'FX-фактор',
          `Курс ${fxPairLabel}, база`,
          `Курс ${fxPairLabel}, год`,
          `Изменение FX, ${previewPriceCurrency}`,
          'Множитель сценария',
          `Цена в ${previewPriceCurrency}`,
          `Курс ${previewPriceCurrency}/${projectCurrency}`,
          `Цена брутто, ${projectCurrency}`,
          `База скидки, ${previewPriceCurrency}`,
          'Скидка, %',
          `Сумма скидки, ${projectCurrency}`,
          `Цена нетто, ${projectCurrency}`,
        ]}
        rows={previewRows}
        formats={[
          'integer',
          'number',
          'number',
          'number',
          'number',
          'number',
          'number',
          'number',
          'number',
          'number',
          'number',
          'number',
          'number',
          'number',
          'number',
          'number',
          'number',
          'number',
        ]}
      />
      <p className="muted small">
        Базовая цена — цена базового года. Инфлируемая и FX-части задают
        только изменение: цена до множителя = базовая цена + изменение
        инфляции + изменение FX. Сумма частей не обязана равняться базовой
        цене. Затем применяется множитель сценария и пересчёт в валюту
        проекта. Скидка считается от базы скидки с тем же множителем.
      </p>
    </SectionShell>
  );
}
