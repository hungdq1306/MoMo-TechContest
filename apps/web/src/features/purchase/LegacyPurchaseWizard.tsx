import { type ComponentType, useEffect, useState } from "react";
import { AlertCircle, RefreshCw } from "lucide-react";
import { BrandMark } from "../../components/BrandVisuals";
import { StatusBadge } from "../../components/StatusBadge";
import { Stepper } from "../../components/Stepper";
import type { MockScenarioEntry } from "../../fixtures/scenarios";
import { Step1Input } from "./Step1Input";
import { Step2Confirm } from "./Step2Confirm";
import { Step3Finance } from "./Step3Finance";
import { Step4Report } from "./Step4Report";
import { usePurchaseWizard } from "./usePurchaseWizard";

/**
 * Giu luong wizard 5 phuong an v0.1 cho test hoi quy & tuong thich;
 * khong con la luong mac dinh tai trang chu P0 (App.tsx).
 */
export function LegacyPurchaseWizard() {
  const wizard = usePurchaseWizard();

  const [MockBannerComponent, setMockBannerComponent] = useState<ComponentType<{
    scenarios: MockScenarioEntry[];
    selectedId: string;
    onSelect: (id: string) => void;
    onLoadPreset: (id: string) => void;
    simulatedDelayMs: number;
    onChangeDelayMs: (ms: number) => void;
    presetNotice: string | null;
  }> | null>(null);
  const [scenarios, setScenarios] = useState<MockScenarioEntry[]>([]);
  const [canJumpStep2FromPreset, setCanJumpStep2FromPreset] =
    useState<boolean>(false);

  useEffect(() => {
    if (import.meta.env.DEV && wizard.runtimeConfig.apiMode === "mock") {
      Promise.all([
        import("../../fixtures/scenarios"),
        import("../../components/MockBanner"),
      ]).then(([scenarioMod, bannerMod]) => {
        const legacyList = scenarioMod.MOCK_SCENARIOS.filter((item) =>
          scenarioMod.PURCHASE_FLOW_SCENARIO_IDS.has(item.fixture_id)
        );
        const listToUse =
          legacyList.length > 0 ? legacyList : scenarioMod.MOCK_SCENARIOS;
        setScenarios(listToUse);
        wizard.setSelectedScenarioId(
          (prev) => prev || listToUse[0]?.fixture_id || ""
        );
        setMockBannerComponent(() => bannerMod.MockBanner);
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wizard.runtimeConfig.apiMode]);

  useEffect(() => {
    setCanJumpStep2FromPreset(Boolean(wizard.step2Draft.productName.trim()));
  }, [wizard.step2Draft.productName]);

  return (
    <div className="min-h-screen bg-[var(--cm-canvas)] text-[var(--cm-text)]">
      {import.meta.env.DEV &&
        wizard.isMockDev &&
        MockBannerComponent &&
        scenarios.length > 0 && (
          <MockBannerComponent
            scenarios={scenarios}
            selectedId={wizard.selectedScenarioId}
            onSelect={wizard.setSelectedScenarioId}
            onLoadPreset={wizard.loadPresetScenario}
            simulatedDelayMs={wizard.simulatedDelayMs}
            onChangeDelayMs={wizard.setSimulatedDelayMs}
            presetNotice={wizard.presetNotice}
          />
        )}

      <header className="border-b border-[var(--cm-border)] bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-4">
          <div className="flex items-center gap-3">
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--cm-primary)] text-white">
              <BrandMark />
            </span>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-[var(--cm-text)]">
                Cân Mua
              </h1>
              <p className="text-sm text-[var(--cm-text-muted)]">
                Trợ lý kiểm tra trước khi chốt đơn — tách riêng nhu cầu, bằng chứng và dòng tiền.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <StatusBadge tone={wizard.isMockDev ? "warning" : "primary"}>
              {wizard.isMockDev ? "MODE: MOCK (DEV)" : "MODE: LIVE"}
            </StatusBadge>
            {wizard.health && (
              <StatusBadge
                tone={
                  wizard.health.capabilities.ai_status === "ready"
                    ? "success"
                    : "neutral"
                }
              >
                API: {wizard.health.stage} ({wizard.health.capabilities.ai_status})
              </StatusBadge>
            )}
            <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 font-mono text-[11px] text-slate-600">
              rev #{wizard.inputRevision}
            </span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-5 px-4 py-6">
        <Stepper
          currentStep={wizard.currentStep}
          maxReachableStep={wizard.maxReachableStep}
          onSelectStep={wizard.setCurrentStep}
          hasSimulation={Boolean(wizard.simulationResult)}
          isSimulationStale={wizard.simulationStale}
        />

        {wizard.requestError && (
          <section
            role="alert"
            className={`rounded-2xl border p-4 ${
              wizard.requestError.kind === "dev_mock_no_match"
                ? "border-amber-300 bg-[var(--cm-warning-bg)] text-amber-950"
                : "border-rose-300 bg-[var(--cm-danger-bg)] text-rose-950"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-sm font-bold">
                <AlertCircle className="h-4 w-4" />
                {wizard.requestError.title}
                {wizard.requestError.code ? ` — ${wizard.requestError.code}` : ""}
              </h2>
              {wizard.requestError.requestId && (
                <span className="font-mono text-xs opacity-80">
                  {wizard.requestError.requestId}
                </span>
              )}
            </div>
            <p className="mt-1 text-sm">{wizard.requestError.message}</p>
            {(wizard.requestError.fieldErrors?.length ?? 0) > 0 && (
              <ul className="mt-2 list-disc space-y-0.5 pl-5 text-xs">
                {(wizard.requestError.fieldErrors ?? []).map((fe, idx) => (
                  <li key={idx}>
                    <code>{fe.field}</code>: {fe.message}
                  </li>
                ))}
              </ul>
            )}

            <div className="mt-3 flex flex-wrap items-center gap-2">
              {wizard.requestError.retryable && (
                <button
                  type="button"
                  disabled={wizard.pendingAction !== "none"}
                  onClick={() => {
                    if (wizard.currentStep === 1 || wizard.currentStep === 2) {
                      wizard.submitAnalyze();
                    } else {
                      wizard.submitSimulate();
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-rose-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-900 disabled:opacity-50"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Thử lại
                </button>
              )}
              {wizard.requestError.kind === "dev_mock_no_match" &&
                wizard.isMockDev && (
                  <button
                    type="button"
                    onClick={() =>
                      wizard.loadPresetScenario(
                        wizard.selectedScenarioId || "scenario_ready_within_reserve"
                      )
                    }
                    className="rounded-lg bg-amber-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-800"
                  >
                    Nạp lại ca mẫu
                  </button>
                )}
            </div>
          </section>
        )}

        {wizard.currentStep === 1 && (
          <Step1Input
            draft={wizard.step1Draft}
            errors={wizard.step1Errors}
            imageUploadErrors={wizard.imageUploadErrors}
            isMockDev={wizard.isMockDev}
            aiConfigured={
              !wizard.isMockDev
                ? (wizard.health?.capabilities.ai_configured ?? null)
                : null
            }
            isPending={wizard.pendingAction === "analyzing"}
            onUpdate={wizard.updateStep1}
            onAddImages={wizard.addImages}
            onRemoveImage={wizard.removeImage}
            onSubmitAnalyze={wizard.submitAnalyze}
            canProceedWithoutAnalyze={
              canJumpStep2FromPreset ||
              (!wizard.isMockDev &&
                (wizard.health?.capabilities.ai_configured === false ||
                  wizard.requestError?.code === "PROVIDER_NOT_CONFIGURED" ||
                  wizard.requestError?.code === "PROVIDER_TIMEOUT" ||
                  wizard.requestError?.code === "RATE_LIMITED"))
            }
            onProceedWithoutAnalyze={() => {
              wizard.clearRequestError();
              wizard.setCurrentStep(2);
            }}
            onReset={wizard.resetWizard}
          />
        )}

        {wizard.currentStep === 2 && (
          <Step2Confirm
            analysis={wizard.analysisResult}
            analysisStale={wizard.analysisStale}
            step1Draft={wizard.step1Draft}
            draft={wizard.step2Draft}
            errors={wizard.step2Errors}
            isPending={wizard.pendingAction === "analyzing"}
            onUpdateDraft={wizard.updateStep2}
            onUpdateFollowUpAnswer={(qId, ans) =>
              wizard.updateStep1((prev) => ({
                ...prev,
                followUpAnswers: { ...prev.followUpAnswers, [qId]: ans },
              }))
            }
            onReanalyzeWithAnswers={() => wizard.submitAnalyze()}
            onBackToStep1={() => wizard.setCurrentStep(1)}
            onConfirmAndContinue={wizard.confirmStep2AndContinue}
          />
        )}

        {wizard.currentStep === 3 && (
          <Step3Finance
            confirmedProduct={wizard.confirmedProduct}
            draft={wizard.step3Draft}
            errors={wizard.step3Errors}
            isPending={wizard.pendingAction === "simulating"}
            saveProfileLocally={wizard.saveProfileLocally}
            savedProfileAt={wizard.savedProfileAt}
            onToggleSaveProfile={wizard.toggleSaveProfileLocally}
            onClearSavedProfile={wizard.clearSavedProfile}
            onUpdate={wizard.updateStep3}
            onBackToStep2={() => wizard.setCurrentStep(2)}
            onSubmitSimulate={wizard.submitSimulate}
          />
        )}

        {wizard.currentStep === 4 && (
          <Step4Report
            isMockDev={wizard.isMockDev}
            activeScenarioId={wizard.selectedScenarioId}
            step1Draft={wizard.step1Draft}
            step2Draft={wizard.step2Draft}
            step3Draft={wizard.step3Draft}
            step2Errors={wizard.step2Errors}
            step3Errors={wizard.step3Errors}
            analysis={wizard.analysisResult}
            confirmedProduct={wizard.confirmedProduct}
            simulation={wizard.simulationResult}
            simulationStale={wizard.simulationStale}
            hasWhatIfChanges={wizard.hasWhatIfChanges}
            hasBaseline={Boolean(wizard.baselineSnapshot)}
            isPending={wizard.pendingAction === "simulating"}
            saveProfileLocally={wizard.saveProfileLocally}
            onUpdateStep2={wizard.updateStep2}
            onUpdateStep3={wizard.updateStep3}
            onRevertWhatIf={wizard.revertWhatIfToBaseline}
            onPromoteBaseline={wizard.promoteCurrentAsBaseline}
            onClearSavedProfile={wizard.clearSavedProfile}
            onRecalculate={wizard.submitSimulate}
            onEditStep={(step) => wizard.setCurrentStep(step)}
            onReset={wizard.resetWizard}
          />
        )}
      </main>
    </div>
  );
}
