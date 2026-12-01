import type {
  ConfirmedProduct,
  CreditOptionTerms,
  FinancialProfile,
  PaymentTerms,
  ProductInput,
} from "../api/types";
import {
  addMonthsAnchored,
  compareDateIso,
  isValidDateIso,
} from "./dates";
import {
  estimateUtf8JsonBytes,
  MAX_IMAGES_PER_REQUEST,
  MAX_REQUEST_BYTES,
  MAX_TEXT_CHARS,
  type LocalImageDraft,
} from "./imageFiles";
import { parseVndInput } from "./money";

export interface Step1Draft {
  text: string;
  referenceUrl: string;
  images: LocalImageDraft[];
  primaryGoal: string;
  usageFrequency: "daily" | "weekly" | "occasional" | "unknown" | "";
  urgency: "urgent_broken" | "planned_upgrade" | "nice_to_have" | "unknown" | "";
  hasExistingAlternative: "yes" | "no" | "unknown";
  followUpAnswers: Record<string, string>;
}

export interface Step2Draft {
  productName: string;
  variant: string;
  priceText: string;
  isPriceConfirmed: boolean;
  includesShippingAndDiscounts: boolean;
}

export interface RecurringFlowDraft {
  flow_id: string;
  label: string;
  direction: "inflow" | "outflow";
  amountText: string;
  anchorDayText: string;
  startDate: string;
  endDate: string;
  category: "income" | "living_expense" | "existing_debt" | "other";
}

export interface CashEventDraft {
  event_id: string;
  label: string;
  direction: "inflow" | "outflow";
  amountText: string;
  eventDate: string;
  category: "income" | "living_expense" | "existing_debt" | "one_off_expense" | "other";
}

export interface CreditOptionDraft {
  planCode: "pay_later_1" | "installments_3" | "installments_6";
  termMonths: 1 | 3 | 6;
  applicability: "applicable" | "not_applicable";
  firstDueDate: string;
  dueAnchorDayText: string;
  totalFeeText: string;
  feeCollectionMode: "spread_even" | "upfront" | "unsupported" | "";
  isAssumedTerms: boolean;
  unsupportedReason: string;
}

export interface Step3Draft {
  asOfDate: string;
  purchaseDate: string;
  initialBalanceText: string;
  reserveFloorText: string;
  recurringFlows: RecurringFlowDraft[];
  oneOffEvents: CashEventDraft[];
  existingDebtEvents: CashEventDraft[];
  payLater1: CreditOptionDraft;
  installments3: CreditOptionDraft;
  installments6: CreditOptionDraft;
}

export function isValidHttpUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  if (trimmed.length > 2048) return false;
  try {
    const parsed = new URL(trimmed);
    return (
      (parsed.protocol === "http:" || parsed.protocol === "https:") &&
      Boolean(parsed.host)
    );
  } catch {
    return false;
  }
}

export function validateAndBuildProductInput(
  draft: Step1Draft,
  inputRevision: number
): { payload: ProductInput | null; fieldErrors: Record<string, string> } {
  const fieldErrors: Record<string, string> = {};
  const trimmedText = draft.text.trim();
  const trimmedUrl = draft.referenceUrl.trim();

  if (trimmedText.length > MAX_TEXT_CHARS) {
    fieldErrors.text = `Mô tả sản phẩm vượt giới hạn ${MAX_TEXT_CHARS.toLocaleString("vi-VN")} ký tự.`;
  }

  if (trimmedUrl && !isValidHttpUrl(trimmedUrl)) {
    fieldErrors.referenceUrl = "Link tham chiếu phải bắt đầu bằng http:// hoặc https://.";
  }

  if (draft.images.length > MAX_IMAGES_PER_REQUEST) {
    fieldErrors.images = `Chỉ được đính kèm tối đa ${MAX_IMAGES_PER_REQUEST} ảnh.`;
  }

  if (!trimmedText && draft.images.length === 0) {
    fieldErrors.sources = trimmedUrl
      ? "Phiên bản này chưa tự đọc link. Hãy dán mô tả hoặc tải tối đa 3 ảnh sản phẩm."
      : "Cần nhập mô tả sản phẩm hoặc tải ít nhất 1 ảnh chụp màn hình.";
  }

  const answers = Object.entries(draft.followUpAnswers)
    .filter(([, ans]) => ans.trim().length > 0)
    .slice(0, 3)
    .map(([question_id, answer]) => ({
      question_id,
      answer: answer.trim(),
    }));

  const hasExistingAlt =
    draft.hasExistingAlternative === "yes"
      ? true
      : draft.hasExistingAlternative === "no"
        ? false
        : null;

  const payload: ProductInput = {
    input_revision: inputRevision,
    text: trimmedText ? draft.text : null,
    reference_url: trimmedUrl || null,
    images: draft.images.map((img) => ({
      image_id: img.image_id,
      mime_type: img.mime_type,
      data_base64: img.dataBase64,
      filename: img.filename,
    })),
    needs_context: {
      primary_goal: draft.primaryGoal.trim() || null,
      usage_frequency: draft.usageFrequency || null,
      urgency: draft.urgency || null,
      has_existing_alternative: hasExistingAlt,
      answers,
    },
  };

  if (estimateUtf8JsonBytes(payload) > MAX_REQUEST_BYTES) {
    fieldErrors.images = "Tổng kích thước dữ liệu gửi lên vượt giới hạn 10 MiB của HTTP body.";
  }

  if (Object.keys(fieldErrors).length > 0) {
    return { payload: null, fieldErrors };
  }
  return { payload, fieldErrors: {} };
}

export function validateAndBuildConfirmedProduct(
  draft: Step2Draft,
  referenceUrl: string
): { confirmed: ConfirmedProduct | null; fieldErrors: Record<string, string> } {
  const fieldErrors: Record<string, string> = {};
  const trimmedName = draft.productName.trim();
  if (!trimmedName) {
    fieldErrors.productName = "Vui lòng nhập hoặc xác nhận tên sản phẩm.";
  }

  const parsedPrice = parseVndInput(draft.priceText);
  if (parsedPrice.error) {
    fieldErrors.priceText = parsedPrice.error;
  } else if (parsedPrice.value === null) {
    fieldErrors.priceText =
      "Cần nhập giá thực trả (VND) trước khi sang bước tính dòng tiền.";
  }

  if (!draft.isPriceConfirmed) {
    fieldErrors.isPriceConfirmed =
      "Hãy kiểm tra và tích xác nhận giá thực trả trước khi mô phỏng.";
  }

  if (Object.keys(fieldErrors).length > 0 || parsedPrice.value === null) {
    return { confirmed: null, fieldErrors };
  }

  return {
    confirmed: {
      product_name: trimmedName,
      variant: draft.variant.trim() || null,
      confirmed_price_vnd: parsedPrice.value,
      is_price_confirmed: true,
      currency: "VND",
      includes_shipping_and_discounts: draft.includesShippingAndDiscounts,
      reference_url: referenceUrl.trim() || null,
      confirmed_by_user_at: new Date().toISOString(),
      provenance: "user_confirmed",
    },
    fieldErrors: {},
  };
}

function buildCreditOption(
  draft: CreditOptionDraft,
  purchaseDate: string,
  maxEnd: string | null,
  fieldErrors: Record<string, string>
): CreditOptionTerms {
  const prefix = `terms_${draft.planCode}`;
  if (draft.applicability === "not_applicable") {
    return {
      plan_code: draft.planCode,
      applicability: "not_applicable",
      term_months: draft.termMonths,
      first_due_date: null,
      due_anchor_day: null,
      total_fee_vnd: null,
      fee_collection_mode: null,
      is_assumed_terms: false,
      unsupported_reason: null,
    };
  }

  const firstDueTrimmed = draft.firstDueDate.trim();
  let firstDueValid: string | null = null;
  if (firstDueTrimmed) {
    if (!isValidDateIso(firstDueTrimmed)) {
      fieldErrors[`${prefix}_firstDueDate`] = "Ngày đến hạn đầu phải đúng định dạng YYYY-MM-DD.";
    } else if (isValidDateIso(purchaseDate) && compareDateIso(firstDueTrimmed, purchaseDate) < 0) {
      fieldErrors[`${prefix}_firstDueDate`] = "Ngày đến hạn đầu phải >= ngày mua dự kiến.";
    } else {
      firstDueValid = firstDueTrimmed;
    }
  }

  let anchorDay: number | null = null;
  const anchorTrimmed = draft.dueAnchorDayText.trim();
  if (anchorTrimmed) {
    const parsed = Number(anchorTrimmed);
    if (!/^\d+$/.test(anchorTrimmed) || parsed < 1 || parsed > 31) {
      fieldErrors[`${prefix}_dueAnchorDay`] = "Ngày neo hằng tháng phải từ 1 đến 31.";
    } else {
      anchorDay = parsed;
    }
  } else if (firstDueValid) {
    anchorDay = Number(firstDueValid.split("-")[2]);
  }

  if (firstDueValid && maxEnd) {
    const lastDue = addMonthsAnchored(
      firstDueValid,
      draft.termMonths - 1,
      anchorDay
    );
    if (lastDue && compareDateIso(lastDue, maxEnd) > 0) {
      fieldErrors[`${prefix}_firstDueDate`] =
        `Kỳ trả cuối (${lastDue}) vượt quá giới hạn 12 tháng (${maxEnd}) tính từ ngày bắt đầu.`;
    }
  }

  const feeParsed = parseVndInput(draft.totalFeeText);
  if (feeParsed.error) {
    fieldErrors[`${prefix}_totalFee`] = feeParsed.error;
  }

  return {
    plan_code: draft.planCode,
    applicability: "applicable",
    term_months: draft.termMonths,
    first_due_date: firstDueValid,
    due_anchor_day: anchorDay,
    total_fee_vnd: feeParsed.value,
    fee_collection_mode: draft.feeCollectionMode || null,
    is_assumed_terms: draft.isAssumedTerms,
    unsupported_reason: draft.unsupportedReason.trim() || null,
  };
}

export function validateAndBuildFinancePayload(draft: Step3Draft): {
  profile: FinancialProfile | null;
  paymentTerms: PaymentTerms | null;
  fieldErrors: Record<string, string>;
} {
  const fieldErrors: Record<string, string> = {};

  if (!isValidDateIso(draft.asOfDate.trim())) {
    fieldErrors.asOfDate = "Ngày bắt đầu xem xét phải đúng định dạng YYYY-MM-DD.";
  }
  if (!isValidDateIso(draft.purchaseDate.trim())) {
    fieldErrors.purchaseDate = "Ngày mua dự kiến phải đúng định dạng YYYY-MM-DD.";
  }

  const maxEnd = isValidDateIso(draft.asOfDate.trim())
    ? addMonthsAnchored(draft.asOfDate.trim(), 12)
    : null;

  if (
    isValidDateIso(draft.asOfDate.trim()) &&
    isValidDateIso(draft.purchaseDate.trim())
  ) {
    if (compareDateIso(draft.purchaseDate.trim(), draft.asOfDate.trim()) < 0) {
      fieldErrors.purchaseDate = "Ngày mua dự kiến phải từ ngày bắt đầu xem xét trở đi.";
    } else if (maxEnd && compareDateIso(draft.purchaseDate.trim(), maxEnd) > 0) {
      fieldErrors.purchaseDate = `Ngày mua dự kiến không vượt quá 12 tháng (${maxEnd}).`;
    }
  }

  const initialParsed = parseVndInput(draft.initialBalanceText);
  if (initialParsed.error) {
    fieldErrors.initialBalanceText = initialParsed.error;
  } else if (initialParsed.value === null) {
    fieldErrors.initialBalanceText = "Vui lòng nhập số dư ban đầu (có thể nhập 0).";
  }

  const reserveParsed = parseVndInput(draft.reserveFloorText);
  if (reserveParsed.error) {
    fieldErrors.reserveFloorText = reserveParsed.error;
  } else if (reserveParsed.value === null) {
    fieldErrors.reserveFloorText = "Vui lòng nhập mức dự phòng (có thể nhập 0).";
  }

  if (draft.recurringFlows.length > 20) {
    fieldErrors.recurringFlows = "Tối đa 20 dòng tiền lặp lại.";
  }
  if (draft.oneOffEvents.length + draft.existingDebtEvents.length > 200) {
    fieldErrors.events = "Tổng số sự kiện một lần và nợ cũ tối đa 200 dòng.";
  }

  const recurringFlows = draft.recurringFlows.map((flow, idx) => {
    const prefix = `recurring_${idx}`;
    if (!flow.label.trim()) {
      fieldErrors[`${prefix}_label`] = "Cần nhập tên dòng tiền.";
    }
    const amt = parseVndInput(flow.amountText);
    if (amt.error) {
      fieldErrors[`${prefix}_amount`] = amt.error;
    } else if (amt.value === null || amt.value <= 0) {
      fieldErrors[`${prefix}_amount`] = "Số tiền dòng lặp phải > 0 VND.";
    }
    const anchor = Number(flow.anchorDayText.trim());
    if (!/^\d+$/.test(flow.anchorDayText.trim()) || anchor < 1 || anchor > 31) {
      fieldErrors[`${prefix}_anchor`] = "Ngày nhận/chi (anchor) từ 1–31.";
    }
    if (!isValidDateIso(flow.startDate.trim())) {
      fieldErrors[`${prefix}_start`] = "Ngày bắt đầu phải đúng YYYY-MM-DD.";
    }
    if (flow.endDate.trim()) {
      if (!isValidDateIso(flow.endDate.trim())) {
        fieldErrors[`${prefix}_end`] = "Ngày kết thúc phải đúng YYYY-MM-DD.";
      } else if (
        isValidDateIso(flow.startDate.trim()) &&
        compareDateIso(flow.endDate.trim(), flow.startDate.trim()) < 0
      ) {
        fieldErrors[`${prefix}_end`] = "Ngày kết thúc phải >= ngày bắt đầu.";
      }
    }
    return {
      flow_id: flow.flow_id,
      label: flow.label.trim(),
      direction: flow.direction,
      amount_vnd: amt.value ?? 1,
      anchor_day: Number.isInteger(anchor) ? anchor : 1,
      start_date: flow.startDate.trim(),
      end_date: flow.endDate.trim() || null,
      category: flow.category,
    };
  });

  const mapEvents = (list: CashEventDraft[], groupKey: string) =>
    list.map((ev, idx) => {
      const prefix = `${groupKey}_${idx}`;
      if (!ev.label.trim()) {
        fieldErrors[`${prefix}_label`] = "Cần nhập mô tả sự kiện.";
      }
      const amt = parseVndInput(ev.amountText);
      if (amt.error) {
        fieldErrors[`${prefix}_amount`] = amt.error;
      } else if (amt.value === null || amt.value <= 0) {
        fieldErrors[`${prefix}_amount`] = "Số tiền sự kiện phải > 0 VND.";
      }
      if (!isValidDateIso(ev.eventDate.trim())) {
        fieldErrors[`${prefix}_date`] = "Ngày sự kiện phải đúng YYYY-MM-DD.";
      }
      return {
        event_id: ev.event_id,
        label: ev.label.trim(),
        direction: ev.direction,
        amount_vnd: amt.value ?? 1,
        event_date: ev.eventDate.trim(),
        category: ev.category,
      };
    });

  const oneOffEvents = mapEvents(draft.oneOffEvents, "oneoff");
  const existingDebtEvents = mapEvents(draft.existingDebtEvents, "debt");

  const payLater1 = buildCreditOption(
    draft.payLater1,
    draft.purchaseDate.trim(),
    maxEnd,
    fieldErrors
  );
  const installments3 = buildCreditOption(
    draft.installments3,
    draft.purchaseDate.trim(),
    maxEnd,
    fieldErrors
  );
  const installments6 = buildCreditOption(
    draft.installments6,
    draft.purchaseDate.trim(),
    maxEnd,
    fieldErrors
  );

  if (
    Object.keys(fieldErrors).length > 0 ||
    initialParsed.value === null ||
    reserveParsed.value === null
  ) {
    return { profile: null, paymentTerms: null, fieldErrors };
  }

  return {
    profile: {
      as_of_date: draft.asOfDate.trim(),
      currency: "VND",
      initial_balance_vnd: initialParsed.value,
      reserve_floor_vnd: reserveParsed.value,
      recurring_flows: recurringFlows,
      one_off_events: oneOffEvents,
      existing_debt_events: existingDebtEvents,
      spending_buffer_pct: 0,
    },
    paymentTerms: {
      purchase_date: draft.purchaseDate.trim(),
      pay_later_1: payLater1,
      installments_3: installments3,
      installments_6: installments6,
    },
    fieldErrors: {},
  };
}
