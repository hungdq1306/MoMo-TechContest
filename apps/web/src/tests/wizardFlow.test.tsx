import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LegacyPurchaseWizard } from "../features/purchase/LegacyPurchaseWizard";
import * as clientModule from "../api/client";
import { createMockClient } from "../api/mockClient";
import * as envModule from "../env";
import { getMockScenario } from "../fixtures/scenarios";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("4-step purchase wizard flow, stale invalidation & late response protection", () => {
  it("completes the 4-step mock flow, invalidates stale report on edit, and ignores late responses", async () => {
    vi.spyOn(envModule, "getRuntimeApiConfig").mockReturnValue({
      apiMode: "mock",
      apiBasePath: "/api/v1",
    });

    render(<LegacyPurchaseWizard />);

    // Step 1: Load preset scenario_ready_within_reserve
    const loadBtn = await screen.findByRole("button", { name: "Nạp ca mẫu" });
    fireEvent.click(loadBtn);

    await waitFor(() => {
      const textarea = screen.getByLabelText(/Mô tả \/ thông số \/ giá sản phẩm/i) as HTMLTextAreaElement;
      expect(textarea.value).toContain("May tinh bang Hoc Tap M1");
    });

    // Submit Analyze -> lands on Step 2
    fireEvent.click(screen.getByRole("button", { name: "Phân tích sản phẩm" }));
    await screen.findByText("Bước 2: Xem bản nháp & Xác nhận thông tin sản phẩm");

    // Cannot proceed before ticking confirmation checkbox
    fireEvent.click(
      screen.getByRole("button", { name: /Tiếp tục sang Nhập tài chính/i })
    );
    expect(
      screen.getByText(/Hãy kiểm tra và tích xác nhận giá thực trả/i)
    ).toBeTruthy();

    // Tick confirmation & continue to Step 3
    fireEvent.click(screen.getByRole("checkbox", { name: /Tôi xác nhận tên/i }));
    fireEvent.click(
      screen.getByRole("button", { name: /Tiếp tục sang Nhập tài chính/i })
    );
    await screen.findByText("Bước 3: Hồ sơ tài chính & Điều khoản thanh toán");

    // Submit Simulate -> lands on Step 4 with 5 plans & pay_later_1 due date
    fireEvent.click(screen.getByRole("button", { name: "Mô phỏng 5 phương án" }));
    await screen.findByText("Bước 4: Báo cáo cân nhắc (Nhu cầu · Bằng chứng · Dòng tiền)");

    expect(screen.getByText("Khong mua")).toBeTruthy();
    expect(screen.getByText("Tra thang ngay")).toBeTruthy();
    expect(screen.getByText("Tra sau 1 ky")).toBeTruthy();
    expect(screen.getByText("Tra gop 3 ky")).toBeTruthy();
    expect(screen.getByText("Tra gop 6 ky")).toBeTruthy();
    // Pay later shows exact due date 05/02/2027 (not today or default 30d)
    expect(screen.getByText(/1 kỳ — hạn 05\/02\/2027/)).toBeTruthy();

    // Now test late-response protection + stale invalidation:
    // Go back to Step 3, mock slow simulate, trigger Simulate, then immediately edit initialBalanceText!
    let resolveSlowSim!: (val: ReturnType<typeof getMockScenario>["simulate_response"]) => void;
    const baseClient = createMockClient("scenario_ready_within_reserve");
    vi.spyOn(clientModule, "createApiClient").mockResolvedValue({
      ...baseClient,
      simulate: () =>
        new Promise((resolve) => {
          resolveSlowSim = (val) => resolve(val!);
        }),
    });

    fireEvent.click(screen.getByRole("button", { name: "Sửa tài chính" }));
    await screen.findByText("Bước 3: Hồ sơ tài chính & Điều khoản thanh toán");

    fireEvent.click(screen.getByRole("button", { name: "Mô phỏng 5 phương án" }));
    // While pending, edit initial balance -> bumps revision & aborts in-flight
    const balanceInput = screen.getByLabelText(/Số dư ban đầu/i) as HTMLInputElement;
    fireEvent.change(balanceInput, { target: { value: "8.000.000" } });
    expect(balanceInput.value).toBe("8.000.000");

    // Late response arrives from older request -> must NOT advance to Step 4 or restore old report!
    const readyScenario = getMockScenario("scenario_ready_within_reserve");
    resolveSlowSim?.(readyScenario.simulate_response);
    await Promise.resolve();

    // Still on Step 3, edited value preserved
    expect(
      screen.getByText("Bước 3: Hồ sơ tài chính & Điều khoản thanh toán")
    ).toBeTruthy();
    expect(
      (screen.getByLabelText(/Số dư ban đầu/i) as HTMLInputElement).value
    ).toBe("8.000.000");

    // If user clicks Step 4 in stepper, stale banner hides table
    fireEvent.click(screen.getByRole("button", { name: /4\. Báo cáo 5 phương án/i }));
    expect(
      screen.getByText(/Kết quả trước đây đã hết hiệu lực \(stale\)/i)
    ).toBeTruthy();
    expect(screen.queryByText("Tra gop 6 ky")).toBeNull();

    // Reset returns cleanly to Step 1 and clears inputs
    fireEvent.click(screen.getByRole("button", { name: "Bắt đầu lại" }));
    await screen.findByText("Bước 1: Nhập sản phẩm và mục đích mua");
    expect(
      (screen.getByLabelText(/Mô tả \/ thông số \/ giá sản phẩm/i) as HTMLTextAreaElement).value
    ).toBe("");
  });

  it("displays null fee as Chưa rõ (incomplete_terms) while keeping 0 ₫ plan ready", async () => {
    vi.spyOn(envModule, "getRuntimeApiConfig").mockReturnValue({
      apiMode: "mock",
      apiBasePath: "/api/v1",
    });

    render(<LegacyPurchaseWizard />);
    const select = await screen.findByLabelText("Chọn ca mẫu fixture");
    fireEvent.change(select, {
      target: { value: "scenario_incomplete_terms_missing_fee" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Nạp ca mẫu" }));

    await screen.findByText("Bước 2: Xem bản nháp & Xác nhận thông tin sản phẩm");
    fireEvent.click(screen.getByRole("checkbox", { name: /Tôi xác nhận tên/i }));
    fireEvent.click(
      screen.getByRole("button", { name: /Tiếp tục sang Nhập tài chính/i })
    );
    await screen.findByText("Bước 3: Hồ sơ tài chính & Điều khoản thanh toán");

    fireEvent.click(screen.getByRole("button", { name: "Mô phỏng 5 phương án" }));
    await screen.findByText("Bước 4: Báo cáo cân nhắc (Nhu cầu · Bằng chứng · Dòng tiền)");

    expect(screen.getAllByText("Chưa đủ phí hoặc lịch trả").length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText("Chưa rõ").length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText("0 ₫").length).toBeGreaterThanOrEqual(1);
  });
});
