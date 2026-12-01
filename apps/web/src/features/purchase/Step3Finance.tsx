import { ArrowLeft, Calculator, Plus, ShieldCheck, Trash2 } from "lucide-react";
import type { ConfirmedProduct } from "../../api/types";
import { formatVnd } from "../../lib/money";
import type {
  CashEventDraft,
  CreditOptionDraft,
  RecurringFlowDraft,
  Step3Draft,
} from "../../lib/validation";

interface Step3FinanceProps {
  confirmedProduct: ConfirmedProduct | null;
  draft: Step3Draft;
  errors: Record<string, string>;
  isPending: boolean;
  saveProfileLocally: boolean;
  savedProfileAt: string | null;
  onToggleSaveProfile: (enabled: boolean) => void;
  onClearSavedProfile: () => void;
  onUpdate: (updater: (prev: Step3Draft) => Step3Draft) => void;
  onBackToStep2: () => void;
  onSubmitSimulate: () => void;
}

const CREDIT_LABELS: Record<CreditOptionDraft["planCode"], string> = {
  pay_later_1: "Trả sau 1 kỳ",
  installments_3: "Trả góp 3 kỳ",
  installments_6: "Trả góp 6 kỳ",
};

export function Step3Finance({
  confirmedProduct,
  draft,
  errors,
  isPending,
  saveProfileLocally,
  savedProfileAt,
  onToggleSaveProfile,
  onClearSavedProfile,
  onUpdate,
  onBackToStep2,
  onSubmitSimulate,
}: Step3FinanceProps) {
  const addRecurringFlow = () => {
    onUpdate((prev) => ({
      ...prev,
      recurringFlows: [
        ...prev.recurringFlows,
        {
          flow_id: `flow_${Date.now().toString(36)}`,
          label: "Thu nhập hoặc chi định kỳ",
          direction: "inflow",
          amountText: "",
          anchorDayText: "1",
          startDate: prev.asOfDate || "2027-01-01",
          endDate: "",
          category: "income",
        },
      ],
    }));
  };

  const addCashEvent = (target: "oneOffEvents" | "existingDebtEvents") => {
    onUpdate((prev) => ({
      ...prev,
      [target]: [
        ...prev[target],
        {
          event_id: `${target === "existingDebtEvents" ? "debt" : "ev"}_${Date.now().toString(36)}`,
          label:
            target === "existingDebtEvents"
              ? "Nghĩa vụ nợ hiện tại"
              : "Khoản thu/chi một lần",
          direction: "outflow",
          amountText: "",
          eventDate: prev.asOfDate || "2027-01-01",
          category:
            target === "existingDebtEvents" ? "existing_debt" : "one_off_expense",
        } satisfies CashEventDraft,
      ],
    }));
  };

  const updateCredit = (
    slot: "payLater1" | "installments3" | "installments6",
    patch: Partial<CreditOptionDraft>
  ) => {
    onUpdate((prev) => ({
      ...prev,
      [slot]: { ...prev[slot], ...patch },
    }));
  };

  return (
    <section
      aria-labelledby="step3-heading"
      className="space-y-6 rounded-2xl border border-[var(--cm-border)] bg-white p-5 shadow-xs sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
        <div>
          <h2 id="step3-heading" className="text-xl font-bold text-[var(--cm-text)]">
            Bước 3: Hồ sơ tài chính &amp; Điều khoản thanh toán
          </h2>
          <p className="mt-1 text-sm text-[var(--cm-text-muted)]">
            Ngày nghiệp vụ theo định dạng <code>YYYY-MM-DD</code> (giờ Việt Nam). Ô phí để trống
            là <strong>Chưa rõ</strong>, khác với <strong>0 ₫</strong>.
          </p>
        </div>
        {confirmedProduct && (
          <div className="rounded-xl border border-[var(--cm-primary-tint)] bg-[var(--cm-primary-soft)] px-3.5 py-2 text-xs">
            <span className="block font-semibold text-[var(--cm-text)]">
              {confirmedProduct.product_name}
              {confirmedProduct.variant ? ` (${confirmedProduct.variant})` : ""}
            </span>
            <span className="font-bold text-[var(--cm-primary)] tabular-nums">
              Giá xác nhận: {formatVnd(confirmedProduct.confirmed_price_vnd)}
            </span>
          </div>
        )}
      </div>

      {/* Nhom 1: Moc ngay va so du / du phong */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label htmlFor="fin-asof" className="block text-sm font-semibold text-[var(--cm-text)]">
            Ngày bắt đầu xem xét *
          </label>
          <input
            id="fin-asof"
            type="date"
            value={draft.asOfDate}
            onChange={(e) => onUpdate((p) => ({ ...p, asOfDate: e.target.value }))}
            className="mt-1 w-full rounded-xl border border-[var(--cm-control-border)] px-3 py-2 text-sm tabular-nums"
          />
          {errors.asOfDate && (
            <p className="mt-1 text-xs text-[var(--cm-danger)]" role="alert">
              {errors.asOfDate}
            </p>
          )}
        </div>

        <div>
          <label htmlFor="fin-purchase" className="block text-sm font-semibold text-[var(--cm-text)]">
            Ngày mua dự kiến *
          </label>
          <input
            id="fin-purchase"
            type="date"
            value={draft.purchaseDate}
            onChange={(e) => onUpdate((p) => ({ ...p, purchaseDate: e.target.value }))}
            className="mt-1 w-full rounded-xl border border-[var(--cm-control-border)] px-3 py-2 text-sm tabular-nums"
          />
          {errors.purchaseDate && (
            <p className="mt-1 text-xs text-[var(--cm-danger)]" role="alert">
              {errors.purchaseDate}
            </p>
          )}
        </div>

        <div>
          <label htmlFor="fin-balance" className="block text-sm font-semibold text-[var(--cm-text)]">
            Số dư ban đầu (VND) *
          </label>
          <input
            id="fin-balance"
            type="text"
            inputMode="numeric"
            value={draft.initialBalanceText}
            onChange={(e) =>
              onUpdate((p) => ({ ...p, initialBalanceText: e.target.value }))
            }
            placeholder="Ví dụ: 9.000.000"
            className="mt-1 w-full rounded-xl border border-[var(--cm-control-border)] px-3 py-2 text-sm tabular-nums"
          />
          {errors.initialBalanceText && (
            <p className="mt-1 text-xs text-[var(--cm-danger)]" role="alert">
              {errors.initialBalanceText}
            </p>
          )}
        </div>

        <div>
          <label htmlFor="fin-reserve" className="block text-sm font-semibold text-[var(--cm-text)]">
            Ngưỡng dự phòng (VND) *
          </label>
          <input
            id="fin-reserve"
            type="text"
            inputMode="numeric"
            value={draft.reserveFloorText}
            onChange={(e) =>
              onUpdate((p) => ({ ...p, reserveFloorText: e.target.value }))
            }
            placeholder="Ví dụ: 5.000.000"
            className="mt-1 w-full rounded-xl border border-[var(--cm-control-border)] px-3 py-2 text-sm tabular-nums"
          />
          <p className="mt-1 text-[11px] text-[var(--cm-text-muted)]">
            Khoản bạn muốn giữ lại để xoay xở khi cần.
          </p>
          {errors.reserveFloorText && (
            <p className="mt-1 text-xs text-[var(--cm-danger)]" role="alert">
              {errors.reserveFloorText}
            </p>
          )}
        </div>
      </div>

      {/* Nhom 2: Dong tien lap lai hang thang (recurring_flows) */}
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-[var(--cm-text)]">
              Thu nhập / chi phí lặp lại theo tháng ({draft.recurringFlows.length}/20)
            </h3>
            <p className="text-xs text-[var(--cm-text-muted)]">
              Nếu dòng thu nhập đã là <strong>thu nhập ròng còn lại</strong>, không nhập trùng lại
              chi sinh hoạt hoặc nợ đã trừ trong đó.
            </p>
          </div>
          <button
            type="button"
            disabled={draft.recurringFlows.length >= 20}
            onClick={addRecurringFlow}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" />
            Thêm dòng lặp
          </button>
        </div>

        {draft.recurringFlows.length === 0 ? (
          <p className="text-xs text-[var(--cm-text-muted)]">
            Chưa có dòng tiền lặp lại nào.
          </p>
        ) : (
          <div className="space-y-2">
            {draft.recurringFlows.map((flow, idx) => (
              <div
                key={flow.flow_id}
                className="grid gap-2 rounded-xl border border-slate-200 bg-white p-3 sm:grid-cols-12"
              >
                <div className="sm:col-span-3">
                  <label htmlFor={`rec-label-${idx}`} className="block text-[11px] font-medium text-[var(--cm-text-muted)]">
                    Nhãn dòng tiền
                  </label>
                  <input
                    id={`rec-label-${idx}`}
                    type="text"
                    value={flow.label}
                    onChange={(e) =>
                      onUpdate((p) => {
                        const copy = [...p.recurringFlows];
                        copy[idx] = { ...copy[idx], label: e.target.value };
                        return { ...p, recurringFlows: copy };
                      })
                    }
                    className="mt-0.5 w-full rounded-lg border border-[var(--cm-control-border)] px-2.5 py-1.5 text-xs"
                  />
                  {errors[`recurring_${idx}_label`] && (
                    <p className="text-[11px] text-[var(--cm-danger)]">
                      {errors[`recurring_${idx}_label`]}
                    </p>
                  )}
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor={`rec-dir-${idx}`} className="block text-[11px] font-medium text-[var(--cm-text-muted)]">
                    Loại
                  </label>
                  <select
                    id={`rec-dir-${idx}`}
                    value={flow.direction}
                    onChange={(e) =>
                      onUpdate((p) => {
                        const copy = [...p.recurringFlows];
                        const dir = e.target.value as RecurringFlowDraft["direction"];
                        copy[idx] = {
                          ...copy[idx],
                          direction: dir,
                          category: dir === "inflow" ? "income" : "living_expense",
                        };
                        return { ...p, recurringFlows: copy };
                      })
                    }
                    className="mt-0.5 w-full rounded-lg border border-[var(--cm-control-border)] px-2 py-1.5 text-xs"
                  >
                    <option value="inflow">Thu (+)</option>
                    <option value="outflow">Chi (-)</option>
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor={`rec-amt-${idx}`} className="block text-[11px] font-medium text-[var(--cm-text-muted)]">
                    Số tiền (VND)
                  </label>
                  <input
                    id={`rec-amt-${idx}`}
                    type="text"
                    inputMode="numeric"
                    value={flow.amountText}
                    onChange={(e) =>
                      onUpdate((p) => {
                        const copy = [...p.recurringFlows];
                        copy[idx] = { ...copy[idx], amountText: e.target.value };
                        return { ...p, recurringFlows: copy };
                      })
                    }
                    className="mt-0.5 w-full rounded-lg border border-[var(--cm-control-border)] px-2.5 py-1.5 text-xs tabular-nums"
                  />
                  {errors[`recurring_${idx}_amount`] && (
                    <p className="text-[11px] text-[var(--cm-danger)]">
                      {errors[`recurring_${idx}_amount`]}
                    </p>
                  )}
                </div>

                <div className="sm:col-span-1">
                  <label htmlFor={`rec-day-${idx}`} className="block text-[11px] font-medium text-[var(--cm-text-muted)]">
                    Ngày (1–31)
                  </label>
                  <input
                    id={`rec-day-${idx}`}
                    type="text"
                    inputMode="numeric"
                    value={flow.anchorDayText}
                    onChange={(e) =>
                      onUpdate((p) => {
                        const copy = [...p.recurringFlows];
                        copy[idx] = { ...copy[idx], anchorDayText: e.target.value };
                        return { ...p, recurringFlows: copy };
                      })
                    }
                    className="mt-0.5 w-full rounded-lg border border-[var(--cm-control-border)] px-2 py-1.5 text-xs tabular-nums"
                  />
                  {errors[`recurring_${idx}_anchor`] && (
                    <p className="text-[11px] text-[var(--cm-danger)]">
                      {errors[`recurring_${idx}_anchor`]}
                    </p>
                  )}
                </div>

                <div className="sm:col-span-3">
                  <label htmlFor={`rec-start-${idx}`} className="block text-[11px] font-medium text-[var(--cm-text-muted)]">
                    Từ ngày → Đến ngày
                  </label>
                  <div className="mt-0.5 flex items-center gap-1">
                    <input
                      id={`rec-start-${idx}`}
                      type="date"
                      value={flow.startDate}
                      onChange={(e) =>
                        onUpdate((p) => {
                          const copy = [...p.recurringFlows];
                          copy[idx] = { ...copy[idx], startDate: e.target.value };
                          return { ...p, recurringFlows: copy };
                        })
                      }
                      className="w-1/2 rounded-lg border border-[var(--cm-control-border)] px-1.5 py-1.5 text-xs"
                    />
                    <input
                      aria-label={`Ngày kết thúc dòng ${flow.label}`}
                      type="date"
                      value={flow.endDate}
                      onChange={(e) =>
                        onUpdate((p) => {
                          const copy = [...p.recurringFlows];
                          copy[idx] = { ...copy[idx], endDate: e.target.value };
                          return { ...p, recurringFlows: copy };
                        })
                      }
                      className="w-1/2 rounded-lg border border-[var(--cm-control-border)] px-1.5 py-1.5 text-xs"
                    />
                  </div>
                  {(errors[`recurring_${idx}_start`] || errors[`recurring_${idx}_end`]) && (
                    <p className="text-[11px] text-[var(--cm-danger)]">
                      {errors[`recurring_${idx}_start`] ?? errors[`recurring_${idx}_end`]}
                    </p>
                  )}
                </div>

                <div className="flex items-end justify-end sm:col-span-1">
                  <button
                    type="button"
                    aria-label={`Xóa dòng ${flow.label}`}
                    onClick={() =>
                      onUpdate((p) => ({
                        ...p,
                        recurringFlows: p.recurringFlows.filter((_, i) => i !== idx),
                      }))
                    }
                    className="rounded-lg border border-rose-200 p-1.5 text-rose-700 hover:bg-rose-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Nhom 3: Su kien mot lan & Nghia vu no hien tai */}
      <div className="grid gap-4 lg:grid-cols-2">
        {(
          [
            {
              key: "oneOffEvents" as const,
              errPrefix: "oneoff",
              title: "Thu / chi một lần theo ngày",
              subtitle: "Các khoản chi lớn hoặc thưởng dự kiến trong kỳ.",
            },
            {
              key: "existingDebtEvents" as const,
              errPrefix: "debt",
              title: "Nghĩa vụ nợ hiện có (tách riêng)",
              subtitle: "Khoản trả nợ cũ — không nhập trùng vào chi sinh hoạt.",
            },
          ] as const
        ).map((group) => (
          <div
            key={group.key}
            className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[var(--cm-text)]">{group.title}</h3>
                <p className="text-xs text-[var(--cm-text-muted)]">{group.subtitle}</p>
              </div>
              <button
                type="button"
                onClick={() => addCashEvent(group.key)}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100"
              >
                <Plus className="h-3.5 w-3.5" />
                Thêm dòng
              </button>
            </div>

            {draft[group.key].length === 0 ? (
              <p className="text-xs text-[var(--cm-text-muted)]">Không có khoản phát sinh.</p>
            ) : (
              <div className="space-y-2">
                {draft[group.key].map((ev, idx) => (
                  <div
                    key={ev.event_id}
                    className="grid gap-2 rounded-xl border border-slate-200 bg-white p-2.5 sm:grid-cols-12"
                  >
                    <input
                      type="text"
                      aria-label="Mô tả sự kiện"
                      value={ev.label}
                      onChange={(e) =>
                        onUpdate((p) => {
                          const copy = [...p[group.key]];
                          copy[idx] = { ...copy[idx], label: e.target.value };
                          return { ...p, [group.key]: copy };
                        })
                      }
                      className="rounded-lg border border-[var(--cm-control-border)] px-2 py-1 text-xs sm:col-span-4"
                    />
                    <select
                      aria-label="Hướng tiền"
                      value={ev.direction}
                      onChange={(e) =>
                        onUpdate((p) => {
                          const copy = [...p[group.key]];
                          copy[idx] = {
                            ...copy[idx],
                            direction: e.target.value as CashEventDraft["direction"],
                          };
                          return { ...p, [group.key]: copy };
                        })
                      }
                      className="rounded-lg border border-[var(--cm-control-border)] px-1.5 py-1 text-xs sm:col-span-2"
                    >
                      <option value="outflow">Chi (-)</option>
                      <option value="inflow">Thu (+)</option>
                    </select>
                    <input
                      type="text"
                      inputMode="numeric"
                      aria-label="Số tiền sự kiện"
                      value={ev.amountText}
                      onChange={(e) =>
                        onUpdate((p) => {
                          const copy = [...p[group.key]];
                          copy[idx] = { ...copy[idx], amountText: e.target.value };
                          return { ...p, [group.key]: copy };
                        })
                      }
                      placeholder="VND"
                      className="rounded-lg border border-[var(--cm-control-border)] px-2 py-1 text-xs tabular-nums sm:col-span-2"
                    />
                    <input
                      type="date"
                      aria-label="Ngày sự kiện"
                      value={ev.eventDate}
                      onChange={(e) =>
                        onUpdate((p) => {
                          const copy = [...p[group.key]];
                          copy[idx] = { ...copy[idx], eventDate: e.target.value };
                          return { ...p, [group.key]: copy };
                        })
                      }
                      className="rounded-lg border border-[var(--cm-control-border)] px-1.5 py-1 text-xs sm:col-span-3"
                    />
                    <button
                      type="button"
                      aria-label={`Xóa sự kiện ${ev.label}`}
                      onClick={() =>
                        onUpdate((p) => ({
                          ...p,
                          [group.key]: p[group.key].filter((_, i) => i !== idx),
                        }))
                      }
                      className="flex items-center justify-center rounded-lg border border-rose-200 p-1 text-rose-700 hover:bg-rose-50 sm:col-span-1"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                    {(errors[`${group.errPrefix}_${idx}_label`] ||
                      errors[`${group.errPrefix}_${idx}_amount`] ||
                      errors[`${group.errPrefix}_${idx}_date`]) && (
                      <p className="text-[11px] text-[var(--cm-danger)] sm:col-span-12">
                        {errors[`${group.errPrefix}_${idx}_label`] ??
                          errors[`${group.errPrefix}_${idx}_amount`] ??
                          errors[`${group.errPrefix}_${idx}_date`]}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Nhom 4: Dieu khoan cho 3 phuong an tra sau / tra gop */}
      <div className="space-y-3">
        <div>
          <h3 className="text-sm font-bold text-[var(--cm-text)]">
            Điều khoản thanh toán cho Trả sau / Trả góp
          </h3>
          <p className="text-xs text-[var(--cm-text-muted)]">
            Tổng phí = tổng tiền phí cố định (VND). Để trống nếu chưa rõ (không coi là 0 ₫); nhập{" "}
            <code>0</code> nếu gói xác nhận miễn phí 0 ₫.
          </p>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          {(
            [
              ["payLater1", draft.payLater1],
              ["installments3", draft.installments3],
              ["installments6", draft.installments6],
            ] as const
          ).map(([slot, opt]) => {
            const prefix = `terms_${opt.planCode}`;
            return (
              <div
                key={opt.planCode}
                className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-[var(--cm-text)]">
                    {CREDIT_LABELS[opt.planCode]}
                  </span>
                  <select
                    aria-label={`Áp dụng ${CREDIT_LABELS[opt.planCode]}`}
                    value={opt.applicability}
                    onChange={(e) =>
                      updateCredit(slot, {
                        applicability: e.target.value as CreditOptionDraft["applicability"],
                      })
                    }
                    className="rounded-lg border border-[var(--cm-control-border)] bg-white px-2 py-1 text-xs"
                  >
                    <option value="applicable">Áp dụng</option>
                    <option value="not_applicable">Không áp dụng</option>
                  </select>
                </div>

                {opt.applicability === "applicable" && (
                  <div className="space-y-2.5 text-xs">
                    <div>
                      <label htmlFor={`${prefix}-due`} className="block font-medium text-[var(--cm-text)]">
                        Ngày đến hạn đầu tiên (YYYY-MM-DD)
                      </label>
                      <input
                        id={`${prefix}-due`}
                        type="date"
                        value={opt.firstDueDate}
                        onChange={(e) =>
                          updateCredit(slot, { firstDueDate: e.target.value })
                        }
                        className="mt-1 w-full rounded-lg border border-[var(--cm-control-border)] bg-white px-2.5 py-1.5 text-xs"
                      />
                      {errors[`${prefix}_firstDueDate`] && (
                        <p className="mt-0.5 text-[11px] text-[var(--cm-danger)]">
                          {errors[`${prefix}_firstDueDate`]}
                        </p>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label htmlFor={`${prefix}-anchor`} className="block font-medium text-[var(--cm-text)]">
                          Ngày neo (1–31)
                        </label>
                        <input
                          id={`${prefix}-anchor`}
                          type="text"
                          inputMode="numeric"
                          value={opt.dueAnchorDayText}
                          onChange={(e) =>
                            updateCredit(slot, { dueAnchorDayText: e.target.value })
                          }
                          placeholder="Mặc định theo ngày đầu"
                          className="mt-1 w-full rounded-lg border border-[var(--cm-control-border)] bg-white px-2 py-1.5 text-xs tabular-nums"
                        />
                        {errors[`${prefix}_dueAnchorDay`] && (
                          <p className="mt-0.5 text-[11px] text-[var(--cm-danger)]">
                            {errors[`${prefix}_dueAnchorDay`]}
                          </p>
                        )}
                      </div>

                      <div>
                        <label htmlFor={`${prefix}-fee`} className="block font-medium text-[var(--cm-text)]">
                          Tổng phí (VND)
                        </label>
                        <input
                          id={`${prefix}-fee`}
                          type="text"
                          inputMode="numeric"
                          value={opt.totalFeeText}
                          onChange={(e) =>
                            updateCredit(slot, { totalFeeText: e.target.value })
                          }
                          placeholder="Trống = chưa rõ"
                          className="mt-1 w-full rounded-lg border border-[var(--cm-control-border)] bg-white px-2 py-1.5 text-xs tabular-nums"
                        />
                        {errors[`${prefix}_totalFee`] && (
                          <p className="mt-0.5 text-[11px] text-[var(--cm-danger)]">
                            {errors[`${prefix}_totalFee`]}
                          </p>
                        )}
                      </div>
                    </div>

                    <div>
                      <label htmlFor={`${prefix}-mode`} className="block font-medium text-[var(--cm-text)]">
                        Cách thu phí
                      </label>
                      <select
                        id={`${prefix}-mode`}
                        value={opt.feeCollectionMode}
                        onChange={(e) =>
                          updateCredit(slot, {
                            feeCollectionMode: e.target
                              .value as CreditOptionDraft["feeCollectionMode"],
                          })
                        }
                        className="mt-1 w-full rounded-lg border border-[var(--cm-control-border)] bg-white px-2 py-1.5 text-xs"
                      >
                        <option value="">Chưa rõ (null)</option>
                        <option value="spread_even">Chia đều qua các kỳ (spread_even)</option>
                        <option value="upfront">Thu trước ngày mua (upfront)</option>
                        <option value="unsupported">
                          Lãi dư nợ giảm dần / APR (chưa hỗ trợ)
                        </option>
                      </select>
                    </div>

                    <label className="flex items-center gap-2 pt-0.5 text-[11px] text-[var(--cm-text-muted)]">
                      <input
                        type="checkbox"
                        checked={opt.isAssumedTerms}
                        onChange={(e) =>
                          updateCredit(slot, { isAssumedTerms: e.target.checked })
                        }
                      />
                      <span>Đánh dấu đây là điều khoản giả định để thử nghiệm</span>
                    </label>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <label className="flex cursor-pointer items-start gap-2.5 text-sm font-semibold text-[var(--cm-text)]">
            <input
              id="step3-optin-storage"
              type="checkbox"
              checked={saveProfileLocally}
              onChange={(e) => onToggleSaveProfile(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-[var(--cm-primary)]"
            />
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4 text-[var(--cm-primary)]" />
              Lưu hồ sơ tài chính trên trình duyệt này
            </span>
          </label>

          {saveProfileLocally && (
            <button
              type="button"
              onClick={onClearSavedProfile}
              className="rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-50"
            >
              Xóa hồ sơ đã lưu
            </button>
          )}
        </div>
        <p className="mt-1.5 text-xs text-[var(--cm-text-muted)]">
          Mặc định tắt. Khi bật, trình duyệt chỉ lưu số dư, thu/chi định kỳ và điều khoản trả góp
          bằng <code>localStorage</code> để lần mở sau không phải gõ lại; không bao giờ lưu ảnh
          sản phẩm, base64 hay khóa API.
          {savedProfileAt && (
            <span className="ml-1 font-medium text-slate-700">
              (Đã lưu cục bộ lúc {new Date(savedProfileAt).toLocaleString("vi-VN")})
            </span>
          )}
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
        <button
          type="button"
          onClick={onBackToStep2}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50"
        >
          <ArrowLeft className="h-4 w-4" />
          Quay lại Xác nhận
        </button>

        <button
          type="button"
          disabled={isPending}
          onClick={onSubmitSimulate}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[var(--cm-primary)] px-5 py-2 text-sm font-semibold text-white hover:bg-[var(--cm-primary-hover)] disabled:cursor-not-allowed disabled:opacity-60"
        >
          <Calculator className="h-4 w-4" />
          {isPending ? "Đang mô phỏng..." : "Mô phỏng 5 phương án"}
        </button>
      </div>
    </section>
  );
}
