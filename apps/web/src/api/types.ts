import type { components } from "../generated/api";

export type HealthResponse = components["schemas"]["HealthResponse"];
export type ProductInput = components["schemas"]["ProductInput"];
export type AnalysisResult = components["schemas"]["AnalysisResult"];
export type SimulateRequest = components["schemas"]["SimulateRequest"];
export type SimulationResult = components["schemas"]["SimulationResult"];
export type PlanSimulationResult = components["schemas"]["PlanSimulationResult"];
export type WhatIfRequest = components["schemas"]["WhatIfRequest"];
export type WhatIfResult = components["schemas"]["WhatIfResult"];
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

export interface ApiClient {
  readonly transportKind: "live" | "mock";
  getHealth(signal?: AbortSignal): Promise<HealthResponse>;
  analyze(payload: ProductInput, signal?: AbortSignal): Promise<AnalysisResult>;
  simulate(payload: SimulateRequest, signal?: AbortSignal): Promise<SimulationResult>;
  whatIf(payload: WhatIfRequest, signal?: AbortSignal): Promise<WhatIfResult>;
}
