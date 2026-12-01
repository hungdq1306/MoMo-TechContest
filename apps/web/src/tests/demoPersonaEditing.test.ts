import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as clientModule from "../api/client";
import type { ApiClient, PurchaseCheckRequest } from "../api/types";
import * as envModule from "../env";
import { useCanMuaApp } from "../features/budget/useCanMuaApp";
import { getCurrentMonthVnIso } from "../lib/dates";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

function setup() {
  vi.spyOn(envModule, "getRuntimeApiConfig").mockReturnValue({ apiMode: "live", apiBasePath: "/api/v1" });
  const purchaseCalls: PurchaseCheckRequest[] = [];
  const never = () => new Promise<never>(() => undefined);
  const client = {
    transportKind: "live",
    getHealth: never,
    analyze: never,
    acquireProductUrl: never,
    simulate: never,
    budgetSummary: never,
    whatIf: never,
    purchaseCheck: (payload: PurchaseCheckRequest) => {
      purchaseCalls.push(payload);
      return never();
    },
  } as unknown as ApiClient;
  vi.spyOn(clientModule, "createApiClient").mockResolvedValue(client);
  const hook = renderHook(() => useCanMuaApp());
  return { hook, purchaseCalls };
}

const month = getCurrentMonthVnIso();
const day = (d: number) => `${month}-${String(d).padStart(2, "0")}`;

describe("Sửa hồ sơ mẫu", () => {
  it("thêm/xóa khoản cập nhật tiền đang có và giữ nguyên khi tua ngày", async () => {
    const { hook } = setup();
    act(() => hook.result.current.loadDemoPersona("nam_ky_su"));
    await waitFor(() => expect(hook.result.current.purchaseDraft.cashOnHandText).toBe("14.400.000"));
    expect(hook.result.current.todayVn).toBe(day(3)); // khoản mới mặc định rơi vào ngày giả lập

    // Thêm khoản chi 1.000.000 ngày 2 -> tiền đang có giảm theo.
    act(() => {
      hook.result.current.addLedgerEntry({
        direction: "outflow", amountVnd: 1_000_000, occurredOn: day(2), categoryId: "food", note: "Sửa thử",
      });
    });
    await waitFor(() => expect(hook.result.current.purchaseDraft.cashOnHandText).toBe("13.400.000"));

    // Tua tới ngày 27 rồi về ngày 3: khoản vừa thêm vẫn còn, các khoản sau ngày 3 ẩn rồi hiện lại đúng.
    act(() => hook.result.current.changeSimulatedDate(day(27)));
    await waitFor(() => expect(hook.result.current.purchaseDraft.cashOnHandText).toBe("5.300.000"));
    expect(hook.result.current.ledgerState.entries.some((e) => e.note === "Sửa thử")).toBe(true);

    act(() => hook.result.current.changeSimulatedDate(day(3)));
    await waitFor(() => expect(hook.result.current.purchaseDraft.cashOnHandText).toBe("13.400.000"));
    const thisMonth = hook.result.current.ledgerState.entries.filter((e) => e.occurred_on.startsWith(month));
    expect(thisMonth.every((e) => e.occurred_on <= day(3))).toBe(true);

    // Xóa khoản đã thêm -> tiền quay lại như gốc.
    const added = hook.result.current.ledgerState.entries.find((e) => e.note === "Sửa thử")!;
    act(() => hook.result.current.deleteLedgerEntry(added.entry_id));
    await waitFor(() => expect(hook.result.current.purchaseDraft.cashOnHandText).toBe("14.400.000"));
  });

  it("sửa tay tiền đang có = đổi tiền đầu tháng, giữ khi tua ngày; khôi phục bỏ mọi chỉnh sửa", async () => {
    const { hook } = setup();
    act(() => hook.result.current.loadDemoPersona("nam_ky_su"));
    await waitFor(() => expect(hook.result.current.purchaseDraft.cashOnHandText).toBe("14.400.000"));

    act(() => hook.result.current.updatePurchaseDraft((p) => ({ ...p, cashOnHandText: "16.400.000" })));
    act(() => hook.result.current.changeSimulatedDate(day(27)));
    await waitFor(() => expect(hook.result.current.purchaseDraft.cashOnHandText).toBe("8.300.000")); // 6,3tr + 2tr

    act(() => hook.result.current.resetDemoPersona());
    await waitFor(() => expect(hook.result.current.purchaseDraft.cashOnHandText).toBe("14.400.000"));
    expect(hook.result.current.purchaseDraft.simulatedAsOf).toBe(day(3));
  });

  it("sửa ngân sách được giữ khi tua ngày; Cân mua chỉ gửi khoản tới ngày giả lập", async () => {
    const { hook, purchaseCalls } = setup();
    act(() => hook.result.current.loadDemoPersona("lan_van_phong"));
    await waitFor(() => expect(hook.result.current.currentBudget?.total_limit_vnd).toBe(8_000_000));
    act(() => hook.result.current.setMonthTotalBudget(month, 9_500_000));
    act(() => hook.result.current.changeSimulatedDate(day(10)));
    await waitFor(() => expect(hook.result.current.purchaseDraft.simulatedAsOf).toBe(day(10)));
    expect(hook.result.current.currentBudget?.total_limit_vnd).toBe(9_500_000);

    await waitFor(() => expect(purchaseCalls.length).toBeGreaterThan(0)); // tự kiểm tra lại sau khi đổi ngày
    const req = purchaseCalls[purchaseCalls.length - 1];
    expect(req.timing?.as_of_date).toBe(day(10));
    expect((req.entries ?? []).filter((e) => e.occurred_on.startsWith(month)).every((e) => e.occurred_on <= day(10))).toBe(true);
  });

  it("thoát hồ sơ mẫu không ghi gì vào bộ nhớ trình duyệt", async () => {
    const { hook } = setup();
    act(() => hook.result.current.loadDemoPersona("minh_sinh_vien"));
    act(() => {
      hook.result.current.addLedgerEntry({
        direction: "outflow", amountVnd: 50_000, occurredOn: day(5), categoryId: "food",
      });
    });
    act(() => hook.result.current.exitDemoPersona());
    await waitFor(() => expect(hook.result.current.demoPersona).toBeNull());
    expect(hook.result.current.ledgerState.entries).toHaveLength(0);
    expect(localStorage.getItem("can_mua_ledger_v1")).toBeNull();
  });
});

describe("Trả góp trong Cân mua", () => {
  it("hồ sơ Linh gửi trả góp 3/6/12 tháng, phí 0%, thu nhập ổn định 6 tháng", async () => {
    const { hook, purchaseCalls } = setup();
    act(() => hook.result.current.loadDemoPersona("linh_hop_dong"));
    await waitFor(() => expect(hook.result.current.purchaseDraft.installmentEnabled).toBe(true));
    expect(hook.result.current.purchaseDraft.feeRateText).toBe("0");
    act(() => {
      void hook.result.current.submitPurchaseCheck();
    });
    await waitFor(() => expect(purchaseCalls.length).toBeGreaterThan(0));
    expect(purchaseCalls[purchaseCalls.length - 1].installment).toEqual({
      terms_months: [3, 6, 12],
      down_payment_vnd: 8_000_000,
      monthly_fee_rate_bps: 0,
      monthly_income_vnd: null,
      income_stable_months: 6,
    });
  });

  it("phí trống là chưa biết (không coi là 0%), '1,5' đổi thành 150 bps, phí sai báo lỗi", async () => {
    const { parsePercentToBps } = await import("../features/budget/useCanMuaApp");
    expect(parsePercentToBps("")).toBeNull();
    expect(parsePercentToBps("1,5")).toBe(150);
    expect(parsePercentToBps("3")).toBe(300);
    expect(Number.isNaN(parsePercentToBps("abc") as number)).toBe(true);

    const { hook, purchaseCalls } = setup();
    act(() => hook.result.current.loadDemoPersona("linh_hop_dong"));
    await waitFor(() => expect(hook.result.current.purchaseDraft.installmentEnabled).toBe(true));
    act(() => hook.result.current.updatePurchaseDraft((p) => ({ ...p, feeRateText: "" })));
    act(() => {
      void hook.result.current.submitPurchaseCheck();
    });
    await waitFor(() => expect(purchaseCalls.length).toBeGreaterThan(0));
    expect(purchaseCalls[purchaseCalls.length - 1].installment?.monthly_fee_rate_bps).toBeNull();

    act(() => hook.result.current.updatePurchaseDraft((p) => ({ ...p, feeRateText: "50" })));
    const before = purchaseCalls.length;
    await act(async () => {
      await hook.result.current.submitPurchaseCheck();
    });
    expect(hook.result.current.purchaseFieldErrors.feeRateText).toBeTruthy();
    expect(purchaseCalls.length).toBe(before);
  });
});
