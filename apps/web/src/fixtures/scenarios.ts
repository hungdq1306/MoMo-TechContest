import readyWithinReserve from "../../../../fixtures/api/scenario_ready_within_reserve.json";
import belowReserve from "../../../../fixtures/api/scenario_below_reserve.json";
import missingPriceVariant from "../../../../fixtures/api/scenario_missing_price_variant.json";
import missingReviews from "../../../../fixtures/api/scenario_missing_reviews.json";
import incompleteTermsMissingFee from "../../../../fixtures/api/scenario_incomplete_terms_missing_fee.json";
import validationError from "../../../../fixtures/api/scenario_validation_error.json";
import providerUnavailable from "../../../../fixtures/api/scenario_provider_unavailable.json";
import providerTimeout from "../../../../fixtures/api/scenario_provider_timeout.json";
import whatIfClarification from "../../../../fixtures/api/scenario_what_if_clarification.json";
import budgetSummaryGolden from "../../../../fixtures/api/scenario_budget_summary_golden.json";
import purchaseCheckGolden from "../../../../fixtures/api/scenario_purchase_check_golden.json";
import type {
  AnalysisResult,
  ApiError,
  BudgetSummaryRequest,
  BudgetSummaryResponse,
  ProductInput,
  PurchaseCheckRequest,
  PurchaseCheckResponse,
  SimulateRequest,
  SimulationResult,
  WhatIfRequest,
  WhatIfResult,
} from "../api/types";

export interface MockScenarioEntry {
  fixture_id: string;
  provenance: "test_fixture";
  description: string;
  analyze_request?: ProductInput;
  invalid_analyze_request?: Record<string, unknown>;
  analyze_response?: AnalysisResult;
  simulate_request?: SimulateRequest;
  simulate_response?: SimulationResult;
  budget_summary_request?: BudgetSummaryRequest;
  budget_summary_response?: BudgetSummaryResponse;
  purchase_check_request?: PurchaseCheckRequest;
  purchase_check_response?: PurchaseCheckResponse;
  what_if_request?: WhatIfRequest;
  what_if_response?: WhatIfResult;
  error_status_code?: number;
  error_response?: ApiError;
}

function isObjectRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === "object" && val !== null && !Array.isArray(val);
}

function narrowSection<T>(val: unknown): T | undefined {
  if (!isObjectRecord(val)) return undefined;
  return val as T;
}

function parseFixtureEntry(raw: object): MockScenarioEntry {
  if (
    !isObjectRecord(raw) ||
    typeof raw.fixture_id !== "string" ||
    raw.provenance !== "test_fixture" ||
    typeof raw.description !== "string"
  ) {
    throw new Error("Fixture thieu metadata provenance='test_fixture' hop le.");
  }

  return {
    fixture_id: raw.fixture_id,
    provenance: "test_fixture",
    description: raw.description,
    analyze_request: narrowSection<ProductInput>(raw.analyze_request),
    invalid_analyze_request: narrowSection<Record<string, unknown>>(
      raw.invalid_analyze_request
    ),
    analyze_response: narrowSection<AnalysisResult>(raw.analyze_response),
    simulate_request: narrowSection<SimulateRequest>(raw.simulate_request),
    simulate_response: narrowSection<SimulationResult>(raw.simulate_response),
    budget_summary_request: narrowSection<BudgetSummaryRequest>(
      raw.budget_summary_request
    ),
    budget_summary_response: narrowSection<BudgetSummaryResponse>(
      raw.budget_summary_response
    ),
    purchase_check_request: narrowSection<PurchaseCheckRequest>(
      raw.purchase_check_request
    ),
    purchase_check_response: narrowSection<PurchaseCheckResponse>(
      raw.purchase_check_response
    ),
    what_if_request: narrowSection<WhatIfRequest>(raw.what_if_request),
    what_if_response: narrowSection<WhatIfResult>(raw.what_if_response),
    error_status_code:
      typeof raw.error_status_code === "number"
        ? raw.error_status_code
        : undefined,
    error_response: narrowSection<ApiError>(raw.error_response),
  };
}

export const MOCK_SCENARIOS: MockScenarioEntry[] = [
  parseFixtureEntry(budgetSummaryGolden),
  parseFixtureEntry(purchaseCheckGolden),
  parseFixtureEntry(readyWithinReserve),
  parseFixtureEntry(belowReserve),
  parseFixtureEntry(missingPriceVariant),
  parseFixtureEntry(missingReviews),
  parseFixtureEntry(incompleteTermsMissingFee),
  parseFixtureEntry(validationError),
  parseFixtureEntry(providerUnavailable),
  parseFixtureEntry(providerTimeout),
  parseFixtureEntry(whatIfClarification),
];

export const PURCHASE_FLOW_SCENARIO_IDS = new Set([
  "scenario_ready_within_reserve",
  "scenario_below_reserve",
  "scenario_missing_price_variant",
  "scenario_missing_reviews",
  "scenario_incomplete_terms_missing_fee",
  "scenario_validation_error",
  "scenario_provider_unavailable",
  "scenario_provider_timeout",
]);

export function getMockScenario(scenarioId?: string): MockScenarioEntry {
  return (
    MOCK_SCENARIOS.find((item) => item.fixture_id === scenarioId) ??
    MOCK_SCENARIOS[0]
  );
}
