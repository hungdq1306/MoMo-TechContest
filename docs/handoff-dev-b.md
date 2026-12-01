# Bàn giao cho Developer B (Backend, Engine, AI, Contract & Infra)

- **Owner:** Developer B
- **Cập nhật lần cuối:** 2026-12-01
- **Liên kết chính:** [AGENTS.md](../AGENTS.md) · [docs/03-ai-pipeline.md](03-ai-pipeline.md) · [docs/04-financial-rules.md](04-financial-rules.md) · [docs/05-api-contract.md](05-api-contract.md) · [docs/07-team-plan.md](07-team-plan.md) · [docs/11-deployment-runbook.md](11-deployment-runbook.md)

## 0. Trạng thái hiện tại (2026-11-30, nhánh `feat/b-finance-engine`)

| Task | Trạng thái | Ghi chú |
|---|---|---|
| `T-01` | Gần xong | Gọi Gemini thật OK, doctor `--stage mvp` OK. Còn: Developer A xác nhận khóa contract v0.1 (schema không đổi). |
| `T-03` | Xong | [finance_engine.py](../apps/api/app/services/finance_engine.py); `/simulate` 200 thật. |
| `T-04` | Xong | [ai_adapter.py](../apps/api/app/services/ai_adapter.py); `/analyze` live text + ảnh. Nên thử thêm ảnh chụp sàn TMĐT thật. |
| `T-06` | Xong | [limits.py](../apps/api/app/services/limits.py): 429 + `Retry-After`; log `can_mua.access`. |
| `T-08` | Đang làm | [render.yaml](../render.yaml) sẵn sàng; cần tạo Blueprint trên Render + nhập `GEMINI_API_KEY`, rồi `smoke.py --base-url`. |
| `T-09` (phần B) | Một phần | Test ngẫu nhiên 300 input + live AI đa dạng; còn E2E cùng UI của A. |
| `T-11` | Chưa | Release gate cùng A (Ngày 3). |
| Contract v0.2 | Xong (backend) | [docs/15](15-contract-v0.2-proposal.md): DTI, đường băng, buffer, dự phòng gợi ý, hạn mức, preset Ví Trả Sau. 86 test pass. Chờ A làm UI. |
| `T-D4-02` | Chưa | Chỉ làm sau khi web live + hồ sơ nộp qua gate. |

Chi tiết kết quả kiểm chứng: [docs/14-verification.md](14-verification.md) mục 0.

## 1. Prompt khởi động tiếp cho Developer B

> Bạn là **Developer B** phụ trách Backend (`apps/api/**`), Contract (`contracts/**`), Fixtures (`fixtures/**`), Infra (`Dockerfile`, `scripts/**`, CI) và Tài liệu kỹ thuật của dự án **Cân Mua**. Hãy đọc [AGENTS.md](../AGENTS.md), [docs/03-ai-pipeline.md](03-ai-pipeline.md) và [docs/04-financial-rules.md](04-financial-rules.md). Tuyệt đối không dùng float cho tiền tệ, không để lộ `GEMINI_API_KEY` hay dữ liệu tài chính vào log, và luôn tái sinh OpenAPI + TypeScript types bằng `python scripts/export_contracts.py` mỗi khi sửa DTO.

## 2. Quyền sửa file & Lệnh chạy riêng của B

- **Files B sở hữu:** `apps/api/**`, `contracts/**`, `fixtures/**`, `scripts/**`, `Dockerfile`, `.dockerignore`, `.gitignore`, `.python-version`, `.github/**`, `AGENTS.md`, tái sinh `apps/web/src/generated/api.ts`, và các `docs/**` kỹ thuật (trừ `06`, `12`, `handoff-dev-a.md`).
- **Lệnh kiểm tra độc lập (không cần chạy frontend dev server):**
  ```powershell
  python scripts/bootstrap.py --role b
  uv run --directory apps/api uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
  python scripts/doctor.py --role b --stage m0
  uv run --directory apps/api pytest
  python scripts/check_contracts.py
  python scripts/validate_fixtures.py
  python scripts/smoke.py
  ```

## 3. Ba công việc đầu tiên của Developer B

1. **`T-01` (2h — H1–H2 Ngày 1, cùng A):** Chạy `bootstrap.py --role b`, điền `GEMINI_API_KEY` và `AI_MODEL` (ví dụ `gemini-4-hydrogen` hoặc `gemini-3.5-flash-lite`) vào `apps/api/.env`, xác minh bằng **1 lần gọi Gemini thật** và chạy `python scripts/doctor.py --role b --stage mvp`; rà soát khóa contract v0.1 với A.
2. **`T-03` (5h — Ngày 1):** Triển khai Financial Engine thuần Python + số nguyên VND tại [apps/api/app/services/finance_engine.py](../apps/api/app/services/finance_engine.py), nối route [apps/api/app/routes/simulate.py](../apps/api/app/routes/simulate.py), và viết `apps/api/tests/test_finance_engine.py` pass 100% [golden_case.json](../fixtures/finance/golden_case.json) cùng toàn bộ 14 nhóm edge case trong [edge_cases.json](../fixtures/finance/edge_cases.json).
3. **`T-08` (phần staging sớm cuối Ngày 1) & `T-04` (4h — Ngày 1–2):**
   - Đưa bản staging container lên tài khoản hosting ngay cuối Ngày 1 để sớm kiểm chứng `/api/v1/health` và static origin.
   - Triển khai Gemini multimodal adapter tại [apps/api/app/services/ai_adapter.py](../apps/api/app/services/ai_adapter.py) (`response_schema`, `Part.from_bytes`, `HttpOptions(timeout=20_000)`, ngân sách 45s / tối đa 2 attempts gồm 1 lần repair, hậu kiểm `source_id` thật) và nối [apps/api/app/routes/analyze.py](../apps/api/app/routes/analyze.py), chuyển `stage="mvp"` khi sẵn sàng.

## 4. Tái sinh Contract & Mốc bàn giao cho A

- Khi có chỉnh sửa DTO/route:
  1. Cập nhật Pydantic schema trong `apps/api/app/schemas/` hoặc route trong `apps/api/app/routes/`.
  2. Chạy `python scripts/export_contracts.py` (tự động ghi `contracts/openapi.json` và `apps/web/src/generated/api.ts`).
  3. Cập nhật `fixtures/api/*.json` tương ứng và chạy `python scripts/validate_fixtures.py` + `python scripts/check_contracts.py`.
  4. Ghi chú thay đổi trong [docs/05-api-contract.md](05-api-contract.md) và báo Developer A kéo về trước khi tích hợp.
- **Mốc bàn giao cho A:**
  - Cuối Ngày 1: `T-03` (/simulate chạy riêng được) + 1 lần gọi AI thật + staging URL health.
  - Giữa Ngày 2: `T-04` (/analyze live) hoàn tất để khớp vertical slice live với A.
  - Ngày 2 (`T-06`): Bổ sung concurrency guard (`MAX_CONCURRENT_ANALYSES`), rate limiter in-memory (`429`) và logging tối thiểu không lộ secret.
  - **Definition of Done:** Toàn bộ `pytest` pass (không skip test bắt buộc), `check_contracts.py`, `validate_fixtures.py`, `smoke.py` pass và cập nhật [docs/14-verification.md](14-verification.md) + [docs/traceability.json](traceability.json).
