# Цепочка расчёта (годовая, сценарии)

Обозначения: `p` — продукт, `m` — материал, `y` — год, `t` — индекс года.

## 0. Сценарии

Сценарий — набор множителей к базовым данным:

```
volume[p,y] = volume_good[p,y] * volume_multiplier
price[p,y]  = base_price[p] * price_multiplier * index(y)
cost[y]     = base_cost * cost_multiplier
capex[y]    = base_capex * capex_multiplier
discount    = project_discount + discount_rate_delta_pct
```

Базовый сценарий — все множители = 1. SGA считается «липкой»: множитель
затрат на неё не действует.

```
all_capex = capex ∪ tooling_assets
```

Платёж по любому активу можно разнести по годам (`payments`):
```
capex[y] = payments[y] * capex_multiplier
```
Если график пуст — платёж относится на год актива (`year`). Амортизация
считается только по `capex`; оснастка хранится в `tooling_assets`,
редактируется в разделе «Оснастка» и **не амортизируется** — она
продаётся заказчику после ввода в эксплуатацию. Для баланса стоимость
оснастки учитывается как неамортизируемый актив по мере платежей;
выбытие пока не моделируется отдельной операцией.

## 1. Цена

```
index_factor[y] = Π (1 + index[k] / 100)

fx_pair[y]  = FX(fx_currency → project, y) / FX(price_currency → project, y)
fx_factor[y] = 1 + (fx_pair[y] − fx_pair[base]) / fx_pair[base]
fx_amount_in_price = fx_amount * fx_pair[base]

inflation_change[y] = inflatable_amount * (index_factor[y] − 1)
fx_change[y]        = fx_amount_in_price * (fx_factor[y] − 1)
gross_local[y]      = price_mul * (
                        base_price + inflation_change[y] + fx_change[y])
gross_price[y]      = gross_local[y] * FX(price_currency → project, y)

discount_local[y] = price_mul * discount_base_amount * discount_pct[y] / 100
discount_amount[y] = discount_local[y] * FX(price_currency → project, y)
price[y]           = gross_price[y] − discount_amount[y]

unit_scale = 1000 для unit = thousand, иначе 1
price_report[y] = price[y] / unit_scale
```

`base_price` и абсолютные части задаются в **фактических** единицах валюты
цены (для RUB — в рублях). В отчётах цена и сумма переводятся в единицы
проекта: при `unit = thousand` — в тыс. руб.

- `price_currency` — валюта базовой цены, инфлируемой части и базы скидки;
- `fx_currency` — отдельная валюта FX-части;
- `fx_pair[y]` — курс FX-валюты к валюте цены;
- `base_price` — цена базового года в фактических рублях (или валюте цены);
- `inflatable_amount` — абсолютная часть в фактических рублях, задающая
  изменение от инфляции;
- `fx_amount` — абсолютная FX-часть **в валюте FX**;
- `fx_amount_in_price` — FX-часть, пересчитанная в валюту цены по курсу
  базового года;
- `inflatable_amount` и `fx_amount` не обязаны суммироваться в `base_price`:
  они задают только изменение цены в будущих периодах;
- `discount_base_amount` — абсолютная база, от которой считается скидка;
- `discount_pct[y]` — обещанная скидка по годам;
- курсы берутся из вкладки «Макро»; `base` — первый год проекта;
- цена и скидка пересчитываются из валюты цены в валюту проекта;
- сценарный множитель цены применяется до пересчёта в валюту проекта;
- если правило не задано: `price_currency = project.currency`,
  `inflatable_amount = base_price`, `fx_amount = 0`, скидка 0 — поведение
  совпадает с простой индексацией в валюте проекта.

## 2. Объём

```
volume_effective[p,y] = volume_good[p,y] * probability_factor_pct[p,y] / 100
volume_gross[p,y]     = volume_effective[p,y]
```

- `volume_good` — заявленный клиентом объём;
- `probability_factor_pct` — наша оценка вероятности этого объёма
  (например, 100 шт × 85% = 85 шт в расчёте);
- производственный yield отдельно не моделируется; потери материалов
  учитываются через `scrap_pct` в БОМ;
- мощность и `ramp_up_pct` в текущей версии **не участвуют** в финансовом
  расчёте; используются справочно:
  `загрузка = volume_effective / capacity`,
  `ramp-up лимит = capacity × ramp_up_pct / 100`;
- проверка: `volume_effective ≤ capacity` — предупреждение, не ограничение;
- объём обнуляется, если продукт архивирован или год вне жизненного цикла:
  `launch_year ≤ year ≤ end_year`.

## 3. Выручка

```
revenue_core[y]  = Σ_p volume_good[p,y] * price[p,y] / unit_scale
revenue_other[y] = tooling_revenue[y] + rd_service_revenue[y]
revenue[y]       = revenue_core[y] + revenue_other[y]
```

## 4. Материалы (БОМ)

```
material_cost[y] = Σ_p Σ_m volume_gross[p,y]
                   * qty_per_unit[p,m] * (1 + scrap_pct[p,m]/100)
                   * material_price[m,y]
material_price[m,y] = base_price[m]
                   * FX(m.currency → project.currency, y)
                   * Π (1 + index_material[k])
```

`FX` берётся из макро-вкладки (`USD_RUB`, `EUR_RUB`, `CNY_RUB`) — это тот же
единый курс, который используется в FX-индексации цен. Если курс задан
в обратном направлении, используется обратная величина. Для материалов
в валюте проекта множитель FX = 1.

## 5. Прямой труд

В текущей версии техпроцесс **справочный**: `use_routing_in_calc = false`,
поэтому машино-часы и нормо-часы для расчёта = 0, а накладные
`per_machine_hour` / `per_labor_hour` не начисляются. Формулы ниже —
для режима, когда флаг включён.

Вариант A (по численности):
```
labor_cost[y] = Σ_roles headcount[y] * monthly_salary * 12
                * (1 + social_pct/100) * wage_index[y]
                * allocation_pct/100
```
Группы ролей: `direct` → прямой труд в COGS, `indirect` →
производственные накладные, `sga` → коммерческие и административные.
Вариант B (по техпроцессу):
```
hours[y] = Σ_p Σ_ops run_time_min_per_unit * volume_gross[p,y] / 60
direct_labor[y] = hours[y] * hourly_rate[y]
```
Выбор — поле `project.labor_method` (`headcount` или `routing`).
Машино-часы и нормо-часы для накладных всегда берутся из `routing`:
```
machine_hours[y] = Σ_p Σ_ops machine_hours_per_unit * volume_gross[p,y]
labor_hours[y]   = Σ_p Σ_ops run_time_min_per_unit / 60 * volume_gross[p,y]
```

## 6. Производственные накладные

```
overhead[y] = Σ fixed_elements * CPI_factor[y]
            + Σ per_unit * volume_good
            + Σ per_machine_hour * machine_hours[y]
            + Σ per_labor_hour * labor_hours[y]
            + Σ pct_of_direct_labor * direct_labor
            + electricity[y]
            + Σ machine_hour_categories * index_factor[y]
```
К ручным статьям относятся драйверы `fixed`, `per_unit`,
`per_machine_hour`, `per_labor_hour`, `pct_of_direct_labor`.
К расчётным — электроэнергия и категории карточки оборудования:
обслуживание, ремонт, вспомогательные материалы, прочее.

Структура ПНР по категориям:
```
materials           — материалы
energy              — энергоресурсы
repair              — ремонт и обслуживание зданий, оборудования
tools               — инструмент и оснастка
labor_protection    — охрана труда
transport           — транспортные расходы
rent                — аренда
defects             — брак
warranty            — гарантийный ремонт, рекламации
insurance           — страхование
laboratories        — лаборатории и качество
it                  — поддержка ИТ-инфраструктуры, лицензии ПО
waste               — вывоз отходов
cleaning            — клининговые услуги
security            — услуги по охране
other               — прочие
```
Маппинг расчётных компонентов: электроэнергия → `energy`,
вспомогательные материалы → `materials`, обслуживание и ремонт →
`repair`, прочее по машино-часам → `other`. Ручные статьи попадают в
категорию, выбранную пользователем.

Амортизация в P&L вычитается отдельной строкой после EBITDA; в таблице
структуры ПНР показывается в составе начисленных затрат.
Затем индексируются по `indexation_rule` и умножаются на `cost_multiplier`.
При справочном техпроцессе (`use_routing_in_calc = false`) `labor_hours`
равны 0, а `machine_hours` берутся из ручного раздела «Машино-часы»
в «Мастер-данных»:
```
machine_hours[y] = Σ_equipment base_hours[equipment]
```
Если расчёт по техпроцессу включён, машино-часы считаются из `routing`,
а ручная таблица игнорируется.

Ставка машино-часа в разделе «Машино-часы» («Мастер-данные»)
считается справочно. Часы в год и параметры оборудования вводятся
в карточке оборудования; сводная таблица только отображает расчёт:
```
electricity_rate = power_kw * tariff                     # руб/час
category_rate    = annual_cost * 1000 / base_hours       # руб/час
total_rate       = Σ category_rate
```
Категории: электроэнергия, обслуживание, ремонт, вспомогательные
материалы, амортизация, амортизация и обслуживание здания и сооружений,
прочее. Годовые затраты задаются в базовом году; по годам каждая
категория индексируется своим индикатором (`PPI`, `CPI`, `WAGE_INDEX`
или `NONE`).

Электроэнергия в производственных накладных (драйвер `electricity`)
считается по техпроцессу и карточке оборудования:
```
electricity[y] = Σ_p Σ_ops
  power_kw(eq) * cycle_net_sec / 3600 / pieces_per_cycle
  * volume[p,y] * tariff(eq) / 1000
  * index_factor(electricity)[y]
```
`power_kw` и `tariff` берутся из «Машино-часов» по названию оборудования,
`cycle_net_sec` и `pieces_per_cycle` — из «Техпроцесса». Значение статьи
с драйвером `electricity` не используется.

## 7. Амортизация

```
dep[y] = Σ_assets amount / useful_life
         для y в [commissioning_year, commissioning_year + life - 1]
```
- метод straight-line для MVP;
- налоговая амортизация может отличаться (отдельное поле).

## 8. Прямая себестоимость и валовая прибыль

```
transport_cost[y] = Σ transport-статьи SGA (fixed / % выручки / per_unit)
direct_cost[y]    = material_cost + direct_labor + transport_cost
gross_profit[y]   = revenue - direct_cost
gross_margin_pct  = gross_profit / revenue * 100
```

Транспортные статьи хранятся в `sga` с `group = transport` и
учитываются в прямой себестоимости, а не в SGA.

## 9. Производственные накладные и маржинальная прибыль

```
production_personnel = indirect_labor
production_other     = overhead + other_direct_cost
production_overhead  = production_personnel + production_other
marginal_profit      = gross_profit - production_overhead
contribution_margin  = marginal_profit / revenue * 100
```

## 10. SGA, EBITDA / EBIT

```
sga_headcount    = Σ SGA roles headcount
sga_payroll_base = Σ headcount * monthly_salary * 12
                   * wage_index * allocation_pct/100
component[y]     = per_employee_component
                   * sga_headcount[y] * index_factor[y]
sga_fot          = sga_payroll_base
                   + incentives + vacation + vacation_reserve
                   + non_worked + other_accruals
sga_social       = social_override > 0
                   ? social_override * sga_headcount * index_factor
                   : sga_payroll_base * social_pct/100
sga_personnel    = sga_fot + bonus_reserve + sga_social + other_personnel
sga_other        = Σ fixed + Σ pct_of_revenue * revenue
                   + Σ per_unit * volume
sga[y]           = sga_personnel + sga_other
ebitda[y]        = marginal_profit - sga + other_income - other_expense
ebit[y]          = ebitda - depreciation_total
```

Компоненты `incentives`, `vacation`, `vacation_reserve`, `non_worked`,
`other_accruals`, `bonus_reserve`, `social_override`, `other` вводятся
в разделе «Персонал» на одного сотрудника в базовом году. Если
`social_override = 0`, страховые взносы считаются от ФОТ по ролям.

Структура прочих SG&A:
```
taxes, insurance, rent, security, communications,
corporate_events, business_travel, representation, legal,
it, transportation, catering, materials, car_compensation,
vehicle_maintenance, marketing (design, events, advertising, other),
commissions, other_admin
```
Маркетинговые услуги — родительская группа; её сумма включает прямые
расходы и подкатегории.

Амортизация в разбивке производственных и коммерческих расходов
показывается справочно и вычитается один раз после EBITDA.
Детализация ФОТ справочная: базовая оплата отнесена на «Оплата за
отработанное время».

## 11. Проценты и долг

```
opening_debt[y] = closing_debt[y-1]
interest[y] = opening_debt[y] * rate / 100
principal[y] = по графику (annuity / equal / bullet / sculpted)
closing_debt[y] = opening_debt + drawdown - principal
```
- в период строительства проценты могут капитализироваться.

## 12. Налог на прибыль

```
property_tax[y] = (NBV_start + NBV_end) / 2 * property_rate / 100
ebt[y] = ebit - interest + interest_income - property_tax
taxable[y] = max(0, ebt - loss_carryforward_used)
tax[y] = taxable * profit_tax_rate / 100
net_profit[y] = ebt - tax
```
- убыток переносится вперёд (срок — из `tax_rule`);
- налог на имущество — от средней балансовой стоимости (нематериальные активы исключены).

## 13. Оборотный капитал

```
ar[y]  = revenue[y] * ar_days / 365
inv[y] = cogs_cash[y] * inventory_days / 365
ap[y]  = cogs_cash[y] * ap_days / 365

vat_net[y] = output_vat - input_vat          -- memo, положительный = к уплате
vat_liability[y] = max(0, vat_net) * vat_wc_days / 365

wc[y]  = ar + inv - ap + vat_liability
delta_wc[y] = wc[y] - wc[y-1]
```

НДС — сквозной налог: при выручке и затратах без НДС он **не вычитается**
из CFO напрямую. На денежный поток влияет только запаздывание его уплаты
через `vat_wc_days`.

## 14. Cash Flow

```
cfo[y] = net_profit + depreciation_total + amortization - delta_wc
cfi[y] = -capex - capex_contingency + salvage
cff[y] = equity + debt_drawdown - principal + grants

fcf[y]    = cfo + cfi          -- проектный (unlevered) поток
net_cf[y] = fcf + cff          -- с учётом финансирования
cum_fcf[y] = cum_fcf[y-1] + fcf[y]
```

## 15. Окупаемость

Считаем по **проектному** потоку `fcf` (без финансирования), иначе вливание
equity/долга делает окупаемость мгновенной и бессмысленной.

```
simple payback = год, где cum_fcf меняет знак
                  + |cum_fcf[предыдущий]| / fcf[год перехода]
discounted_fcf[y] = fcf[y] / (1 + wacc/100)^(y - start_year)
discounted payback — аналогично по cum_discounted_fcf
```

Дополнительно можно показать payback по `net_cf` для инвестора (с учётом
графика финансирования) — как отдельный показатель.

## 16. Источники и использование

```
uses    = capex + capex_contingency + delta_wc + operating_losses
sources = equity + debt_drawdown + grants + salvage
check   = sources - uses  (должно сходиться с CF)
```

## 17. Excel-паритет

- Расчёт — в double precision, без промежуточных округлений.
- Явное округление — `ROUND` half away from zero (как в Excel):
  `excelRound(-2.5, 0) = -3`, а не `-2`.
- Год 1 — база; индексация начинается со следующего года.
- Затраты вводятся положительными, знак задаёт статья.
- Отображение округляет до 1 знака, но расчёт идёт по полной точности.

## 18. WACC

```
cost_equity        = risk_free + beta * equity_premium + country_risk
after_tax_debt     = cost_of_debt * (1 - tax_rate)
debt_share         = D / (D + E)
WACC               = (1 - debt_share) * cost_equity + debt_share * after_tax_debt
```

Если `project.use_wacc = true`, ставка дисконтирования = WACC + дельта сценария.
Иначе используется ручной `discount_rate_pct`.

## 19. FCFF / FCFE и их метрики

```
FCFF = FCF + interest * (1 - tax_rate)
FCFE = FCF + drawdown - principal + grants
```

- **FCFF** — unlevered, дисконтируется по **WACC**.
- **FCFE** — cash available to equity после обслуживания долга,
  дисконтируется по **cost of equity**.
- Гранты в FCFE трактуются как equity-like inflow.
- `FCFE < 0` — потребность в equity; `FCFE > 0` — распределяемый остаток.

Для каждого потока считаются четыре метрики:

```
NPV  = Σ flow_t / (1 + r)^t
IRR  = r, при котором NPV = 0
PBP  = год, где накопленный flow меняет знак (+ интерполяция)
DPBP = то же по накопленному дисконтированному потоку
```

- IRR ищется бисекцией на диапазоне `[-99.99%, 1000%]`; если знак
  потока не меняется — `null`.
- XIRR — та же логика с датами и day count actual/365 (сервисная функция).
- FCFE-метрики предполагают, что положительный остаток распределяется,
  а отрицательный покрывается equity.

## 20. Баланс

```
Активы      = Cash + AR + Inventory + NBV + НДС к возмещению
Обязательства = AP + НДС к уплате + Долг
Капитал     = Уставный капитал + Гранты + Нераспределённая прибыль

check = Активы - Обязательства - Капитал   (должен быть 0)
```

Условия сходимости:
- contingency капитализируется в стоимость актива и амортизируется;
- terminal value уменьшает NBV и приходит денежным потоком в CFI;
- гранты учитываются как капитал;
- НДС к уплате/возмещению — отдельной строкой;
- дивиденды не моделируются (вся прибыль остаётся в капитале).

## 21. Product 360

```
revenue[p]                = volume_effective[p] * price[p]
material_cost_per_unit[p] = Σ BOM * material_price
material_margin_unit[p]   = price[p] - material_cost_per_unit[p]
revenue_share[p]          = revenue[p] / revenue_total
labor_hours_unit[p]       = Σ routing.run_time / 60
machine_hours_unit[p]     = Σ routing.machine_hours
```

Метрики считаются по текущему сценарию и выбранному году. Блок Product 360
выводится в «Отчётах» отдельным разделом внизу.

## 22. Техпроцесс (справочно)

```
cycle_gross_sec = cycle_net_sec / (OEE_pct / 100)
pieces_per_hour = (3600 / cycle_gross_sec) × pieces_per_cycle
weekly_capacity(shifts) =
  pieces_per_hour × FRV_hours × shifts × equipment_units
annual_capacity(shifts) = weekly_capacity(shifts) × 52
```

- `pieces_per_cycle` — количество штук за один цикл (по умолчанию 1);
- `equipment_units` — количество единиц оборудования (по умолчанию 1);
- мощность оборудования (кВт) подтягивается из раздела «Машино-часы» по
  названию оборудования (справочно);
- `FRV_hours` — доступные часы на одну смену;
- сменность: 15, 18 и 21 смена в неделю;
- по умолчанию техпроцесс **не влияет** на финансовый расчёт
  (`use_routing_in_calc = false`); формулы используются только как справка.

## 23. Проверки (валидации)

- `volume_good ≤ capacity`.
- `price > 0`, `qty > 0`, `life > 0`.
- `sources ≥ uses` в каждом году инвестиционной фазы.
- Нет циклов в БОМ.
- Сумма долей аллокации ≤ 100%.
- CF сходится: `net_cf = cfo + cfi + cff`.
- Накопленный CF в конце горизонта согласуется с балансом денежных средств.
