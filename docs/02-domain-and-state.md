# Mô hình miền, dữ liệu và vòng đời trạng thái — Cân Mua

- **Owner:** Developer B
- **Cập nhật lần cuối:** 2026-11-27
- **Liên kết liên quan:** [apps/api/app/schemas/](../apps/api/app/schemas/__init__.py) · [docs/03-ai-pipeline.md](03-ai-pipeline.md) · [docs/04-financial-rules.md](04-financial-rules.md) · [docs/05-api-contract.md](05-api-contract.md)

## Bảng trạng thái triển khai

| Hạng mục | Trạng thái | Nơi định nghĩa |
|---|---|---|
| Các Pydantic DTO chuẩn v0.1 | `implemented` | [apps/api/app/schemas/](../apps/api/app/schemas/__init__.py) |
| Kiểm soát `input_revision` & `AbortController` phía UI (khung cơ bản) | `scaffolded` | [apps/web/src/App.tsx](../apps/web/src/App.tsx) |
| State machine đầy đủ + lưu `localStorage` tùy chọn có nút xóa | `planned` | Backlog Developer A (T-02, T-07) |

## 1. Các nhóm Entity / DTO cốt lõi

1. **Phân tích sản phẩm (`analyze.py`):**
   - `ProductInput`: `input_revision`, `text` (tối đa 20.000 ký tự), `reference_url` (tùy chọn, không fetch), `images` (tối đa 3 `ImageAttachment`, mỗi ảnh decoded <= 2 MiB, định dạng `image/jpeg | image/png | image/webp`), `needs_context`.
   - `EvidenceSource` & `EvidenceRef`: gắn `source_id` cho từng đoạn text, ảnh hoặc URL tham chiếu, đi kèm `provenance` (`observed | user_confirmed | assumed | missing`).
   - `AnalysisResult`: trả `extracted_product` (`ExtractedProductDraft` — dữ liệu AI trích xuất thô), `evidence_items`, `needs_assessment`, tối đa 3 `follow_up_questions`, `missing_information`, `warnings`.
2. **Xác nhận & Hồ sơ tài chính (`simulate.py`):**
   - `ConfirmedProduct`: tên, biến thể, `confirmed_price_vnd` (VND nguyên), `is_price_confirmed: bool`, `provenance = "user_confirmed"`. Dữ liệu AI trích xuất không bao giờ được tự động đưa vào phép tính tiền nếu chưa qua bước xác nhận của người dùng.
   - `FinancialProfile`: `as_of_date` (`YYYY-MM-DD`, timezone `Asia/Ho_Chi_Minh`), `initial_balance_vnd` (>= 0), `reserve_floor_vnd` (>= 0), tối đa 20 `RecurringFlow` (`income | living_expense | other`), tổng tối đa 200 `CashEvent` trong `one_off_events` và `existing_debt_events`.
   - `PaymentTerms`: `purchase_date` và thông số tùy chọn cho `pay_later_1`, `installments_3`, `installments_6` (`CreditOptionTerms`).
   - `SimulationResult`: báo cáo 5 phương án (`no_purchase`, `cash_now`, `pay_later_1`, `installments_3`, `installments_6`) trên cùng khung ngày `[simulation_start_date, simulation_end_date]`.
3. **What-if Should (`what_if.py`) & Lỗi (`common.py`):**
   - `ScenarioPatch`: chỉ gồm tối đa 5 `ScenarioPatchOperation` thuộc whitelist (`add_one_off_outflow`, `add_one_off_inflow`, `set_monthly_income_delta`, `set_confirmed_price_vnd`), luôn đặt `requires_user_confirmation = true`.
   - `ApiError`: `{ request_id, error: { code, message, field_errors, retryable } }`.

## 2. Đơn vị, giá trị Nullable và Nguồn thông tin

- **Tiền tệ:** Chỉ hỗ trợ `"VND"` dạng số nguyên 64-bit an toàn trong JavaScript (`[-9_007_199_254_740_991, 9_007_199_254_740_991]`). Giá mua và giá trị từng dòng tiền vào/ra không âm; số dư mô phỏng (`min_balance_vnd`, `ending_balance_vnd`) được phép âm.
- **Phân biệt `null`, `0` và `not_applicable`:**
  - `total_fee_vnd = null`: chưa biết phí -> phương án chuyển sang `incomplete_terms`, **không** tự hiểu là 0 đồng.
  - `total_fee_vnd = 0`: người dùng đã xác nhận miễn phí 0 VND -> hợp lệ để tính.
  - `applicability = "not_applicable"`: người dùng không có hoặc không xét gói trả góp đó.
- **Ngày và múi giờ:** Mọi ngày nghiệp vụ dùng chuẩn `YYYY-MM-DD` theo `Asia/Ho_Chi_Minh`. Timestamp kỹ thuật dùng ISO-8601 có múi giờ. Backend không tự lấy ngày đồng hồ server thay cho `as_of_date`.

## 3. Vòng đời UI, `input_revision` và Chống stale data

```mermaid
stateDiagram-v2
  [*] --> input
  input --> analyzing: Gui /api/v1/analyze
  analyzing --> needs_confirmation: Extracted draft san sang
  analyzing --> needs_more_data: Thieu gia / thieu thong tin
  analyzing --> error_analyze: Loi mang / 422 / 503 / 504
  error_analyze --> analyzing: Thu lai (Retry)
  needs_more_data --> analyzing: Bo sung text/anh/tra loi
  needs_confirmation --> ready_to_simulate: Xac nhan gia & ho so & phi
  ready_to_simulate --> simulating: Gui /api/v1/simulate
  simulating --> result: Nhan SimulationResult
  simulating --> error_simulate: Loi validate / he thong
  result --> stale: User sua gia / thu nhap / phi / ngay mua
  stale --> ready_to_simulate: Bam Tinh lai
```

- **Chống kết quả cũ đè kết quả mới:**
  - Mỗi lần sửa input làm tăng `input_revision` ở client.
  - Client dùng `AbortController` để hủy request cũ khi người dùng gửi lượt mới và đối chiếu `result.input_revision === currentRevision` trước khi cập nhật state hiển thị.
  - Khi người dùng thay đổi giá, thu nhập, chi phí hoặc biểu phí sau khi đã có `SimulationResult`, UI đánh dấu kết quả hiện tại là **stale (đã cũ, cần tính lại)** thay vì giữ nguyên như số liệu hiện hành.
- **Lưu trữ phía trình duyệt:** Trạng thái phiên nằm trong bộ nhớ React. Chỉ lưu `FinancialProfile` (không lưu ảnh base64, thông tin ngân hàng hay API key) vào `localStorage` khi người dùng bật tùy chọn lưu cục bộ, kèm nút **Xóa dữ liệu đã lưu / Đặt lại**.
