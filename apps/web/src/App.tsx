import { Suspense, lazy, useEffect, useMemo, useState, type ComponentType } from "react";
import type { ExpenseCategoryId, IncomeCategoryId } from "./api/types";
import { AppNav } from "./components/AppNav";
import { BrandMark } from "./components/BrandVisuals";
import { StatusBadge } from "./components/StatusBadge";
import { DemoPersonaPanel } from "./demo/DemoPersonaPanel";
import type { MockScenarioEntry } from "./fixtures/scenarios";
import { BudgetTab } from "./features/budget/BudgetTab";
import { CalendarTab } from "./features/budget/CalendarTab";
import { LedgerTab } from "./features/budget/LedgerTab";
import { PurchaseCheckTab } from "./features/budget/PurchaseCheckTab";
import { useCanMuaApp } from "./features/budget/useCanMuaApp";

const ReportsTab = lazy(() =>
  import("./features/budget/ReportsTab").then((m) => ({ default: m.ReportsTab }))
);
import {
  EXPENSE_CATEGORY_ID_SET,
  INCOME_CATEGORY_ID_SET,
} from "./lib/categories";
import { shiftMonthIso } from "./lib/dates";

interface DevMockBannerProps {
  scenarios: MockScenarioEntry[];
  selectedId: string;
  onSelect: (id: string) => void;
  onLoadPreset?: (id: string) => void;
  simulatedDelayMs?: number;
  onChangeDelayMs?: (ms: number) => void;
  presetNotice?: string | null;
}

export default function App() {
  const app = useCanMuaApp();

  const [DevMockBanner, setDevMockBanner] =
    useState<ComponentType<DevMockBannerProps> | null>(null);
  const [devScenarios, setDevScenarios] = useState<MockScenarioEntry[]>([]);

  useEffect(() => {
    if (!import.meta.env.DEV || !app.isMockDev) {
      setDevMockBanner(null);
      setDevScenarios([]);
      return;
    }

    let cancelled = false;
    void (async () => {
      const [{ MockBanner }, { MOCK_SCENARIOS }] = await Promise.all([
        import("./components/MockBanner"),
        import("./fixtures/scenarios"),
      ]);
      if (cancelled) return;
      setDevMockBanner(() => MockBanner as ComponentType<DevMockBannerProps>);
      setDevScenarios(MOCK_SCENARIOS);
    })();

    return () => {
      cancelled = true;
    };
  }, [app.isMockDev]);

  const recentExpenseCategories = useMemo<ExpenseCategoryId[]>(() => {
    const out: ExpenseCategoryId[] = [];
    for (const entry of app.ledgerState.entries) {
      if (
        entry.direction === "outflow" &&
        EXPENSE_CATEGORY_ID_SET.has(entry.category_id) &&
        !out.includes(entry.category_id as ExpenseCategoryId)
      ) {
        out.push(entry.category_id as ExpenseCategoryId);
      }
      if (out.length >= 4) break;
    }
    return out;
  }, [app.ledgerState.entries]);

  const recentIncomeCategories = useMemo<IncomeCategoryId[]>(() => {
    const out: IncomeCategoryId[] = [];
    for (const entry of app.ledgerState.entries) {
      if (
        entry.direction === "inflow" &&
        INCOME_CATEGORY_ID_SET.has(entry.category_id) &&
        !out.includes(entry.category_id as IncomeCategoryId)
      ) {
        out.push(entry.category_id as IncomeCategoryId);
      }
      if (out.length >= 3) break;
    }
    return out;
  }, [app.ledgerState.entries]);

  const previousMonthBudget = useMemo(() => {
    const prevMonth = shiftMonthIso(app.activeMonth, -1);
    return app.ledgerState.budgetsByMonth[prevMonth] ?? null;
  }, [app.activeMonth, app.ledgerState.budgetsByMonth]);

  return (
    <div className="cm-app min-h-screen bg-[var(--cm-canvas)] text-[var(--cm-text)] pb-24 sm:pb-12">
      {import.meta.env.DEV && app.isMockDev && DevMockBanner && (
        <DevMockBanner
          scenarios={devScenarios}
          selectedId={app.selectedScenarioId}
          onSelect={app.setSelectedScenarioId}
          onLoadPreset={app.loadMockP0Preset}
          simulatedDelayMs={app.simulatedDelayMs}
          onChangeDelayMs={app.setSimulatedDelayMs}
          presetNotice={app.presetNotice}
        />
      )}

      <header className="border-b border-[var(--cm-border)] bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-2.5 sm:py-3.5">
          <div className="flex items-center gap-2.5 sm:gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--cm-primary)] text-white shadow-xs sm:h-10 sm:w-10">
              <BrandMark className="h-6 w-6 text-white" />
            </div>
            <div>
              <h1 className="text-base font-extrabold tracking-tight text-slate-900 sm:text-xl">
                Cân Mua
              </h1>
              <p className="hidden text-xs text-slate-600 sm:block">
                Sổ thu chi đơn giản · ngân sách tháng · cân nhắc trước khi mua
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {app.health && (
              <StatusBadge
                tone={
                  app.health.capabilities.ai_status === "ready"
                    ? "success"
                    : "neutral"
                }
              >
                {app.health.capabilities.ai_status === "ready"
                  ? "AI sẵn sàng"
                  : "Chế độ sổ & quy tắc"}
              </StatusBadge>
            )}
          </div>
        </div>
      </header>

      <main className="cm-budget-main mx-auto max-w-5xl px-4 py-3 space-y-3 sm:py-5 sm:space-y-5">
        <AppNav activeTab={app.activeTab} onSelectTab={app.setActiveTab} />
        <DemoPersonaPanel
          active={app.demoPersona}
          ledgerIsEmpty={app.ledgerState.entries.length === 0}
          onLoad={app.loadDemoPersona}
          onExit={app.exitDemoPersona}
          onReset={app.resetDemoPersona}
          onNavigate={app.setActiveTab}
        />

        {app.activeTab === "ledger" && (
          <LedgerTab
            activeMonth={app.activeMonth}
            todayVn={app.todayVn}
            entriesInMonth={app.entriesInActiveMonth}
            recentExpenseCategories={recentExpenseCategories}
            recentIncomeCategories={recentIncomeCategories}
            persistLocally={app.persistLocally}
            storageNotice={app.storageNotice}
            legacyCandidates={app.legacyCandidates}
            onSelectMonth={app.selectMonth}
            onAddEntry={app.addLedgerEntry}
            onUpdateEntry={app.updateLedgerEntry}
            onDeleteEntry={app.deleteLedgerEntry}
            onTogglePersist={app.togglePersistLocally}
            onClearSaved={app.clearSavedLedger}
            onImportLegacy={app.importLegacyCandidates}
            onDismissLegacy={app.dismissLegacyMigration}
          />
        )}

        {app.activeTab === "calendar" && (
          <CalendarTab
            activeMonth={app.activeMonth}
            todayVn={app.todayVn}
            entriesInMonth={app.entriesInActiveMonth}
            summary={app.summaryResult}
            summaryStale={app.summaryStale}
            onSelectMonth={app.selectMonth}
            onAddEntry={app.addLedgerEntry}
            onDeleteEntry={app.deleteLedgerEntry}
          />
        )}

        {app.activeTab === "purchase" && (
          <PurchaseCheckTab
            activeMonth={app.activeMonth}
            todayVn={app.todayVn}
            currentBudget={app.currentBudget}
            summaryResult={app.summaryResult}
            draft={app.purchaseDraft}
            fieldErrors={app.purchaseFieldErrors}
            imageUploadErrors={app.imageUploadErrors}
            aiAnalysis={app.aiAnalysis}
            aiStale={app.aiStale}
            aiPending={app.aiPending}
            aiError={app.aiError}
            checkResult={app.checkResult}
            checkStale={app.checkStale}
            checkPending={app.checkPending}
            checkError={app.checkError}
            isCurrentReviewRecorded={app.isCurrentReviewRecorded}
            recordingLock={app.recordingLock}
            onUpdateDraft={app.updatePurchaseDraft}
            onUpdateAiInput={app.updateAiInputAndInvalidate}
            onAddAiImages={app.addAiImages}
            onRemoveAiImage={app.removeAiImage}
            onSubmitAnalyze={app.submitAnalyzeForPurchase}
            onSubmitCheck={app.submitPurchaseCheck}
            onDismissReview={app.dismissPurchaseReview}
            onRecordConfirmedPurchase={app.recordConfirmedPurchase}
            onStartNewReview={app.startNewPurchaseReview}
            onQuickSetTotalBudget={app.setMonthTotalBudget}
            onNavigateTab={app.setActiveTab}
            onChangeSimulatedDate={app.changeSimulatedDate}
            demoPersona={app.demoPersona}
          />
        )}

        {app.activeTab === "reports" && (
          <Suspense
            fallback={
              <section className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
                Đang tải báo cáo thu/chi...
              </section>
            }
          >
            <ReportsTab
              activeMonth={app.activeMonth}
              currentCoverage={app.currentCoverage}
              summaryResult={app.summaryResult}
              summaryPending={app.summaryPending}
              summaryStale={app.summaryStale}
              summaryError={app.summaryError}
              onSelectMonth={app.selectMonth}
              onRefreshSummary={() => void app.refreshBudgetSummary()}
              onSetCoverage={app.setMonthCoverage}
            />
          </Suspense>
        )}

        {app.activeTab === "budget" && (
          <BudgetTab
            activeMonth={app.activeMonth}
            currentBudget={app.currentBudget}
            previousMonthBudget={previousMonthBudget}
            summaryResult={app.summaryResult}
            onSelectMonth={app.selectMonth}
            onSetTotalBudget={app.setMonthTotalBudget}
            onSetCategoryLimit={app.setCategoryBudgetLimit}
            onCopyPreviousMonthBudget={app.copyPreviousMonthBudget}
          />
        )}
      </main>
    </div>
  );
}
