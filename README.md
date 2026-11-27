# Cân Mua — Trợ lý kiểm tra trước khi chốt đơn

> **Trạng thái hiện tại:** **M0 Scaffold & Specification (`m0_scaffold`)**. Đã hoàn thành bộ đặc tả, hợp đồng API `v0.1`, fixtures kiểm thử, scaffold frontend/backend chạy được và công cụ kiểm chứng ranh giới. **Chưa triển khai** business logic MVP (financial engine, gọi Gemini AI live, UI form đầy đủ và bản web deploy live thuộc backlog Ngày 1–3 cho 2 developer).

## 1. Mục đích & Giới hạn sản phẩm

**Cân Mua** hỗ trợ người đi làm tại Việt Nam kiểm tra trước khi mua một món thiết bị học tập/làm việc hoặc đồ gia dụng có giá trị đáng kể so với ngân sách, bằng cách tách bạch 3 lớp thông tin trên cùng một trang:
1. **Nhu cầu:** Mục đích, tần suất sử dụng, mức cấp bách và tối đa 3 câu hỏi bổ sung.
2. **Bằng chứng:** Thông tin trích xuất từ ảnh chụp / văn bản người dùng dán (gắn `source_id` rõ ràng; không tự fetch URL; không khẳng định hàng thật hay review giả).
3. **Dòng tiền:** Mô phỏng 5 phương án (`no_purchase`, `cash_now`, `pay_later_1`, `installments_3`, `installments_6`) trên dữ liệu và phí do người dùng xác nhận (không bảo đảm khả năng trả nợ).

## 2. Bảng điều hướng tài liệu theo nhu cầu

| Bạn cần làm gì? | Tài liệu nên đọc ngay |
|---|---|
| **Developer A bắt đầu ngay** | [docs/handoff-dev-a.md](docs/handoff-dev-a.md) · [docs/06-user-stories.md](docs/06-user-stories.md) · [docs/08-local-development.md](docs/08-local-development.md) |
| **Developer B bắt đầu ngay** | [docs/handoff-dev-b.md](docs/handoff-dev-b.md) · [AGENTS.md](AGENTS.md) · [docs/08-local-development.md](docs/08-local-development.md) |
| **Hiểu phạm vi, kiến trúc & nghiệp vụ** | [docs/00-scope.md](docs/00-scope.md) · [docs/01-architecture.md](docs/01-architecture.md) · [docs/03-ai-pipeline.md](docs/03-ai-pipeline.md) · [docs/04-financial-rules.md](docs/04-financial-rules.md) |
| **Xem hoặc sửa Contract API** | [docs/05-api-contract.md](docs/05-api-contract.md) · [contracts/openapi.json](contracts/openapi.json) · [apps/web/src/generated/api.ts](apps/web/src/generated/api.ts) |
| **Kế hoạch 48h, rủi ro & ADR** | [docs/07-team-plan.md](docs/07-team-plan.md) · [docs/13-decisions-risks.md](docs/13-decisions-risks.md) · [docs/traceability.json](docs/traceability.json) |
| **Kiểm thử, bảo mật & triển khai** | [docs/09-quality-plan.md](docs/09-quality-plan.md) · [docs/10-security-privacy.md](docs/10-security-privacy.md) · [docs/11-deployment-runbook.md](docs/11-deployment-runbook.md) · [docs/14-verification.md](docs/14-verification.md) |
| **Hồ sơ nộp bài & Demo (outline M0)** | [docs/12-demo-submission.md](docs/12-demo-submission.md) |

## 3. Quickstart theo hai vai trò

### Chuẩn bị môi trường (chạy lại an toàn, không ghi đè `.env`)
```powershell
# Windows PowerShell (cài pnpm user-level nếu chưa có):
npm install -g pnpm@10.34.9
python scripts/bootstrap.py --role all
python scripts/doctor.py --role all --stage m0
```

- **Developer A (Frontend độc lập trên fixtures, không cần API key hay backend):**
  ```powershell
  python scripts/bootstrap.py --role a
  pnpm dev:mock
  ```
  Mở `http://127.0.0.1:5173`. Giao diện hiển thị nhãn cố định **`DỮ LIỆU MẪU PHÁT TRIỂN`** cùng bộ chọn 9 kịch bản fixture.

- **Developer B (Backend API độc lập):**
  ```powershell
  python scripts/bootstrap.py --role b
  uv run --directory apps/api uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
  ```

- **Chạy tích hợp Live (2 terminal: Backend `:8000` + Frontend `:5173` proxy `/api`):**
  - Terminal 1: `uv run --directory apps/api uvicorn app.main:app --reload --host 127.0.0.1 --port 8000`
  - Terminal 2: `pnpm dev:web`

## 4. Chế độ Mock vs Live & Các lệnh kiểm tra chính

- `pnpm dev:mock`: chỉ dùng trong development; luôn hiển thị nhãn `DỮ LIỆU MẪU PHÁT TRIỂN`; bị chặn và loại bỏ hoàn toàn khi chạy `pnpm build`.
- `pnpm dev:web` và `pnpm build`: luôn dùng `live` mode; không fallback sang fixture khi backend/AI lỗi hoặc thiếu key.
- Kiểm tra contract & fixtures:
  - `python scripts/export_contracts.py` — xuất `contracts/openapi.json` & sinh `apps/web/src/generated/api.ts`
  - `python scripts/check_contracts.py` — kiểm tra drift giữa FastAPI, OpenAPI và TypeScript types
  - `python scripts/validate_fixtures.py` — validate toàn bộ fixtures bằng Pydantic DTOs
- Chạy test & smoke:
  - `uv run --directory apps/api pytest`
  - `pnpm typecheck` · `pnpm test:web` · `pnpm build`
  - `python scripts/smoke.py` · `python scripts/package_source.py`

## 5. Cấu trúc thư mục rút gọn

```text
.
├── apps/
│   ├── api/            # FastAPI + Pydantic DTOs, routes, uv.lock, .venv, tests
│   └── web/            # React + Vite + TS + Tailwind + Recharts, generated/api.ts
├── contracts/          # openapi.json (snapshot xuất từ FastAPI)
├── fixtures/           # api/ (9 kịch bản test_fixture) & finance/ (golden + 14 edge cases)
├── scripts/            # bootstrap, doctor, export/check contracts, validate fixtures, smoke, zip
├── docs/               # Bộ tài liệu đặc tả, kế hoạch 48h, handoff A/B & traceability
├── Dockerfile          # Multi-stage single-container build (production live)
├── AGENTS.md           # Quy ước source of truth, ownership, secret & test
└── package.json        # Root pnpm workspace scripts
```

## 6. Tài sản, thư viện & công cụ đã sử dụng

- **Backend:** Python `3.11.6`, `uv`, FastAPI, Pydantic / Pydantic Settings, Uvicorn, `google-genai` (SDK cho Gemini — chưa kích hoạt gọi live ở M0), `pytest`, `httpx`.
- **Frontend:** Node `26.13.1`, `pnpm@10.34.9`, React 19, TypeScript `5.9.3`, Vite 8, Tailwind CSS 4, Recharts 3, Lucide React, `openapi-typescript`, Vitest, Testing Library.
- **Công cụ hỗ trợ:** Coding agent khởi tạo bộ tài liệu, contract, fixtures và scaffold M0 theo đặc tả kỹ thuật.

## 7. Những gì CHƯA triển khai ở M0 (thuộc Backlog MVP)

- Financial Engine (`apps/api/app/services/finance_engine.py`) và bộ unit test golden/edge cases (`T-03`).
- Tích hợp Gemini live multimodal extraction/grounding (`apps/api/app/services/ai_adapter.py`, `T-04`).
- UI form đầy đủ, quản lý revision/stale, `localStorage` lưu/reset (A: `T-02`, `T-05`, `T-07`).
- Concurrency/rate limit in-process (`T-06`), deploy container live (`T-08`), What-if tiếng Việt (`Should` Ngày 4).
- Hồ sơ nộp bài thật (HDSD PDF, Slide, Video quay từ bản live).
