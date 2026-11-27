# Kế hoạch chất lượng & Kiểm thử — Cân Mua

- **Owner:** Developer B
- **Cập nhật lần cuối:** 2026-11-27
- **Liên kết liên quan:** [docs/04-financial-rules.md](04-financial-rules.md) · [docs/09-quality-plan.md](09-quality-plan.md) · [docs/14-verification.md](14-verification.md) · [docs/traceability.json](traceability.json)

## 1. Phạm vi kiểm thử M0 (đã viết và thực thi thật)

| Hạng mục kiểm thử M0 | File / Script | Trạng thái |
|---|---|---|
| Contract sync & schema declarations | [apps/api/tests/test_contracts.py](../apps/api/tests/test_contracts.py), [scripts/check_contracts.py](../scripts/check_contracts.py) | `scaffolded` -> kiểm chứng ở [14-verification.md](14-verification.md) |
| Validate 9 API fixtures + golden case + 14 edge cases | [apps/api/tests/test_fixtures.py](../apps/api/tests/test_fixtures.py), [scripts/validate_fixtures.py](../scripts/validate_fixtures.py) | `scaffolded` -> kiểm chứng ở [14-verification.md](14-verification.md) |
| Health 200, business stubs 501, malformed 422/413, `/api/*` 404 không fallback HTML | [apps/api/tests/test_api_m0.py](../apps/api/tests/test_api_m0.py), [scripts/smoke.py](../scripts/smoke.py) | `scaffolded` -> kiểm chứng ở [14-verification.md](14-verification.md) |
| Cấm mock ở production build & nhãn `DỮ LIỆU MẪU PHÁT TRIỂN` | [apps/web/src/tests/apiMode.test.tsx](../apps/web/src/tests/apiMode.test.tsx), `pnpm typecheck`, `pnpm build` | `scaffolded` -> kiểm chứng ở [14-verification.md](14-verification.md) |

## 2. Kế hoạch kiểm thử MVP (Tất cả đều `planned` cho Ngày 1–3)

1. **Financial Engine Unit Tests (`apps/api/tests/test_finance_engine.py` — `planned`, Task `T-03`):**
   - Đối chiếu 100% số dư từng kỳ & từng tháng của [golden_case.json](../fixtures/finance/golden_case.json).
   - Thực thi đủ 14 nhóm edge case trong [edge_cases.json](../fixtures/finance/edge_cases.json): chia lẻ, `fee=0`, `fee=null`, `upfront`, thiếu xác nhận giá, nợ cũ, lương về sau ngày trả, cùng ngày bảo thủ, neo 31/năm nhuận, horizon > 6 tháng, biên `<` vs `<=` reserve, vượt giới hạn 12 tháng/20/200/1000, immutability, `unsupported_terms`.
2. **AI Grounding & Error Path Tests (`apps/api/tests/test_ai_adapter.py` — `planned`, Task `T-04`, `T-06`):**
   - **CI mặc định (offline):** Test parser/validator bằng mock `MultimodalAnalyzer` (không gọi API thật trong CI): từ chối claim có `source_id` bịa, cắt tối đa 3 câu hỏi, phát hiện prompt injection nhúng trong text sản phẩm, xử lý timeout/repair budget 2 attempts, trả `503 PROVIDER_NOT_CONFIGURED` khi thiếu key/model và `429 RATE_LIMITED` khi vượt ngưỡng.
   - **Live smoke (opt-in thủ công trên máy có key):** Gửi 1 ảnh + 1 text thiết bị học tập/gia dụng mới (ngoài fixtures) với quota nhỏ, kiểm tra output thực tế không hallucinate giá.
3. **Frontend Interaction & Stale Tests (`apps/web/src/tests/` — `planned`, Task `T-02`, `T-05`, `T-07`):**
   - Chỉnh sửa giá/thu nhập đánh dấu kết quả cũ là `stale`.
   - Phản hồi cũ trả về muộn bị bỏ qua nhờ `input_revision` và `AbortController`.
   - `localStorage` lưu hồ sơ khi chọn và xóa sạch khi Reset; không lưu ảnh base64 hay key.
   - Bảng 5 phương án giữ nguyên phương án đủ dữ liệu khi gói khác là `incomplete_terms`.
4. **End-to-End (E2E) trên môi trường staging/production live (`T-09`, `T-11` — `planned`):**
   - Chạy đủ 3 kịch bản demo trên đầu vào thật chưa thấy trước (xem [docs/12-demo-submission.md](12-demo-submission.md)).
   - Tuyệt đối không đặt mục tiêu phần trăm accuracy hay tác động tài chính chưa đo làm số liệu đã đạt.

## 3. Acceptance Gates cho MVP

- Toàn bộ `pytest` (gồm golden case & 14 edge cases) pass 100% không skip test bắt buộc.
- `check_contracts.py` và `validate_fixtures.py` pass.
- `pnpm typecheck`, `pnpm test:web`, `pnpm build` pass; bundle production không chứa chữ `DỮ LIỆU MẪU PHÁT TRIỂN` hay `test_fixture`.
- Live smoke trên URL triển khai thật trả `stage="mvp"`, chạy trọn luồng từ ảnh/text mới đến biểu đồ 5 phương án và thử đúng một case lỗi.
