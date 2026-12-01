import { useState } from "react";
import { BarChart3, ChevronLeft, ChevronRight, RefreshCw } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type {
  BudgetSummaryResponse,
  MonthCoverageInfo,
  MonthCoverageStatus,
} from "../../api/types";
import { StatusBadge } from "../../components/StatusBadge";
import { getCategoryMeta } from "../../lib/categories";
import { formatDateVi, formatMonthVi, shiftMonthIso } from "../../lib/dates";
import { formatVnd } from "../../lib/money";
import type { AppRequestError } from "./useCanMuaApp";

interface ReportsTabProps {
  activeMonth: string;
  currentCoverage: MonthCoverageInfo;
  summaryResult: BudgetSummaryResponse | null;
  summaryPending: boolean;
  summaryStale: boolean;
  summaryError: AppRequestError | null;
  onSelectMonth: (month: string) => void;
  onRefreshSummary: () => void;
  onSetCoverage: (
    month: string,
    status: MonthCoverageStatus,
    trackingStartedOn: string | null
  ) => void;
}

const COVERAGE_LABELS: Record<MonthCoverageStatus, string> = {
  unknown: "Chưa rõ mức độ ghi chép",
  partial: "Mới ghi một phần (ví dụ mới bắt đầu giữa tháng)",
  user_confirmed_complete: "Tôi xác nhận đã ghi đủ giao dịch tháng này",
};

export function ReportsTab({
  activeMonth,
  currentCoverage,
  summaryResult,
  summaryPending,
  summaryStale,
  summaryError,
  onSelectMonth,
  onRefreshSummary,
  onSetCoverage,
}: ReportsTabProps) {
  const [chartDirection, setChartDirection] = useState<"outflow" | "inflow">(
    "outflow"
  );

  const visibleCategories = (summaryResult?.category_totals ?? []).filter(
    (item) => item.direction === chartDirection && item.total_vnd > 0
  );

  const chartData = visibleCategories.map((item) => {
    const meta = getCategoryMeta(item.category_id);
    return {
      name: meta.label,
      totalVnd: item.total_vnd,
      sharePercent: item.share_percent,
      colorHex: meta.colorHex,
    };
  });

  return (
    <div className="space-y-5">
      {/* Month selector & Coverage header */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <BarChart3 className="h-5 w-5 text-[#A50064]" aria-hidden="true" />
            <h2 className="text-lg font-bold text-slate-900">
              Báo cáo thu/chi {formatMonthVi(activeMonth)}
            </h2>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label="Tháng trước"
              onClick={() => onSelectMonth(shiftMonthIso(activeMonth, -1))}
              className="rounded-lg border border-slate-300 p-1.5 text-slate-700 hover:bg-slate-50"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <span className="min-w-28 text-center text-sm font-semibold text-slate-800">
              {formatMonthVi(activeMonth)}
            </span>
            <button
              type="button"
              aria-label="Tháng sau"
              onClick={() => onSelectMonth(shiftMonthIso(activeMonth, 1))}
              className="rounded-lg border border-slate-300 p-1.5 text-slate-700 hover:bg-slate-50"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Month coverage selector */}
        <div className="mt-4 grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 sm:grid-cols-2">
          <div>
            <label
              htmlFor="report-coverage-status"
              className="block text-xs font-semibold text-slate-700"
            >
              Mức độ đầy đủ sổ tháng này
            </label>
            <select
              id="report-coverage-status"
              value={currentCoverage.status ?? "unknown"}
              onChange={(e) =>
                onSetCoverage(
                  activeMonth,
                  e.target.value as MonthCoverageStatus,
                  currentCoverage.tracking_started_on ?? null
                )
              }
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#A50064] focus:outline-none"
            >
              <option value="unknown">{COVERAGE_LABELS.unknown}</option>
              <option value="partial">{COVERAGE_LABELS.partial}</option>
              <option value="user_confirmed_complete">
                {COVERAGE_LABELS.user_confirmed_complete}
              </option>
            </select>
          </div>

          <div>
            <label
              htmlFor="report-tracking-start"
              className="block text-xs font-semibold text-slate-700"
            >
              Ngày bắt đầu ghi trong tháng (tùy chọn)
            </label>
            <input
              id="report-tracking-start"
              type="date"
              value={currentCoverage.tracking_started_on ?? ""}
              onChange={(e) =>
                onSetCoverage(
                  activeMonth,
                  currentCoverage.status ?? "unknown",
                  e.target.value || null
                )
              }
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#A50064] focus:outline-none"
            />
          </div>
        </div>
      </section>

      {/* Live backend error */}
      {summaryError && (
        <section
          role="alert"
          className="rounded-2xl border border-rose-300 bg-rose-50 p-4 text-rose-900"
        >
          <p className="text-sm font-bold">{summaryError.title}</p>
          <p className="mt-1 text-sm">{summaryError.message}</p>
          <button
            type="button"
            onClick={onRefreshSummary}
            className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-white px-3 py-1.5 text-xs font-semibold text-rose-900 hover:bg-rose-100"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Tải lại báo cáo</span>
          </button>
        </section>
      )}

      {/* Pending / Stale indicator */}
      {(summaryPending || summaryStale) && !summaryError && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600"
        >
          <RefreshCw className="h-3.5 w-3.5 animate-spin text-[#A50064]" aria-hidden="true" />
          <span>Đang tổng hợp số liệu tháng từ backend...</span>
        </div>
      )}

      {/* Main report data (strictly from backend /budget-summary response) */}
      {summaryResult && !summaryError && (
        <>
          <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <p className="text-xs font-medium text-slate-600">Thu đã ghi</p>
              <p className="mt-1 text-xl font-bold text-emerald-700">
                {formatVnd(summaryResult.total_income_vnd)}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <p className="text-xs font-medium text-slate-600">Chi đã ghi</p>
              <p className="mt-1 text-xl font-bold text-[#A50064]">
                {formatVnd(summaryResult.total_expense_vnd)}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <p className="text-xs font-medium text-slate-600">
                Chênh lệch thu–chi đã ghi
              </p>
              <p
                className={`mt-1 text-xl font-bold ${
                  summaryResult.recorded_net_vnd < 0
                    ? "text-rose-700"
                    : "text-slate-900"
                }`}
              >
                {formatVnd(summaryResult.recorded_net_vnd)}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                Chỉ là hiệu số thu − chi đã ghi trong sổ, không phải số dư ví hay ngân sách.
              </p>
            </div>
          </section>

          {/* Budget Snapshot */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <div>
                <span className="font-semibold text-slate-800">
                  Ngân sách chi tháng:
                </span>{" "}
                <strong className="text-slate-900">
                  {summaryResult.total_budget_vnd !== null &&
                  summaryResult.total_budget_vnd !== undefined
                    ? formatVnd(summaryResult.total_budget_vnd)
                    : "Chưa đặt"}
                </strong>
              </div>
              {summaryResult.remaining_budget_vnd !== null &&
                summaryResult.remaining_budget_vnd !== undefined && (
                  <div className="flex items-center gap-2">
                    <span className="text-slate-600">Còn lại theo sổ:</span>
                    <strong
                      className={
                        summaryResult.remaining_budget_vnd < 0
                          ? "text-rose-700"
                          : "text-emerald-700"
                      }
                    >
                      {formatVnd(summaryResult.remaining_budget_vnd)}
                    </strong>
                    {summaryResult.budget_status === "over_budget" && (
                      <StatusBadge tone="danger">Vượt ngân sách</StatusBadge>
                    )}
                    {summaryResult.budget_status === "at_limit" && (
                      <StatusBadge tone="warning">Chạm trần 0 đ</StatusBadge>
                    )}
                  </div>
                )}
            </div>
            {summaryResult.coverage.tracking_started_on && (
              <p className="mt-1 text-xs text-slate-500">
                Bắt đầu ghi trong tháng từ ngày{" "}
                {formatDateVi(summaryResult.coverage.tracking_started_on)}.
              </p>
            )}
          </section>

          {/* Empty state vs Charts */}
          {summaryResult.entry_count_in_month === 0 ? (
            <section className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
              <p className="text-base font-semibold text-slate-800">
                Tháng này chưa có giao dịch nào được ghi
              </p>
              <p className="mx-auto mt-1 max-w-lg text-sm text-slate-600">
                Sổ rỗng nghĩa là chưa ghi nhận khoản nào — không đồng nghĩa tháng thực tế đã chi 0 đ. Hãy sang mục Thu/chi để ghi khoản đầu tiên.
              </p>
            </section>
          ) : (
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="text-base font-bold text-slate-900">
                  Cơ cấu theo danh mục
                </h3>
                <div
                  role="tablist"
                  aria-label="Chuyển biểu đồ chi hoặc thu"
                  className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={chartDirection === "outflow"}
                    onClick={() => setChartDirection("outflow")}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                      chartDirection === "outflow"
                        ? "bg-white text-[#A50064] shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    Chi tiêu
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={chartDirection === "inflow"}
                    onClick={() => setChartDirection("inflow")}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                      chartDirection === "inflow"
                        ? "bg-white text-emerald-700 shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    Thu nhập
                  </button>
                </div>
              </div>

              {chartData.length === 0 ? (
                <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">
                  Chưa có khoản{" "}
                  {chartDirection === "outflow" ? "chi tiêu" : "thu nhập"} nào được ghi trong tháng này.
                </p>
              ) : (
                <>
                  <div className="h-64 w-full" aria-label="Biểu đồ theo danh mục">
                    <ResponsiveContainer width="100%" height={240} minWidth={0}>
                      <BarChart
                        data={chartData}
                        margin={{ top: 10, right: 16, left: 10, bottom: 24 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                        <XAxis
                          dataKey="name"
                          tick={{ fontSize: 12, fill: "#334155" }}
                          interval={0}
                        />
                        <YAxis
                          tick={{ fontSize: 11, fill: "#475569" }}
                          tickFormatter={(val: number) =>
                            val >= 1_000_000
                              ? `${(val / 1_000_000).toFixed(1).replace(/\.0$/, "")}tr`
                              : val >= 1_000
                                ? `${Math.round(val / 1_000)}k`
                                : String(val)
                          }
                        />
                        <Tooltip
                          formatter={(value) => formatVnd(Number(value ?? 0))}
                        />
                        <Bar dataKey="totalVnd" radius={[6, 6, 0, 0]}>
                          {chartData.map((entry, idx) => (
                            <Cell key={idx} fill={entry.colorHex} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>

                  {/* Detailed category list */}
                  <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                    {visibleCategories.map((cat) => {
                      const meta = getCategoryMeta(cat.category_id);
                      return (
                        <div
                          key={`${cat.direction}-${cat.category_id}`}
                          className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm"
                        >
                          <div className="flex items-center gap-2.5">
                            <span
                              className="h-3 w-3 rounded-full"
                              style={{ backgroundColor: meta.colorHex }}
                              aria-hidden="true"
                            />
                            <span className="font-semibold text-slate-900">
                              {meta.label}
                            </span>
                            <span className="text-xs text-slate-500">
                              ({cat.entry_count} giao dịch ·{" "}
                              {cat.share_percent.toFixed(1)}%)
                            </span>
                          </div>
                          <div className="text-right">
                            <span className="font-bold text-slate-900">
                              {formatVnd(cat.total_vnd)}
                            </span>
                            {cat.limit_vnd !== null &&
                              cat.limit_vnd !== undefined && (
                                <p className="text-xs text-slate-600">
                                  Hạn mức: {formatVnd(cat.limit_vnd)} · Còn:{" "}
                                  <span
                                    className={
                                      (cat.remaining_vnd ?? 0) < 0
                                        ? "font-semibold text-rose-700"
                                        : "font-semibold text-emerald-700"
                                    }
                                  >
                                    {formatVnd(cat.remaining_vnd ?? 0)}
                                  </span>
                                </p>
                              )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </section>
          )}

          {(summaryResult.notes?.length ?? 0) > 0 && (
            <section className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-700 space-y-1">
              {(summaryResult.notes ?? []).map((n, idx) => (
                <p key={idx}>• {n}</p>
              ))}
            </section>
          )}
        </>
      )}
    </div>
  );
}
