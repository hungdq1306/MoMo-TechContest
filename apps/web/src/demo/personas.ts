// Hồ sơ mẫu cho giám khảo: chỉ là DỮ LIỆU ĐẦU VÀO người dùng chủ động chọn.
// Mọi phép tính vẫn gửi backend thật (/purchase-check, /budget-summary) — không có kết quả soạn sẵn.
// Quy tắc dựng ngày phải khớp apps/api/tests/test_demo_personas.py (clamp ngày vượt độ dài tháng).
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

export interface DemoPersona {
  id: string;
  name: string;
  role: string;
  tagline: string;
  as_of_day: number | null;
  budget: { total_limit_vnd: number; category_limits: Record<string, number> } | null;
  coverage: { status: MonthCoverageInfo["status"]; tracking_started_day: number | null };
  timing: {
    cash_on_hand_vnd: number | null;
    payday: { day: number; next_month: boolean } | null;
    essential_daily_vnd: number | null;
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
  expected: { status: string; category_status: string; timing_status: string };
}

export const DEMO_PERSONAS: DemoPersona[] = (rawPersonas as { personas: DemoPersona[] }).personas;

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function isoDay(year: number, month: number, day: number): string {
  const d = Math.min(day, daysInMonth(year, month));
  return `${year}-${String(month).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function formatThousands(amount: number): string {
  return String(amount).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

export interface BuiltPersona {
  month: string;
  asOfDate: string | null;
  entries: LedgerEntry[];
  budget: MonthlyBudgetConfig | null;
  coverage: MonthCoverageInfo;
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
  };
}

/** Dựng sổ của hồ sơ trong tháng `month` (YYYY-MM, tháng hiện tại theo giờ VN). */
export function buildPersona(persona: DemoPersona, month: string): BuiltPersona {
  const y = Number(month.slice(0, 4));
  const m = Number(month.slice(5, 7));
  const [py, pm] = m === 1 ? [y - 1, 12] : [y, m - 1];
  const [ny, nm] = m === 12 ? [y + 1, 1] : [y, m + 1];

  const toEntry = (e: PersonaEntry, id: string, yy: number, mm: number): LedgerEntry => ({
    entry_id: id,
    direction: e.direction,
    amount_vnd: e.amount_vnd,
    occurred_on: isoDay(yy, mm, e.day),
    category_id: e.category_id as LedgerCategoryId,
    note: e.note,
    source_review_id: null,
  });

  const entries: LedgerEntry[] = [
    ...persona.entries.map((e, i) => toEntry(e, `demo_${persona.id}_${i}`, y, m)),
    ...persona.previous_month_entries.map((e, i) => toEntry(e, `demo_${persona.id}_p${i}`, py, pm)),
  ];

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

  const t = persona.timing;
  const payday = t.payday
    ? t.payday.next_month
      ? isoDay(ny, nm, t.payday.day)
      : isoDay(y, m, t.payday.day)
    : "";

  return {
    month,
    asOfDate: persona.as_of_day ? isoDay(y, m, persona.as_of_day) : null,
    entries,
    budget,
    coverage: {
      status: persona.coverage.status,
      tracking_started_on: persona.coverage.tracking_started_day
        ? isoDay(y, m, persona.coverage.tracking_started_day)
        : null,
    },
    draft: {
      productName: persona.product.name,
      priceText: formatThousands(persona.product.price_vnd),
      categoryId: persona.product.category_id as ExpenseCategoryId,
      usagePurpose: persona.product.usage_purpose,
      hasExistingAlternative: persona.product.has_existing_alternative,
      urgency: persona.product.urgency,
      aiReferenceUrl: persona.product.reference_url,
      cashOnHandText: t.cash_on_hand_vnd !== null ? formatThousands(t.cash_on_hand_vnd) : "",
      nextPayday: payday,
      essentialDailyText: t.essential_daily_vnd !== null ? formatThousands(t.essential_daily_vnd) : "",
      simulatedAsOf: persona.as_of_day ? isoDay(y, m, persona.as_of_day) : "",
    },
  };
}
