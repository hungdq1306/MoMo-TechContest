import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { LegacyPurchaseWizard } from "../features/purchase/LegacyPurchaseWizard";
import { createLiveClient } from "../api/liveClient";
import { createMockClient, MOCK_BANNER_LABEL } from "../api/mockClient";
import { MockBanner } from "../components/MockBanner";
import * as envModule from "../env";
import { resolveApiConfig } from "../env";
import { MOCK_SCENARIOS, getMockScenario } from "../fixtures/scenarios";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("API mode boundary & mock transport", () => {
  it("blocks mock mode in production builds", () => {
    expect(() =>
      resolveApiConfig({
        isProd: true,
        isDev: false,
        mode: "production",
        viteApiMode: "mock",
        viteApiBasePath: "/api/v1",
      })
    ).toThrow();

    expect(() =>
      resolveApiConfig({
        isProd: true,
        isDev: false,
        mode: "mock",
        viteApiMode: "live",
      })
    ).toThrow();
  });

  it("allows mock mode only in development", () => {
    expect(
      resolveApiConfig({
        isProd: false,
        isDev: true,
        mode: "mock",
        viteApiMode: "live",
      })
    ).toEqual({ apiMode: "mock", apiBasePath: "/api/v1" });

    expect(
      resolveApiConfig({
        isProd: true,
        isDev: false,
        mode: "production",
        viteApiMode: "live",
      })
    ).toEqual({ apiMode: "live", apiBasePath: "/api/v1" });
  });

  it("renders mandatory dev mock banner label", () => {
    render(
      <MockBanner
        scenarios={MOCK_SCENARIOS}
        selectedId={MOCK_SCENARIOS[0].fixture_id}
        onSelect={() => {}}
      />
    );
    expect(screen.getByText(MOCK_BANNER_LABEL)).toBeTruthy();
    expect(MOCK_BANNER_LABEL).toBe("DỮ LIỆU MẪU PHÁT TRIỂN");
  });

  it("exposes matching ApiClient interface for mock and live transports", async () => {
    const mockClient = createMockClient("scenario_ready_within_reserve");
    const liveClient = createLiveClient("/api/v1");
    expect(mockClient.transportKind).toBe("mock");
    expect(liveClient.transportKind).toBe("live");
    const health = await mockClient.getHealth();
    expect(health.stage).toBe("m0_scaffold");
    expect(health.capabilities.ai_status).toBe("not_configured");
  });

  it("renders MODE: LIVE without mock banner and surfaces M0 501 ApiError cleanly without falling back to fixtures", async () => {
    vi.spyOn(envModule, "getRuntimeApiConfig").mockReturnValue({
      apiMode: "live",
      apiBasePath: "/api/v1",
    });

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async (input) => {
        const url = typeof input === "string" ? input : input.toString();
        if (url.endsWith("/health")) {
          return new Response(
            JSON.stringify({
              status: "ok",
              stage: "m0_scaffold",
              contract_version: "0.1.0",
              capabilities: {
                ai_status: "not_configured",
                supports_images: true,
                supports_url_fetch: false,
                supports_what_if_nl: false,
              },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        return new Response(
          JSON.stringify({
            request_id: "req_live_501_test",
            error: {
              code: "NOT_IMPLEMENTED",
              message: "Endpoint analyze dang o trang thai M0 501.",
              field_errors: [],
              retryable: false,
            },
          }),
          { status: 501, headers: { "Content-Type": "application/json" } }
        );
      });

    render(<LegacyPurchaseWizard />);

    expect(screen.getByText("MODE: LIVE")).toBeTruthy();
    expect(screen.queryByText(MOCK_BANNER_LABEL)).toBeNull();
    expect(
      await screen.findByText(/API: m0_scaffold \(not_configured\)/i)
    ).toBeTruthy();

    fireEvent.change(
      screen.getByLabelText(/Mô tả \/ thông số \/ giá sản phẩm/i),
      { target: { value: "Laptop học tập 18 triệu" } }
    );
    fireEvent.click(screen.getByRole("button", { name: "Phân tích sản phẩm" }));

    expect(
      await screen.findByText(/Lỗi API 501 — NOT_IMPLEMENTED/i)
    ).toBeTruthy();
    expect(screen.getByText("req_live_501_test")).toBeTruthy();
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    // Must stay on Step 1 instead of faking Step 2 from fixture
    expect(
      screen.queryByText("Bước 2: Xem bản nháp & Xác nhận thông tin sản phẩm")
    ).toBeNull();
  });

  it("allows manual Step 2 to Step 4 live /simulate when /analyze returns 503 PROVIDER_NOT_CONFIGURED", async () => {
    vi.spyOn(envModule, "getRuntimeApiConfig").mockReturnValue({
      apiMode: "live",
      apiBasePath: "/api/v1",
    });

    const readySimResponse = getMockScenario("scenario_ready_within_reserve").simulate_response;
    if (!readySimResponse) {
      throw new Error("Expected simulate_response fixture");
    }

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/health")) {
        return new Response(
          JSON.stringify({
            status: "ok",
            stage: "mvp",
            contract_version: "v0.1",
            capabilities: {
              analyze_live: false,
              simulate_live: true,
              what_if_live: false,
              ai_provider: "gemini",
              ai_configured: false,
              ai_status: "not_configured",
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (url.endsWith("/analyze")) {
        return new Response(
          JSON.stringify({
            request_id: "req_live_503_no_key",
            error: {
              code: "PROVIDER_NOT_CONFIGURED",
              message: "Chua cau hinh GEMINI_API_KEY.",
              field_errors: [],
              retryable: false,
            },
          }),
          { status: 503, headers: { "Content-Type": "application/json" } }
        );
      }
      if (url.endsWith("/simulate")) {
        return new Response(JSON.stringify(readySimResponse), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response("Not Found", { status: 404 });
    });

    render(<LegacyPurchaseWizard />);

    expect(
      await screen.findByText(/API: mvp \(not_configured\)/i)
    ).toBeTruthy();

    // Still surfaces 503 honestly when clicking Analyze
    fireEvent.change(
      screen.getByLabelText(/Mô tả \/ thông số \/ giá sản phẩm/i),
      { target: { value: "Máy tính bảng 6.000.000 đ" } }
    );
    fireEvent.click(screen.getByRole("button", { name: "Phân tích sản phẩm" }));
    expect(
      await screen.findByText(/Lỗi API 503 — PROVIDER_NOT_CONFIGURED/i)
    ).toBeTruthy();

    // User proceeds manually to Step 2 and runs live /simulate
    fireEvent.click(
      screen.getByRole("button", { name: /Tự nhập thông tin sản phẩm/i })
    );
    await screen.findByText("Bước 2: Xem bản nháp & Xác nhận thông tin sản phẩm");
    expect(screen.queryByText(/Lỗi API 503/i)).toBeNull();

    fireEvent.change(screen.getByLabelText(/Tên sản phẩm xác nhận/i), {
      target: { value: "Máy tính bảng học tập M1" },
    });
    fireEvent.change(screen.getByLabelText(/Giá thực trả \(VND, số nguyên\)/i), {
      target: { value: "6.000.000" },
    });
    fireEvent.click(screen.getByRole("checkbox", { name: /Tôi xác nhận tên/i }));
    fireEvent.click(
      screen.getByRole("button", { name: /Tiếp tục sang Nhập tài chính/i })
    );
    await screen.findByText("Bước 3: Hồ sơ tài chính & Điều khoản thanh toán");

    fireEvent.change(screen.getByLabelText(/Số dư ban đầu/i), {
      target: { value: "9.000.000" },
    });
    fireEvent.change(screen.getByLabelText(/Ngưỡng dự phòng/i), {
      target: { value: "5.000.000" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Mô phỏng 5 phương án" }));

    await screen.findByText("Bước 4: Báo cáo cân nhắc (Nhu cầu · Bằng chứng · Dòng tiền)");
    expect(screen.getByText("LIVE API")).toBeTruthy();
    expect(
      screen.getByText("Số dư cuối tháng theo năm phương án (VND)")
    ).toBeTruthy();
  });

  it("renders default P0 App in live mode without mock banner, surfaces /budget-summary errors, and runs manual purchaseCheck when /analyze is 503", async () => {
    vi.spyOn(envModule, "getRuntimeApiConfig").mockReturnValue({
      apiMode: "live",
      apiBasePath: "/api/v1",
    });

    const goldenCheckRes = getMockScenario("scenario_purchase_check_golden")
      .purchase_check_response!;

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async (input) => {
        const url = typeof input === "string" ? input : input.toString();
        if (url.endsWith("/health")) {
          return new Response(
            JSON.stringify({
              status: "ok",
              stage: "mvp",
              contract_version: "v0.1",
              capabilities: {
                analyze_live: false,
                simulate_live: true,
                what_if_live: false,
                ai_provider: "gemini",
                ai_configured: false,
                ai_status: "not_configured",
              },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        if (url.endsWith("/budget-summary")) {
          return new Response(
            JSON.stringify({
              request_id: "req_live_sum_err",
              error: {
                code: "INTERNAL_ERROR",
                message: "Backend tam thoi ban khi tong hop thang.",
                field_errors: [],
                retryable: true,
              },
            }),
            { status: 500, headers: { "Content-Type": "application/json" } }
          );
        }
        if (url.endsWith("/analyze")) {
          return new Response(
            JSON.stringify({
              request_id: "req_live_analyze_503",
              error: {
                code: "PROVIDER_NOT_CONFIGURED",
                message: "Chua cau hinh GEMINI_API_KEY.",
                field_errors: [],
                retryable: false,
              },
            }),
            { status: 503, headers: { "Content-Type": "application/json" } }
          );
        }
        if (url.endsWith("/purchase-check")) {
          return new Response(JSON.stringify(goldenCheckRes), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        return new Response("Not Found", { status: 404 });
      });

    render(<App />);

    expect(screen.queryByText(MOCK_BANNER_LABEL)).toBeNull();
    expect(await screen.findByText("Chế độ sổ & quy tắc")).toBeTruthy();

    // Switch to Báo cáo -> sees honest backend error instead of fixture fallback
    fireEvent.click(screen.getAllByRole("button", { name: /Báo cáo/i })[0]);
    expect(
      await screen.findByText(/Backend tam thoi ban khi tong hop thang/i)
    ).toBeTruthy();

    // Switch to Cân mua -> test 503 on optional AI, then run manual Kiểm tra Cân mua cleanly
    fireEvent.click(screen.getAllByRole("button", { name: /Cân mua/i })[0]);
    fireEvent.click(
      screen.getByRole("button", {
        name: /Điền nháp bằng AI từ mô tả \/ ảnh chụp/i,
      })
    );
    fireEvent.change(screen.getByLabelText(/Mô tả \/ tin bán sản phẩm/i), {
      target: { value: "Khóa học tiếng Anh 900.000 đ" },
    });
    fireEvent.click(screen.getByRole("button", { name: "AI trích xuất nháp" }));
    expect(
      await screen.findByText(/PROVIDER_NOT_CONFIGURED/i)
    ).toBeTruthy();

    // Fill manual product & price without AI key
    fireEvent.change(screen.getByLabelText(/Tên món định mua/i), {
      target: { value: "Khóa học tiếng Anh giao tiếp" },
    });
    fireEvent.change(screen.getByLabelText(/Giá thực trả \(VND\)/i), {
      target: { value: "900.000" },
    });
    fireEvent.click(
      screen.getByLabelText(/Tôi xác nhận đúng số tiền cuối cùng cần trả/i)
    );
    fireEvent.click(screen.getByRole("button", { name: "Kiểm tra Cân mua" }));

    expect(await screen.findByText(goldenCheckRes.advice.headline)).toBeTruthy();
    expect(
      fetchSpy.mock.calls.some(([arg]) => String(arg).endsWith("/purchase-check"))
    ).toBe(true);
  });
});
