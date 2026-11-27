import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { PlanSimulationResult } from "../api/types";

interface CashflowChartProps {
  plans: PlanSimulationResult[];
  reserveFloorVnd: number;
}

const PLAN_COLORS: Record<string, string> = {
  no_purchase: "#0f766e",
  cash_now: "#dc2626",
  pay_later_1: "#d97706",
  installments_3: "#2563eb",
  installments_6: "#7c3aed",
};

export function CashflowChart({ plans, reserveFloorVnd }: CashflowChartProps) {
  const readyPlans = plans.filter(
    (plan) => plan.status === "ready" && (plan.month_summaries?.length ?? 0) > 0
  );

  if (readyPlans.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-slate-300 bg-white p-6 text-sm text-slate-600">
        Chưa có chuỗi dòng tiền đủ điều kiện để vẽ biểu đồ.
      </div>
    );
  }

  const months = Array.from(
    new Set(
      readyPlans.flatMap((plan) =>
        (plan.month_summaries ?? []).map((item) => item.month)
      )
    )
  ).sort();

  const chartData = months.map((month) => {
    const row: Record<string, string | number> = { month };
    for (const plan of readyPlans) {
      const found = (plan.month_summaries ?? []).find((m) => m.month === month);
      if (found) {
        row[plan.plan_code] = found.closing_balance_vnd;
      }
    }
    return row;
  });

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <h3 className="mb-3 text-base font-semibold text-slate-900">
        Số dư cuối tháng theo 5 phương án (VND)
      </h3>
      <div className="h-72 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={chartData} margin={{ top: 8, right: 16, left: 16, bottom: 8 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
            <XAxis dataKey="month" tick={{ fontSize: 12 }} />
            <YAxis
              tick={{ fontSize: 12 }}
              tickFormatter={(val: number) => `${Math.round(val / 1_000_000)}tr`}
            />
            <Tooltip
              formatter={(value) =>
                typeof value === "number"
                  ? `${value.toLocaleString("vi-VN")} VND`
                  : String(value ?? "")
              }
            />
            <Legend />
            <ReferenceLine
              y={reserveFloorVnd}
              stroke="#b91c1c"
              strokeDasharray="4 4"
              label={{ value: "Ngưỡng dự phòng", position: "insideTopRight", fontSize: 11 }}
            />
            {readyPlans.map((plan) => (
              <Line
                key={plan.plan_code}
                type="monotone"
                dataKey={plan.plan_code}
                name={plan.plan_label}
                stroke={PLAN_COLORS[plan.plan_code] ?? "#334155"}
                strokeWidth={2}
                dot={{ r: 3 }}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
