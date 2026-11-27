# Báo cáo kiểm chứng thực tế M0 — Cân Mua

- **Owner:** Developer B (nhận kết quả frontend từ Developer A khi vào MVP)
- **Thời điểm ghi nhận:** 2026-11-27
- **Liên kết liên quan:** [docs/09-quality-plan.md](09-quality-plan.md) · [docs/11-deployment-runbook.md](11-deployment-runbook.md) · [docs/traceability.json](traceability.json)

## 1. Môi trường thực tế đã quan sát

- **Hệ điều hành:** Windows (`win32`) — *lưu ý: chưa chạy thực tế trên macOS hoặc Linux.*
- **Python:** `3.11.6` (pin trong [.python-version](../.python-version) và [apps/api/.python-version](../apps/api/.python-version)); `uv` `0.11.8`.
- **Node.js & pnpm:** Node `v26.13.1` ([.node-version](../.node-version)), `pnpm` `10.34.9` (`packageManager` trong [package.json](../package.json)).
- **Docker:** CLI `29.7.2` có sẵn, nhưng Docker Desktop Linux Engine chưa chạy (`npipe:////./pipe/dockerDesktopLinuxEngine` không tìm thấy).
- **Trạng thái cấu hình nhạy cảm:** `apps/api/.env` và `apps/web/.env.local` tồn tại cục bộ và bị `.gitignore` bỏ qua; `GEMINI_API_KEY` và `AI_MODEL` đang để trống (`NOT_CONFIGURED`). Không có giá trị secret nào được ghi vào log hay tài liệu.

## 2. Kết quả kiểm chứng (Phân loại VERIFIED / BLOCKED / NOT_RUN)

| Hạng mục | Lệnh thực chạy | Exit code | Trạng thái | Kết quả quan sát & Phạm vi |
|---|---|---:|---|---|
| Bootstrap lặp lại an toàn | `python scripts/bootstrap.py --role all` (chạy lặp lại) | `0` | `VERIFIED` | Giữ nguyên `apps/api/.env` và `apps/web/.env.local` không ghi đè; xác nhận `sys.prefix` trỏ đúng `apps/api/.venv`; `uv sync --locked` (45 packages) và `pnpm install --frozen-lockfile` thành công. |
| Doctor M0 (toàn bộ & từng vai trò) | `python scripts/doctor.py --role all --stage m0` (và `--role a`, `--role b`) | `0` | `VERIFIED` | Cả 2 vai trò đạt M0 trên Windows; báo rõ `live AI readiness: NOT_CONFIGURED` (chấp nhận ở M0) và ghi nhận cổng `8000` đang bận tiến trình ngoài (`in_use_or_running`). |
| Doctor MVP (Developer A độc lập) | `python scripts/doctor.py --role a --stage mvp` | `0` | `VERIFIED` | Vai trò A đủ điều kiện làm UI độc lập không cần API key hay backend. |
| Doctor MVP (Developer B kiểm tra live) | `python scripts/doctor.py --role b --stage mvp` | `1` | `BLOCKED` | Đúng kỳ vọng: báo `BLOCKED (live MVP): Thieu GEMINI_API_KEY hoac AI_MODEL`. |
| Kiểm tra Contract Drift | `python scripts/check_contracts.py` | `0` | `VERIFIED` | Xuất tạm từ FastAPI & `openapi-typescript`, đối chiếu byte-for-byte khớp 100% với [contracts/openapi.json](../contracts/openapi.json) và [apps/web/src/generated/api.ts](../apps/web/src/generated/api.ts). |
| Validate toàn bộ Fixtures | `python scripts/validate_fixtures.py` | `0` | `VERIFIED` | Validate thành công 9 file `fixtures/api/*.json`, [golden_case.json](../fixtures/finance/golden_case.json) và 14 cases trong [edge_cases.json](../fixtures/finance/edge_cases.json). |
| Backend Tests (`pytest`) | `uv run --directory apps/api pytest -v` | `0` | `VERIFIED` | `10 passed in 1.22s`: health 200 không secret, 3 endpoint nghiệp vụ trả 501 `NOT_IMPLEMENTED`, URL-only & ảnh > 2 MiB trả 422 `ApiError`, body > 10 MiB trả 413, `/api/khong-ton-tai` trả 404 JSON `NOT_FOUND` ngay cả khi có static SPA, sync OpenAPI & validate toàn bộ fixtures. |
| Frontend Typecheck | `pnpm typecheck` | `0` | `VERIFIED` | `tsc --noEmit` chạy sạch trên generated types và UI scaffold. |
| Frontend Unit Tests (`vitest`) | `pnpm test:web` | `0` | `VERIFIED` | `1 file, 4 tests passed in 2.05s`: chặn mock ở production build, cho phép mock chỉ ở dev, render nhãn `DỮ LIỆU MẪU PHÁT TRIỂN`, giao diện `ApiClient` đồng nhất. |
| Frontend Production Build | `pnpm build` | `0` | `VERIFIED` | Xuất `apps/web/dist/` (`index.html`, CSS, 1 chunk JS `655.13 kB`); quét `dist/assets/*.js` xác nhận **0 chuỗi mock hay fixture** lọt vào bundle. |
| Chặn build production với `--mode mock` | `pnpm --filter @can-mua/web exec vite build --mode mock` | `1` | `VERIFIED` | `vite.config.ts` chặn build và báo lỗi rõ ràng đúng thiết kế. |
| Khởi động `pnpm dev:mock` | `pnpm dev:mock --port 5179 --host 127.0.0.1` | `0` | `VERIFIED` | Vite v8.4.0 khởi động ở `mock` mode và phục vụ HTTP `200` trên `127.0.0.1:5179`. |
| Server Smoke Test (API + Static) | `python scripts/smoke.py` | `0` | `VERIFIED` | Bật `uvicorn` tạm cổng `8011`: `/api/v1/health` 200 (`stage=m0_scaffold`, `ai_status=not_configured`), `/analyze` & `/simulate` & `/what-if` 501 `NOT_IMPLEMENTED`, `/api/khong-ton-tai` 404 `NOT_FOUND`, `/` 200 static `index.html` không chứa nhãn mock. |
| Đóng gói Source ZIP | `python scripts/package_source.py --output tmp-check.zip` (đã xóa file tạm sau kiểm tra) | `0` | `VERIFIED` | Đóng gói sạch các file theo dõi (91 file tại thời điểm chạy, trước khi ghi thêm file báo cáo này), loại bỏ hoàn toàn `.env`, `.env.local`, `.venv`, `node_modules`. |
| Build & Smoke Docker Container | `docker info --format {{.ServerVersion}}` | `1` | `BLOCKED` / `NOT_RUN` | Docker Desktop daemon chưa bật (`dockerDesktopLinuxEngine` không kết nối được) nên chưa chạy `docker build` và smoke trong container. |
| Chạy thử trên macOS / Linux | — | — | `NOT_RUN` | M0 mới thực thi thực tế trên Windows (`win32`). |
| Gọi Gemini Live AI & Deploy Hosting | — | — | `BLOCKED` | Chưa có `GEMINI_API_KEY` có quota, chưa xác minh `AI_MODEL` và chưa có tài khoản hosting (chưa triển khai logic MVP). |

## 3. Tồn đọng & Blocker cần con người xử lý trước Ngày 1

1. **Cung cấp `GEMINI_API_KEY` có quota** và chọn/xác minh 1 `AI_MODEL` trong `apps/api/.env` (Developer B thực hiện 1 lần gọi thật trong `T-01`).
2. **Cung cấp tài khoản hosting container** cho Developer B triển khai bản staging sớm cuối Ngày 1 (`T-08`).
3. **Bật Docker Desktop** nếu muốn chạy `docker build` và kiểm tra container cục bộ trước khi đẩy lên hosting.
4. **Lưu ý cổng `8000` cục bộ:** Trên máy hiện tại cổng `127.0.0.1:8000` đang có tiến trình khác lắng nghe; khi Developer B chạy `uvicorn`, cần dừng tiến trình chiếm cổng 8000 hoặc truyền `--port` khác (cập nhật `VITE_DEV_PROXY_TARGET` nếu đổi cổng dev).
