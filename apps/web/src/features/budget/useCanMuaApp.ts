import { useCallback, useEffect, useRef, useState } from "react";
import { createApiClient } from "../../api/client";
import {
  ApiClientError,
  DevMockNoMatchError,
  type AnalysisResult,
  type BudgetSummaryResponse,
  type ExpenseCategoryId,
  type HealthResponse,
  type IncomeCategoryId,
  type LedgerCategoryId,
  type LedgerDirection,
  type LedgerEntry,
  type MonthCoverageInfo,
  type MonthCoverageStatus,
  type MonthlyBudgetConfig,
  type PurchaseCheckRequest,
  type PurchaseCheckResponse,
} from "../../api/types";
import type { AppTabId } from "../../components/AppNav";
import { getRuntimeApiConfig } from "../../env";
import {
  getCurrentMonthVnIso,
  getTodayVnIso,
  isValidDateIso,
  isValidMonthIso,
  shiftMonthIso,
} from "../../lib/dates";
import {
  processSelectedImageFiles,
  revokeImagePreviews,
  type LocalImageDraft,
} from "../../lib/imageFiles";
import {
  createEmptyLedgerAppState,
  extractLegacyProfileMigrationCandidates,
  LEDGER_STORAGE_KEY,
  loadSavedLedgerEnvelope,
  recordPurchaseAtomically,
  removeSavedLedgerEnvelope,
  sanitizeLedgerAppState,
  saveLedgerEnvelope,
  type LedgerAppState,
  type LegacyMigrationCandidate,
} from "../../lib/ledgerStorage";
import { parseVndInput } from "../../lib/money";
import { isValidHttpUrl } from "../../lib/validation";
import {
  buildPersona,
  daysInMonthIso,
  DEMO_PERSONAS,
  formatThousands,
} from "../../demo/personas";

/** Thu − chi của tháng `month` tới hết ngày `asOf` (rỗng = cả tháng) — dùng để suy tiền đang có của hồ sơ mẫu. */
function demoNetUpTo(entries: LedgerEntry[], month: string, asOf: string): number {
  return entries.reduce((acc, e) => {
    if (!e.occurred_on.startsWith(month) || (asOf && e.occurred_on > asOf)) return acc;
    return acc + (e.direction === "inflow" ? e.amount_vnd : -e.amount_vnd);
  }, 0);
}

const DEFAULT_MONTH_COVERAGE: MonthCoverageInfo = {
  status: "unknown",
  tracking_started_on: null,
};

export interface AppRequestError {
  kind: "api_error" | "dev_mock_no_match" | "network";
  title: string;
  message: string;
  code?: string;
  requestId?: string;
  retryable: boolean;
  fieldErrors?: Array<{ field: string; message: string }>;
}

export interface PurchaseCheckDraft {
  reviewId: string;
  productName: string;
  variant: string;
  priceText: string;
  isPriceConfirmed: boolean;
  categoryId: ExpenseCategoryId | "";
  usagePurpose: string;
  hasExistingAlternative: "yes" | "no" | "unknown";
  urgency: "urgent" | "can_wait" | "unknown";
  aiText: string;
  aiReferenceUrl: string;
  aiImages: LocalImageDraft[];
  // Cân nhắc theo thời điểm (tùy chọn, contract purchase-check.timing)
  cashOnHandText?: string;
  nextPayday?: string;
  essentialDailyText?: string;
  /** Chỉ hồ sơ mẫu: ngày giả lập (YYYY-MM-DD); rỗng = hôm nay. */
  simulatedAsOf?: string;
  // Trả góp 3/6/12 tháng (tùy chọn, contract purchase-check.installment)
  installmentEnabled?: boolean;
  downPaymentText?: string;
  /** Phí/lãi mỗi tháng (%), ví dụ "0", "1,5", "3". Rỗng = chưa biết (không coi là 0%). */
  feeRateText?: string;
  monthlyIncomeText?: string;
  incomeStableMonthsText?: string;
}

/** "1,5" | "1.5" | "3" -> basis point (150 | 300); null nếu rỗng; NaN nếu sai. */
export function parsePercentToBps(raw: string): number | null {
  const s = raw.trim().replace(",", ".");
  if (!s) return null;
  if (!/^\d{1,2}(\.\d{1,2})?$/.test(s)) return Number.NaN;
  return Math.round(Number(s) * 100);
}

export interface ActiveDemoPersona {
  id: string;
  name: string;
  role: string;
  asOfDate: string | null;
  /** Ngày giả lập mặc định của hồ sơ (để nút "Về ngày mặc định"). */
  defaultDay: number | null;
  /** Ngày cuối có khoản ghi trong sổ mẫu (tua quá ngày này thì sổ không có chi tiêu mới). */
  lastEntryDay: number | null;
}

function createFreshReviewId(): string {
  return `rev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function createFreshPurchaseDraft(): PurchaseCheckDraft {
  return {
    reviewId: createFreshReviewId(),
    productName: "",
    variant: "",
    priceText: "",
    isPriceConfirmed: false,
    categoryId: "",
    usagePurpose: "",
    hasExistingAlternative: "unknown",
    urgency: "unknown",
    aiText: "",
    aiReferenceUrl: "",
    aiImages: [],
  };
}

function mapCaughtError(err: unknown): AppRequestError {
  if (err instanceof DevMockNoMatchError) {
    return {
      kind: "dev_mock_no_match",
      title: "Chế độ mẫu phát triển (Mock)",
      message: err.message,
      retryable: false,
    };
  }
  if (err instanceof ApiClientError) {
    return {
      kind: "api_error",
      title: `Lỗi API ${err.status}`,
      message: err.apiError.error.message,
      code: err.apiError.error.code,
      requestId: err.apiError.request_id,
      retryable: err.apiError.error.retryable,
      fieldErrors: err.apiError.error.field_errors,
    };
  }
  return {
    kind: "network",
    title: "Không thể kết nối tới backend",
    message:
      err instanceof Error
        ? err.message
        : "Đã xảy ra lỗi mạng khi gọi máy chủ.",
    retryable: true,
  };
}

export function useCanMuaApp() {
  const runtimeConfig = getRuntimeApiConfig();
  const isMockDev = import.meta.env.DEV && runtimeConfig.apiMode === "mock";

  const [activeTab, setActiveTab] = useState<AppTabId>("ledger");
  const [activeMonth, setActiveMonth] = useState<string>(() =>
    getCurrentMonthVnIso()
  );

  const [ledgerState, setLedgerState] = useState<LedgerAppState>(
    () => loadSavedLedgerEnvelope() ?? createEmptyLedgerAppState()
  );
  const [persistLocally, setPersistLocally] = useState<boolean>(() =>
    Boolean(loadSavedLedgerEnvelope())
  );
  const [storageNotice, setStorageNotice] = useState<string | null>(null);
  const [demoPersona, setDemoPersona] = useState<ActiveDemoPersona | null>(null);
  /** Sau khi đổi ngày giả lập: tự chạy lại Cân mua khi state đã cập nhật (debounce khi kéo thanh ngày). */
  const autoCheckAfterDateRef = useRef<boolean>(false);
  /** Bản làm việc của hồ sơ mẫu: các khoản sau ngày giả lập được cất riêng để tua ngày không mất chỉnh sửa. */
  const demoFutureEntriesRef = useRef<LedgerEntry[]>([]);
  /** Tiền đầu tháng của hồ sơ mẫu (null = không khai tiền, tính trên ngân sách). */
  const demoOpeningCashRef = useRef<number | null>(null);
  const demoMonthRef = useRef<string>("");
  const demoActiveRef = useRef<boolean>(false);
  demoActiveRef.current = demoPersona !== null;
  const [legacyDismissed, setLegacyDismissed] = useState<boolean>(false);

  const [selectedScenarioId, setSelectedScenarioId] = useState<string>(() =>
    import.meta.env.DEV ? "scenario_purchase_check_golden" : ""
  );
  const [simulatedDelayMs, setSimulatedDelayMs] = useState<number>(0);
  const [presetNotice, setPresetNotice] = useState<string | null>(null);

  const [health, setHealth] = useState<HealthResponse | null>(null);

  const [summaryResult, setSummaryResult] =
    useState<BudgetSummaryResponse | null>(null);
  const [summaryPending, setSummaryPending] = useState<boolean>(false);
  const [summaryStale, setSummaryStale] = useState<boolean>(true);
  const [summaryError, setSummaryError] = useState<AppRequestError | null>(null);

  const [purchaseDraft, setPurchaseDraft] = useState<PurchaseCheckDraft>(
    createFreshPurchaseDraft
  );
  const [purchaseFieldErrors, setPurchaseFieldErrors] = useState<
    Record<string, string>
  >({});
  const [imageUploadErrors, setImageUploadErrors] = useState<string[]>([]);
  const [aiAnalysis, setAiAnalysis] = useState<AnalysisResult | null>(null);
  const [aiStale, setAiStale] = useState<boolean>(false);
  const [aiPending, setAiPending] = useState<boolean>(false);
  const [aiError, setAiError] = useState<AppRequestError | null>(null);

  const [checkResult, setCheckResult] = useState<PurchaseCheckResponse | null>(
    null
  );
  const [checkStale, setCheckStale] = useState<boolean>(false);
  const [checkPending, setCheckPending] = useState<boolean>(false);
  const [checkError, setCheckError] = useState<AppRequestError | null>(null);

  const [recordingLock, setRecordingLock] = useState<boolean>(false);
  const recordingRef = useRef<boolean>(false);

  const aiImagesRef = useRef(purchaseDraft.aiImages);
  aiImagesRef.current = purchaseDraft.aiImages;

  const summaryControllerRef = useRef<AbortController | null>(null);
  const summarySeqRef = useRef<number>(0);
  const analyzeControllerRef = useRef<AbortController | null>(null);
  const analyzeSeqRef = useRef<number>(0);
  const checkControllerRef = useRef<AbortController | null>(null);
  const checkSeqRef = useRef<number>(0);

  const didMountStorageRef = useRef<boolean>(false);
  const skipNextPersistRef = useRef<boolean>(false);

  const latestStateRef = useRef(ledgerState);
  latestStateRef.current = ledgerState;
  const latestRevisionsRef = useRef(ledgerState.revisions);
  latestRevisionsRef.current = ledgerState.revisions;

  const persistIfEnabled = useCallback(
    (stateToSave: LedgerAppState) => {
      // Hồ sơ mẫu không bao giờ ghi đè sổ thật đã lưu trên thiết bị.
      if (!persistLocally || demoActiveRef.current) return;
      const res = saveLedgerEnvelope(stateToSave);
      if (!res.ok) {
        setStorageNotice(res.error);
      } else {
        setStorageNotice(null);
      }
    },
    [persistLocally]
  );

  // Persist after state mutations when opt-in is active
  useEffect(() => {
    if (!didMountStorageRef.current) {
      didMountStorageRef.current = true;
      return;
    }
    if (skipNextPersistRef.current) {
      skipNextPersistRef.current = false;
      return;
    }
    persistIfEnabled(ledgerState);
  }, [ledgerState, persistIfEnabled]);

  // Cross-tab synchronization + stale invalidation
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== LEDGER_STORAGE_KEY) return;
      summarySeqRef.current += 1;
      summaryControllerRef.current?.abort();
      checkSeqRef.current += 1;
      checkControllerRef.current?.abort();
      setSummaryStale(true);
      setCheckResult((prev) => {
        if (prev) setCheckStale(true);
        return prev;
      });

      if (event.newValue === null) {
        skipNextPersistRef.current = true;
        setPersistLocally(false);
        setLedgerState(createEmptyLedgerAppState());
        setStorageNotice("Dữ liệu sổ ở tab khác đã bị xóa.");
        return;
      }

      try {
        const parsed: unknown = JSON.parse(event.newValue);
        const sanitized = sanitizeLedgerAppState(parsed);
        if (sanitized) {
          skipNextPersistRef.current = true;
          setPersistLocally(true);
          setLedgerState(sanitized);
          setStorageNotice("Đã đồng bộ thay đổi sổ từ tab khác; báo cáo cũ đang tính lại.");
        }
      } catch {
        // Ignore invalid cross-tab JSON
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  useEffect(() => {
    return () => {
      summaryControllerRef.current?.abort();
      analyzeControllerRef.current?.abort();
      checkControllerRef.current?.abort();
      revokeImagePreviews(aiImagesRef.current);
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    createApiClient({
      scenarioId: selectedScenarioId,
      simulatedDelayMs: 0,
    })
      .then((client) => client.getHealth(controller.signal))
      .then((h) => {
        if (!controller.signal.aborted) setHealth(h);
      })
      .catch(() => {
        // Health status surfaced silently until active requests run
      });
    return () => controller.abort();
  }, [selectedScenarioId]);

  const invalidateCheckOnMutation = useCallback(() => {
    checkSeqRef.current += 1;
    checkControllerRef.current?.abort();
    checkControllerRef.current = null;
    setCheckPending(false);
    setCheckError(null);
    setCheckResult((prev) => {
      if (prev) setCheckStale(true);
      return prev;
    });
  }, []);

  const currentBudget: MonthlyBudgetConfig | null =
    ledgerState.budgetsByMonth[activeMonth] ?? null;

  const currentCoverage: MonthCoverageInfo =
    ledgerState.coveragesByMonth[activeMonth] ?? DEFAULT_MONTH_COVERAGE;

  const refreshBudgetSummary = useCallback(async () => {
    if (!isValidMonthIso(activeMonth)) return;
    summaryControllerRef.current?.abort();
    const controller = new AbortController();
    summaryControllerRef.current = controller;
    const seq = ++summarySeqRef.current;
    const targetRevs = { ...ledgerState.revisions };

    setSummaryPending(true);
    setSummaryError(null);
    setSummaryStale(true);

    try {
      const client = await createApiClient({
        scenarioId: selectedScenarioId,
        simulatedDelayMs: isMockDev ? simulatedDelayMs : 0,
      });
      const res = await client.budgetSummary(
        {
          month: activeMonth,
          entries: ledgerState.entries,
          budget: currentBudget,
          coverage: currentCoverage,
          revisions: targetRevs,
        },
        controller.signal
      );

      if (
        controller.signal.aborted ||
        seq !== summarySeqRef.current ||
        targetRevs.ledger_revision !== latestRevisionsRef.current.ledger_revision ||
        targetRevs.budget_revision !== latestRevisionsRef.current.budget_revision
      ) {
        return;
      }

      setSummaryResult(res);
      setSummaryStale(false);
    } catch (err) {
      if (controller.signal.aborted || seq !== summarySeqRef.current) return;
      setSummaryError(mapCaughtError(err));
      setSummaryStale(true);
    } finally {
      if (seq === summarySeqRef.current) {
        setSummaryPending(false);
        summaryControllerRef.current = null;
      }
    }
  }, [
    activeMonth,
    currentBudget,
    currentCoverage,
    isMockDev,
    ledgerState.entries,
    ledgerState.revisions,
    selectedScenarioId,
    simulatedDelayMs,
  ]);

  useEffect(() => {
    refreshBudgetSummary();
  }, [refreshBudgetSummary]);

  const togglePersistLocally = useCallback(
    (enabled: boolean) => {
      if (enabled) {
        const res = saveLedgerEnvelope(ledgerState);
        if (res.ok) {
          setPersistLocally(true);
          skipNextPersistRef.current = true;
          setLedgerState(res.state);
          setStorageNotice(null);
        } else {
          setPersistLocally(false);
          setStorageNotice(res.error);
        }
      } else {
        removeSavedLedgerEnvelope();
        setPersistLocally(false);
        setStorageNotice(
          "Đã tắt lưu trên trình duyệt; dữ liệu chỉ giữ trong phiên mở hiện tại."
        );
      }
    },
    [ledgerState]
  );

  const clearSavedLedger = useCallback(() => {
    removeSavedLedgerEnvelope();
    skipNextPersistRef.current = true;
    setPersistLocally(false);
    setLedgerState(createEmptyLedgerAppState());
    setSummaryResult(null);
    setSummaryStale(true);
    setCheckResult(null);
    setCheckStale(false);
    setStorageNotice("Đã xóa toàn bộ sổ thu/chi và ngân sách khỏi trình duyệt này.");
  }, []);

  const addLedgerEntry = useCallback(
    (input: {
      direction: LedgerDirection;
      amountVnd: number;
      occurredOn: string;
      categoryId: LedgerCategoryId;
      note?: string;
    }) => {
      if (!Number.isSafeInteger(input.amountVnd) || input.amountVnd <= 0) {
        return false;
      }
      if (!isValidDateIso(input.occurredOn)) return false;

      const entryId = `tx_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      const newEntry: LedgerEntry = {
        entry_id: entryId,
        direction: input.direction,
        amount_vnd: input.amountVnd,
        occurred_on: input.occurredOn,
        category_id: input.categoryId,
        note: input.note?.trim() ? input.note.trim().slice(0, 300) : null,
        source_review_id: null,
      };

      setLedgerState((prev) => {
        const recentExpenseCategories =
          input.direction === "outflow"
            ? ([
                input.categoryId as ExpenseCategoryId,
                ...prev.recentExpenseCategories.filter((c) => c !== input.categoryId),
              ].slice(0, 5) as ExpenseCategoryId[])
            : prev.recentExpenseCategories;
        const recentIncomeCategories =
          input.direction === "inflow"
            ? ([
                input.categoryId as IncomeCategoryId,
                ...prev.recentIncomeCategories.filter((c) => c !== input.categoryId),
              ].slice(0, 3) as IncomeCategoryId[])
            : prev.recentIncomeCategories;

        return {
          ...prev,
          revisions: {
            ...prev.revisions,
            ledger_revision: prev.revisions.ledger_revision + 1,
          },
          entries: [newEntry, ...prev.entries],
          recentExpenseCategories,
          recentIncomeCategories,
        };
      });
      invalidateCheckOnMutation();
      return true;
    },
    [invalidateCheckOnMutation]
  );

  const updateLedgerEntry = useCallback(
    (
      entryId: string,
      patch: {
        direction: LedgerDirection;
        amountVnd: number;
        occurredOn: string;
        categoryId: LedgerCategoryId;
        note?: string | null;
      }
    ) => {
      if (!Number.isSafeInteger(patch.amountVnd) || patch.amountVnd <= 0) {
        return false;
      }
      if (!isValidDateIso(patch.occurredOn)) return false;

      setLedgerState((prev) => ({
        ...prev,
        revisions: {
          ...prev.revisions,
          ledger_revision: prev.revisions.ledger_revision + 1,
        },
        entries: prev.entries.map((item) =>
          item.entry_id === entryId
            ? {
                ...item,
                direction: patch.direction,
                amount_vnd: patch.amountVnd,
                occurred_on: patch.occurredOn,
                category_id: patch.categoryId,
                note: patch.note?.trim() ? patch.note.trim().slice(0, 300) : null,
              }
            : item
        ),
      }));
      invalidateCheckOnMutation();
      return true;
    },
    [invalidateCheckOnMutation]
  );

  const deleteLedgerEntry = useCallback(
    (entryId: string) => {
      setLedgerState((prev) => {
        const target = prev.entries.find((e) => e.entry_id === entryId);
        const nextReviews =
          target?.source_review_id
            ? prev.reviews.map((rev) =>
                rev.reviewId === target.source_review_id
                  ? {
                      ...rev,
                      status: "stale" as const,
                      recordedEntryId: null,
                    }
                  : rev
              )
            : prev.reviews;

        return {
          ...prev,
          revisions: {
            ...prev.revisions,
            ledger_revision: prev.revisions.ledger_revision + 1,
          },
          entries: prev.entries.filter((e) => e.entry_id !== entryId),
          reviews: nextReviews,
        };
      });
      invalidateCheckOnMutation();
    },
    [invalidateCheckOnMutation]
  );

  const setMonthTotalBudget = useCallback(
    (month: string, totalLimitVnd: number | null) => {
      if (!isValidMonthIso(month)) return;
      if (
        totalLimitVnd !== null &&
        (!Number.isSafeInteger(totalLimitVnd) || totalLimitVnd < 0)
      ) {
        return;
      }
      setLedgerState((prev) => {
        const existing = prev.budgetsByMonth[month] ?? {
          month,
          total_limit_vnd: null,
          category_limits: [],
        };
        return {
          ...prev,
          revisions: {
            ...prev.revisions,
            budget_revision: prev.revisions.budget_revision + 1,
          },
          budgetsByMonth: {
            ...prev.budgetsByMonth,
            [month]: {
              ...existing,
              month,
              total_limit_vnd: totalLimitVnd,
            },
          },
        };
      });
      invalidateCheckOnMutation();
    },
    [invalidateCheckOnMutation]
  );

  const setCategoryBudgetLimit = useCallback(
    (month: string, categoryId: ExpenseCategoryId, limitVnd: number | null) => {
      if (!isValidMonthIso(month)) return;
      if (
        limitVnd !== null &&
        (!Number.isSafeInteger(limitVnd) || limitVnd < 0)
      ) {
        return;
      }
      setLedgerState((prev) => {
        const existing = prev.budgetsByMonth[month] ?? {
          month,
          total_limit_vnd: null,
          category_limits: [],
        };
        const currentLimits = existing.category_limits ?? [];
        const filtered = currentLimits.filter(
          (item) => item.category_id !== categoryId
        );
        const nextLimits =
          limitVnd === null
            ? filtered
            : [...filtered, { category_id: categoryId, limit_vnd: limitVnd }];

        return {
          ...prev,
          revisions: {
            ...prev.revisions,
            budget_revision: prev.revisions.budget_revision + 1,
          },
          budgetsByMonth: {
            ...prev.budgetsByMonth,
            [month]: {
              ...existing,
              month,
              category_limits: nextLimits,
            },
          },
        };
      });
      invalidateCheckOnMutation();
    },
    [invalidateCheckOnMutation]
  );

  const setMonthCoverage = useCallback(
    (
      month: string,
      status: MonthCoverageStatus,
      trackingStartedOn: string | null
    ) => {
      if (!isValidMonthIso(month)) return;
      setLedgerState((prev) => ({
        ...prev,
        revisions: {
          ...prev.revisions,
          budget_revision: prev.revisions.budget_revision + 1,
        },
        coveragesByMonth: {
          ...prev.coveragesByMonth,
          [month]: {
            status,
            tracking_started_on:
              trackingStartedOn && isValidDateIso(trackingStartedOn)
                ? trackingStartedOn
                : null,
          },
        },
      }));
      invalidateCheckOnMutation();
    },
    [invalidateCheckOnMutation]
  );

  const copyPreviousMonthBudget = useCallback(
    (month: string) => {
      const prevMonth = shiftMonthIso(month, -1);
      const prevCfg = ledgerState.budgetsByMonth[prevMonth];
      if (!prevCfg) return;
      setLedgerState((prev) => ({
        ...prev,
        revisions: {
          ...prev.revisions,
          budget_revision: prev.revisions.budget_revision + 1,
        },
        budgetsByMonth: {
          ...prev.budgetsByMonth,
          [month]: {
            month,
            total_limit_vnd: prevCfg.total_limit_vnd ?? null,
            category_limits: (prevCfg.category_limits ?? []).map((item) => ({
              ...item,
            })),
          },
        },
      }));
      invalidateCheckOnMutation();
    },
    [invalidateCheckOnMutation, ledgerState.budgetsByMonth]
  );

  const updatePurchaseDraft = useCallback(
    (updater: (prev: PurchaseCheckDraft) => PurchaseCheckDraft) => {
      setPurchaseDraft((prev) => {
        const next = updater(prev);
        if (demoActiveRef.current && next.cashOnHandText !== prev.cashOnHandText) {
          const parsedCash = parseVndInput(next.cashOnHandText ?? "");
          if (!parsedCash.error) {
            demoOpeningCashRef.current =
              parsedCash.value === null
                ? null
                : parsedCash.value -
                  demoNetUpTo(latestStateRef.current.entries, demoMonthRef.current, next.simulatedAsOf ?? "");
          }
        }
        if (next.productName !== prev.productName || next.variant !== prev.variant || next.priceText !== prev.priceText) {
          return { ...next, isPriceConfirmed: false };
        }
        return next;
      });
      setPurchaseFieldErrors({});
      setLedgerState((prev) => ({
        ...prev,
        revisions: {
          ...prev.revisions,
          product_revision: prev.revisions.product_revision + 1,
        },
      }));
      invalidateCheckOnMutation();
    },
    [invalidateCheckOnMutation]
  );

  const updateAiInputAndInvalidate = useCallback(
    (updater: (prev: PurchaseCheckDraft) => PurchaseCheckDraft) => {
      setPurchaseDraft((prev) => ({ ...updater(prev), isPriceConfirmed: false }));
      setAiError(null);
      setAiPending(false);
      analyzeSeqRef.current += 1;
      analyzeControllerRef.current?.abort();
      setAiAnalysis((prev) => {
        if (prev) setAiStale(true);
        return prev;
      });
      setLedgerState((prev) => ({
        ...prev,
        revisions: {
          ...prev.revisions,
          product_revision: prev.revisions.product_revision + 1,
        },
      }));
      invalidateCheckOnMutation();
    },
    [invalidateCheckOnMutation]
  );

  const addAiImages = useCallback(
    async (files: File[]) => {
      const { added, errors } = await processSelectedImageFiles(
        files,
        purchaseDraft.aiImages.length
      );
      setImageUploadErrors(errors);
      if (added.length > 0) {
        updateAiInputAndInvalidate((prev) => ({
          ...prev,
          aiImages: [...prev.aiImages, ...added],
        }));
      }
    },
    [purchaseDraft.aiImages.length, updateAiInputAndInvalidate]
  );

  const removeAiImage = useCallback(
    (imageId: string) => {
      updateAiInputAndInvalidate((prev) => {
        const target = prev.aiImages.find((img) => img.image_id === imageId);
        if (target) revokeImagePreviews([target]);
        return {
          ...prev,
          aiImages: prev.aiImages.filter((img) => img.image_id !== imageId),
        };
      });
      setImageUploadErrors([]);
    },
    [updateAiInputAndInvalidate]
  );

  const submitAnalyzeForPurchase = useCallback(async () => {
    if (aiPending) return;
    const trimmedText = purchaseDraft.aiText.trim();
    const trimmedUrl = purchaseDraft.aiReferenceUrl.trim();
    if (trimmedUrl && !isValidHttpUrl(trimmedUrl)) {
      setPurchaseFieldErrors({
        aiReferenceUrl: "Link tham chiếu phải bắt đầu bằng http:// hoặc https://.",
      });
      return;
    }
    if (!trimmedText && purchaseDraft.aiImages.length === 0) {
      setPurchaseFieldErrors({
        aiSources: trimmedUrl
          ? "Hệ thống không tự đọc URL ngoài; hãy dán mô tả hoặc tải ảnh chụp sản phẩm."
          : "Cần dán mô tả hoặc chọn ít nhất 1 ảnh sản phẩm để AI trích xuất.",
      });
      return;
    }

    setPurchaseFieldErrors({});
    setAiError(null);
    setAiPending(true);

    const controller = new AbortController();
    analyzeControllerRef.current?.abort();
    analyzeControllerRef.current = controller;
    const mySeq = ++analyzeSeqRef.current;
    const submittedProdRev = ledgerState.revisions.product_revision;

    try {
      const client = await createApiClient({
        scenarioId: selectedScenarioId,
        simulatedDelayMs: isMockDev ? simulatedDelayMs : 0,
      });
      const res = await client.analyze(
        {
          input_revision: submittedProdRev,
          text: trimmedText ? purchaseDraft.aiText : null,
          reference_url: trimmedUrl || null,
          images: purchaseDraft.aiImages.map((img) => ({
            image_id: img.image_id,
            mime_type: img.mime_type,
            data_base64: img.dataBase64,
            filename: img.filename,
          })),
          needs_context: {
            primary_goal: purchaseDraft.usagePurpose.trim() || null,
            has_existing_alternative:
              purchaseDraft.hasExistingAlternative === "yes"
                ? true
                : purchaseDraft.hasExistingAlternative === "no"
                  ? false
                  : null,
            urgency:
              purchaseDraft.urgency === "urgent"
                ? "urgent_broken"
                : purchaseDraft.urgency === "can_wait"
                  ? "planned_upgrade"
                  : "unknown",
            answers: [],
          },
        },
        controller.signal
      );

      if (
        controller.signal.aborted ||
        mySeq !== analyzeSeqRef.current ||
        submittedProdRev !== latestRevisionsRef.current.product_revision
      ) {
        return;
      }

      setAiAnalysis(res);
      setAiStale(false);
      // Preserve explicit user confirmation; AI can enrich analysis without replacing confirmed fields.
      setPurchaseDraft((prev) => prev.isPriceConfirmed ? prev : ({
        ...prev,
        productName: res.extracted_product.product_name ?? prev.productName,
        variant: res.extracted_product.variant ?? prev.variant,
        priceText:
          res.extracted_product.estimated_total_price_vnd !== null &&
          res.extracted_product.estimated_total_price_vnd !== undefined
            ? String(res.extracted_product.estimated_total_price_vnd).replace(
                /\B(?=(\d{3})+(?!\d))/g,
                "."
              )
            : prev.priceText,
        isPriceConfirmed: false,
      }));
      invalidateCheckOnMutation();
    } catch (err) {
      if (controller.signal.aborted || mySeq !== analyzeSeqRef.current) return;
      setAiError(mapCaughtError(err));
    } finally {
      if (mySeq === analyzeSeqRef.current) {
        setAiPending(false);
        analyzeControllerRef.current = null;
      }
    }
  }, [
    aiPending,
    invalidateCheckOnMutation,
    isMockDev,
    ledgerState.revisions.product_revision,
    purchaseDraft,
    selectedScenarioId,
    simulatedDelayMs,
  ]);

  const submitPurchaseCheck = useCallback(async () => {
    if (checkPending) return;
    const errors: Record<string, string> = {};
    const name = purchaseDraft.productName.trim();
    if (!name) {
      errors.productName = "Hãy nhập tên sản phẩm muốn cân nhắc.";
    }
    const parsedPrice = parseVndInput(purchaseDraft.priceText);
    if (parsedPrice.error) {
      errors.priceText = parsedPrice.error;
    } else if (purchaseDraft.isPriceConfirmed && parsedPrice.value === null) {
      errors.priceText = "Cần nhập giá thực trả (VND nguyên) khi tích xác nhận.";
    }
    const refUrl = purchaseDraft.aiReferenceUrl.trim();
    if (refUrl && !isValidHttpUrl(refUrl)) {
      errors.aiReferenceUrl = "Link tham chiếu phải bắt đầu bằng http:// hoặc https://.";
    }
    const parsedCash = parseVndInput(purchaseDraft.cashOnHandText ?? "");
    if (parsedCash.error) errors.cashOnHandText = parsedCash.error;
    const parsedDaily = parseVndInput(purchaseDraft.essentialDailyText ?? "");
    if (parsedDaily.error) errors.essentialDailyText = parsedDaily.error;
    let installmentPayload: PurchaseCheckRequest["installment"] = null;
    if (purchaseDraft.installmentEnabled) {
      const down = parseVndInput(purchaseDraft.downPaymentText ?? "");
      const income = parseVndInput(purchaseDraft.monthlyIncomeText ?? "");
      const feeBps = parsePercentToBps(purchaseDraft.feeRateText ?? "");
      const stableText = (purchaseDraft.incomeStableMonthsText ?? "").trim();
      const stable = stableText === "" ? null : Number(stableText);
      if (down.error) errors.downPaymentText = down.error;
      if (income.error) errors.monthlyIncomeText = income.error;
      if (feeBps !== null && (Number.isNaN(feeBps) || feeBps > 1000)) {
        errors.feeRateText = "Phí mỗi tháng từ 0 đến 10%, ví dụ 0 hoặc 1,5.";
      }
      if (stable !== null && (!Number.isInteger(stable) || stable < 0 || stable > 36)) {
        errors.incomeStableMonthsText = "Nhập số tháng từ 0 đến 36.";
      }
      const price = parsedPrice.value;
      if (!down.error && price !== null && (down.value ?? 0) > price) {
        errors.downPaymentText = "Tiền trả trước không được lớn hơn giá.";
      }
      installmentPayload = {
        terms_months: [3, 6, 12],
        down_payment_vnd: down.value ?? 0,
        monthly_fee_rate_bps: feeBps === null || Number.isNaN(feeBps) ? null : feeBps,
        monthly_income_vnd: income.value,
        income_stable_months: stable,
      };
    }
    const asOfForTiming = purchaseDraft.simulatedAsOf || getTodayVnIso();
    const payday = (purchaseDraft.nextPayday ?? "").trim();
    if (payday && (!isValidDateIso(payday) || payday <= asOfForTiming)) {
      errors.nextPayday = "Ngày nhận lương tới phải sau ngày hôm nay.";
    }
    if (Object.keys(errors).length > 0) {
      setPurchaseFieldErrors(errors);
      return;
    }

    setPurchaseFieldErrors({});
    setCheckError(null);
    setCheckPending(true);

    const controller = new AbortController();
    checkControllerRef.current?.abort();
    checkControllerRef.current = controller;
    const seq = ++checkSeqRef.current;
    const submittedRevs = { ...ledgerState.revisions };

    // Chỉ gửi tháng đang cân nhắc + tháng trước (đủ cho ước tính chi thiết yếu), tránh chạm cap 2.000 entry.
    const prevMonthForCheck = shiftMonthIso(activeMonth, -1);
    const simulatedAsOf = purchaseDraft.simulatedAsOf || "";
    const entriesForCheck = ledgerState.entries.filter(
      (e) =>
        (e.occurred_on.startsWith(activeMonth) ||
          e.occurred_on.startsWith(prevMonthForCheck)) &&
        // Giả lập ngày: khoản ghi sau ngày đó chưa xảy ra tại thời điểm đánh giá.
        (!simulatedAsOf || e.occurred_on <= simulatedAsOf)
    );

    const alreadyRecordedInEntries = ledgerState.entries.some(
      (e) =>
        e.source_review_id === purchaseDraft.reviewId ||
        e.entry_id === `purchase_${purchaseDraft.reviewId}`
    );

    try {
      const client = await createApiClient({
        scenarioId: selectedScenarioId,
        simulatedDelayMs: isMockDev ? simulatedDelayMs : 0,
      });
      const res = await client.purchaseCheck(
        {
          review_id: purchaseDraft.reviewId,
          month: activeMonth,
          confirmed_product: {
            product_name: name,
            variant: purchaseDraft.variant.trim() || null,
            confirmed_price_vnd: parsedPrice.value,
            is_price_confirmed: purchaseDraft.isPriceConfirmed,
            currency: "VND",
            includes_shipping_and_discounts: true,
            reference_url: refUrl || null,
            provenance: "user_confirmed",
          },
          category_id: purchaseDraft.categoryId || null,
          needs_context: {
            usage_purpose: purchaseDraft.usagePurpose.trim() || null,
            has_existing_alternative: purchaseDraft.hasExistingAlternative,
            urgency: purchaseDraft.urgency,
          },
          entries: entriesForCheck,
          budget: currentBudget,
          coverage: currentCoverage,
          revisions: submittedRevs,
          already_recorded: alreadyRecordedInEntries,
          missing_product_info: aiAnalysis?.missing_information ?? [],
          timing: {
            as_of_date: purchaseDraft.simulatedAsOf || null,
            cash_on_hand_vnd: parsedCash.value,
            next_payday: payday || null,
            essential_daily_vnd: parsedDaily.value,
          },
          installment: installmentPayload,
        },
        controller.signal
      );

      if (
        controller.signal.aborted ||
        seq !== checkSeqRef.current ||
        submittedRevs.ledger_revision !==
          latestRevisionsRef.current.ledger_revision ||
        submittedRevs.budget_revision !==
          latestRevisionsRef.current.budget_revision ||
        submittedRevs.product_revision !==
          latestRevisionsRef.current.product_revision
      ) {
        return;
      }

      setCheckResult(res);
      setCheckStale(false);
    } catch (err) {
      if (controller.signal.aborted || seq !== checkSeqRef.current) return;
      setCheckError(mapCaughtError(err));
    } finally {
      if (seq === checkSeqRef.current) {
        setCheckPending(false);
        checkControllerRef.current = null;
      }
    }
  }, [
    activeMonth,
    aiAnalysis?.missing_information,
    checkPending,
    currentBudget,
    currentCoverage,
    isMockDev,
    ledgerState.entries,
    ledgerState.revisions,
    purchaseDraft,
    selectedScenarioId,
    simulatedDelayMs,
  ]);

  const dismissPurchaseReview = useCallback(() => {
    setLedgerState((prev) => {
      const nowIso = new Date().toISOString();
      const parsedPrice = parseVndInput(purchaseDraft.priceText).value;
      const dismissedRecord = {
        reviewId: purchaseDraft.reviewId,
        month: activeMonth,
        productName: purchaseDraft.productName.trim() || "Món chưa đặt tên",
        variant: purchaseDraft.variant.trim(),
        confirmedPriceVnd: parsedPrice,
        isPriceConfirmed: purchaseDraft.isPriceConfirmed,
        categoryId: (purchaseDraft.categoryId || null) as ExpenseCategoryId | null,
        needsContext: {
          usagePurpose: purchaseDraft.usagePurpose.trim(),
          hasExistingAlternative: purchaseDraft.hasExistingAlternative,
          urgency: purchaseDraft.urgency,
        },
        referenceUrl: purchaseDraft.aiReferenceUrl.trim(),
        status: "dismissed" as const,
        recordedEntryId: null,
        updatedAt: nowIso,
      };
      const idx = prev.reviews.findIndex(
        (r) => r.reviewId === purchaseDraft.reviewId
      );
      const nextReviews =
        idx >= 0
          ? prev.reviews.map((r, i) => (i === idx ? dismissedRecord : r))
          : [dismissedRecord, ...prev.reviews].slice(0, 50);

      return {
        ...prev,
        reviews: nextReviews,
      };
    });
    setCheckResult(null);
    setCheckStale(false);
    setActiveTab("ledger");
  }, [activeMonth, purchaseDraft]);

  const recordConfirmedPurchase = useCallback(
    (confirmInput: {
      amountVnd: number;
      occurredOn: string;
      categoryId: ExpenseCategoryId;
      note: string;
    }) => {
      if (recordingRef.current) return { ok: false as const, alreadyRecorded: true };
      if (
        !Number.isSafeInteger(confirmInput.amountVnd) ||
        confirmInput.amountVnd <= 0 ||
        !isValidDateIso(confirmInput.occurredOn)
      ) {
        return { ok: false as const, alreadyRecorded: false };
      }

      const currentState = latestStateRef.current;
      const alreadyExisting = currentState.entries.some(
        (e) =>
          e.source_review_id === purchaseDraft.reviewId ||
          e.entry_id === `purchase_${purchaseDraft.reviewId}`
      );
      if (alreadyExisting) {
        return { ok: false as const, alreadyRecorded: true };
      }

      recordingRef.current = true;
      setRecordingLock(true);

      try {
        const outcome = recordPurchaseAtomically(currentState, {
          reviewId: purchaseDraft.reviewId,
          productName:
            purchaseDraft.productName.trim() || "Khoản mua từ Cân mua",
          amountVnd: confirmInput.amountVnd,
          occurredOn: confirmInput.occurredOn,
          categoryId: confirmInput.categoryId,
          note: confirmInput.note,
          variant: purchaseDraft.variant,
          referenceUrl: purchaseDraft.aiReferenceUrl,
          needsContext: {
            usage_purpose: purchaseDraft.usagePurpose.trim() || null,
            has_existing_alternative: purchaseDraft.hasExistingAlternative,
            urgency: purchaseDraft.urgency,
          },
        });
        if (outcome.alreadyRecorded) {
          return { ok: false as const, alreadyRecorded: true };
        }

        if (persistLocally) {
          const saved = saveLedgerEnvelope(outcome.nextState);
          if (!saved.ok) {
            setStorageNotice(saved.error);
          }
        }
        skipNextPersistRef.current = persistLocally;
        latestStateRef.current = outcome.nextState;
        latestRevisionsRef.current = outcome.nextState.revisions;
        setLedgerState(outcome.nextState);

        setCheckResult((prev) =>
          prev
            ? {
                ...prev,
                already_recorded: true,
              }
            : null
        );
        setCheckStale(false);

        const parsedPrice = parseVndInput(purchaseDraft.priceText);
        if (purchaseDraft.productName.trim() && parsedPrice.value !== null) {
          checkControllerRef.current?.abort();
          const controller = new AbortController();
          checkControllerRef.current = controller;
          const seq = ++checkSeqRef.current;
          const nextBudget = outcome.nextState.budgetsByMonth[activeMonth] ?? null;
          const nextCoverage =
            outcome.nextState.coveragesByMonth[activeMonth] ??
            DEFAULT_MONTH_COVERAGE;
          const refUrl = purchaseDraft.aiReferenceUrl.trim();

          void createApiClient({
            scenarioId: selectedScenarioId,
            simulatedDelayMs: isMockDev ? simulatedDelayMs : 0,
          })
            .then((client) =>
              client.purchaseCheck(
                {
                  review_id: purchaseDraft.reviewId,
                  month: activeMonth,
                  confirmed_product: {
                    product_name: purchaseDraft.productName.trim(),
                    variant: purchaseDraft.variant.trim() || null,
                    confirmed_price_vnd: parsedPrice.value,
                    is_price_confirmed: purchaseDraft.isPriceConfirmed,
                    currency: "VND",
                    includes_shipping_and_discounts: true,
                    reference_url: refUrl || null,
                    provenance: "user_confirmed",
                  },
                  category_id: purchaseDraft.categoryId || null,
                  needs_context: {
                    usage_purpose: purchaseDraft.usagePurpose.trim() || null,
                    has_existing_alternative: purchaseDraft.hasExistingAlternative,
                    urgency: purchaseDraft.urgency,
                  },
                  entries: outcome.nextState.entries,
                  budget: nextBudget,
                  coverage: nextCoverage,
                  revisions: outcome.nextState.revisions,
                  already_recorded: true,
                  missing_product_info: aiAnalysis?.missing_information ?? [],
                },
                controller.signal
              )
            )
            .then((freshRes) => {
              if (
                controller.signal.aborted ||
                seq !== checkSeqRef.current ||
                outcome.nextState.revisions.ledger_revision !==
                  latestRevisionsRef.current.ledger_revision
              ) {
                return;
              }
              setCheckResult(freshRes);
              setCheckStale(false);
            })
            .catch(() => {
              // Keep optimistic already_recorded view intact if background refresh fails
            });
        }

        return { ok: true as const, alreadyRecorded: false };
      } finally {
        recordingRef.current = false;
        setRecordingLock(false);
      }
    },
    [
      activeMonth,
      aiAnalysis?.missing_information,
      isMockDev,
      persistLocally,
      purchaseDraft,
      selectedScenarioId,
      simulatedDelayMs,
    ]
  );

  const startNewPurchaseReview = useCallback(() => {
    revokeImagePreviews(aiImagesRef.current);
    setPurchaseDraft(createFreshPurchaseDraft());
    setPurchaseFieldErrors({});
    setImageUploadErrors([]);
    setAiAnalysis(null);
    setAiStale(false);
    setAiError(null);
    setCheckResult(null);
    setCheckStale(false);
    setCheckError(null);
  }, []);

  const legacyCandidates: LegacyMigrationCandidate[] = legacyDismissed
    ? []
    : extractLegacyProfileMigrationCandidates(ledgerState.migratedLegacyIds);

  const importLegacyCandidates = useCallback(
    (selectedIds: string[]) => {
      if (selectedIds.length === 0) {
        setLegacyDismissed(true);
        return;
      }
      const candidates = extractLegacyProfileMigrationCandidates(
        ledgerState.migratedLegacyIds
      ).filter((c) => selectedIds.includes(c.legacyEventId));
      if (candidates.length === 0) {
        setLegacyDismissed(true);
        return;
      }

      setLedgerState((prev) => {
        const seenEntryIds = new Set(prev.entries.map((e) => e.entry_id));
        const newEntries: LedgerEntry[] = [];
        const newMigrated: string[] = [...prev.migratedLegacyIds];

        for (const cand of candidates) {
          const detId = `legacy_${cand.legacyEventId}`.slice(0, 64);
          if (seenEntryIds.has(detId) || newMigrated.includes(cand.legacyEventId)) {
            continue;
          }
          seenEntryIds.add(detId);
          newMigrated.push(cand.legacyEventId);
          newEntries.push({
            entry_id: detId,
            direction: cand.direction,
            amount_vnd: cand.amountVnd,
            occurred_on: cand.occurredOn,
            category_id: cand.suggestedCategoryId,
            note: cand.label,
            source_review_id: null,
          });
        }

        return {
          ...prev,
          revisions: {
            ...prev.revisions,
            ledger_revision:
              prev.revisions.ledger_revision + (newEntries.length > 0 ? 1 : 0),
          },
          entries: [...newEntries, ...prev.entries],
          migratedLegacyIds: newMigrated,
        };
      });
      invalidateCheckOnMutation();
      setLegacyDismissed(true);
    },
    [invalidateCheckOnMutation, ledgerState.migratedLegacyIds]
  );

  const loadMockP0Preset = useCallback(
    async (scenarioId: string) => {
      if (!import.meta.env.DEV || runtimeConfig.apiMode !== "mock") return;
      const mod = await import("../../fixtures/scenarios");
      const entry = mod.getMockScenario(scenarioId);
      setSelectedScenarioId(entry.fixture_id);

      const pcReq = entry.purchase_check_request;
      const bsReq = entry.budget_summary_request;
      const reqMonth = pcReq?.month ?? bsReq?.month ?? "2027-03";
      const reqEntries = pcReq?.entries ?? bsReq?.entries ?? [];
      const reqBudget = pcReq?.budget ?? bsReq?.budget ?? null;
      const reqCoverage = pcReq?.coverage ?? bsReq?.coverage ?? {
        status: "unknown" as const,
        tracking_started_on: null,
      };

      if (pcReq || bsReq) {
        skipNextPersistRef.current = true;
        setActiveMonth(reqMonth);
        setLedgerState((prev) => ({
          ...prev,
          revisions: {
            ledger_revision: prev.revisions.ledger_revision + 1,
            budget_revision: prev.revisions.budget_revision + 1,
            product_revision: prev.revisions.product_revision + 1,
          },
          entries: structuredClone(reqEntries),
          budgetsByMonth: reqBudget
            ? { ...prev.budgetsByMonth, [reqMonth]: structuredClone(reqBudget) }
            : prev.budgetsByMonth,
          coveragesByMonth: {
            ...prev.coveragesByMonth,
            [reqMonth]: structuredClone(reqCoverage),
          },
        }));
      }

      if (pcReq) {
        setPurchaseDraft({
          reviewId: pcReq.review_id,
          productName: pcReq.confirmed_product.product_name,
          variant: pcReq.confirmed_product.variant ?? "",
          priceText:
            pcReq.confirmed_product.confirmed_price_vnd !== null &&
            pcReq.confirmed_product.confirmed_price_vnd !== undefined
              ? String(pcReq.confirmed_product.confirmed_price_vnd).replace(
                  /\B(?=(\d{3})+(?!\d))/g,
                  "."
                )
              : "",
          isPriceConfirmed: Boolean(pcReq.confirmed_product.is_price_confirmed),
          categoryId: (pcReq.category_id ?? "") as ExpenseCategoryId | "",
          usagePurpose: pcReq.needs_context?.usage_purpose ?? "",
          hasExistingAlternative:
            pcReq.needs_context?.has_existing_alternative ?? "unknown",
          urgency: pcReq.needs_context?.urgency ?? "unknown",
          aiText: "",
          aiReferenceUrl: pcReq.confirmed_product.reference_url ?? "",
          aiImages: [],
        });
        setCheckResult(null);
        setCheckStale(false);
        setActiveTab("purchase");
      } else if (bsReq) {
        setActiveTab("reports");
      }

      setPresetNotice(`Đã nạp ca mẫu "${entry.fixture_id}".`);
    },
    [runtimeConfig.apiMode]
  );

  const selectMonth = useCallback(
    (monthIso: string) => {
      if (!isValidMonthIso(monthIso)) return;
      setActiveMonth(monthIso);
      invalidateCheckOnMutation();
    },
    [invalidateCheckOnMutation]
  );

  const isCurrentReviewRecorded = Boolean(
    ledgerState.entries.some(
      (e) =>
        e.source_review_id === purchaseDraft.reviewId ||
        e.entry_id === `purchase_${purchaseDraft.reviewId}`
    )
  );

  const entriesInActiveMonth = ledgerState.entries.filter((e) =>
    e.occurred_on.startsWith(`${activeMonth}-`)
  );

  /** Nạp (hoặc tua ngày) hồ sơ mẫu. keepProduct: giữ món hàng người dùng đang cân khi chỉ đổi ngày. */
  const applyDemoPersona = useCallback(
    (personaId: string, day: number | null, keepProduct: boolean) => {
    const persona = DEMO_PERSONAS.find((p) => p.id === personaId);
    if (!persona) return;
    const month = getCurrentMonthVnIso();
    const built = buildPersona(persona, month, day);
    if (!keepProduct) {
      const full = buildPersona(persona, month, daysInMonthIso(month));
      const asOf = built.asOfDate;
      demoFutureEntriesRef.current = asOf
        ? full.entries.filter((e) => e.occurred_on.startsWith(month) && e.occurred_on > asOf)
        : [];
      demoOpeningCashRef.current = persona.timing.opening_cash_vnd;
      demoMonthRef.current = month;
    }
    summarySeqRef.current += 1;
    summaryControllerRef.current?.abort();
    checkSeqRef.current += 1;
    checkControllerRef.current?.abort();
    setDemoPersona({
      id: persona.id,
      name: persona.name,
      role: persona.role,
      asOfDate: built.asOfDate,
      defaultDay: persona.as_of_day,
      lastEntryDay: built.lastEntryDay,
    });
    demoActiveRef.current = true;
    setActiveMonth(month);
    setLedgerState((prev) => ({
      ...createEmptyLedgerAppState(),
      revisions: {
        ledger_revision: prev.revisions.ledger_revision + 1,
        budget_revision: prev.revisions.budget_revision + 1,
        product_revision: prev.revisions.product_revision + 1,
      },
      entries: built.entries,
      budgetsByMonth: built.budget ? { [month]: built.budget } : {},
      coveragesByMonth: { [month]: built.coverage },
    }));
    if (keepProduct) {
      // Chỉ đổi ngày: giữ món đang cân, cập nhật tiền đang có / ngày lương / ngày giả lập theo sổ tại ngày mới.
      setPurchaseDraft((prev) => ({
        ...prev,
        cashOnHandText: built.draft.cashOnHandText,
        nextPayday: built.draft.nextPayday,
        simulatedAsOf: built.draft.simulatedAsOf,
      }));
    } else {
      setPurchaseDraft({
        ...createFreshPurchaseDraft(),
        ...built.draft,
        isPriceConfirmed: true,
      });
      setAiAnalysis(null);
      setAiError(null);
      setActiveTab("purchase");
    }
    setPurchaseFieldErrors({});
    setCheckResult(null);
    setCheckError(null);
    setCheckStale(false);
    setSummaryResult(null);
    setSummaryStale(true);
    },
    []
  );

  const loadDemoPersona = useCallback(
    (personaId: string) => applyDemoPersona(personaId, null, false),
    [applyDemoPersona]
  );

  /**
   * Đổi ngày giả lập. Hồ sơ mẫu: tua cả sổ/tiền đang có tới ngày mới.
   * Sổ thật: chỉ đổi ngày đánh giá (rỗng = hôm nay), các khoản sau ngày đó không được tính.
   */
  const changeSimulatedDate = useCallback(
    (dateIso: string) => {
      autoCheckAfterDateRef.current = true;
      if (demoPersona) {
        const persona = DEMO_PERSONAS.find((p) => p.id === demoPersona.id);
        if (!persona) return;
        const month = demoMonthRef.current || activeMonth;
        const day =
          dateIso && isValidDateIso(dateIso) && dateIso.startsWith(month)
            ? Number(dateIso.slice(8, 10))
            : demoPersona.defaultDay;
        const at = buildPersona(persona, month, day); // chỉ lấy ngày giả lập + kỳ lương tương ứng
        const asOf = at.asOfDate;
        const all = [...latestStateRef.current.entries, ...demoFutureEntriesRef.current];
        const isAfter = (e: LedgerEntry) =>
          asOf !== null && e.occurred_on.startsWith(month) && e.occurred_on > asOf;
        demoFutureEntriesRef.current = all.filter(isAfter);
        const visible = all.filter((e) => !isAfter(e));
        const daysWithEntries = all
          .filter((e) => e.occurred_on.startsWith(month))
          .map((e) => Number(e.occurred_on.slice(8, 10)));
        summarySeqRef.current += 1;
        summaryControllerRef.current?.abort();
        checkSeqRef.current += 1;
        checkControllerRef.current?.abort();
        setDemoPersona((prev) =>
          prev
            ? {
                ...prev,
                asOfDate: asOf,
                lastEntryDay: daysWithEntries.length ? Math.max(...daysWithEntries) : null,
              }
            : prev
        );
        setLedgerState((prev) => ({
          ...prev,
          entries: visible,
          revisions: {
            ...prev.revisions,
            ledger_revision: prev.revisions.ledger_revision + 1,
            product_revision: prev.revisions.product_revision + 1,
          },
        }));
        setPurchaseDraft((prev) => ({
          ...prev,
          nextPayday: at.draft.nextPayday,
          simulatedAsOf: at.draft.simulatedAsOf,
        }));
        setCheckResult(null);
        setCheckError(null);
        setCheckStale(false);
        setSummaryResult(null);
        setSummaryStale(true);
        return;
      }
      updatePurchaseDraft((prev) => ({
        ...prev,
        simulatedAsOf: dateIso,
        nextPayday: prev.nextPayday && dateIso && prev.nextPayday <= dateIso ? "" : prev.nextPayday,
      }));
    },
    [activeMonth, demoPersona, updatePurchaseDraft]
  );

  /** Khôi phục hồ sơ mẫu về dữ liệu gốc (bỏ mọi chỉnh sửa trong phiên). */
  const resetDemoPersona = useCallback(() => {
    if (demoPersona) applyDemoPersona(demoPersona.id, null, false);
  }, [applyDemoPersona, demoPersona]);

  // Hồ sơ mẫu: tiền đang có = tiền đầu tháng + thu − chi tới ngày giả lập, tự cập nhật khi sửa sổ.
  useEffect(() => {
    if (!demoPersona || demoOpeningCashRef.current === null) return;
    const cash = demoOpeningCashRef.current + demoNetUpTo(ledgerState.entries, demoMonthRef.current, purchaseDraft.simulatedAsOf ?? "");
    const text = formatThousands(Math.max(0, cash));
    setPurchaseDraft((prev) => (prev.cashOnHandText === text ? prev : { ...prev, cashOnHandText: text }));
  }, [demoPersona, ledgerState.entries, purchaseDraft.simulatedAsOf]);

  const exitDemoPersona = useCallback(() => {
    summarySeqRef.current += 1;
    checkSeqRef.current += 1;
    setDemoPersona(null);
    demoActiveRef.current = false;
    demoFutureEntriesRef.current = [];
    demoOpeningCashRef.current = null;
    skipNextPersistRef.current = true;
    setActiveMonth(getCurrentMonthVnIso());
    setLedgerState((prev) => {
      const saved = loadSavedLedgerEnvelope() ?? createEmptyLedgerAppState();
      return {
        ...saved,
        revisions: {
          ledger_revision: Math.max(saved.revisions.ledger_revision, prev.revisions.ledger_revision) + 1,
          budget_revision: Math.max(saved.revisions.budget_revision, prev.revisions.budget_revision) + 1,
          product_revision: Math.max(saved.revisions.product_revision, prev.revisions.product_revision) + 1,
        },
      };
    });
    setPurchaseDraft(createFreshPurchaseDraft());
    setCheckResult(null);
    setCheckError(null);
    setSummaryResult(null);
    setSummaryStale(true);
  }, []);

  useEffect(() => {
    if (!autoCheckAfterDateRef.current || checkPending) return;
    const timer = setTimeout(() => {
      autoCheckAfterDateRef.current = false;
      void submitPurchaseCheck();
    }, 350);
    return () => clearTimeout(timer);
  }, [submitPurchaseCheck, checkPending]);

  return {
    demoPersona,
    loadDemoPersona,
    exitDemoPersona,
    resetDemoPersona,
    changeSimulatedDate,
    runtimeConfig,
    isMockDev,
    activeTab,
    setActiveTab,
    activeMonth,
    selectMonth,
    todayVn:
      demoPersona && purchaseDraft.simulatedAsOf ? purchaseDraft.simulatedAsOf : getTodayVnIso(),
    ledgerState,
    entriesInActiveMonth,
    currentBudget,
    currentCoverage,
    persistLocally,
    storageNotice,
    togglePersistLocally,
    clearSavedLedger,
    legacyCandidates,
    dismissLegacyMigration: () => setLegacyDismissed(true),
    importLegacyCandidates,
    selectedScenarioId,
    setSelectedScenarioId,
    simulatedDelayMs,
    setSimulatedDelayMs,
    presetNotice,
    loadMockP0Preset,
    health,
    summaryResult,
    summaryPending,
    summaryStale,
    summaryError,
    refreshBudgetSummary,
    addLedgerEntry,
    updateLedgerEntry,
    deleteLedgerEntry,
    setMonthTotalBudget,
    setCategoryBudgetLimit,
    setMonthCoverage,
    copyPreviousMonthBudget,
    purchaseDraft,
    purchaseFieldErrors,
    imageUploadErrors,
    updatePurchaseDraft,
    updateAiInputAndInvalidate,
    addAiImages,
    removeAiImage,
    aiAnalysis,
    aiStale,
    aiPending,
    aiError,
    submitAnalyzeForPurchase,
    checkResult,
    checkStale,
    checkPending,
    checkError,
    submitPurchaseCheck,
    dismissPurchaseReview,
    recordConfirmedPurchase,
    isCurrentReviewRecorded,
    recordingLock,
    startNewPurchaseReview,
  };
}
