import { getRuntimeApiConfig } from "../env";
import { createLiveClient } from "./liveClient";
import type { ApiClient } from "./types";

export interface ClientFactoryOptions {
  scenarioId?: string;
  simulatedDelayMs?: number;
}

export async function createApiClient(
  options?: string | ClientFactoryOptions
): Promise<ApiClient> {
  const config = getRuntimeApiConfig();
  if (import.meta.env.DEV && config.apiMode === "mock") {
    const { createMockClient } = await import("./mockClient");
    return createMockClient(options);
  }
  return createLiveClient(config.apiBasePath);
}
