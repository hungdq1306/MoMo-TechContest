import { useCallback, useEffect, useRef, useState } from "react";
import { createApiClient } from "../../api/client";
import {
  ApiClientError,
  DevMockNoMatchError,
  type AnalysisResult,
  type ConfirmedProduct,
  type HealthResponse,
  type SimulationResult,
} from "../../api/types";
import type { WizardStepNumber } from "../../components/Stepper";
import {
  createDefaultStep3Draft,
  createEmptyStep1Draft,
  createEmptyStep2Draft,
} from "./draftDefaults";
import { getRuntimeApiConfig } from "../../env";
import {
  processSelectedImageFiles,
  revokeImagePreviews,
} from "../../lib/imageFiles";
import {
  loadSavedFinanceProfile,
  removeSavedFinanceProfile,
  saveFinanceProfile,
} from "../../lib/storage";
import {
  validateAndBuildConfirmedProduct,
  validateAndBuildFinancePayload,
  validateAndBuildProductInput,
  type Step1Draft,
  type Step2Draft,
  type Step3Draft,
} from "../../lib/validation";

export interface BaselineSnapshot {
  capturedAt: string;
  step2Draft: Step2Draft;
  step3Draft: Step3Draft;
  confirmedProduct: ConfirmedProduct;
  simulationResult: SimulationResult;
}

function cloneStep2Draft(draft: Step2Draft): Step2Draft {
  return {
    productName: draft.productName,
    variant: draft.variant,
    priceText: draft.priceText,
    isPriceConfirmed: draft.isPriceConfirmed,
    includesShippingAndDiscounts: draft.includesShippingAndDiscounts,
  };
}

function cloneStep3Draft(draft: Step3Draft): Step3Draft {
  return {
    asOfDate: draft.asOfDate,
    purchaseDate: draft.purchaseDate,
    initialBalanceText: draft.initialBalanceText,
    reserveFloorText: draft.reserveFloorText,
    recurringFlows: draft.recurringFlows.map((f) => ({ ...f })),
    oneOffEvents: draft.oneOffEvents.map((e) => ({ ...e })),
    existingDebtEvents: draft.existingDebtEvents.map((e) => ({ ...e })),
    payLater1: { ...draft.payLater1 },
    installments3: { ...draft.installments3 },
    installments6: { ...draft.installments6 },
  };
}

function isDraftChangedFromBaseline(
  step2: Step2Draft,
  step3: Step3Draft,
  baseline: BaselineSnapshot | null
): boolean {
  if (!baseline) return false;
  return (
    JSON.stringify(cloneStep2Draft(step2)) !==
      JSON.stringify(cloneStep2Draft(baseline.step2Draft)) ||
    JSON.stringify(cloneStep3Draft(step3)) !==
      JSON.stringify(cloneStep3Draft(baseline.step3Draft))
  );
}

export interface WizardRequestError {
  kind: "api_error" | "dev_mock_no_match" | "network";
  title: string;
  message: string;
  code?: string;
  requestId?: string;
  retryable: boolean;
  fieldErrors?: Array<{ field: string; message: string }>;
}

export function usePurchaseWizard() {
  const runtimeConfig = getRuntimeApiConfig();
  const isMockDev = import.meta.env.DEV && runtimeConfig.apiMode === "mock";

  const [currentStep, setCurrentStep] = useState<WizardStepNumber>(1);
  const [inputRevision, setInputRevision] = useState<number>(1);
  const inputRevisionRef = useRef<number>(1);

  const [selectedScenarioId, setSelectedScenarioId] = useState<string>("");
  const [simulatedDelayMs, setSimulatedDelayMs] = useState<number>(0);
  const [presetNotice, setPresetNotice] = useState<string | null>(null);

  const [step1Draft, setStep1Draft] = useState<Step1Draft>(createEmptyStep1Draft);
  const [step2Draft, setStep2Draft] = useState<Step2Draft>(createEmptyStep2Draft);
  const [step3Draft, setStep3Draft] = useState<Step3Draft>(
    () => loadSavedFinanceProfile()?.step3Draft ?? createDefaultStep3Draft()
  );
  const [storageState, setStorageState] = useState<{
    enabled: boolean;
    savedAt: string | null;
  }>(() => {
    const saved = loadSavedFinanceProfile();
    return {
      enabled: Boolean(saved),
      savedAt: saved?.savedAt ?? null,
    };
  });
  const [baselineSnapshot, setBaselineSnapshot] =
    useState<BaselineSnapshot | null>(null);

  const step1ImagesRef = useRef(step1Draft.images);
  step1ImagesRef.current = step1Draft.images;
  const didMountStorageRef = useRef<boolean>(false);
  const skipNextStorageSyncRef = useRef<boolean>(false);

  const [step1Errors, setStep1Errors] = useState<Record<string, string>>({});
  const [step2Errors, setStep2Errors] = useState<Record<string, string>>({});
  const [step3Errors, setStep3Errors] = useState<Record<string, string>>({});
  const [imageUploadErrors, setImageUploadErrors] = useState<string[]>([]);

  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [analysisResult, setAnalysisResult] = useState<AnalysisResult | null>(null);
  const [analysisStale, setAnalysisStale] = useState<boolean>(false);
  const [confirmedProduct, setConfirmedProduct] = useState<ConfirmedProduct | null>(
    null
  );
  const [simulationResult, setSimulationResult] = useState<SimulationResult | null>(
    null
  );
  const [simulationStale, setSimulationStale] = useState<boolean>(false);

  const [pendingAction, setPendingAction] = useState<
    "none" | "analyzing" | "simulating"
  >("none");
  const [requestError, setRequestError] = useState<WizardRequestError | null>(null);

  const analyzeSeqRef = useRef<number>(0);
  const simulateSeqRef = useRef<number>(0);
  const analyzeControllerRef = useRef<AbortController | null>(null);
  const simulateControllerRef = useRef<AbortController | null>(null);

  const bumpRevision = useCallback((): number => {
    const next = inputRevisionRef.current + 1;
    inputRevisionRef.current = next;
    setInputRevision(next);
    return next;
  }, []);

  const abortInFlightRequests = useCallback(() => {
    analyzeSeqRef.current += 1;
    simulateSeqRef.current += 1;
    analyzeControllerRef.current?.abort();
    simulateControllerRef.current?.abort();
    analyzeControllerRef.current = null;
    simulateControllerRef.current = null;
    setPendingAction("none");
  }, []);

  useEffect(() => {
    return () => {
      analyzeControllerRef.current?.abort();
      simulateControllerRef.current?.abort();
      revokeImagePreviews(step1ImagesRef.current);
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    createApiClient({
      scenarioId: selectedScenarioId,
      simulatedDelayMs: 0,
    })
      .then((client) => client.getHealth(controller.signal))
      .then((h) => {
        if (!controller.signal.aborted) {
          setHealth(h);
        }
      })
      .catch(() => {
        // Health failure surfaced when user runs analyze/simulate
      });
    return () => controller.abort();
  }, [selectedScenarioId]);

  useEffect(() => {
    if (!didMountStorageRef.current) {
      didMountStorageRef.current = true;
      return;
    }
    if (skipNextStorageSyncRef.current) {
      skipNextStorageSyncRef.current = false;
      return;
    }
    if (storageState.enabled) {
      const saved = saveFinanceProfile(step3Draft);
      if (saved) {
        setStorageState((prev) =>
          prev.enabled ? { enabled: true, savedAt: saved.savedAt } : prev
        );
      }
    }
  }, [step3Draft, storageState.enabled]);

  const toggleSaveProfileLocally = useCallback(
    (enabled: boolean) => {
      if (enabled) {
        const saved = saveFinanceProfile(step3Draft);
        setStorageState({
          enabled: true,
          savedAt: saved?.savedAt ?? new Date().toISOString(),
        });
      } else {
        removeSavedFinanceProfile();
        setStorageState({ enabled: false, savedAt: null });
      }
    },
    [step3Draft]
  );

  const clearSavedProfile = useCallback(() => {
    removeSavedFinanceProfile();
    setStorageState({ enabled: false, savedAt: null });
  }, []);

  const clearRequestError = useCallback(() => {
    setRequestError(null);
  }, []);

  const markAnalysisAndSimulationStaleOnSourceEdit = useCallback(() => {
    bumpRevision();
    abortInFlightRequests();
    setRequestError(null);
    setAnalysisResult((prev) => {
      if (prev) setAnalysisStale(true);
      return prev;
    });
    setConfirmedProduct(null);
    setSimulationResult((prev) => {
      if (prev) setSimulationStale(true);
      return prev;
    });
  }, [abortInFlightRequests, bumpRevision]);

  const markSimulationStaleOnDownstreamEdit = useCallback(() => {
    bumpRevision();
    simulateSeqRef.current += 1;
    simulateControllerRef.current?.abort();
    simulateControllerRef.current = null;
    if (pendingAction === "simulating") {
      setPendingAction("none");
    }
    setRequestError(null);
    setSimulationResult((prev) => {
      if (prev) setSimulationStale(true);
      return prev;
    });
  }, [bumpRevision, pendingAction]);

  const updateStep1 = useCallback(
    (updater: (prev: Step1Draft) => Step1Draft) => {
      setStep1Draft((prev) => updater(prev));
      setStep1Errors({});
      markAnalysisAndSimulationStaleOnSourceEdit();
    },
    [markAnalysisAndSimulationStaleOnSourceEdit]
  );

  const addImages = useCallback(
    async (files: File[]) => {
      const { added, errors } = await processSelectedImageFiles(
        files,
        step1Draft.images.length
      );
      setImageUploadErrors(errors);
      if (added.length > 0) {
        setStep1Draft((prev) => ({
          ...prev,
          images: [...prev.images, ...added],
        }));
        setStep1Errors((prev) => {
          const next = { ...prev };
          delete next.sources;
          delete next.images;
          return next;
        });
        markAnalysisAndSimulationStaleOnSourceEdit();
      }
    },
    [markAnalysisAndSimulationStaleOnSourceEdit, step1Draft.images.length]
  );

  const removeImage = useCallback(
    (imageId: string) => {
      setStep1Draft((prev) => {
        const target = prev.images.find((i) => i.image_id === imageId);
        if (target) {
          revokeImagePreviews([target]);
        }
        return {
          ...prev,
          images: prev.images.filter((i) => i.image_id !== imageId),
        };
      });
      setImageUploadErrors([]);
      markAnalysisAndSimulationStaleOnSourceEdit();
    },
    [markAnalysisAndSimulationStaleOnSourceEdit]
  );

  const updateStep2 = useCallback(
    (updater: (prev: Step2Draft) => Step2Draft) => {
      setStep2Draft((prev) => updater(prev));
      setStep2Errors({});
      setConfirmedProduct(null);
      markSimulationStaleOnDownstreamEdit();
    },
    [markSimulationStaleOnDownstreamEdit]
  );

  const updateStep3 = useCallback(
    (updater: (prev: Step3Draft) => Step3Draft) => {
      setStep3Draft((prev) => updater(prev));
      setStep3Errors({});
      markSimulationStaleOnDownstreamEdit();
    },
    [markSimulationStaleOnDownstreamEdit]
  );

  const loadPresetScenario = useCallback(
    async (scenarioId: string) => {
      if (!import.meta.env.DEV || runtimeConfig.apiMode !== "mock") {
        return;
      }
      abortInFlightRequests();
      const [scenarioMod, loaderMod] = await Promise.all([
        import("../../fixtures/scenarios"),
        import("../../dev/presetLoader"),
      ]);
      const target = scenarioMod.getMockScenario(scenarioId);
      const fallback = scenarioMod.getMockScenario("scenario_ready_within_reserve");
      const loaded = loaderMod.buildPresetStateFromScenario(target, fallback);

      revokeImagePreviews(step1ImagesRef.current);
      bumpRevision();
      skipNextStorageSyncRef.current = true;
      setSelectedScenarioId(target.fixture_id);
      setStep1Draft(loaded.step1Draft);
      setStep2Draft(loaded.step2Draft);
      setStep3Draft(loaded.step3Draft);
      setStep1Errors({});
      setStep2Errors({});
      setStep3Errors({});
      setImageUploadErrors([]);
      setAnalysisResult(null);
      setAnalysisStale(false);
      setConfirmedProduct(null);
      setSimulationResult(null);
      setSimulationStale(false);
      setBaselineSnapshot(null);
      setRequestError(null);
      setPresetNotice(loaded.presetNotice);
      setCurrentStep(loaded.recommendedStartStep);
    },
    [abortInFlightRequests, bumpRevision, runtimeConfig.apiMode]
  );

  const resetWizard = useCallback(() => {
    abortInFlightRequests();
    revokeImagePreviews(step1ImagesRef.current);
    bumpRevision();
    skipNextStorageSyncRef.current = true;
    setStep1Draft(createEmptyStep1Draft());
    setStep2Draft(createEmptyStep2Draft());
    setStep3Draft(createDefaultStep3Draft());
    setStep1Errors({});
    setStep2Errors({});
    setStep3Errors({});
    setImageUploadErrors([]);
    setAnalysisResult(null);
    setAnalysisStale(false);
    setConfirmedProduct(null);
    setSimulationResult(null);
    setSimulationStale(false);
    setBaselineSnapshot(null);
    setRequestError(null);
    setPresetNotice(null);
    setCurrentStep(1);
  }, [abortInFlightRequests, bumpRevision]);

  const submitAnalyze = useCallback(
    async (options?: { allowUrlOnlyToServerForTesting?: boolean }) => {
      if (pendingAction !== "none") return;

      const submittedRevision = inputRevisionRef.current;
      const built = validateAndBuildProductInput(step1Draft, submittedRevision);

      if (!built.payload && !options?.allowUrlOnlyToServerForTesting) {
        setStep1Errors(built.fieldErrors);
        return;
      }

      const payload = built.payload ?? {
        input_revision: submittedRevision,
        text: step1Draft.text.trim() ? step1Draft.text : null,
        reference_url: step1Draft.referenceUrl.trim() || null,
        images: [],
        needs_context: { answers: [] },
      };

      setStep1Errors({});
      setRequestError(null);
      setPendingAction("analyzing");

      const controller = new AbortController();
      analyzeControllerRef.current?.abort();
      analyzeControllerRef.current = controller;
      const mySeq = ++analyzeSeqRef.current;

      try {
        const client = await createApiClient({
          scenarioId: selectedScenarioId,
          simulatedDelayMs: isMockDev ? simulatedDelayMs : 0,
        });
        const res = await client.analyze(payload, controller.signal);

        if (
          controller.signal.aborted ||
          mySeq !== analyzeSeqRef.current ||
          submittedRevision !== inputRevisionRef.current
        ) {
          return;
        }

        setAnalysisResult(res);
        setAnalysisStale(false);
        setConfirmedProduct(null);
        setBaselineSnapshot(null);
        setStep2Draft((prev) => ({
          productName: res.extracted_product.product_name ?? prev.productName,
          variant: res.extracted_product.variant ?? prev.variant,
          priceText:
            res.extracted_product.estimated_total_price_vnd !== null &&
            res.extracted_product.estimated_total_price_vnd !== undefined
              ? String(res.extracted_product.estimated_total_price_vnd).replace(
                  /\B(?=(\d{3})+(?!\d))/g,
                  "."
                )
              : "",
          isPriceConfirmed: false,
          includesShippingAndDiscounts: true,
        }));
        setCurrentStep(2);
      } catch (err) {
        if (
          controller.signal.aborted ||
          mySeq !== analyzeSeqRef.current ||
          submittedRevision !== inputRevisionRef.current
        ) {
          return;
        }
        setRequestError(mapCaughtError(err));
      } finally {
        if (mySeq === analyzeSeqRef.current) {
          setPendingAction("none");
          analyzeControllerRef.current = null;
        }
      }
    },
    [isMockDev, pendingAction, selectedScenarioId, simulatedDelayMs, step1Draft]
  );

  const confirmStep2AndContinue = useCallback(() => {
    const res = validateAndBuildConfirmedProduct(
      step2Draft,
      step1Draft.referenceUrl
    );
    if (!res.confirmed) {
      setStep2Errors(res.fieldErrors);
      return;
    }
    setStep2Errors({});
    setConfirmedProduct(res.confirmed);
    setRequestError(null);
    setCurrentStep(3);
  }, [step1Draft.referenceUrl, step2Draft]);

  const submitSimulate = useCallback(async () => {
    if (pendingAction !== "none") return;

    const confirmedCheck = validateAndBuildConfirmedProduct(
      step2Draft,
      step1Draft.referenceUrl
    );
    if (!confirmedCheck.confirmed) {
      setStep2Errors(confirmedCheck.fieldErrors);
      if (currentStep !== 4) {
        setCurrentStep(2);
      }
      return;
    }

    const financeCheck = validateAndBuildFinancePayload(step3Draft);
    if (!financeCheck.profile || !financeCheck.paymentTerms) {
      setStep3Errors(financeCheck.fieldErrors);
      return;
    }

    const submittedRevision = inputRevisionRef.current;
    const verifiedConfirmed = confirmedCheck.confirmed;
    setStep2Errors({});
    setStep3Errors({});
    setConfirmedProduct(verifiedConfirmed);
    setRequestError(null);
    setPendingAction("simulating");

    const controller = new AbortController();
    simulateControllerRef.current?.abort();
    simulateControllerRef.current = controller;
    const mySeq = ++simulateSeqRef.current;

    try {
      const client = await createApiClient({
        scenarioId: selectedScenarioId,
        simulatedDelayMs: isMockDev ? simulatedDelayMs : 0,
      });
      const res = await client.simulate(
        {
          input_revision: submittedRevision,
          profile: financeCheck.profile,
          confirmed_product: verifiedConfirmed,
          payment_terms: financeCheck.paymentTerms,
        },
        controller.signal
      );

      if (
        controller.signal.aborted ||
        mySeq !== simulateSeqRef.current ||
        submittedRevision !== inputRevisionRef.current
      ) {
        return;
      }

      setSimulationResult(res);
      setSimulationStale(false);
      setBaselineSnapshot((prev) =>
        prev ?? {
          capturedAt: new Date().toISOString(),
          step2Draft: cloneStep2Draft(step2Draft),
          step3Draft: cloneStep3Draft(step3Draft),
          confirmedProduct: verifiedConfirmed,
          simulationResult: res,
        }
      );
      setCurrentStep(4);
    } catch (err) {
      if (
        controller.signal.aborted ||
        mySeq !== simulateSeqRef.current ||
        submittedRevision !== inputRevisionRef.current
      ) {
        return;
      }
      setRequestError(mapCaughtError(err));
    } finally {
      if (mySeq === simulateSeqRef.current) {
        setPendingAction("none");
        simulateControllerRef.current = null;
      }
    }
  }, [
    currentStep,
    isMockDev,
    pendingAction,
    selectedScenarioId,
    simulatedDelayMs,
    step1Draft.referenceUrl,
    step2Draft,
    step3Draft,
  ]);

  const revertWhatIfToBaseline = useCallback(() => {
    if (!baselineSnapshot) return;
    bumpRevision();
    simulateSeqRef.current += 1;
    simulateControllerRef.current?.abort();
    simulateControllerRef.current = null;
    if (pendingAction === "simulating") {
      setPendingAction("none");
    }
    setStep2Draft(cloneStep2Draft(baselineSnapshot.step2Draft));
    setStep3Draft(cloneStep3Draft(baselineSnapshot.step3Draft));
    setStep2Errors({});
    setStep3Errors({});
    setConfirmedProduct(baselineSnapshot.confirmedProduct);
    setSimulationResult(baselineSnapshot.simulationResult);
    setSimulationStale(false);
    setRequestError(null);
  }, [baselineSnapshot, bumpRevision, pendingAction]);

  const promoteCurrentAsBaseline = useCallback(() => {
    if (!simulationResult || simulationStale || !confirmedProduct) return;
    setBaselineSnapshot({
      capturedAt: new Date().toISOString(),
      step2Draft: cloneStep2Draft(step2Draft),
      step3Draft: cloneStep3Draft(step3Draft),
      confirmedProduct,
      simulationResult,
    });
  }, [
    confirmedProduct,
    simulationResult,
    simulationStale,
    step2Draft,
    step3Draft,
  ]);

  const hasWhatIfChanges = isDraftChangedFromBaseline(
    step2Draft,
    step3Draft,
    baselineSnapshot
  );

  const maxReachableStep: WizardStepNumber = simulationResult
    ? 4
    : confirmedProduct
      ? 3
      : analysisResult || step2Draft.productName.trim()
        ? 2
        : 1;

  return {
    runtimeConfig,
    isMockDev,
    currentStep,
    setCurrentStep,
    maxReachableStep,
    inputRevision,
    selectedScenarioId,
    setSelectedScenarioId,
    simulatedDelayMs,
    setSimulatedDelayMs,
    presetNotice,
    health,
    step1Draft,
    step2Draft,
    step3Draft,
    step1Errors,
    step2Errors,
    step3Errors,
    imageUploadErrors,
    analysisResult,
    analysisStale,
    confirmedProduct,
    simulationResult,
    simulationStale,
    pendingAction,
    requestError,
    saveProfileLocally: storageState.enabled,
    savedProfileAt: storageState.savedAt,
    baselineSnapshot,
    hasWhatIfChanges,
    updateStep1,
    addImages,
    removeImage,
    updateStep2,
    updateStep3,
    toggleSaveProfileLocally,
    clearSavedProfile,
    clearRequestError,
    revertWhatIfToBaseline,
    promoteCurrentAsBaseline,
    loadPresetScenario,
    resetWizard,
    submitAnalyze,
    confirmStep2AndContinue,
    submitSimulate,
  };
}

function mapCaughtError(err: unknown): WizardRequestError {
  if (err instanceof DevMockNoMatchError) {
    return {
      kind: "dev_mock_no_match",
      title: "Chế độ mẫu phát triển (Mock)",
      message: err.message,
      retryable: false,
    };
  }
  if (err instanceof ApiClientError) {
    return {
      kind: "api_error",
      title: `Lỗi API ${err.status}`,
      message: err.apiError.error.message,
      code: err.apiError.error.code,
      requestId: err.apiError.request_id,
      retryable: err.apiError.error.retryable,
      fieldErrors: err.apiError.error.field_errors,
    };
  }
  return {
    kind: "network",
    title: "Không thể kết nối tới backend",
    message:
      err instanceof Error
        ? err.message
        : "Đã xảy ra lỗi mạng khi gọi máy chủ.",
    retryable: true,
  };
}
