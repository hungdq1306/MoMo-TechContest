import type {
  CategoryBudgetLimit,
  ExpenseCategoryId,
  IncomeCategoryId,
  LedgerEntry,
  MonthCoverageInfo,
  MonthCoverageStatus,
  MonthlyBudgetConfig,
  PurchaseCheckNeedsContext,
  SnapshotRevisions,
} from "../api/types";
import {
  EXPENSE_CATEGORY_ID_SET,
  INCOME_CATEGORY_ID_SET,
} from "./categories";
import { isValidDateIso, isValidMonthIso } from "./dates";
import { MAX_SAFE_VND, parseVndInput } from "./money";
import { loadSavedFinanceProfile } from "./storage";

export const LEDGER_STORAGE_KEY = "can_mua_ledger_v1";

export type PurchaseReviewStatus =
  | "draft"
  | "calculated"
  | "stale"
  | "recorded"
  | "dismissed";

export interface PurchaseReviewRecord {
  reviewId: string;
  month: string;
  productName: string;
  variant: string;
  confirmedPriceVnd: number | null;
  isPriceConfirmed: boolean;
  categoryId: ExpenseCategoryId | null;
  needsContext: {
    usagePurpose: string;
    hasExistingAlternative: "yes" | "no" | "unknown";
    urgency: "urgent" | "can_wait" | "unknown";
  };
  referenceUrl: string;
  status: PurchaseReviewStatus;
  recordedEntryId: string | null;
  updatedAt: string;
}

export interface LedgerAppState {
  schemaVersion: 1;
  savedAt: string | null;
  revisions: {
    ledger_revision: number;
    budget_revision: number;
    product_revision: number;
  };
  entries: LedgerEntry[];
  budgetsByMonth: Record<string, MonthlyBudgetConfig>;
  coveragesByMonth: Record<string, MonthCoverageInfo>;
  recentExpenseCategories: ExpenseCategoryId[];
  recentIncomeCategories: IncomeCategoryId[];
  reviews: PurchaseReviewRecord[];
  migratedLegacyIds: string[];
}

export interface LegacyMigrationCandidate {
  legacyEventId: string;
  label: string;
  direction: "inflow" | "outflow";
  amountVnd: number;
  occurredOn: string;
  suggestedCategoryId: ExpenseCategoryId | IncomeCategoryId;
}

export function createEmptyLedgerAppState(): LedgerAppState {
  return {
    schemaVersion: 1,
    savedAt: null,
    revisions: {
      ledger_revision: 1,
      budget_revision: 1,
      product_revision: 1,
    },
    entries: [],
    budgetsByMonth: {},
    coveragesByMonth: {},
    recentExpenseCategories: ["food", "living", "education", "transport"],
    recentIncomeCategories: ["salary", "bonus", "other_income"],
    reviews: [],
    migratedLegacyIds: [],
  };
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

function asPositiveInt(raw: unknown): number | null {
  if (
    typeof raw !== "number" ||
    !Number.isSafeInteger(raw) ||
    raw <= 0 ||
    raw > MAX_SAFE_VND
  ) {
    return null;
  }
  return raw;
}

function asNonNegativeInt(raw: unknown): number | null {
  if (
    typeof raw !== "number" ||
    !Number.isSafeInteger(raw) ||
    raw < 0 ||
    raw > MAX_SAFE_VND
  ) {
    return null;
  }
  return raw;
}

function sanitizeLedgerEntry(raw: unknown): LedgerEntry | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const entryId = typeof r.entry_id === "string" ? r.entry_id.trim() : "";
  const direction = r.direction === "inflow" ? "inflow" : r.direction === "outflow" ? "outflow" : null;
  const amount = asPositiveInt(r.amount_vnd);
  const occurredOn = typeof r.occurred_on === "string" ? r.occurred_on.trim() : "";
  const cat = typeof r.category_id === "string" ? r.category_id.trim() : "";

  if (!entryId || !direction || amount === null || !isValidDateIso(occurredOn)) {
    return null;
  }
  if (direction === "outflow" && !EXPENSE_CATEGORY_ID_SET.has(cat)) {
    return null;
  }
  if (direction === "inflow" && !INCOME_CATEGORY_ID_SET.has(cat)) {
    return null;
  }

  return {
    entry_id: entryId.slice(0, 64),
    direction,
    amount_vnd: amount,
    occurred_on: occurredOn,
    category_id: cat as LedgerEntry["category_id"],
    note: typeof r.note === "string" && r.note.trim() ? r.note.trim().slice(0, 300) : null,
    source_review_id:
      typeof r.source_review_id === "string" && r.source_review_id.trim()
        ? r.source_review_id.trim().slice(0, 64)
        : null,
  };
}

function sanitizeBudgetConfig(
  month: string,
  raw: unknown
): MonthlyBudgetConfig | null {
  if (!isValidMonthIso(month) || !raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const totalLimit =
    r.total_limit_vnd === null || r.total_limit_vnd === undefined
      ? null
      : asNonNegativeInt(r.total_limit_vnd);

  if (
    r.total_limit_vnd !== null &&
    r.total_limit_vnd !== undefined &&
    totalLimit === null
  ) {
    return null;
  }

  const seenCats = new Set<string>();
  const categoryLimits: CategoryBudgetLimit[] = [];
  if (Array.isArray(r.category_limits)) {
    for (const item of r.category_limits) {
      if (!item || typeof item !== "object") continue;
      const obj = item as Record<string, unknown>;
      const cat = typeof obj.category_id === "string" ? obj.category_id : "";
      const limit = asNonNegativeInt(obj.limit_vnd);
      if (EXPENSE_CATEGORY_ID_SET.has(cat) && !seenCats.has(cat) && limit !== null) {
        seenCats.add(cat);
        categoryLimits.push({
          category_id: cat as ExpenseCategoryId,
          limit_vnd: limit,
        });
      }
    }
  }

  return {
    month,
    total_limit_vnd: totalLimit,
    category_limits: categoryLimits,
  };
}

function sanitizeCoverage(raw: unknown): MonthCoverageInfo | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const status: MonthCoverageStatus =
    r.status === "partial" || r.status === "user_confirmed_complete"
      ? r.status
      : "unknown";
  const trackingStartedOn =
    typeof r.tracking_started_on === "string" && isValidDateIso(r.tracking_started_on)
      ? r.tracking_started_on
      : null;

  return {
    status,
    tracking_started_on: trackingStartedOn,
  };
}

function sanitizeReview(raw: unknown): PurchaseReviewRecord | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const reviewId = typeof r.reviewId === "string" ? r.reviewId.trim() : "";
  const month = typeof r.month === "string" ? r.month.trim() : "";
  if (!reviewId || !isValidMonthIso(month)) return null;

  const status: PurchaseReviewStatus =
    r.status === "calculated" ||
    r.status === "stale" ||
    r.status === "recorded" ||
    r.status === "dismissed"
      ? r.status
      : "draft";

  const catRaw = typeof r.categoryId === "string" ? r.categoryId : null;
  const categoryId =
    catRaw && EXPENSE_CATEGORY_ID_SET.has(catRaw)
      ? (catRaw as ExpenseCategoryId)
      : null;

  const needsRaw =
    r.needsContext && typeof r.needsContext === "object"
      ? (r.needsContext as Record<string, unknown>)
      : {};
  const hasExistingAlternative =
    needsRaw.hasExistingAlternative === "yes" ||
    needsRaw.hasExistingAlternative === "no"
      ? needsRaw.hasExistingAlternative
      : "unknown";
  const urgency =
    needsRaw.urgency === "urgent" || needsRaw.urgency === "can_wait"
      ? needsRaw.urgency
      : "unknown";

  return {
    reviewId: reviewId.slice(0, 64),
    month,
    productName: typeof r.productName === "string" ? r.productName.slice(0, 300) : "",
    variant: typeof r.variant === "string" ? r.variant.slice(0, 200) : "",
    confirmedPriceVnd:
      r.confirmedPriceVnd === null || r.confirmedPriceVnd === undefined
        ? null
        : asNonNegativeInt(r.confirmedPriceVnd),
    isPriceConfirmed: Boolean(r.isPriceConfirmed),
    categoryId,
    needsContext: {
      usagePurpose:
        typeof needsRaw.usagePurpose === "string"
          ? needsRaw.usagePurpose.slice(0, 300)
          : "",
      hasExistingAlternative,
      urgency,
    },
    referenceUrl:
      typeof r.referenceUrl === "string" ? r.referenceUrl.slice(0, 2048) : "",
    status,
    recordedEntryId:
      typeof r.recordedEntryId === "string" && r.recordedEntryId.trim()
        ? r.recordedEntryId.trim().slice(0, 64)
        : null,
    updatedAt:
      typeof r.updatedAt === "string" ? r.updatedAt : new Date().toISOString(),
  };
}

/**
 * Whitelist-only sanitizer for local persistence.
 * Never persists product images, base64 payloads, or API secrets.
 */
export function sanitizeLedgerAppState(raw: unknown): LedgerAppState | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (r.schemaVersion !== 1) return null;

  const revRaw =
    r.revisions && typeof r.revisions === "object"
      ? (r.revisions as Record<string, unknown>)
      : {};
  const revisions: Required<SnapshotRevisions> = {
    ledger_revision: Math.max(1, asPositiveInt(revRaw.ledger_revision) ?? 1),
    budget_revision: Math.max(1, asPositiveInt(revRaw.budget_revision) ?? 1),
    product_revision: Math.max(1, asPositiveInt(revRaw.product_revision) ?? 1),
  };

  const seenEntryIds = new Set<string>();
  const entries: LedgerEntry[] = [];
  if (Array.isArray(r.entries)) {
    for (const item of r.entries) {
      const clean = sanitizeLedgerEntry(item);
      if (clean && !seenEntryIds.has(clean.entry_id)) {
        seenEntryIds.add(clean.entry_id);
        entries.push(clean);
      }
    }
  }

  const budgetsByMonth: Record<string, MonthlyBudgetConfig> = {};
  if (r.budgetsByMonth && typeof r.budgetsByMonth === "object") {
    for (const [m, cfg] of Object.entries(r.budgetsByMonth)) {
      const clean = sanitizeBudgetConfig(m, cfg);
      if (clean) budgetsByMonth[m] = clean;
    }
  }

  const coveragesByMonth: Record<string, MonthCoverageInfo> = {};
  if (r.coveragesByMonth && typeof r.coveragesByMonth === "object") {
    for (const [m, cov] of Object.entries(r.coveragesByMonth)) {
      if (!isValidMonthIso(m)) continue;
      const clean = sanitizeCoverage(cov);
      if (clean) coveragesByMonth[m] = clean;
    }
  }

  const recentExpenseCategories = Array.isArray(r.recentExpenseCategories)
    ? r.recentExpenseCategories
        .filter((c): c is ExpenseCategoryId => typeof c === "string" && EXPENSE_CATEGORY_ID_SET.has(c))
        .slice(0, 5)
    : ["food", "living", "education", "transport"];

  const recentIncomeCategories = Array.isArray(r.recentIncomeCategories)
    ? r.recentIncomeCategories
        .filter((c): c is IncomeCategoryId => typeof c === "string" && INCOME_CATEGORY_ID_SET.has(c))
        .slice(0, 3)
    : ["salary", "bonus", "other_income"];

  const reviews: PurchaseReviewRecord[] = [];
  if (Array.isArray(r.reviews)) {
    for (const item of r.reviews.slice(0, 50)) {
      const clean = sanitizeReview(item);
      if (clean) reviews.push(clean);
    }
  }

  const migratedLegacyIds = Array.isArray(r.migratedLegacyIds)
    ? r.migratedLegacyIds.filter((x): x is string => typeof x === "string")
    : [];

  return {
    schemaVersion: 1,
    savedAt: typeof r.savedAt === "string" ? r.savedAt : null,
    revisions,
    entries,
    budgetsByMonth,
    coveragesByMonth,
    recentExpenseCategories:
      recentExpenseCategories.length > 0
        ? (recentExpenseCategories as ExpenseCategoryId[])
        : ["food", "living", "education", "transport"],
    recentIncomeCategories:
      recentIncomeCategories.length > 0
        ? (recentIncomeCategories as IncomeCategoryId[])
        : ["salary", "bonus", "other_income"],
    reviews,
    migratedLegacyIds,
  };
}

export function loadSavedLedgerEnvelope(): LedgerAppState | null {
  const storage = getSafeStorage();
  if (!storage) return null;
  try {
    const rawText = storage.getItem(LEDGER_STORAGE_KEY);
    if (!rawText) return null;
    const parsed: unknown = JSON.parse(rawText);
    return sanitizeLedgerAppState(parsed);
  } catch {
    return null;
  }
}

export function saveLedgerEnvelope(
  state: LedgerAppState
): { ok: true; state: LedgerAppState } | { ok: false; error: string } {
  const storage = getSafeStorage();
  if (!storage) {
    return {
      ok: false,
      error: "Trình duyệt không hỗ trợ hoặc đang chặn localStorage.",
    };
  }
  const clean = sanitizeLedgerAppState({
    ...state,
    savedAt: new Date().toISOString(),
  });
  if (!clean) {
    return { ok: false, error: "Dữ liệu sổ không hợp lệ để lưu." };
  }
  try {
    storage.setItem(LEDGER_STORAGE_KEY, JSON.stringify(clean));
    return { ok: true, state: clean };
  } catch {
    return {
      ok: false,
      error:
        "Không đủ dung lượng localStorage trên trình duyệt để lưu sổ; dữ liệu vẫn giữ trong phiên hiện tại.",
    };
  }
}

export function removeSavedLedgerEnvelope(): void {
  const storage = getSafeStorage();
  if (!storage) return;
  try {
    storage.removeItem(LEDGER_STORAGE_KEY);
  } catch {
    // Ignore storage removal errors
  }
}

/**
 * Ghi khoan chi tu man Can mua mot cach atomic + idempotent theo reviewId.
 * Double click, retry hoac reload khong bao gio tao hai entry cho cung reviewId.
 */
export function recordPurchaseAtomically(
  state: LedgerAppState,
  input: {
    reviewId: string;
    productName: string;
    amountVnd: number;
    occurredOn: string;
    categoryId: ExpenseCategoryId;
    note?: string | null;
    needsContext?: PurchaseCheckNeedsContext;
    variant?: string;
    referenceUrl?: string;
  }
): {
  nextState: LedgerAppState;
  entry: LedgerEntry;
  alreadyRecorded: boolean;
} {
  const deterministicEntryId = `purchase_${input.reviewId}`.slice(0, 64);
  const existing = state.entries.find(
    (e) =>
      e.source_review_id === input.reviewId ||
      e.entry_id === deterministicEntryId
  );

  if (existing) {
    return {
      nextState: state,
      entry: existing,
      alreadyRecorded: true,
    };
  }

  const newEntry: LedgerEntry = {
    entry_id: deterministicEntryId,
    direction: "outflow",
    amount_vnd: input.amountVnd,
    occurred_on: input.occurredOn,
    category_id: input.categoryId,
    note: input.note?.trim() ? input.note.trim().slice(0, 300) : input.productName.slice(0, 300),
    source_review_id: input.reviewId,
  };

  const month = input.occurredOn.slice(0, 7);
  const nowIso = new Date().toISOString();
  const existingReviewIdx = state.reviews.findIndex(
    (rev) => rev.reviewId === input.reviewId
  );
  const updatedReview: PurchaseReviewRecord = {
    reviewId: input.reviewId,
    month,
    productName: input.productName,
    variant: input.variant ?? "",
    confirmedPriceVnd: input.amountVnd,
    isPriceConfirmed: true,
    categoryId: input.categoryId,
    needsContext: {
      usagePurpose: input.needsContext?.usage_purpose ?? "",
      hasExistingAlternative:
        input.needsContext?.has_existing_alternative ?? "unknown",
      urgency: input.needsContext?.urgency ?? "unknown",
    },
    referenceUrl: input.referenceUrl ?? "",
    status: "recorded",
    recordedEntryId: newEntry.entry_id,
    updatedAt: nowIso,
  };

  const nextReviews =
    existingReviewIdx >= 0
      ? state.reviews.map((r, i) => (i === existingReviewIdx ? updatedReview : r))
      : [updatedReview, ...state.reviews].slice(0, 50);

  const nextRecentExpense: ExpenseCategoryId[] = [
    input.categoryId,
    ...state.recentExpenseCategories.filter((c) => c !== input.categoryId),
  ].slice(0, 5);

  return {
    nextState: {
      ...state,
      revisions: {
        ...state.revisions,
        ledger_revision: state.revisions.ledger_revision + 1,
      },
      entries: [newEntry, ...state.entries],
      recentExpenseCategories: nextRecentExpense,
      reviews: nextReviews,
    },
    entry: newEntry,
    alreadyRecorded: false,
  };
}

/**
 * Doc key cu can_mua_saved_profile_v1 (Step3Draft) mot cach an toan chi de DE XUAT.
 * Tuyet doi khong tu chuyen recurringFlows/no cu thanh chi that hoac initialBalance thanh ngan sach.
 * Khong sua hay xoa can_mua_saved_profile_v1.
 */
export function extractLegacyProfileMigrationCandidates(
  alreadyMigratedIds: string[]
): LegacyMigrationCandidate[] {
  const legacy = loadSavedFinanceProfile();
  if (!legacy) return [];
  const migratedSet = new Set(alreadyMigratedIds);
  const candidates: LegacyMigrationCandidate[] = [];

  for (const ev of legacy.step3Draft.oneOffEvents) {
    if (migratedSet.has(ev.event_id)) continue;
    const parsed = parseVndInput(ev.amountText);
    if (parsed.value === null || parsed.value <= 0) continue;
    if (!isValidDateIso(ev.eventDate)) continue;
    const suggested: ExpenseCategoryId | IncomeCategoryId =
      ev.direction === "inflow" ? "other_income" : "other_expense";
    candidates.push({
      legacyEventId: ev.event_id,
      label: ev.label.trim() || "Khoản từ hồ sơ cũ",
      direction: ev.direction,
      amountVnd: parsed.value,
      occurredOn: ev.eventDate,
      suggestedCategoryId: suggested,
    });
  }

  return candidates;
}
