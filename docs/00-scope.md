# Phạm vi sản phẩm — Cân Mua (M0 Specification)

- **Owner:** Developer B
- **Cập nhật lần cuối:** 2026-11-27
- **Liên kết liên quan:** [README.md](../README.md) · [docs/01-architecture.md](01-architecture.md) · [docs/06-user-stories.md](06-user-stories.md) · [docs/07-team-plan.md](07-team-plan.md) · [docs/13-decisions-risks.md](13-decisions-risks.md)

## Bảng trạng thái triển khai

| Hạng mục | Trạng thái | Ghi chú thực tế |
|---|---|---|
| Tài liệu định vị & phạm vi (M0) | `implemented` | Đã chốt Must / Should / Later trong tài liệu này |
| Luồng phân tích sản phẩm live (MVP) | `planned` | Thuộc backlog MVP (Developer B & A) |
| Bộ mô phỏng 5 phương án (MVP) | `planned` | Hợp đồng & golden fixture đã chốt; engine thuộc MVP |
| What-if tiếng Việt (Should ngày 4) | `planned` | Chỉ làm tối đa 4h sau khi Must & hồ sơ nộp đạt gate |

## 1. Persona & Problem Statement

- **Persona đầu tiên:** Người đi làm tại Việt Nam nhận thu nhập định kỳ theo tháng, đang cân nhắc mua một món thiết bị phục vụ học tập/làm việc hoặc đồ gia dụng có giá trị đáng kể so với quỹ dự phòng cá nhân (ví dụ 2–15 triệu VND).
- **Giới hạn nhóm hàng kiểm thử MVP:** Tập trung một nhóm hàng rõ ràng là **thiết bị phục vụ học tập/làm việc và đồ gia dụng gia đình** để kiểm thử đầu vào ngoài fixtures ổn định hơn trong 3 ngày.
- **Vấn đề:** Khi đứng trước lựa chọn "trả thẳng vs trả sau 1 kỳ vs trả góp 3/6 kỳ", người mua thường chỉ nhìn số tiền mỗi tháng hoặc lời quảng cáo "0đ", dễ bỏ sót:
  1. Món đồ có thực sự khớp nhu cầu hiện tại hay trùng với đồ đang có;
  2. Bằng chứng thực tế từ thông tin người bán/đánh giá còn thiếu gì;
  3. Độ trễ ngày nhận lương so với ngày đến hạn khiến số dư tụt dưới ngưỡng dự phòng hoặc âm tiền trong tháng dù tổng thu vẫn dương.

## 2. Giá trị & Định vị sản phẩm

**Cân Mua** là trợ lý AI kiểm tra trước khi chốt đơn, tách bạch ba lớp thông tin trên một màn hình:
1. **Nhu cầu (Needs):** Đối chiếu mục đích, tần suất, mức cấp bách và lựa chọn thay thế sẵn có (tối đa 3 câu hỏi bổ sung có tác dụng thay đổi đánh giá).
2. **Bằng chứng (Evidence):** Trích xuất thông tin sản phẩm từ ảnh chụp/văn bản người dùng cung cấp, gắn `source_id` và phân biệt `observed` / `user_confirmed` / `assumed` / `missing`.
3. **Dòng tiền (Cashflow):** Mô phỏng thuần số học 5 phương án (`no_purchase`, `cash_now`, `pay_later_1`, `installments_3`, `installments_6`) trên dữ liệu đã xác nhận, chỉ ra số dư thấp nhất, ngày chạm ngưỡng dự phòng và tổng chi phí thực tế.

## 3. Phân loại phạm vi: Must / Should / Later

### Must cho MVP (Ngày 1–3, 48 giờ công)
1. Nhập ảnh chụp (tối đa 3 ảnh) hoặc văn bản sản phẩm mới; gọi AI đa phương thức thật để trích xuất và phân tích có bằng chứng (`POST /api/v1/analyze`).
2. `reference_url` chỉ lưu làm tham chiếu nguồn; giao diện nêu rõ MVP chưa tự đọc link.
3. Cho người dùng sửa và xác nhận tên, biến thể, giá thực trả; tách biệt `extracted_product` với `confirmed_product`.
4. Hồ sơ tài chính tự nhập/sửa tại trình duyệt: số dư ban đầu tại `as_of_date`, ngày nhận thu nhập, chi phí định kỳ/một lần, nghĩa vụ nợ cũ tách riêng và ngưỡng dự phòng.
5. Tối đa 3 câu hỏi nhu cầu có tác dụng thay đổi đánh giá; kết quả tách riêng nhu cầu, bằng chứng, dòng tiền (không tạo điểm tổng hợp hay xác suất lừa đảo vô căn cứ).
6. So sánh 5 phương án (`no_purchase`, `cash_now`, `pay_later_1`, `installments_3`, `installments_6`) theo phí và lịch đã xác nhận.
7. What-if thủ công: sửa thu nhập, thêm chi phí hoặc đổi giá rồi tính lại kết quả mới.
8. Một trang kết quả có bảng số, biểu đồ dòng tiền (Recharts), nguồn bằng chứng, thông tin thiếu và trạng thái lỗi/thử lại.
9. Phiên độc lập giữa các người dùng (backend stateless); lưu hồ sơ/kịch bản vào `localStorage` chỉ khi người dùng chủ động chọn, kèm nút xóa/reset.
10. Bản web production chạy AI thật và engine thật với đầu vào mới ngoài fixtures; build production không chứa dữ liệu mock.

### Should (Ngày 4 — chỉ chọn nếu Must & hồ sơ nộp đã ổn định)
- What-if bằng tiếng Việt cho trường hợp hẹp (`POST /api/v1/what-if`): thêm 1 khoản chi một lần hoặc đổi thu nhập hàng tháng. AI chỉ đề xuất `ScenarioPatch` thuộc whitelist, người dùng xác nhận rồi mới gọi lại `/simulate`. Tổng thời gian tối đa 4 giờ công.

### Ngoài phạm vi (Later / Non-goals đợt 3–4 ngày)
- Crawler đa sàn; tự động fetch URL người bán.
- Kết nối API ngân hàng/ví điện tử; đăng ký/đăng nhập; database server; đồng bộ giữa nhiều thiết bị.
- Sổ kế toán đầy đủ; thanh toán/đặt hàng thật; gửi thông báo nhắc nợ; browser extension; dashboard admin.
- Chấm xác suất hàng thật / review giả / shop lừa đảo; fine-tuning; multi-agent planner; vector database.
- Các công thức tín dụng phức tạp: APR, lãi dư nợ giảm dần, trả trước một phần, tự động tra cứu biểu phí lender.

## 4. Điều kiện khả thi & Những cam kết KHÔNG đưa ra

- **Điều kiện khả thi:** Kế hoạch 3 ngày (48h) chỉ giữ nguyên khi M0 đã hoàn thành trước khi bước vào ngày 1 (dành 2h/người đầu ngày 1 để review và khóa contract) **và** đội có sẵn `GEMINI_API_KEY` có quota + tài khoản hosting container ngay trong ngày 1. Nếu thiếu các điều kiện này, phải trừ vào buffer hoặc kích hoạt ngày 4 (16h).
- **Những cam kết KHÔNG đưa ra:**
  - Không khẳng định hay bảo chứng hàng thật/hàng giả, review thật/ảo hay uy tín shop.
  - Không cam kết hay bảo đảm khả năng trả nợ hoặc tư vấn tín dụng pháp lý.
  - Không tự quảng cáo là sản phẩm đầu tiên trên thị trường.
  - Hồ sơ, kịch bản và phép mô phỏng không tạo ra nghĩa vụ tài chính thật.
