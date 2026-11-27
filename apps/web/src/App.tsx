import { type ComponentType, useEffect, useState } from "react";
import { createApiClient } from "./api/client";
import {
  ApiClientError,
  type AnalysisResult,
  type ApiError,
  type HealthResponse,
  type SimulationResult,
} from "./api/types";
import { CashflowChart } from "./components/CashflowChart";
import { getRuntimeApiConfig } from "./env";
import type { MockScenarioEntry } from "./fixtures/scenarios";

function formatVnd(value: number | null | undefined): string {
  if (value === null || value === undefined) {
    return "Chưa rõ";
  }
  return `${value.toLocaleString("vi-VN")} đ`;
}

export function App() {
  const runtimeConfig = getRuntimeApiConfig();
  const [MockBannerComponent, setMockBannerComponent] = useState<ComponentType<{
    scenarios: MockScenarioEntry[];
    selectedId: string;
    onSelect: (id: string) => void;
  }> | null>(null);
  const [scenarios, setScenarios] = useState<MockScenarioEntry[]>([]);
  const [selectedScenarioId, setSelectedScenarioId] = useState<string>("");
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [analysis, setAnalysis] = useState<AnalysisResult | null>(null);
  const [simulation, setSimulation] = useState<SimulationResult | null>(null);
  const [apiError, setApiError] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState<boolean>(false);

  useEffect(() => {
    if (import.meta.env.DEV && runtimeConfig.apiMode === "mock") {
      Promise.all([
        import("./fixtures/scenarios"),
        import("./components/MockBanner"),
      ]).then(([scenarioMod, bannerMod]) => {
        setScenarios(scenarioMod.MOCK_SCENARIOS);
        setSelectedScenarioId((prev) => prev || scenarioMod.MOCK_SCENARIOS[0]?.fixture_id || "");
        setMockBannerComponent(() => bannerMod.MockBanner);
      });
    }
  }, [runtimeConfig.apiMode]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setApiError(null);
    setAnalysis(null);
    setSimulation(null);

    createApiClient(selectedScenarioId)
      .then(async (client) => {
        const h = await client.getHealth(controller.signal);
        setHealth(h);
        if (import.meta.env.DEV && runtimeConfig.apiMode === "mock" && client.transportKind === "mock") {
          const mod = await import("./fixtures/scenarios");
          const current = mod.getMockScenario(selectedScenarioId);
          if (current.error_response) {
            setApiError(current.error_response);
            return;
          }
          if (current.analyze_response) {
            setAnalysis(current.analyze_response);
          }
          if (current.simulate_response) {
            setSimulation(current.simulate_response);
          }
        }
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        if (err instanceof ApiClientError) {
          setApiError(err.apiError);
        } else {
          setApiError({
            request_id: "req_network_err",
            error: {
              code: "INTERNAL_ERROR",
              message:
                err instanceof Error ? err.message : "Không thể kết nối tới backend.",
              field_errors: [],
              retryable: true,
            },
          });
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [runtimeConfig.apiMode, selectedScenarioId]);

  async function testAnalyzeStub() {
    setLoading(true);
    setApiError(null);
    try {
      const client = await createApiClient(selectedScenarioId);
      const res = await client.analyze({
        input_revision: 1,
        text: "San pham kiem tra ket noi M0",
        images: [],
        needs_context: { answers: [] },
      });
      setAnalysis(res);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setApiError(err.apiError);
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {import.meta.env.DEV &&
        runtimeConfig.apiMode === "mock" &&
        MockBannerComponent &&
        scenarios.length > 0 && (
          <MockBannerComponent
            scenarios={scenarios}
            selectedId={selectedScenarioId}
            onSelect={setSelectedScenarioId}
          />
        )}

      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900">Cân Mua</h1>
            <p className="text-sm text-slate-600">
              Trợ lý kiểm tra trước khi chốt đơn — tách riêng nhu cầu, bằng chứng và dòng tiền.
            </p>
          </div>
          <div className="flex items-center gap-3 text-xs">
            <span className="rounded-full bg-slate-100 px-3 py-1 font-medium text-slate-700">
              Mode: {runtimeConfig.apiMode.toUpperCase()}
            </span>
            {health && (
              <span className="rounded-full bg-emerald-50 px-3 py-1 font-medium text-emerald-800">
                API: {health.stage} ({health.capabilities.ai_status})
              </span>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6">
        <section className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold">Khung giao diện M0 Scaffold</h2>
              <p className="text-sm text-slate-600">
                Phiên bản M0 khóa hợp đồng API v0.1, transport mock/live và kiểm tra ranh giới.
                Không khẳng định hàng thật, review giả hay bảo đảm trả nợ.
              </p>
            </div>
            <button
              type="button"
              onClick={testAnalyzeStub}
              disabled={loading}
              className="rounded-md bg-slate-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {loading ? "Đang kiểm tra..." : "Thử gọi /api/v1/analyze"}
            </button>
          </div>
        </section>

        {apiError && (
          <section
            role="alert"
            className="rounded-lg border border-rose-300 bg-rose-50 p-4 text-rose-950"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-semibold">
                Lỗi API: {apiError.error.code}
              </h3>
              <span className="font-mono text-xs text-rose-800">
                {apiError.request_id}
              </span>
            </div>
            <p className="mt-1 text-sm">{apiError.error.message}</p>
            {apiError.error.retryable && (
              <p className="mt-1 text-xs font-medium">Có thể thử lại yêu cầu này.</p>
            )}
          </section>
        )}

        {analysis && (
          <section className="grid gap-4 md:grid-cols-2">
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="flex items-center justify-between">
                <h3 className="font-semibold">1. Thông tin &amp; Bằng chứng</h3>
                <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-medium">
                  {analysis.status}
                </span>
              </div>
              <p className="mt-2 text-sm font-medium">
                {analysis.extracted_product.product_name ?? "Chưa xác định tên sản phẩm"}
              </p>
              <p className="text-sm text-slate-600">
                Giá ước tính: {formatVnd(analysis.extracted_product.estimated_total_price_vnd)}
              </p>
              {(analysis.missing_information?.length ?? 0) > 0 && (
                <div className="mt-3 rounded bg-amber-50 p-2.5 text-xs text-amber-900">
                  <strong>Thông tin còn thiếu:</strong>{" "}
                  {(analysis.missing_information ?? []).join("; ")}
                </div>
              )}
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <h3 className="font-semibold">2. Nhu cầu &amp; Câu hỏi bổ sung</h3>
              <p className="mt-2 text-sm text-slate-700">
                {analysis.needs_assessment.fit_summary}
              </p>
              {(analysis.follow_up_questions?.length ?? 0) > 0 && (
                <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-slate-600">
                  {(analysis.follow_up_questions ?? []).map((q) => (
                    <li key={q.question_id}>{q.prompt}</li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        )}

        {simulation && (
          <section className="space-y-4">
            <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-semibold">
                  3. So sánh 5 phương án ({simulation.simulation_start_date} →{" "}
                  {simulation.simulation_end_date})
                </h3>
                <span className="text-xs text-slate-600">
                  Ngưỡng dự phòng: {formatVnd(simulation.reserve_floor_vnd)} | Trạng thái:{" "}
                  <strong>{simulation.overall_status}</strong>
                </span>
              </div>
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-600">
                    <th className="py-2 pr-4">Phương án</th>
                    <th className="py-2 pr-4">Trạng thái</th>
                    <th className="py-2 pr-4 text-right">Tổng chi phí</th>
                    <th className="py-2 pr-4 text-right">Phí</th>
                    <th className="py-2 pr-4 text-right">Số dư thấp nhất</th>
                    <th className="py-2 pr-4 text-right">Số dư cuối kỳ</th>
                  </tr>
                </thead>
                <tbody>
                  {simulation.plans.map((plan) => (
                    <tr key={plan.plan_code} className="border-b border-slate-100">
                      <td className="py-2 pr-4 font-medium">{plan.plan_label}</td>
                      <td className="py-2 pr-4 text-xs">{plan.status}</td>
                      <td className="py-2 pr-4 text-right">
                        {formatVnd(plan.total_cost_vnd)}
                      </td>
                      <td className="py-2 pr-4 text-right">
                        {formatVnd(plan.total_fee_vnd)}
                      </td>
                      <td className="py-2 pr-4 text-right">
                        {formatVnd(plan.min_balance_vnd)}
                      </td>
                      <td className="py-2 pr-4 text-right">
                        {formatVnd(plan.ending_balance_vnd)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <CashflowChart
              plans={simulation.plans}
              reserveFloorVnd={simulation.reserve_floor_vnd}
            />
          </section>
        )}
      </main>
    </div>
  );
}

export default App;
