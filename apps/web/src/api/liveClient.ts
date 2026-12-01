import {
  ApiClientError,
  type ApiClient,
  type ApiError,
  type AnalysisResult,
  type BudgetSummaryRequest,
  type BudgetSummaryResponse,
  type HealthResponse,
  type ProductInput,
  type ProductUrlRequest,
  type ProductUrlResult,
  type PurchaseCheckRequest,
  type PurchaseCheckResponse,
  type SimulateRequest,
  type SimulationResult,
  type WhatIfRequest,
  type WhatIfResult,
} from "./types";

async function requestJson<T>(
  url: string,
  init: RequestInit
): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: {
      Accept: "application/json",
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...init.headers,
    },
  });

  const text = await response.text();
  let parsed: unknown = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = null;
  }

  if (!response.ok) {
    const apiError: ApiError =
      parsed && typeof parsed === "object" && "error" in parsed && "request_id" in parsed
        ? (parsed as ApiError)
        : {
            request_id: response.headers.get("X-Request-ID") || "req_client_fallback",
            error: {
              code: "INTERNAL_ERROR",
              message: `Loi HTTP ${response.status} tu may chu.`,
              field_errors: [],
              retryable: response.status >= 500,
            },
          };
    throw new ApiClientError(response.status, apiError);
  }

  return parsed as T;
}

export function createLiveClient(basePath: string): ApiClient {
  const base = basePath.replace(/\/+$/, "");

  return {
    transportKind: "live",
    acquireProductUrl(payload: ProductUrlRequest, signal) {
      return requestJson<ProductUrlResult>(`${base}/product-url`, {
        method: "POST", body: JSON.stringify(payload), signal,
      });
    },
    getHealth(signal) {
      return requestJson<HealthResponse>(`${base}/health`, { method: "GET", signal });
    },
    analyze(payload: ProductInput, signal) {
      return requestJson<AnalysisResult>(`${base}/analyze`, {
        method: "POST",
        body: JSON.stringify(payload),
        signal,
      });
    },
    simulate(payload: SimulateRequest, signal) {
      return requestJson<SimulationResult>(`${base}/simulate`, {
        method: "POST",
        body: JSON.stringify(payload),
        signal,
      });
    },
    budgetSummary(payload: BudgetSummaryRequest, signal) {
      return requestJson<BudgetSummaryResponse>(`${base}/budget-summary`, {
        method: "POST",
        body: JSON.stringify(payload),
        signal,
      });
    },
    purchaseCheck(payload: PurchaseCheckRequest, signal) {
      return requestJson<PurchaseCheckResponse>(`${base}/purchase-check`, {
        method: "POST",
        body: JSON.stringify(payload),
        signal,
      });
    },
    whatIf(payload: WhatIfRequest, signal) {
      return requestJson<WhatIfResult>(`${base}/what-if`, {
        method: "POST",
        body: JSON.stringify(payload),
        signal,
      });
    },
  };
}
