import type { MockScenarioEntry } from "../fixtures/scenarios";
import {
  createDefaultCreditDraft,
  createDefaultStep3Draft,
  createEmptyStep1Draft,
  createEmptyStep2Draft,
} from "../features/purchase/draftDefaults";
import { formatVndInput } from "../lib/money";
import type {
  CashEventDraft,
  CreditOptionDraft,
  RecurringFlowDraft,
  Step1Draft,
  Step2Draft,
  Step3Draft,
} from "../lib/validation";

function mapCreditFromFixture(
  planCode: "pay_later_1" | "installments_3" | "installments_6",
  termMonths: 1 | 3 | 6,
  opt:
    | {
        applicability?: "applicable" | "not_applicable";
        first_due_date?: string | null;
        due_anchor_day?: number | null;
        total_fee_vnd?: number | null;
        fee_collection_mode?: "spread_even" | "upfront" | "unsupported" | null;
        is_assumed_terms?: boolean;
        unsupported_reason?: string | null;
      }
    | null
    | undefined
): CreditOptionDraft {
  if (!opt) {
    return createDefaultCreditDraft(planCode, termMonths);
  }
  return {
    planCode,
    termMonths,
    applicability: opt.applicability ?? "applicable",
    firstDueDate: opt.first_due_date ?? "",
    dueAnchorDayText:
      opt.due_anchor_day !== null && opt.due_anchor_day !== undefined
        ? String(opt.due_anchor_day)
        : "",
    totalFeeText: formatVndInput(opt.total_fee_vnd),
    feeCollectionMode: opt.fee_collection_mode ?? "",
    isAssumedTerms: opt.is_assumed_terms ?? false,
    unsupportedReason: opt.unsupported_reason ?? "",
  };
}

export interface LoadedPresetState {
  step1Draft: Step1Draft;
  step2Draft: Step2Draft;
  step3Draft: Step3Draft;
  recommendedStartStep: 1 | 2;
  presetNotice: string;
}

export function buildPresetStateFromScenario(
  scenario: MockScenarioEntry,
  fallbackAnalyzeScenario?: MockScenarioEntry
): LoadedPresetState {
  const step1Draft = createEmptyStep1Draft();
  const step2Draft = createEmptyStep2Draft();
  const step3Draft = createDefaultStep3Draft();
  let recommendedStartStep: 1 | 2 = 1;
  let presetNotice = `Đã nạp đồng bộ dữ liệu đầu vào của ca mẫu "${scenario.fixture_id}".`;

  if (scenario.invalid_analyze_request) {
    const rawText = scenario.invalid_analyze_request.text;
    const rawUrl = scenario.invalid_analyze_request.reference_url;
    step1Draft.text = typeof rawText === "string" ? rawText : "";
    step1Draft.referenceUrl = typeof rawUrl === "string" ? rawUrl : "";
    presetNotice =
      "Đã nạp ca lỗi validation (chỉ có URL, thiếu văn bản và ảnh) để kiểm tra chặn đầu vào.";
  } else if (scenario.analyze_request) {
    const req = scenario.analyze_request;
    step1Draft.text = req.text ?? "";
    step1Draft.referenceUrl = req.reference_url ?? "";
    const needs = req.needs_context;
    step1Draft.primaryGoal = needs?.primary_goal ?? "";
    step1Draft.usageFrequency = needs?.usage_frequency ?? "";
    step1Draft.urgency = needs?.urgency ?? "";
    step1Draft.hasExistingAlternative =
      needs?.has_existing_alternative === true
        ? "yes"
        : needs?.has_existing_alternative === false
          ? "no"
          : "unknown";
  } else if (scenario.error_response && fallbackAnalyzeScenario?.analyze_request) {
    const req = fallbackAnalyzeScenario.analyze_request;
    step1Draft.text = req.text ?? "";
    step1Draft.referenceUrl = req.reference_url ?? "";
    const needs = req.needs_context;
    step1Draft.primaryGoal = needs?.primary_goal ?? "";
    step1Draft.usageFrequency = needs?.usage_frequency ?? "";
    step1Draft.urgency = needs?.urgency ?? "";
    step1Draft.hasExistingAlternative =
      needs?.has_existing_alternative === true
        ? "yes"
        : needs?.has_existing_alternative === false
          ? "no"
          : "unknown";
    presetNotice = `Đã nạp dữ liệu hợp lệ kèm giả lập lỗi ${scenario.error_response.error.code} (${scenario.error_status_code ?? ""}). Bấm "Phân tích sản phẩm" để kiểm tra luồng lỗi.`;
  }

  if (scenario.simulate_request) {
    const sim = scenario.simulate_request;
    step2Draft.productName = sim.confirmed_product.product_name;
    step2Draft.variant = sim.confirmed_product.variant ?? "";
    step2Draft.priceText = formatVndInput(sim.confirmed_product.confirmed_price_vnd);
    // Khong tu dong tich xac nhan thay nguoi dung
    step2Draft.isPriceConfirmed = false;
    step2Draft.includesShippingAndDiscounts =
      sim.confirmed_product.includes_shipping_and_discounts ?? true;

    if (!scenario.analyze_request) {
      step1Draft.text = `${sim.confirmed_product.product_name}${sim.confirmed_product.variant ? ` (${sim.confirmed_product.variant})` : ""} — Giá ${formatVndInput(sim.confirmed_product.confirmed_price_vnd)} VND`;
      recommendedStartStep = 2;
      presetNotice = `Ca "${scenario.fixture_id}" kiểm tra Bước 2–4 (simulate_request). Hãy kiểm tra và tích xác nhận giá để sang Bước 3.`;
    }

    const prof = sim.profile;
    step3Draft.asOfDate = prof.as_of_date;
    step3Draft.purchaseDate = sim.payment_terms.purchase_date;
    step3Draft.initialBalanceText = formatVndInput(prof.initial_balance_vnd);
    step3Draft.reserveFloorText = formatVndInput(prof.reserve_floor_vnd);

    step3Draft.recurringFlows = (prof.recurring_flows ?? []).map(
      (f): RecurringFlowDraft => ({
        flow_id: f.flow_id,
        label: f.label,
        direction: f.direction,
        amountText: formatVndInput(f.amount_vnd),
        anchorDayText: String(f.anchor_day),
        startDate: f.start_date,
        endDate: f.end_date ?? "",
        category: f.category ?? "income",
      })
    );

    step3Draft.oneOffEvents = (prof.one_off_events ?? []).map(
      (e): CashEventDraft => ({
        event_id: e.event_id,
        label: e.label,
        direction: e.direction,
        amountText: formatVndInput(e.amount_vnd),
        eventDate: e.event_date,
        category: e.category ?? "one_off_expense",
      })
    );

    step3Draft.existingDebtEvents = (prof.existing_debt_events ?? []).map(
      (e): CashEventDraft => ({
        event_id: e.event_id,
        label: e.label,
        direction: e.direction,
        amountText: formatVndInput(e.amount_vnd),
        eventDate: e.event_date,
        category: e.category ?? "existing_debt",
      })
    );

    step3Draft.payLater1 = mapCreditFromFixture(
      "pay_later_1",
      1,
      sim.payment_terms.pay_later_1
    );
    step3Draft.installments3 = mapCreditFromFixture(
      "installments_3",
      3,
      sim.payment_terms.installments_3
    );
    step3Draft.installments6 = mapCreditFromFixture(
      "installments_6",
      6,
      sim.payment_terms.installments_6
    );
  } else if (scenario.analyze_response) {
    const ext = scenario.analyze_response.extracted_product;
    step2Draft.productName = ext.product_name ?? "";
    step2Draft.variant = ext.variant ?? "";
    step2Draft.priceText = formatVndInput(ext.estimated_total_price_vnd);
    step2Draft.isPriceConfirmed = false;
  }

  return {
    step1Draft,
    step2Draft,
    step3Draft,
    recommendedStartStep,
    presetNotice,
  };
}
