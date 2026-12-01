// Hồ sơ mẫu cho giám khảo: chỉ là DỮ LIỆU ĐẦU VÀO người dùng chủ động chọn.
// Mọi phép tính vẫn gửi backend thật (/purchase-check, /budget-summary) — không có kết quả soạn sẵn.
// Mô hình "tua ngày": chọn ngày giả lập D -> chỉ nạp khoản <= D, tiền đang có = tiền đầu tháng + thu − chi
// tới D, ngày lương <= D thì lùi sang tháng sau. Phải khớp apps/api/tests/test_demo_personas.py.
import type {
  ExpenseCategoryId,
  LedgerCategoryId,
  LedgerEntry,
  MonthCoverageInfo,
  MonthlyBudgetConfig,
} from "../api/types";
import rawPersonas from "./personas.json";

interface PersonaEntry {
  day: number;
  direction: "inflow" | "outflow";
  category_id: string;
  amount_vnd: number;
  note: string;
}

interface PersonaCheck {
  status: string;
  category_status: string;
  timing_status: string;
  installment_statuses?: Record<string, string>;
}

export interface DemoPersona {
  id: string;
  name: string;
  role: string;
  tagline: string;
  as_of_day: number | null;
  budget: { total_limit_vnd: number; category_limits: Record<string, number> } | null;
  coverage: { status: MonthCoverageInfo["status"]; tracking_started_day: number | null };
  timing: {
    /** null = không khai tiền đang có (tính trên ngân sách còn lại). */
    opening_cash_vnd: number | null;
    payday: { day: number; next_month: boolean } | null;
    essential_daily_vnd: number | null;
  };
  installment?: {
    down_payment_vnd: number;
    monthly_fee_rate_bps: number | null;
    monthly_income_vnd: number | null;
    income_stable_months: number | null;
  };
  entries: PersonaEntry[];
  previous_month_entries: PersonaEntry[];
  product: {
    name: string;
    price_vnd: number;
    category_id: string;
    reference_url: string;
    usage_purpose: string;
    has_existing_alternative: "yes" | "no" | "unknown";
    urgency: "urgent" | "can_wait" | "unknown";
  };
  expected: PersonaCheck;
  extra_checks?: Array<PersonaCheck & { day: number }>;
}

export const DEMO_PERSONAS: DemoPersona[] = (rawPersonas as { personas: DemoPersona[] }).personas;

export function daysInMonthIso(month: string): number {
  return new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
}

function isoDay(year: number, month: number, day: number): string {
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${year}-${String(month).padStart(2, "0")}-${String(Math.min(day, last)).padStart(2, "0")}`;
}

export function formatThousands(amount: number): string {
  const sign = amount < 0 ? "-" : "";
  return sign + String(Math.abs(amount)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

export interface BuiltPersona {
  month: string;
  /** Ngày giả lập đang dùng (null với hồ sơ không giả lập ngày). */
  asOfDate: string | null;
  entries: LedgerEntry[];
  budget: MonthlyBudgetConfig | null;
  coverage: MonthCoverageInfo;
  /** Ngày cuối cùng có khoản ghi trong sổ mẫu của tháng (để nhắc khi tua quá xa). */
  lastEntryDay: number | null;
  draft: {
    productName: string;
    priceText: string;
    categoryId: ExpenseCategoryId | "";
    usagePurpose: string;
    hasExistingAlternative: "yes" | "no" | "unknown";
    urgency: "urgent" | "can_wait" | "unknown";
    aiReferenceUrl: string;
    cashOnHandText: string;
    nextPayday: string;
    essentialDailyText: string;
    simulatedAsOf: string;
    installmentEnabled: boolean;
    downPaymentText: string;
    feeRateText: string;
    monthlyIncomeText: string;
    incomeStableMonthsText: string;
  };
}

/** 300 bps -> "3"; 150 -> "1,5" (định dạng phần trăm kiểu Việt Nam). */
export function bpsToPercentText(bps: number): string {
  return (bps / 100).toString().replace(".", ",");
}

/**
 * Dựng sổ của hồ sơ trong tháng `month` (YYYY-MM) tại ngày giả lập `day`
 * (mặc định `as_of_day` của hồ sơ; ngày vượt độ dài tháng được clamp).
 */
export function buildPersona(persona: DemoPersona, month: string, day?: number | null): BuiltPersona {
  const y = Number(month.slice(0, 4));
  const m = Number(month.slice(5, 7));
  const [py, pm] = m === 1 ? [y - 1, 12] : [y, m - 1];
  const [ny, nm] = m === 12 ? [y + 1, 1] : [y, m + 1];
  const simDay = day ?? persona.as_of_day;
  const asOfDate = simDay ? isoDay(y, m, simDay) : null;

  const toEntry = (e: PersonaEntry, id: string, occurredOn: string): LedgerEntry => ({
    entry_id: id,
    direction: e.direction,
    amount_vnd: e.amount_vnd,
    occurred_on: occurredOn,
    category_id: e.category_id as LedgerCategoryId,
    note: e.note,
    source_review_id: null,
  });

  const thisMonth = persona.entries
    .map((e, i) => ({ e, i, on: isoDay(y, m, e.day) }))
    .filter(({ on }) => asOfDate === null || on <= asOfDate);

  const entries: LedgerEntry[] = [
    ...thisMonth.map(({ e, i, on }) => toEntry(e, `demo_${persona.id}_${i}`, on)),
    ...persona.previous_month_entries.map((e, i) =>
      toEntry(e, `demo_${persona.id}_p${i}`, isoDay(py, pm, e.day))
    ),
  ];

  const t = persona.timing;
  const cash =
    t.opening_cash_vnd === null
      ? null
      : thisMonth.reduce(
          (acc, { e }) => acc + (e.direction === "inflow" ? e.amount_vnd : -e.amount_vnd),
          t.opening_cash_vnd
        );

  let payday = "";
  if (t.payday) {
    payday = t.payday.next_month ? isoDay(ny, nm, t.payday.day) : isoDay(y, m, t.payday.day);
    if (asOfDate && payday <= asOfDate) payday = isoDay(ny, nm, t.payday.day); // đã qua kỳ lương tháng này
  }

  const budget: MonthlyBudgetConfig | null = persona.budget
    ? {
        month,
        total_limit_vnd: persona.budget.total_limit_vnd,
        category_limits: Object.entries(persona.budget.category_limits).map(([category_id, limit_vnd]) => ({
          category_id: category_id as ExpenseCategoryId,
          limit_vnd,
        })),
      }
    : null;

  return {
    month,
    asOfDate,
    entries,
    budget,
    coverage: {
      status: persona.coverage.status,
      tracking_started_on: persona.coverage.tracking_started_day
        ? isoDay(y, m, persona.coverage.tracking_started_day)
        : null,
    },
    lastEntryDay: persona.entries.length ? Math.max(...persona.entries.map((e) => e.day)) : null,
    draft: {
      productName: persona.product.name,
      priceText: formatThousands(persona.product.price_vnd),
      categoryId: persona.product.category_id as ExpenseCategoryId,
      usagePurpose: persona.product.usage_purpose,
      hasExistingAlternative: persona.product.has_existing_alternative,
      urgency: persona.product.urgency,
      aiReferenceUrl: persona.product.reference_url,
      cashOnHandText: cash !== null ? formatThousands(cash) : "",
      nextPayday: payday,
      essentialDailyText: t.essential_daily_vnd !== null ? formatThousands(t.essential_daily_vnd) : "",
      simulatedAsOf: asOfDate ?? "",
      installmentEnabled: Boolean(persona.installment),
      downPaymentText: persona.installment ? formatThousands(persona.installment.down_payment_vnd) : "",
      feeRateText:
        persona.installment && persona.installment.monthly_fee_rate_bps !== null
          ? bpsToPercentText(persona.installment.monthly_fee_rate_bps)
          : "",
      monthlyIncomeText:
        persona.installment?.monthly_income_vnd != null ? formatThousands(persona.installment.monthly_income_vnd) : "",
      incomeStableMonthsText:
        persona.installment?.income_stable_months != null ? String(persona.installment.income_stable_months) : "",
    },
  };
}
