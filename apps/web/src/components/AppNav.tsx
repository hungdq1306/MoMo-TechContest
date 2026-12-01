import {
  BarChart3,
  CalendarDays,
  NotebookPen,
  PiggyBank,
  Scale,
} from "lucide-react";

export type AppTabId =
  | "ledger"
  | "calendar"
  | "purchase"
  | "reports"
  | "budget";

interface NavItem {
  id: AppTabId;
  label: string;
  shortDesc: string;
  Icon: typeof NotebookPen;
}

const NAV_ITEMS: NavItem[] = [
  { id: "ledger", label: "Thu/chi", shortDesc: "Ghi sổ nhanh", Icon: NotebookPen },
  { id: "calendar", label: "Lịch", shortDesc: "Theo ngày", Icon: CalendarDays },
  { id: "purchase", label: "Cân mua", shortDesc: "Kiểm tra mua", Icon: Scale },
  { id: "reports", label: "Báo cáo", shortDesc: "Thu · Chi", Icon: BarChart3 },
  { id: "budget", label: "Ngân sách", shortDesc: "Hạn mức tháng", Icon: PiggyBank },
];

interface AppNavProps {
  activeTab: AppTabId;
  onSelectTab: (tab: AppTabId) => void;
  hasRecordedAlert?: boolean;
}

export function AppNav({ activeTab, onSelectTab }: AppNavProps) {
  return (
    <>
      {/* Desktop & tablet horizontal tab bar */}
      <nav
        aria-label="Điều hướng chính Cân Mua"
        className="hidden rounded-2xl border border-[var(--cm-border)] bg-white p-1.5 shadow-xs sm:block"
      >
        <ol className="grid grid-cols-5 gap-1.5">
          {NAV_ITEMS.map(({ id, label, shortDesc, Icon }) => {
            const isActive = activeTab === id;
            return (
              <li key={id}>
                <button
                  type="button"
                  onClick={() => onSelectTab(id)}
                  aria-current={isActive ? "page" : undefined}
                  className={`flex min-h-[48px] w-full items-center justify-center gap-2.5 rounded-xl px-3 py-2 text-left transition ${
                    isActive
                      ? "bg-[var(--cm-primary)] text-white shadow-xs"
                      : "bg-white text-[var(--cm-text)] hover:bg-[var(--cm-primary-soft)]"
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="min-w-0">
                    <span className="block text-sm font-bold leading-tight">
                      {label}
                    </span>
                    <span
                      className={`block text-[11px] leading-tight ${
                        isActive ? "text-pink-100" : "text-[var(--cm-text-muted)]"
                      }`}
                    >
                      {shortDesc}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      {/* Mobile bottom tab bar */}
      <nav
        aria-label="Điều hướng di động Cân Mua"
        className="cm-mobile-nav fixed inset-x-0 bottom-0 z-30 border-t border-[var(--cm-border)] bg-white/95 px-2 py-1 backdrop-blur-xs sm:hidden"
      >
        <ol className="grid grid-cols-5 gap-1">
          {NAV_ITEMS.map(({ id, label, Icon }) => {
            const isActive = activeTab === id;
            return (
              <li key={id} className="min-w-0">
                <button
                  type="button"
                  onClick={() => onSelectTab(id)}
                  aria-current={isActive ? "page" : undefined}
                  className={`flex min-h-[48px] w-full flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 text-[10.5px] font-semibold transition ${
                    isActive
                      ? "bg-[var(--cm-primary-soft)] text-[var(--cm-primary)]"
                      : "text-[var(--cm-text-muted)] hover:text-[var(--cm-text)]"
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">{label}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </nav>
    </>
  );
}
