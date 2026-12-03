import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ImagePlus,
  RefreshCw,
  ShoppingBag,
  Sparkles,
  Trash2,
} from "lucide-react";
import type {
  AnalysisResult,
  BudgetSummaryResponse,
  ExpenseCategoryId,
  MonthlyBudgetConfig,
  PurchaseCheckResponse,
} from "../../api/types";
import { StatusBadge } from "../../components/StatusBadge";
import { EXPENSE_CATEGORIES, getCategoryMeta } from "../../lib/categories";
import { formatDateVi, formatMonthVi } from "../../lib/dates";
import { formatVnd, parseVndInput } from "../../lib/money";
import type { ActiveDemoPersona, AppRequestError, PurchaseCheckDraft } from "./useCanMuaApp";
import { ProductUrlCapture } from "./ProductUrlCapture";

interface PurchaseCheckTabProps {
  activeMonth: string;
  todayVn: string;
  currentBudget: MonthlyBudgetConfig | null;
  summaryResult: BudgetSummaryResponse | null;
  draft: PurchaseCheckDraft;
  fieldErrors: Record<string, string>;
  imageUploadErrors: string[];
  aiAnalysis: AnalysisResult | null;
  aiStale: boolean;
  aiPending: boolean;
  aiError: AppRequestError | null;
  checkResult: PurchaseCheckResponse | null;
  checkStale: boolean;
  checkPending: boolean;
  checkError: AppRequestError | null;
  isCurrentReviewRecorded: boolean;
  recordingLock: boolean;
  onUpdateDraft: (updater: (prev: PurchaseCheckDraft) => PurchaseCheckDraft) => void;
  onUpdateAiInput: (updater: (prev: PurchaseCheckDraft) => PurchaseCheckDraft) => void;
  onAddAiImages: (files: File[]) => void;
  onRemoveAiImage: (imageId: string) => void;
  onSubmitAnalyze: () => void;
  onSubmitCheck: () => void;
  onDismissReview: () => void;
  onRecordConfirmedPurchase: (input: {
    amountVnd: number;
    occurredOn: string;
    categoryId: ExpenseCategoryId;
    note: string;
  }) => { ok: boolean; alreadyRecorded: boolean };
  onStartNewReview: () => void;
  onQuickSetTotalBudget: (month: string, totalLimitVnd: number | null) => void;
  onNavigateTab: (tab: "ledger" | "calendar" | "purchase" | "reports" | "budget") => void;
  /** Đổi ngày giả lập (hồ sơ mẫu: tua cả sổ; sổ thật: đổi ngày đánh giá, rỗng = hôm nay). */
  onChangeSimulatedDate?: (dateIso: string) => void;
  demoPersona?: ActiveDemoPersona | null;
}

type PurchaseTiming = NonNullable<PurchaseCheckResponse["timing"]>;

const TIMING_META: Record<PurchaseTiming["status"], { label: string; box: string; badge: string }> = {
  comfortable: { label: "Thoải mái", box: "border-emerald-300 bg-emerald-50/70", badge: "bg-emerald-700 text-white" },
  tight: { label: "Sát", box: "border-amber-300 bg-amber-50/80", badge: "bg-amber-500 text-white" },
  eats_into_essentials: { label: "Ăn vào tiền thiết yếu", box: "border-rose-300 bg-rose-50/80", badge: "bg-rose-700 text-white" },
  insufficient_data: { label: "Chưa đủ dữ liệu", box: "border-slate-300 bg-slate-50", badge: "bg-slate-600 text-white" },
};

const DAILY_SOURCE_LABEL: Record<PurchaseTiming["essential_daily_source"], string> = {
  user_input: "bạn nhập",
  ledger_this_month: "ước tính từ sổ tháng này",
  ledger_previous_month: "ước tính từ sổ tháng trước",
  missing: "chưa có",
};

function TimingResultCard({ timing }: { timing: PurchaseTiming }) {
  const meta = TIMING_META[timing.status];
  const money = (v: number | null | undefined) => (v === null || v === undefined ? "—" : formatVnd(v));
  return (
    <div className={`rounded-xl border-2 p-4 space-y-3 ${meta.box}`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${meta.badge}`}>{meta.label}</span>
        <span className="text-xs font-semibold uppercase tracking-wide text-slate-600">
          Cân nhắc theo thời điểm · {formatDateVi(timing.as_of_date)}
        </span>
      </div>
      <p className="text-base font-bold text-slate-900">{timing.headline}</p>
      {timing.status !== "insufficient_data" && (
        <div className="grid gap-2 text-sm sm:grid-cols-4">
          <div className="rounded-lg bg-white/80 p-2.5">
            <p className="text-[11px] text-slate-600">
              {timing.basis === "cash_on_hand" ? "Tiền đang có" : "Ngân sách còn"}
            </p>
            <p className="font-bold text-slate-900">{money(timing.starting_amount_vnd)}</p>
          </div>
          <div className="rounded-lg bg-white/80 p-2.5">
            <p className="text-[11px] text-slate-600">
              Cần giữ {timing.days_remaining} ngày tới {formatDateVi(timing.reserve_until)}
            </p>
            <p className="font-bold text-slate-900">− {money(timing.total_reserve_vnd)}</p>
            <p className="text-[11px] text-slate-500">
              {money(timing.essential_daily_vnd)}/ngày ({DAILY_SOURCE_LABEL[timing.essential_daily_source]})
              {(timing.fixed_bills_reserve_vnd ?? 0) > 0 && ` + ${money(timing.fixed_bills_reserve_vnd)} cố định`}
            </p>
          </div>
          <div className="rounded-lg bg-white/80 p-2.5">
            <p className="text-[11px] text-slate-600">Dư thật trước khi mua</p>
            <p className="font-bold text-slate-900">{money(timing.available_before_vnd)}</p>
          </div>
          <div className="rounded-lg bg-white/80 p-2.5">
            <p className="text-[11px] text-slate-600">Dư thật sau khi mua</p>
            <p className={`font-bold ${(timing.available_after_vnd ?? 0) < 0 ? "text-rose-700" : "text-slate-900"}`}>
              {money(timing.available_after_vnd)}
            </p>
            {timing.cushion_days_after !== null && timing.cushion_days_after !== undefined && (
              <p className="text-[11px] text-slate-500">
                {timing.cushion_days_after > 0 ? `≈ ${timing.cushion_days_after} ngày chi tiêu` : "chưa tới 1 ngày chi tiêu"}
              </p>
            )}
          </div>
        </div>
      )}
      {(timing.explanation?.length ?? 0) > 0 && (
        <ul className="list-disc space-y-0.5 pl-5 text-xs text-slate-700">
          {(timing.explanation ?? []).map((line, idx) => (
            <li key={idx}>{line}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

type InstallmentBlock = NonNullable<PurchaseCheckResponse["installment"]>;

const PLAN_META: Record<NonNullable<InstallmentBlock["plans"]>[number]["status"], { label: string; box: string; badge: string }> = {
  affordable: { label: "Trả được", box: "border-emerald-300 bg-emerald-50/70", badge: "bg-emerald-700 text-white" },
  tight: { label: "Sát", box: "border-amber-300 bg-amber-50/80", badge: "bg-amber-500 text-white" },
  not_affordable: { label: "Không nên", box: "border-rose-300 bg-rose-50/80", badge: "bg-rose-700 text-white" },
  insufficient_data: { label: "Thiếu dữ liệu", box: "border-slate-300 bg-slate-50", badge: "bg-slate-600 text-white" },
};

const INCOME_SOURCE_LABEL: Record<InstallmentBlock["income_source"], string> = {
  user_input: "bạn nhập",
  ledger_previous_month: "theo sổ tháng trước",
  ledger_this_month: "theo sổ tháng này",
  missing: "chưa có",
};

function InstallmentResultCard({ block }: { block: InstallmentBlock }) {
  const money = (v: number | null | undefined) => (v === null || v === undefined ? "—" : formatVnd(v));
  return (
    <div className="rounded-xl border-2 border-indigo-200 bg-indigo-50/40 p-4 space-y-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-indigo-900">Trả góp 3 · 6 · 12 tháng</p>
      <div className="grid gap-2 text-sm sm:grid-cols-4">
        <div className="rounded-lg bg-white/80 p-2.5">
          <p className="text-[11px] text-slate-600">Thu nhập/tháng ({INCOME_SOURCE_LABEL[block.income_source]})</p>
          <p className="font-bold text-slate-900">{money(block.monthly_income_vnd)}</p>
        </div>
        <div className="rounded-lg bg-white/80 p-2.5">
          <p className="text-[11px] text-slate-600">Sinh hoạt + cố định/tháng</p>
          <p className="font-bold text-slate-900">
            {block.monthly_essential_vnd === null || block.monthly_essential_vnd === undefined
              ? "—"
              : formatVnd(block.monthly_essential_vnd + (block.monthly_fixed_vnd ?? 0))}
          </p>
        </div>
        <div className="rounded-lg bg-white/80 p-2.5">
          <p className="text-[11px] text-slate-600">Dư mỗi tháng trước khi góp</p>
          <p className="font-bold text-slate-900">{money(block.monthly_free_cashflow_vnd)}</p>
        </div>
        <div className="rounded-lg bg-white/80 p-2.5">
          <p className="text-[11px] text-slate-600">Thu nhập còn ổn định</p>
          <p className="font-bold text-slate-900">
            {block.income_stable_months === null || block.income_stable_months === undefined
              ? "Chưa khai"
              : `${block.income_stable_months} tháng`}
          </p>
        </div>
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        {(block.plans ?? []).map((plan) => {
          const meta = PLAN_META[plan.status];
          return (
            <div key={plan.term_months} className={`rounded-xl border-2 p-3 space-y-2 ${meta.box}`}>
              <div className="flex items-center justify-between">
                <p className="text-base font-extrabold text-slate-900">{plan.term_months} tháng</p>
                <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${meta.badge}`}>{meta.label}</span>
              </div>
              <p className="text-xl font-bold text-slate-900">
                {money(plan.monthly_payment_vnd)}
                <span className="text-xs font-medium text-slate-600"> /tháng</span>
              </p>
              <dl className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-[11px] text-slate-700">
                <dt>Tổng phải trả</dt>
                <dd className="text-right font-semibold">{money(plan.total_cost_vnd)}</dd>
                <dt>Phí/lãi</dt>
                <dd className="text-right font-semibold">{money(plan.total_fee_vnd)}</dd>
                <dt>Góp / thu nhập</dt>
                <dd className="text-right font-semibold">
                  {plan.payment_to_income_bps === null || plan.payment_to_income_bps === undefined
                    ? "—"
                    : `${(plan.payment_to_income_bps / 100).toFixed(1).replace(".", ",")}%`}
                </dd>
                <dt>Còn dư/tháng</dt>
                <dd className={`text-right font-semibold ${(plan.monthly_left_after_payment_vnd ?? 0) < 0 ? "text-rose-700" : ""}`}>
                  {money(plan.monthly_left_after_payment_vnd)}
                </dd>
                {(plan.months_after_income_stop ?? 0) > 0 && (
                  <>
                    <dt className="text-rose-800">Tháng góp khi hết thu nhập</dt>
                    <dd className="text-right font-semibold text-rose-800">{plan.months_after_income_stop}</dd>
                  </>
                )}
              </dl>
              <p className="text-xs font-semibold text-slate-900">{plan.headline}</p>
              {(plan.explanation?.length ?? 0) > 0 && (
                <ul className="list-disc space-y-0.5 pl-4 text-[11px] text-slate-600">
                  {(plan.explanation ?? []).map((line, idx) => (
                    <li key={idx}>{line}</li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>
      {(block.notes?.length ?? 0) > 0 && (
        <ul className="list-disc space-y-0.5 pl-5 text-[11px] text-slate-600">
          {(block.notes ?? []).map((n, idx) => (
            <li key={idx}>{n}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

function InstallmentInputs({
  draft,
  fieldErrors,
  onUpdateDraft,
}: {
  draft: PurchaseCheckDraft;
  fieldErrors: Record<string, string>;
  onUpdateDraft: (updater: (prev: PurchaseCheckDraft) => PurchaseCheckDraft) => void;
}) {
  const set = (key: keyof PurchaseCheckDraft, value: string | boolean) =>
    onUpdateDraft((prev) => ({ ...prev, [key]: value }));
  const chip = (active: boolean) =>
    `rounded-lg border px-2 py-1 text-[11px] font-semibold ${
      active ? "border-indigo-600 bg-indigo-600 text-white" : "border-indigo-200 bg-white text-indigo-900 hover:bg-indigo-50"
    }`;
  const input =
    "mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#A50064] focus:outline-none";
  return (
    <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-4 space-y-3">
      <label className="flex items-center gap-2 text-sm font-bold text-slate-900">
        <input
          type="checkbox"
          checked={Boolean(draft.installmentEnabled)}
          onChange={(e) => set("installmentEnabled", e.target.checked)}
          className="h-4 w-4 accent-indigo-700"
        />
        Cân nhắc trả góp 3 · 6 · 12 tháng (tùy chọn)
      </label>
      <p className="text-xs text-slate-600">
        Món giá trị cao có thể trả góp. App so tiền góp mỗi tháng với phần dư sau sinh hoạt, và kiểm tra nếu kỳ góp dài hơn thời
        gian thu nhập còn ổn định thì tiền tiết kiệm có đủ trả nốt không.
      </p>
      {draft.installmentEnabled && (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-xs font-semibold text-slate-700">
            Trả trước (VND)
            <input inputMode="numeric" value={draft.downPaymentText ?? ""} placeholder="VD: 8.000.000 (để trống = 0)"
              onChange={(e) => set("downPaymentText", e.target.value)} className={input} />
            {fieldErrors.downPaymentText && <span className="mt-1 block font-medium text-rose-700">{fieldErrors.downPaymentText}</span>}
          </label>
          <div className="text-xs font-semibold text-slate-700">
            Phí/lãi mỗi tháng trên số tiền vay (%)
            <div className="mt-1 flex gap-2">
              <input inputMode="decimal" value={draft.feeRateText ?? ""} placeholder="Chưa biết"
                onChange={(e) => set("feeRateText", e.target.value)} className={`${input} mt-0`} aria-label="Phí mỗi tháng (%)" />
            </div>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {([["0", "0% (góp 0%)"], ["1,5", "1,5%"], ["3", "3% (Ví Trả Sau)"]] as const).map(([v, label]) => (
                <button key={v} type="button" className={chip((draft.feeRateText ?? "") === v)} onClick={() => set("feeRateText", v)}>
                  {label}
                </button>
              ))}
            </div>
            {fieldErrors.feeRateText && <span className="mt-1 block font-medium text-rose-700">{fieldErrors.feeRateText}</span>}
          </div>
          <label className="text-xs font-semibold text-slate-700">
            Thu nhập mỗi tháng (VND)
            <input inputMode="numeric" value={draft.monthlyIncomeText ?? ""} placeholder="Để trống: lấy từ sổ"
              onChange={(e) => set("monthlyIncomeText", e.target.value)} className={input} />
            {fieldErrors.monthlyIncomeText && <span className="mt-1 block font-medium text-rose-700">{fieldErrors.monthlyIncomeText}</span>}
          </label>
          <div className="text-xs font-semibold text-slate-700">
            Thu nhập còn ổn định trong bao lâu? (tháng)
            <input inputMode="numeric" value={draft.incomeStableMonthsText ?? ""} placeholder="VD: hợp đồng còn 6 tháng"
              onChange={(e) => set("incomeStableMonthsText", e.target.value)} className={input} aria-label="Số tháng thu nhập ổn định" />
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {([["3", "3 tháng"], ["6", "6 tháng"], ["12", "12 tháng"], ["36", "Lâu dài"]] as const).map(([v, label]) => (
                <button key={v} type="button" className={chip((draft.incomeStableMonthsText ?? "") === v)}
                  onClick={() => set("incomeStableMonthsText", v)}>
                  {label}
                </button>
              ))}
            </div>
            {fieldErrors.incomeStableMonthsText && (
              <span className="mt-1 block font-medium text-rose-700">{fieldErrors.incomeStableMonthsText}</span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function SimulatedDateControl({
  activeMonth,
  todayVn,
  value,
  demoPersona,
  onChange,
}: {
  activeMonth: string;
  todayVn: string;
  value: string;
  demoPersona: ActiveDemoPersona | null;
  onChange: (dateIso: string) => void;
}) {
  const daysInMonth = new Date(
    Date.UTC(Number(activeMonth.slice(0, 4)), Number(activeMonth.slice(5, 7)), 0)
  ).getUTCDate();
  const toIso = (day: number) => `${activeMonth}-${String(Math.min(Math.max(day, 1), daysInMonth)).padStart(2, "0")}`;
  const effective = value || (todayVn.startsWith(activeMonth) ? todayVn : toIso(1));
  const currentDay = Number(effective.slice(8, 10));
  const quickDays: Array<[string, number]> = [
    ["Đầu tháng", 3],
    ["Giữa tháng", 15],
    ["Cuối tháng", daysInMonth - 3],
  ];
  return (
    <div className="rounded-lg border border-violet-200 bg-white/80 p-3 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor="pc-sim-day" className="text-xs font-semibold text-slate-800">
          {demoPersona ? "Ngày giả lập (hồ sơ mẫu)" : "Đánh giá vào ngày"}:{" "}
          <span className="text-sm font-bold text-violet-800">{formatDateVi(effective)}</span>
          {!value && !demoPersona && <span className="ml-1 font-normal text-slate-500">(hôm nay)</span>}
        </label>
        <div className="flex flex-wrap gap-1.5">
          {quickDays.map(([label, day]) => (
            <button
              key={label}
              type="button"
              onClick={() => onChange(toIso(day))}
              className={`rounded-lg border px-2 py-1 text-[11px] font-semibold ${
                currentDay === Math.min(day, daysInMonth)
                  ? "border-violet-600 bg-violet-600 text-white"
                  : "border-violet-200 bg-white text-violet-900 hover:bg-violet-50"
              }`}
            >
              {label} ({Math.min(day, daysInMonth)})
            </button>
          ))}
          <button
            type="button"
            onClick={() => onChange("")}
            className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
          >
            {demoPersona ? "Về ngày mặc định" : "Hôm nay"}
          </button>
        </div>
      </div>
      <input
        id="pc-sim-day"
        type="range"
        min={1}
        max={daysInMonth}
        step={1}
        value={currentDay}
        onChange={(e) => onChange(toIso(Number(e.target.value)))}
        className="w-full accent-violet-700"
        aria-valuetext={formatDateVi(effective)}
      />
      <div className="flex justify-between text-[10px] text-slate-500">
        <span>01</span>
        <span>{daysInMonth}</span>
      </div>
      <p className="text-[11px] text-slate-600">
        {demoPersona
          ? "Kéo để tua cả tháng: sổ chỉ gồm các khoản tới ngày đã chọn, tiền đang có tự tính lại, qua ngày lương thì giữ tiền tới kỳ lương sau."
          : "Các khoản ghi sau ngày đã chọn không được tính. Tiền đang có giữ nguyên số bạn nhập."}
        {demoPersona?.lastEntryDay !== null &&
          demoPersona?.lastEntryDay !== undefined &&
          currentDay > demoPersona.lastEntryDay &&
          ` Sổ mẫu chỉ có dữ liệu tới ngày ${demoPersona.lastEntryDay}, sau đó coi như chưa chi thêm.`}
      </p>
    </div>
  );
}

const EVIDENCE_TOPIC_META: Record<
  NonNullable<AnalysisResult["evidence_items"]>[number]["topic"],
  { label: string; tone: "neutral" | "info" | "success" | "warning" | "danger" }
> = {
  reviews_or_feedback: { label: "Bình luận / Đánh giá", tone: "info" },
  warranty: { label: "Bảo hành", tone: "success" },
  seller_policy: { label: "Chính sách bán hàng", tone: "warning" },
  specs: { label: "Thông số", tone: "neutral" },
  price: { label: "Giá cả", tone: "info" },
  other: { label: "Khác", tone: "neutral" },
};

function getStatusBadgeMeta(status: PurchaseCheckResponse["status"]): {
  tone: "neutral" | "info" | "success" | "warning" | "danger";
  label: string;
} {
  switch (status) {
    case "within_budget":
      return { tone: "success", label: "Trong ngân sách" };
    case "at_limit":
      return { tone: "warning", label: "Vừa chạm trần 0 đ" };
    case "over_budget":
      return { tone: "danger", label: "Vượt ngân sách tháng" };
    case "budget_not_set":
      return { tone: "info", label: "Chưa đặt ngân sách tháng" };
    case "needs_price_confirmation":
      return { tone: "warning", label: "Cần xác nhận giá" };
  }
}

export function PurchaseCheckTab({
  activeMonth,
  todayVn,
  currentBudget,
  summaryResult,
  draft,
  fieldErrors,
  imageUploadErrors,
  aiAnalysis,
  aiStale,
  aiPending,
  aiError,
  checkResult,
  checkStale,
  checkPending,
  checkError,
  isCurrentReviewRecorded,
  recordingLock,
  onUpdateDraft,
  onUpdateAiInput,
  onAddAiImages,
  onRemoveAiImage,
  onSubmitAnalyze,
  onSubmitCheck,
  onDismissReview,
  onRecordConfirmedPurchase,
  onStartNewReview,
  onQuickSetTotalBudget,
  onNavigateTab,
  onChangeSimulatedDate,
  demoPersona = null,
}: PurchaseCheckTabProps) {
  const [aiExpanded, setAiExpanded] = useState<boolean>(false);
  const prevImageCountRef = useRef<number>(draft.aiImages.length);
  const [quickBudgetText, setQuickBudgetText] = useState<string>("");
  const [quickBudgetError, setQuickBudgetError] = useState<string | null>(null);
  const [quickBudgetSaved, setQuickBudgetSaved] = useState<string | null>(null);

  const [recordConfirmOpen, setRecordConfirmOpen] = useState<boolean>(false);
  const [recordAmountText, setRecordAmountText] = useState<string>("");
  const [recordDate, setRecordDate] = useState<string>(todayVn);
  const [recordCategory, setRecordCategory] = useState<ExpenseCategoryId>("other_expense");
  const [recordNote, setRecordNote] = useState<string>("");
  const [recordError, setRecordError] = useState<string | null>(null);
  const [recordFeedback, setRecordFeedback] = useState<string | null>(null);

  const hasBudgetSet =
    currentBudget?.total_limit_vnd !== null &&
    currentBudget?.total_limit_vnd !== undefined;

  useEffect(() => {
    setRecordConfirmOpen(false);
    setRecordError(null);
    setRecordFeedback(null);
  }, [draft.reviewId]);

  useEffect(() => {
    const addedImages = draft.aiImages.length > prevImageCountRef.current;
    prevImageCountRef.current = draft.aiImages.length;
    if (aiPending || aiAnalysis || aiError || addedImages) {
      setAiExpanded(true);
    }
  }, [aiPending, aiAnalysis, aiError, draft.aiImages.length]);

  const parsedDraftPrice = parseVndInput(draft.priceText);

  const handleSaveQuickBudget = (e: React.FormEvent) => {
    e.preventDefault();
    setQuickBudgetSaved(null);
    const trimmed = quickBudgetText.trim();
    if (!trimmed) {
      setQuickBudgetError("Nhập số tiền ngân sách tháng (hoặc nhập 0 nếu giới hạn 0 đ).");
      return;
    }
    const parsed = parseVndInput(trimmed);
    if (parsed.error || parsed.value === null || parsed.value < 0) {
      setQuickBudgetError(parsed.error ?? "Số tiền ngân sách phải là số nguyên không âm.");
      return;
    }
    setQuickBudgetError(null);
    onQuickSetTotalBudget(activeMonth, parsed.value);
    setQuickBudgetSaved(`Đã đặt ngân sách ${formatMonthVi(activeMonth)}: ${formatVnd(parsed.value)}.`);
    setQuickBudgetText("");
  };

  const openRecordDraftBox = () => {
    if (isCurrentReviewRecorded) return;
    setRecordAmountText(draft.priceText);
    const defaultDate = todayVn.startsWith(`${activeMonth}-`)
      ? todayVn
      : `${activeMonth}-01`;
    setRecordDate(defaultDate);
    setRecordCategory(draft.categoryId || "other_expense");
    const productDesc = draft.variant.trim()
      ? `${draft.productName.trim()} (${draft.variant.trim()})`
      : draft.productName.trim();
    setRecordNote(productDesc || "Mua hàng đã cân nhắc");
    setRecordError(null);
    setRecordFeedback(null);
    setRecordConfirmOpen(true);
  };

  const handleConfirmRecordExpense = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseVndInput(recordAmountText);
    if (parsed.error || parsed.value === null || parsed.value <= 0) {
      setRecordError(parsed.error ?? "Số tiền ghi sổ chi phải là số nguyên lớn hơn 0.");
      return;
    }
    const res = onRecordConfirmedPurchase({
      amountVnd: parsed.value,
      occurredOn: recordDate,
      categoryId: recordCategory,
      note: recordNote.trim(),
    });
    if (res.ok) {
      setRecordConfirmOpen(false);
      setRecordFeedback(
        `Đã ghi khoản chi ${formatVnd(parsed.value)} (${getCategoryMeta(recordCategory).label}) vào sổ ${formatDateVi(recordDate)}.`
      );
    } else if (res.alreadyRecorded) {
      setRecordConfirmOpen(false);
      setRecordError("Lượt Cân mua này đã được ghi khoản chi trước đó (chống ghi trùng).");
    } else {
      setRecordError("Dữ liệu khoản chi không hợp lệ. Kiểm tra lại số tiền và ngày.");
    }
  };

  const statusMeta = checkResult ? getStatusBadgeMeta(checkResult.status) : null;

  return (
    <div className="space-y-5">
      {/* Context header card */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <ShoppingBag className="h-5 w-5 text-[#A50064]" aria-hidden="true" />
              <h2 className="text-lg font-bold text-slate-900">
                Cân mua trước khi chi ({formatMonthVi(activeMonth)})
              </h2>
            </div>
            <p className="mt-1 text-sm text-slate-600">
              Đối chiếu món định mua với tổng chi đã ghi và ngân sách tháng — nhập tay chạy trực tiếp không cần AI key.
            </p>
          </div>
          <button
            type="button"
            onClick={onStartNewReview}
            className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            + Xét món mới
          </button>
        </div>

        {/* Live ledger & budget strip */}
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <p className="text-xs font-medium text-slate-600">Đã chi theo sổ</p>
            <p className="mt-1 text-base font-bold text-slate-900">
              {summaryResult ? formatVnd(summaryResult.total_expense_vnd) : "Đang đồng bộ..."}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <p className="text-xs font-medium text-slate-600">Ngân sách tháng</p>
            <p className="mt-1 text-base font-bold text-slate-900">
              {hasBudgetSet
                ? formatVnd(currentBudget?.total_limit_vnd ?? 0)
                : "Chưa đặt"}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <p className="text-xs font-medium text-slate-600">Còn lại hiện tại</p>
            <p
              className={`mt-1 text-base font-bold ${
                summaryResult?.remaining_budget_vnd !== null &&
                summaryResult?.remaining_budget_vnd !== undefined &&
                summaryResult.remaining_budget_vnd < 0
                  ? "text-rose-700"
                  : "text-emerald-700"
              }`}
            >
              {summaryResult?.remaining_budget_vnd !== null &&
              summaryResult?.remaining_budget_vnd !== undefined
                ? formatVnd(summaryResult.remaining_budget_vnd)
                : "—"}
            </p>
          </div>
        </div>

        {/* Inline 1-box quick budget setup if budget is null */}
        {!hasBudgetSet && (
          <form
            onSubmit={handleSaveQuickBudget}
            className="mt-4 rounded-xl border border-pink-200 bg-pink-50/70 p-3.5"
          >
            <p className="text-xs font-semibold text-[#850050]">
              Tháng này chưa có tổng ngân sách — bạn có thể đặt nhanh 1 ô ngay tại đây (không bắt buộc):
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <label htmlFor="pc-quick-budget" className="sr-only">
                Đặt nhanh tổng ngân sách tháng
              </label>
              <input
                id="pc-quick-budget"
                type="text"
                inputMode="numeric"
                value={quickBudgetText}
                onChange={(e) => setQuickBudgetText(e.target.value)}
                placeholder="Vd: 5.000.000"
                className="min-w-0 flex-1 rounded-lg border border-pink-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#A50064] focus:outline-none"
              />
              <button
                type="submit"
                className="rounded-lg bg-[#A50064] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#850050]"
              >
                Lưu ngân sách nhanh
              </button>
            </div>
            {quickBudgetError && (
              <p className="mt-1.5 text-xs font-medium text-rose-700">{quickBudgetError}</p>
            )}
            {quickBudgetSaved && (
              <p className="mt-1.5 text-xs font-medium text-emerald-700">{quickBudgetSaved}</p>
            )}
          </form>
        )}
      </section>

      {/* Main Product & Needs Form */}
      <ProductUrlCapture draft={draft} onUpdate={onUpdateAiInput} />
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="pc-product-name"
                className="block text-sm font-semibold text-slate-800"
              >
                Tên món định mua *
              </label>
              <input
                id="pc-product-name"
                type="text"
                value={draft.productName}
                onChange={(e) => {
                  const val = e.target.value;
                  onUpdateDraft((prev) => ({
                    ...prev,
                    productName: val,
                  }));
                }}
                placeholder="Ví dụ: Khóa học tiếng Anh, Nồi chiên..."
                className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm text-slate-900 focus:border-[#A50064] focus:outline-none"
              />
              {fieldErrors.productName && (
                <p className="mt-1 text-xs font-medium text-rose-700">
                  {fieldErrors.productName}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="pc-variant"
                className="block text-sm font-semibold text-slate-800"
              >
                Phiên bản / ghi chú ngắn (tùy chọn)
              </label>
              <input
                id="pc-variant"
                type="text"
                value={draft.variant}
                onChange={(e) => {
                  const val = e.target.value;
                  onUpdateDraft((prev) => ({
                    ...prev,
                    variant: val,
                  }));
                }}
                placeholder="Ví dụ: Gói 3 tháng, bản 256GB..."
                className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm text-slate-900 focus:border-[#A50064] focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="pc-price-vnd"
                className="block text-sm font-semibold text-slate-800"
              >
                Giá thực trả (VND)
              </label>
              <input
                id="pc-price-vnd"
                type="text"
                inputMode="numeric"
                value={draft.priceText}
                onChange={(e) => {
                  const val = e.target.value;
                  onUpdateDraft((prev) => ({
                    ...prev,
                    priceText: val,
                    isPriceConfirmed: false,
                  }));
                }}
                placeholder="Ví dụ: 900.000"
                className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-base font-bold text-slate-900 focus:border-[#A50064] focus:outline-none"
              />
              {parsedDraftPrice.value !== null && (
                <p className="mt-1 text-xs text-slate-600">
                  Diễn giải:{" "}
                  <span className="font-semibold text-slate-900">
                    {formatVnd(parsedDraftPrice.value)}
                  </span>
                </p>
              )}
              {fieldErrors.priceText && (
                <p className="mt-1 text-xs font-medium text-rose-700">
                  {fieldErrors.priceText}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="pc-category-id"
                className="block text-sm font-semibold text-slate-800"
              >
                Danh mục dự kiến (tùy chọn)
              </label>
              <select
                id="pc-category-id"
                value={draft.categoryId}
                onChange={(e) => {
                  const val = e.target.value as ExpenseCategoryId | "";
                  onUpdateDraft((prev) => ({
                    ...prev,
                    categoryId: val,
                  }));
                }}
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-[#A50064] focus:outline-none"
              >
                <option value="">-- Không xét hạn mức danh mục --</option>
                {EXPENSE_CATEGORIES.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <label
            htmlFor="pc-confirm-price"
            className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-sm text-slate-800"
          >
            <input
              id="pc-confirm-price"
              type="checkbox"
              checked={draft.isPriceConfirmed}
              onChange={(e) => {
                const checked = e.target.checked;
                onUpdateDraft((prev) => ({
                  ...prev,
                  isPriceConfirmed: checked,
                }));
              }}
              className="mt-0.5 h-4 w-4 rounded border-slate-400 accent-[#A50064]"
            />
            <span>
              <strong className="font-semibold">
                Tôi xác nhận đúng số tiền cuối cùng cần trả
              </strong>{" "}
              (đã tính giảm giá & phí ship; chỉ khi tích mới trừ giả định vào ngân sách).
            </span>
          </label>

          {/* Compact optional needs context */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
              Bối cảnh nhu cầu (tùy chọn — có thể để &ldquo;Chưa rõ&rdquo;)
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label
                  htmlFor="pc-usage-purpose"
                  className="block text-xs font-medium text-slate-700"
                >
                  Mục đích sử dụng
                </label>
                <input
                  id="pc-usage-purpose"
                  type="text"
                  value={draft.usagePurpose}
                  onChange={(e) => {
                    const val = e.target.value;
                    onUpdateDraft((prev) => ({
                      ...prev,
                      usagePurpose: val,
                    }));
                  }}
                  placeholder="Ví dụ: Học kỹ năng mới"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-[#A50064] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="pc-existing-alt"
                  className="block text-xs font-medium text-slate-700"
                >
                  Đã có món thay thế dùng tạm?
                </label>
                <select
                  id="pc-existing-alt"
                  value={draft.hasExistingAlternative}
                  onChange={(e) => {
                    const val = e.target.value as "yes" | "no" | "unknown";
                    onUpdateDraft((prev) => ({
                      ...prev,
                      hasExistingAlternative: val,
                    }));
                  }}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-[#A50064] focus:outline-none"
                >
                  <option value="unknown">Chưa rõ</option>
                  <option value="yes">Đã có món thay thế</option>
                  <option value="no">Chưa có</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="pc-urgency"
                  className="block text-xs font-medium text-slate-700"
                >
                  Mức độ gấp
                </label>
                <select
                  id="pc-urgency"
                  value={draft.urgency}
                  onChange={(e) => {
                    const val = e.target.value as "urgent" | "can_wait" | "unknown";
                    onUpdateDraft((prev) => ({
                      ...prev,
                      urgency: val,
                    }));
                  }}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-[#A50064] focus:outline-none"
                >
                  <option value="unknown">Chưa rõ</option>
                  <option value="can_wait">Có thể chờ / gom thêm</option>
                  <option value="urgent">Cần gấp ngay</option>
                </select>
              </div>
            </div>
          </div>

          {/* Collapsible optional AI pre-fill */}
          <div className="rounded-xl border border-slate-200 bg-white">
            <button
              type="button"
              onClick={() => setAiExpanded((v) => !v)}
              aria-expanded={aiExpanded}
              className="flex w-full items-center justify-between px-4 py-3 text-left text-sm font-semibold text-slate-800 hover:bg-slate-50"
            >
              <span className="inline-flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-[#A50064]" aria-hidden="true" />
                Điền nháp bằng AI từ mô tả / ảnh chụp (bình luận &amp; nhu cầu — không bắt buộc)
              </span>
              {aiExpanded ? (
                <ChevronUp className="h-4 w-4 text-slate-500" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-4 w-4 text-slate-500" aria-hidden="true" />
              )}
            </button>

            {aiExpanded && (
              <div className="border-t border-slate-200 p-4 space-y-3">
                <p className="text-xs text-slate-600">
                  Dán mô tả sản phẩm, chính sách bảo hành, bình luận/đánh giá người mua hoặc tải tối đa 3 ảnh chụp màn hình để AI tóm tắt rủi ro, đối chiếu nhu cầu và gợi ý giá. Ảnh chỉ xử lý trong phiên làm việc, không lưu vào trình duyệt.
                </p>
                <div>
                  <label
                    htmlFor="pc-ai-text"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Mô tả / tin bán sản phẩm
                  </label>
                  <textarea
                    id="pc-ai-text"
                    rows={3}
                    value={draft.aiText}
                    onChange={(e) => {
                      const val = e.target.value;
                      onUpdateAiInput((prev) => ({
                        ...prev,
                        aiText: val,
                      }));
                    }}
                    placeholder="Dán thông tin sản phẩm, giá niêm yết, mã giảm, bảo hành hoặc bình luận người mua..."
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-[#A50064] focus:outline-none"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100">
                    <ImagePlus className="h-4 w-4 text-slate-600" aria-hidden="true" />
                    <span>Chọn ảnh (tối đa 3)</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      multiple
                      className="sr-only"
                      onChange={(e) => {
                        const files = Array.from(e.target.files ?? []);
                        if (files.length > 0) {
                          onAddAiImages(files);
                        }
                        e.target.value = "";
                      }}
                    />
                  </label>

                  <button
                    type="button"
                    disabled={aiPending}
                    onClick={onSubmitAnalyze}
                    className="rounded-xl border border-[#A50064] bg-pink-50 px-3.5 py-2 text-xs font-semibold text-[#850050] hover:bg-pink-100 disabled:opacity-60"
                  >
                    {aiPending ? "Đang trích xuất..." : "AI trích xuất nháp"}
                  </button>
                </div>

                {fieldErrors.aiSources && (
                  <p className="text-xs font-medium text-rose-700">
                    {fieldErrors.aiSources}
                  </p>
                )}

                {imageUploadErrors.length > 0 && (
                  <div className="rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-900">
                    {imageUploadErrors.map((errMsg, idx) => (
                      <p key={idx}>{errMsg}</p>
                    ))}
                  </div>
                )}

                {draft.aiImages.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {draft.aiImages.map((img) => (
                      <div
                        key={img.image_id}
                        className="relative flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-1.5 pr-7 text-xs"
                      >
                        <img
                          src={img.previewUrl}
                          alt={img.filename}
                          className="h-10 w-10 rounded object-cover"
                        />
                        <span className="max-w-28 truncate text-slate-700">
                          {img.filename}
                        </span>
                        <button
                          type="button"
                          onClick={() => onRemoveAiImage(img.image_id)}
                          aria-label={`Xóa ảnh ${img.filename}`}
                          className="absolute right-1 top-1 rounded p-0.5 text-slate-500 hover:text-rose-700"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {aiError && (
                  <div
                    role="alert"
                    className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950"
                  >
                    <p className="font-semibold">
                      AI trích xuất hiện chưa khả dụng ({aiError.code ?? "LIVE_UNAVAILABLE"})
                    </p>
                    <p className="mt-1">{aiError.message}</p>
                    <p className="mt-1 font-medium">
                      Bạn vẫn nhập tên & giá thực trả trực tiếp phía trên và nhấn &ldquo;Kiểm tra Cân mua&rdquo; bình thường.
                    </p>
                  </div>
                )}

                {aiStale && (
                  <div className="rounded-xl border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-900">
                    Mô tả/ảnh đầu vào đã thay đổi — nháp AI trước đó đã cũ, hãy chạy lại nếu muốn cập nhật.
                  </div>
                )}

                {aiAnalysis && !aiStale && (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5 text-xs text-slate-800 space-y-3">
                    <p className="font-semibold text-emerald-900">
                      {draft.isPriceConfirmed
                        ? "AI đã phân tích thông tin bổ sung; giữ nguyên tên, phiên bản và giá bạn đã xác nhận."
                        : "AI đã điền nháp vào ô sản phẩm — vui lòng kiểm tra lại và tích xác nhận giá trước khi tính."}
                    </p>

                    {aiAnalysis.needs_assessment && (
                      <div className="rounded-lg border border-emerald-200 bg-white p-2.5 space-y-1.5">
                        <p className="font-semibold text-slate-900">
                          Đánh giá mức độ phù hợp nhu cầu
                        </p>
                        <p className="text-slate-800">
                          {aiAnalysis.needs_assessment.fit_summary}
                        </p>
                        {(aiAnalysis.needs_assessment.reasons?.length ?? 0) > 0 && (
                          <ul className="list-disc pl-4 space-y-0.5 text-slate-700">
                            {(aiAnalysis.needs_assessment.reasons ?? []).map((reason, idx) => (
                              <li key={idx}>{reason}</li>
                            ))}
                          </ul>
                        )}
                        {(aiAnalysis.needs_assessment.missing_context?.length ?? 0) > 0 && (
                          <p className="text-amber-900">
                            Ngữ cảnh chưa rõ:{" "}
                            {(aiAnalysis.needs_assessment.missing_context ?? []).join("; ")}
                          </p>
                        )}
                      </div>
                    )}

                    {(aiAnalysis.evidence_items?.length ?? 0) > 0 && (
                      <div className="space-y-1.5">
                        <p className="font-semibold text-slate-900">
                          Tổng hợp bằng chứng &amp; bình luận người mua
                        </p>
                        <div className="space-y-1.5">
                          {(aiAnalysis.evidence_items ?? []).map((item) => {
                            const topicMeta = EVIDENCE_TOPIC_META[item.topic];
                            return (
                              <div
                                key={item.claim_id}
                                className="rounded-lg border border-slate-200 bg-white p-2 space-y-1"
                              >
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <StatusBadge tone={topicMeta.tone}>
                                    {topicMeta.label}
                                  </StatusBadge>
                                  {(item.evidence_refs ?? []).map((ref, idx) => (
                                    <span
                                      key={`${ref.source_id}-${idx}`}
                                      className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600"
                                    >
                                      [{ref.source_id}]
                                    </span>
                                  ))}
                                </div>
                                <p className="text-slate-800">{item.statement}</p>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {(aiAnalysis.warnings?.length ?? 0) > 0 && (
                      <div className="rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-rose-900 space-y-1">
                        <p className="font-semibold">Cảnh báo từ nguồn sản phẩm</p>
                        <ul className="list-disc pl-4 space-y-0.5">
                          {(aiAnalysis.warnings ?? []).map((w, idx) => (
                            <li key={idx}>{w}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {(aiAnalysis.missing_information?.length ?? 0) > 0 && (
                      <p className="text-amber-900">
                        <strong className="font-semibold">Thông tin còn thiếu:</strong>{" "}
                        {(aiAnalysis.missing_information ?? []).join("; ")}
                      </p>
                    )}

                    {(aiAnalysis.follow_up_questions?.length ?? 0) > 0 && (
                      <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-2.5 space-y-1">
                        <p className="font-semibold text-amber-950">
                          Câu hỏi nên kiểm tra / hỏi lại shop
                        </p>
                        <ul className="list-disc pl-4 space-y-1 text-amber-950">
                          {(aiAnalysis.follow_up_questions ?? []).map((q) => (
                            <li key={q.question_id}>
                              <span className="font-medium">{q.prompt}</span>{" "}
                              <span className="text-amber-800">({q.why_it_matters})</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-4 space-y-3">
            <p className="text-sm font-bold text-slate-900">Cân nhắc theo thời điểm (tùy chọn)</p>
            <p className="text-xs text-slate-600">
              Đầu tháng nhiều tiền nhưng còn cả tháng phải ăn uống; sát ngày lương thì chỉ cần giữ vài ngày.
              App giữ lại tiền thiết yếu cho những ngày còn lại rồi mới tính phần dư thật.
            </p>
            {onChangeSimulatedDate && (
              <SimulatedDateControl
                activeMonth={activeMonth}
                todayVn={todayVn}
                value={draft.simulatedAsOf ?? ""}
                demoPersona={demoPersona}
                onChange={onChangeSimulatedDate}
              />
            )}
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="text-xs font-semibold text-slate-700">
                Tiền đang có (VND)
                <input
                  inputMode="numeric"
                  value={draft.cashOnHandText ?? ""}
                  onChange={(e) => {
                    const val = e.target.value;
                    onUpdateDraft((prev) => ({ ...prev, cashOnHandText: val }));
                  }}
                  placeholder="VD: 4.500.000"
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#A50064] focus:outline-none"
                />
                {fieldErrors.cashOnHandText && (
                  <span className="mt-1 block font-medium text-rose-700">{fieldErrors.cashOnHandText}</span>
                )}
              </label>
              <label className="text-xs font-semibold text-slate-700">
                Ngày nhận lương tới
                <input
                  type="date"
                  value={draft.nextPayday ?? ""}
                  onChange={(e) => {
                    const val = e.target.value;
                    onUpdateDraft((prev) => ({ ...prev, nextPayday: val }));
                  }}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#A50064] focus:outline-none"
                />
                {fieldErrors.nextPayday && (
                  <span className="mt-1 block font-medium text-rose-700">{fieldErrors.nextPayday}</span>
                )}
              </label>
              <label className="text-xs font-semibold text-slate-700">
                Chi ăn uống, đi lại mỗi ngày
                <input
                  inputMode="numeric"
                  value={draft.essentialDailyText ?? ""}
                  onChange={(e) => {
                    const val = e.target.value;
                    onUpdateDraft((prev) => ({ ...prev, essentialDailyText: val }));
                  }}
                  placeholder="Để trống: tự ước tính từ sổ"
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#A50064] focus:outline-none"
                />
                {fieldErrors.essentialDailyText && (
                  <span className="mt-1 block font-medium text-rose-700">{fieldErrors.essentialDailyText}</span>
                )}
              </label>
            </div>
            <p className="text-[11px] text-slate-500">
              Không nhập tiền đang có → tính trên ngân sách tháng còn lại. Không nhập ngày lương → giữ tiền tới hết tháng.
            </p>
          </div>

          <InstallmentInputs draft={draft} fieldErrors={fieldErrors} onUpdateDraft={onUpdateDraft} />

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <button
              type="button"
              disabled={checkPending}
              onClick={onSubmitCheck}
              className="inline-flex items-center gap-2 rounded-xl bg-[#A50064] px-5 py-3 text-sm font-semibold text-white shadow-xs hover:bg-[#850050] disabled:opacity-60"
            >
              {checkPending && (
                <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" />
              )}
              <span>{checkPending ? "Đang đối chiếu..." : "Kiểm tra Cân mua"}</span>
            </button>
          </div>
        </div>
      </section>

      {/* Live backend error for purchase check */}
      {checkError && (
        <section
          role="alert"
          className="rounded-2xl border border-rose-300 bg-rose-50 p-4 text-rose-900"
        >
          <p className="text-sm font-bold">{checkError.title}</p>
          <p className="mt-1 text-sm">{checkError.message}</p>
          <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-rose-800">
            {checkError.code && <span>Mã lỗi: {checkError.code}</span>}
            {checkError.requestId && <span>Request ID: {checkError.requestId}</span>}
            {checkError.retryable && (
              <button
                type="button"
                onClick={onSubmitCheck}
                className="font-semibold underline"
              >
                Thử lại
              </button>
            )}
          </div>
        </section>
      )}

      {/* Stale guard: hide outdated check results */}
      {checkStale && (
        <section
          role="status"
          className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-amber-950"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" aria-hidden="true" />
            <div>
              <p className="text-sm font-bold">Kết quả Cân mua trước đó đã cũ</p>
              <p className="mt-0.5 text-sm">
                Sổ thu/chi, ngân sách tháng hoặc thông tin sản phẩm vừa thay đổi. Nhấn &ldquo;Kiểm tra Cân mua&rdquo; để tính lại trên dữ liệu mới nhất.
              </p>
            </div>
          </div>
        </section>
      )}

      {/* Recorded confirmation toast */}
      {recordFeedback && (
        <section
          role="status"
          className="rounded-2xl border border-emerald-300 bg-emerald-50 p-4 text-emerald-950"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold">{recordFeedback}</p>
            <div className="flex flex-wrap items-center gap-2">
              {checkStale && isCurrentReviewRecorded && (
                <button
                  type="button"
                  disabled
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-200 px-3 py-1 text-xs font-semibold text-slate-600 cursor-not-allowed"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Đã ghi khoản chi cho món này</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => onNavigateTab("ledger")}
                className="rounded-lg border border-emerald-400 bg-white px-3 py-1 text-xs font-semibold text-emerald-900 hover:bg-emerald-100"
              >
                Xem trong Thu/chi
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Result panel */}
      {checkResult && !checkStale && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                {statusMeta && (
                  <StatusBadge tone={statusMeta.tone}>{statusMeta.label}</StatusBadge>
                )}
                {checkResult.already_recorded && (
                  <StatusBadge tone="info">Đã ghi vào sổ chi</StatusBadge>
                )}
              </div>
              <h3 className="mt-2 text-lg font-bold text-slate-900">
                {checkResult.advice.headline}
              </h3>
            </div>
            <span className="text-xs text-slate-500">
              {checkResult.advice.provenance === "deterministic_rules"
                ? "Quy tắc ngân sách xác định"
                : checkResult.advice.provenance}
            </span>
          </div>

          {checkResult.coverage.status !== "user_confirmed_complete" && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
              <strong className="font-semibold">
                Lưu ý độ đầy đủ sổ ({checkResult.coverage.status === "partial" ? "Mới ghi một phần" : "Chưa rõ mức đủ"}):
              </strong>{" "}
              Con số còn lại dưới đây chỉ tính trên các khoản đã ghi trong sổ
              {checkResult.coverage.tracking_started_on
                ? ` từ ${formatDateVi(checkResult.coverage.tracking_started_on)}`
                : ""}
              ; không đồng nghĩa bạn chắc chắn còn đủ ngân sách thực tế cả tháng.
            </div>
          )}

          {/* Before / After overall budget grid */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <p className="text-xs font-medium text-slate-600">Chi đã ghi tháng</p>
              <p className="mt-1 text-base font-bold text-slate-900">
                {formatVnd(checkResult.total_expense_vnd)}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <p className="text-xs font-medium text-slate-600">Giá món đang xét</p>
              <p className="mt-1 text-base font-bold text-slate-900">
                {checkResult.confirmed_price_vnd !== null &&
                checkResult.confirmed_price_vnd !== undefined
                  ? formatVnd(checkResult.confirmed_price_vnd)
                  : "Chưa xác nhận giá"}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <p className="text-xs font-medium text-slate-600">
                {checkResult.already_recorded
                  ? "Ngân sách còn hiện tại"
                  : "Còn trước khi mua"}
              </p>
              <p
                className={`mt-1 text-base font-bold ${
                  checkResult.remaining_before_vnd !== null &&
                  checkResult.remaining_before_vnd !== undefined &&
                  checkResult.remaining_before_vnd < 0
                    ? "text-rose-700"
                    : "text-slate-900"
                }`}
              >
                {checkResult.remaining_before_vnd !== null &&
                checkResult.remaining_before_vnd !== undefined
                  ? formatVnd(checkResult.remaining_before_vnd)
                  : "Chưa đặt ngân sách"}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <p className="text-xs font-medium text-slate-600">
                {checkResult.already_recorded
                  ? "Còn lại sau mua (đã tính trong sổ)"
                  : "Còn sau giả định mua"}
              </p>
              <p
                className={`mt-1 text-base font-bold ${
                  checkResult.remaining_after_vnd !== null &&
                  checkResult.remaining_after_vnd !== undefined &&
                  checkResult.remaining_after_vnd < 0
                    ? "text-rose-700"
                    : checkResult.remaining_after_vnd === 0
                      ? "text-amber-700"
                      : "text-emerald-700"
                }`}
              >
                {checkResult.remaining_after_vnd !== null &&
                checkResult.remaining_after_vnd !== undefined
                  ? formatVnd(checkResult.remaining_after_vnd)
                  : "—"}
              </p>
            </div>
          </div>

          {/* Independent Category Limit Breakdown */}
          {checkResult.category_id && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold text-slate-900">
                  Theo dõi riêng danh mục:{" "}
                  {getCategoryMeta(checkResult.category_id).label}
                </p>
                {checkResult.category_status === "over_limit" && (
                  <StatusBadge tone="danger">Vượt hạn mức danh mục</StatusBadge>
                )}
                {checkResult.category_status === "at_limit" && (
                  <StatusBadge tone="warning">Chạm trần 0 đ danh mục</StatusBadge>
                )}
                {checkResult.category_status === "limit_not_set" && (
                  <StatusBadge tone="neutral">Chưa đặt hạn mức riêng</StatusBadge>
                )}
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2 text-xs text-slate-700 sm:grid-cols-4">
                <div>
                  Đã chi mục này:{" "}
                  <strong className="text-slate-900">
                    {formatVnd(checkResult.category_spent_vnd ?? 0)}
                  </strong>
                </div>
                <div>
                  Hạn mức mục:{" "}
                  <strong className="text-slate-900">
                    {checkResult.category_limit_vnd !== null &&
                    checkResult.category_limit_vnd !== undefined
                      ? formatVnd(checkResult.category_limit_vnd)
                      : "Chưa đặt"}
                  </strong>
                </div>
                <div>
                  {checkResult.already_recorded ? "Hiện giữ nguyên:" : "Còn trước:"}{" "}
                  <strong className="text-slate-900">
                    {checkResult.category_remaining_before_vnd !== null &&
                    checkResult.category_remaining_before_vnd !== undefined
                      ? formatVnd(checkResult.category_remaining_before_vnd)
                      : "—"}
                  </strong>
                </div>
                <div>
                  {checkResult.already_recorded ? "Sau mua (đã ghi):" : "Còn sau giả định:"}{" "}
                  <strong
                    className={
                      (checkResult.category_remaining_after_vnd ?? 0) < 0
                        ? "text-rose-700"
                        : "text-slate-900"
                    }
                  >
                    {checkResult.category_remaining_after_vnd !== null &&
                    checkResult.category_remaining_after_vnd !== undefined
                      ? formatVnd(checkResult.category_remaining_after_vnd)
                      : "—"}
                  </strong>
                </div>
              </div>
            </div>
          )}

          {checkResult.timing && <TimingResultCard timing={checkResult.timing} />}
          {checkResult.installment && <InstallmentResultCard block={checkResult.installment} />}

          {/* Warnings & Advice */}
          <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-sm text-slate-800">
            <p>{checkResult.advice.recommendation_summary}</p>
            {(checkResult.warnings?.length ?? 0) > 0 && (
              <ul className="list-disc pl-5 text-xs text-rose-800 space-y-1">
                {(checkResult.warnings ?? []).map((w, idx) => (
                  <li key={idx}>{w}</li>
                ))}
              </ul>
            )}
            {(checkResult.advice.next_steps?.length ?? 0) > 0 && (
              <ul className="list-disc pl-5 text-xs text-slate-700 space-y-1">
                {(checkResult.advice.next_steps ?? []).map((step, idx) => (
                  <li key={idx}>{step}</li>
                ))}
              </ul>
            )}
          </div>

          {/* 3 Official P0 Decision CTAs */}
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={onDismissReview}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50"
            >
              Để sau
            </button>

            <button
              type="button"
              onClick={() => onNavigateTab("budget")}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50"
            >
              Sửa giá / ngân sách
            </button>

            <button
              type="button"
              disabled={isCurrentReviewRecorded || checkResult.already_recorded}
              onClick={openRecordDraftBox}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600"
            >
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              <span>
                {isCurrentReviewRecorded || checkResult.already_recorded
                  ? "Đã ghi khoản chi cho món này"
                  : "Đã mua — ghi khoản chi"}
              </span>
            </button>
          </div>

          {/* Prefilled explicit confirmation drawer before writing ledger */}
          {recordConfirmOpen && !isCurrentReviewRecorded && (
            <form
              onSubmit={handleConfirmRecordExpense}
              className="rounded-2xl border-2 border-emerald-400 bg-emerald-50/70 p-4 space-y-3"
            >
              <p className="text-sm font-bold text-emerald-950">
                Xác nhận ghi khoản chi thật vào sổ Thu/chi
              </p>
              <p className="text-xs text-emerald-900">
                Chỉ khi bạn nhấn &ldquo;Xác nhận lưu khoản chi&rdquo; dưới đây thì giao dịch mới được cộng vào tổng chi của tháng.
              </p>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="pc-record-amount"
                    className="block text-xs font-semibold text-slate-800"
                  >
                    Số tiền đã chi (VND)
                  </label>
                  <input
                    id="pc-record-amount"
                    type="text"
                    inputMode="numeric"
                    value={recordAmountText}
                    onChange={(e) => setRecordAmountText(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-emerald-300 bg-white px-3 py-2 text-sm font-bold text-slate-900"
                  />
                </div>

                <div>
                  <label
                    htmlFor="pc-record-date"
                    className="block text-xs font-semibold text-slate-800"
                  >
                    Ngày chi
                  </label>
                  <input
                    id="pc-record-date"
                    type="date"
                    value={recordDate}
                    onChange={(e) => setRecordDate(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-emerald-300 bg-white px-3 py-2 text-sm text-slate-900"
                  />
                </div>

                <div>
                  <label
                    htmlFor="pc-record-category"
                    className="block text-xs font-semibold text-slate-800"
                  >
                    Danh mục chi
                  </label>
                  <select
                    id="pc-record-category"
                    value={recordCategory}
                    onChange={(e) =>
                      setRecordCategory(e.target.value as ExpenseCategoryId)
                    }
                    className="mt-1 w-full rounded-xl border border-emerald-300 bg-white px-3 py-2 text-sm text-slate-900"
                  >
                    {EXPENSE_CATEGORIES.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="pc-record-note"
                    className="block text-xs font-semibold text-slate-800"
                  >
                    Ghi chú
                  </label>
                  <input
                    id="pc-record-note"
                    type="text"
                    value={recordNote}
                    onChange={(e) => setRecordNote(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-emerald-300 bg-white px-3 py-2 text-sm text-slate-900"
                  />
                </div>
              </div>

              {recordError && (
                <p className="text-xs font-semibold text-rose-700">{recordError}</p>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="submit"
                  disabled={recordingLock}
                  className="rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
                >
                  Xác nhận lưu khoản chi
                </button>
                <button
                  type="button"
                  onClick={() => setRecordConfirmOpen(false)}
                  className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700"
                >
                  Hủy
                </button>
              </div>
            </form>
          )}
        </section>
      )}
    </div>
  );
}
