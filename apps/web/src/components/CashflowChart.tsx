import { useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { PlanSimulationResult } from "../api/types";
import { formatVnd } from "../lib/money";

export interface CashflowChartProps {
  plans: PlanSimulationResult[];
  reserveFloorVnd: number;
  selectedPlanCode?: PlanSimulationResult["plan_code"] | null;
  onSelectPlanCode?: (planCode: PlanSimulationResult["plan_code"] | null) => void;
}

interface SeriesVisualConfig {
  label: string;
  color: string;
  strokeDasharray?: string;
  dashDescription: string;
}

export const PLAN_SERIES_META: Record<
  PlanSimulationResult["plan_code"],
  SeriesVisualConfig
> = {
  no_purchase: {
    label: "Chưa mua",
    color: "var(--cm-chart-no-purchase, #526071)",
    strokeDasharray: "6 4",
    dashDescription: "nét đứt vừa",
  },
  cash_now: {
    label: "Trả thẳng",
    color: "var(--cm-chart-cash-now, #A50064)",
    dashDescription: "nét liền",
  },
  pay_later_1: {
    label: "Trả sau 1 kỳ",
    color: "var(--cm-chart-pay-later, #1C66BB)",
    strokeDasharray: "10 4",
    dashDescription: "nét đứt dài",
  },
  installments_3: {
    label: "Trả góp 3 kỳ",
    color: "var(--cm-chart-installments-3, #6B46A1)",
    strokeDasharray: "2 4",
    dashDescription: "nét chấm",
  },
  installments_6: {
    label: "Trả góp 6 kỳ",
    color: "var(--cm-chart-installments-6, #007F6F)",
    strokeDasharray: "10 3 2 3",
    dashDescription: "gạch-chấm",
  },
};

function formatYAxisVnd(value: number): string {
  if (Math.abs(value) >= 1_000_000) {
    const millions = value / 1_000_000;
    const formatted = Number.isInteger(millions)
      ? String(millions)
      : millions.toFixed(1).replace(/\.0$/, "");
    return `${formatted} tr`;
  }
  if (Math.abs(value) >= 1_000) {
    return `${Math.round(value / 1_000)}k`;
  }
  return String(value);
}

function formatMonthLabel(monthKey: string): string {
  const parts = monthKey.split("-");
  if (parts.length !== 2) return monthKey;
  return `T${parts[1]}/${parts[0]}`;
}

export function CashflowChart({
  plans,
  reserveFloorVnd,
  selectedPlanCode,
  onSelectPlanCode,
}: CashflowChartProps) {
  const [internalFocus, setInternalFocus] = useState<
    PlanSimulationResult["plan_code"] | null
  >(null);

  const focusedPlanCode =
    selectedPlanCode !== undefined ? selectedPlanCode : internalFocus;

  const handleTogglePlanFocus = (
    planCode: PlanSimulationResult["plan_code"] | null
  ) => {
    const next = focusedPlanCode === planCode ? null : planCode;
    if (onSelectPlanCode) {
      onSelectPlanCode(next);
    } else {
      setInternalFocus(next);
    }
  };

  const readyPlans = plans.filter(
    (p) => p.status === "ready" && (p.month_summaries?.length ?? 0) > 0
  );
  const nonReadyPlans = plans.filter((p) => p.status !== "ready");

  const monthKeys = Array.from(
    new Set(readyPlans.flatMap((p) => (p.month_summaries ?? []).map((m) => m.month)))
  ).sort();

  const data = monthKeys.map((month) => {
    const row: Record<string, string | number | null> = {
      month,
      monthLabel: formatMonthLabel(month),
    };
    for (const plan of readyPlans) {
      const point = (plan.month_summaries ?? []).find((m) => m.month === month);
      row[plan.plan_code] = point ? point.closing_balance_vnd : null;
    }
    return row;
  });

  const hasNegativeBalance = readyPlans.some(
    (p) =>
      (p.min_balance_vnd !== null &&
        p.min_balance_vnd !== undefined &&
        p.min_balance_vnd < 0) ||
      (p.month_summaries ?? []).some((m) => m.closing_balance_vnd < 0)
  );

  if (readyPlans.length === 0 || data.length === 0) {
    return (
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-[var(--cm-text-muted)]">
        Chưa có chuỗi số dư cuối tháng ở trạng thái sẵn sàng (<code>ready</code>) để vẽ
        biểu đồ. Các phương án thiếu điều khoản sẽ giữ nguyên trạng thái chưa đủ dữ liệu.
      </div>
    );
  }

  return (
    <div className="space-y-3 rounded-xl border border-[var(--cm-border)] bg-[var(--cm-surface)] p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h4 className="text-base font-bold text-[var(--cm-text)]">
            Số dư cuối tháng theo năm phương án (VND)
          </h4>
          <p className="mt-0.5 text-xs text-[var(--cm-text-muted)]">
            Biểu đồ nối <strong>số dư cuối tháng</strong> (<code>closing_balance_vnd</code>).
            Nếu một khoản chi phát sinh trước ngày nhận lương trong tháng, số dư thấp nhất
            theo ngày có thể xuống dưới đường này — luôn đối chiếu cột{" "}
            <strong>Số dư thấp nhất</strong> ở bảng.
          </p>
        </div>

        <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-[var(--cm-warning-bg)] px-2.5 py-1 text-[11px] font-semibold text-[var(--cm-warning)] tabular-nums">
          <svg width="20" height="4" aria-hidden="true">
            <line
              x1="0"
              y1="2"
              x2="20"
              y2="2"
              stroke="var(--cm-warning, #92400E)"
              strokeWidth="2"
              strokeDasharray="4 4"
            />
          </svg>
          Mức dự phòng: {formatVnd(reserveFloorVnd)}
        </span>
      </div>

      {/* Interactive non-color-only legend + plan focus filter */}
      <div
        role="group"
        aria-label="Chọn đường phương án để làm nổi bật trên biểu đồ"
        className="flex flex-wrap items-center gap-2"
      >
        <button
          type="button"
          aria-pressed={focusedPlanCode === null}
          onClick={() => handleTogglePlanFocus(null)}
          className={`rounded-full border px-2.5 py-1 text-xs font-semibold transition ${
            focusedPlanCode === null
              ? "border-[var(--cm-primary)] bg-[var(--cm-primary-soft)] text-[var(--cm-primary)]"
              : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
          }`}
        >
          Hiện tất cả ({readyPlans.length})
        </button>

        {readyPlans.map((plan) => {
          const meta = PLAN_SERIES_META[plan.plan_code];
          const isSelected = focusedPlanCode === plan.plan_code;
          return (
            <button
              key={plan.plan_code}
              type="button"
              aria-pressed={isSelected}
              onClick={() => handleTogglePlanFocus(plan.plan_code)}
              title={`${meta.label} (${meta.dashDescription})`}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold transition ${
                isSelected
                  ? "border-slate-900 bg-slate-900 text-white"
                  : focusedPlanCode !== null
                    ? "border-slate-200 bg-white text-slate-500 hover:border-slate-300 hover:text-slate-800"
                    : "border-slate-300 bg-white text-slate-800 hover:bg-slate-50"
              }`}
            >
              <svg width="22" height="6" aria-hidden="true">
                <line
                  x1="0"
                  y1="3"
                  x2="22"
                  y2="3"
                  stroke={isSelected ? "#FFFFFF" : meta.color}
                  strokeWidth="2.5"
                  strokeDasharray={meta.strokeDasharray}
                />
              </svg>
              <span>{meta.label}</span>
            </button>
          );
        })}
      </div>

      <div className="h-[320px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 12, right: 20, left: 8, bottom: 8 }}>
            <CartesianGrid stroke="#E8DFE5" strokeDasharray="3 3" />
            <XAxis
              dataKey="monthLabel"
              tick={{ fill: "#665D68", fontSize: 12 }}
              axisLine={{ stroke: "#E8DFE5" }}
              tickLine={{ stroke: "#E8DFE5" }}
            />
            <YAxis
              width={64}
              tickFormatter={formatYAxisVnd}
              tick={{ fill: "#665D68", fontSize: 12 }}
              axisLine={{ stroke: "#E8DFE5" }}
              tickLine={{ stroke: "#E8DFE5" }}
            />
            <Tooltip
              formatter={(value: unknown, name: unknown) => {
                const numeric =
                  typeof value === "number" ? value : Number(value ?? 0);
                return [formatVnd(Number.isFinite(numeric) ? numeric : null), String(name)];
              }}
              labelFormatter={(label) => `Tháng ${String(label)}`}
              contentStyle={{
                borderRadius: "12px",
                borderColor: "#E8DFE5",
                fontSize: "12px",
              }}
            />

            <ReferenceLine
              y={reserveFloorVnd}
              stroke="var(--cm-warning, #92400E)"
              strokeDasharray="4 4"
              strokeWidth={1.75}
              label={{
                value: `Dự phòng (${formatYAxisVnd(reserveFloorVnd)})`,
                fill: "#92400E",
                fontSize: 11,
                position: "insideTopRight",
              }}
            />

            {hasNegativeBalance && (
              <ReferenceLine
                y={0}
                stroke="var(--cm-danger, #B91C1C)"
                strokeDasharray="2 2"
                strokeWidth={1.25}
              />
            )}

            {readyPlans.map((plan) => {
              const meta = PLAN_SERIES_META[plan.plan_code];
              const isFocused = focusedPlanCode === plan.plan_code;
              const isDimmed = focusedPlanCode !== null && !isFocused;

              return (
                <Line
                  key={plan.plan_code}
                  type="linear"
                  dataKey={plan.plan_code}
                  name={meta.label}
                  stroke={meta.color}
                  strokeDasharray={meta.strokeDasharray}
                  strokeWidth={isFocused ? 3.5 : isDimmed ? 1.5 : 2.25}
                  strokeOpacity={isDimmed ? 0.35 : 1}
                  dot={{ r: isFocused ? 4 : 2.5 }}
                  activeDot={{ r: 5.5 }}
                  isAnimationActive={false}
                />
              );
            })}
          </LineChart>
        </ResponsiveContainer>
      </div>

      {nonReadyPlans.length > 0 && (
        <p className="rounded-lg border border-amber-200 bg-[var(--cm-warning-bg)] px-3 py-2 text-xs text-[var(--cm-warning)]">
          Không vẽ đường cho phương án chưa đủ điều kiện:{" "}
          {nonReadyPlans
            .map((p) => PLAN_SERIES_META[p.plan_code]?.label ?? p.plan_label)
            .join(", ")}
          .
        </p>
      )}
    </div>
  );
}
