import { Check } from "lucide-react";

export type WizardStepNumber = 1 | 2 | 3 | 4;

interface StepItem {
  step: WizardStepNumber;
  label: string;
  shortDesc: string;
}

const STEPS: StepItem[] = [
  { step: 1, label: "1. Nhập sản phẩm", shortDesc: "Mô tả, ảnh & nhu cầu" },
  { step: 2, label: "2. Xác nhận thông tin", shortDesc: "Kiểm tra & chốt giá" },
  { step: 3, label: "3. Nhập tài chính", shortDesc: "Số dư, thu chi & phí" },
  { step: 4, label: "4. Báo cáo 5 phương án", shortDesc: "Nhu cầu, bằng chứng, tiền" },
];

interface StepperProps {
  currentStep: WizardStepNumber;
  maxReachableStep: WizardStepNumber;
  onSelectStep: (step: WizardStepNumber) => void;
  hasSimulation: boolean;
  isSimulationStale: boolean;
}

export function Stepper({
  currentStep,
  maxReachableStep,
  onSelectStep,
  hasSimulation,
  isSimulationStale,
}: StepperProps) {
  return (
    <nav aria-label="Tiến trình kiểm tra mua sắm" className="rounded-2xl border border-[var(--cm-border)] bg-white p-3 shadow-xs">
      <ol className="grid gap-2 sm:grid-cols-4">
        {STEPS.map((item) => {
          const isActive = currentStep === item.step;
          const isAllowed = item.step <= maxReachableStep || (item.step === 4 && hasSimulation);
          const isCompleted =
            item.step < currentStep ||
            (item.step === 4 && hasSimulation && !isSimulationStale);

          return (
            <li key={item.step}>
              <button
                type="button"
                disabled={!isAllowed}
                onClick={() => isAllowed && onSelectStep(item.step)}
                aria-current={isActive ? "step" : undefined}
                className={`flex w-full items-start gap-2.5 rounded-xl border px-3 py-2.5 text-left transition ${
                  isActive
                    ? "border-[var(--cm-primary)] bg-[var(--cm-primary-soft)] text-[var(--cm-text)]"
                    : isAllowed
                      ? "border-slate-200 bg-white text-slate-800 hover:border-slate-300 hover:bg-slate-50"
                      : "cursor-not-allowed border-slate-100 bg-slate-50 text-slate-400"
                }`}
              >
                <span
                  className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                    isActive
                      ? "bg-[var(--cm-primary)] text-white"
                      : isCompleted
                        ? "bg-emerald-700 text-white"
                        : "bg-slate-200 text-slate-700"
                  }`}
                >
                  {isCompleted && !isActive ? <Check className="h-3.5 w-3.5" /> : item.step}
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold leading-tight">
                    {item.label}
                  </span>
                  <span className="mt-0.5 block text-xs text-[var(--cm-text-muted)]">
                    {item.shortDesc}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
