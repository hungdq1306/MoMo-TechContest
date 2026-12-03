import { useEffect, useRef, useState } from "react";
import { createApiClient } from "../../api/client";
import type { ProductUrlResult } from "../../api/types";
import { revokeImagePreviews } from "../../lib/imageFiles";
import type { PurchaseCheckDraft } from "./useCanMuaApp";

interface Props {
  draft: PurchaseCheckDraft;
  onUpdate: (updater: (prev: PurchaseCheckDraft) => PurchaseCheckDraft) => void;
}

export function ProductUrlCapture({ draft, onUpdate }: Props) {
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<ProductUrlResult | null>(null);
  const [error, setError] = useState("");
  const controller = useRef<AbortController | null>(null);
  const sequence = useRef(0);
  const pendingRef = useRef(false);
  const current = useRef(draft);
  current.current = draft;
  const lastUrl = useRef(draft.aiReferenceUrl);
  const lastReview = useRef(draft.reviewId);

  const cancel = () => {
    sequence.current += 1;
    controller.current?.abort();
    pendingRef.current = false;
    setPending(false);
  };
  useEffect(() => () => controller.current?.abort(), []);
  useEffect(() => {
    if (pendingRef.current) cancel();
    if (lastUrl.current !== draft.aiReferenceUrl || lastReview.current !== draft.reviewId) {
      setResult(null); setError("");
    }
    lastUrl.current = draft.aiReferenceUrl;
    lastReview.current = draft.reviewId;
  }, [draft.aiReferenceUrl, draft.reviewId, draft.productName, draft.priceText, draft.variant, draft.aiText, draft.aiImages]);

  const acquire = async () => {
    cancel();
    setResult(null); setError("");
    const url = draft.aiReferenceUrl.trim();
    if (!url) { setError("Hãy dán link sản phẩm trước."); return; }
    const abort = new AbortController();
    controller.current = abort;
    const seq = ++sequence.current;
    const snapshot = draft;
    pendingRef.current = true;
    setPending(true);
    try {
      const client = await createApiClient();
      const res = await client.acquireProductUrl({ url, input_revision: seq }, abort.signal);
      const latest = current.current;
      const productEdited =
        latest.reviewId !== snapshot.reviewId ||
        latest.aiReferenceUrl !== snapshot.aiReferenceUrl ||
        latest.productName !== snapshot.productName ||
        latest.priceText !== snapshot.priceText ||
        latest.variant !== snapshot.variant ||
        latest.aiText !== snapshot.aiText;
      if (abort.signal.aborted || seq !== sequence.current || productEdited) return;
      pendingRef.current = false;
      setResult(res);
      if (res.analysis_input && res.product_name) {
        const input = res.analysis_input;
        onUpdate(prev => {
          revokeImagePreviews(prev.aiImages);
          return { ...prev, productName: res.product_name ?? "", variant: res.variant ?? "",
            priceText: res.listed_price_vnd == null ? "" : String(res.listed_price_vnd),
            isPriceConfirmed: false, aiText: input.text ?? "",
            aiImages: (input.images ?? []).map(image => ({
              image_id: image.image_id, filename: image.filename ?? "Ảnh từ trang sản phẩm",
              mime_type: image.mime_type, dataBase64: image.data_base64,
              decodedBytes: atob(image.data_base64).length,
              previewUrl: `data:${image.mime_type};base64,${image.data_base64}`,
            })),
          };
        });
      }
    } catch (err) {
      if (!abort.signal.aborted && seq === sequence.current) {
        setError(err instanceof Error ? err.message : "Chưa lấy được thông tin nguồn.");
      }
    } finally {
      if (seq === sequence.current) { pendingRef.current = false; setPending(false); }
    }
  };

  return <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
    <label htmlFor="product-source-url" className="block text-sm font-semibold text-slate-800">Dán link sản phẩm</label>
    <div className="flex flex-wrap gap-2">
      <input id="product-source-url" type="url" value={draft.aiReferenceUrl}
        placeholder="https://nhanam.vn/… hoặc https://fptshop.com.vn/…" className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm"
        onKeyDown={e => {
          if (e.key === "Enter") {
            e.preventDefault();
            if (!pending) void acquire();
          }
        }}
        onChange={e => {
          const url = e.target.value;
          cancel(); setResult(null); setError("");
          onUpdate(prev => {
            const imported = prev.aiImages.filter(i => i.image_id.startsWith("url_img_"));
            revokeImagePreviews(imported);
            return { ...prev, aiReferenceUrl: url, isPriceConfirmed: false,
              ...(result?.analysis_input ? { productName: "", variant: "", priceText: "", aiText: "" } : {}),
              aiImages: prev.aiImages.filter(i => !i.image_id.startsWith("url_img_")),
            };
          });
        }} />
      <button type="button" disabled={pending} onClick={() => void acquire()}
        className="rounded-xl bg-[#A50064] px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">
        {pending ? "Đang lấy thông tin…" : "Lấy thông tin"}
      </button>
      {pending && <button type="button" onClick={cancel} className="rounded-xl border px-3 py-2 text-sm">Hủy</button>}
    </div>
    <p className="text-xs text-slate-600">Đọc được link sản phẩm từ <strong>Tiki, Điện Máy Xanh, Thế Giới Di Động, FPT Shop, Nhã Nam</strong>. Shopee, Lazada, TikTok Shop không cho đọc tự động — hãy chụp ảnh hoặc dán mô tả bên dưới.</p>
    {error && <p role="alert" className="text-sm text-amber-900">{error} Bạn có thể nhập tay, thêm ảnh hoặc dán mô tả.</p>}
    {result && <div role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm space-y-2">
      <p className="font-semibold">{result.analysis_input ? "Đã lấy nháp — cần bạn kiểm tra và xác nhận" : "Nguồn chưa cung cấp được dữ liệu sử dụng"}</p>
      {result.status === "blocked" && result.reason === "SOURCE_HTTP_403" && (
        <p className="rounded-lg border border-amber-300 bg-white p-2 text-xs text-amber-950">
          Website nguồn đang chặn máy chủ đám mây (HTTP 403). Bạn hãy chụp ảnh màn hình sản phẩm hoặc dán tên + giá trực tiếp ở bên dưới (khi chạy trên máy cá nhân vẫn đọc được link này).
        </p>
      )}
      <p className="break-words text-xs">Trạng thái: {result.status}{result.reason ? ` (${result.reason})` : ""}. Nguồn: {result.resolved_url ?? result.original_url}</p>
      <p className="text-xs">Thời điểm thử lấy: {new Date(result.captured_at).toLocaleString("vi-VN")}; loại giá: {result.price_kind}; ảnh tải hợp lệ: {(result.images ?? []).filter(i => i.state === "downloaded").length}/{(result.images ?? []).length}. Lấy link chưa phải đã phân tích bằng AI.</p>
      <div className="flex flex-wrap gap-2">{(result.analysis_input?.images ?? []).map(image => <img
        key={image.image_id} src={`data:${image.mime_type};base64,${image.data_base64}`}
        alt={result.product_name ?? "Ảnh sản phẩm đã tải"} className="h-24 w-24 rounded-lg border border-slate-200 bg-white object-contain" />)}</div>
      {result.product_name && <p>{result.product_name}</p>}
      {result.raw_price && <p>Giá từ nguồn: {result.listed_price_vnd != null ? `${result.listed_price_vnd.toLocaleString("vi-VN")} ₫` : `${result.raw_price} ${result.currency ?? "(chưa rõ tiền tệ)"}`}</p>}
      {result.rating_value != null && <p>Đánh giá: <strong>{result.rating_value.toLocaleString("vi-VN")}★</strong>{result.rating_count != null ? ` (${result.rating_count.toLocaleString("vi-VN")} lượt)` : ""} — điểm tổng hợp do trang công bố.</p>}
      {(result.variants?.length ?? 0) > 0 && <p>Các phiên bản nguồn cung cấp: {result.variants?.map(v => v.label).join("; ")}. Hãy nhập phiên bản và giá tương ứng phía dưới.</p>}
      {(result.images ?? []).some(i => i.state !== "downloaded") && <p className="text-xs">Một số ảnh chưa tải/giải mã được. Bạn có thể thêm ảnh chụp bên dưới; AI không được coi là đã xem ảnh chỉ từ URL.</p>}
      {[...(result.missing_information ?? []), ...(result.warnings ?? [])].map((message, index) => <p className="text-xs" key={index}>{message}</p>)}
      <p className="text-xs">Tiếp tục: kiểm tra tên/giá/phiên bản rồi xác nhận; hoặc mở “AI” bên dưới để phân tích mô tả/ảnh đã lấy. Chưa lấy được nguồn thì thêm ảnh hoặc dán text, giữ nguyên sổ và ngân sách.</p>
    </div>}
  </section>;
}
