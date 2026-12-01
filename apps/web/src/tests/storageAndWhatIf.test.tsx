import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LegacyPurchaseWizard } from "../features/purchase/LegacyPurchaseWizard";
import * as clientModule from "../api/client";
import { createMockClient } from "../api/mockClient";
import * as envModule from "../env";
import { getMockScenario } from "../fixtures/scenarios";
import { createDefaultStep3Draft } from "../features/purchase/draftDefaults";
import {
  loadSavedFinanceProfile,
  removeSavedFinanceProfile,
  SAVED_PROFILE_STORAGE_KEY,
  saveFinanceProfile,
  sanitizeStep3DraftForStorage,
} from "../lib/storage";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.localStorage.removeItem(SAVED_PROFILE_STORAGE_KEY);
  window.localStorage.removeItem("unrelated_app_key");
});

describe("Opt-in localStorage persistence, privacy sanitization & Step 4 What-If revert", () => {
  it("sanitizes stored Step3Draft to exclude images/base64/keys and deletes selectively", () => {
    window.localStorage.setItem("unrelated_app_key", "must-stay");

    const baseDraft = createDefaultStep3Draft();
    baseDraft.initialBalanceText = "18.500.000";
    baseDraft.reserveFloorText = "6.000.000";

    const poisonedInput = {
      ...baseDraft,
      images: [{ data_base64: "SECRET_BASE64" }],
      GEMINI_API_KEY: "should-never-persist",
    };

    const sanitized = sanitizeStep3DraftForStorage(poisonedInput);
    expect(sanitized).not.toBeNull();
    expect(JSON.stringify(sanitized)).not.toContain("SECRET_BASE64");
    expect(JSON.stringify(sanitized)).not.toContain("GEMINI_API_KEY");

    const envelope = saveFinanceProfile(sanitized!);
    expect(envelope).not.toBeNull();
    expect(loadSavedFinanceProfile()?.step3Draft.initialBalanceText).toBe("18.500.000");

    // Corrupted JSON never crashes load
    window.localStorage.setItem(SAVED_PROFILE_STORAGE_KEY, "{not-valid-json");
    expect(loadSavedFinanceProfile()).toBeNull();

    // Selective delete leaves unrelated keys intact
    saveFinanceProfile(sanitized!);
    removeSavedFinanceProfile();
    expect(window.localStorage.getItem(SAVED_PROFILE_STORAGE_KEY)).toBeNull();
    expect(window.localStorage.getItem("unrelated_app_key")).toBe("must-stay");
  });

  it("keeps localStorage empty by default, persists Step3Draft only on opt-in, reloads prefilled, and deletes selectively", async () => {
    vi.spyOn(envModule, "getRuntimeApiConfig").mockReturnValue({
      apiMode: "mock",
      apiBasePath: "/api/v1",
    });

    const baseClient = createMockClient("scenario_ready_within_reserve");
    vi.spyOn(clientModule, "createApiClient").mockResolvedValue(baseClient);

    const firstRender = render(<LegacyPurchaseWizard />);
    window.localStorage.setItem("unrelated_app_key", "preserve-me");

    // Reach Step 3 quickly via preset
    fireEvent.click(await screen.findByRole("button", { name: "Nạp ca mẫu" }));
    await screen.findByText(/Đã nạp đồng bộ dữ liệu đầu vào/i);
    fireEvent.click(screen.getByRole("button", { name: "Phân tích sản phẩm" }));
    await screen.findByText("Bước 2: Xem bản nháp & Xác nhận thông tin sản phẩm");
    fireEvent.click(screen.getByRole("checkbox", { name: /Tôi xác nhận tên/i }));
    fireEvent.click(
      screen.getByRole("button", { name: /Tiếp tục sang Nhập tài chính/i })
    );
    await screen.findByText("Bước 3: Hồ sơ tài chính & Điều khoản thanh toán");

    // Default: opt-in is OFF -> nothing saved even after editing
    const optInCheckbox = screen.getByRole("checkbox", {
      name: /Lưu hồ sơ tài chính trên trình duyệt này/i,
    }) as HTMLInputElement;
    expect(optInCheckbox.checked).toBe(false);
    const balanceInput = screen.getByLabelText(/Số dư ban đầu/i) as HTMLInputElement;
    fireEvent.change(balanceInput, { target: { value: "21.000.000" } });
    expect(window.localStorage.getItem(SAVED_PROFILE_STORAGE_KEY)).toBeNull();

    // Opt-in ON -> writes Step3Draft only (no images/keys)
    fireEvent.click(optInCheckbox);
    expect(optInCheckbox.checked).toBe(true);
    const rawSaved = window.localStorage.getItem(SAVED_PROFILE_STORAGE_KEY);
    expect(rawSaved).toBeTruthy();
    expect(rawSaved).toContain("21.000.000");
    expect(rawSaved).not.toContain("data_base64");
    expect(rawSaved).not.toContain("GEMINI_API_KEY");

    firstRender.unmount();

    // Remount fresh App: Step 3 preloads 21.000.000 once user navigates to Step 3
    render(<LegacyPurchaseWizard />);
    const readyScenario = getMockScenario("scenario_ready_within_reserve");
    if (!readyScenario.analyze_response) {
      throw new Error("Expected analyze_response fixture");
    }
    const mockAnalysis = readyScenario.analyze_response;
    vi.spyOn(clientModule, "createApiClient").mockResolvedValue({
      ...baseClient,
      analyze: async () => mockAnalysis,
    });

    fireEvent.change(
      await screen.findByLabelText(/Mô tả \/ thông số \/ giá sản phẩm/i),
      { target: { value: "San pham test" } }
    );
    fireEvent.click(screen.getByRole("button", { name: "Phân tích sản phẩm" }));
    await screen.findByText("Bước 2: Xem bản nháp & Xác nhận thông tin sản phẩm");
    fireEvent.click(screen.getByRole("checkbox", { name: /Tôi xác nhận tên/i }));
    fireEvent.click(
      screen.getByRole("button", { name: /Tiếp tục sang Nhập tài chính/i })
    );
    await screen.findByText("Bước 3: Hồ sơ tài chính & Điều khoản thanh toán");

    expect(
      (screen.getByLabelText(/Số dư ban đầu/i) as HTMLInputElement).value
    ).toBe("21.000.000");

    // Selective delete removes SAVED_PROFILE_STORAGE_KEY without touching unrelated keys
    fireEvent.click(screen.getByRole("button", { name: "Xóa hồ sơ đã lưu" }));
    expect(window.localStorage.getItem(SAVED_PROFILE_STORAGE_KEY)).toBeNull();
    expect(window.localStorage.getItem("unrelated_app_key")).toBe("preserve-me");
  });

  it("supports Step 4 quick manual What-If edits, stale hiding, one-off expense, and baseline revert", async () => {
    vi.spyOn(envModule, "getRuntimeApiConfig").mockReturnValue({
      apiMode: "mock",
      apiBasePath: "/api/v1",
    });

    render(<LegacyPurchaseWizard />);

    fireEvent.click(await screen.findByRole("button", { name: "Nạp ca mẫu" }));
    await screen.findByText(/Đã nạp đồng bộ dữ liệu đầu vào/i);
    fireEvent.click(screen.getByRole("button", { name: "Phân tích sản phẩm" }));
    await screen.findByText("Bước 2: Xem bản nháp & Xác nhận thông tin sản phẩm");
    fireEvent.click(screen.getByRole("checkbox", { name: /Tôi xác nhận tên/i }));
    fireEvent.click(
      screen.getByRole("button", { name: /Tiếp tục sang Nhập tài chính/i })
    );
    await screen.findByText("Bước 3: Hồ sơ tài chính & Điều khoản thanh toán");
    fireEvent.click(screen.getByRole("button", { name: "Mô phỏng 5 phương án" }));
    await screen.findByText("Bước 4: Báo cáo cân nhắc (Nhu cầu · Bằng chứng · Dòng tiền)");

    // CashflowChart is integrated into Step 4
    expect(
      screen.getByText("Số dư cuối tháng theo năm phương án (VND)")
    ).toBeTruthy();

    const whatIfPriceInput = screen.getByLabelText(
      /Giá thực trả What-if/i
    ) as HTMLInputElement;
    const originalPrice = whatIfPriceInput.value;

    // Edit price on Step 4 What-if -> triggers stale banner & hides stale table/chart
    fireEvent.change(whatIfPriceInput, { target: { value: "15.000.000" } });
    expect(
      screen.getByText(/Kết quả trước đây đã hết hiệu lực \(stale\)/i)
    ).toBeTruthy();
    expect(screen.getByText("Đang thử biến thể What-if")).toBeTruthy();
    expect(screen.queryByText("Tra gop 6 ky")).toBeNull();

    // Add a one-off expense inside Step 4 What-if
    fireEvent.change(screen.getByLabelText("Tên khoản chi đột xuất What-if"), {
      target: { value: "Sửa xe đột xuất" },
    });
    fireEvent.change(
      screen.getByLabelText("Số tiền khoản chi đột xuất What-if (VND)"),
      { target: { value: "750.000" } }
    );
    fireEvent.click(screen.getByRole("button", { name: /Thêm khoản chi/i }));
    expect(screen.getByText(/Sửa xe đột xuất/)).toBeTruthy();

    // Revert back to baseline -> restores original price, table, chart, and removes What-if edits
    const revertButtons = screen.getAllByRole("button", {
      name: /Hoàn tác về hồ sơ gốc/i,
    });
    fireEvent.click(revertButtons[0]);

    await waitFor(() => {
      expect(
        screen.queryByText(/Kết quả trước đây đã hết hiệu lực \(stale\)/i)
      ).toBeNull();
    });
    expect(
      (screen.getByLabelText(/Giá thực trả What-if/i) as HTMLInputElement).value
    ).toBe(originalPrice);
    expect(screen.queryByText(/Sửa xe đột xuất/)).toBeNull();
    expect(screen.getByText("Tra gop 6 ky")).toBeTruthy();
    expect(
      screen.getByText("Số dư cuối tháng theo năm phương án (VND)")
    ).toBeTruthy();
  });
});
