import type { components } from "../generated/api";

export type HealthResponse = components["schemas"]["HealthResponse"];
export type ProductInput = components["schemas"]["ProductInput"];
export type ProductUrlRequest = components["schemas"]["ProductUrlRequest"];
export type ProductUrlResult = components["schemas"]["ProductUrlResult"];
export type AnalysisResult = components["schemas"]["AnalysisResult"];
export type ConfirmedProduct = components["schemas"]["ConfirmedProduct"];
export type FinancialProfile = components["schemas"]["FinancialProfile"];
export type CashEvent = components["schemas"]["CashEvent"];
export type RecurringFlow = components["schemas"]["RecurringFlow"];
export type CreditOptionTerms = components["schemas"]["CreditOptionTerms"];
export type PaymentTerms = components["schemas"]["PaymentTerms"];
export type SimulateRequest = components["schemas"]["SimulateRequest"];
export type SimulationResult = components["schemas"]["SimulationResult"];
export type PlanSimulationResult = components["schemas"]["PlanSimulationResult"];
export type WhatIfRequest = components["schemas"]["WhatIfRequest"];
export type WhatIfResult = components["schemas"]["WhatIfResult"];
export type LedgerEntry = components["schemas"]["LedgerEntry"];
export type LedgerDirection = LedgerEntry["direction"];
export type LedgerCategoryId = LedgerEntry["category_id"];
export type CategoryBudgetLimit = components["schemas"]["CategoryBudgetLimit"];
export type ExpenseCategoryId = CategoryBudgetLimit["category_id"];
export type IncomeCategoryId = Exclude<LedgerCategoryId, ExpenseCategoryId>;
export type MonthlyBudgetConfig = components["schemas"]["MonthlyBudgetConfig"];
export type MonthCoverageInfo = components["schemas"]["MonthCoverageInfo"];
export type MonthCoverageStatus = NonNullable<MonthCoverageInfo["status"]>;
export type SnapshotRevisions = components["schemas"]["SnapshotRevisions"];
export type DailyLedgerTotal = components["schemas"]["DailyLedgerTotal"];
export type CategoryLedgerSummary = components["schemas"]["CategoryLedgerSummary"];
export type BudgetSummaryRequest = components["schemas"]["BudgetSummaryRequest"];
export type BudgetSummaryResponse = components["schemas"]["BudgetSummaryResponse"];
export type PurchaseCheckNeedsContext = components["schemas"]["PurchaseCheckNeedsContext"];
export type PurchaseCheckRequest = components["schemas"]["PurchaseCheckRequest"];
export type PurchaseCheckResponse = components["schemas"]["PurchaseCheckResponse"];
export type PurchaseAdvice = components["schemas"]["PurchaseAdvice"];
export type ApiError = components["schemas"]["ApiError"];

export class ApiClientError extends Error {
  readonly status: number;
  readonly apiError: ApiError;

  constructor(status: number, apiError: ApiError) {
    super(apiError.error.message);
    this.name = "ApiClientError";
    this.status = status;
    this.apiError = apiError;
  }
}

/**
 * Loi development rieng cua mock transport khi input nguoi dung khong khop fixture nao.
 * Tach biet hoan toan voi ApiError chuan cua backend.
 */
export class DevMockNoMatchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DevMockNoMatchError";
  }
}

export interface ApiClient {
  readonly transportKind: "live" | "mock";
  getHealth(signal?: AbortSignal): Promise<HealthResponse>;
  analyze(payload: ProductInput, signal?: AbortSignal): Promise<AnalysisResult>;
  acquireProductUrl(payload: ProductUrlRequest, signal?: AbortSignal): Promise<ProductUrlResult>;
  simulate(payload: SimulateRequest, signal?: AbortSignal): Promise<SimulationResult>;
  budgetSummary(
    payload: BudgetSummaryRequest,
    signal?: AbortSignal
  ): Promise<BudgetSummaryResponse>;
  purchaseCheck(
    payload: PurchaseCheckRequest,
    signal?: AbortSignal
  ): Promise<PurchaseCheckResponse>;
  whatIf(payload: WhatIfRequest, signal?: AbortSignal): Promise<WhatIfResult>;
}
