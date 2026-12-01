# Cân Mua — Sổ thu chi đơn giản & cân nhắc trước khi mua

> **2026-12-01 · budget-first.v1 · ĐÃ TRIỂN KHAI P0 (5 tab mặc định: Thu/chi · Lịch · Cân mua · Báo cáo · Ngân sách).**

**Cân Mua** giúp người dùng ghi thu/chi hằng ngày chỉ với **số tiền + danh mục** (ngày tự mặc định theo Việt Nam), theo dõi **Lịch tháng**, **Báo cáo thu/chi**, đặt **Ngân sách tháng** và kiểm tra tác động **Cân mua** trước khi chốt đơn — mà không cần khai báo hồ sơ tài chính, lịch lương, nợ cũ hay chọn gói trả góp mỗi lần sử dụng.

| Tài liệu trọng tâm | Nội dung |
| --- | --- |
| [docs/15-product-realignment.md](docs/15-product-realignment.md) | Đặc tả P0 đã phê duyệt: 5 màn hình, số học nguyên VND, coverage, migration & lưu cục bộ |
| [docs/05-api-contract.md](docs/05-api-contract.md) | Hợp đồng API gồm `POST /api/v1/budget-summary`, `POST /api/v1/purchase-check` + bảo toàn `/analyze` & `/simulate` |
| [docs/handoff-dev-a.md](docs/handoff-dev-a.md), [docs/handoff-dev-b.md](docs/handoff-dev-b.md) | Chi tiết triển khai Frontend P0 (Dev A) & Backend P0 (Dev B) |
| [docs/14-verification.md](docs/14-verification.md) | Bằng chứng kiểm thử tự động, kiểm tra production bundle, smoke API & QA trình duyệt |

Nguyên tắc minh bạch dữ liệu: chênh lệch `thu đã ghi − chi đã ghi` **không phải số dư ví**; sổ mới/ghi giữa tháng hiển thị rõ mức độ đầy đủ dữ liệu (`unknown`/`partial`); xem hay bấm **Để sau** không đổi sổ chi, chỉ bấm **Đã mua — ghi khoản chi** + xác nhận mới ghi một lần vào sổ (chống trùng khi bấm đúp hoặc tải lại). API & engine `v0.1` cũ (`/simulate`, `LegacyPurchaseWizard`) vẫn được giữ lại để chạy regression test.

## Lấy thông tin sản phẩm bằng link

Đã tích hợp acquisition riêng trước AI vào màn Cân mua; nháp vẫn cần người dùng xác nhận. `/analyze` chỉ phân tích text/ảnh gửi kèm, không tự fetch URL. Adapter Nhã Nam đang ở phạm vi thử nghiệm: parser/policy offline đã kiểm, **live acquisition BLOCKED bởi DNS**, chưa có ảnh/Gemini/browser live verified. Không có Shopee adapter hay fixture fallback. Xem [nguồn, lệnh chạy và gate còn lại](docs/16-product-url-ingestion.md).
