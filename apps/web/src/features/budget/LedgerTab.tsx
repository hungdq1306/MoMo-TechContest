import { useMemo, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Edit3,
  PlusCircle,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import type {
  ExpenseCategoryId,
  IncomeCategoryId,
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
  formatDateVi,
  formatMonthVi,
  isValidDateIso,
  shiftMonthIso,
} from "../../lib/dates";
import type { LegacyMigrationCandidate } from "../../lib/ledgerStorage";
import { formatVnd, parseVndInput } from "../../lib/money";

interface LedgerTabProps {
  activeMonth: string;
  todayVn: string;
  entriesInMonth: LedgerEntry[];
  recentExpenseCategories: ExpenseCategoryId[];
  recentIncomeCategories: IncomeCategoryId[];
  persistLocally: boolean;
  storageNotice: string | null;
  legacyCandidates: LegacyMigrationCandidate[];
  onSelectMonth: (month: string) => void;
  onAddEntry: (input: {
    direction: LedgerDirection;
    amountVnd: number;
    occurredOn: string;
    categoryId: LedgerCategoryId;
    note?: string;
  }) => boolean;
  onUpdateEntry: (
    entryId: string,
    patch: {
      direction: LedgerDirection;
      amountVnd: number;
      occurredOn: string;
      categoryId: LedgerCategoryId;
      note?: string | null;
    }
  ) => boolean;
  onDeleteEntry: (entryId: string) => void;
  onTogglePersist: (enabled: boolean) => void;
  onClearSaved: () => void;
  onImportLegacy: (selectedIds: string[]) => void;
  onDismissLegacy: () => void;
}

export function LedgerTab({
  activeMonth,
  todayVn,
  entriesInMonth,
  recentExpenseCategories,
  recentIncomeCategories,
  persistLocally,
  storageNotice,
  legacyCandidates,
  onSelectMonth,
  onAddEntry,
  onUpdateEntry,
  onDeleteEntry,
  onTogglePersist,
  onClearSaved,
  onImportLegacy,
  onDismissLegacy,
}: LedgerTabProps) {
  const [direction, setDirection] = useState<LedgerDirection>("outflow");
  const [amountText, setAmountText] = useState<string>("");
  const [categoryId, setCategoryId] = useState<LedgerCategoryId>(
    recentExpenseCategories[0] ?? "food"
  );
  const [occurredOn, setOccurredOn] = useState<string>(todayVn);
  const [showDateEditor, setShowDateEditor] = useState<boolean>(false);
  const [note, setNote] = useState<string>("");
  const [formError, setFormError] = useState<string | null>(null);
  const [saveToast, setSaveToast] = useState<string | null>(null);

  const [confirmClearOpen, setConfirmClearOpen] = useState<boolean>(false);
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [editAmountText, setEditAmountText] = useState<string>("");
  const [editDate, setEditDate] = useState<string>(todayVn);
  const [editCategoryId, setEditCategoryId] = useState<LedgerCategoryId>("food");
  const [editNote, setEditNote] = useState<string>("");
  const [editError, setEditError] = useState<string | null>(null);

  const [selectedLegacyIds, setSelectedLegacyIds] = useState<string[]>(() =>
    legacyCandidates.map((c) => c.legacyEventId)
  );

  const parsedPreview = parseVndInput(amountText);

  const categoriesForDirection = useMemo(() => {
    const base =
      direction === "outflow" ? EXPENSE_CATEGORIES : INCOME_CATEGORIES;
    const recentOrder =
      direction === "outflow"
        ? recentExpenseCategories
        : recentIncomeCategories;
    return [...base].sort((a, b) => {
      const idxA = recentOrder.indexOf(a.id as never);
      const idxB = recentOrder.indexOf(b.id as never);
      const rankA = idxA === -1 ? 999 : idxA;
      const rankB = idxB === -1 ? 999 : idxB;
      return rankA - rankB;
    });
  }, [direction, recentExpenseCategories, recentIncomeCategories]);

  const handleDirectionSwitch = (nextDir: LedgerDirection) => {
    setDirection(nextDir);
    setCategoryId(
      nextDir === "outflow"
        ? (recentExpenseCategories[0] ?? "food")
        : (recentIncomeCategories[0] ?? "salary")
    );
    setFormError(null);
  };

  const handleSubmitEntry = () => {
    setSaveToast(null);
    if (parsedPreview.error) {
      setFormError(parsedPreview.error);
      return;
    }
    if (parsedPreview.value === null || parsedPreview.value <= 0) {
      setFormError("Hãy nhập số tiền nguyên VND lớn hơn 0.");
      return;
    }
    if (!isValidDateIso(occurredOn)) {
      setFormError("Ngày giao dịch phải đúng định dạng YYYY-MM-DD.");
      return;
    }

    const ok = onAddEntry({
      direction,
      amountVnd: parsedPreview.value,
      occurredOn,
      categoryId,
      note,
    });
    if (!ok) {
      setFormError("Không thể lưu giao dịch; kiểm tra lại số tiền và ngày.");
      return;
    }

    setAmountText("");
    setNote("");
    setFormError(null);
    setSaveToast(
      `Đã lưu ${direction === "outflow" ? "khoản chi" : "khoản thu"} ${formatVnd(parsedPreview.value)} (${getCategoryMeta(categoryId).label}).`
    );
    const entryMonth = occurredOn.slice(0, 7);
    if (entryMonth !== activeMonth) {
      onSelectMonth(entryMonth);
    }
  };

  const startEdit = (entry: LedgerEntry) => {
    setEditingEntryId(entry.entry_id);
    setEditAmountText(String(entry.amount_vnd));
    setEditDate(entry.occurred_on);
    setEditCategoryId(entry.category_id);
    setEditNote(entry.note ?? "");
    setEditError(null);
  };

  const commitEdit = (entry: LedgerEntry) => {
    const parsed = parseVndInput(editAmountText);
    if (parsed.error) {
      setEditError(parsed.error);
      return;
    }
    if (parsed.value === null || parsed.value <= 0) {
      setEditError("Số tiền phải là số nguyên VND > 0.");
      return;
    }
    if (!isValidDateIso(editDate)) {
      setEditError("Ngày không hợp lệ (YYYY-MM-DD).");
      return;
    }
    const ok = onUpdateEntry(entry.entry_id, {
      direction: entry.direction,
      amountVnd: parsed.value,
      occurredOn: editDate,
      categoryId: editCategoryId,
      note: editNote,
    });
    if (!ok) {
      setEditError("Không cập nhật được giao dịch.");
      return;
    }
    setEditingEntryId(null);
  };

  const groupedByDate = useMemo(() => {
    const map = new Map<string, LedgerEntry[]>();
    const sorted = [...entriesInMonth].sort((a, b) =>
      b.occurred_on.localeCompare(a.occurred_on)
    );
    for (const item of sorted) {
      const list = map.get(item.occurred_on) ?? [];
      list.push(item);
      map.set(item.occurred_on, list);
    }
    return Array.from(map.entries());
  }, [entriesInMonth]);

  return (
    <section aria-labelledby="ledger-tab-heading" className="space-y-5">
      {/* Legacy v0.1 optional migration card — NEVER auto-imported */}
      {legacyCandidates.length > 0 && (
        <div className="rounded-2xl border border-blue-200 bg-[var(--cm-info-bg)] p-4 text-sm text-slate-900">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="font-bold text-blue-950">
                Phát hiện hồ sơ cũ (<code>can_mua_saved_profile_v1</code>)
              </p>
              <p className="mt-0.5 text-xs text-slate-700">
                Chỉ hiển thị các khoản phát sinh một lần đã nhập trước đây để bạn tự chọn nếu muốn
                đưa vào sổ. Hệ thống <strong>không tự nhập</strong> dòng dự kiến/nợ cũ hay biến số
                dư cũ thành ngân sách, và giữ nguyên key cũ.
              </p>
            </div>
            <button
              type="button"
              onClick={onDismissLegacy}
              className="rounded-lg border border-blue-300 bg-white px-2.5 py-1 text-xs font-semibold text-blue-900 hover:bg-blue-50"
            >
              Không nhập
            </button>
          </div>
          <ul className="mt-3 space-y-1.5 text-xs">
            {legacyCandidates.map((cand) => {
              const checked = selectedLegacyIds.includes(cand.legacyEventId);
              return (
                <li
                  key={cand.legacyEventId}
                  className="flex items-center justify-between rounded-lg bg-white px-3 py-2"
                >
                  <label className="flex cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => {
                        setSelectedLegacyIds((prev) =>
                          e.target.checked
                            ? [...prev, cand.legacyEventId]
                            : prev.filter((id) => id !== cand.legacyEventId)
                        );
                      }}
                    />
                    <span className="font-semibold">{cand.label}</span>
                    <span className="text-slate-500">({formatDateVi(cand.occurredOn)})</span>
                  </label>
                  <span className="font-bold tabular-nums">
                    {cand.direction === "outflow" ? "-" : "+"}
                    {formatVnd(cand.amountVnd)}
                  </span>
                </li>
              );
            })}
          </ul>
          <div className="mt-3 flex justify-end">
            <button
              type="button"
              onClick={() => onImportLegacy(selectedLegacyIds)}
              className="rounded-xl bg-[var(--cm-info)] px-3.5 py-2 text-xs font-semibold text-white hover:opacity-95"
            >
              Nhập các khoản đã chọn ({selectedLegacyIds.length})
            </button>
          </div>
        </div>
      )}

      {/* Quick Ledger Entry Card */}
      <div className="rounded-2xl border border-[var(--cm-border)] bg-white p-4 shadow-xs sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3">
          <div>
            <h2
              id="ledger-tab-heading"
              className="text-lg font-bold text-[var(--cm-text)] sm:text-xl"
            >
              Ghi sổ Thu / Chi
            </h2>
            <p className="hidden text-xs text-[var(--cm-text-muted)] sm:block">
              Nhập số tiền và chọn danh mục — không cần khai hồ sơ thu nhập hay kỳ hạn.
            </p>
          </div>

          <div
            role="group"
            aria-label="Loại giao dịch"
            className="inline-flex rounded-xl border border-[var(--cm-border)] bg-[var(--cm-canvas)] p-1"
          >
            <button
              type="button"
              aria-pressed={direction === "outflow"}
              onClick={() => handleDirectionSwitch("outflow")}
              className={`min-h-[40px] rounded-lg px-4 py-1.5 text-sm font-bold transition ${
                direction === "outflow"
                  ? "bg-[var(--cm-primary)] text-white"
                  : "text-[var(--cm-text-muted)] hover:text-[var(--cm-text)]"
              }`}
            >
              Tiền chi
            </button>
            <button
              type="button"
              aria-pressed={direction === "inflow"}
              onClick={() => handleDirectionSwitch("inflow")}
              className={`min-h-[40px] rounded-lg px-4 py-1.5 text-sm font-bold transition ${
                direction === "inflow"
                  ? "bg-[#166534] text-white"
                  : "text-[var(--cm-text-muted)] hover:text-[var(--cm-text)]"
              }`}
            >
              Tiền thu
            </button>
          </div>
        </div>

        <div className="mt-3 space-y-2.5 sm:mt-5 sm:space-y-4">
          {/* Amount Input */}
          <div>
            <div className="flex items-baseline justify-between gap-2">
              <label
                htmlFor="ledger-amount-input"
                className="block text-sm font-bold text-[var(--cm-text)]"
              >
                {direction === "outflow" ? "Tiền chi (VND)" : "Tiền thu (VND)"} *
              </label>
              {parsedPreview.value !== null && (
                <span className="text-sm font-bold text-[var(--cm-primary)] tabular-nums">
                  {formatVnd(parsedPreview.value)}
                </span>
              )}
            </div>
            <input
              id="ledger-amount-input"
              type="text"
              inputMode="numeric"
              value={amountText}
              onChange={(e) => {
                setAmountText(e.target.value);
                setFormError(null);
              }}
              placeholder="Ví dụ: 50.000 hoặc 900000"
              className="mt-1 w-full rounded-xl border-2 border-[var(--cm-control-border)] bg-white px-3.5 py-2 text-lg font-bold text-[var(--cm-text)] tabular-nums focus:border-[var(--cm-primary)] sm:mt-1.5 sm:px-4 sm:py-3 sm:text-xl"
            />
          </div>

          {/* Category Grid */}
          <div>
            <span className="block text-sm font-bold text-[var(--cm-text)]">
              Danh mục *
            </span>
            <div
              role="group"
              aria-label="Chọn danh mục giao dịch"
              className="mt-1.5 grid grid-cols-2 gap-1.5 sm:mt-2 sm:grid-cols-5 sm:gap-2"
            >
              {categoriesForDirection.map((cat) => {
                const isSelected = categoryId === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => setCategoryId(cat.id)}
                    className={`flex min-h-[44px] items-center gap-2 rounded-xl border-2 px-3 py-2 text-left text-xs font-semibold transition ${
                      isSelected
                        ? "border-[var(--cm-primary)] bg-[var(--cm-primary-soft)] text-[var(--cm-primary)]"
                        : "border-slate-200 bg-white text-[var(--cm-text)] hover:border-slate-300 hover:bg-slate-50"
                    }`}
                  >
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: cat.colorHex }}
                      aria-hidden="true"
                    />
                    <span className="truncate">{cat.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Date (default today VN) + Optional Note */}
          <div className="grid gap-3 sm:grid-cols-[1fr_1.4fr]">
            <div>
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[var(--cm-text-muted)]">
                  Ngày:{" "}
                  <strong className="text-[var(--cm-text)]">
                    {occurredOn === todayVn
                      ? `Hôm nay (${formatDateVi(occurredOn)})`
                      : formatDateVi(occurredOn)}
                  </strong>
                </span>
                <button
                  type="button"
                  onClick={() => setShowDateEditor((v) => !v)}
                  className="text-xs font-semibold text-[var(--cm-primary)] hover:underline"
                >
                  {showDateEditor ? "Thu gọn ngày" : "Đổi ngày"}
                </button>
              </div>
              {showDateEditor && (
                <input
                  id="ledger-date-input"
                  type="date"
                  aria-label="Ngày giao dịch"
                  value={occurredOn}
                  onChange={(e) => setOccurredOn(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-[var(--cm-control-border)] px-3 py-2 text-sm tabular-nums"
                />
              )}
            </div>

            <div>
              <label
                htmlFor="ledger-note-input"
                className="sr-only"
              >
                Ghi chú (tùy chọn)
              </label>
              <input
                id="ledger-note-input"
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Ghi chú tùy chọn (vd: Cơm trưa, Vé xe)..."
                className="w-full rounded-xl border border-[var(--cm-control-border)] px-3 py-2 text-sm"
              />
            </div>
          </div>

          {formError && (
            <p
              role="alert"
              className="rounded-xl border border-rose-200 bg-[var(--cm-danger-bg)] px-3 py-2 text-xs font-medium text-[var(--cm-danger)]"
            >
              {formError}
            </p>
          )}

          {saveToast && (
            <p
              role="status"
              className="rounded-xl border border-emerald-200 bg-[var(--cm-success-bg)] px-3 py-2 text-xs font-semibold text-[var(--cm-success)]"
            >
              {saveToast}
            </p>
          )}

          <button
            type="button"
            onClick={handleSubmitEntry}
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--cm-primary)] px-5 py-3 text-base font-bold text-white hover:bg-[var(--cm-primary-hover)]"
          >
            <PlusCircle className="h-5 w-5" />
            {direction === "outflow" ? "Lưu khoản chi" : "Lưu khoản thu"}
          </button>
        </div>
      </div>

      {/* Browser Persistence & Privacy Controls (Default OFF) */}
      <div className="rounded-2xl border border-[var(--cm-border)] bg-white p-4 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <label className="flex cursor-pointer items-start gap-2.5 text-sm font-semibold text-[var(--cm-text)]">
            <input
              id="ledger-optin-storage"
              type="checkbox"
              checked={persistLocally}
              onChange={(e) => onTogglePersist(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded accent-[var(--cm-primary)]"
            />
            <span className="inline-flex items-center gap-1.5">
              {persistLocally ? (
                <ShieldCheck className="h-4 w-4 text-[var(--cm-success)]" />
              ) : (
                <ShieldAlert className="h-4 w-4 text-[var(--cm-warning)]" />
              )}
              Lưu sổ trên thiết bị này
            </span>
          </label>

          <div className="flex items-center gap-2">
            {!confirmClearOpen ? (
              <button
                type="button"
                onClick={() => setConfirmClearOpen(true)}
                className="rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50"
              >
                Xóa sổ đã lưu
              </button>
            ) : (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onClearSaved();
                    setConfirmClearOpen(false);
                  }}
                  className="rounded-lg bg-rose-700 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-800"
                >
                  Xác nhận xóa hết
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClearOpen(false)}
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-700"
                >
                  Hủy
                </button>
              </div>
            )}
          </div>
        </div>
        <p className="mt-1.5 text-xs text-[var(--cm-text-muted)]">
          {persistLocally
            ? "Đang lưu cục bộ trên trình duyệt này (chưa mã hóa, không tự đồng bộ server; không lưu ảnh hoặc khóa API)."
            : "Mặc định tắt: dữ liệu chỉ giữ tạm trong phiên mở hiện tại, tải lại trang sẽ mất."}
        </p>
        {storageNotice && (
          <p className="mt-1.5 text-xs font-medium text-amber-900" role="status">
            {storageNotice}
          </p>
        )}
      </div>

      {/* History List for Active Month */}
      <div className="rounded-2xl border border-[var(--cm-border)] bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <h3 className="text-base font-bold text-[var(--cm-text)]">
            Sổ giao dịch {formatMonthVi(activeMonth)} ({entriesInMonth.length})
          </h3>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label="Tháng trước"
              onClick={() => onSelectMonth(shiftMonthIso(activeMonth, -1))}
              className="rounded-lg border border-slate-200 p-1.5 text-slate-700 hover:bg-slate-50"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="min-w-[110px] text-center text-xs font-bold text-[var(--cm-text)]">
              {formatMonthVi(activeMonth)}
            </span>
            <button
              type="button"
              aria-label="Tháng sau"
              onClick={() => onSelectMonth(shiftMonthIso(activeMonth, 1))}
              className="rounded-lg border border-slate-200 p-1.5 text-slate-700 hover:bg-slate-50"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        {groupedByDate.length === 0 ? (
          <p className="py-6 text-center text-sm text-[var(--cm-text-muted)]">
            Chưa có giao dịch nào được ghi trong {formatMonthVi(activeMonth)}.
          </p>
        ) : (
          <div className="mt-3 space-y-4">
            {groupedByDate.map(([dayIso, dayEntries]) => (
              <div key={dayIso} className="space-y-1.5">
                <div className="text-xs font-bold uppercase tracking-wide text-[var(--cm-text-muted)]">
                  {dayIso === todayVn
                    ? `Hôm nay — ${formatDateVi(dayIso)}`
                    : formatDateVi(dayIso)}
                </div>
                <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-[var(--cm-canvas)]">
                  {dayEntries.map((entry) => {
                    const meta = getCategoryMeta(entry.category_id);
                    const isEditing = editingEntryId === entry.entry_id;
                    const editChoices =
                      entry.direction === "outflow"
                        ? EXPENSE_CATEGORIES
                        : INCOME_CATEGORIES;

                    return (
                      <li key={entry.entry_id} className="p-3 text-sm">
                        {isEditing ? (
                          <div className="space-y-2">
                            <div className="grid gap-2 sm:grid-cols-3">
                              <input
                                type="text"
                                inputMode="numeric"
                                aria-label="Sửa số tiền (VND)"
                                value={editAmountText}
                                onChange={(e) => setEditAmountText(e.target.value)}
                                className="rounded-lg border border-[var(--cm-control-border)] bg-white px-2.5 py-1.5 text-sm font-bold tabular-nums"
                              />
                              <select
                                aria-label="Sửa danh mục"
                                value={editCategoryId}
                                onChange={(e) =>
                                  setEditCategoryId(
                                    e.target.value as LedgerCategoryId
                                  )
                                }
                                className="rounded-lg border border-[var(--cm-control-border)] bg-white px-2.5 py-1.5 text-sm"
                              >
                                {editChoices.map((c) => (
                                  <option key={c.id} value={c.id}>
                                    {c.label}
                                  </option>
                                ))}
                              </select>
                              <input
                                type="date"
                                aria-label="Sửa ngày"
                                value={editDate}
                                onChange={(e) => setEditDate(e.target.value)}
                                className="rounded-lg border border-[var(--cm-control-border)] bg-white px-2.5 py-1.5 text-sm tabular-nums"
                              />
                            </div>
                            <input
                              type="text"
                              aria-label="Sửa ghi chú"
                              value={editNote}
                              onChange={(e) => setEditNote(e.target.value)}
                              placeholder="Ghi chú"
                              className="w-full rounded-lg border border-[var(--cm-control-border)] bg-white px-2.5 py-1.5 text-xs"
                            />
                            {editError && (
                              <p className="text-xs text-[var(--cm-danger)]">
                                {editError}
                              </p>
                            )}
                            <div className="flex gap-2">
                              <button
                                type="button"
                                onClick={() => commitEdit(entry)}
                                className="rounded-lg bg-[var(--cm-primary)] px-3 py-1 text-xs font-semibold text-white"
                              >
                                Lưu sửa
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingEntryId(null)}
                                className="rounded-lg border border-slate-300 bg-white px-3 py-1 text-xs font-semibold text-slate-700"
                              >
                                Hủy
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span
                                  className="inline-block h-2.5 w-2.5 rounded-full"
                                  style={{ backgroundColor: meta.colorHex }}
                                  aria-hidden="true"
                                />
                                <span className="font-bold text-[var(--cm-text)]">
                                  {meta.label}
                                </span>
                                {entry.source_review_id && (
                                  <StatusBadge tone="primary">
                                    Từ Cân mua
                                  </StatusBadge>
                                )}
                              </div>
                              {entry.note && (
                                <p className="mt-0.5 text-xs text-[var(--cm-text-muted)]">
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
                                aria-label={`Sửa giao dịch ${meta.label}`}
                                onClick={() => startEdit(entry)}
                                className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-700 hover:bg-slate-50"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                aria-label={`Xóa giao dịch ${meta.label}`}
                                onClick={() => onDeleteEntry(entry.entry_id)}
                                className="rounded-lg border border-rose-200 bg-white p-1.5 text-rose-700 hover:bg-rose-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
