import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import * as clientModule from "../api/client";
import type {
  ApiClient,
  BudgetSummaryRequest,
  BudgetSummaryResponse,
  PurchaseCheckRequest,
  PurchaseCheckResponse,
} from "../api/types";
import * as envModule from "../env";
import { getMockScenario } from "../fixtures/scenarios";
import { getTodayVnIso } from "../lib/dates";
import {
  createEmptyLedgerAppState,
  extractLegacyProfileMigrationCandidates,
  LEDGER_STORAGE_KEY,
  loadSavedLedgerEnvelope,
  recordPurchaseAtomically,
  removeSavedLedgerEnvelope,
  sanitizeLedgerAppState,
  saveLedgerEnvelope,
} from "../lib/ledgerStorage";
import { SAVED_PROFILE_STORAGE_KEY } from "../lib/storage";

/**
 * Deterministic in-test backend mock implementing the exact canonical arithmetic
 * rules so interactive UI flows stay 100% synchronized with dynamic ledger/budget
 * changes without duplicating engine logic in production code.
 */
function createStatefulBackendStub(options?: {
  onBudgetSummary?: (req: BudgetSummaryRequest) => Promise<BudgetSummaryResponse>;
  onPurchaseCheck?: (req: PurchaseCheckRequest) => Promise<PurchaseCheckResponse>;
}): {
  client: ApiClient;
  summaryCalls: BudgetSummaryRequest[];
  checkCalls: PurchaseCheckRequest[];
} {
  const summaryCalls: BudgetSummaryRequest[] = [];
  const checkCalls: PurchaseCheckRequest[] = [];

  const computeSummary = (req: BudgetSummaryRequest): BudgetSummaryResponse => {
    const inMonth = (req.entries ?? []).filter((e) =>
      e.occurred_on.startsWith(`${req.month}-`)
    );
    const totalIncome = inMonth
      .filter((e) => e.direction === "inflow")
      .reduce((acc, e) => acc + e.amount_vnd, 0);
    const totalExpense = inMonth
      .filter((e) => e.direction === "outflow")
      .reduce((acc, e) => acc + e.amount_vnd, 0);
    const budgetTotal =
      req.budget && req.budget.total_limit_vnd !== undefined
        ? req.budget.total_limit_vnd
        : null;
    const remainingBudget =
      budgetTotal === null ? null : budgetTotal - totalExpense;
    const budgetStatus: BudgetSummaryResponse["budget_status"] =
      remainingBudget === null
        ? "not_set"
        : remainingBudget > 0
          ? "within_budget"
          : remainingBudget === 0
            ? "at_limit"
            : "over_budget";

    const dailyMap = new Map<
      string,
      { inflow: number; outflow: number; count: number }
    >();
    const catMap = new Map<string, { direction: "inflow" | "outflow"; total: number; count: number }>();

    for (const e of inMonth) {
      const d = dailyMap.get(e.occurred_on) ?? {
        inflow: 0,
        outflow: 0,
        count: 0,
      };
      if (e.direction === "inflow") d.inflow += e.amount_vnd;
      else d.outflow += e.amount_vnd;
      d.count += 1;
      dailyMap.set(e.occurred_on, d);

      const key = `${e.direction}:${e.category_id}`;
      const c = catMap.get(key) ?? {
        direction: e.direction,
        total: 0,
        count: 0,
      };
      c.total += e.amount_vnd;
      c.count += 1;
      catMap.set(key, c);
    }

    const catLimitMap = new Map<string, number>();
    for (const cl of req.budget?.category_limits ?? []) {
      catLimitMap.set(cl.category_id, cl.limit_vnd);
    }

    const categoryTotals: NonNullable<BudgetSummaryResponse["category_totals"]> =
      Array.from(catMap.entries()).map(([key, val]) => {
        const catId = key.split(":")[1] as NonNullable<
          BudgetSummaryResponse["category_totals"]
        >[number]["category_id"];
      const denom = val.direction === "inflow" ? totalIncome : totalExpense;
      const limit = val.direction === "outflow" ? catLimitMap.get(catId) ?? null : null;
      const rem = limit === null ? null : limit - val.total;
      return {
        category_id: catId,
        direction: val.direction,
        total_vnd: val.total,
        share_percent: denom > 0 ? Number(((val.total / denom) * 100).toFixed(2)) : 0,
        entry_count: val.count,
        limit_vnd: limit,
        remaining_vnd: rem,
        over_limit: rem !== null && rem < 0,
      };
    });

    return {
      request_id: `req_sum_${summaryCalls.length}`,
      contract_version: "v0.1",
      month: req.month,
      revisions: req.revisions ?? {
        ledger_revision: 1,
        budget_revision: 1,
        product_revision: 1,
      },
      coverage: req.coverage ?? { status: "unknown", tracking_started_on: null },
      currency: "VND",
      total_income_vnd: totalIncome,
      total_expense_vnd: totalExpense,
      recorded_net_vnd: totalIncome - totalExpense,
      entry_count_in_month: inMonth.length,
      ignored_other_month_count: (req.entries ?? []).length - inMonth.length,
      total_budget_vnd: budgetTotal,
      remaining_budget_vnd: remainingBudget,
      budget_status: budgetStatus,
      daily_totals: Array.from(dailyMap.entries()).map(([occurred_on, d]) => ({
        occurred_on,
        inflow_vnd: d.inflow,
        outflow_vnd: d.outflow,
        net_vnd: d.inflow - d.outflow,
        entry_count: d.count,
      })),
      category_totals: categoryTotals,
      notes: [],
      generated_at: "2027-03-20T09:00:00Z",
    };
  };

  const computePurchaseCheck = (
    req: PurchaseCheckRequest
  ): PurchaseCheckResponse => {
    const sum = computeSummary({
      month: req.month,
      entries: req.entries ?? [],
      budget: req.budget ?? null,
      coverage: req.coverage,
      revisions: req.revisions,
    });
    const E = sum.total_expense_vnd;
    const B: number | null = sum.total_budget_vnd ?? null;
    const confirmed = Boolean(req.confirmed_product.is_price_confirmed);
    const P =
      confirmed &&
      req.confirmed_product.confirmed_price_vnd !== null &&
      req.confirmed_product.confirmed_price_vnd !== undefined
        ? req.confirmed_product.confirmed_price_vnd
        : null;

    const alreadyRecorded =
      Boolean(req.already_recorded) ||
      (req.entries ?? []).some(
        (e) =>
          e.source_review_id === req.review_id ||
          e.entry_id === `purchase_${req.review_id}`
      );

    let remainingBefore: number | null = null;
    let remainingAfter: number | null = null;
    let status: PurchaseCheckResponse["status"];

    if (P === null) {
      status = "needs_price_confirmation";
      remainingBefore = B === null ? null : B - E;
    } else if (B === null) {
      status = "budget_not_set";
    } else if (alreadyRecorded) {
      remainingAfter = B - E;
      remainingBefore = B - E + P;
      status =
        remainingAfter > 0
          ? "within_budget"
          : remainingAfter === 0
            ? "at_limit"
            : "over_budget";
    } else {
      remainingBefore = B - E;
      remainingAfter = B - E - P;
      status =
        remainingAfter > 0
          ? "within_budget"
          : remainingAfter === 0
            ? "at_limit"
            : "over_budget";
    }

    let categoryLimit: number | null = null;
    let categorySpent: number | null = null;
    let catBefore: number | null = null;
    let catAfter: number | null = null;
    let catStatus: PurchaseCheckResponse["category_status"] = "category_not_selected";

    if (req.category_id) {
      categorySpent = (req.entries ?? [])
        .filter(
          (e) =>
            e.direction === "outflow" &&
            e.occurred_on.startsWith(`${req.month}-`) &&
            e.category_id === req.category_id
        )
        .reduce((acc, e) => acc + e.amount_vnd, 0);
      const foundLimit = req.budget?.category_limits?.find(
        (c) => c.category_id === req.category_id
      );
      categoryLimit = foundLimit ? foundLimit.limit_vnd : null;
      if (categoryLimit === null) {
        catStatus = "limit_not_set";
      } else if (P === null) {
        catBefore = categoryLimit - categorySpent;
        catStatus = "needs_price_confirmation";
      } else if (alreadyRecorded) {
        catAfter = categoryLimit - categorySpent;
        catBefore = categoryLimit - categorySpent + P;
        catStatus =
          catAfter > 0
            ? "within_limit"
            : catAfter === 0
              ? "at_limit"
              : "over_limit";
      } else {
        catBefore = categoryLimit - categorySpent;
        catAfter = categoryLimit - categorySpent - P;
        catStatus =
          catAfter > 0
            ? "within_limit"
            : catAfter === 0
              ? "at_limit"
              : "over_limit";
      }
    }

    return {
      request_id: `req_pc_${checkCalls.length}`,
      contract_version: "v0.1",
      review_id: req.review_id,
      month: req.month,
      revisions: req.revisions ?? {
        ledger_revision: 1,
        budget_revision: 1,
        product_revision: 1,
      },
      coverage: req.coverage ?? { status: "unknown", tracking_started_on: null },
      already_recorded: alreadyRecorded,
      status,
      currency: "VND",
      total_income_vnd: sum.total_income_vnd,
      total_expense_vnd: E,
      total_budget_vnd: B,
      confirmed_price_vnd: P,
      remaining_before_vnd: remainingBefore,
      remaining_after_vnd: remainingAfter,
      category_id: req.category_id ?? null,
      category_limit_vnd: categoryLimit,
      category_spent_vnd: categorySpent,
      category_remaining_before_vnd: catBefore,
      category_remaining_after_vnd: catAfter,
      category_status: catStatus,
      missing_data: [],
      warnings: [],
      advice: {
        headline:
          status === "over_budget"
            ? "Mua lúc này sẽ vượt tổng ngân sách tháng"
            : status === "at_limit"
              ? "Mua xong vừa chạm trần ngân sách 0 đ"
              : status === "needs_price_confirmation"
                ? "Cần nhập và xác nhận giá thực trả trước khi tính"
                : status === "budget_not_set"
                  ? "Chưa đặt tổng ngân sách tháng"
                  : "Đủ theo số liệu đã ghi",
        recommendation_summary:
          "Gợi ý sinh từ quy tắc ngân sách xác định để hỗ trợ kiểm thử.",
        next_steps: ["Kiểm tra lại mức độ đầy đủ sổ trong tháng."],
        provenance: "deterministic_rules",
      },
      generated_at: "2027-03-20T09:00:00Z",
    };
  };

  const client: ApiClient = {
    async acquireProductUrl() { throw new Error("URL acquisition is not configured in this test stub"); },
    transportKind: "live",
    async getHealth() {
      return {
        status: "ok",
        stage: "mvp",
        contract_version: "v0.1",
        app_env: "test",
        app_version: "0.1.0",
        business_timezone: "Asia/Ho_Chi_Minh",
        capabilities: {
          analyze_live: false,
          simulate_live: true,
          what_if_live: false,
          ai_provider: "gemini",
          ai_configured: false,
          ai_status: "not_configured",
        },
        server_time: "2027-03-20T09:00:00Z",
      };
    },
    async analyze() {
      throw new Error("analyze not used in manual stub");
    },
    async simulate() {
      throw new Error("simulate not used in P0 default shell");
    },
    async whatIf() {
      throw new Error("whatIf not used in P0 default shell");
    },
    async budgetSummary(req) {
      summaryCalls.push(req);
      if (options?.onBudgetSummary) return options.onBudgetSummary(req);
      return computeSummary(req);
    },
    async purchaseCheck(req) {
      checkCalls.push(req);
      if (options?.onPurchaseCheck) return options.onPurchaseCheck(req);
      return computePurchaseCheck(req);
    },
  };

  return { client, summaryCalls, checkCalls };
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.localStorage.removeItem(LEDGER_STORAGE_KEY);
  window.localStorage.removeItem(SAVED_PROFILE_STORAGE_KEY);
  window.localStorage.removeItem("unrelated_app_key");
});

describe("P0 Ledger, Calendar, Budget, Reports & Cân mua end-to-end", () => {
  it("AI enrichment preserves explicitly confirmed product fields", async () => {
    vi.spyOn(envModule, "getRuntimeApiConfig").mockReturnValue({ apiMode: "live", apiBasePath: "/api/v1" });
    const stub = createStatefulBackendStub();
    stub.client.analyze = vi.fn().mockResolvedValue(getMockScenario("scenario_ready_within_reserve").analyze_response);
    vi.spyOn(clientModule, "createApiClient").mockResolvedValue(stub.client);
    render(<App />);
    fireEvent.click(screen.getAllByRole("button", { name: /^Cân mua$/i })[0]);
    fireEvent.click(screen.getByRole("button", { name: /Điền nháp bằng AI/ }));
    fireEvent.change(screen.getByLabelText("Mô tả / tin bán sản phẩm"), { target: { value: "Synthetic product source" } });
    fireEvent.change(screen.getByLabelText(/Tên món định mua/), { target: { value: "User confirmed item" } });
    fireEvent.change(screen.getByLabelText("Giá thực trả (VND)"), { target: { value: "111000" } });
    const confirm = screen.getByLabelText(/Tôi xác nhận đúng số tiền cuối cùng/);
    fireEvent.click(confirm);
    fireEvent.click(screen.getByRole("button", { name: "AI trích xuất nháp" }));
    await screen.findByText(/AI đã phân tích thông tin bổ sung/);
    expect(screen.getByLabelText(/Tên món định mua/)).toHaveProperty("value", "User confirmed item");
    expect(screen.getByLabelText("Giá thực trả (VND)")).toHaveProperty("value", "111000");
    expect(confirm).toHaveProperty("checked", true);
  });

  it("lands directly on Thu/chi without mandatory financial profile/credit wizard and supports full CRUD + Calendar + Reports sync", async () => {
    vi.spyOn(envModule, "getRuntimeApiConfig").mockReturnValue({
      apiMode: "live",
      apiBasePath: "/api/v1",
    });
    const stub = createStatefulBackendStub();
    vi.spyOn(clientModule, "createApiClient").mockResolvedValue(stub.client);

    render(<App />);

    // Default screen is Thu/chi with 5 nav items and NO financial profile/3 credit packages
    expect(screen.getByRole("heading", { name: "Ghi sổ Thu / Chi" })).toBeTruthy();
    expect(screen.queryByText(/Bước 3: Hồ sơ tài chính/i)).toBeNull();
    expect(screen.queryByText(/Tra gop 6 ky/i)).toBeNull();

    // Add 1 outflow (300.000 đ, Học tập) and 1 inflow (8.000.000 đ, Lương)
    fireEvent.change(screen.getByLabelText(/Tiền chi \(VND\)/i), {
      target: { value: "300.000" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Học tập" }));
    fireEvent.change(screen.getByLabelText(/Ghi chú \(tùy chọn\)/i), {
      target: { value: "Sách chuyên ngành" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Lưu khoản chi" }));
    expect(await screen.findByText(/Đã lưu khoản chi 300\.000/i)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Tiền thu" }));
    fireEvent.change(screen.getByLabelText(/Tiền thu \(VND\)/i), {
      target: { value: "8.000.000" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Lưu khoản thu" }));
    expect(await screen.findByText(/Đã lưu khoản thu 8\.000\.000/i)).toBeTruthy();

    // Verify Reports reads exact backend summary totals (I=8.000.000, E=300.000, I-E=7.700.000) without wallet claim
    fireEvent.click(screen.getAllByRole("button", { name: /Báo cáo/i })[0]);
    expect(
      await screen.findByText(/không phải số dư ví hay ngân sách/i, undefined, {
        timeout: 5000,
      })
    ).toBeTruthy();
    expect(screen.getAllByText(/8\.000\.000 ₫/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/300\.000 ₫/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/7\.700\.000 ₫/).length).toBeGreaterThanOrEqual(1);

    // Verify Calendar reflects the same recorded entries
    fireEvent.click(screen.getAllByRole("button", { name: /Lịch/i })[0]);
    expect(
      await screen.findByRole("heading", { name: "Lịch Thu / Chi" })
    ).toBeTruthy();
    expect(screen.getByText("Sách chuyên ngành")).toBeTruthy();

    // Edit & Delete inside Thu/chi updates backend summary
    fireEvent.click(screen.getAllByRole("button", { name: /Thu\/chi/i })[0]);
    fireEvent.click(screen.getByRole("button", { name: "Sửa giao dịch Học tập" }));
    fireEvent.change(screen.getByDisplayValue("300000"), {
      target: { value: "450000" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Lưu sửa" }));
    await waitFor(() => {
      const editedReq = stub.summaryCalls[stub.summaryCalls.length - 1];
      expect(editedReq.entries?.some((e) => e.amount_vnd === 450000)).toBe(true);
    });

    fireEvent.click(screen.getByRole("button", { name: "Xóa giao dịch Học tập" }));
    await waitFor(() => {
      const latestReq = stub.summaryCalls[stub.summaryCalls.length - 1];
      expect(latestReq.entries).toHaveLength(1);
    });
    // Ensure summary polling never loops endlessly after settling
    const countAfterSettle = stub.summaryCalls.length;
    await new Promise((r) => setTimeout(r, 80));
    expect(stub.summaryCalls.length).toBe(countAfterSettle);
  });

  it("distinguishes budget null vs 0, handles 0 vs -1 overshoot, and requires explicit consent to copy previous month budget", async () => {
    vi.spyOn(envModule, "getRuntimeApiConfig").mockReturnValue({
      apiMode: "live",
      apiBasePath: "/api/v1",
    });
    const stub = createStatefulBackendStub();
    vi.spyOn(clientModule, "createApiClient").mockResolvedValue(stub.client);

    render(<App />);

    // Open Ngân sách: starts with budget_not_set (null)
    fireEvent.click(screen.getAllByRole("button", { name: /Ngân sách/i })[0]);
    expect(await screen.findByText("Chưa đặt tổng ngân sách")).toBeTruthy();

    // Set 0 đ explicitly -> renders "Vừa chạm trần 0 đ" when E=0 (distinct from null!)
    const budgetInput = screen.getByLabelText(/Tổng ngân sách chi tháng \(VND\)/i);
    fireEvent.change(budgetInput, { target: { value: "0" } });
    fireEvent.click(screen.getByRole("button", { name: "Lưu tổng ngân sách" }));
    expect(await screen.findByText("Vừa chạm trần 0 đ")).toBeTruthy();

    // Update to 5.000.000 đ, then switch to next month -> MUST NOT auto-copy silently!
    fireEvent.change(budgetInput, { target: { value: "5.000.000" } });
    fireEvent.click(screen.getByRole("button", { name: "Lưu tổng ngân sách" }));
    expect(await screen.findByText(/Còn 5\.000\.000 ₫/i)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Tháng sau" }));
    expect(await screen.findByText("Chưa đặt tổng ngân sách")).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Sao chép ngân sách tháng trước" })
    ).toBeTruthy();

    // Explicit click copies 5.000.000 đ
    fireEvent.click(
      screen.getByRole("button", { name: "Sao chép ngân sách tháng trước" })
    );
    expect(await screen.findByText(/Còn 5\.000\.000 ₫/i)).toBeTruthy();
  });

  it("evaluates Cân mua Golden math manually without AI key, guards unconfirmed price, invalidates stale results, ignores late responses, and records purchase idempotently", async () => {
    vi.spyOn(envModule, "getRuntimeApiConfig").mockReturnValue({
      apiMode: "mock",
      apiBasePath: "/api/v1",
    });

    const today = getTodayVnIso();
    const todayMonth = today.slice(0, 7);
    const { nextState: initial } = { nextState: createEmptyLedgerAppState() };
    void initial;

    // Seed Budget & Ledger in current month matching Golden numbers (B=5M, E=3.2M, L_edu=1M, Ec=300k)
    const goldenCheckRes = getMockScenario("scenario_purchase_check_golden")
      .purchase_check_response!;
    expect(goldenCheckRes.remaining_before_vnd).toBe(1800000);
    expect(goldenCheckRes.remaining_after_vnd).toBe(900000);
    expect(goldenCheckRes.category_remaining_after_vnd).toBe(-200000);

    let resolveLateCheck!: (val: PurchaseCheckResponse) => void;
    let slowCheckMode = false;
    const stub = createStatefulBackendStub({
      onPurchaseCheck: (req) => {
        if (slowCheckMode) {
          return new Promise<PurchaseCheckResponse>((resolve) => {
            resolveLateCheck = resolve;
          });
        }
        // Compute normally via a helper call without recursion
        const fallbackStub = createStatefulBackendStub();
        return fallbackStub.client.purchaseCheck(req);
      },
    });
    vi.spyOn(clientModule, "createApiClient").mockResolvedValue(stub.client);

    render(<App />);

    // Add E = 3.200.000 (2.900.000 Ăn uống + 300.000 Học tập)
    fireEvent.change(screen.getByLabelText(/Tiền chi \(VND\)/i), {
      target: { value: "2.900.000" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Lưu khoản chi" }));

    fireEvent.change(screen.getByLabelText(/Tiền chi \(VND\)/i), {
      target: { value: "300.000" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Học tập" }));
    fireEvent.click(screen.getByRole("button", { name: "Lưu khoản chi" }));

    // Set Budget B = 5.000.000, L_edu = 1.000.000
    fireEvent.click(screen.getAllByRole("button", { name: /Ngân sách/i })[0]);
    fireEvent.change(
      await screen.findByLabelText(/Tổng ngân sách chi tháng \(VND\)/i),
      { target: { value: "5.000.000" } }
    );
    fireEvent.click(screen.getByRole("button", { name: "Lưu tổng ngân sách" }));

    fireEvent.change(screen.getByLabelText(/Hạn mức danh mục Học tập/i), {
      target: { value: "1.000.000" },
    });
    const saveCatBtns = screen.getAllByRole("button", { name: "Lưu" });
    // EXPENSE_CATEGORIES index 4 is "Học tập"
    fireEvent.click(saveCatBtns[4]);

    // Go to Cân mua
    fireEvent.click(screen.getAllByRole("button", { name: /Cân mua/i })[0]);
    fireEvent.change(await screen.findByLabelText(/Tên món định mua/i), {
      target: { value: "Khóa học tiếng Anh giao tiếp" },
    });
    fireEvent.change(screen.getByLabelText(/Giá thực trả \(VND\)/i), {
      target: { value: "900.000" },
    });
    fireEvent.change(screen.getByLabelText(/Danh mục dự kiến/i), {
      target: { value: "education" },
    });

    // 1) Before confirming price -> backend evaluates needs_price_confirmation
    fireEvent.click(screen.getByRole("button", { name: "Kiểm tra Cân mua" }));
    expect(await screen.findByText("Cần xác nhận giá")).toBeTruthy();

    // 2) Confirm price & evaluate -> matches exact Golden arithmetic!
    fireEvent.click(
      screen.getByLabelText(/Tôi xác nhận đúng số tiền cuối cùng cần trả/i)
    );
    fireEvent.click(screen.getByRole("button", { name: "Kiểm tra Cân mua" }));

    expect(await screen.findByText("Đủ theo số liệu đã ghi")).toBeTruthy();
    expect(screen.getAllByText(/1\.800\.000 ₫/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/900\.000 ₫/).length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText(/Vượt hạn mức danh mục/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/-200\.000 ₫/).length).toBeGreaterThanOrEqual(1);

    // 3) Late response guard: trigger slow check, edit price while in-flight -> late response discarded & stale banner shown
    slowCheckMode = true;
    fireEvent.click(screen.getByRole("button", { name: "Kiểm tra Cân mua" }));
    await waitFor(() => {
      expect(typeof resolveLateCheck).toBe("function");
    });
    fireEvent.change(screen.getByLabelText(/Giá thực trả \(VND\)/i), {
      target: { value: "1.200.000" },
    });
    resolveLateCheck({
      ...goldenCheckRes,
      month: todayMonth,
      advice: {
        ...goldenCheckRes.advice,
        headline: "STALE_LATE_HEADLINE_MUST_NOT_APPEAR",
      },
    });
    await Promise.resolve();
    expect(
      screen.queryByText("STALE_LATE_HEADLINE_MUST_NOT_APPEAR")
    ).toBeNull();
    expect(
      screen.getByText(/Kết quả Cân mua trước đó đã cũ/i)
    ).toBeTruthy();

    // Re-confirm & recalculate cleanly
    slowCheckMode = false;
    fireEvent.change(screen.getByLabelText(/Giá thực trả \(VND\)/i), {
      target: { value: "900.000" },
    });
    fireEvent.click(
      screen.getByLabelText(/Tôi xác nhận đúng số tiền cuối cùng cần trả/i)
    );
    fireEvent.click(screen.getByRole("button", { name: "Kiểm tra Cân mua" }));
    expect(await screen.findByText("Đủ theo số liệu đã ghi")).toBeTruthy();

    // 4) Explicitly record purchase via "Đã mua — ghi khoản chi" -> prefilled box -> confirm -> writes once & disables re-recording
    fireEvent.click(
      screen.getByRole("button", { name: "Đã mua — ghi khoản chi" })
    );
    expect(
      screen.getByText(/Xác nhận ghi khoản chi thật vào sổ Thu\/chi/i)
    ).toBeTruthy();
    fireEvent.click(
      screen.getByRole("button", { name: "Xác nhận lưu khoản chi" })
    );

    expect(
      await screen.findByText(/Đã ghi khoản chi 900\.000 ₫ \(Học tập\)/i)
    ).toBeTruthy();

    const recordedDisabledBtn = (await screen.findByRole("button", {
      name: /Đã ghi khoản chi cho món này/i,
    })) as HTMLButtonElement;
    expect(recordedDisabledBtn.disabled).toBe(true);
    expect(screen.queryByText(/Kết quả Cân mua trước đó đã cũ/i)).toBeNull();

    const latestSumReq = stub.summaryCalls[stub.summaryCalls.length - 1];
    expect(latestSumReq.entries).toHaveLength(3);
    expect(
      (latestSumReq.entries ?? []).filter((e) => e.source_review_id).length
    ).toBe(1);

    // Clicking "Để sau" on a new review leaves E untouched (staying 3 entries)
    fireEvent.click(screen.getByRole("button", { name: /\+ Xét món mới/i }));
    fireEvent.change(screen.getByLabelText(/Tên món định mua/i), {
      target: { value: "Tai nghe" },
    });
    fireEvent.change(screen.getByLabelText(/Giá thực trả \(VND\)/i), {
      target: { value: "500.000" },
    });
    fireEvent.click(
      screen.getByLabelText(/Tôi xác nhận đúng số tiền cuối cùng cần trả/i)
    );
    fireEvent.click(screen.getByRole("button", { name: "Kiểm tra Cân mua" }));
    await screen.findByText("Để sau");
    fireEvent.click(screen.getByRole("button", { name: "Để sau" }));

    expect(await screen.findByRole("heading", { name: "Ghi sổ Thu / Chi" })).toBeTruthy();
    const afterDismissReq = stub.summaryCalls[stub.summaryCalls.length - 1];
    expect(afterDismissReq.entries).toHaveLength(3);
  });

  it("enforces idempotency, opt-in privacy sanitization, cross-tab storage invalidation & selective legacy migration", async () => {
    // 1. Atomic/idempotent purchase recording
    const emptyState = createEmptyLedgerAppState();
    const first = recordPurchaseAtomically(emptyState, {
      reviewId: "rev_atomic_1",
      productName: "Bàn phím cơ",
      amountVnd: 1500000,
      occurredOn: "2027-03-18",
      categoryId: "living",
    });
    expect(first.alreadyRecorded).toBe(false);
    expect(first.nextState.entries).toHaveLength(1);

    const second = recordPurchaseAtomically(first.nextState, {
      reviewId: "rev_atomic_1",
      productName: "Bàn phím cơ",
      amountVnd: 1500000,
      occurredOn: "2027-03-18",
      categoryId: "living",
    });
    expect(second.alreadyRecorded).toBe(true);
    expect(second.nextState.entries).toHaveLength(1);

    // 2. Sanitizer strips base64 / API keys & corrupt JSON safely returns null
    const clean = sanitizeLedgerAppState({
      ...first.nextState,
      injectedImages: [{ data_base64: "SECRET_BASE64" }],
      GEMINI_API_KEY: "SECRET_KEY",
    });
    expect(clean).not.toBeNull();
    expect(JSON.stringify(clean)).not.toContain("SECRET_BASE64");
    expect(JSON.stringify(clean)).not.toContain("SECRET_KEY");

    window.localStorage.setItem(LEDGER_STORAGE_KEY, "{broken-json");
    expect(loadSavedLedgerEnvelope()).toBeNull();

    // 3. Selective delete preserves unrelated keys & old saved profile key
    window.localStorage.setItem("unrelated_app_key", "stay-safe");
    window.localStorage.setItem(
      SAVED_PROFILE_STORAGE_KEY,
      JSON.stringify({
        schemaVersion: 1,
        savedAt: "2026-11-29T10:00:00Z",
        step3Draft: {
          asOfDate: "2027-03-01",
          initialBalanceText: "15.000.000",
          reserveFloorText: "5.000.000",
          incomeStartDate: "2027-03-05",
          recurringIncomeText: "20.000.000",
          recurringExpenseLabel: "Tiền nhà",
          recurringExpenseAmountText: "4.000.000",
          recurringExpenseDay: 10,
          debtPaydayText: "15",
          debtAmountText: "0",
          oneOffEvents: [
            {
              event_id: "ev_legacy_1",
              label: "Tiền bảo trì cũ",
              direction: "outflow",
              amountText: "450.000",
              eventDate: "2027-03-08",
            },
          ],
          paymentTerms: {},
        },
      })
    );

    const candidates = extractLegacyProfileMigrationCandidates([]);
    expect(candidates).toHaveLength(1);
    expect(candidates[0].label).toBe("Tiền bảo trì cũ");
    // Does NOT import initialBalance or recurring income/rent!
    expect(candidates[0].amountVnd).toBe(450000);

    saveLedgerEnvelope(first.nextState);
    removeSavedLedgerEnvelope();
    expect(window.localStorage.getItem(LEDGER_STORAGE_KEY)).toBeNull();
    expect(window.localStorage.getItem(SAVED_PROFILE_STORAGE_KEY)).not.toBeNull();
    expect(window.localStorage.getItem("unrelated_app_key")).toBe("stay-safe");

    // 4. QuotaExceededError handled cleanly
    const origSetItem = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (
      this: Storage,
      k: string,
      v: string
    ) {
      if (k === LEDGER_STORAGE_KEY) {
        throw new DOMException("QuotaExceededError", "QuotaExceededError");
      }
      return origSetItem.call(this, k, v);
    });
    const quotaRes = saveLedgerEnvelope(first.nextState);
    expect(quotaRes.ok).toBe(false);
    vi.restoreAllMocks();

    // 5. Cross-tab storage sync invalidates stale Cân mua result in UI
    vi.spyOn(envModule, "getRuntimeApiConfig").mockReturnValue({
      apiMode: "live",
      apiBasePath: "/api/v1",
    });
    const stub = createStatefulBackendStub();
    vi.spyOn(clientModule, "createApiClient").mockResolvedValue(stub.client);

    render(<App />);
    fireEvent.click(screen.getAllByRole("button", { name: /Cân mua/i })[0]);
    fireEvent.change(await screen.findByLabelText(/Tên món định mua/i), {
      target: { value: "Chuột không dây" },
    });
    fireEvent.change(screen.getByLabelText(/Giá thực trả \(VND\)/i), {
      target: { value: "400.000" },
    });
    fireEvent.click(
      screen.getByLabelText(/Tôi xác nhận đúng số tiền cuối cùng cần trả/i)
    );
    fireEvent.click(screen.getByRole("button", { name: "Kiểm tra Cân mua" }));
    await screen.findByText("Chưa đặt tổng ngân sách tháng");

    // External tab updates ledger via StorageEvent -> active Cân mua must become stale!
    const updatedOtherTab = {
      ...createEmptyLedgerAppState(),
      revisions: { ledger_revision: 9, budget_revision: 2, product_revision: 1 },
    };
    window.localStorage.setItem(LEDGER_STORAGE_KEY, JSON.stringify(updatedOtherTab));
    fireEvent(
      window,
      new StorageEvent("storage", {
        key: LEDGER_STORAGE_KEY,
        newValue: JSON.stringify(updatedOtherTab),
      })
    );
    expect(
      await screen.findByText(/Kết quả Cân mua trước đó đã cũ/i)
    ).toBeTruthy();
  });

  it("displays structured AI evidence (Bình luận / Đánh giá), needs assessment, and shop follow-up questions on PurchaseCheckTab", async () => {
    vi.spyOn(envModule, "getRuntimeApiConfig").mockReturnValue({
      apiMode: "live",
      apiBasePath: "/api/v1",
    });
    const stub = createStatefulBackendStub();
    stub.client.analyze = vi.fn().mockResolvedValue({
      request_id: "req_ai_reviews_test",
      contract_version: "v0.1",
      input_revision: 1,
      status: "needs_confirmation",
      prompt_version: "analyze.v0.1",
      model_id: "gemini-test",
      sources: [{ source_id: "src_text_1", source_type: "text", label: "Mo ta" }],
      extracted_product: {
        product_name: "Tai nghe chống ồn X1",
        variant: "Bản 2026",
        category: "electronics",
        listed_price_vnd: 950000,
        shipping_fee_vnd: 0,
        discount_vnd: 50000,
        estimated_total_price_vnd: 900000,
        seller_name: "Shop Official",
        warranty_summary: "12 tháng",
        condition: "new",
        currency: "VND",
        field_evidence: {},
      },
      evidence_items: [
        {
          claim_id: "c_review_1",
          topic: "reviews_or_feedback",
          statement: "Nhiều người mua khen pin 30h nhưng chê micro ngoài trời hơi nhỏ.",
          provenance: "observed",
          evidence_refs: [{ source_id: "src_text_1", provenance: "observed" }],
        },
        {
          claim_id: "c_warranty_1",
          topic: "warranty",
          statement: "Bảo hành chính hãng 12 tháng đổi mới trong 15 ngày.",
          provenance: "observed",
          evidence_refs: [{ source_id: "src_text_1", provenance: "observed" }],
        },
      ],
      needs_assessment: {
        fit_summary: "Phù hợp để học tập hằng ngày, cần cân nhắc micro nếu hay gọi ngoài đường.",
        reasons: ["Tần suất dùng cao", "Chưa có tai nghe thay thế"],
        missing_context: ["Chưa rõ có cần họp trực tuyến ngoài trời nhiều không"],
        provenance: "observed",
      },
      follow_up_questions: [
        {
          question_id: "q_mic_1",
          prompt: "Shop có hỗ trợ đổi trả nếu mic thu kém trong phòng ồn không?",
          why_it_matters: "Tránh mua về không đáp ứng nhu cầu học online",
          field_key: "seller_policy",
          choices: ["Có", "Không"],
        },
      ],
      missing_information: ["Chưa rõ phí vận chuyển liên tỉnh"],
      warnings: ["Cần kiểm tra chính sách đổi trả phụ kiện"],
      generated_at: "2027-03-20T09:00:00Z",
    });
    vi.spyOn(clientModule, "createApiClient").mockResolvedValue(stub.client);

    render(<App />);
    fireEvent.click(screen.getAllByRole("button", { name: /^Cân mua$/i })[0]);
    fireEvent.click(screen.getByRole("button", { name: /Điền nháp bằng AI/ }));
    fireEvent.change(screen.getByLabelText("Mô tả / tin bán sản phẩm"), {
      target: { value: "Tai nghe X1 900k - comment pin trau nhung mic hoi nho" },
    });
    fireEvent.click(screen.getByRole("button", { name: "AI trích xuất nháp" }));

    expect(await screen.findByText("Đánh giá mức độ phù hợp nhu cầu")).toBeTruthy();
    expect(screen.getByText(/Phù hợp để học tập hằng ngày/i)).toBeTruthy();
    expect(screen.getByText("Bình luận / Đánh giá")).toBeTruthy();
    expect(screen.getByText(/pin 30h nhưng chê micro ngoài trời hơi nhỏ/i)).toBeTruthy();
    expect(screen.getByText("Câu hỏi nên kiểm tra / hỏi lại shop")).toBeTruthy();
    expect(screen.getByText(/Shop có hỗ trợ đổi trả nếu mic thu kém/i)).toBeTruthy();
  });
});
