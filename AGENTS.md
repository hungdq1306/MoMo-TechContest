# AGENTS.md — Hướng dẫn làm việc trong repository Cân Mua

Tài liệu này là quy ước bắt buộc cho cả lập trình viên và coding agent làm việc trong repository **Cân Mua**.

## 1. Source of Truth & Quy tắc Contract

- **Nguồn chuẩn duy nhất (Single Source of Truth):** Các Pydantic DTO và khai báo route FastAPI trong `apps/api/app/schemas/` và `apps/api/app/routes/`.
- **Generated artifacts (KHÔNG sửa tay):**
  - `contracts/openapi.json` — xuất từ ứng dụng FastAPI qua `python scripts/export_contracts.py`.
  - `apps/web/src/generated/api.ts` — sinh từ `contracts/openapi.json` qua `openapi-typescript` trong `python scripts/export_contracts.py`.
- Mọi thay đổi contract sau mốc H2 ngày 1 phải:
  1. Cập nhật Pydantic schema/route tại `apps/api/app/`.
  2. Chạy `python scripts/export_contracts.py`.
  3. Cập nhật `fixtures/api/*.json` (và `fixtures/finance/*.json` nếu ảnh hưởng) rồi chạy `python scripts/validate_fixtures.py`.
  4. Cập nhật `docs/05-api-contract.md` (ghi chú thay đổi) và thông báo cho developer còn lại trước khi merge.
- Không tự viết lại bản interface API song song trong `apps/web/src/`. Frontend phải import type từ `apps/web/src/generated/api.ts`.

## 2. Phân quyền sở hữu (Ownership)

Mỗi file chỉ có một owner chính thức để tránh xung đột khi hai agent làm song song:

- **Developer A (Frontend, UX & Hồ sơ nộp):**
  - `apps/web/**` (ngoại trừ `apps/web/src/generated/api.ts` chỉ được đọc và dùng, không sửa tay)
  - `package.json`, `pnpm-workspace.yaml`, `pnpm-lock.yaml`, `.node-version`
  - `README.md`
  - `docs/06-user-stories.md`, `docs/12-demo-submission.md`, `docs/handoff-dev-a.md`
- **Developer B (Backend, Engine, AI, Contract & Infra):**
  - `apps/api/**`
  - `contracts/**`, `fixtures/**`, `scripts/**`
  - `Dockerfile`, `.dockerignore`, `.gitignore`, `.python-version`, `.github/**`, `AGENTS.md`
  - `apps/web/src/generated/api.ts` (chỉ tái sinh tự động bằng script)
  - Toàn bộ `docs/**` còn lại (`00`–`05`, `07`–`11`, `13`, `14`, `handoff-dev-b.md`, `traceability.json`).

**Quy tắc phối hợp:**
- Không để hai agent cùng sửa một file chung trong cùng thời điểm. Nếu cần thay đổi file của người khác, gửi patch/đề nghị qua PR/nhánh nhỏ.
- Khi chạy hai coding agent song song trên cùng máy, dùng **hai git worktree riêng** (`git worktree add`) thay vì cùng sửa trên một working tree.
- Tuyệt đối không dùng `git reset --hard`, `git push --force`, xóa nhánh của người khác hoặc viết lại lịch sử git để xử lý conflict.

## 3. Bảo vệ secret & dữ liệu nhạy cảm

- Không bao giờ commit `.env`, `.env.local`, `GEMINI_API_KEY`, ảnh upload thật hoặc raw response chứa dữ liệu tài chính cá nhân.
- Chỉ biến công khai mới được dùng tiền tố `VITE_`. Tuyệt đối không đặt `GEMINI_API_KEY` hay secret ở `apps/web/`.
- Không log toàn bộ biến môi trường, giá trị key, ảnh base64, raw `FinancialProfile` hoặc nguyên prompt chứa dữ liệu người dùng. Chỉ log `request_id`, trạng thái, thời lượng, tên provider/model và mã lỗi.
- Không tạo endpoint proxy fetch URL hoặc cho phép LLM đọc trực tiếp URL ngoài trong MVP.

## 4. Quy tắc Mock vs Live

- `pnpm dev:mock` chỉ dành cho development phía frontend và luôn hiển thị nhãn cố định **`DỮ LIỆU MẪU PHÁT TRIỂN`**.
- Production build (`pnpm build`) và backend production tuyệt đối không bật mock và không fallback về fixture khi thiếu key, timeout hoặc hết quota.
- Khi chạy M0, endpoint nghiệp vụ trả `501 NOT_IMPLEMENTED`; không sửa stub thành `200` giả bằng fixture để làm test xanh.

## 5. Lệnh kiểm tra chuẩn

- Khởi tạo môi trường (an toàn khi chạy lại): `python scripts/bootstrap.py --role all` (hoặc `--role a` / `--role b`)
- Kiểm tra sức khỏe môi trường: `python scripts/doctor.py --role all --stage m0`
- Kiểm tra contract drift: `python scripts/check_contracts.py`
- Validate fixtures: `python scripts/validate_fixtures.py`
- Kiểm tra backend: `uv run --directory apps/api pytest`
- Kiểm tra frontend: `pnpm typecheck && pnpm --filter @can-mua/web test && pnpm build`
- Smoke test server: `python scripts/smoke.py`
