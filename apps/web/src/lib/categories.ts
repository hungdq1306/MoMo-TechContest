import type {
  ExpenseCategoryId,
  IncomeCategoryId,
  LedgerCategoryId,
} from "../api/types";

export interface CategoryMeta {
  id: LedgerCategoryId;
  label: string;
  direction: "inflow" | "outflow";
  colorHex: string;
}

export const EXPENSE_CATEGORIES: Array<
  CategoryMeta & { id: ExpenseCategoryId; direction: "outflow" }
> = [
  { id: "food", label: "Ăn uống", direction: "outflow", colorHex: "#A50064" },
  { id: "living", label: "Sinh hoạt", direction: "outflow", colorHex: "#1C66BB" },
  { id: "clothing", label: "Quần áo", direction: "outflow", colorHex: "#6B46A1" },
  { id: "health", label: "Sức khỏe", direction: "outflow", colorHex: "#007F6F" },
  { id: "education", label: "Học tập", direction: "outflow", colorHex: "#B45309" },
  { id: "utilities", label: "Điện/nước", direction: "outflow", colorHex: "#0E7490" },
  { id: "transport", label: "Đi lại", direction: "outflow", colorHex: "#BE185D" },
  { id: "telecom", label: "Liên lạc", direction: "outflow", colorHex: "#4338CA" },
  { id: "housing", label: "Nhà ở", direction: "outflow", colorHex: "#4D7C0F" },
  { id: "other_expense", label: "Khác", direction: "outflow", colorHex: "#526071" },
];

export const INCOME_CATEGORIES: Array<
  CategoryMeta & { id: IncomeCategoryId; direction: "inflow" }
> = [
  { id: "salary", label: "Lương", direction: "inflow", colorHex: "#166534" },
  { id: "bonus", label: "Thưởng", direction: "inflow", colorHex: "#0F766E" },
  { id: "other_income", label: "Thu khác", direction: "inflow", colorHex: "#1D4ED8" },
];

export const ALL_CATEGORIES: CategoryMeta[] = [
  ...EXPENSE_CATEGORIES,
  ...INCOME_CATEGORIES,
];

export const EXPENSE_CATEGORY_ID_SET = new Set<string>(
  EXPENSE_CATEGORIES.map((c) => c.id)
);

export const INCOME_CATEGORY_ID_SET = new Set<string>(
  INCOME_CATEGORIES.map((c) => c.id)
);

export function getCategoryMeta(id: string | null | undefined): CategoryMeta {
  const found = ALL_CATEGORIES.find((c) => c.id === id);
  if (found) return found;
  return {
    id: "other_expense",
    label: id || "Chưa phân loại",
    direction: "outflow",
    colorHex: "#526071",
  };
}
