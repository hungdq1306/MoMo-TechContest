# Bàn giao cho Developer A (Frontend, UX & Hồ sơ nộp)

- **Owner:** Developer A
- **Cập nhật lần cuối:** 2026-11-27
- **Liên kết chính:** [README.md](../README.md) · [AGENTS.md](../AGENTS.md) · [docs/05-api-contract.md](05-api-contract.md) · [docs/06-user-stories.md](06-user-stories.md) · [docs/07-team-plan.md](07-team-plan.md) · [docs/12-demo-submission.md](12-demo-submission.md)

## 1. Prompt khởi động tiếp cho Developer A

> Bạn là **Developer A** phụ trách Frontend (`apps/web/**`) và Hồ sơ nộp bài cho dự án **Cân Mua**. Hãy đọc [AGENTS.md](../AGENTS.md), [docs/06-user-stories.md](06-user-stories.md) và [docs/07-team-plan.md](07-team-plan.md). Không sửa tay [apps/web/src/generated/api.ts](../apps/web/src/generated/api.ts) hay các file thuộc quyền Developer B (`apps/api/**`, `contracts/**`, `fixtures/**`, `scripts/**`). Hãy dùng `pnpm dev:mock` để dựng trọn vẹn UI trên fixtures trước khi tích hợp live với B qua `pnpm dev:web`.

## 2. Quyền sửa file & Lệnh chạy riêng của A

- **Files A được phép sửa:** `apps/web/**` (ngoại trừ `apps/web/src/generated/api.ts` chỉ đọc), `package.json`, `pnpm-workspace.yaml`, `pnpm-lock.yaml`, `.node-version`, `README.md`, `docs/06-user-stories.md`, `docs/12-demo-submission.md`, `docs/handoff-dev-a.md`.
- **Lệnh kiểm tra độc lập (không cần backend hay API key):**
  ```powershell
  python scripts/bootstrap.py --role a
  python scripts/doctor.py --role a --stage m0
  pnpm dev:mock
  pnpm typecheck
  pnpm test:web
  pnpm build
  ```

## 3. Ba công việc đầu tiên của Developer A

1. **`T-01` (2h — H1–H2 Ngày 1, cùng B):** Chạy `bootstrap.py --role a` và `doctor.py --role a --stage m0`; kiểm tra luồng [apps/web/src/generated/api.ts](../apps/web/src/generated/api.ts) và 9 kịch bản trong [apps/web/src/fixtures/scenarios.ts](../apps/web/src/fixtures/scenarios.ts); xác nhận khóa contract v0.1 cùng Developer B.
2. **`T-02` (4h — Ngày 1):** Thay khung demo M0 trong `apps/web/src/` thành cụm form hoàn chỉnh: nhập văn bản/tối đa 3 ảnh <= 2 MiB (không lưu ảnh base64 vào `localStorage`), ghi chú URL chỉ để tham chiếu, form xác nhận tên/biến thể/giá thực trả tách riêng với `extracted_product`, tối đa 3 câu hỏi nhu cầu và form nhập/sửa `FinancialProfile` (kèm nhóm `existing_debt_events` tách biệt).
3. **`T-05` (4h — Cuối Ngày 1 đến sáng Ngày 2):** Hoàn thiện trang kết quả một màn hình: tách bạch Nhu cầu – Bằng chứng (gắn `source_id`, `provenance`) – Thông tin còn thiếu, bảng so sánh 5 phương án (xử lý rõ `incomplete_terms` / `unsupported_terms` / dưới dự phòng / âm tiền) và biểu đồ dòng tiền Recharts (`CashflowChart.tsx`) trên `pnpm dev:mock`.

## 4. Thứ tự hoàn thành tiếp theo & Quy trình yêu cầu đổi Contract

- Sau `T-05`: triển khai **`T-07`** (what-if thủ công, `input_revision` stale warning, `AbortController`, lưu/reset `localStorage` tùy chọn, tích hợp live qua `pnpm dev:web`), sau đó **`T-09`** (QA chéo), **`T-10`** (hoàn thiện PDF 1 trang A4, slide <= 10 trang, video <= 3 phút từ bản live, cập nhật `README.md`) và **`T-11`** (release check).
- **Definition of Done cho mọi task của A:** Đáp ứng đúng `ApiError` & trạng thái contract; `pnpm typecheck`, `pnpm test:web`, `pnpm build` đều pass; không có banner mock trong build production; gửi kết quả kiểm tra frontend để B ghi nhận vào [docs/14-verification.md](14-verification.md).
- **Khi cần đổi Contract:** Không sửa tay `src/generated/api.ts` hoặc tự chế field mới; tạo đề nghị thay đổi gửi Developer B nêu rõ endpoint, field `snake_case`, nullable và tác động giao diện để B cập nhật Pydantic -> chạy `export_contracts.py` -> cập nhật fixtures.
