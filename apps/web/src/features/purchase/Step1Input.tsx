import { PurchaseIntro } from "../../components/BrandVisuals";
import { ImagePlus, Link2, RotateCcw, Sparkles, Trash2 } from "lucide-react";
import { MAX_IMAGES_PER_REQUEST, MAX_TEXT_CHARS } from "../../lib/imageFiles";
import type { Step1Draft } from "../../lib/validation";

interface Step1InputProps {
  draft: Step1Draft;
  errors: Record<string, string>;
  imageUploadErrors: string[];
  isMockDev: boolean;
  aiConfigured?: boolean | null;
  isPending: boolean;
  onUpdate: (updater: (prev: Step1Draft) => Step1Draft) => void;
  onAddImages: (files: File[]) => void;
  onRemoveImage: (imageId: string) => void;
  onSubmitAnalyze: (opts?: { allowUrlOnlyToServerForTesting?: boolean }) => void;
  onProceedWithoutAnalyze?: () => void;
  canProceedWithoutAnalyze: boolean;
  onReset: () => void;
}

export function Step1Input({
  draft,
  errors,
  imageUploadErrors,
  isMockDev,
  aiConfigured = null,
  isPending,
  onUpdate,
  onAddImages,
  onRemoveImage,
  onSubmitAnalyze,
  onProceedWithoutAnalyze,
  canProceedWithoutAnalyze,
  onReset,
}: Step1InputProps) {
  const charCount = draft.text.length;

  return (
    <div className="cm-start-layout">
      <PurchaseIntro />
    <section
      aria-labelledby="step1-heading"
      className="cm-input-card rounded-2xl border border-[var(--cm-border)] bg-white p-5 shadow-xs sm:p-6"
    >
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
        <div>
          <h2 id="step1-heading" className="text-xl font-bold text-[var(--cm-text)]">
            Bước 1: Nhập sản phẩm và mục đích mua
          </h2>
          <p className="mt-1 text-sm text-[var(--cm-text-muted)]">
            Dán mô tả/thông số hoặc tải tối đa 3 ảnh chụp màn hình sản phẩm. Hệ thống tách riêng
            nhu cầu, bằng chứng và dòng tiền.
          </p>
        </div>
        <button
          type="button"
          onClick={onReset}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Bắt đầu lại
        </button>
      </div>

      <div className="space-y-5">
        <div>
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="product-text-input"
              className="block text-sm font-semibold text-[var(--cm-text)]"
            >
              Mô tả / thông số / giá sản phẩm
            </label>
            <span className="text-xs text-[var(--cm-text-muted)] tabular-nums">
              {charCount.toLocaleString("vi-VN")} / {MAX_TEXT_CHARS.toLocaleString("vi-VN")} ký tự
            </span>
          </div>
          <textarea
            id="product-text-input"
            rows={5}
            value={draft.text}
            onChange={(e) =>
              onUpdate((prev) => ({ ...prev, text: e.target.value }))
            }
            placeholder="Ví dụ: Máy tính bảng Học Tập M1 128GB WiFi - Giá niêm yết 6.200.000 VND, giảm 200.000 VND, miễn phí ship, bảo hành 12 tháng..."
            className="mt-1.5 w-full rounded-xl border border-[var(--cm-control-border)] bg-white px-3.5 py-2.5 text-sm text-[var(--cm-text)]"
          />
          {errors.text && (
            <p className="mt-1 text-xs font-medium text-[var(--cm-danger)]" role="alert">
              {errors.text}
            </p>
          )}
        </div>

        <div>
          <label
            htmlFor="product-url-input"
            className="flex items-center gap-1.5 text-sm font-semibold text-[var(--cm-text)]"
          >
            <Link2 className="h-4 w-4 text-[var(--cm-text-muted)]" />
            Link sản phẩm (tùy chọn — chỉ để tham chiếu)
          </label>
          <input
            id="product-url-input"
            type="url"
            value={draft.referenceUrl}
            onChange={(e) =>
              onUpdate((prev) => ({ ...prev, referenceUrl: e.target.value }))
            }
            placeholder="https://..."
            className="mt-1.5 w-full rounded-xl border border-[var(--cm-control-border)] bg-white px-3.5 py-2.5 text-sm text-[var(--cm-text)]"
          />
          <p className="mt-1 text-xs text-[var(--cm-text-muted)]">
            Link để tham chiếu; hãy thêm ảnh hoặc nội dung cần phân tích. Phiên bản này chưa tự
            đọc trang web hay đánh giá shop từ URL.
          </p>
          {errors.referenceUrl && (
            <p className="mt-1 text-xs font-medium text-[var(--cm-danger)]" role="alert">
              {errors.referenceUrl}
            </p>
          )}
        </div>

        <div>
          <span className="block text-sm font-semibold text-[var(--cm-text)]">
            Ảnh chụp màn hình sản phẩm (tối đa {MAX_IMAGES_PER_REQUEST} ảnh JPEG/PNG/WebP, mỗi
            ảnh ≤ 2 MiB)
          </span>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-[var(--cm-control-border)] bg-slate-50 px-4 py-2.5 text-sm font-semibold text-[var(--cm-text)] hover:bg-slate-100">
              <ImagePlus className="h-4 w-4 text-[var(--cm-primary)]" />
              Chọn ảnh từ máy
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                disabled={draft.images.length >= MAX_IMAGES_PER_REQUEST}
                onChange={(e) => {
                  const files = e.target.files ? Array.from(e.target.files) : [];
                  if (files.length > 0) {
                    onAddImages(files);
                  }
                  e.target.value = "";
                }}
                className="sr-only"
              />
            </label>
            <span className="text-xs text-[var(--cm-text-muted)]">
              Đã chọn {draft.images.length} / {MAX_IMAGES_PER_REQUEST} ảnh
            </span>
          </div>

          {draft.images.length > 0 && isMockDev && (
            <p className="mt-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              Ảnh mới tải lên chỉ hiển thị xem trước ở chế độ phát triển; hệ thống không đọc nội
              dung ảnh hoặc gán bằng chứng mẫu cho ảnh này khi chưa nối AI live.
            </p>
          )}

          {draft.images.length > 0 && (
            <ul className="mt-3 grid gap-3 sm:grid-cols-3">
              {draft.images.map((img) => (
                <li
                  key={img.image_id}
                  className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-slate-50"
                >
                  <img
                    src={img.previewUrl}
                    alt={`Xem trước ${img.filename}`}
                    className="h-32 w-full object-cover"
                  />
                  <div className="flex items-center justify-between gap-2 p-2.5 text-xs">
                    <span className="truncate font-medium text-slate-800" title={img.filename}>
                      {img.filename} ({Math.ceil(img.decodedBytes / 1024)} KB)
                    </span>
                    <button
                      type="button"
                      onClick={() => onRemoveImage(img.image_id)}
                      aria-label={`Xóa ảnh ${img.filename}`}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-rose-200 bg-white px-2 py-1 font-semibold text-rose-700 hover:bg-rose-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Xóa
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}

          {(errors.images || imageUploadErrors.length > 0) && (
            <div className="mt-2 space-y-1 text-xs font-medium text-[var(--cm-danger)]" role="alert">
              {errors.images && <p>{errors.images}</p>}
              {imageUploadErrors.map((msg, i) => (
                <p key={i}>{msg}</p>
              ))}
            </div>
          )}
        </div>

        {errors.sources && (
          <div
            role="alert"
            className="rounded-xl border border-rose-300 bg-[var(--cm-danger-bg)] px-4 py-3 text-sm font-medium text-[var(--cm-danger)]"
          >
            {errors.sources}
          </div>
        )}

        <fieldset className="rounded-xl border border-[var(--cm-border)] bg-slate-50/70 p-4">
          <legend className="px-1 text-sm font-bold text-[var(--cm-text)]">
            Ba câu hỏi ngắn về nhu cầu sử dụng
          </legend>
          <div className="mt-2 grid gap-4 md:grid-cols-2">
            <div className="md:col-span-2">
              <label
                htmlFor="needs-goal-input"
                className="block text-sm font-medium text-[var(--cm-text)]"
              >
                1. Bạn định dùng món đồ này làm gì và tần suất ra sao?
              </label>
              <div className="mt-1.5 grid gap-2 sm:grid-cols-3">
                <input
                  id="needs-goal-input"
                  type="text"
                  value={draft.primaryGoal}
                  onChange={(e) =>
                    onUpdate((prev) => ({ ...prev, primaryGoal: e.target.value }))
                  }
                  placeholder="Ví dụ: Ghi chú và đọc tài liệu học tập hằng ngày"
                  className="rounded-xl border border-[var(--cm-control-border)] bg-white px-3 py-2 text-sm sm:col-span-2"
                />
                <select
                  aria-label="Tần suất sử dụng"
                  value={draft.usageFrequency}
                  onChange={(e) =>
                    onUpdate((prev) => ({
                      ...prev,
                      usageFrequency: e.target.value as Step1Draft["usageFrequency"],
                    }))
                  }
                  className="rounded-xl border border-[var(--cm-control-border)] bg-white px-3 py-2 text-sm"
                >
                  <option value="">Tần suất (tùy chọn)</option>
                  <option value="daily">Hằng ngày</option>
                  <option value="weekly">Hằng tuần</option>
                  <option value="occasional">Thỉnh thoảng</option>
                  <option value="unknown">Chưa rõ</option>
                </select>
              </div>
            </div>

            <div>
              <label
                htmlFor="needs-alt-select"
                className="block text-sm font-medium text-[var(--cm-text)]"
              >
                2. Hiện bạn có món thay thế đang dùng được không?
              </label>
              <select
                id="needs-alt-select"
                value={draft.hasExistingAlternative}
                onChange={(e) =>
                  onUpdate((prev) => ({
                    ...prev,
                    hasExistingAlternative: e.target.value as Step1Draft["hasExistingAlternative"],
                  }))
                }
                className="mt-1.5 w-full rounded-xl border border-[var(--cm-control-border)] bg-white px-3 py-2 text-sm"
              >
                <option value="unknown">Chưa rõ</option>
                <option value="no">Chưa có món thay thế</option>
                <option value="yes">Đã có món thay thế</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="needs-urgency-select"
                className="block text-sm font-medium text-[var(--cm-text)]"
              >
                3. Mức độ cần thiết — cần ngay hay có thể đợi?
              </label>
              <select
                id="needs-urgency-select"
                value={draft.urgency}
                onChange={(e) =>
                  onUpdate((prev) => ({
                    ...prev,
                    urgency: e.target.value as Step1Draft["urgency"],
                  }))
                }
                className="mt-1.5 w-full rounded-xl border border-[var(--cm-control-border)] bg-white px-3 py-2 text-sm"
              >
                <option value="">Chọn mức độ cần</option>
                <option value="urgent_broken">Cần ngay (đồ cũ hỏng / cấp bách)</option>
                <option value="planned_upgrade">Nâng cấp theo kế hoạch (có thể cân nhắc)</option>
                <option value="nice_to_have">Chưa gấp (mua thêm tiện nghi)</option>
                <option value="unknown">Chưa rõ</option>
              </select>
            </div>
          </div>
        </fieldset>

        {!isMockDev && aiConfigured === false && (
          <div className="rounded-xl border border-amber-200 bg-[var(--cm-warning-bg)] px-3.5 py-2.5 text-xs text-amber-950">
            <strong>Chưa thể đọc thông tin bằng AI lúc này.</strong>{" "}
            Bạn có thể tự nhập và xác nhận thông tin sản phẩm để tiếp tục kiểm tra dòng tiền.

          </div>
        )}

        <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-[var(--cm-text-muted)]">
          Lưu ý minh bạch: Khi bấm <strong>Phân tích sản phẩm</strong> ở chế độ live, mô tả và
          ảnh bạn gửi sẽ được chuyển tới nhà cung cấp AI (Gemini) để trích xuất. Bạn luôn kiểm tra
          và tự xác nhận thông tin trước khi tính tiền.
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            {isMockDev && draft.referenceUrl.trim() && !draft.text.trim() && draft.images.length === 0 && (
              <button
                type="button"
                disabled={isPending}
                onClick={() => onSubmitAnalyze({ allowUrlOnlyToServerForTesting: true })}
                className="rounded-xl border border-amber-400 bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-950 hover:bg-amber-100 disabled:opacity-50"
              >
                Gửi thử URL đơn độc để kiểm tra API 422
              </button>
            )}
            {canProceedWithoutAnalyze && onProceedWithoutAnalyze && (
              <button
                type="button"
                onClick={onProceedWithoutAnalyze}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50"
              >
                Tự nhập thông tin sản phẩm
              </button>
            )}
          </div>

          <button
            type="button"
            disabled={isPending}
            onClick={() => onSubmitAnalyze()}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[var(--cm-primary)] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[var(--cm-primary-hover)] disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Sparkles className="h-4 w-4" />
            {isPending ? "Đang phân tích..." : "Phân tích sản phẩm"}
          </button>
        </div>
      </div>
    </section>
    </div>
  );
}
