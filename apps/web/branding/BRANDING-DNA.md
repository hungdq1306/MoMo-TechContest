# Cân Mua — Branding DNA cho frontend

Ngày nghiên cứu: **28/11/2026** · Owner: **Developer A** · Phiên bản đề xuất: **1.0**.

**Ý tưởng chủ đạo: “Cân nhắc rõ ràng. Mua sắm chủ động.”**

Cân Mua mang cảm giác một người bạn hiểu chuyện tiền bạc: gần gũi khi bắt đầu, cẩn trọng khi đọc bằng chứng, rõ ràng khi trình bày con số. Người dùng giữ quyền quyết định. Mục tiêu cảm xúc là chuyển từ “phân vân trước khi chốt đơn” sang “hiểu điều mình đang đánh đổi”.

Đây là bộ định hướng thiết kế cho MVP sắp triển khai. Repo hiện ở M0; brandboard đi kèm là tài liệu minh họa, không phải bằng chứng sản phẩm live. `tokens.css` chưa được import vào ứng dụng.

## 1. Căn cứ từ đặc tả

| Căn cứ trong repo | Hệ quả đối với thiết kế |
|---|---|
| [Phạm vi](../../../docs/00-scope.md): người đi làm, mua thiết bị học tập/làm việc hoặc đồ gia dụng khoảng 2–15 triệu đồng | Trưởng thành, dễ tiếp cận; hình ảnh gắn với sinh hoạt và công việc |
| [README](../../../README.md): Nhu cầu – Bằng chứng – Dòng tiền | Ba vùng nội dung có tên cố định; không biến mọi thứ thành một điểm “đáng mua” |
| [User stories](../../../docs/06-user-stories.md): xác nhận giá trước mô phỏng | AI cung cấp bản nháp; hành động xác nhận của người dùng phải nhìn thấy rõ |
| [Quy tắc tài chính](../../../docs/04-financial-rules.md): 5 phương án, cùng horizon, phí có thể thiếu | Bảng so sánh công bằng, số tiền và ngày quan trọng hơn thông điệp quảng bá |
| [DTO chuẩn](../../api/app/schemas/common.py): provenance và trạng thái rõ ràng | Nhãn UI ánh xạ từ enum thật, không tạo thêm kết luận nghiệp vụ |
| [Bảo mật](../../../docs/10-security-privacy.md): lưu chủ động, có reset | Tùy chọn lưu minh bạch; không hứa dữ liệu chỉ nằm trên máy khi có gửi phân tích |

## 2. Nghiên cứu MoMo: điều đã xác minh và cách diễn giải

Các quan sát dưới đây dựa trên nguồn sơ cấp. Cột áp dụng là đề xuất riêng cho Cân Mua, không phải quy chuẩn do MoMo cấp cho dự án.

| Chủ đề | Đã xác minh từ nguồn | Đề xuất áp dụng cho Cân Mua |
|---|---|---|
| Vai trò | MoMo định vị là trợ thủ tài chính với AI; người dùng là nhân vật chính [S1] | Gợi mở, giải thích, cho phép sửa và xác nhận |
| Màu | Hồng `#A50064`; dải hồng mở rộng `#FFEFF4`, `#FEC8DC`, `#FF9DBE`, `#F95396` [S2] | Hồng đậm đánh dấu hành động; hồng nhạt tạo cảm giác ấm |
| Hệ hình ảnh | Nhận diện 2024 lấy cảm hứng tiền giấy, phối lớp thông tin và minh họa đời thường [S3] | Đường nét mềm gợi sự cân bằng, nền tiết chế, thông tin có lớp |
| Chữ | MoMo có Trust Sans, Trust Display và Signature riêng [S4] | Dùng font hệ thống trước; chọn font thay thế có hỗ trợ tiếng Việt khi triển khai |
| Mini App | Hướng dẫn màu và UX của MoMo yêu cầu đối tác dùng màu thương hiệu riêng, tránh màu giống MoMo [S5, S6] | Nếu làm Mini App: chuyển primary sang teal và rà soát nhận diện riêng |

### Phạm vi sử dụng nhận diện

- **Concept web dự thi hiện tại:** chọn hướng hồng để thể hiện liên hệ với chủ đề MoMo. Đây là lựa chọn thiết kế cho bản concept độc lập; không suy ra quyền dùng logo, font hay linh vật MoMo, hoặc việc được MoMo bảo chứng.
- **Nếu chuyển thành Mini App đối tác:** dùng theme teal `#0F766E`, soft `#E5F9F2`, hover `#115E59`; bỏ hồng khỏi vai trò CTA/navigation/focus và rà soát toàn bộ tài sản theo hướng dẫn Mini App. Bộ token có sẵn biến thể này, chưa có nghĩa đã đạt duyệt phát hành.
- Tên chính luôn là **Cân Mua**. Giữ descriptor sản phẩm trong repo: **“Trợ lý kiểm tra trước khi chốt đơn”**. Không gọi là “MoMo Cân Mua” hay “Moni” nếu chưa có căn cứ.

## 3. DNA thương hiệu

| Thành phần | Quyết định thiết kế |
|---|---|
| Lời hứa | Giúp bạn nhìn rõ nhu cầu, thông tin đang có và tác động tới tiền trước khi mua |
| Vai trò | Người đồng hành biết đặt câu hỏi và giải thích sự đánh đổi |
| Tính cách | Ấm áp, tỉnh táo, minh bạch, tôn trọng |
| Cảm xúc | Được hỗ trợ → hiểu thông tin → chủ động lựa chọn |
| Khẩu hiệu concept | Cân nhắc rõ ràng. Mua sắm chủ động. |
| Từ khóa thị giác | Hồng trầm · nền sáng ấm · chữ đậm rõ · đường cong cân bằng · khoảng thở |
| Dấu hiệu riêng | Hai nét cong cân bằng gợi hai phía cân nhắc; ba nhãn Nhu cầu / Bằng chứng / Dòng tiền |

Mức độ đề xuất trên thang 1–5: gần gũi **4**, rõ ràng **5**, điềm tĩnh **4**, vui tươi **2**, phô diễn AI **1**. Đây là định hướng sáng tạo, không phải số liệu nghiên cứu người dùng.

## 4. Hệ màu và cách dùng

Tỷ lệ định hướng cho màn hình nghiệp vụ: **75% nền trắng/trung tính, 15% nền nhấn nhẹ, 10% màu nhấn đậm**. Tỷ lệ này là gợi ý bố cục, không phải quy chuẩn MoMo.

| Token CSS | Màu | Vai trò | Nguồn |
|---|---|---|---|
| `--cm-primary` | `#A50064` | CTA chính, liên kết, lựa chọn hiện hành | Hồng MoMo [S2] |
| `--cm-primary-hover` | `#850050` | Hover/pressed CTA | Cân Mua đề xuất |
| `--cm-primary-soft` | `#FFEFF4` | Nền nhấn, khối giới thiệu | Hồng -2 [S2] |
| `--cm-accent` | `#F95396` | Chi tiết trang trí; không dùng làm nền nút chữ trắng nhỏ | Hồng +1 [S2] |
| `--cm-canvas` | `#FCFAFB` | Nền trang hơi ấm | Cân Mua đề xuất |
| `--cm-surface` | `#FFFFFF` | Card/form/bảng | Trung tính |
| `--cm-text` | `#29232B` | Nội dung chính, số tiền | Cân Mua đề xuất |
| `--cm-text-muted` | `#665D68` | Chú thích và hướng dẫn | Cân Mua đề xuất |
| `--cm-border` | `#E8DFE5` | Phân chia trang trí | Cân Mua đề xuất |
| `--cm-control-border` | `#8A7B87` | Viền ô nhập cần nhìn thấy | Cân Mua đề xuất |
| `--cm-success` / `--cm-success-bg` | `#166534` / `#F0FDF4` | Không xuống dưới dự phòng trong mô phỏng | Cân Mua đề xuất |
| `--cm-warning` / `--cm-warning-bg` | `#92400E` / `#FFFBEB` | Dưới dự phòng hoặc thiếu dữ liệu; dùng nhãn phân biệt | Cân Mua đề xuất |
| `--cm-danger` / `--cm-danger-bg` | `#B91C1C` / `#FEF2F2` | Âm tiền hoặc lỗi chặn thao tác | Cân Mua đề xuất |
| `--cm-info` / `--cm-info-bg` | `#1D4ED8` / `#EFF6FF` | Thông tin nguồn, bản nháp, ghi chú | Cân Mua đề xuất |

**Màu thương hiệu không mang nghĩa kết quả tài chính.** Một phương án được chọn có viền primary; trạng thái dưới dự phòng vẫn hiện vàng hoặc đỏ theo dữ liệu. Không tô xanh một phương án chỉ vì đang được chọn.

Mục tiêu accessibility theo [S7, S8]: chữ thường ≥ 4,5:1; chữ lớn ≥ 3:1. Trạng thái phải có chữ/icon; biểu đồ phải có nhãn, kiểu nét và bảng số. Các cặp màu đã đo nằm trong `contrast-check.json`; phép đo màu không thay thế QA toàn giao diện.

## 5. Typography, hình khối và chuyển động

| Hạng mục | Quyết định |
|---|---|
| Font MVP | `"Segoe UI", system-ui, sans-serif`; phù hợp Windows và tiếng Việt, không cần tải font ngoài |
| Hướng nâng cấp | Be Vietnam Pro cho toàn UI nếu nhóm bổ sung file font và license đã kiểm tra; chưa bundle trong bộ này |
| Hero | 40–56px desktop, 32–36px mobile; weight 700; line-height 1,15–1,25 |
| Tiêu đề vùng | 24–28px, weight 600–700; tên card 18–20px |
| Nội dung/form | 16px / 1,6; nhãn 14px / 1,5; chú thích quan trọng tối thiểu 14px |
| Số tiền | 28–40px ở tóm tắt; bảng 14–16px, `tabular-nums`, căn phải, VND rõ ràng |
| Định dạng | `6.000.000 ₫`, ngày `10/03/2027`; dữ liệu API vẫn giữ số nguyên VND và `YYYY-MM-DD` |
| Spacing | 4, 8, 12, 16, 24, 32, 48, 64px |
| Radius | Input/button 12px; card 20px; vùng giới thiệu 28px; pill chỉ cho badge |
| Icon | Lucide đã có trong repo, 20–24px; cùng stroke; kèm chữ cho hành động quan trọng |
| Motion | Hover/focus 140ms; mở/đóng vùng 220ms; tắt chuyển động khi `prefers-reduced-motion` |
| Focus | Viền ngoài 3px primary, cách 3px; không bỏ outline khi dùng bàn phím |
| Vùng chạm | Tối thiểu 44×44px; trường có label riêng, lỗi nằm gần trường |

Không dùng MoMo Trust/Signature như tài sản mặc định. Không sao chép linh vật, QR frame hay minh họa độc quyền. Dấu “cân bằng” trong brandboard là hình học tự tạo, chỉ ở mức concept; logo cuối cùng cần được thiết kế riêng.

## 6. Áp dụng theo luồng sản phẩm

### Bắt đầu và nhập sản phẩm

Hero: **“Trước khi chốt đơn, mình cùng cân nhắc.”**

Mô tả: “Xem món đồ có hợp nhu cầu, thông tin còn thiếu gì và tiền thay đổi ra sao khi chọn từng cách trả.”

CTA: **“Bắt đầu kiểm tra”** dẫn tới form trên cùng trang. Tại form dùng **“Phân tích sản phẩm”**. Ưu tiên ô dán mô tả và tải ảnh; URL chỉ là trường tham chiếu với câu “Link dùng để tham chiếu. Hãy thêm mô tả hoặc ảnh để phân tích.”

Ngay gần thao tác gửi: “Mô tả và ảnh bạn gửi sẽ được dùng để AI phân tích. Bạn có thể kiểm tra, sửa và xác nhận thông tin trước khi tính.” Không dùng câu “Mọi dữ liệu chỉ nằm trên máy bạn”.

### Xác nhận và hồ sơ

Card “Thông tin AI đọc được” có nhãn bản nháp. Card xác nhận ghi rõ tên, biến thể và giá thực trả đã gồm phí vận chuyển/giảm giá. Không chọn sẵn checkbox xác nhận.

Chia hồ sơ theo nhóm: số dư & dự phòng, thu nhập, chi phí, nợ hiện có. Giải thích “Ngưỡng dự phòng là khoản bạn muốn giữ lại để xoay xở khi cần”. Tùy chọn “Lưu hồ sơ trên trình duyệt này” tắt mặc định, có thao tác xóa.

### Trang kết quả

Desktop: tối đa 1.200px, cột chính 8 phần và tóm tắt 4 phần. Mobile: một cột, đọc theo thứ tự **Nhu cầu → Bằng chứng → Dòng tiền**. Các vùng ở cùng trang; không bắt người dùng mở dashboard nhiều tầng.

Nhu cầu nêu mục đích/tần suất và tối đa 3 câu hỏi. Bằng chứng hiển thị claim, nhãn provenance và nút mở nguồn. Dòng tiền trình bày cùng lúc tổng chi, tổng phí, số dư thấp nhất, ngày tương ứng và hai ngày rủi ro khi có.

Năm phương án có cùng trọng lượng thị giác, gồm cả **Chưa mua**. Không dùng huy hiệu “Tốt nhất”, “AI khuyên chọn”, hoặc nút “Mua ngay”. Hành động chính là **“Xem lịch trả”**, **“So sánh phương án”**, **“Thử thay đổi”** tùy ngữ cảnh.

### Biểu đồ

| `plan_code` | Nhãn | Token màu | Kiểu nét SVG `strokeDasharray` |
|---|---|---|---|
| `no_purchase` | Chưa mua | `--cm-chart-no-purchase`: `#526071` | `6 4` |
| `cash_now` | Trả thẳng | `--cm-chart-cash-now`: `#A50064` | solid |
| `pay_later_1` | Trả sau 1 kỳ | `--cm-chart-pay-later`: `#1C66BB` | `10 4` |
| `installments_3` | Trả góp 3 kỳ | `--cm-chart-installments-3`: `#6B46A1` | `2 4` |
| `installments_6` | Trả góp 6 kỳ | `--cm-chart-installments-6`: `#007F6F` | `10 3 2 3` |
| Ngưỡng dự phòng | Ngưỡng dự phòng | `--cm-warning`: `#92400E` | `4 4` + nhãn |

Các màu phương án là định danh cố định, không phải điểm tốt/xấu. Phương án đang xem có nét dày hơn; bảng và legend ghi tên đầy đủ. Trong Mini App, cash-now chuyển `#783C62` để tách primary teal khỏi màu series.

Chart M0 hiện dùng `month_summaries.closing_balance_vnd`: phải giữ tiêu đề **“Số dư cuối tháng”**. Không suy ra ngày thiếu tiền từ đường cuối tháng. Thẻ cảnh báo đọc `min_balance_vnd`, `min_balance_date`, `first_breach_date`, `first_negative_date`; khi vẽ dữ liệu ngày phải xử lý riêng số dư thấp nhất trong ngày. Ưu tiên nét `linear`/`stepAfter` phù hợp dữ liệu khi triển khai, tránh đường cong làm người đọc suy ra diễn biến không được tính.

## 7. Bảng ánh xạ trạng thái và câu chữ

Các điều kiện từ số liệu là trạng thái hiển thị suy ra, **không phải enum mới trong API**. Với plan không `ready`, chỉ trình bày lý do chưa mô phỏng. Với plan `ready`, ưu tiên âm tiền trước dưới dự phòng; `stale` phủ lên mọi kết quả cũ và yêu cầu tính lại.

| Dữ liệu/điều kiện | Nhãn hiển thị | Sắc thái và hành động |
|---|---|---|
| `observed` | Đọc từ nguồn bạn gửi | Info; mở `source_id`; không gọi “đã xác thực” |
| `user_confirmed` | Bạn đã xác nhận | Trung tính/teal; đây là xác nhận của người dùng |
| `assumed` / `is_assumed_terms` | Giả định để mô phỏng | Vàng; hiển thị cả giả định khi có kết quả |
| `missing` | Chưa có thông tin | Vàng; hướng dẫn bổ sung |
| `needs_confirmation` | Cần bạn xác nhận | “Kiểm tra giá thực trả để tiếp tục.” |
| `needs_more_data` | Cần thêm thông tin | Câu hỏi cụ thể, tối đa 3 câu |
| `ready` và không breach/âm tiền | Không xuống dưới dự phòng trong mô phỏng | Xanh; kèm phạm vi ngày và giả định; không ghi “An toàn tuyệt đối” |
| `first_breach_date != null` | Có lúc dưới ngưỡng dự phòng | Vàng; ghi ngày đầu và số dư thấp nhất |
| `first_negative_date != null` | Có lúc âm tiền | Đỏ; ghi ngày đầu âm và số dư thấp nhất |
| `incomplete_terms` | Chưa đủ phí hoặc lịch trả | Vàng; “Bổ sung thông tin”; phí chưa biết hiện “Chưa rõ”, không phải `0 ₫` |
| `unsupported_terms` | Điều khoản chưa được hỗ trợ | Trung tính; giải thích mô hình chưa hỗ trợ |
| `not_applicable` | Không áp dụng | Trung tính; không xếp như phương án đã tính |
| Client revision khác kết quả | Kết quả cần tính lại | Banner vàng; CTA “Tính lại”; làm rõ số liệu cũ |
| `501 NOT_IMPLEMENTED` ở M0 | Tính năng đang được phát triển | Trung tính; giữ đúng scaffold, không giả kết quả |
| Timeout/quá tải/lỗi provider | Chưa phân tích được lúc này | Lỗi cụ thể; chỉ “Thử lại” nếu `retryable=true` |
| Development mock | DỮ LIỆU MẪU PHÁT TRIỂN | Banner cố định, dễ nhận biết; không đưa vào production |

### Giọng điệu

Xưng “bạn”; dùng “mình cùng” ở lời chào, dùng câu trực tiếp ở kết quả. Mỗi câu trả lời một việc; giải thích thuật ngữ bằng tác động đời thường. Khi cảnh báo, luôn có sự kiện, thời điểm và bước tiếp theo.

| Ngữ cảnh | Nên viết | Tránh viết |
|---|---|---|
| Bắt đầu | “Bạn đang cân nhắc món gì?” | “Săn deal đỉnh, chốt ngay!” |
| Chưa rõ phí | “Chưa có tổng phí của phương án này.” | “Miễn phí” khi giá trị là `null` |
| Giá từ AI | “Bạn kiểm tra lại giá thực trả nhé.” | “AI đã xác thực giá chính xác” |
| Trade-off Golden Case | “Trả góp 6 kỳ giữ số dư từ 6.800.000 ₫, đồng thời tăng tổng chi thêm 600.000 ₫ so với trả thẳng.” | “AI khuyên vay để mua” |
| Thiếu review | “Nguồn bạn gửi chưa có đánh giá người mua.” | “Shop đáng tin 95%” |
| Dưới dự phòng | “Có lúc số dư thấp hơn mức bạn muốn giữ lại.” | “Bạn quản lý tiền kém” |

## 8. Handoff để triển khai frontend

1. Mở [brandboard.html](brandboard.html) để xem màu, typography, cấu trúc và các trạng thái minh họa. Bảng số lấy nguyên Golden Case, có nhãn mẫu cố định.
2. Dùng [tokens.css](tokens.css) làm đầu vào; khi bắt đầu task UI, chuyển vào `src/styles/` rồi import sau Tailwind trong `src/index.css`. File chỉ khai báo biến có prefix, không reset global. Chưa import ở lần bàn giao này.
3. Dùng `var(--cm-...)` hoặc alias Tailwind v4 `@theme inline`; không trộn lại slate/blue/purple tùy hứng. Biểu đồ đọc token và kiểu nét theo bảng phía trên.
4. Tách component theo trách nhiệm: `ProductInput`, `ProductConfirmation`, `FinancialProfileForm`, `EvidenceItem`, `PaymentComparison`, `PlanStatusBadge`, `CashflowChart`, `StaleNotice`. Chỉ import DTO từ generated API qua cách repo đang dùng; không tạo interface API song song.
5. Ưu tiên luồng nhập → xác nhận → mô phỏng → sửa/tính lại. Chưa thêm chatbot toàn màn hình, login, tài khoản ngân hàng, checkout hoặc dashboard admin.
6. Khi triển khai UI: chạy `pnpm typecheck`, `pnpm --filter @can-mua/web test`, `pnpm build`; QA mobile/desktop, bàn phím, zoom 200%, trường dài, lỗi, thiếu dữ liệu và reduced motion. Tài liệu này không tự đánh dấu các task MVP là hoàn thành.

## 9. Checklist duyệt thiết kế

- [ ] Đọc được ba lớp Nhu cầu / Bằng chứng / Dòng tiền trong vài giây.
- [ ] Thấy xác nhận của người dùng trước khi tính giá; nguồn AI và nguồn người dùng phân biệt rõ.
- [ ] Năm phương án trình bày công bằng, không mặc định gợi ý vay hay mua.
- [ ] Phí chưa rõ, phí bằng 0 và không áp dụng có cách hiển thị khác nhau.
- [ ] Rủi ro có tên và ngày; màu series không bị hiểu là đánh giá.
- [ ] Chart cuối tháng không che khuất thẻ cảnh báo theo ngày/intraday.
- [ ] Màu chữ, focus, viền input đạt mục tiêu tương phản; bàn phím thao tác được.
- [ ] Lỗi/stale/mock có nhãn rõ; không đưa số liệu mẫu vào báo cáo live.
- [ ] Tài sản và tên không ngụ ý Cân Mua là sản phẩm chính thức của MoMo.

## 10. Nguồn nghiên cứu

Truy cập ngày 28/11/2026. Các nhận định về sản phẩm Cân Mua dựa trên repo; các quyết định UI ngoài cột “đã xác minh” là đề xuất thiết kế.

- **[S1]** [MoMo — Trợ thủ tài chính với AI](https://www.momo.vn/tro-thu-tai-chinh): định vị và vai trò đồng hành.
- **[S2]** [MoMo Partners Brandbook — Bảng màu MoMo](https://momopartners.m-n.associates/mau-sac/bang-mau-momo/): mã màu gốc và palette mở rộng.
- **[S3]** [M — N Associates — MoMo Rebrand](https://m-n.associates/works/momo/): giải thích hệ nhận diện từ chính đơn vị thiết kế.
- **[S4]** [MoMo Partners Brandbook — Phông chữ](https://momopartners.m-n.associates/phong-chu/phong-chu-momo/): các font riêng và vai trò.
- **[S5]** [MoMo Developers — Color](https://developers.momo.vn/v3/docs/app-center/design-guideline/foundation-guideline/color/): quy tắc màu cho Mini App. Công cụ mở trực tiếp trả 403; nội dung đã được kiểm tra qua bản chỉ mục tìm kiếm của chính trang này.
- **[S6]** [MoMo Developers — General UX Principles](https://developers.momo.vn/v3/docs/app-center/design-guideline/general-ux-principles/): phân cấp, điều hướng, lỗi và câu chữ.
- **[S7]** [W3C — Contrast Minimum](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html): ngưỡng tương phản chữ.
- **[S8]** [W3C — Use of Color](https://www.w3.org/WAI/WCAG22/Understanding/use-of-color.html): không truyền đạt thông tin chỉ qua màu.
- **[S9]** [MoMo Developers — Brand Usage](https://developers.momo.vn/v3/docs/payment/branding/brand-usage-agreement/): sử dụng tài sản/logo đúng phạm vi.
