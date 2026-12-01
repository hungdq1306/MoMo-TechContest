import { useEffect, useState } from "react";
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Edit3,
  Plus,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
  Undo2,
} from "lucide-react";
import type {
  AnalysisResult,
  ConfirmedProduct,
  PlanSimulationResult,
  SimulationResult,
} from "../../api/types";
import { CashflowChart } from "../../components/CashflowChart";
import { StatusBadge } from "../../components/StatusBadge";
import { formatDateVi, isValidDateIso } from "../../lib/dates";
import { formatVnd, parseVndInput } from "../../lib/money";
import type { Step1Draft, Step2Draft, Step3Draft } from "../../lib/validation";

interface Step4ReportProps {
  isMockDev: boolean;
  activeScenarioId: string;
  step1Draft: Step1Draft;
  step2Draft: Step2Draft;
  step3Draft: Step3Draft;
  step2Errors: Record<string, string>;
  step3Errors: Record<string, string>;
  analysis: AnalysisResult | null;
  confirmedProduct: ConfirmedProduct | null;
  simulation: SimulationResult | null;
  simulationStale: boolean;
  hasWhatIfChanges: boolean;
  hasBaseline: boolean;
  isPending: boolean;
  saveProfileLocally: boolean;
  onUpdateStep2: (updater: (prev: Step2Draft) => Step2Draft) => void;
  onUpdateStep3: (updater: (prev: Step3Draft) => Step3Draft) => void;
  onRevertWhatIf: () => void;
  onPromoteBaseline: () => void;
  onClearSavedProfile: () => void;
  onRecalculate: () => void;
  onEditStep: (step: 1 | 2 | 3) => void;
  onReset: () => void;
}

function getPlanStatusDisplay(plan: PlanSimulationResult) {
  if (plan.status === "incomplete_terms") {
    return {
      tone: "warning" as const,
      label: "Chưa đủ phí hoặc lịch trả",
    };
  }
  if (plan.status === "unsupported_terms") {
    return {
      tone: "neutral" as const,
      label: "Điều khoản chưa được hỗ trợ",
    };
  }
  if (plan.status === "not_applicable") {
    return {
      tone: "neutral" as const,
      label: "Không áp dụng",
    };
  }
  if (plan.first_negative_date) {
    return {
      tone: "danger" as const,
      label: `Âm tiền (từ ${formatDateVi(plan.first_negative_date)})`,
    };
  }
  if (plan.first_breach_date) {
    return {
      tone: "warning" as const,
      label: `Dưới dự phòng (từ ${formatDateVi(plan.first_breach_date)})`,
    };
  }
  return {
    tone: "success" as const,
    label: "Không xuống dưới dự phòng trong mô phỏng",
  };
}

function formatPaymentScheduleSummary(plan: PlanSimulationResult): string {
  if (plan.status !== "ready") {
    return "Chưa đủ dữ liệu tạo lịch";
  }
  const schedule = plan.payment_schedule ?? [];
  if (plan.plan_code === "no_purchase" || schedule.length === 0) {
    return "Không phát sinh khoản trả mới";
  }
  if (schedule.length === 1) {
    const first = schedule[0];
    return `1 kỳ — hạn ${formatDateVi(first.due_date)} (${formatVnd(first.total_due_vnd)})`;
  }
  const first = schedule[0];
  const last = schedule[schedule.length - 1];
  const samePerInstallment = schedule.every(
    (s) => s.total_due_vnd === first.total_due_vnd
  );
  const amountDesc = samePerInstallment
    ? `${formatVnd(first.total_due_vnd)}/kỳ`
    : `${formatVnd(first.total_due_vnd)}… (kỳ cuối ${formatVnd(last.total_due_vnd)})`;
  return `${schedule.length} kỳ (${formatDateVi(first.due_date)} → ${formatDateVi(last.due_date)}) · ${amountDesc}`;
}

export function Step4Report({
  isMockDev,
  activeScenarioId,
  step1Draft,
  step2Draft,
  step3Draft,
  step2Errors,
  step3Errors,
  analysis,
  confirmedProduct,
  simulation,
  simulationStale,
  hasWhatIfChanges,
  hasBaseline,
  isPending,
  saveProfileLocally,
  onUpdateStep2,
  onUpdateStep3,
  onRevertWhatIf,
  onPromoteBaseline,
  onClearSavedProfile,
  onRecalculate,
  onEditStep,
  onReset,
}: Step4ReportProps) {
  const [expandedSchedules, setExpandedSchedules] = useState<Record<string, boolean>>({});
  const [showStaleDetails, setShowStaleDetails] = useState<boolean>(false);
  const [highlightedPlanCode, setHighlightedPlanCode] = useState<
    PlanSimulationResult["plan_code"] | null
  >(null);
  const [whatIfExpenseLabel, setWhatIfExpenseLabel] = useState<string>("");
  const [whatIfExpenseAmountText, setWhatIfExpenseAmountText] = useState<string>("");
  const [whatIfExpenseDate, setWhatIfExpenseDate] = useState<string>(
    step3Draft.purchaseDate || step3Draft.asOfDate
  );
  const [whatIfExpenseError, setWhatIfExpenseError] = useState<string | null>(null);

  useEffect(() => {
    setWhatIfExpenseDate((prev) =>
      prev || step3Draft.purchaseDate || step3Draft.asOfDate
    );
  }, [step3Draft.asOfDate, step3Draft.purchaseDate]);

  const toggleSchedule = (planCode: string) => {
    setExpandedSchedules((prev) => ({
      ...prev,
      [planCode]: !prev[planCode],
    }));
  };

  if (!simulation) {
    return (
      <section className="rounded-2xl border border-slate-200 bg-white p-6 text-center">
        <p className="text-sm text-[var(--cm-text-muted)]">
          Chưa có kết quả mô phỏng. Hãy xác nhận sản phẩm và gửi thông số tài chính ở Bước 3.
        </p>
        <button
          type="button"
          onClick={() => onEditStep(3)}
          className="mt-3 rounded-xl bg-[var(--cm-primary)] px-4 py-2 text-sm font-semibold text-white"
        >
          Sang Bước 3
        </button>
      </section>
    );
  }

  const displayedProductName =
    confirmedProduct?.product_name ??
    (step2Draft.productName.trim() || "Chưa rõ");
  const displayedVariant =
    confirmedProduct?.variant ?? (step2Draft.variant.trim() || null);
  const displayedPriceVnd =
    confirmedProduct?.confirmed_price_vnd ??
    parseVndInput(step2Draft.priceText).value;
  const firstInflowIndex = step3Draft.recurringFlows.findIndex(
    (f) => f.direction === "inflow"
  );
  const firstInflow =
    firstInflowIndex >= 0 ? step3Draft.recurringFlows[firstInflowIndex] : null;
  const validationMessages = [
    ...Object.values(step2Errors),
    ...Object.values(step3Errors),
  ].filter(Boolean);

  const handleAddWhatIfExpense = () => {
    const parsed = parseVndInput(whatIfExpenseAmountText);
    if (parsed.error) {
      setWhatIfExpenseError(parsed.error);
      return;
    }
    if (parsed.value === null || parsed.value <= 0) {
      setWhatIfExpenseError("Số tiền chi đột xuất phải là số nguyên VND dương.");
      return;
    }
    if (!isValidDateIso(whatIfExpenseDate)) {
      setWhatIfExpenseError("Ngày chi đột xuất phải đúng định dạng YYYY-MM-DD.");
      return;
    }
    const cleanLabel = whatIfExpenseLabel.trim() || "Khoản chi đột xuất What-if";
    const confirmedAmount = parsed.value;
    onUpdateStep3((prev) => ({
      ...prev,
      oneOffEvents: [
        ...prev.oneOffEvents,
        {
          event_id: `whatif_${Date.now().toString(36)}`,
          label: cleanLabel,
          direction: "outflow",
          amountText: String(confirmedAmount),
          eventDate: whatIfExpenseDate,
          category: "one_off_expense",
        },
      ],
    }));
    setWhatIfExpenseLabel("");
    setWhatIfExpenseAmountText("");
    setWhatIfExpenseError(null);
  };

  return (
    <section aria-labelledby="step4-heading" className="space-y-6">
      {/* Header tom tat */}
      <div className="rounded-2xl border border-[var(--cm-border)] bg-white p-5 shadow-xs sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="step4-heading" className="text-xl font-bold text-[var(--cm-text)]">
                Bước 4: Báo cáo cân nhắc (Nhu cầu · Bằng chứng · Dòng tiền)
              </h2>
              <StatusBadge tone={import.meta.env.DEV && isMockDev ? "warning" : "primary"}>
                {import.meta.env.DEV && isMockDev ? "DỮ LIỆU MẪU PHÁT TRIỂN" : "LIVE API"}
              </StatusBadge>
              {hasWhatIfChanges && (
                <StatusBadge tone="info">Đang thử biến thể What-if</StatusBadge>
              )}
            </div>
            <p className="mt-1.5 text-sm text-[var(--cm-text)]">
              Sản phẩm xác nhận:{" "}
              <strong>
                {displayedProductName}
                {displayedVariant ? ` (${displayedVariant})` : ""}
              </strong>{" "}
              — Giá thực trả:{" "}
              <strong className="text-[var(--cm-primary)] tabular-nums">
                {formatVnd(displayedPriceVnd)}
              </strong>
            </p>
            <p className="mt-1 text-xs text-[var(--cm-text-muted)]">
              Khung mô phỏng chung:{" "}
              <strong>
                {formatDateVi(simulation.simulation_start_date)} →{" "}
                {formatDateVi(simulation.simulation_end_date)}
              </strong>{" "}
              · Ngưỡng dự phòng:{" "}
              <strong className="tabular-nums">
                {formatVnd(simulation.reserve_floor_vnd)}
              </strong>
              {isMockDev && activeScenarioId && (
                <>
                  {" "}
                  · Ca mẫu: <code>{activeScenarioId}</code>
                </>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onEditStep(2)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
            >
              <Edit3 className="h-3.5 w-3.5" />
              Sửa giá / sản phẩm
            </button>
            <button
              type="button"
              onClick={() => onEditStep(3)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
            >
              <Edit3 className="h-3.5 w-3.5" />
              Sửa tài chính
            </button>
            {saveProfileLocally && (
              <button
                type="button"
                onClick={onClearSavedProfile}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Xóa hồ sơ đã lưu
              </button>
            )}
            <button
              type="button"
              onClick={onReset}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-white px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Bắt đầu lại
            </button>
          </div>
        </div>

        {import.meta.env.DEV && isMockDev && (
          <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            Lưu ý: Số liệu dưới đây lấy từ fixture mẫu đã xác nhận cho ca{" "}
            <code>{activeScenarioId || "mặc định"}</code>; không thay thế kết quả phân tích
            AI live hay financial engine backend.
          </p>
        )}
      </div>

      {/* Canh bao stale: an noi dung cu cho den khi user tinh lai hoac bam xem tham khao cu */}
      {simulationStale && (
        <div
          role="alert"
          className="rounded-2xl border-2 border-amber-400 bg-[var(--cm-warning-bg)] p-5 text-amber-950"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <p className="flex items-center gap-2 text-base font-bold">
                <AlertTriangle className="h-5 w-5 text-amber-800" />
                Kết quả trước đây đã hết hiệu lực (stale)
              </p>
              <p className="text-sm">
                Bạn đã thay đổi giá, sản phẩm, nguồn dữ liệu hoặc thông số tài chính sau lần mô
                phỏng trước. Kết luận và bảng số cũ đã được ẩn để tránh hiểu nhầm.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isPending}
                onClick={onRecalculate}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[var(--cm-primary)] px-4 py-2 text-sm font-semibold text-white hover:bg-[var(--cm-primary-hover)] disabled:opacity-50"
              >
                <RefreshCw className="h-4 w-4" />
                {isPending ? "Đang tính lại..." : "Tính lại theo dữ liệu mới"}
              </button>
              {hasWhatIfChanges && hasBaseline && (
                <button
                  type="button"
                  onClick={onRevertWhatIf}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-amber-500 bg-white px-3.5 py-2 text-xs font-semibold text-amber-950 hover:bg-amber-100"
                >
                  <Undo2 className="h-4 w-4" />
                  Hoàn tác về hồ sơ gốc
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowStaleDetails((v) => !v)}
                className="rounded-xl border border-amber-400 bg-white px-3 py-2 text-xs font-semibold text-amber-950 hover:bg-amber-100"
              >
                {showStaleDetails ? "Ẩn bảng cũ" : "Xem tham khảo bảng cũ"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Thu What-if thu cong nhanh ngay tai Step 4 */}
      <div className="rounded-2xl border border-[var(--cm-border)] bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="flex items-center gap-2 text-base font-bold text-[var(--cm-text)]">
              <SlidersHorizontal className="h-4 w-4 text-[var(--cm-primary)]" />
              Thử What-if nhanh (không ghi đè hồ sơ gốc cho tới khi bạn chốt)
            </h3>
            <p className="mt-0.5 text-xs text-[var(--cm-text-muted)]">
              Điều chỉnh giá sản phẩm, ngưỡng dự phòng, thu nhập chính hoặc thêm khoản chi đột
              xuất. Mọi thay đổi sẽ đánh dấu bảng số cũ hết hiệu lực cho tới khi mô phỏng lại
              hoặc hoàn tác.
            </p>
          </div>
          {hasWhatIfChanges && hasBaseline && (
            <button
              type="button"
              onClick={onRevertWhatIf}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
            >
              <Undo2 className="h-3.5 w-3.5" />
              Hoàn tác về hồ sơ gốc
            </button>
          )}
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          <div>
            <label
              htmlFor="whatif-price"
              className="block text-xs font-semibold text-[var(--cm-text)]"
            >
              Giá thực trả What-if (VND)
            </label>
            <input
              id="whatif-price"
              type="text"
              inputMode="numeric"
              value={step2Draft.priceText}
              onChange={(e) =>
                onUpdateStep2((prev) => ({
                  ...prev,
                  priceText: e.target.value,
                  isPriceConfirmed: true,
                }))
              }
              className="mt-1 w-full rounded-xl border border-[var(--cm-control-border)] px-3 py-2 text-sm tabular-nums"
            />
            {step2Errors.priceText && (
              <p className="mt-1 text-xs text-[var(--cm-danger)]" role="alert">
                {step2Errors.priceText}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="whatif-reserve"
              className="block text-xs font-semibold text-[var(--cm-text)]"
            >
              Ngưỡng dự phòng What-if (VND)
            </label>
            <input
              id="whatif-reserve"
              type="text"
              inputMode="numeric"
              value={step3Draft.reserveFloorText}
              onChange={(e) =>
                onUpdateStep3((prev) => ({
                  ...prev,
                  reserveFloorText: e.target.value,
                }))
              }
              className="mt-1 w-full rounded-xl border border-[var(--cm-control-border)] px-3 py-2 text-sm tabular-nums"
            />
            {step3Errors.reserveFloorText && (
              <p className="mt-1 text-xs text-[var(--cm-danger)]" role="alert">
                {step3Errors.reserveFloorText}
              </p>
            )}
          </div>

          <div>
            {firstInflow ? (
              <>
                <label
                  htmlFor="whatif-primary-inflow"
                  className="block text-xs font-semibold text-[var(--cm-text)]"
                >
                  {firstInflow.label} (VND/tháng)
                </label>
                <input
                  id="whatif-primary-inflow"
                  type="text"
                  inputMode="numeric"
                  value={firstInflow.amountText}
                  onChange={(e) =>
                    onUpdateStep3((prev) => ({
                      ...prev,
                      recurringFlows: prev.recurringFlows.map((flow, idx) =>
                        idx === firstInflowIndex
                          ? { ...flow, amountText: e.target.value }
                          : flow
                      ),
                    }))
                  }
                  className="mt-1 w-full rounded-xl border border-[var(--cm-control-border)] px-3 py-2 text-sm tabular-nums"
                />
              </>
            ) : (
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-[var(--cm-text-muted)]">
                Chưa có dòng thu nhập định kỳ.{" "}
                <button
                  type="button"
                  onClick={() => onEditStep(3)}
                  className="font-semibold text-[var(--cm-primary)] hover:underline"
                >
                  Thêm ở Bước 3
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Them khoan chi dot xuat What-if */}
        <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3">
          <p className="text-xs font-semibold text-[var(--cm-text)]">
            Thêm khoản chi đột xuất trong kỳ mô phỏng
          </p>
          <div className="mt-2 grid gap-2 sm:grid-cols-[1.4fr_1fr_1fr_auto]">
            <input
              id="whatif-expense-label"
              type="text"
              aria-label="Tên khoản chi đột xuất What-if"
              value={whatIfExpenseLabel}
              onChange={(e) => setWhatIfExpenseLabel(e.target.value)}
              placeholder="VD: Bảo dưỡng xe / Về quê"
              className="rounded-lg border border-[var(--cm-control-border)] bg-white px-2.5 py-1.5 text-xs"
            />
            <input
              id="whatif-expense-amount"
              type="text"
              inputMode="numeric"
              aria-label="Số tiền khoản chi đột xuất What-if (VND)"
              value={whatIfExpenseAmountText}
              onChange={(e) => setWhatIfExpenseAmountText(e.target.value)}
              placeholder="Số tiền VND (vd: 500.000)"
              className="rounded-lg border border-[var(--cm-control-border)] bg-white px-2.5 py-1.5 text-xs tabular-nums"
            />
            <input
              id="whatif-expense-date"
              type="date"
              aria-label="Ngày khoản chi đột xuất What-if"
              value={whatIfExpenseDate}
              onChange={(e) => setWhatIfExpenseDate(e.target.value)}
              className="rounded-lg border border-[var(--cm-control-border)] bg-white px-2.5 py-1.5 text-xs tabular-nums"
            />
            <button
              type="button"
              onClick={handleAddWhatIfExpense}
              className="inline-flex items-center justify-center gap-1 rounded-lg border border-[var(--cm-primary)] bg-white px-3 py-1.5 text-xs font-semibold text-[var(--cm-primary)] hover:bg-[var(--cm-primary-soft)]"
            >
              <Plus className="h-3.5 w-3.5" />
              Thêm khoản chi
            </button>
          </div>
          {whatIfExpenseError && (
            <p className="mt-1.5 text-xs text-[var(--cm-danger)]" role="alert">
              {whatIfExpenseError}
            </p>
          )}
          {step3Draft.oneOffEvents.length > 0 && (
            <ul className="mt-2 flex flex-wrap gap-2">
              {step3Draft.oneOffEvents.map((ev) => (
                <li
                  key={ev.event_id}
                  className="inline-flex items-center gap-2 rounded-full border border-slate-300 bg-white px-2.5 py-1 text-xs text-[var(--cm-text)] tabular-nums"
                >
                  <span>
                    {ev.label || "Khoản phát sinh"} ({formatDateVi(ev.eventDate)}:{" "}
                    {ev.direction === "outflow" ? "-" : "+"}
                    {formatVnd(parseVndInput(ev.amountText).value)})
                  </span>
                  <button
                    type="button"
                    aria-label={`Gỡ ${ev.label || "khoản chi"}`}
                    onClick={() =>
                      onUpdateStep3((prev) => ({
                        ...prev,
                        oneOffEvents: prev.oneOffEvents.filter(
                          (item) => item.event_id !== ev.event_id
                        ),
                      }))
                    }
                    className="text-rose-700 hover:text-rose-900"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {validationMessages.length > 0 && (
          <div
            role="alert"
            className="mt-3 rounded-xl border border-rose-200 bg-[var(--cm-danger-bg)] p-3 text-xs text-rose-900"
          >
            <strong>Cần kiểm tra lại thông số trước khi tính lại:</strong>{" "}
            {validationMessages.join(" · ")}
          </div>
        )}

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-[11px] text-[var(--cm-text-muted)]">
            {import.meta.env.DEV && isMockDev
              ? "Trong chế độ DEV (Mock), thay đổi ngoài ca mẫu cần backend live (/api/v1/simulate) hoặc bấm Hoàn tác về hồ sơ gốc."
              : "Bấm Mô phỏng lại What-if để gửi cấu hình mới tới engine tài chính."}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {hasWhatIfChanges && !simulationStale && (
              <button
                type="button"
                onClick={onPromoteBaseline}
                className="rounded-xl border border-emerald-700 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-50"
              >
                Đặt mức hiện tại làm gốc mới
              </button>
            )}
            <button
              type="button"
              disabled={isPending}
              onClick={onRecalculate}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[var(--cm-primary)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--cm-primary-hover)] disabled:opacity-50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              {isPending ? "Đang mô phỏng..." : "Mô phỏng lại What-if"}
            </button>
          </div>
        </div>
      </div>

      {(!simulationStale || showStaleDetails) && (
        <div className={simulationStale ? "opacity-75" : ""}>
          {/* Khoi 1 & 2: Nhu cau va Bang chung */}
          <div className="grid gap-5 lg:grid-cols-2">
            {/* Khoi 1: Nhu cau */}
            <div className="rounded-2xl border border-[var(--cm-border)] bg-white p-5 shadow-xs">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h3 className="text-lg font-bold text-[var(--cm-text)]">1. Nhu cầu</h3>
                <StatusBadge tone="neutral">Không chấm điểm giả</StatusBadge>
              </div>

              <dl className="space-y-1.5 text-sm">
                <div>
                  <dt className="inline font-semibold text-[var(--cm-text-muted)]">
                    Mục tiêu bạn khai báo:{" "}
                  </dt>
                  <dd className="inline text-[var(--cm-text)]">
                    {step1Draft.primaryGoal.trim() || "Chưa khai báo"}
                  </dd>
                </div>
                <div>
                  <dt className="inline font-semibold text-[var(--cm-text-muted)]">
                    Món thay thế hiện có:{" "}
                  </dt>
                  <dd className="inline text-[var(--cm-text)]">
                    {step1Draft.hasExistingAlternative === "yes"
                      ? "Đã có"
                      : step1Draft.hasExistingAlternative === "no"
                        ? "Chưa có"
                        : "Chưa rõ"}
                  </dd>
                </div>
              </dl>

              {analysis ? (
                <div className="mt-3 space-y-2 border-t border-slate-100 pt-3 text-sm">
                  <p className="font-medium text-[var(--cm-text)]">
                    {analysis.needs_assessment.fit_summary}
                  </p>
                  {(analysis.needs_assessment.reasons?.length ?? 0) > 0 && (
                    <ul className="list-disc space-y-1 pl-5 text-xs text-[var(--cm-text-muted)]">
                      {(analysis.needs_assessment.reasons ?? []).map((r, i) => (
                        <li key={i}>{r}</li>
                      ))}
                    </ul>
                  )}
                </div>
              ) : (
                <p className="mt-3 text-xs text-[var(--cm-text-muted)]">
                  Chưa có phân tích nhu cầu từ <code>/api/v1/analyze</code> trong ca này.
                </p>
              )}
            </div>

            {/* Khoi 2: Bang chung & thong tin thieu */}
            <div className="rounded-2xl border border-[var(--cm-border)] bg-white p-5 shadow-xs">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h3 className="text-lg font-bold text-[var(--cm-text)]">
                  2. Bằng chứng &amp; Thông tin thiếu
                </h3>
                <StatusBadge tone="info">Gắn nguồn rõ ràng</StatusBadge>
              </div>

              {analysis ? (
                <div className="space-y-3 text-xs">
                  {(analysis.evidence_items?.length ?? 0) > 0 && (
                    <ul className="space-y-2">
                      {(analysis.evidence_items ?? []).map((ev) => (
                        <li
                          key={ev.claim_id}
                          className="rounded-xl border border-slate-200 bg-slate-50 p-2.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-1">
                            <span className="font-bold uppercase text-slate-600">
                              {ev.topic}
                            </span>
                            <StatusBadge
                              tone={ev.provenance === "missing" ? "warning" : "info"}
                            >
                              {ev.provenance === "missing"
                                ? "Chưa có thông tin"
                                : "Đọc từ nguồn bạn gửi"}
                            </StatusBadge>
                          </div>
                          <p className="mt-1 text-sm text-[var(--cm-text)]">{ev.statement}</p>
                          <p className="mt-1 text-[11px] text-[var(--cm-text-muted)]">
                            Nguồn: {ev.evidence_refs.map((ref) => ref.source_id).join(", ")}
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}

                  {(analysis.missing_information?.length ?? 0) > 0 && (
                    <div className="rounded-xl border border-amber-200 bg-[var(--cm-warning-bg)] p-2.5 text-[var(--cm-warning)]">
                      <strong>Thông tin chưa đủ để kết luận:</strong>{" "}
                      {(analysis.missing_information ?? []).join("; ")}
                    </div>
                  )}

                  {(analysis.sources?.length ?? 0) > 0 && (
                    <details className="rounded-xl border border-slate-200 p-2.5">
                      <summary className="cursor-pointer font-semibold text-[var(--cm-text)]">
                        Xem danh sách nguồn ({analysis.sources?.length ?? 0})
                      </summary>
                      <ul className="mt-2 space-y-1 text-[11px] text-[var(--cm-text-muted)]">
                        {(analysis.sources ?? []).map((src) => (
                          <li key={src.source_id}>
                            <code>{src.source_id}</code> ({src.source_type}): {src.label}
                            {src.excerpt ? ` — "${src.excerpt}"` : ""}
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                </div>
              ) : (
                <p className="text-xs text-[var(--cm-text-muted)]">
                  {isMockDev
                    ? "Ca mẫu này tập trung vào bảng mô phỏng tài chính; chưa có danh sách claim từ "
                    : "Ca này được nhập tay trực tiếp sang Bước 2; chưa có trích xuất bằng chứng từ "}
                  <code>/analyze</code>.
                </p>
              )}
            </div>
          </div>

          {/* Khoi 3: Bang so sanh 5 phuong an dong tien */}
          <div className="mt-5 rounded-2xl border border-[var(--cm-border)] bg-white p-5 shadow-xs">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-lg font-bold text-[var(--cm-text)]">
                  3. Dòng tiền — So sánh năm phương án
                </h3>
                <p className="text-xs text-[var(--cm-text-muted)]">
                  Mỗi dòng hiển thị đúng số liệu từ response mô phỏng; không tự suy đoán lãi hay
                  khuyên chọn phương án nào.
                </p>
              </div>
              <StatusBadge
                tone={
                  simulation.overall_status === "ready" ? "success" : "warning"
                }
              >
                {simulation.overall_status === "ready"
                  ? "Đủ điều kiện cả 5 phương án"
                  : `Trạng thái: ${simulation.overall_status}`}
              </StatusBadge>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b-2 border-slate-200 text-xs font-bold uppercase tracking-wide text-[var(--cm-text-muted)]">
                    <th className="py-2.5 pr-4">Phương án</th>
                    <th className="py-2.5 pr-4">Ngày / kỳ thanh toán</th>
                    <th className="py-2.5 pr-4 text-right">Tổng tiền mua + phí</th>
                    <th className="py-2.5 pr-4 text-right">Phí đã xác nhận</th>
                    <th className="py-2.5 pr-4 text-right">Số dư thấp nhất</th>
                    <th className="py-2.5 pr-4 text-right">Số dư cuối kỳ</th>
                    <th className="py-2.5">Ảnh hưởng dự phòng &amp; Trạng thái</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {simulation.plans.map((plan) => {
                    const statusBadge = getPlanStatusDisplay(plan);
                    const hasSchedule = (plan.payment_schedule?.length ?? 0) > 0;
                    const isExpanded = Boolean(expandedSchedules[plan.plan_code]);
                    const isHighlighted = highlightedPlanCode === plan.plan_code;

                    return (
                      <tr
                        key={plan.plan_code}
                        onMouseEnter={() => setHighlightedPlanCode(plan.plan_code)}
                        onMouseLeave={() => setHighlightedPlanCode(null)}
                        className={`align-top transition-colors ${
                          isHighlighted ? "bg-[var(--cm-primary-soft)]/60" : ""
                        }`}
                      >
                        <td className="py-3 pr-4 font-bold text-[var(--cm-text)]">
                          <div>{plan.plan_label}</div>
                          {plan.is_assumed_terms && (
                            <span className="mt-1 inline-block text-[11px] font-normal text-amber-800">
                              (Điều khoản giả định)
                            </span>
                          )}
                        </td>

                        <td className="py-3 pr-4 text-xs text-[var(--cm-text)]">
                          <div>{formatPaymentScheduleSummary(plan)}</div>
                          {hasSchedule && (
                            <button
                              type="button"
                              onClick={() => toggleSchedule(plan.plan_code)}
                              className="mt-1 inline-flex items-center gap-1 font-semibold text-[var(--cm-primary)] hover:underline"
                            >
                              {isExpanded ? (
                                <>
                                  Ẩn lịch trả <ChevronUp className="h-3.5 w-3.5" />
                                </>
                              ) : (
                                <>
                                  Xem lịch trả <ChevronDown className="h-3.5 w-3.5" />
                                </>
                              )}
                            </button>
                          )}
                          {isExpanded && hasSchedule && (
                            <ul className="mt-2 space-y-1 rounded-lg border border-slate-200 bg-slate-50 p-2 text-[11px] tabular-nums">
                              {(plan.payment_schedule ?? []).map((item) => (
                                <li
                                  key={`${plan.plan_code}-${item.installment_number}`}
                                  className="flex justify-between gap-2"
                                >
                                  <span>
                                    {item.label} ({formatDateVi(item.due_date)})
                                  </span>
                                  <span className="font-semibold">
                                    {formatVnd(item.total_due_vnd)}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </td>

                        <td className="py-3 pr-4 text-right font-semibold tabular-nums">
                          {formatVnd(plan.total_cost_vnd)}
                        </td>

                        <td className="py-3 pr-4 text-right tabular-nums">
                          {formatVnd(plan.total_fee_vnd)}
                        </td>

                        <td className="py-3 pr-4 text-right tabular-nums">
                          <div className="font-semibold">{formatVnd(plan.min_balance_vnd)}</div>
                          {plan.min_balance_date && (
                            <div className="text-[11px] text-[var(--cm-text-muted)]">
                              ngày {formatDateVi(plan.min_balance_date)}
                            </div>
                          )}
                        </td>

                        <td className="py-3 pr-4 text-right font-semibold tabular-nums">
                          {formatVnd(plan.ending_balance_vnd)}
                        </td>

                        <td className="py-3">
                          <StatusBadge tone={statusBadge.tone}>{statusBadge.label}</StatusBadge>
                          {(plan.missing_fields?.length ?? 0) > 0 && (
                            <p className="mt-1 break-words text-[11px] text-amber-900">
                              Thiếu: {(plan.missing_fields ?? []).join(", ")}
                            </p>
                          )}
                          {(plan.warnings?.length ?? 0) > 0 && (
                            <p className="mt-1 text-[11px] text-[var(--cm-text-muted)]">
                              {(plan.warnings ?? []).join(" ")}
                            </p>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Gia dinh & luu y chung */}
            {((simulation.assumptions?.length ?? 0) > 0 ||
              (simulation.missing_fields?.length ?? 0) > 0) && (
              <div className="mt-4 grid gap-3 border-t border-slate-100 pt-4 text-xs sm:grid-cols-2">
                {(simulation.assumptions?.length ?? 0) > 0 && (
                  <div className="min-w-0 rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <p className="font-bold text-[var(--cm-text)]">Giả định áp dụng</p>
                    <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[var(--cm-text-muted)]">
                      {(simulation.assumptions ?? []).map((a, i) => (
                        <li key={i} className="break-words">{a}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {(simulation.missing_fields?.length ?? 0) > 0 && (
                  <div className="min-w-0 rounded-xl border border-amber-200 bg-[var(--cm-warning-bg)] p-3 text-[var(--cm-warning)]">
                    <p className="font-bold">Dữ liệu còn thiếu trong mô phỏng</p>
                    <ul className="mt-1 list-disc space-y-0.5 pl-4">
                      {(simulation.missing_fields ?? []).map((f, i) => (
                        <li key={i} className="break-all">
                          <code className="break-all">{f}</code>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}

            <div className="mt-5">
              <CashflowChart
                plans={simulation.plans}
                reserveFloorVnd={simulation.reserve_floor_vnd}
                selectedPlanCode={highlightedPlanCode}
                onSelectPlanCode={setHighlightedPlanCode}
              />
            </div>

            <p className="mt-4 text-xs text-[var(--cm-text-muted)]">
              Lưu ý đọc kết quả: Biểu đồ trên nối số dư đóng kỳ từng tháng; rủi ro chạm ngưỡng
              dự phòng giữa kỳ được xác định theo chuỗi từng ngày và hiển thị ở cột Số dư thấp
              nhất. Giao diện sử dụng 100% số liệu từ response mô phỏng, không tự suy đoán lãi.
            </p>
          </div>
        </div>
      )}
    </section>
  );
}
