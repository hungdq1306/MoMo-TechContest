export interface RuntimeEnvFlags {
  isProd: boolean;
  isDev: boolean;
  mode: string;
  viteApiMode?: string;
  viteApiBasePath?: string;
}

export function resolveApiConfig(flags: RuntimeEnvFlags): {
  apiMode: "live" | "mock";
  apiBasePath: string;
} {
  const wantsMock = flags.mode === "mock" || flags.viteApiMode === "mock";

  if (flags.isProd && wantsMock) {
    throw new Error(
      "Che do mock bi cam tuyet doi trong moi truong production."
    );
  }

  return {
    apiMode: flags.isDev && wantsMock ? "mock" : "live",
    apiBasePath: flags.viteApiBasePath || "/api/v1",
  };
}

export function getRuntimeApiConfig() {
  return resolveApiConfig({
    isProd: import.meta.env.PROD,
    isDev: import.meta.env.DEV,
    mode: import.meta.env.MODE,
    viteApiMode: import.meta.env.VITE_API_MODE,
    viteApiBasePath: import.meta.env.VITE_API_BASE_PATH,
  });
}
