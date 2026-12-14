# Модель данных финансовой модели

Версия 0.2 — включает блоки 1–26 (в т.ч. CAPEX, амортизацию, налоги,
оборотный капитал, FX-политику, индексацию, ramp-up, contingency,
terminal value, условия грантов).

## 0. Принципы

- Все данные раскладываются по единым измерениям, а не по «плоским» полям карточки.
- Ввод — положительными величинами; знак определяет статья, а не пользователь.
- Суммы — в базовой единице (например, тыс. руб.); валюта и UoM хранятся явно.
- Хранение — «длинный» формат; ввод в UI — «широкий» грид (строки × годы).
- Один вход → один выход (детерминизм). Расчёт не зависит от UI и БД.
- У каждого значения есть provenance: источник, версия, кто/когда изменил.

## 1. Измерения

| Измерение | Значения | Примечание |
|---|---|---|
| Проект | Project A… | Мультипроектность |
| Сценарий | base / downside / upside | |
| Версия | budget / current / actual | План-факт |
| Период | год (+ месяц опционально) | Временная ось |
| Продукт | P1… | |
| Статья затрат | из `cost_elements` | Единый план статей |
| ЦФО | из `cost_centers` | Аллокации |
| Валюта | RUB / USD / EUR | |
| Ед. изм. | шт / кг / ч / тыс. руб. | |

## 2. Универсальные поля периодической таблицы

| Поле | Тип | Обяз. | Комментарий |
|---|---|---|---|
| `id` | UUID | да | |
| `project_id` | FK | да | |
| `scenario` | enum | да | base/downside/upside |
| `version` | enum | да | budget/current/actual |
| `year` | int | да | |
| `month` | int 1–12 | нет | если нужна месячная детализация |
| `product_id` | FK | зависит | |
| `cost_element_id` | FK | зависит | |
| `amount` | numeric | да | |
| `currency` | enum | да | |
| `uom` | enum | да | |
| `source` | enum | да | manual/import/calculated |
| `status` | enum | да | draft/approved/locked |
| `comment` | text | нет | |
| `created_at`, `updated_at`, `created_by`, `updated_by` | | да | аудит |

## 3. Справочники

| Справочник | Ключевые поля |
|---|---|
| `projects` | id, name, currency, unit, start_year, end_year, price_inputs_in_rub, discount_rate_pct, use_wacc, status |
| `products` | id, code, name, product_group, customer, part_number, uom, base_price, price_index, price_rule, launch_year, end_year, lifecycle_stage, production_line, is_new, status, notes |
| `materials` | id, code, name, uom, category, base_price, currency, index |
| `cost_elements` | id, code, name, group, pl_line, cf_line, behavior (fixed/variable/semi), allocation_driver, is_capex, is_cash |
| `cost_centers` | id, code, name, type (production/support/commercial/admin), parent_id |
| `macro_indicators` | id, code, name, type (inflation/fx/rate/index), uom, source; для FX — единый курс по годам |
| `scenarios` | id, name, volume_multiplier, price_multiplier, cost_multiplier, capex_multiplier, discount_rate_delta_pct |
| `currencies`, `uoms` | простые справочники |

`cost_elements` — «позвоночник» модели: через него все затраты мапятся
в строки P&L и CF и получают поведение (fixed/variable) и драйвер аллокации.

## 4. Реестр сущностей

| # | Сущность | Гранулярность | Ввод | Приоритет |
|---|---|---|---|---|
| 0 | `scenarios` | проект × сценарий | карточка | P0 |
| 1 | `products` | продукт | карточка | P0 |
| 2 | `capacity` | продукт × год | грид | P0 |
| 3 | `production_volume` | продукт × год × сценарий | грид | P0 |
| 4 | `base_price` | продукт × канал | карточка/грид | P0 |
| 5 | `price_revision_rule` | продукт/группа | правило | P0 |
| 6 | `macro_values` | показатель × год × сценарий | грид | P0 |
| 7 | `routing` | продукт × операция | дерево | P1 |
| 8 | `bom` | продукт × компонент | дерево | P1 |
| 9 | `material_price` | материал × год | грид | P1 |
| 10 | `headcount`, `payroll`, `allocation_rule` | роль × год | грид + правило | P1 |
| 11 | `mfg_overhead` | статья × год | грид | P1 |
| 12 | `sga` | статья × год | грид | P1 |
| 13 | `funding_tranche`, `drawdown_schedule`, `repayment_schedule` | транш / транш × год | карточка + грид | P0 |
| 14 | `other_income_expense` | статья × год | грид | P1 |
| 15 | `launch_dev` | статья × год | грид | P1 |
| 16 | `tooling_rd_revenue` | контракт × год | грид | P1 |
| 17 | `capex` | актив × год | грид | P0 |
| 18 | `depreciation_policy` | группа активов | правило | P0 |
| 19 | `tax_rule` | налог | правило | P0 |
| 20 | `working_capital_policy` | статья WC | правило | P1 |
| 21 | `fx_policy` | область применения | правило | P2 |
| 22 | `indexation_rule` | область применения | правило | P0 |
| 23 | `ramp_up_curve` | продукт × год | грид | P1 |
| 24 | `contingency` | область × год | правило/грид | P1 |
| 25 | `terminal_value` | проект | карточка | P2 |
| 26 | `grant_condition` | грант | карточка | P1 |

---

## 5. Блоки ввода

### 1. Номенклатура — `products`

`id, code, name, product_group, customer, part_number, uom, base_price,
price_index, price_rule, launch_year, end_year, lifecycle_stage,
production_line, is_new, status, notes`

В объединённом инструменте проект хранится как `ProjectRecord`:
`data` (финансовая модель) + `portfolio` (паспорт, обзор, экономика,
план-график, риски, критерии приоритезации). Метрики CAPEX, NPV, IRR,
окупаемость и годовой эффект в портфеле синхронизируются из `EngineResult`.

Правило цены — `price_rule`:

`index_indicator, price_currency, fx_currency, fx_indicator,
inflatable_amount, fx_amount, discount_base_amount, discounts[]`

`price_currency` — валюта базовой цены, инфлируемой части и базы скидки.
`fx_currency` — отдельная валюта FX-части. `fx_amount` задаётся в
`fx_currency`, затем пересчитывается в валюту цены по курсу базового года.
`inflatable_amount` и `discount_base_amount` — абсолютные суммы в валюте
цены. `base_price` — цена базового года в фактических единицах валюты
(для RUB — в рублях), а не в тыс. руб.; `inflatable_amount` и `fx_amount`
задают только изменение к ней и не обязаны суммироваться в базовую цену.
Итоговая цена пересчитывается из `price_currency` в валюту проекта.
Для отчётов фактическая цена делится на `unit_scale` проекта
(`thousand` → 1000). FX-фактор считается от разницы курса FX-валюты
к валюте цены между расчётным и первым (базовым) годом проекта:
отдельная `fx_bases` и `base_fx_rate` не используются.

Документы по ценам — `price_documents`:
`id, name, size, type, uploaded_at, document_type, data_url`.
`document_type` выбирается из справочника: `Cost Breakdown`,
`коммерческое предложение`, `номинация`, `условия пересмотра цен с клиентом`.
Поддерживаются файлы любого формата.

Ввод: карточка + список. Валидация: уникальный code, `launch_year ≤ end_year`.

### 2. Мощность — `capacity`

`product_id, year, nominal_capacity, uom, shifts, availability_pct, notes`

Ввод: грид «продукты × годы».

### 3. Объём производства — `production_volume`

`product_id, year, scenario, utilization_pct, volume_good,
probability_factor_pct, volume_effective (расчёт), ramp_up_pct, source`

`volume_good` — заявленный объём клиента; `probability_factor_pct` — наша
оценка вероятности этого объёма. В расчёт идёт
`volume_good × probability_factor_pct / 100`.

Ввод: грид «продукты × годы», переключатель сценария.
Валидация: `volume_good ≤ capacity × utilization`.

### 4. Базовая цена — `base_price`

`product_id, channel, base_price, currency, price_basis, vat_included,
base_year, discount_pct, valid_from`

### 5. Правило пересмотра цен — `price_revision_rule`

`id, scope, scope_id, frequency, revision_month, index_type,
index_indicator_id, formula, index_lag_months, floor_pct, cap_pct,
compounding, base_year, apply_to, rounding`

Логика: `price(y) = base_price × Π(1 + index(t))` с floor/cap и лагом.
UI: конструктор правила + предпросмотр цен по годам.

### 6. Макро — `macro_values`

`indicator_id, year, scenario, value`

Типовые коды: `CPI_RU`, `PPI_RU`, `USD_RUB`, `EUR_RUB`, `KEY_RATE`,
`WACC`, `WAGE_INDEX`, `ENERGY_TARIFF`.

Ввод: грид «показатели × годы» + блок компонентов WACC.

### 7. Техпроцесс — `routing`

`id, product_id, version, operation_no, operation_name, work_center_id,
equipment, equipment_units, equipment_id, setup_time_min,
run_time_min_per_unit, batch_size, operators_count, labor_grade,
machine_hours_per_unit, cycle_time_net_sec, pieces_per_cycle, oee_pct,
frv_hours, scrap_pct, is_outsourced, outsource_cost_per_unit, notes`

Ввод: дерево «продукт → операции». Дополнительно на уровне проекта —
`tech_process_documents` (общий список файлов «Описание технологического
процесса»): `id, name, size, type, uploaded_at, data_url`.

### 8. БОМ — `bom`

`id, product_id, version, effective_from, level, parent_component_id,
component_id, component_name, uom, qty_per_unit, scrap_pct, price_source,
currency, supplier, lead_time_days, make_or_buy`

Ввод: дерево с раскрытием уровней. Валидация: нет циклов, `qty > 0`.

### 9. Цены материалов — `material_price`

`material_id, year, scenario, price, currency, index_indicator_id,
supplier, incoterms, notes`

Ввод: грид «материалы × годы».

### 10. Персонал

**`headcount`**: `role_id, role_name, group (direct/indirect/SGA),
department_id, year, scenario, headcount, fte, location, start_year`

**`payroll`**: `role_id, monthly_salary, currency, index_indicator_id,
social_rate_pct, bonus_pct, months_per_year, notes`

**`personnel_overhead`**: `incentives, vacation, vacation_reserve,
non_worked, other_accruals, bonus_reserve, social_override, other,
index_indicator` — суммы на одного сотрудника в базовом году.

**`allocation_rule`**: `cost_center_id, project_id, allocation_pct,
driver (headcount/revenue/time/machine_hours), year_from, year_to`

Два подхода к прямому труду: staffing-based и labor-content-based
(через `routing`). В MVP — один, второй поддержан схемой.

### 11. Производственные накладные — `mfg_overhead`

`cost_element_id, year, scenario, driver (fixed_annual/per_machine_hour/
per_labor_hour/per_unit/pct_of_direct_labor), category, value, currency,
index_indicator_id, allocation_driver, notes`

`category` — одна из стандартных категорий ПНР: материалы, энергоресурсы,
ремонт и обслуживание, инструмент и оснастка, охрана труда, транспорт,
аренда, брак, гарантийный ремонт, страхование, лаборатории и качество,
ИТ и лицензии, вывоз отходов, клининг, охрана, прочие.

Расчётные компоненты (электроэнергия и категории карточки оборудования)
формируются движком автоматически; в `overhead` хранятся только ручные
статьи.

**`machine_hours`** (ручной ввод в «Мастер-данных», когда routing не используется):
`id, equipment, power_kw, base_hours, tariff, index_indicator,
maintenance, repair, auxiliary, depreciation, building, other, indexes` —
базовый год и индексация. `base_hours` питают драйвер `per_machine_hour`,
`power_kw` подтягивается в техпроцесс, а категории задают ставку руб/час.

### 12. Коммерческие и административные — `sga`

`cost_element_id, subgroup (commercial/admin), year, scenario,
driver (fixed/pct_of_revenue/per_unit), category, value, currency,
allocation_pct, index_indicator_id`

`category` — категория SG&A: налоги, страхование, аренда, охрана, связь,
корпоративные мероприятия, командировки, представительские, юридические
услуги, ИТ, перевозки, кейтеринг, материалы, авто, обслуживание ТС,
маркетинг и его подкатегории, комиссионеры, прочие управленческие.

### 13. Финансирование

**`funding_tranche`**: `id, type (equity/debt/grant/lease/supplier/
prepayment), provider, currency, amount_total, rate_type, base_rate_indicator_id,
spread_pct, all_in_rate, tenor_years, grace_period_years, repayment_type,
arrangement_fee_pct, commitment_fee_pct, covenants, collateral,
subordinated, capitalize_interest, notes`

**`drawdown_schedule`**: `tranche_id, year, amount`
**`repayment_schedule`**: `tranche_id, year, principal, interest`

Ввод: карточка транша + грид расписания. Для annuity/sculpted расписание
генерируется, но доступно для ручной правки.

### 14. Прочие доходы и расходы — `other_income_expense`

`id, name, type (income/expense), year, scenario, amount, currency,
recurrence (one_off/annual), index_indicator_id, tax_treatment, notes`

### 15. Запуск и разработка — `launch_dev`

`id, phase (R&D/design/prototype/trials/certification/training/
commissioning/permits), name, year, scenario, amount, currency,
treatment (capex/opex), capitalize, amortization_years, notes`

### 16. Оснастка и НИОКР — `tooling_rd_revenue`

`id, customer, type (tooling_sale/rd_service/other), year, scenario,
revenue, direct_cost, currency, vat_included, recognition
(point_in_time/over_time), payment_terms, margin (расчёт), notes`

---

### 17. CAPEX — `capex`

| Поле | Тип | Примечание |
|---|---|---|
| `id` | UUID | |
| `asset_group` | enum | buildings / equipment / intangibles / other |
| `asset_name` | text | |
| `year`, `month` | int | момент возникновения |
| `amount` | numeric | |
| `currency` | enum | |
| `quantity` | numeric | |
| `supplier` | text | |
| `delivery_terms` | enum | |
| `capitalize` | bool | |
| `depreciation_method` | enum | straight_line / declining / units |
| `useful_life_years` | int | |
| `salvage_value` | numeric | |
| `commissioning_year` | int | начало амортизации |
| `payments` | json | график платежей по годам |
| `vat_recoverable` | bool | |
| `grant_financed` | bool | |
| `notes` | text | |

Ввод: грид «активы × годы» + карточка актива.
Валидация: `amount > 0`, `life > 0`, `commissioning_year ≥ year`.

**Оснастка** вынесена в `tooling_assets`:
`id, asset_name, year, amount, commissioning_year, payments`.
Платежи включаются в денежный поток, но амортизация по оснастке
**не начисляется**: она продаётся заказчику после ввода в эксплуатацию.
`amount` — сумма платежей; для баланса оснастка учитывается как
неамортизируемый актив, выбытие пока не моделируется отдельной операцией.

### 18. Политика амортизации — `depreciation_policy`

`id, asset_group, method, useful_life_years, salvage_pct,
convention (full_year/half_year/monthly), start_rule (commissioning/next_year),
tax_method, tax_useful_life, bonus_depreciation_pct, notes`

Выход: `depreciation_schedule` — `asset_id, year, book_depreciation,
tax_depreciation, accumulated, net_book_value`.

### 19. Налоги — `tax_rule`

| Поле | Тип | Примечание |
|---|---|---|
| `id` | UUID | |
| `type` | enum | profit / vat / property / social / other |
| `jurisdiction` | text | |
| `rate_pct` | numeric | |
| `base` | enum | taxable_profit / revenue / payroll / property_value / value_added |
| `frequency` | enum | annual / quarterly / monthly |
| `loss_carryforward_years` | int | для налога на прибыль |
| `loss_carryforward_limit_pct` | numeric | ограничение использования |
| `exemption` | bool | |
| `exemption_years` | int | |
| `min_tax_pct` | numeric | минимальный налог |
| `property_pct` | numeric | налог на имущество, % от средней балансовой стоимости |
| `vat_pct` | numeric | ставка НДС |
| `vat_recoverable` | bool | входной НДС возмещается |
| `prices_include_vat` | bool | цены включают НДС |
| `vat_wc_days` | int | запаздывание уплаты НДС, дней (влияет на WC) |
| `notes` | text | |

Дополнительно: `tax_incentive` — `type, scope, rate_override, years`.
Ввод: карточки правил + грид ставок по годам, если меняются.

### 20. Оборотный капитал — `working_capital_policy`

`id, item (receivable/payable/inventory_raw/inventory_wip/
inventory_finished), driver (days/turnover/pct_revenue/pct_cogs),
value, basis, notes`

Выход: балансы AR/AP/Inventory по годам и `delta_wc` для CF.

### 21. Валютная политика — `fx_policy`

`id, scope (pl/bs/cf/capex), currency_pair, rate_type
(average/closing/historical), source_indicator_id, notes`

Для MVP одна валюта, но правило заложено.

### 22. Индексация — `indexation_rule`

`id, applies_to (price/cost/salary/tariff/material), scope_id,
index_indicator_id, frequency, lag_months, floor_pct, cap_pct,
compounding, base_year, formula, notes`

Универсальный механизм; `price_revision_rule` — его специализация
для цен. В MVP можно объединить.

### 23. Ramp-up и learning curve — `ramp_up_curve`

`id, product_id, year, utilization_pct, volume_pct,
learning_rate_pct, cumulative_output, applies_to (labor/material/overhead), notes`

Ввод: грид «продукт × год». Кривая освоения влияет на удельные затраты.

### 24. Contingency — `contingency`

`id, scope (capex/opex), category, pct, amount, year,
release_rule (pro_rata/milestone/end), notes`

Ввод: правило (процент) + грид высвобождения.

### 25. Terminal value — `terminal_value`

`id, method (salvage/exit_multiple/perpetuity_growth), value,
multiple, growth_rate, year, tax_treatment, notes`

Для MVP — salvage; остальные методы заложены.

### 26. Условия грантов — `grant_condition`

`id, provider, amount, currency, disbursement_schedule,
conditions (KPI/co-financing/jobs), clawback_rule,
taxable, repayable, notes`

---

### 27. WACC — `wacc`

| Поле | Тип | Примечание |
|---|---|---|
| `risk_free_pct` | numeric | безрисковая ставка |
| `equity_premium_pct` | numeric | премия за риск акционерного капитала |
| `beta` | numeric | бета |
| `country_risk_pct` | numeric | страновой риск |
| `cost_of_debt_pct` | numeric | стоимость долга |
| `debt_share_pct` | numeric | доля долга D/(D+E) |
| `tax_rate_pct` | numeric | ставка налога для tax shield |

```
cost_equity = risk_free + beta * equity_premium + country_risk
WACC = (1 - debt_share) * cost_equity + debt_share * cost_of_debt * (1 - tax)
```

Баланс — расчётный отчёт, входных данных не требует.

## 6. Связи (упрощённо)

```
projects 1─* products 1─* capacity
                      1─* production_volume
                      1─* base_price 1─1 price_revision_rule
                      1─* bom *─1 materials 1─* material_price
                      1─* routing
products *─1 cost_centers 1─* headcount 1─1 payroll
projects 1─* funding_tranche 1─* drawdown_schedule
                             1─* repayment_schedule
projects 1─* capex *─1 depreciation_policy
projects 1─* tax_rule
projects 1─* working_capital_policy
projects 1─* indexation_rule *─1 macro_indicators 1─* macro_values
projects 1─* contingency
projects 1─1 terminal_value
projects 1─* grant_condition
```

## 7. Приоритеты внедрения

- **P0:** 1–6, 13, 17–19, 22. Достаточно для P&L, CF, окупаемости.
- **P1:** 7–12, 14–16, 20, 23, 24, 26. Детальная себестоимость и маржа.
- **P2:** 21, 25, месячная детализация, мультивалютность, план-факт.
