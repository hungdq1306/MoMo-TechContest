# Bảo mật & Quyền riêng tư P0 — Sổ thu chi & Ngân sách

> **2026-12-01 · budget-first.v1 · ĐÃ PHÊ DUYỆT & TRIỂN KHAI P0.**

[Đặc tả đầy đủ](15-product-realignment.md)

Sổ thu/chi lưu trên trình duyệt mặc định **TẮT** (`opt-in`), dùng namespace riêng `can_mua_ledger_v1` qua whitelist sanitizer tại [ledgerStorage.ts](../apps/web/src/lib/ledgerStorage.ts) (tuyệt đối không lưu ảnh/base64/`GEMINI_API_KEY`, không hứa mã hóa hay đồng bộ server, xóa chọn lọc mà không gọi `localStorage.clear()`). Key cũ `can_mua_saved_profile_v1` được giữ nguyên vẹn; migration chỉ gợi ý các `one_off_events` rõ ràng sau khi người dùng tích chọn xác nhận.

Backend giữ stateless, nhận projection tối thiểu (`LedgerEntry[]`, `MonthlyBudgetConfig`), **không log** raw note/sổ/hồ sơ/ảnh/key, và **không gửi** `note` hay lịch sử sổ tới Gemini trong `POST /api/v1/analyze`. Guard SSRF (`reference_url` không auto-fetch), source untrusted, rate limit/concurrency (`limits.py`) và chặn mock ở production build đều được giữ nguyên.
