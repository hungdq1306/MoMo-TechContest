# Hướng dẫn môi trường & phát triển P0

> **2026-12-01 · budget-first.v1 · ĐÃ PHÊ DUYỆT & TRIỂN KHAI P0.**

[Đặc tả đầy đủ](15-product-realignment.md)

Giữ nguyên runtime/lockfile/bootstrap/env paths và guard mock/live hiện có (`uv` Python 3.11.6 + `pnpm` Node 26). Nhập tay trên toàn bộ 5 tab **Thu/chi · Lịch · Cân mua · Báo cáo · Ngân sách** chạy thật ngay cả khi chưa đặt `GEMINI_API_KEY`; trích xuất AI tùy chọn vẫn dùng `GEMINI_API_KEY` + `AI_MODEL` trong `apps/api/.env`. Ghi chú: `scripts/evaluate.py` và `fixtures/eval/` không tồn tại trong repository này.

---

## Tham chiếu v0.1 còn phục vụ tương thích và vận hành

> Nội dung dưới bảo toàn từ lúc khảo sát. Yêu cầu wizard hồ sơ/5 phương án không là hướng mặc định mới sau khi đề xuất được duyệt. Chứng cứ test giữ nguyên thời điểm cũ, không tự nghiệm thu BF-*.

# Hướng dẫn phát triển cục bộ — Cân Mua

- **Owner:** Developer B
- **Cập nhật lần cuối:** 2026-11-27
- **Liên kết liên quan:** [scripts/bootstrap.py](../scripts/bootstrap.py) · [scripts/doctor.py](../scripts/doctor.py) · [docs/05-api-contract.md](05-api-contract.md)

## 1. Runtime & Công cụ đã chốt

| Thành phần | Phiên bản pin | File khai báo |
|---|---|---|
| Python | `3.11.6` | [.python-version](../.python-version), [apps/api/.python-version](../apps/api/.python-version) |
| Python package manager | `uv` (đã kiểm chứng trên `0.11.8`) | [apps/api/uv.lock](../apps/api/uv.lock) |
| Node.js | `26.13.1` | [.node-version](../.node-version) |
| Node package manager | `pnpm@10.34.9` | [package.json](../package.json), [pnpm-lock.yaml](../pnpm-lock.yaml) |

## 2. Vị trí môi trường & file cấu hình (thống nhất mọi OS)

- Virtualenv backend: **`apps/api/.venv`** (tuyệt đối không cài vào Python hệ thống).
- Env backend: mẫu tại [apps/api/.env.example](../apps/api/.env.example), bản local tại **`apps/api/.env`** (được Pydantic Settings đọc bất kể thư mục chạy).
- Env frontend: mẫu tại [apps/web/.env.example](../apps/web/.env.example), bản local tại **`apps/web/.env.local`** (chỉ chứa biến công khai `VITE_API_BASE_PATH` và `VITE_API_MODE=live`).

## 3. Bootstrap an toàn (chạy lại không mất dữ liệu)

### Windows (PowerShell)
```powershell
# Cài pnpm user-level nếu máy chưa có (không cần quyền Admin):
npm install -g pnpm@10.34.9

# Bootstrap cho cả hai vai trò (hoặc --role a / --role b):
python scripts/bootstrap.py --role all

# Kiểm tra sức khỏe giai đoạn M0:
python scripts/doctor.py --role all --stage m0
```

### macOS / Linux (bash/zsh)
```bash
npm install -g pnpm@10.34.9
python3 scripts/bootstrap.py --role all
python3 scripts/doctor.py --role all --stage m0
```

*Nguyên tắc an toàn:* `bootstrap.py` chỉ tạo `.env` / `.env.local` khi chưa tồn tại (không bao giờ ghi đè cấu hình hay key đang có), chỉ dùng `uv sync --locked` và `pnpm install --frozen-lockfile`, kiểm tra `sys.prefix` thuộc `apps/api/.venv` và không in giá trị secret.

## 4. Chạy phát triển (2 Terminal hoặc Độc lập)

### Developer A làm UI độc lập (không cần backend hay API key)
```powershell
pnpm dev:mock
# Mở http://127.0.0.1:5173 — hiển thị nhãn cố định "DỮ LIỆU MẪU PHÁT TRIỂN"
```

### Developer B chạy API độc lập
```powershell
# Chạy từ project root, không cần activate .venv thủ công:
uv run --directory apps/api uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

### Chạy tích hợp đầy đủ (2 Terminal)
- **Terminal 1 (Backend cổng 8000):**
  `uv run --directory apps/api uvicorn app.main:app --reload --host 127.0.0.1 --port 8000`
- **Terminal 2 (Frontend cổng 5173 proxy `/api` sang `127.0.0.1:8000`):**
  `pnpm dev:web`

## 5. Lệnh kiểm tra, Contract & Build

```powershell
# Export OpenAPI + sinh TypeScript types:
python scripts/export_contracts.py

# Kiểm tra drift contract & generated types:
python scripts/check_contracts.py

# Validate toàn bộ fixtures:
python scripts/validate_fixtures.py

# Test backend (qua uv, từ root):
uv run --directory apps/api pytest

# Kiểm tra & build frontend (luôn dùng live mode):
pnpm typecheck
pnpm test:web
pnpm build

# Smoke test server (tự bật uvicorn tạm hoặc gắn --base-url):
python scripts/smoke.py
```

## 6. Reset & Troubleshooting

- **Lỗi `ECONNREFUSED ::1:8000` trên Windows:** Proxy Vite mặc định dùng `http://127.0.0.1:8000` thay vì `localhost` để tránh xung đột IPv6. Hãy chạy uvicorn với `--host 127.0.0.1`.
- **Lỗi `&&` trong Windows PowerShell 5.1:** PowerShell 5.1 không hỗ trợ `&&`; hãy chạy từng lệnh riêng hoặc dùng `; if ($LASTEXITCODE -eq 0) { ... }`.
- **Lỗi `pnpm: command not found`:** Đảm bảo thư mục npm user (`%APPDATA%\npm` trên Windows) nằm trong `PATH` hoặc chạy `npm install -g pnpm@10.34.9`.
- **Reset môi trường sạch (chỉ làm khi hỏng venv/node_modules, giữ nguyên `.env`):** Xóa `apps/api/.venv` hoặc `apps/web/node_modules` rồi chạy lại `python scripts/bootstrap.py --role all`.
