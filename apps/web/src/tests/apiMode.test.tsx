import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "../App";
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
      await screen.findByText(/Backend tam thoi ban khi tong hop thang/i, undefined, {
        timeout: 5000,
      })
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
