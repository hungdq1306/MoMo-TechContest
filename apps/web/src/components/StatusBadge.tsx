import type { ReactNode } from "react";

interface StatusBadgeProps {
  tone: "neutral" | "info" | "success" | "warning" | "danger" | "primary";
  children: ReactNode;
}

const TONE_CLASSES: Record<StatusBadgeProps["tone"], string> = {
  neutral: "border-slate-300 bg-slate-100 text-slate-800",
  info: "border-blue-200 bg-blue-50 text-blue-800",
  success: "border-emerald-200 bg-emerald-50 text-emerald-800",
  warning: "border-amber-300 bg-amber-50 text-amber-900",
  danger: "border-rose-300 bg-rose-50 text-rose-800",
  primary: "border-pink-200 bg-pink-50 text-[#850050]",
};

export function StatusBadge({ tone, children }: StatusBadgeProps) {
  return (
    <span
      className={`inline-flex max-w-full items-center gap-1.5 break-words rounded-full border px-2.5 py-0.5 text-xs font-semibold leading-relaxed ${TONE_CLASSES[tone]}`}
    >
      {children}
    </span>
  );
}
