import { getRuntimeApiConfig } from "../env";
import { createLiveClient } from "./liveClient";
import type { ApiClient } from "./types";

export async function createApiClient(scenarioId?: string): Promise<ApiClient> {
  const config = getRuntimeApiConfig();
  if (import.meta.env.DEV && config.apiMode === "mock") {
    const { createMockClient } = await import("./mockClient");
    return createMockClient(scenarioId);
  }
  return createLiveClient(config.apiBasePath);
}
