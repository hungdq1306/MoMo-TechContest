import readyWithinReserve from "../../../../fixtures/api/scenario_ready_within_reserve.json";
import belowReserve from "../../../../fixtures/api/scenario_below_reserve.json";
import missingPriceVariant from "../../../../fixtures/api/scenario_missing_price_variant.json";
import missingReviews from "../../../../fixtures/api/scenario_missing_reviews.json";
import incompleteTermsMissingFee from "../../../../fixtures/api/scenario_incomplete_terms_missing_fee.json";
import validationError from "../../../../fixtures/api/scenario_validation_error.json";
import providerUnavailable from "../../../../fixtures/api/scenario_provider_unavailable.json";
import providerTimeout from "../../../../fixtures/api/scenario_provider_timeout.json";
import whatIfClarification from "../../../../fixtures/api/scenario_what_if_clarification.json";
import type {
  AnalysisResult,
  ApiError,
  SimulationResult,
  WhatIfResult,
} from "../api/types";

export interface MockScenarioEntry {
  fixture_id: string;
  provenance: "test_fixture";
  description: string;
  analyze_response?: AnalysisResult;
  simulate_response?: SimulationResult;
  what_if_response?: WhatIfResult;
  error_status_code?: number;
  error_response?: ApiError;
}

export const MOCK_SCENARIOS: MockScenarioEntry[] = [
  readyWithinReserve as unknown as MockScenarioEntry,
  belowReserve as unknown as MockScenarioEntry,
  missingPriceVariant as unknown as MockScenarioEntry,
  missingReviews as unknown as MockScenarioEntry,
  incompleteTermsMissingFee as unknown as MockScenarioEntry,
  validationError as unknown as MockScenarioEntry,
  providerUnavailable as unknown as MockScenarioEntry,
  providerTimeout as unknown as MockScenarioEntry,
  whatIfClarification as unknown as MockScenarioEntry,
];

export function getMockScenario(scenarioId?: string): MockScenarioEntry {
  return (
    MOCK_SCENARIOS.find((item) => item.fixture_id === scenarioId) ??
    MOCK_SCENARIOS[0]
  );
}
