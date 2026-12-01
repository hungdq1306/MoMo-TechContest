import { getMockScenario, MOCK_SCENARIOS } from "../fixtures/scenarios";
import {
  ApiClientError,
  DevMockNoMatchError,
  type AnalysisResult,
  type ApiClient,
  type BudgetSummaryRequest,
  type BudgetSummaryResponse,
  type CreditOptionTerms,
  type HealthResponse,
  type ProductInput,
  type PurchaseCheckRequest,
  type PurchaseCheckResponse,
  type SimulateRequest,
  type SimulationResult,
  type WhatIfRequest,
  type WhatIfResult,
} from "./types";

export const MOCK_BANNER_LABEL = "DỮ LIỆU MẪU PHÁT TRIỂN";
export const DEV_MOCK_NO_MATCH_MESSAGE =
  "Chưa có kết quả mẫu cho dữ liệu này. Nạp lại ca mẫu hoặc dùng backend live.";

function canonicalSort(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalSort);
  }
  if (value !== null && typeof value === "object") {
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(value).sort()) {
      sorted[key] = canonicalSort((value as Record<string, unknown>)[key]);
    }
    return sorted;
  }
  return value;
}

function canonicalStringify(value: unknown): string {
  return JSON.stringify(canonicalSort(value));
}

/**
 * Chuan hoa ProductInput de doi chieu canonical voi fixture snapshot.
 * Chi bo qua input_revision (request tracing); giu nguyen moi truong nghiep vu.
 */
export function normalizeAnalyzeForMatch(req: ProductInput): Record<string, unknown> {
  const needs = req.needs_context ?? {};
  return {
    text: req.text ?? null,
    reference_url: req.reference_url || null,
    images: (req.images ?? []).map((img) => ({
      image_id: img.image_id,
      mime_type: img.mime_type,
      data_base64: img.data_base64,
      filename: img.filename ?? null,
    })),
    needs_context: {
      primary_goal: needs.primary_goal ?? null,
      usage_frequency: needs.usage_frequency ?? null,
      urgency: needs.urgency ?? null,
      has_existing_alternative: needs.has_existing_alternative ?? null,
      answers: (needs.answers ?? []).map((ans) => ({
        question_id: ans.question_id,
        answer: ans.answer,
      })),
    },
  };
}

function normalizeCreditOption(
  opt: CreditOptionTerms | null | undefined
): Record<string, unknown> | null {
  if (!opt) return null;
  return {
    plan_code: opt.plan_code,
    applicability: opt.applicability ?? "applicable",
    term_months: opt.term_months,
    first_due_date: opt.first_due_date ?? null,
    due_anchor_day: opt.due_anchor_day ?? null,
    total_fee_vnd: opt.total_fee_vnd ?? null,
    fee_collection_mode: opt.fee_collection_mode ?? null,
    is_assumed_terms: opt.is_assumed_terms ?? false,
    unsupported_reason: opt.unsupported_reason ?? null,
  };
}

/**
 * Chuan hoa SimulateRequest de doi chieu canonical voi fixture snapshot.
 * Chi bo qua input_revision va confirmed_by_user_at (tracing/timestamp).
 */
export function normalizeSimulateForMatch(req: SimulateRequest): Record<string, unknown> {
  return {
    profile: {
      as_of_date: req.profile.as_of_date,
      currency: req.profile.currency ?? "VND",
      initial_balance_vnd: req.profile.initial_balance_vnd,
      reserve_floor_vnd: req.profile.reserve_floor_vnd,
      recurring_flows: (req.profile.recurring_flows ?? []).map((f) => ({
        flow_id: f.flow_id,
        label: f.label,
        direction: f.direction,
        amount_vnd: f.amount_vnd,
        anchor_day: f.anchor_day,
        start_date: f.start_date,
        end_date: f.end_date ?? null,
        category: f.category ?? "income",
      })),
      one_off_events: (req.profile.one_off_events ?? []).map((e) => ({
        event_id: e.event_id,
        label: e.label,
        direction: e.direction,
        amount_vnd: e.amount_vnd,
        event_date: e.event_date,
        category: e.category ?? "one_off_expense",
      })),
      existing_debt_events: (req.profile.existing_debt_events ?? []).map((e) => ({
        event_id: e.event_id,
        label: e.label,
        direction: e.direction,
        amount_vnd: e.amount_vnd,
        event_date: e.event_date,
        category: e.category ?? "existing_debt",
      })),
    },
    confirmed_product: {
      product_name: req.confirmed_product.product_name,
      variant: req.confirmed_product.variant ?? null,
      confirmed_price_vnd: req.confirmed_product.confirmed_price_vnd ?? null,
      is_price_confirmed: req.confirmed_product.is_price_confirmed ?? false,
      currency: req.confirmed_product.currency ?? "VND",
      includes_shipping_and_discounts:
        req.confirmed_product.includes_shipping_and_discounts ?? true,
      reference_url: req.confirmed_product.reference_url ?? null,
      provenance: req.confirmed_product.provenance ?? "user_confirmed",
    },
    payment_terms: {
      purchase_date: req.payment_terms.purchase_date,
      pay_later_1: normalizeCreditOption(req.payment_terms.pay_later_1),
      installments_3: normalizeCreditOption(req.payment_terms.installments_3),
      installments_6: normalizeCreditOption(req.payment_terms.installments_6),
    },
  };
}

function normalizeBudgetSummaryForMatch(
  req: BudgetSummaryRequest
): Record<string, unknown> {
  return {
    month: req.month,
    entries: (req.entries ?? []).map((e) => ({
      entry_id: e.entry_id,
      direction: e.direction,
      amount_vnd: e.amount_vnd,
      occurred_on: e.occurred_on,
      category_id: e.category_id,
      note: e.note ?? null,
      source_review_id: e.source_review_id ?? null,
    })),
    budget: req.budget
      ? {
          month: req.budget.month,
          total_limit_vnd: req.budget.total_limit_vnd ?? null,
          category_limits: req.budget.category_limits ?? [],
        }
      : null,
    coverage: {
      status: req.coverage?.status ?? "unknown",
      tracking_started_on: req.coverage?.tracking_started_on ?? null,
    },
  };
}

function normalizePurchaseCheckForMatch(
  req: PurchaseCheckRequest
): Record<string, unknown> {
  return {
    month: req.month,
    category_id: req.category_id ?? null,
    confirmed_product: {
      product_name: req.confirmed_product.product_name,
      variant: req.confirmed_product.variant ?? null,
      confirmed_price_vnd: req.confirmed_product.confirmed_price_vnd ?? null,
      is_price_confirmed: req.confirmed_product.is_price_confirmed ?? false,
      currency: req.confirmed_product.currency ?? "VND",
      includes_shipping_and_discounts:
        req.confirmed_product.includes_shipping_and_discounts ?? true,
      reference_url: req.confirmed_product.reference_url ?? null,
      provenance: req.confirmed_product.provenance ?? "user_confirmed",
    },
    needs_context: {
      usage_purpose: req.needs_context?.usage_purpose ?? null,
      has_existing_alternative:
        req.needs_context?.has_existing_alternative ?? "unknown",
      urgency: req.needs_context?.urgency ?? "unknown",
    },
    entries: (req.entries ?? []).map((e) => ({
      entry_id: e.entry_id,
      direction: e.direction,
      amount_vnd: e.amount_vnd,
      occurred_on: e.occurred_on,
      category_id: e.category_id,
      source_review_id: e.source_review_id ?? null,
    })),
    budget: req.budget
      ? {
          month: req.budget.month,
          total_limit_vnd: req.budget.total_limit_vnd ?? null,
          category_limits: req.budget.category_limits ?? [],
        }
      : null,
    coverage: {
      status: req.coverage?.status ?? "unknown",
      tracking_started_on: req.coverage?.tracking_started_on ?? null,
    },
    already_recorded: req.already_recorded ?? false,
  };
}

function sleepWithSignal(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException("Aborted", "AbortError"));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException("Aborted", "AbortError"));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export interface MockClientOptions {
  scenarioId?: string;
  simulatedDelayMs?: number;
}

export function createMockClient(
  optionsOrScenarioId?: string | MockClientOptions
): ApiClient {
  const opts: MockClientOptions =
    typeof optionsOrScenarioId === "string"
      ? { scenarioId: optionsOrScenarioId }
      : (optionsOrScenarioId ?? {});

  const selected = getMockScenario(opts.scenarioId);
  const delayMs = opts.simulatedDelayMs ?? 0;

  return {
    transportKind: "mock",
    async getHealth(signal?: AbortSignal): Promise<HealthResponse> {
      await sleepWithSignal(delayMs, signal);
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

    async analyze(
      payload: ProductInput,
      signal?: AbortSignal
    ): Promise<AnalysisResult> {
      await sleepWithSignal(delayMs, signal);

      if (selected.error_response && !selected.invalid_analyze_request) {
        throw new ApiClientError(
          selected.error_status_code ?? 503,
          structuredClone(selected.error_response)
        );
      }

      const incomingKey = canonicalStringify(normalizeAnalyzeForMatch(payload));

      for (const candidate of [selected, ...MOCK_SCENARIOS]) {
        if (candidate.invalid_analyze_request && candidate.error_response) {
          const invalidReq = candidate.invalid_analyze_request as ProductInput;
          if (
            canonicalStringify(normalizeAnalyzeForMatch(invalidReq)) ===
            incomingKey
          ) {
            throw new ApiClientError(
              candidate.error_status_code ?? 422,
              structuredClone(candidate.error_response)
            );
          }
        }
      }

      for (const candidate of [selected, ...MOCK_SCENARIOS]) {
        if (candidate.analyze_request && candidate.analyze_response) {
          const candidateKey = canonicalStringify(
            normalizeAnalyzeForMatch(candidate.analyze_request)
          );
          if (candidateKey === incomingKey) {
            const cloned = structuredClone(candidate.analyze_response);
            cloned.input_revision = payload.input_revision;
            return cloned;
          }
        }
      }

      throw new DevMockNoMatchError(DEV_MOCK_NO_MATCH_MESSAGE);
    },

    async simulate(
      payload: SimulateRequest,
      signal?: AbortSignal
    ): Promise<SimulationResult> {
      await sleepWithSignal(delayMs, signal);

      if (selected.error_response && !selected.invalid_analyze_request) {
        throw new ApiClientError(
          selected.error_status_code ?? 503,
          structuredClone(selected.error_response)
        );
      }

      const incomingKey = canonicalStringify(normalizeSimulateForMatch(payload));

      for (const candidate of [selected, ...MOCK_SCENARIOS]) {
        if (candidate.simulate_request && candidate.simulate_response) {
          const candidateKey = canonicalStringify(
            normalizeSimulateForMatch(candidate.simulate_request)
          );
          if (candidateKey === incomingKey) {
            const cloned = structuredClone(candidate.simulate_response);
            cloned.input_revision = payload.input_revision;
            return cloned;
          }
        }
      }

      throw new DevMockNoMatchError(DEV_MOCK_NO_MATCH_MESSAGE);
    },

    async budgetSummary(
      payload: BudgetSummaryRequest,
      signal?: AbortSignal
    ): Promise<BudgetSummaryResponse> {
      await sleepWithSignal(delayMs, signal);

      if (selected.error_response && !selected.invalid_analyze_request) {
        throw new ApiClientError(
          selected.error_status_code ?? 503,
          structuredClone(selected.error_response)
        );
      }

      const incomingKey = canonicalStringify(
        normalizeBudgetSummaryForMatch(payload)
      );
      for (const candidate of [selected, ...MOCK_SCENARIOS]) {
        if (
          candidate.budget_summary_request &&
          candidate.budget_summary_response
        ) {
          const candidateKey = canonicalStringify(
            normalizeBudgetSummaryForMatch(candidate.budget_summary_request)
          );
          if (candidateKey === incomingKey) {
            const cloned = structuredClone(candidate.budget_summary_response);
            if (payload.revisions) {
              cloned.revisions = { ...payload.revisions };
            }
            return cloned;
          }
        }
      }

      throw new DevMockNoMatchError(DEV_MOCK_NO_MATCH_MESSAGE);
    },

    async purchaseCheck(
      payload: PurchaseCheckRequest,
      signal?: AbortSignal
    ): Promise<PurchaseCheckResponse> {
      await sleepWithSignal(delayMs, signal);

      if (selected.error_response && !selected.invalid_analyze_request) {
        throw new ApiClientError(
          selected.error_status_code ?? 503,
          structuredClone(selected.error_response)
        );
      }

      const incomingKey = canonicalStringify(
        normalizePurchaseCheckForMatch(payload)
      );
      for (const candidate of [selected, ...MOCK_SCENARIOS]) {
        if (
          candidate.purchase_check_request &&
          candidate.purchase_check_response
        ) {
          const candidateKey = canonicalStringify(
            normalizePurchaseCheckForMatch(candidate.purchase_check_request)
          );
          if (candidateKey === incomingKey) {
            const cloned = structuredClone(candidate.purchase_check_response);
            cloned.review_id = payload.review_id;
            if (payload.revisions) {
              cloned.revisions = { ...payload.revisions };
            }
            return cloned;
          }
        }
      }

      throw new DevMockNoMatchError(DEV_MOCK_NO_MATCH_MESSAGE);
    },

    async whatIf(
      payload: WhatIfRequest,
      signal?: AbortSignal
    ): Promise<WhatIfResult> {
      await sleepWithSignal(delayMs, signal);
      if (selected.error_response) {
        throw new ApiClientError(
          selected.error_status_code ?? 500,
          structuredClone(selected.error_response)
        );
      }
      if (selected.what_if_request && selected.what_if_response) {
        if (
          selected.what_if_request.question_vi.trim() ===
            payload.question_vi.trim() &&
          selected.what_if_request.reference_date === payload.reference_date
        ) {
          const cloned = structuredClone(selected.what_if_response);
          cloned.input_revision = payload.input_revision;
          return cloned;
        }
      }
      throw new DevMockNoMatchError(DEV_MOCK_NO_MATCH_MESSAGE);
    },
    async acquireProductUrl() {
      throw new DevMockNoMatchError("Lấy dữ liệu URL cần backend live; không có kết quả mẫu thay thế.");
    },
  };
}
