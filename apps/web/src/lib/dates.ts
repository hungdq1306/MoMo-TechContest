function daysInMonth(year: number, month: number): number {
  if (month === 2) {
    const isLeap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
    return isLeap ? 29 : 28;
  }
  if (month === 4 || month === 6 || month === 9 || month === 11) {
    return 30;
  }
  return 31;
}

export function parseDateIsoParts(
  value: string
): { year: number; month: number; day: number } | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return null;
  }
  const [yStr, mStr, dStr] = value.split("-");
  const year = Number(yStr);
  const month = Number(mStr);
  const day = Number(dStr);
  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    !Number.isInteger(day) ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > daysInMonth(year, month)
  ) {
    return null;
  }
  return { year, month, day };
}

export function isValidDateIso(value: string): boolean {
  return parseDateIsoParts(value.trim()) !== null;
}

export function compareDateIso(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

export function formatDateVi(value: string | null | undefined): string {
  if (!value) return "Chưa có";
  const parts = parseDateIsoParts(value.trim());
  if (!parts) return value;
  const dd = String(parts.day).padStart(2, "0");
  const mm = String(parts.month).padStart(2, "0");
  return `${dd}/${mm}/${parts.year}`;
}

export function addMonthsAnchored(
  baseIso: string,
  months: number,
  anchorDay?: number | null
): string | null {
  const parts = parseDateIsoParts(baseIso.trim());
  if (!parts || months < 0 || !Number.isInteger(months)) {
    return null;
  }
  const targetAnchor = anchorDay ?? parts.day;
  const totalMonths = parts.year * 12 + (parts.month - 1) + months;
  const year = Math.floor(totalMonths / 12);
  const month = (totalMonths % 12) + 1;
  const clampedDay = Math.min(targetAnchor, daysInMonth(year, month));
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(clampedDay).padStart(2, "0")}`;
}

export const BUSINESS_TIMEZONE = "Asia/Ho_Chi_Minh";

export function getTodayVnIso(referenceDate: Date = new Date()): string {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: BUSINESS_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const parts = formatter.formatToParts(referenceDate);
  const year = parts.find((p) => p.type === "year")?.value ?? "2026";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  const day = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${year}-${month}-${day}`;
}

export function getCurrentMonthVnIso(referenceDate: Date = new Date()): string {
  return getTodayVnIso(referenceDate).slice(0, 7);
}

export function isValidMonthIso(value: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(value.trim());
}

export function shiftMonthIso(monthIso: string, deltaMonths: number): string {
  if (!isValidMonthIso(monthIso)) return getCurrentMonthVnIso();
  const [yStr, mStr] = monthIso.split("-");
  const totalMonths = Number(yStr) * 12 + (Number(mStr) - 1) + deltaMonths;
  const year = Math.floor(totalMonths / 12);
  const month = (((totalMonths % 12) + 12) % 12) + 1;
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}`;
}

export function formatMonthVi(monthIso: string): string {
  if (!isValidMonthIso(monthIso)) return monthIso;
  const [year, month] = monthIso.split("-");
  return `Tháng ${Number(month)}/${year}`;
}

export interface CalendarCell {
  dateIso: string | null;
  dayNumber: number | null;
}

/**
 * Tao luoi lich thang bat dau tu Thu 2 -> Chu nhat.
 */
export function buildCalendarCells(monthIso: string): CalendarCell[] {
  if (!isValidMonthIso(monthIso)) return [];
  const [yStr, mStr] = monthIso.split("-");
  const year = Number(yStr);
  const month = Number(mStr);
  const totalDays = daysInMonth(year, month);
  const firstDowUtc = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const leadingEmpty = (firstDowUtc + 6) % 7; // Thu 2 = 0, Chu nhat = 6

  const cells: CalendarCell[] = [];
  for (let i = 0; i < leadingEmpty; i += 1) {
    cells.push({ dateIso: null, dayNumber: null });
  }
  for (let d = 1; d <= totalDays; d += 1) {
    const dayStr = String(d).padStart(2, "0");
    cells.push({
      dateIso: `${yStr}-${mStr}-${dayStr}`,
      dayNumber: d,
    });
  }
  while (cells.length % 7 !== 0) {
    cells.push({ dateIso: null, dayNumber: null });
  }
  return cells;
}
