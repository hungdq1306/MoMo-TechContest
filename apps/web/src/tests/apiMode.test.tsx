import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { createLiveClient } from "../api/liveClient";
import { createMockClient, MOCK_BANNER_LABEL } from "../api/mockClient";
import { MockBanner } from "../components/MockBanner";
import { resolveApiConfig } from "../env";
import { MOCK_SCENARIOS } from "../fixtures/scenarios";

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
});
