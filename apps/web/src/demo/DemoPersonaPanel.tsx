import { useState } from "react";
import { formatDateVi } from "../lib/dates";
import type { ActiveDemoPersona } from "../features/budget/useCanMuaApp";
import { DEMO_PERSONAS } from "./personas";

interface DemoPersonaPanelProps {
  active: ActiveDemoPersona | null;
  ledgerIsEmpty: boolean;
  onLoad: (personaId: string) => void;
  onExit: () => void;
  onReset?: () => void;
  onNavigate?: (tab: "ledger" | "calendar" | "budget") => void;
}

/** Hồ sơ mẫu cho giám khảo: nạp dữ liệu đầu vào, mọi kết quả vẫn do backend thật tính. */
export function DemoPersonaPanel({ active, ledgerIsEmpty, onLoad, onExit, onReset, onNavigate }: DemoPersonaPanelProps) {
  const [open, setOpen] = useState<boolean>(ledgerIsEmpty && active === null);

  return (
    <section
      aria-label="Hồ sơ mẫu"
      className="rounded-2xl border border-violet-200 bg-violet-50/70 p-3 shadow-xs sm:p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        {active ? (
          <p className="text-sm text-violet-950">
            <span className="rounded-full bg-violet-700 px-2 py-0.5 text-[11px] font-bold text-white">Hồ sơ mẫu</span>{" "}
            <strong>{active.name}</strong> · {active.role}
            {active.asOfDate && <> · ngày giả lập {formatDateVi(active.asOfDate)}</>}
            <span className="block text-[11px] text-violet-800">
              Dữ liệu mẫu chỉ nằm trong phiên này, không ghi đè sổ thật đã lưu. Mọi kết quả vẫn do máy chủ tính thật.
            </span>
            <span className="block text-[11px] text-violet-800">
              Sửa được hồ sơ: thêm/sửa/xóa khoản ở{" "}
              {onNavigate ? (
                <>
                  <button type="button" onClick={() => onNavigate("ledger")} className="font-semibold underline">Thu/chi</button>,{" "}
                  <button type="button" onClick={() => onNavigate("calendar")} className="font-semibold underline">Lịch</button>,{" "}
                  <button type="button" onClick={() => onNavigate("budget")} className="font-semibold underline">Ngân sách</button>
                </>
              ) : (
                "Thu/chi, Lịch, Ngân sách"
              )}
              ; sửa “Tiền đang có” = đổi tiền đầu tháng. Chỉnh sửa được giữ khi tua ngày giả lập.
            </span>
          </p>
        ) : (
          <p className="text-sm font-semibold text-violet-950">
            Thử nhanh với hồ sơ mẫu
            <span className="block text-[11px] font-normal text-violet-800">
              Nạp sẵn sổ thu chi, ngân sách và một món muốn mua để bấm “Kiểm tra Cân mua” ngay.
            </span>
          </p>
        )}
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className="rounded-xl border border-violet-300 bg-white px-3 py-1.5 text-xs font-semibold text-violet-900 hover:bg-violet-100"
          >
            {open ? "Ẩn danh sách" : active ? "Đổi hồ sơ" : "Chọn hồ sơ"}
          </button>
          {active && onReset && (
            <button
              type="button"
              onClick={onReset}
              className="rounded-xl border border-violet-300 bg-white px-3 py-1.5 text-xs font-semibold text-violet-900 hover:bg-violet-100"
            >
              Khôi phục hồ sơ gốc
            </button>
          )}
          {active && (
            <button
              type="button"
              onClick={onExit}
              className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
            >
              Thoát hồ sơ mẫu
            </button>
          )}
        </div>
      </div>

      {open && (
        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {DEMO_PERSONAS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                onLoad(p.id);
                setOpen(false);
              }}
              className={`rounded-xl border bg-white p-3 text-left transition hover:border-violet-500 hover:shadow-sm ${
                active?.id === p.id ? "border-violet-600 ring-2 ring-violet-300" : "border-violet-200"
              }`}
            >
              <p className="text-sm font-bold text-slate-900">{p.name}</p>
              <p className="text-[11px] font-medium text-violet-800">{p.role}</p>
              <p className="mt-1 text-xs text-slate-600">{p.tagline}</p>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
