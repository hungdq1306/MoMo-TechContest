import { getMockScenario } from "../fixtures/scenarios";
import {
  ApiClientError,
  type AnalysisResult,
  type ApiClient,
  type HealthResponse,
  type ProductInput,
  type SimulateRequest,
  type SimulationResult,
  type WhatIfRequest,
  type WhatIfResult,
} from "./types";

export const MOCK_BANNER_LABEL = "DỮ LIỆU MẪU PHÁT TRIỂN";

export function createMockClient(initialScenarioId?: string): ApiClient {
  const scenario = getMockScenario(initialScenarioId);

  return {
    transportKind: "mock",
    async getHealth(): Promise<HealthResponse> {
      return {
        status: "ok",
        app_env: "development",
        app_version: "0.1.0-mock-fixture",
        contract_version: "v0.1",
        stage: "m0_scaffold",
        business_timezone: "Asia/Ho_Chi_Minh",
        capabilities: {
          analyze_live: false,
          simulate_live: false,
          what_if_live: false,
          ai_provider: "gemini",
          ai_configured: false,
          ai_status: "not_configured",
        },
        server_time: new Date().toISOString(),
      };
    },
    async analyze(_payload: ProductInput): Promise<AnalysisResult> {
      if (scenario.error_response) {
        throw new ApiClientError(
          scenario.error_status_code ?? 500,
          scenario.error_response
        );
      }
      if (!scenario.analyze_response) {
        throw new ApiClientError(422, {
          request_id: "req_mock_no_analyze",
          error: {
            code: "VALIDATION_ERROR",
            message: `Kich ban '${scenario.fixture_id}' chi minh hoa simulate/what-if.`,
            field_errors: [],
            retryable: false,
          },
        });
      }
      return scenario.analyze_response;
    },
    async simulate(_payload: SimulateRequest): Promise<SimulationResult> {
      if (scenario.error_response) {
        throw new ApiClientError(
          scenario.error_status_code ?? 500,
          scenario.error_response
        );
      }
      if (!scenario.simulate_response) {
        throw new ApiClientError(422, {
          request_id: "req_mock_no_simulate",
          error: {
            code: "VALIDATION_ERROR",
            message: `Kich ban '${scenario.fixture_id}' chua du dieu kien chay simulate.`,
            field_errors: [],
            retryable: false,
          },
        });
      }
      return scenario.simulate_response;
    },
    async whatIf(_payload: WhatIfRequest): Promise<WhatIfResult> {
      if (scenario.error_response) {
        throw new ApiClientError(
          scenario.error_status_code ?? 500,
          scenario.error_response
        );
      }
      if (!scenario.what_if_response) {
        throw new ApiClientError(501, {
          request_id: "req_mock_no_whatif",
          error: {
            code: "NOT_IMPLEMENTED",
            message: `Kich ban '${scenario.fixture_id}' khong co du lieu what-if.`,
            field_errors: [],
            retryable: false,
          },
        });
      }
      return scenario.what_if_response;
    },
  };
}
