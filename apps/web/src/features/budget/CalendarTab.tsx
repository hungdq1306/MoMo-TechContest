import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, PlusCircle, Trash2 } from "lucide-react";
import type {
  BudgetSummaryResponse,
  LedgerCategoryId,
  LedgerDirection,
  LedgerEntry,
} from "../../api/types";
import { StatusBadge } from "../../components/StatusBadge";
import {
  EXPENSE_CATEGORIES,
  getCategoryMeta,
  INCOME_CATEGORIES,
} from "../../lib/categories";
import {
  buildCalendarCells,
  formatDateVi,
  formatMonthVi,
  shiftMonthIso,
} from "../../lib/dates";
import { formatVnd, parseVndInput } from "../../lib/money";

interface CalendarTabProps {
  activeMonth: string;
  todayVn: string;
  entriesInMonth: LedgerEntry[];
  summary: BudgetSummaryResponse | null;
  summaryStale: boolean;
  onSelectMonth: (month: string) => void;
  onAddEntry: (input: {
    direction: LedgerDirection;
    amountVnd: number;
    occurredOn: string;
    categoryId: LedgerCategoryId;
    note?: string;
  }) => boolean;
  onDeleteEntry: (entryId: string) => void;
}

const WEEKDAYS = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];

function compactMoneyShort(amount: number): string {
  if (amount >= 1_000_000) {
    return `${(amount / 1_000_000).toFixed(1).replace(/\.0$/, "")}tr`;
  }
  if (amount >= 1_000) {
    return `${Math.round(amount / 1_000)}k`;
  }
  return String(amount);
}

export function CalendarTab({
  activeMonth,
  todayVn,
  entriesInMonth,
  summary,
  summaryStale,
  onSelectMonth,
  onAddEntry,
  onDeleteEntry,
}: CalendarTabProps) {
  const defaultDay = todayVn.startsWith(`${activeMonth}-`)
    ? todayVn
    : `${activeMonth}-01`;
  const [selectedDate, setSelectedDate] = useState<string>(defaultDay);
  const [quickOpen, setQuickOpen] = useState<boolean>(false);
  const [quickDirection, setQuickDirection] =
    useState<LedgerDirection>("outflow");
  const [quickAmountText, setQuickAmountText] = useState<string>("");
  const [quickCategoryId, setQuickCategoryId] =
    useState<LedgerCategoryId>("food");
  const [quickNote, setQuickNote] = useState<string>("");
  const [quickError, setQuickError] = useState<string | null>(null);

  useEffect(() => {
    setSelectedDate(
      todayVn.startsWith(`${activeMonth}-`) ? todayVn : `${activeMonth}-01`
    );
  }, [activeMonth, todayVn]);

  const cells = useMemo(() => buildCalendarCells(activeMonth), [activeMonth]);

  const dailySummaryMap = useMemo(() => {
    const map = new Map<
      string,
      { inflow_vnd: number; outflow_vnd: number; entry_count: number }
    >();
    if (!summary || summary.month !== activeMonth || summaryStale) {
      return map;
    }
    for (const row of summary.daily_totals ?? []) {
      map.set(row.occurred_on, {
        inflow_vnd: row.inflow_vnd,
        outflow_vnd: row.outflow_vnd,
        entry_count: row.entry_count,
      });
    }
    return map;
  }, [activeMonth, summary, summaryStale]);

  const entriesOnSelectedDate = useMemo(
    () => entriesInMonth.filter((e) => e.occurred_on === selectedDate),
    [entriesInMonth, selectedDate]
  );

  const handleQuickAdd = () => {
    const parsed = parseVndInput(quickAmountText);
    if (parsed.error) {
      setQuickError(parsed.error);
      return;
    }
    if (parsed.value === null || parsed.value <= 0) {
      setQuickError("Hãy nhập số tiền VND > 0.");
      return;
    }
    const ok = onAddEntry({
      direction: quickDirection,
      amountVnd: parsed.value,
      occurredOn: selectedDate,
      categoryId: quickCategoryId,
      note: quickNote,
    });
    if (!ok) {
      setQuickError("Không thêm được giao dịch.");
      return;
    }
    setQuickAmountText("");
    setQuickNote("");
    setQuickError(null);
    setQuickOpen(false);
  };

  return (
    <section aria-labelledby="calendar-tab-heading" className="space-y-5">
      <div className="rounded-2xl border border-[var(--cm-border)] bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2
              id="calendar-tab-heading"
              className="text-xl font-bold text-[var(--cm-text)]"
            >
              Lịch Thu / Chi
            </h2>
            <p className="text-xs text-[var(--cm-text-muted)]">
              Chỉ hiển thị các giao dịch thật đã lưu; món đang cân nhắc chưa mua không xuất hiện tại
              đây.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label="Tháng trước"
              onClick={() => onSelectMonth(shiftMonthIso(activeMonth, -1))}
              className="rounded-lg border border-slate-200 p-2 text-slate-700 hover:bg-slate-50"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="min-w-[116px] text-center text-sm font-bold text-[var(--cm-text)]">
              {formatMonthVi(activeMonth)}
            </span>
            <button
              type="button"
              aria-label="Tháng sau"
              onClick={() => onSelectMonth(shiftMonthIso(activeMonth, 1))}
              className="rounded-lg border border-slate-200 p-2 text-slate-700 hover:bg-slate-50"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Summary strip from backend */}
        <div className="cm-calendar-summary mt-4 grid grid-cols-3 gap-2 rounded-xl border border-slate-200 bg-[var(--cm-canvas)] p-3 text-center text-xs sm:text-sm">
          <div>
            <div className="text-[var(--cm-text-muted)]">Thu đã ghi</div>
            <div className="font-bold text-[var(--cm-success)] tabular-nums">
              {summary && !summaryStale && summary.month === activeMonth
                ? formatVnd(summary.total_income_vnd)
                : "Đang cập nhật"}
            </div>
          </div>
          <div>
            <div className="text-[var(--cm-text-muted)]">Chi đã ghi</div>
            <div className="font-bold text-[var(--cm-text)] tabular-nums">
              {summary && !summaryStale && summary.month === activeMonth
                ? formatVnd(summary.total_expense_vnd)
                : "Đang cập nhật"}
            </div>
          </div>
          <div>
            <div className="whitespace-nowrap text-[var(--cm-text-muted)]">
              Chênh lệch
            </div>
            <div className="font-bold text-[var(--cm-primary)] tabular-nums">
              {summary && !summaryStale && summary.month === activeMonth
                ? formatVnd(summary.recorded_net_vnd)
                : "Đang cập nhật"}
            </div>
          </div>
        </div>

        {/* Calendar Grid */}
        <div className="mt-4">
          <div className="grid grid-cols-7 gap-1 text-center text-xs font-bold text-[var(--cm-text-muted)]">
            {WEEKDAYS.map((day) => (
              <div key={day} className="py-1">
                {day}
              </div>
            ))}
          </div>
          <div className="mt-1 grid grid-cols-7 gap-1">
            {cells.map((cell, idx) => {
              if (!cell.dateIso || cell.dayNumber === null) {
                return (
                  <div
                    key={`empty-${idx}`}
                    className="min-h-[60px] rounded-lg bg-slate-50/60"
                  />
                );
              }
              const dayStats = dailySummaryMap.get(cell.dateIso);
              const isSelected = cell.dateIso === selectedDate;
              const isToday = cell.dateIso === todayVn;

              return (
                <button
                  key={cell.dateIso}
                  type="button"
                  onClick={() => setSelectedDate(cell.dateIso!)}
                  aria-label={`Ngày ${formatDateVi(cell.dateIso)}`}
                  aria-pressed={isSelected}
                  className={`flex min-h-[64px] flex-col items-start justify-between rounded-xl border-2 p-1.5 text-left transition ${
                    isSelected
                      ? "border-[var(--cm-primary)] bg-[var(--cm-primary-soft)]"
                      : isToday
                        ? "border-pink-300 bg-white"
                        : "border-slate-200 bg-white hover:bg-slate-50"
                  }`}
                >
                  <span
                    className={`text-xs font-bold tabular-nums ${
                      isSelected || isToday
                        ? "text-[var(--cm-primary)]"
                        : "text-[var(--cm-text)]"
                    }`}
                  >
                    {cell.dayNumber}
                  </span>
                  {dayStats && (
                    <div className="w-full space-y-0.5 text-[10px] leading-tight tabular-nums">
                      {dayStats.inflow_vnd > 0 && (
                        <div className="truncate font-semibold text-[var(--cm-success)]">
                          +{compactMoneyShort(dayStats.inflow_vnd)}
                        </div>
                      )}
                      {dayStats.outflow_vnd > 0 && (
                        <div className="truncate font-semibold text-rose-800">
                          -{compactMoneyShort(dayStats.outflow_vnd)}
                        </div>
                      )}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Selected Day Details */}
      <div className="rounded-2xl border border-[var(--cm-border)] bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-bold text-[var(--cm-text)]">
            Chi tiết ngày {formatDateVi(selectedDate)} ({entriesOnSelectedDate.length})
          </h3>
          <button
            type="button"
            onClick={() => setQuickOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--cm-primary)] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[var(--cm-primary-hover)]"
          >
            <PlusCircle className="h-3.5 w-3.5" />
            {quickOpen ? "Đóng form nhanh" : "Thêm nhanh ngày này"}
          </button>
        </div>

        {quickOpen && (
          <div className="mt-3 space-y-2 rounded-xl border border-slate-200 bg-[var(--cm-canvas)] p-3">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  setQuickDirection("outflow");
                  setQuickCategoryId("food");
                }}
                className={`rounded-lg px-3 py-1 text-xs font-bold ${
                  quickDirection === "outflow"
                    ? "bg-[var(--cm-primary)] text-white"
                    : "border border-slate-300 bg-white text-slate-700"
                }`}
              >
                Tiền chi
              </button>
              <button
                type="button"
                onClick={() => {
                  setQuickDirection("inflow");
                  setQuickCategoryId("salary");
                }}
                className={`rounded-lg px-3 py-1 text-xs font-bold ${
                  quickDirection === "inflow"
                    ? "bg-[#166534] text-white"
                    : "border border-slate-300 bg-white text-slate-700"
                }`}
              >
                Tiền thu
              </button>
            </div>
            <div className="grid gap-2 sm:grid-cols-3">
              <input
                type="text"
                inputMode="numeric"
                aria-label="Số tiền thêm nhanh"
                value={quickAmountText}
                onChange={(e) => setQuickAmountText(e.target.value)}
                placeholder="Số tiền VND"
                className="rounded-lg border border-[var(--cm-control-border)] bg-white px-2.5 py-1.5 text-sm tabular-nums"
              />
              <select
                aria-label="Danh mục thêm nhanh"
                value={quickCategoryId}
                onChange={(e) =>
                  setQuickCategoryId(e.target.value as LedgerCategoryId)
                }
                className="rounded-lg border border-[var(--cm-control-border)] bg-white px-2.5 py-1.5 text-sm"
              >
                {(quickDirection === "outflow"
                  ? EXPENSE_CATEGORIES
                  : INCOME_CATEGORIES
                ).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
              <input
                type="text"
                aria-label="Ghi chú thêm nhanh"
                value={quickNote}
                onChange={(e) => setQuickNote(e.target.value)}
                placeholder="Ghi chú tùy chọn"
                className="rounded-lg border border-[var(--cm-control-border)] bg-white px-2.5 py-1.5 text-sm"
              />
            </div>
            {quickError && (
              <p className="text-xs text-[var(--cm-danger)]">{quickError}</p>
            )}
            <button
              type="button"
              onClick={handleQuickAdd}
              className="rounded-lg bg-[var(--cm-primary)] px-3.5 py-1.5 text-xs font-bold text-white"
            >
              Lưu vào {formatDateVi(selectedDate)}
            </button>
          </div>
        )}

        {entriesOnSelectedDate.length === 0 ? (
          <p className="mt-3 text-sm text-[var(--cm-text-muted)]">
            Không có giao dịch nào trong ngày {formatDateVi(selectedDate)}.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-100">
            {entriesOnSelectedDate.map((entry) => {
              const meta = getCategoryMeta(entry.category_id);
              return (
                <li
                  key={entry.entry_id}
                  className="flex items-center justify-between gap-2 py-2.5 text-sm"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-[var(--cm-text)]">
                        {meta.label}
                      </span>
                      {entry.source_review_id && (
                        <StatusBadge tone="primary">Từ Cân mua</StatusBadge>
                      )}
                    </div>
                    {entry.note && (
                      <p className="text-xs text-[var(--cm-text-muted)]">
                        {entry.note}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`font-bold tabular-nums ${
                        entry.direction === "outflow"
                          ? "text-[var(--cm-text)]"
                          : "text-[var(--cm-success)]"
                      }`}
                    >
                      {entry.direction === "outflow" ? "-" : "+"}
                      {formatVnd(entry.amount_vnd)}
                    </span>
                    <button
                      type="button"
                      aria-label={`Xóa ${meta.label}`}
                      onClick={() => onDeleteEntry(entry.entry_id)}
                      className="rounded-lg border border-rose-200 p-1 text-rose-700 hover:bg-rose-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
