export const MAX_SAFE_VND = Number.MAX_SAFE_INTEGER; // 9_007_199_254_740_991

export interface ParseVndResult {
  value: number | null;
  error: string | null;
}

/**
 * Chuyen chuoi VND (vd "1500000" hoac "1.500.000", "0") thanh so nguyen.
 * Chuoi rong tra { value: null, error: null } de phan biet voi 0.
 * Khong dung parseFloat; tu choi so thap phan, am hoac dinh dang mo ho.
 */
export function parseVndInput(raw: string): ParseVndResult {
  const trimmed = raw.trim();
  if (trimmed === "") {
    return { value: null, error: null };
  }

  const isPlainDigits = /^\d+$/.test(trimmed);
  const isVietnameseGrouped = /^\d{1,3}(\.\d{3})+$/.test(trimmed);
  if (!isPlainDigits && !isVietnameseGrouped) {
    return {
      value: null,
      error:
        "Chỉ nhập số nguyên VND (ví dụ: 1500000 hoặc 1.500.000), không dùng số thập phân hoặc dấu phẩy.",
    };
  }

  const normalized = trimmed.replaceAll(".", "");
  const numeric = Number(normalized);
  if (!Number.isSafeInteger(numeric) || numeric < 0 || numeric > MAX_SAFE_VND) {
    return {
      value: null,
      error: "Số tiền vượt phạm vi số nguyên an toàn cho phép.",
    };
  }

  return { value: numeric, error: null };
}

function groupDigitsWithDots(absInt: number): string {
  const digits = Math.trunc(Math.abs(absInt)).toString();
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

export function formatVnd(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "Chưa rõ";
  }
  const sign = value < 0 ? "-" : "";
  return `${sign}${groupDigitsWithDots(value)} ₫`;
}

export function formatVndInput(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "";
  }
  if (value < 0) {
    return "";
  }
  return groupDigitsWithDots(value);
}
