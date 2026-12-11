-- FinModel prototype schema
-- PostgreSQL-flavoured; easily adaptable to SQLite.
-- All monetary values are NUMERIC(18,4) in the project's base unit.

-- ============================================================
-- Reference data
-- ============================================================

CREATE TABLE projects (
    id                  TEXT PRIMARY KEY,
    name                TEXT NOT NULL,
    currency            TEXT NOT NULL DEFAULT 'RUB',
    unit                TEXT NOT NULL DEFAULT 'thousand',
    start_year          INTEGER NOT NULL,
    end_year            INTEGER NOT NULL,
    discount_rate_pct   NUMERIC(8,4),
    status              TEXT NOT NULL DEFAULT 'draft',
    created_at          TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at          TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE products (
    id                  TEXT PRIMARY KEY,
    project_id          TEXT NOT NULL REFERENCES projects(id),
    code                TEXT NOT NULL,
    name                TEXT NOT NULL,
    product_group       TEXT,
    uom                 TEXT NOT NULL,
    launch_year         INTEGER,
    end_year            INTEGER,
    lifecycle_stage     TEXT,
    production_line     TEXT,
    is_new              BOOLEAN NOT NULL DEFAULT TRUE,
    notes               TEXT,
    UNIQUE (project_id, code)
);

CREATE TABLE materials (
    id                  TEXT PRIMARY KEY,
    code                TEXT NOT NULL,
    name                TEXT NOT NULL,
    uom                 TEXT NOT NULL,
    category            TEXT,
    default_currency    TEXT NOT NULL DEFAULT 'RUB',
    notes               TEXT
);

CREATE TABLE cost_elements (
    id                  TEXT PRIMARY KEY,
    code                TEXT NOT NULL UNIQUE,
    name                TEXT NOT NULL,
    group_name          TEXT NOT NULL,   -- material/labor/overhead/sga/depreciation/interest/tax/other
    pl_line             TEXT,
    cf_line             TEXT,
    behavior            TEXT,            -- fixed/variable/semi
    allocation_driver   TEXT,
    is_capex            BOOLEAN NOT NULL DEFAULT FALSE,
    is_cash             BOOLEAN NOT NULL DEFAULT TRUE,
    notes               TEXT
);

CREATE TABLE cost_centers (
    id                  TEXT PRIMARY KEY,
    code                TEXT NOT NULL UNIQUE,
    name                TEXT NOT NULL,
    type                TEXT,            -- production/support/commercial/admin
    parent_id           TEXT REFERENCES cost_centers(id)
);

CREATE TABLE macro_indicators (
    id                  TEXT PRIMARY KEY,
    code                TEXT NOT NULL UNIQUE, -- CPI_RU, PPI_RU, USD_RUB, KEY_RATE, WACC, WAGE_INDEX
    name                TEXT NOT NULL,
    type                TEXT NOT NULL,   -- inflation/fx/rate/index
    uom                 TEXT,
    source              TEXT,
    notes               TEXT
);

-- ============================================================
-- Period-driven inputs
-- ============================================================

CREATE TABLE capacity (
    id                  TEXT PRIMARY KEY,
    project_id          TEXT NOT NULL REFERENCES projects(id),
    product_id          TEXT NOT NULL REFERENCES products(id),
    year                INTEGER NOT NULL,
    nominal_capacity    NUMERIC(18,4) NOT NULL,
    uom                 TEXT,
    shifts              INTEGER,
    availability_pct    NUMERIC(8,4),
    notes               TEXT,
    UNIQUE (product_id, year)
);

CREATE TABLE production_volume (
    id                  TEXT PRIMARY KEY,
    project_id          TEXT NOT NULL REFERENCES projects(id),
    product_id          TEXT NOT NULL REFERENCES products(id),
    scenario            TEXT NOT NULL DEFAULT 'base',
    version             TEXT NOT NULL DEFAULT 'budget',
    year                INTEGER NOT NULL,
    utilization_pct     NUMERIC(8,4),
    volume_good         NUMERIC(18,4) NOT NULL,
    yield_pct           NUMERIC(8,4) NOT NULL DEFAULT 100,
    ramp_up_pct         NUMERIC(8,4),
    source              TEXT NOT NULL DEFAULT 'manual',
    status              TEXT NOT NULL DEFAULT 'draft',
    comments            TEXT,
    UNIQUE (product_id, year, scenario, version)
);

CREATE TABLE base_price (
    id                  TEXT PRIMARY KEY,
    project_id          TEXT NOT NULL REFERENCES projects(id),
    product_id          TEXT NOT NULL REFERENCES products(id),
    channel             TEXT NOT NULL DEFAULT 'default',
    base_price          NUMERIC(18,4) NOT NULL,
    currency            TEXT NOT NULL DEFAULT 'RUB',
    price_basis         TEXT,
    vat_included        BOOLEAN NOT NULL DEFAULT FALSE,
    base_year           INTEGER NOT NULL,
    discount_pct        NUMERIC(8,4) DEFAULT 0,
    valid_from          DATE,
    UNIQUE (product_id, channel)
);

CREATE TABLE price_revision_rule (
    id                  TEXT PRIMARY KEY,
    project_id          TEXT NOT NULL REFERENCES projects(id),
    scope               TEXT NOT NULL,   -- product/group/all
    scope_id            TEXT,
    frequency           TEXT NOT NULL DEFAULT 'annual',
    revision_month      INTEGER,
    index_type          TEXT NOT NULL,   -- CPI/PPI/FX/fixed_pct/formula/contract
    index_indicator_id  TEXT REFERENCES macro_indicators(id),
    formula             TEXT,
    index_lag_months    INTEGER DEFAULT 0,
    floor_pct           NUMERIC(8,4),
    cap_pct             NUMERIC(8,4),
    compounding         TEXT NOT NULL DEFAULT 'year_over_year',
    base_year           INTEGER,
    apply_to            TEXT NOT NULL DEFAULT 'list_price',
    rounding            TEXT,
    notes               TEXT
);

CREATE TABLE macro_values (
    id                  TEXT PRIMARY KEY,
    project_id          TEXT NOT NULL REFERENCES projects(id),
    indicator_id        TEXT NOT NULL REFERENCES macro_indicators(id),
    scenario            TEXT NOT NULL DEFAULT 'base',
    year                INTEGER NOT NULL,
    value               NUMERIC(18,6) NOT NULL,
    source              TEXT,
    UNIQUE (indicator_id, scenario, year)
);

CREATE TABLE routing (
    id                  TEXT PRIMARY KEY,
    project_id          TEXT NOT NULL REFERENCES projects(id),
    product_id          TEXT NOT NULL REFERENCES products(id),
    version             TEXT NOT NULL DEFAULT 'v1',
    operation_no        INTEGER NOT NULL,
    operation_name      TEXT NOT NULL,
    work_center_id      TEXT REFERENCES cost_centers(id),
    equipment_id        TEXT,
    setup_time_min      NUMERIC(18,4) DEFAULT 0,
    run_time_min_per_unit NUMERIC(18,4) NOT NULL,
    batch_size          NUMERIC(18,4),
    operators_count     INTEGER,
    labor_grade         TEXT,
    machine_hours_per_unit NUMERIC(18,4),
    scrap_pct           NUMERIC(8,4) DEFAULT 0,
    is_outsourced       BOOLEAN NOT NULL DEFAULT FALSE,
    outsource_cost_per_unit NUMERIC(18,4),
    notes               TEXT
);

CREATE TABLE bom (
    id                  TEXT PRIMARY KEY,
    project_id          TEXT NOT NULL REFERENCES projects(id),
    product_id          TEXT NOT NULL REFERENCES products(id),
    version             TEXT NOT NULL DEFAULT 'v1',
    effective_from      DATE,
    level               INTEGER NOT NULL DEFAULT 1,
    parent_component_id TEXT REFERENCES bom(id),
    component_id        TEXT NOT NULL REFERENCES materials(id),
    component_name      TEXT,
    uom                 TEXT,
    qty_per_unit        NUMERIC(18,6) NOT NULL,
    scrap_pct           NUMERIC(8,4) DEFAULT 0,
    price_source        TEXT,
    currency            TEXT,
    supplier            TEXT,
    lead_time_days      INTEGER,
    make_or_buy         TEXT
);

CREATE TABLE material_price (
    id                  TEXT PRIMARY KEY,
    project_id          TEXT NOT NULL REFERENCES projects(id),
    material_id         TEXT NOT NULL REFERENCES materials(id),
    scenario            TEXT NOT NULL DEFAULT 'base',
    year                INTEGER NOT NULL,
    price               NUMERIC(18,4) NOT NULL,
    currency            TEXT NOT NULL DEFAULT 'RUB',
    index_indicator_id  TEXT REFERENCES macro_indicators(id),
    supplier            TEXT,
    incoterms           TEXT,
    UNIQUE (material_id, scenario, year)
);

CREATE TABLE headcount (
    id                  TEXT PRIMARY KEY,
    project_id          TEXT NOT NULL REFERENCES projects(id),
    role_id             TEXT NOT NULL,
    role_name           TEXT NOT NULL,
    group_name          TEXT NOT NULL,   -- direct/indirect/SGA
    department_id       TEXT REFERENCES cost_centers(id),
    scenario            TEXT NOT NULL DEFAULT 'base',
    year                INTEGER NOT NULL,
    headcount           NUMERIC(18,4) NOT NULL,
    fte                 NUMERIC(18,4),
    location            TEXT,
    start_year          INTEGER,
    UNIQUE (role_id, year, scenario)
);

CREATE TABLE payroll (
    id                  TEXT PRIMARY KEY,
    project_id          TEXT NOT NULL REFERENCES projects(id),
    role_id             TEXT NOT NULL,
    monthly_salary      NUMERIC(18,4) NOT NULL,
    currency            TEXT NOT NULL DEFAULT 'RUB',
    index_indicator_id  TEXT REFERENCES macro_indicators(id),
    social_rate_pct     NUMERIC(8,4) NOT NULL DEFAULT 30,
    bonus_pct           NUMERIC(8,4) DEFAULT 0,
    months_per_year     INTEGER NOT NULL DEFAULT 12,
    notes               TEXT,
    UNIQUE (role_id)
);

CREATE TABLE allocation_rule (
    id                  TEXT PRIMARY KEY,
    project_id          TEXT NOT NULL REFERENCES projects(id),
    cost_center_id      TEXT NOT NULL REFERENCES cost_centers(id),
    allocation_pct      NUMERIC(8,4) NOT NULL,
    driver              TEXT,
    year_from           INTEGER,
    year_to             INTEGER
);

CREATE TABLE mfg_overhead (
    id                  TEXT PRIMARY KEY,
    project_id          TEXT NOT NULL REFERENCES projects(id),
    cost_element_id     TEXT NOT NULL REFERENCES cost_elements(id),
    scenario            TEXT NOT NULL DEFAULT 'base',
    year                INTEGER NOT NULL,
    driver              TEXT NOT NULL,   -- fixed_annual/per_machine_hour/per_labor_hour/per_unit/pct_of_direct_labor
    value               NUMERIC(18,6) NOT NULL,
    currency            TEXT NOT NULL DEFAULT 'RUB',
    index_indicator_id  TEXT REFERENCES macro_indicators(id),
    allocation_driver   TEXT,
    notes               TEXT,
    UNIQUE (cost_element_id, year, scenario)
);

CREATE TABLE sga (
    id                  TEXT PRIMARY KEY,
    project_id          TEXT NOT NULL REFERENCES projects(id),
    cost_element_id     TEXT NOT NULL REFERENCES cost_elements(id),
    subgroup            TEXT NOT NULL,   -- commercial/admin
    scenario            TEXT NOT NULL DEFAULT 'base',
    year                INTEGER NOT NULL,
    driver              TEXT NOT NULL,   -- fixed/pct_of_revenue/per_unit
    value               NUMERIC(18,6) NOT NULL,
    currency            TEXT NOT NULL DEFAULT 'RUB',
    allocation_pct      NUMERIC(8,4) DEFAULT 100,
    index_indicator_id  TEXT REFERENCES macro_indicators(id),
    notes               TEXT,
    UNIQUE (cost_element_id, year, scenario)
);

-- ============================================================
-- Funding
-- ============================================================

CREATE TABLE funding_tranche (
    id                  TEXT PRIMARY KEY,
    project_id          TEXT NOT NULL REFERENCES projects(id),
    type                TEXT NOT NULL,   -- equity/debt/grant/lease/supplier/prepayment
    provider            TEXT,
    currency            TEXT NOT NULL DEFAULT 'RUB',
    amount_total        NUMERIC(18,4) NOT NULL,
    rate_type           TEXT,            -- fixed/floating
    base_rate_indicator_id TEXT REFERENCES macro_indicators(id),
    spread_pct          NUMERIC(8,4),
    all_in_rate         NUMERIC(8,4),
    tenor_years         INTEGER,
    grace_period_years  INTEGER DEFAULT 0,
    repayment_type      TEXT,            -- annuity/equal_principal/bullet/sculpted/custom
    arrangement_fee_pct NUMERIC(8,4) DEFAULT 0,
    commitment_fee_pct  NUMERIC(8,4) DEFAULT 0,
    covenants           TEXT,
    collateral          TEXT,
    subordinated        BOOLEAN NOT NULL DEFAULT FALSE,
    capitalize_interest BOOLEAN NOT NULL DEFAULT FALSE,
    notes               TEXT
);

CREATE TABLE drawdown_schedule (
    id                  TEXT PRIMARY KEY,
    tranche_id          TEXT NOT NULL REFERENCES funding_tranche(id),
    year                INTEGER NOT NULL,
    amount              NUMERIC(18,4) NOT NULL,
    UNIQUE (tranche_id, year)
);

CREATE TABLE repayment_schedule (
    id                  TEXT PRIMARY KEY,
    tranche_id          TEXT NOT NULL REFERENCES funding_tranche(id),
    year                INTEGER NOT NULL,
    principal           NUMERIC(18,4) NOT NULL DEFAULT 0,
    interest            NUMERIC(18,4) NOT NULL DEFAULT 0,
    UNIQUE (tranche_id, year)
);

-- ============================================================
-- Other P&L / CF inputs
-- ============================================================

CREATE TABLE other_income_expense (
    id                  TEXT PRIMARY KEY,
    project_id          TEXT NOT NULL REFERENCES projects(id),
    name                TEXT NOT NULL,
    type                TEXT NOT NULL,   -- income/expense
    scenario            TEXT NOT NULL DEFAULT 'base',
    year                INTEGER NOT NULL,
    amount              NUMERIC(18,4) NOT NULL,
    currency            TEXT NOT NULL DEFAULT 'RUB',
    recurrence          TEXT NOT NULL DEFAULT 'annual',
    index_indicator_id  TEXT REFERENCES macro_indicators(id),
    tax_treatment       TEXT,
    notes               TEXT
);

CREATE TABLE launch_dev (
    id                  TEXT PRIMARY KEY,
    project_id          TEXT NOT NULL REFERENCES projects(id),
    phase               TEXT NOT NULL,   -- R&D/design/prototype/trials/certification/training/commissioning/permits
    name                TEXT NOT NULL,
    scenario            TEXT NOT NULL DEFAULT 'base',
    year                INTEGER NOT NULL,
    amount              NUMERIC(18,4) NOT NULL,
    currency            TEXT NOT NULL DEFAULT 'RUB',
    treatment           TEXT NOT NULL,   -- capex/opex
    capitalize          BOOLEAN NOT NULL DEFAULT FALSE,
    amortization_years  INTEGER,
    notes               TEXT
);

CREATE TABLE tooling_rd_revenue (
    id                  TEXT PRIMARY KEY,
    project_id          TEXT NOT NULL REFERENCES projects(id),
    customer            TEXT,
    type                TEXT NOT NULL,   -- tooling_sale/rd_service/other
    scenario            TEXT NOT NULL DEFAULT 'base',
    year                INTEGER NOT NULL,
    revenue             NUMERIC(18,4) NOT NULL,
    direct_cost         NUMERIC(18,4) DEFAULT 0,
    currency            TEXT NOT NULL DEFAULT 'RUB',
    vat_included        BOOLEAN NOT NULL DEFAULT FALSE,
    recognition         TEXT,            -- point_in_time/over_time
    payment_terms       TEXT,
    notes               TEXT
);

-- ============================================================
-- CAPEX / depreciation / taxes / working capital
-- ============================================================

CREATE TABLE capex (
    id                  TEXT PRIMARY KEY,
    project_id          TEXT NOT NULL REFERENCES projects(id),
    asset_group         TEXT NOT NULL,   -- buildings/equipment/tooling/intangibles/other
    asset_name          TEXT NOT NULL,
    scenario            TEXT NOT NULL DEFAULT 'base',
    year                INTEGER NOT NULL,
    month               INTEGER,
    amount              NUMERIC(18,4) NOT NULL,
    currency            TEXT NOT NULL DEFAULT 'RUB',
    quantity            NUMERIC(18,4),
    supplier            TEXT,
    delivery_terms      TEXT,
    capitalize          BOOLEAN NOT NULL DEFAULT TRUE,
    depreciation_method TEXT,
    useful_life_years   INTEGER,
    salvage_value       NUMERIC(18,4) DEFAULT 0,
    commissioning_year  INTEGER,
    vat_recoverable     BOOLEAN NOT NULL DEFAULT FALSE,
    grant_financed      BOOLEAN NOT NULL DEFAULT FALSE,
    notes               TEXT
);

CREATE TABLE depreciation_policy (
    id                  TEXT PRIMARY KEY,
    project_id          TEXT NOT NULL REFERENCES projects(id),
    asset_group         TEXT NOT NULL,
    method              TEXT NOT NULL DEFAULT 'straight_line',
    useful_life_years   INTEGER NOT NULL,
    salvage_pct         NUMERIC(8,4) DEFAULT 0,
    convention          TEXT NOT NULL DEFAULT 'full_year',
    start_rule          TEXT NOT NULL DEFAULT 'commissioning',
    tax_method          TEXT,
    tax_useful_life     INTEGER,
    bonus_depreciation_pct NUMERIC(8,4) DEFAULT 0,
    notes               TEXT,
    UNIQUE (project_id, asset_group)
);

CREATE TABLE tax_rule (
    id                  TEXT PRIMARY KEY,
    project_id          TEXT NOT NULL REFERENCES projects(id),
    type                TEXT NOT NULL,   -- profit/vat/property/social/other
    jurisdiction        TEXT,
    rate_pct            NUMERIC(8,4) NOT NULL,
    base                TEXT NOT NULL,   -- taxable_profit/revenue/payroll/property_value/value_added
    frequency           TEXT NOT NULL DEFAULT 'annual',
    loss_carryforward_years INTEGER,
    loss_carryforward_limit_pct NUMERIC(8,4),
    exemption           BOOLEAN NOT NULL DEFAULT FALSE,
    exemption_years     INTEGER,
    min_tax_pct         NUMERIC(8,4),
    notes               TEXT,
    UNIQUE (project_id, type)
);

CREATE TABLE working_capital_policy (
    id                  TEXT PRIMARY KEY,
    project_id          TEXT NOT NULL REFERENCES projects(id),
    item                TEXT NOT NULL,   -- receivable/payable/inventory_raw/inventory_wip/inventory_finished
    driver              TEXT NOT NULL,   -- days/turnover/pct_revenue/pct_cogs
    value               NUMERIC(18,6) NOT NULL,
    basis               TEXT,
    notes               TEXT,
    UNIQUE (project_id, item)
);

CREATE TABLE fx_policy (
    id                  TEXT PRIMARY KEY,
    project_id          TEXT NOT NULL REFERENCES projects(id),
    scope               TEXT NOT NULL,   -- pl/bs/cf/capex
    currency_pair       TEXT NOT NULL,
    rate_type           TEXT NOT NULL,   -- average/closing/historical
    source_indicator_id TEXT REFERENCES macro_indicators(id),
    notes               TEXT
);

CREATE TABLE indexation_rule (
    id                  TEXT PRIMARY KEY,
    project_id          TEXT NOT NULL REFERENCES projects(id),
    applies_to          TEXT NOT NULL,   -- price/cost/salary/tariff/material
    scope_id            TEXT,
    index_indicator_id  TEXT NOT NULL REFERENCES macro_indicators(id),
    frequency           TEXT NOT NULL DEFAULT 'annual',
    lag_months          INTEGER DEFAULT 0,
    floor_pct           NUMERIC(8,4),
    cap_pct             NUMERIC(8,4),
    compounding         TEXT NOT NULL DEFAULT 'year_over_year',
    base_year           INTEGER,
    formula             TEXT,
    notes               TEXT
);

CREATE TABLE ramp_up_curve (
    id                  TEXT PRIMARY KEY,
    project_id          TEXT NOT NULL REFERENCES projects(id),
    product_id          TEXT NOT NULL REFERENCES products(id),
    scenario            TEXT NOT NULL DEFAULT 'base',
    year                INTEGER NOT NULL,
    utilization_pct     NUMERIC(8,4),
    volume_pct          NUMERIC(8,4),
    learning_rate_pct   NUMERIC(8,4),
    cumulative_output   NUMERIC(18,4),
    applies_to          TEXT,            -- labor/material/overhead
    UNIQUE (product_id, year, scenario)
);

CREATE TABLE contingency (
    id                  TEXT PRIMARY KEY,
    project_id          TEXT NOT NULL REFERENCES projects(id),
    scope               TEXT NOT NULL,   -- capex/opex
    category            TEXT,
    pct                 NUMERIC(8,4),
    amount              NUMERIC(18,4),
    year                INTEGER,
    release_rule        TEXT,            -- pro_rata/milestone/end
    notes               TEXT
);

CREATE TABLE terminal_value (
    id                  TEXT PRIMARY KEY,
    project_id          TEXT NOT NULL REFERENCES projects(id),
    method              TEXT NOT NULL,   -- salvage/exit_multiple/perpetuity_growth
    value               NUMERIC(18,4),
    multiple            NUMERIC(8,4),
    growth_rate         NUMERIC(8,4),
    year                INTEGER,
    tax_treatment       TEXT,
    notes               TEXT
);

CREATE TABLE grant_condition (
    id                  TEXT PRIMARY KEY,
    project_id          TEXT NOT NULL REFERENCES projects(id),
    provider            TEXT,
    amount              NUMERIC(18,4) NOT NULL,
    currency            TEXT NOT NULL DEFAULT 'RUB',
    disbursement_schedule TEXT,
    conditions          TEXT,
    clawback_rule       TEXT,
    taxable             BOOLEAN NOT NULL DEFAULT FALSE,
    repayable           BOOLEAN NOT NULL DEFAULT FALSE,
    notes               TEXT
);

-- ============================================================
-- Computed snapshots (written by the engine)
-- ============================================================

CREATE TABLE calc_run (
    id                  TEXT PRIMARY KEY,
    project_id          TEXT NOT NULL REFERENCES projects(id),
    scenario            TEXT NOT NULL,
    version             TEXT NOT NULL,
    input_hash          TEXT NOT NULL,
    created_at          TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE calc_result (
    id                  TEXT PRIMARY KEY,
    run_id              TEXT NOT NULL REFERENCES calc_run(id),
    line_code           TEXT NOT NULL,   -- pl.revenue, cf.cfo, kpi.payback...
    year                INTEGER,
    value               NUMERIC(18,4),
    unit                TEXT,
    UNIQUE (run_id, line_code, year)
);
