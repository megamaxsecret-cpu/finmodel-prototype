export interface ProjectConfig {
  id: string;
  name: string;
  currency: string;
  unit: string;
  start_year: number;
  end_year: number;
  price_inputs_in_rub?: boolean;
  discount_rate_pct: number;
  scenario: string;
  labor_method?: 'headcount' | 'routing';
  hourly_rate?: number;
  use_wacc?: boolean;
  use_routing_in_calc?: boolean;
}

export interface WaccConfig {
  risk_free_pct: number;
  equity_premium_pct: number;
  beta: number;
  country_risk_pct: number;
  cost_of_debt_pct: number;
  debt_share_pct: number;
  tax_rate_pct: number;
}

export interface BalanceRow {
  year: number;
  cash: number;
  ar: number;
  inventory: number;
  nbv: number;
  vatReceivable: number;
  totalAssets: number;
  ap: number;
  vatPayable: number;
  debt: number;
  totalLiabilities: number;
  shareCapital: number;
  grants: number;
  retainedEarnings: number;
  totalEquity: number;
  check: number;
}

export interface CashFlowMetrics {
  discountRate: number;
  flows: number[];
  cumulative: number[];
  discounted: number[];
  cumulativeDiscounted: number[];
  npv: number;
  irr: number | null;
  pbp: number | null;
  dpbp: number | null;
}

export interface Scenario {
  id: string;
  name: string;
  volume_multiplier: number;
  price_multiplier: number;
  cost_multiplier: number;
  capex_multiplier: number;
  discount_rate_delta_pct?: number;
}

export interface RoutingItem {
  product: string;
  operation_no: number;
  operation_name: string;
  run_time_min_per_unit: number;
  machine_hours_per_unit: number;
  equipment?: string;
  equipment_units?: number;
  cycle_time_net_sec?: number;
  pieces_per_cycle?: number;
  oee_pct?: number;
  frv_hours?: number;
}

export interface TechProcessDocument {
  id: string;
  name: string;
  size: number;
  type: string;
  uploaded_at: string;
  data_url?: string;
}

export type CapexAttachment = TechProcessDocument;

export interface ProjectApplication {
  id: string;
  document_type: string;
  customer: string;
  description: string;
  date: string;
}

export interface PriceDocument extends TechProcessDocument {
  document_type: string;
}

export interface PriceRule {
  index_indicator?: string;
  price_currency: string;
  fx_currency?: string;
  fx_indicator?: string;
  inflatable_amount: number;
  fx_amount: number;
  discount_base_amount: number;
  discounts: number[];
}

export interface Product {
  id: string;
  name: string;
  uom: string;
  base_price: number;
  price_index: string;
  price_rule?: PriceRule;
  capacity: number[];
  volume_good: number[];
  probability_factor_pct: number[];
  ramp_up_pct: number[];
  product_group?: string;
  customer?: string;
  part_number?: string;
  status?: 'active' | 'planned' | 'archived';
  lifecycle_stage?: 'R&D' | 'ramp-up' | 'mature' | 'phase-out';
  launch_year?: number;
  end_year?: number;
  production_line?: string;
  is_new?: boolean;
  notes?: string;
}

export interface ProductMetric {
  productId: string;
  productName: string;
  volume: number;
  price: number;
  grossPrice: number;
  discountPct: number;
  discountAmount: number;
  priceToProject: number;
  indexFactor: number;
  fxFactor: number;
  baseFxRate: number;
  currentFxRate: number;
  revenue: number;
  materialCostPerUnit: number;
  materialMarginPerUnit: number;
  materialMarginPct: number;
  revenueSharePct: number;
  laborHoursPerUnit: number;
  machineHoursPerUnit: number;
}

export interface ProductMetricYear {
  year: number;
  products: ProductMetric[];
}

export type MaterialMakeOrBuy = 'Make' | 'Buy';
export type MaterialCountry = 'РФ' | 'Китай' | 'Другое';

export interface Material {
  id: string;
  name: string;
  category?: string;
  uom: string;
  base_price: number;
  currency: string;
  index: string;
  make_or_buy?: MaterialMakeOrBuy;
  country?: MaterialCountry;
  incoterms?: string;
  packaging_type?: string;
  packaging_cost?: number;
  delivery_method?: string;
  delivery_cost?: number;
  customs_clearance?: number;
  transaction_costs_pct?: number;
}

export interface BomItem {
  material: string;
  qty: number;
  scrap_pct: number;
}

export type PersonnelCategory = 'ОПР' | 'РПП' | 'РСС';

export interface PayrollRole {
  role: string;
  personnel_category?: PersonnelCategory;
  shift?: 1 | 2 | 3;
  headcount: number[];
  monthly_salary: number;
  social_pct: number;
  allocation_pct?: number;
}

export type MachineCostCategory =
  | 'electricity'
  | 'maintenance'
  | 'repair'
  | 'auxiliary'
  | 'depreciation'
  | 'building'
  | 'other';

export interface MachineHoursItem {
  id: string;
  equipment: string;
  power_kw: number;
  base_hours: number;
  tariff: number;
  index_indicator?: string;
  maintenance?: number;
  repair?: number;
  auxiliary?: number;
  depreciation?: number;
  building?: number;
  other?: number;
  indexes?: Partial<Record<MachineCostCategory, string>>;
}

export type OverheadCategory =
  | 'materials'
  | 'energy'
  | 'repair'
  | 'tools'
  | 'labor_protection'
  | 'transport'
  | 'rent'
  | 'defects'
  | 'warranty'
  | 'insurance'
  | 'laboratories'
  | 'it'
  | 'waste'
  | 'cleaning'
  | 'security'
  | 'other';

export interface OverheadItem {
  name: string;
  driver:
    | 'fixed'
    | 'per_unit'
    | 'per_machine_hour'
    | 'per_labor_hour'
    | 'pct_of_direct_labor'
    | 'electricity';
  value: number;
  category?: string;
  attachments?: CapexAttachment[];
}

export type SgaCategory =
  | 'taxes'
  | 'insurance'
  | 'rent'
  | 'security'
  | 'communications'
  | 'corporate_events'
  | 'business_travel'
  | 'representation'
  | 'legal'
  | 'it'
  | 'transportation'
  | 'catering'
  | 'materials'
  | 'car_compensation'
  | 'vehicle_maintenance'
  | 'marketing'
  | 'marketing_design'
  | 'marketing_events'
  | 'marketing_advertising'
  | 'marketing_other'
  | 'commissions'
  | 'other_admin';

export type PersonnelOverheadValues = Record<PersonnelCategory, number>;

export type PersonnelOverheadRowKey =
  | 'incentives'
  | 'vacation'
  | 'vacation_reserve'
  | 'non_worked'
  | 'other_accruals'
  | 'bonus_reserve'
  | 'social_override'
  | 'other';

export interface PersonnelOverheadConfig {
  incentives: PersonnelOverheadValues;
  vacation: PersonnelOverheadValues;
  vacation_reserve: PersonnelOverheadValues;
  non_worked: PersonnelOverheadValues;
  other_accruals: PersonnelOverheadValues;
  bonus_reserve: PersonnelOverheadValues;
  social_override: PersonnelOverheadValues;
  other: PersonnelOverheadValues;
  /** Per-row indexation indicator (WAGE_INDEX, CPI, NONE, ...). */
  index_indicators?: Partial<Record<PersonnelOverheadRowKey, string>>;
  /** @deprecated Legacy single indicator for the whole table. */
  index_indicator?: string;
}

export interface SgaItem {
  name: string;
  driver: 'fixed' | 'pct_revenue' | 'per_unit';
  value: number;
  group?: 'sga' | 'transport';
  category?: string;
}

export type CapexPaymentMode = 'percent' | 'amount';

export interface CapexItem {
  id: string;
  asset: string;
  group: string;
  amount: number;
  life: number;
  commissioning_year: number;
  customer?: string;
  technology?: string;
  payments?: Record<string, number>;
  payment_mode?: CapexPaymentMode;
  payment_percents?: Record<string, number>;
  attachments?: CapexAttachment[];
}

export interface DebtTranche {
  id: string;
  amount: number;
  rate_pct: number;
  tenor: number;
  grace: number;
  repayment: string;
  drawdown: Record<string, number>;
  repayment_schedule?: Record<string, number>;
  manual_principal?: Record<string, number>;
  manual_interest?: Record<string, number>;
  principal_start?: string;
  principal_term_years?: number;
  interest_start?: string;
  interest_term_years?: number;
  interest_start_year?: number;
  interest_years?: number;
}

export type FundingSourceId =
  | 'bank_credit'
  | 'intragroup_loan'
  | 'equity'
  | 'frp_loan'
  | 'grant';

export interface FundingRow {
  id: string;
  source: FundingSourceId;
  rate_pct: number;
  amounts: Record<string, number>;
  description?: string;
  repayable?: boolean;
  tenor?: number;
  grace?: number;
  repayment_schedule?: Record<string, number>;
  manual_principal?: Record<string, number>;
  manual_interest?: Record<string, number>;
  principal_start?: string;
  principal_term_years?: number;
  interest_start?: string;
  interest_term_years?: number;
}

export interface Funding {
  equity: { year: number; amount: number }[];
  debt: DebtTranche[];
  grants: { year: number; amount: number; repayable: boolean }[];
  rows?: FundingRow[];
  source_rates?: Partial<Record<FundingSourceId, number>>;
}

export interface OtherIncome {
  name: string;
  amount: number[];
}

export interface LaunchDev {
  name: string;
  year: number;
  amount: number;
  treatment: 'capex' | 'opex';
}

export interface ToolingRd {
  type: string;
  year: number;
  revenue: number;
  cost: number;
}

export interface PortfolioMilestone {
  title: string;
  date: string;
  status: string;
}

export type GanttTaskType = 'task' | 'project' | 'milestone';
export type GanttMilestoneKind = 'important' | 'ordinary';
export type GanttReportLevel = 1 | 2 | 3;
export type GanttMeetingStatus = 'on_track' | 'at_risk' | 'blocked' | 'done';

export interface GanttTask {
  id: string | number;
  text: string;
  start_date: string;
  duration: number;
  progress?: number;
  parent?: string | number;
  type?: GanttTaskType;
  milestone_kind?: GanttMilestoneKind;
  owner?: string;
  open?: boolean;
  report_level?: GanttReportLevel;
  meeting_status?: GanttMeetingStatus;
  status_note?: string;
}

export interface GanttLink {
  id: string | number;
  source: string | number;
  target: string | number;
  type: string;
  lag?: number;
}

export interface GanttBaselineTask {
  start_date: string;
  duration: number;
}

export interface GanttBaseline {
  savedAt: string;
  tasks: Record<string, GanttBaselineTask>;
}

export interface GanttData {
  tasks: GanttTask[];
  links: GanttLink[];
  baseline?: GanttBaseline;
}

export interface PortfolioRisk {
  title: string;
  probability: string;
  impact: string;
  mitigation: string;
}

export interface PortfolioImage {
  id: string;
  image: string;
  caption: string;
}

export interface PortfolioData {
  externalId?: string;
  code: string;
  name: string;
  product: string;
  direction: string;
  stage: string;
  status: string;
  priority: string;
  riskLevel: 'high' | 'medium' | 'low';
  owner: string;
  customers: string[];
  enterprise: string;
  funding: string;
  budget: number;
  spent: number;
  effect: number;
  npv: number;
  irr: number;
  payback: number;
  pp719Score: number;
  startDate: string;
  endDate: string;
  goal: string;
  description: string;
  milestones: PortfolioMilestone[];
  risks: PortfolioRisk[];
  criteria: Record<string, boolean>;
  productImages: PortfolioImage[];
  programImages: PortfolioImage[];
  gantt?: GanttData;
  ganttDemoVersion?: number;
  updatedAt: string;
}

export interface SampleProject {
  project: ProjectConfig;
  scenarios?: Scenario[];
  applications?: ProjectApplication[];
  wacc?: WaccConfig;
  macro: Record<string, number[]>;
  products: Product[];
  materials: Material[];
  bom: Record<string, BomItem[]>;
  routing?: RoutingItem[];
  tech_process_documents?: TechProcessDocument[];
  price_documents?: PriceDocument[];
  payroll: {
    direct: PayrollRole[];
    indirect: PayrollRole[];
    sga: PayrollRole[];
  };
  personnel_overhead?: PersonnelOverheadConfig;
  machine_hours?: MachineHoursItem[];
  overhead: OverheadItem[];
  sga: SgaItem[];
  capex: CapexItem[];
  tooling_assets?: CapexItem[];
  tooling_groups?: string[];
  depreciation: { method: string; convention: string };
  tax: {
    profit_pct: number;
    loss_carryforward_years: number;
    property_pct?: number;
    vat_pct?: number;
    vat_recoverable?: boolean;
    prices_include_vat?: boolean;
    vat_wc_days?: number;
  };
  working_capital: { ar_days: number; ap_days: number; inventory_days: number };
  funding: Funding;
  other_income: OtherIncome[];
  other_expense: OtherIncome[];
  launch_dev: LaunchDev[];
  tooling_rd_revenue: ToolingRd[];
  contingency: { capex_pct: number };
  terminal_value: { year: number; amount: number };
}

export interface YearRow {
  year: number;
  revenue: number;
  cogsCash: number;
  materialCost: number;
  directLabor: number;
  transportCost: number;
  directCost: number;
  otherDirectCost: number;
  overhead: number;
  electricityCost: number;
  productionPersonnel: number;
  productionOther: number;
  productionOverhead: number;
  productionDepreciation: number;
  grossProfit: number;
  grossMarginPct: number;
  marginalProfit: number;
  contributionMarginPct: number;
  sga: number;
  sgaPersonnel: number;
  sgaPayrollBase: number;
  sgaFot: number;
  sgaIncentives: number;
  sgaVacation: number;
  sgaVacationReserve: number;
  sgaNonWorked: number;
  sgaOtherAccruals: number;
  sgaSocial: number;
  sgaBonusReserve: number;
  sgaOtherPersonnel: number;
  sgaOther: number;
  sgaDepreciation: number;
  otherIncome: number;
  otherExpense: number;
  ebitda: number;
  depreciation: number;
  ebit: number;
  interest: number;
  propertyTax: number;
  ebt: number;
  tax: number;
  netProfit: number;
  vatNet: number;
  machineHours: number;
  laborHours: number;
  ar: number;
  inventory: number;
  ap: number;
  wc: number;
  deltaWc: number;
  cfo: number;
  cfi: number;
  cff: number;
  fcf: number;
  fcff: number;
  fcfe: number;
  netCf: number;
  debtClosing: number;
  nbv: number;
  cumFcf: number;
  discountedFcf: number;
  cumDiscountedFcf: number;
  capex: number;
  contingency: number;
  equity: number;
  debtDrawdown: number;
  principal: number;
  grants: number;
}

export interface OverheadComponentBreakdown {
  key: string;
  label: string;
  type: 'calculated' | 'manual';
  category: OverheadCategory;
  values: number[];
}

export interface BreakdownItem {
  key: string;
  label: string;
  category: SgaCategory;
  values: number[];
}

export interface EngineResult {
  years: number[];
  rows: YearRow[];
  scenarioId: string;
  scenarioName: string;
  discountRate: number;
  waccPct: number | null;
  costOfEquityPct: number | null;
  fcff: CashFlowMetrics;
  fcfe: CashFlowMetrics;
  productMetrics: ProductMetricYear[];
  balance: BalanceRow[];
  overheadBreakdown: OverheadComponentBreakdown[];
  sgaBreakdown: BreakdownItem[];
  totals: {
    revenue: number;
    ebitda: number;
    netProfit: number;
    capex: number;
    fcf: number;
    propertyTax: number;
    vatNet: number;
  };
}
