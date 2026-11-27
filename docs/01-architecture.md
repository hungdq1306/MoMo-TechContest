# Kiến trúc hệ thống — Cân Mua

- **Owner:** Developer B
- **Cập nhật lần cuối:** 2026-11-27
- **Liên kết liên quan:** [docs/00-scope.md](00-scope.md) · [docs/02-domain-and-state.md](02-domain-and-state.md) · [docs/05-api-contract.md](05-api-contract.md) · [docs/13-decisions-risks.md](13-decisions-risks.md)

## Bảng trạng thái triển khai

| Thành phần | Trạng thái | File thực tế |
|---|---|---|
| Monorepo workspace & lockfiles | `scaffolded` | [package.json](../package.json), [pnpm-workspace.yaml](../pnpm-workspace.yaml), [apps/api/pyproject.toml](../apps/api/pyproject.toml) |
| FastAPI app, middleware & SPA static serving | `scaffolded` | [apps/api/app/main.py](../apps/api/app/main.py), [apps/api/app/errors.py](../apps/api/app/errors.py) |
| Single source of truth DTO & OpenAPI export | `implemented` | [apps/api/app/schemas/](../apps/api/app/schemas/__init__.py), [contracts/openapi.json](../contracts/openapi.json) |
| React + Vite + Recharts UI shell & mock transport | `scaffolded` | [apps/web/src/App.tsx](../apps/web/src/App.tsx), [apps/web/src/api/client.ts](../apps/web/src/api/client.ts) |
| Financial Engine & Gemini Adapter live logic | `planned` | [apps/api/app/services/finance_engine.py](../apps/api/app/services/finance_engine.py), [apps/api/app/services/ai_adapter.py](../apps/api/app/services/ai_adapter.py) |

## 1. Topology Development vs Production

```mermaid
flowchart LR
  subgraph DEV["Development (2 terminals, cung may)"]
    U1[Trinh duyet :5173] -->|Vite dev server| WEB_DEV[apps/web Vite :5173]
    WEB_DEV -->|Proxy /api/*| API_DEV[apps/api FastAPI :8000]
    WEB_DEV -.->|pnpm dev:mock only| FIX[fixtures/api/*.json]
  end

  subgraph PROD["Production (1 container, 1 origin)"]
    U2[Trinh duyet] -->|HTTPS :PORT| API_PROD[FastAPI + Uvicorn]
    API_PROD -->|/api/v1/*| ROUTES[API Routes + Validation]
    API_PROD -->|/api/* khac| ERR404[JSON 404 ApiError NOT_FOUND]
    API_PROD -->|Static + SPA fallback| DIST[apps/web/dist]
    ROUTES -->|analyze / what-if| GEMINI[Gemini Multimodal API]
    ROUTES -->|simulate| ENGINE[Pure Python Finance Engine]
  end
```

- **Development:** Vite chạy tại `http://127.0.0.1:5173` và proxy toàn bộ `/api` sang FastAPI ở `http://127.0.0.1:8000` ([apps/web/vite.config.ts](../apps/web/vite.config.ts)). Không mở CORS wildcard để chữa lỗi proxy. Chế độ `pnpm dev:mock` chỉ nhập module mock trong môi trường development và luôn hiển thị nhãn **`DỮ LIỆU MẪU PHÁT TRIỂN`**.
- **Production:** Build frontend bằng `pnpm build` thành static bundle tại `apps/web/dist`, sau đó một container duy nhất ([Dockerfile](../Dockerfile)) chạy FastAPI phục vụ cả `/api/v1/*` và SPA static trên cùng một origin.

## 2. Hướng phụ thuộc & Cấu trúc module

```mermaid
flowchart TD
  SCHEMAS["apps/api/app/schemas (DTO + Validators)"] --> ROUTES["apps/api/app/routes"]
  SERVICES["apps/api/app/services (Finance Engine + AI Adapter)"] --> ROUTES
  ROUTES --> MAIN["apps/api/app/main.py"]
  MAIN -->|export_contracts.py| OPENAPI["contracts/openapi.json"]
  OPENAPI -->|openapi-typescript| GEN_TS["apps/web/src/generated/api.ts"]
  GEN_TS --> WEB_API["apps/web/src/api (liveClient / mockClient)"]
  WEB_API --> WEB_UI["apps/web/src/components & App.tsx"]
```

- **Quy tắc phụ thuộc:**
  - `finance_engine.py` chỉ phụ thuộc `schemas` và thư viện chuẩn Python (`datetime`, `calendar`); tuyệt đối không phụ thuộc LLM, network, đồng hồ hệ thống ngầm hay `apps/web`.
  - `apps/web` không tự viết lại interface API song song; mọi DTO import từ [apps/web/src/generated/api.ts](../apps/web/src/generated/api.ts).
  - Route `/api/*` và catch-all `/api/{full_path:path}` luôn được đăng ký **trước** static SPA fallback trong [apps/api/app/main.py](../apps/api/app/main.py) để `/api/khong-ton-tai` luôn trả JSON 404 với `code = "NOT_FOUND"`, tuyệt đối không trả `index.html`.

## 3. Vì sao chọn 1 service, stateless và không dùng Database ở MVP

1. **Một container, một origin:** Loại bỏ hoàn toàn cấu hình CORS phức tạp, giảm thời gian vận hành deploy trong cuộc thi 3 ngày và vẫn bảo đảm toàn bộ API key nằm server-side.
2. **Backend stateless:** Mỗi request (`analyze`, `simulate`, `what-if`) nhận đủ snapshot đầu vào cần thiết. Không dùng biến global lưu hồ sơ/sản phẩm người dùng hiện tại, không dùng cache chia sẻ dữ liệu cá nhân giữa các phiên, tránh rò rỉ dữ liệu giữa người dùng truy cập bản web trực tuyến.
3. **Không dùng Database server / worker nền (Celery/Redis):** MVP không có đăng nhập tài khoản hay đồng bộ nhiều thiết bị. Việc lưu hồ sơ/kịch bản có kiểm soát nằm tại `localStorage` phía trình duyệt khi người dùng chủ động chọn (kèm nút xóa/reset; không lưu ảnh base64 hoặc API key).
4. **Lưu trữ:** Toàn bộ tệp tạm không lưu bền trên server; ảnh base64 chỉ đi qua RAM trong vòng đời một request `POST /api/v1/analyze`.
