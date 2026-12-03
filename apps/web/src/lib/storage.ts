import type {
  CashEventDraft,
  CreditOptionDraft,
  RecurringFlowDraft,
  Step3Draft,
} from "./validation";

function createDefaultCreditDraft(
  planCode: "pay_later_1" | "installments_3" | "installments_6",
  termMonths: 1 | 3 | 6
): CreditOptionDraft {
  return {
    planCode,
    termMonths,
    applicability: "applicable",
    firstDueDate: "",
    dueAnchorDayText: "",
    totalFeeText: "",
    feeCollectionMode: "",
    isAssumedTerms: false,
    unsupportedReason: "",
  };
}

export function createDefaultStep3Draft(): Step3Draft {
  return {
    asOfDate: "2027-01-01",
    purchaseDate: "2027-01-01",
    initialBalanceText: "",
    reserveFloorText: "",
    recurringFlows: [],
    oneOffEvents: [],
    existingDebtEvents: [],
    payLater1: createDefaultCreditDraft("pay_later_1", 1),
    installments3: createDefaultCreditDraft("installments_3", 3),
    installments6: createDefaultCreditDraft("installments_6", 6),
  };
}

export const SAVED_PROFILE_STORAGE_KEY = "can_mua_saved_profile_v1";

export interface SavedFinanceProfileEnvelope {
  schemaVersion: 1;
  savedAt: string;
  step3Draft: Step3Draft;
}

function getSafeStorage(): Storage | null {
  try {
    if (typeof window === "undefined" || !("localStorage" in window)) {
      return null;
    }
    return window.localStorage;
  } catch {
    return null;
  }
}

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function sanitizeRecurringFlow(raw: unknown): RecurringFlowDraft | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const direction = r.direction === "outflow" ? "outflow" : "inflow";
  const category =
    r.category === "living_expense" || r.category === "other"
      ? r.category
      : "income";

  return {
    flow_id: asString(r.flow_id, `flow_${Math.random().toString(36).slice(2, 8)}`),
    label: asString(r.label),
    direction,
    amountText: asString(r.amountText),
    anchorDayText: asString(r.anchorDayText, "1"),
    startDate: asString(r.startDate),
    endDate: asString(r.endDate),
    category,
  };
}

function sanitizeCashEvent(
  raw: unknown,
  defaultCategory: CashEventDraft["category"]
): CashEventDraft | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const direction = r.direction === "inflow" ? "inflow" : "outflow";
  const allowedCategories: CashEventDraft["category"][] = [
    "income",
    "living_expense",
    "existing_debt",
    "one_off_expense",
    "other",
  ];
  const category = allowedCategories.includes(r.category as CashEventDraft["category"])
    ? (r.category as CashEventDraft["category"])
    : defaultCategory;

  return {
    event_id: asString(r.event_id, `ev_${Math.random().toString(36).slice(2, 8)}`),
    label: asString(r.label),
    direction,
    amountText: asString(r.amountText),
    eventDate: asString(r.eventDate),
    category,
  };
}

function sanitizeCreditDraft(
  raw: unknown,
  planCode: CreditOptionDraft["planCode"],
  termMonths: CreditOptionDraft["termMonths"]
): CreditOptionDraft {
  const base = createDefaultCreditDraft(planCode, termMonths);
  if (!raw || typeof raw !== "object") return base;
  const r = raw as Record<string, unknown>;
  const feeCollectionMode =
    r.feeCollectionMode === "spread_even" ||
    r.feeCollectionMode === "upfront" ||
    r.feeCollectionMode === "unsupported"
      ? r.feeCollectionMode
      : "";

  return {
    planCode,
    termMonths,
    applicability:
      r.applicability === "not_applicable" ? "not_applicable" : "applicable",
    firstDueDate: asString(r.firstDueDate),
    dueAnchorDayText: asString(r.dueAnchorDayText),
    totalFeeText: asString(r.totalFeeText),
    feeCollectionMode,
    isAssumedTerms: Boolean(r.isAssumedTerms),
    unsupportedReason: asString(r.unsupportedReason),
  };
}

/**
 * Only keeps whitelisted numeric/date/text fields belonging to Step3Draft.
 * Explicitly excludes any product images, base64 payloads, URLs, or secrets.
 */
export function sanitizeStep3DraftForStorage(raw: unknown): Step3Draft | null {
  if (!raw || typeof raw !== "object") return null;
  const defaults = createDefaultStep3Draft();
  const r = raw as Record<string, unknown>;

  const recurringFlows = Array.isArray(r.recurringFlows)
    ? r.recurringFlows
        .map((item) => sanitizeRecurringFlow(item))
        .filter((item): item is RecurringFlowDraft => item !== null)
    : [];
  const oneOffEvents = Array.isArray(r.oneOffEvents)
    ? r.oneOffEvents
        .map((item) => sanitizeCashEvent(item, "one_off_expense"))
        .filter((item): item is CashEventDraft => item !== null)
    : [];
  const existingDebtEvents = Array.isArray(r.existingDebtEvents)
    ? r.existingDebtEvents
        .map((item) => sanitizeCashEvent(item, "existing_debt"))
        .filter((item): item is CashEventDraft => item !== null)
    : [];

  return {
    asOfDate: asString(r.asOfDate, defaults.asOfDate),
    purchaseDate: asString(r.purchaseDate, defaults.purchaseDate),
    initialBalanceText: asString(r.initialBalanceText),
    reserveFloorText: asString(r.reserveFloorText),
    recurringFlows,
    oneOffEvents,
    existingDebtEvents,
    payLater1: sanitizeCreditDraft(r.payLater1, "pay_later_1", 1),
    installments3: sanitizeCreditDraft(r.installments3, "installments_3", 3),
    installments6: sanitizeCreditDraft(r.installments6, "installments_6", 6),
  };
}

export function loadSavedFinanceProfile(): SavedFinanceProfileEnvelope | null {
  const storage = getSafeStorage();
  if (!storage) return null;

  try {
    const rawText = storage.getItem(SAVED_PROFILE_STORAGE_KEY);
    if (!rawText) return null;
    const parsed: unknown = JSON.parse(rawText);
    if (!parsed || typeof parsed !== "object") return null;

    const record = parsed as Record<string, unknown>;
    if (record.schemaVersion !== 1 || typeof record.savedAt !== "string") {
      return null;
    }

    const sanitizedDraft = sanitizeStep3DraftForStorage(record.step3Draft);
    if (!sanitizedDraft) return null;

    return {
      schemaVersion: 1,
      savedAt: record.savedAt,
      step3Draft: sanitizedDraft,
    };
  } catch {
    return null;
  }
}

export function saveFinanceProfile(
  draft: Step3Draft
): SavedFinanceProfileEnvelope | null {
  const storage = getSafeStorage();
  if (!storage) return null;

  const sanitized = sanitizeStep3DraftForStorage(draft);
  if (!sanitized) return null;

  const envelope: SavedFinanceProfileEnvelope = {
    schemaVersion: 1,
    savedAt: new Date().toISOString(),
    step3Draft: sanitized,
  };

  try {
    storage.setItem(SAVED_PROFILE_STORAGE_KEY, JSON.stringify(envelope));
    return envelope;
  } catch {
    return null;
  }
}

export function removeSavedFinanceProfile(): void {
  const storage = getSafeStorage();
  if (!storage) return;
  try {
    storage.removeItem(SAVED_PROFILE_STORAGE_KEY);
  } catch {
    // Ignore storage quota/permission errors on cleanup
  }
}
