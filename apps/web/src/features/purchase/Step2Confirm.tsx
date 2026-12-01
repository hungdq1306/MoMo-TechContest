import { AlertTriangle, ArrowLeft, ArrowRight, CheckCircle2, FileText } from "lucide-react";
import type { AnalysisResult } from "../../api/types";
import { StatusBadge } from "../../components/StatusBadge";
import { formatVnd, parseVndInput } from "../../lib/money";
import type { Step1Draft, Step2Draft } from "../../lib/validation";

interface Step2ConfirmProps {
  analysis: AnalysisResult | null;
  analysisStale: boolean;
  step1Draft: Step1Draft;
  draft: Step2Draft;
  errors: Record<string, string>;
  isPending: boolean;
  onUpdateDraft: (updater: (prev: Step2Draft) => Step2Draft) => void;
  onUpdateFollowUpAnswer: (questionId: string, answer: string) => void;
  onReanalyzeWithAnswers: () => void;
  onBackToStep1: () => void;
  onConfirmAndContinue: () => void;
}

function getAnalysisStatusBadge(status: AnalysisResult["status"]) {
  if (status === "ready") {
    return { tone: "success" as const, label: "Đủ dữ liệu cơ bản (ready)" };
  }
  if (status === "needs_confirmation") {
    return { tone: "info" as const, label: "Cần bạn kiểm tra & xác nhận" };
  }
  return { tone: "warning" as const, label: "Cần bổ sung thông tin (thiếu dữ liệu)" };
}

export function Step2Confirm({
  analysis,
  analysisStale,
  step1Draft,
  draft,
  errors,
  isPending,
  onUpdateDraft,
  onUpdateFollowUpAnswer,
  onReanalyzeWithAnswers,
  onBackToStep1,
  onConfirmAndContinue,
}: Step2ConfirmProps) {
  const parsedPricePreview = parseVndInput(draft.priceText);
  const statusInfo = analysis ? getAnalysisStatusBadge(analysis.status) : null;

  return (
    <section
      aria-labelledby="step2-heading"
      className="space-y-5 rounded-2xl border border-[var(--cm-border)] bg-white p-5 shadow-xs sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
        <div>
          <h2 id="step2-heading" className="text-xl font-bold text-[var(--cm-text)]">
            Bước 2: Xem bản nháp &amp; Xác nhận thông tin sản phẩm
          </h2>
          <p className="mt-1 text-sm text-[var(--cm-text-muted)]">
            Dữ liệu AI trích xuất chỉ là bản nháp. Hệ thống chỉ mô phỏng dòng tiền dựa trên giá
            thực trả do bạn tự xác nhận.
          </p>
        </div>
        {statusInfo && <StatusBadge tone={statusInfo.tone}>{statusInfo.label}</StatusBadge>}
      </div>

      {analysisStale && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-[var(--cm-warning-bg)] px-4 py-3 text-sm text-[var(--cm-warning)]"
        >
          <span>
            Bạn đã sửa nguồn đầu vào ở Bước 1 sau lần phân tích này. Bản trích xuất bên dưới không
            còn đồng bộ với nội dung mới.
          </span>
          <button
            type="button"
            onClick={onBackToStep1}
            className="rounded-lg bg-amber-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-800"
          >
            Quay lại Bước 1 phân tích lại
          </button>
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        {/* Khoi ben trai: Du lieu trich xuat tu response (ban nhap) */}
        <div className="space-y-4 rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-1.5 text-base font-bold text-[var(--cm-text)]">
              <FileText className="h-4 w-4 text-[var(--cm-info)]" />
              Thông tin trích xuất (Bản nháp)
            </h3>
            <StatusBadge tone="info">
              {analysis ? "Đọc từ nguồn bạn gửi" : "Ca mô phỏng tài chính"}
            </StatusBadge>
          </div>

          {analysis ? (
            <>
              <dl className="grid grid-cols-2 gap-x-3 gap-y-2 rounded-xl border border-slate-200 bg-white p-3 text-sm">
                <dt className="text-[var(--cm-text-muted)]">Tên sản phẩm</dt>
                <dd className="font-semibold text-[var(--cm-text)]">
                  {analysis.extracted_product.product_name ?? "Chưa rõ"}
                </dd>

                <dt className="text-[var(--cm-text-muted)]">Biến thể</dt>
                <dd className="font-medium">
                  {analysis.extracted_product.variant ?? "Chưa rõ"}
                </dd>

                <dt className="text-[var(--cm-text-muted)]">Giá niêm yết</dt>
                <dd className="tabular-nums">
                  {formatVnd(analysis.extracted_product.listed_price_vnd)}
                </dd>

                <dt className="text-[var(--cm-text-muted)]">Giảm giá / Ship</dt>
                <dd className="tabular-nums">
                  -{formatVnd(analysis.extracted_product.discount_vnd)} / +
                  {formatVnd(analysis.extracted_product.shipping_fee_vnd)}
                </dd>

                <dt className="font-semibold text-[var(--cm-text)]">Giá ước tính</dt>
                <dd className="font-bold text-[var(--cm-primary)] tabular-nums">
                  {formatVnd(analysis.extracted_product.estimated_total_price_vnd)}
                </dd>

                <dt className="text-[var(--cm-text-muted)]">Bảo hành</dt>
                <dd>{analysis.extracted_product.warranty_summary ?? "Chưa có thông tin"}</dd>
              </dl>

              <div className="rounded-xl border border-slate-200 bg-white p-3 text-sm">
                <p className="font-semibold text-[var(--cm-text)]">Đánh giá nhu cầu ban đầu</p>
                <p className="mt-1 text-xs leading-relaxed text-[var(--cm-text-muted)]">
                  {analysis.needs_assessment.fit_summary}
                </p>
              </div>

              {(analysis.missing_information?.length ?? 0) > 0 && (
                <div className="rounded-xl border border-amber-200 bg-[var(--cm-warning-bg)] p-3 text-xs text-[var(--cm-warning)]">
                  <p className="flex items-center gap-1.5 font-bold">
                    <AlertTriangle className="h-4 w-4" />
                    Thông tin còn thiếu / chưa kiểm chứng:
                  </p>
                  <ul className="mt-1.5 list-disc space-y-0.5 pl-4">
                    {(analysis.missing_information ?? []).map((item, i) => (
                      <li key={i}>{item}</li>
                    ))}
                  </ul>
                </div>
              )}

              {(analysis.warnings?.length ?? 0) > 0 && (
                <div className="rounded-xl border border-slate-200 bg-white p-3 text-xs text-[var(--cm-text-muted)]">
                  <p className="font-semibold text-[var(--cm-text)]">Lưu ý từ nguồn:</p>
                  <ul className="mt-1 list-disc space-y-0.5 pl-4">
                    {(analysis.warnings ?? []).map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}

              {(analysis.follow_up_questions?.length ?? 0) > 0 && (
                <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3">
                  <p className="text-xs font-bold text-[var(--cm-text)]">
                    Câu hỏi bổ sung (tối đa 3 câu):
                  </p>
                  {(analysis.follow_up_questions ?? []).map((q) => (
                    <div key={q.question_id} className="space-y-1">
                      <label
                        htmlFor={`followup-${q.question_id}`}
                        className="block text-xs font-medium text-[var(--cm-text)]"
                      >
                        {q.prompt}
                      </label>
                      <p className="text-[11px] text-[var(--cm-text-muted)]">
                        {q.why_it_matters}
                      </p>
                      <input
                        id={`followup-${q.question_id}`}
                        type="text"
                        value={step1Draft.followUpAnswers[q.question_id] ?? ""}
                        onChange={(e) =>
                          onUpdateFollowUpAnswer(q.question_id, e.target.value)
                        }
                        placeholder={
                          (q.choices?.length ?? 0) > 0
                            ? `Gợi ý: ${(q.choices ?? []).join(" / ")}`
                            : "Nhập câu trả lời của bạn..."
                        }
                        className="w-full rounded-lg border border-[var(--cm-control-border)] px-2.5 py-1.5 text-xs"
                      />
                    </div>
                  ))}
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={onReanalyzeWithAnswers}
                    className="mt-1 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50"
                  >
                    Gửi lại /analyze kèm câu trả lời mới
                  </button>
                </div>
              )}
            </>
          ) : (
            <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-[var(--cm-text-muted)]">
              Chưa có response <code>/api/v1/analyze</code> cho ca này (hoặc bạn đã nạp ca
              simulate trực tiếp). Hãy kiểm tra kỹ và tự xác nhận tên, biến thể, giá thực trả ở
              khung bên phải.
            </div>
          )}
        </div>

        {/* Khoi ben phai: Thong tin nguoi dung tu xac nhan */}
        <div className="space-y-4 rounded-2xl border-2 border-[var(--cm-primary-tint)] bg-white p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-1.5 text-base font-bold text-[var(--cm-text)]">
              <CheckCircle2 className="h-4 w-4 text-[var(--cm-primary)]" />
              Thông tin bạn xác nhận để tính tiền
            </h3>
            <StatusBadge tone="primary">Bạn xác nhận</StatusBadge>
          </div>

          <div>
            <label
              htmlFor="confirm-product-name"
              className="block text-sm font-semibold text-[var(--cm-text)]"
            >
              Tên sản phẩm xác nhận *
            </label>
            <input
              id="confirm-product-name"
              type="text"
              value={draft.productName}
              onChange={(e) =>
                onUpdateDraft((prev) => ({
                  ...prev,
                  productName: e.target.value,
                }))
              }
              className="mt-1 w-full rounded-xl border border-[var(--cm-control-border)] px-3.5 py-2 text-sm"
            />
            {errors.productName && (
              <p className="mt-1 text-xs font-medium text-[var(--cm-danger)]" role="alert">
                {errors.productName}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="confirm-variant"
              className="block text-sm font-semibold text-[var(--cm-text)]"
            >
              Biến thể / cấu hình (nếu ảnh hưởng đến giá)
            </label>
            <input
              id="confirm-variant"
              type="text"
              value={draft.variant}
              onChange={(e) =>
                onUpdateDraft((prev) => ({ ...prev, variant: e.target.value }))
              }
              placeholder="Ví dụ: 128GB WiFi, Silent switch..."
              className="mt-1 w-full rounded-xl border border-[var(--cm-control-border)] px-3.5 py-2 text-sm"
            />
          </div>

          <div>
            <label
              htmlFor="confirm-price-vnd"
              className="block text-sm font-semibold text-[var(--cm-text)]"
            >
              Giá thực trả (VND, số nguyên) *
            </label>
            <input
              id="confirm-price-vnd"
              type="text"
              inputMode="numeric"
              value={draft.priceText}
              onChange={(e) =>
                onUpdateDraft((prev) => ({
                  ...prev,
                  priceText: e.target.value,
                  isPriceConfirmed: false,
                }))
              }
              placeholder="Ví dụ: 6000000 hoặc 6.000.000"
              className="mt-1 w-full rounded-xl border border-[var(--cm-control-border)] px-3.5 py-2 text-sm tabular-nums"
            />
            <p className="mt-1 text-xs text-[var(--cm-text-muted)]">
              Giá trị quy đổi hiện tại:{" "}
              <strong className="tabular-nums text-[var(--cm-text)]">
                {parsedPricePreview.value !== null
                  ? formatVnd(parsedPricePreview.value)
                  : "Chưa hợp lệ / còn trống"}
              </strong>
            </p>
            {errors.priceText && (
              <p className="mt-1 text-xs font-medium text-[var(--cm-danger)]" role="alert">
                {errors.priceText}
              </p>
            )}
          </div>

          <label className="flex items-start gap-2.5 text-sm text-[var(--cm-text)]">
            <input
              type="checkbox"
              checked={draft.includesShippingAndDiscounts}
              onChange={(e) =>
                onUpdateDraft((prev) => ({
                  ...prev,
                  includesShippingAndDiscounts: e.target.checked,
                }))
              }
              className="mt-1 h-4 w-4 rounded border-slate-400"
            />
            <span>Giá trên đã bao gồm phí vận chuyển, thuế và mã giảm giá áp dụng.</span>
          </label>

          <div className="rounded-xl border border-[var(--cm-border)] bg-[var(--cm-primary-soft)] p-3">
            <label className="flex items-start gap-2.5 text-sm font-semibold text-[var(--cm-text)]">
              <input
                id="confirm-price-checkbox"
                type="checkbox"
                checked={draft.isPriceConfirmed}
                onChange={(e) =>
                  onUpdateDraft((prev) => ({
                    ...prev,
                    isPriceConfirmed: e.target.checked,
                  }))
                }
                className="mt-0.5 h-4 w-4 rounded border-slate-400"
              />
              <span>
                Tôi xác nhận tên, biến thể và giá thực trả trên là đúng để dùng mô phỏng tài chính.
              </span>
            </label>
            {errors.isPriceConfirmed && (
              <p className="mt-1.5 text-xs font-semibold text-[var(--cm-danger)]" role="alert">
                {errors.isPriceConfirmed}
              </p>
            )}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
        <button
          type="button"
          onClick={onBackToStep1}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50"
        >
          <ArrowLeft className="h-4 w-4" />
          Quay lại Bước 1
        </button>

        <button
          type="button"
          onClick={onConfirmAndContinue}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[var(--cm-primary)] px-5 py-2 text-sm font-semibold text-white hover:bg-[var(--cm-primary-hover)]"
        >
          Tiếp tục sang Nhập tài chính
          <ArrowRight className="h-4 w-4" />
        </button>
      </div>
    </section>
  );
}
