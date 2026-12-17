import { useState, type ChangeEvent } from 'react';
import type { PriceDocument, PriceRule, Product } from '../../types';
import { PRICE_DOCUMENT_TYPES } from '../../priceDocumentTypes';
import { InputGrid, type GridColumn, type GridRow } from '../InputGrid';
import { ReadOnlyTable, SectionShell, type SectionProps } from './common';
import { fmt, yearsOf } from '../utils';

const CURRENCY_OPTIONS = ['RUB', 'USD', 'EUR', 'CNY'];

function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 Б';
  const units = ['Б', 'КБ', 'МБ', 'ГБ'];
  const index = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1024)),
    units.length - 1,
  );
  const value = bytes / 1024 ** index;
  return `${index === 0 || value >= 10 ? Math.round(value) : value.toFixed(1)} ${
    units[index]
  }`;
}

function readPriceFile(
  file: File,
  documentType: string,
): Promise<PriceDocument> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () =>
      resolve({
        id:
          typeof crypto !== 'undefined' && 'randomUUID' in crypto
            ? crypto.randomUUID()
            : `${Date.now()}-${Math.random().toString(36).slice(2)}`,
        name: file.name,
        size: file.size,
        type: file.type || 'application/octet-stream',
        uploaded_at: new Date().toISOString(),
        document_type: documentType,
        data_url: typeof reader.result === 'string' ? reader.result : undefined,
      });
    reader.onerror = () =>
      resolve({
        id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
        name: file.name,
        size: file.size,
        type: file.type || 'application/octet-stream',
        uploaded_at: new Date().toISOString(),
        document_type: documentType,
      });
    reader.readAsDataURL(file);
  });
}

export function PricesSection({ project, update, result }: SectionProps) {
  const years = yearsOf(project);
  const currencyOptions = Array.from(
    new Set([project.project.currency, ...CURRENCY_OPTIONS]),
  );
  const [previewId, setPreviewId] = useState(project.products[0]?.id ?? '');
  const [documentType, setDocumentType] = useState<string>(
    PRICE_DOCUMENT_TYPES[0],
  );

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
      percent: true,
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

  const documents = project.price_documents ?? [];

  const onDocumentsSelected = async (
    event: ChangeEvent<HTMLInputElement>,
  ) => {
    const files = Array.from(event.target.files ?? []);
    if (files.length === 0) return;

    const uploaded = await Promise.all(
      files.map((file) => readPriceFile(file, documentType)),
    );
    update((p) => {
      p.price_documents = [...(p.price_documents ?? []), ...uploaded];
    });
    event.target.value = '';
  };

  const removeDocument = (id: string) => {
    update((p) => {
      p.price_documents = (p.price_documents ?? []).filter(
        (document) => document.id !== id,
      );
    });
  };

  const changeDocumentType = (id: string, type: string) => {
    update((p) => {
      const document = (p.price_documents ?? []).find(
        (item) => item.id === id,
      );
      if (document) document.document_type = type;
    });
  };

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
    const priceToProject = metric?.priceToProject ?? 1;
    const grossPrice = grossLocal * priceToProject;
    const discountPct = metric?.discountPct ?? 0;
    const discountLocal =
      previewDiscountBase * priceMultiplier * (discountPct / 100);
    const discountAmount = discountLocal * priceToProject;
    const netPrice = grossPrice - discountAmount;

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
      `${fmt(discountPct)}%`,
      discountAmount,
      netPrice,
    ];
  });

  return (
    <SectionShell
      title="Цены и индексация"
      hint="Цена = базовая цена + изменение инфляции + изменение FX − скидка. Инфлируемая и FX-части задают только изменение к базовой цене."
    >
      <div className="price-unit-note">
        <strong>Ввод цен — в рублях.</strong> В правиле цены и предпросмотре
        указываются фактические рубли, без деления на 1 000. В отчётах суммы
        по-прежнему выводятся в тыс. руб.
      </div>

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

      <div className="documents-block">
        <div className="documents-head">
          <label className="documents-label" htmlFor="price-documents">
            Документы по ценам
          </label>
          <span className="muted small">
            Любой формат · тип документа выбирается из справочника
          </span>
        </div>

        <div className="toolbar">
          <label className="inline-field">
            Тип документа:
            <select
              value={documentType}
              onChange={(event) => setDocumentType(event.target.value)}
            >
              {PRICE_DOCUMENT_TYPES.map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>
          </label>
          <input
            id="price-documents"
            type="file"
            multiple
            onChange={onDocumentsSelected}
          />
        </div>

        {documents.length > 0 && (
          <ul className="document-list">
            {documents.map((document) => (
              <li key={document.id}>
                <select
                  value={document.document_type}
                  onChange={(event) =>
                    changeDocumentType(document.id, event.target.value)
                  }
                  aria-label="Тип документа"
                >
                  {PRICE_DOCUMENT_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {type}
                    </option>
                  ))}
                </select>
                {document.data_url ? (
                  <a href={document.data_url} download={document.name}>
                    {document.name}
                  </a>
                ) : (
                  <span>{document.name}</span>
                )}
                <span className="doc-size">
                  {formatFileSize(document.size)}
                </span>
                <button
                  type="button"
                  onClick={() => removeDocument(document.id)}
                >
                  Удалить
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </SectionShell>
  );
}
