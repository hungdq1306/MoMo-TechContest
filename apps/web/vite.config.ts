import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, process.cwd(), "VITE_");
  const requestedMock = mode === "mock" || env.VITE_API_MODE === "mock";

  if (command === "build" && requestedMock) {
    throw new Error(
      "Build production voi che do mock bi cam. Hay dat VITE_API_MODE=live va chay `pnpm build`."
    );
  }

  return {
    plugins: [react(), tailwindcss()],
    server: {
      port: 5173,
      fs: {
        // Cho phep doc fixtures/api/*.json chi trong che do dev:mock
        allow: [path.resolve(import.meta.dirname, "../..")],
      },
      proxy: {
        "/api": {
          target: env.VITE_DEV_PROXY_TARGET || "http://127.0.0.1:8000",
          changeOrigin: true,
        },
      },
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes("node_modules/recharts") || id.includes("node_modules/d3-")) {
              return "vendor-recharts";
            }
            if (id.includes("node_modules/lucide-react")) {
              return "vendor-icons";
            }
            return undefined;
          },
        },
      },
    },
    test: {
      environment: "jsdom",
      globals: false,
      testTimeout: 15000,
    },
  };
});
