import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Copy, SlidersHorizontal } from "lucide-react";
import type {
  BudgetSummaryResponse,
  ExpenseCategoryId,
  MonthlyBudgetConfig,
} from "../../api/types";
import { StatusBadge } from "../../components/StatusBadge";
import { EXPENSE_CATEGORIES } from "../../lib/categories";
import { formatMonthVi, shiftMonthIso } from "../../lib/dates";
import { formatVnd, parseVndInput } from "../../lib/money";

interface BudgetTabProps {
  activeMonth: string;
  currentBudget: MonthlyBudgetConfig | null;
  previousMonthBudget: MonthlyBudgetConfig | null;
  summaryResult: BudgetSummaryResponse | null;
  onSelectMonth: (month: string) => void;
  onSetTotalBudget: (month: string, totalLimitVnd: number | null) => void;
  onSetCategoryLimit: (
    month: string,
    categoryId: ExpenseCategoryId,
    limitVnd: number | null
  ) => void;
  onCopyPreviousMonthBudget: (month: string) => void;
}

export function BudgetTab({
  activeMonth,
  currentBudget,
  previousMonthBudget,
  summaryResult,
  onSelectMonth,
  onSetTotalBudget,
  onSetCategoryLimit,
  onCopyPreviousMonthBudget,
}: BudgetTabProps) {
  const [totalText, setTotalText] = useState<string>("");
  const [totalError, setTotalError] = useState<string | null>(null);
  const [totalToast, setTotalToast] = useState<string | null>(null);

  const [catInputs, setCatInputs] = useState<Record<string, string>>({});
  const [catErrors, setCatErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    const val = currentBudget?.total_limit_vnd;
    setTotalText(
      val !== null && val !== undefined
        ? String(val).replace(/\B(?=(\d{3})+(?!\d))/g, ".")
        : ""
    );
    const nextCatInputs: Record<string, string> = {};
    for (const item of currentBudget?.category_limits ?? []) {
      nextCatInputs[item.category_id] = String(item.limit_vnd).replace(
        /\B(?=(\d{3})+(?!\d))/g,
        "."
      );
    }
    setCatInputs(nextCatInputs);
    setTotalError(null);
    setCatErrors({});
  }, [activeMonth, currentBudget]);

  const prevMonthIso = shiftMonthIso(activeMonth, -1);
  const currentIsEmpty =
    (currentBudget?.total_limit_vnd === null ||
      currentBudget?.total_limit_vnd === undefined) &&
    (currentBudget?.category_limits?.length ?? 0) === 0;
  const previousHasAnyLimit =
    previousMonthBudget !== null &&
    ((previousMonthBudget.total_limit_vnd !== null &&
      previousMonthBudget.total_limit_vnd !== undefined) ||
      (previousMonthBudget.category_limits?.length ?? 0) > 0);

  const handleSaveTotal = (e: React.FormEvent) => {
    e.preventDefault();
    setTotalToast(null);
    const trimmed = totalText.trim();
    if (!trimmed) {
      setTotalError(null);
      onSetTotalBudget(activeMonth, null);
      setTotalToast("Đã chuyển tổng ngân sách tháng về trạng thái Chưa đặt.");
      return;
    }
    const parsed = parseVndInput(trimmed);
    if (parsed.error || parsed.value === null || parsed.value < 0) {
      setTotalError(
        parsed.error ?? "Ngân sách tháng phải là số nguyên VND không âm (hoặc để trống)."
      );
      return;
    }
    setTotalError(null);
    onSetTotalBudget(activeMonth, parsed.value);
    setTotalToast(
      `Đã lưu tổng ngân sách ${formatMonthVi(activeMonth)}: ${formatVnd(parsed.value)}.`
    );
  };

  const handleSaveCategoryLimit = (categoryId: ExpenseCategoryId) => {
    const raw = (catInputs[categoryId] ?? "").trim();
    if (!raw) {
      setCatErrors((prev) => {
        const next = { ...prev };
        delete next[categoryId];
        return next;
      });
      onSetCategoryLimit(activeMonth, categoryId, null);
      return;
    }
    const parsed = parseVndInput(raw);
    if (parsed.error || parsed.value === null || parsed.value < 0) {
      setCatErrors((prev) => ({
        ...prev,
        [categoryId]:
          parsed.error ?? "Hạn mức phải là số nguyên VND không âm.",
      }));
      return;
    }
    setCatErrors((prev) => {
      const next = { ...prev };
      delete next[categoryId];
      return next;
    });
    onSetCategoryLimit(activeMonth, categoryId, parsed.value);
  };

  return (
    <div className="space-y-5">
      {/* Header & total monthly budget card */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="h-5 w-5 text-[#A50064]" aria-hidden="true" />
            <h2 className="text-lg font-bold text-slate-900">
              Ngân sách {formatMonthVi(activeMonth)}
            </h2>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label="Tháng trước"
              onClick={() => onSelectMonth(prevMonthIso)}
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

        <p className="text-sm text-slate-600">
          Mỗi tháng mới độc lập — ngân sách không tự lấy từ thu nhập và không tự sao chép từ tháng cũ nếu bạn chưa đồng ý.
        </p>

        {/* Explicit copy prompt from previous month */}
        {currentIsEmpty && previousHasAnyLimit && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50 p-3.5 text-xs text-blue-950">
            <div>
              <p className="font-semibold">
                {formatMonthVi(prevMonthIso)} có cấu hình ngân sách (
                {previousMonthBudget?.total_limit_vnd !== null &&
                previousMonthBudget?.total_limit_vnd !== undefined
                  ? formatVnd(previousMonthBudget.total_limit_vnd)
                  : "chỉ hạn mức danh mục"}
                ).
              </p>
              <p className="mt-0.5 text-blue-900">
                Bạn có muốn sao chép sang {formatMonthVi(activeMonth)} không?
              </p>
            </div>
            <button
              type="button"
              onClick={() => onCopyPreviousMonthBudget(activeMonth)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-800"
            >
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Sao chép ngân sách tháng trước</span>
            </button>
          </div>
        )}

        <form onSubmit={handleSaveTotal} className="space-y-3">
          <div>
            <label
              htmlFor="budget-total-limit"
              className="block text-sm font-semibold text-slate-800"
            >
              Tổng ngân sách chi tháng (VND)
            </label>
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              <input
                id="budget-total-limit"
                type="text"
                inputMode="numeric"
                value={totalText}
                onChange={(e) => setTotalText(e.target.value)}
                placeholder="Trống = Chưa đặt (vd: 5.000.000)"
                className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3 py-2.5 text-base font-bold text-slate-900 focus:border-[#A50064] focus:outline-none"
              />
              <button
                type="submit"
                className="rounded-xl bg-[#A50064] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#850050]"
              >
                Lưu tổng ngân sách
              </button>
              <button
                type="button"
                onClick={() => {
                  setTotalText("");
                  setTotalError(null);
                  onSetTotalBudget(activeMonth, null);
                  setTotalToast("Đã bỏ tổng ngân sách tháng về Chưa đặt.");
                }}
                className="rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Xóa về Chưa đặt
              </button>
            </div>
          </div>

          {totalError && (
            <p className="text-xs font-semibold text-rose-700">{totalError}</p>
          )}
          {totalToast && (
            <p role="status" className="text-xs font-semibold text-emerald-700">
              {totalToast}
            </p>
          )}
        </form>

        {/* Current backend summary progress bar */}
        {summaryResult && (
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="font-semibold text-slate-800">
                Tổng chi đã ghi: {formatVnd(summaryResult.total_expense_vnd)}
              </span>
              {summaryResult.budget_status === "not_set" ? (
                <StatusBadge tone="info">Chưa đặt tổng ngân sách</StatusBadge>
              ) : summaryResult.budget_status === "over_budget" ? (
                <StatusBadge tone="danger">
                  Vượt trần ({formatVnd(summaryResult.remaining_budget_vnd ?? 0)})
                </StatusBadge>
              ) : summaryResult.budget_status === "at_limit" ? (
                <StatusBadge tone="warning">Vừa chạm trần 0 đ</StatusBadge>
              ) : (
                <StatusBadge tone="success">
                  Còn {formatVnd(summaryResult.remaining_budget_vnd ?? 0)}
                </StatusBadge>
              )}
            </div>
            {summaryResult.total_budget_vnd !== null &&
              summaryResult.total_budget_vnd !== undefined &&
              summaryResult.total_budget_vnd > 0 && (
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200">
                  <div
                    className={`h-full rounded-full transition-all ${
                      summaryResult.total_expense_vnd >
                      summaryResult.total_budget_vnd
                        ? "bg-rose-600"
                        : summaryResult.total_expense_vnd ===
                            summaryResult.total_budget_vnd
                          ? "bg-amber-500"
                          : "bg-[#A50064]"
                    }`}
                    style={{
                      width: `${Math.min(
                        100,
                        Math.round(
                          (summaryResult.total_expense_vnd /
                            summaryResult.total_budget_vnd) *
                            100
                        )
                      )}%`,
                    }}
                  />
                </div>
              )}
          </div>
        )}
      </section>

      {/* Optional Category Limits */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
        <div>
          <h3 className="text-base font-bold text-slate-900">
            Hạn mức từng danh mục (tùy chọn)
          </h3>
          <p className="mt-0.5 text-xs text-slate-600">
            Theo dõi độc lập theo danh mục — không cộng dồn để thay thế hoặc tự suy ra tổng ngân sách tháng.
          </p>
        </div>

        <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
          {EXPENSE_CATEGORIES.map((cat) => {
            const summaryCat = (summaryResult?.category_totals ?? []).find(
              (item) =>
                item.direction === "outflow" && item.category_id === cat.id
            );
            const spent = summaryCat?.total_vnd ?? 0;
            const remaining = summaryCat?.remaining_vnd;
            const overLimit = summaryCat?.over_limit ?? false;
            const limitSet =
              summaryCat?.limit_vnd !== null &&
              summaryCat?.limit_vnd !== undefined;

            return (
              <div
                key={cat.id}
                className="flex flex-col gap-2.5 p-3.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-44">
                  <div className="flex items-center gap-2">
                    <span
                      className="h-3 w-3 rounded-full"
                      style={{ backgroundColor: cat.colorHex }}
                      aria-hidden="true"
                    />
                    <span className="text-sm font-semibold text-slate-900">
                      {cat.label}
                    </span>
                    {overLimit && (
                      <StatusBadge tone="danger">Vượt hạn mức</StatusBadge>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-slate-600">
                    Đã chi: <strong>{formatVnd(spent)}</strong>
                    {limitSet && remaining !== null && remaining !== undefined && (
                      <>
                        {" "}
                        · Còn:{" "}
                        <strong
                          className={
                            remaining < 0 ? "text-rose-700" : "text-emerald-700"
                          }
                        >
                          {formatVnd(remaining)}
                        </strong>
                      </>
                    )}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <label htmlFor={`cat-limit-${cat.id}`} className="sr-only">
                    Hạn mức danh mục {cat.label}
                  </label>
                  <input
                    id={`cat-limit-${cat.id}`}
                    type="text"
                    inputMode="numeric"
                    value={catInputs[cat.id] ?? ""}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCatInputs((prev) => ({ ...prev, [cat.id]: val }));
                    }}
                    placeholder="Chưa đặt"
                    className="w-36 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-900 focus:border-[#A50064] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => handleSaveCategoryLimit(cat.id)}
                    className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100"
                  >
                    Lưu
                  </button>
                  {limitSet && (
                    <button
                      type="button"
                      onClick={() => {
                        setCatInputs((prev) => ({ ...prev, [cat.id]: "" }));
                        onSetCategoryLimit(activeMonth, cat.id, null);
                      }}
                      className="rounded-lg px-2 py-1.5 text-xs text-slate-500 hover:text-rose-700"
                    >
                      Bỏ
                    </button>
                  )}
                </div>

                {catErrors[cat.id] && (
                  <p className="text-xs font-medium text-rose-700">
                    {catErrors[cat.id]}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
