# Cân Mua — Sổ thu chi đơn giản và cân nhắc trước khi mua

Ngày cập nhật: 2026-12-01. Revision tài liệu: `budget-first.v1`.
Trạng thái: **ĐÃ PHÊ DUYỆT & TRIỂN KHAI P0 (Backend + Frontend + Contracts + Fixtures)**.

Đặc tả này là chuẩn P0 đang vận hành của ứng dụng Cân Mua (5 mục điều hướng: **Thu/chi · Lịch · Cân mua · Báo cáo · Ngân sách**), thay thế wizard hồ sơ tài chính/so sánh tín dụng khỏi luồng mặc định. Các endpoint `POST /api/v1/analyze` và `POST /api/v1/simulate` cùng golden/regression tests v0.1 vẫn được bảo toàn để tương thích ngược, không xóa engine hay fixtures cũ. Revision tài liệu không tự thay đổi API `contract_version = "v0.1"`.

## 1. Yêu cầu được tiếp nhận và quyết định chờ duyệt

Người dùng thấy hồ sơ tài chính và điều khoản thanh toán có quá nhiều đầu vào. Bốn ảnh đính kèm ngày 01/12 minh họa: ghi thu/chi bằng số tiền và danh mục; lịch tháng có giao dịch từng ngày; báo cáo thu/chi và biểu đồ danh mục; ngân sách tổng và từng nhóm. Ảnh là tham chiếu thao tác, không phải đặc tả API hay dữ liệu cá nhân được phép đưa vào fixtures.

Hướng đề xuất: **ghi thu/chi hằng ngày → xem lịch/báo cáo/ngân sách → khi định mua món đồ, bấm Cân mua để xem tác động và gợi ý**. Không buộc khai thu nhập, lịch lương, nợ hay ba gói trả góp cho mỗi lần cân nhắc. Không biến P0 thành kế toán đa tài khoản.

| Quyết định để người dùng duyệt | Đề xuất mặc định |
| --- | --- |
| Chức năng trung tâm | Sổ thu/chi đơn giản, thêm Cân mua dùng lại dữ liệu trong sổ |
| Điều hướng | 5 mục: Thu/chi · Lịch · Cân mua · Báo cáo · Ngân sách |
| Cơ sở tính chính | Ngân sách chi tiêu tháng do người dùng đặt, trừ chi đã ghi và giá món định mua |
| Thông tin tài chính phải khai | Không có hồ sơ bắt buộc; tổng ngân sách tháng chỉ là một số, nhập khi muốn kiểm tra ngân sách |
| Thu nhập / số dư thực có | Thu nhập để báo cáo, không tự coi thu nhập là ngân sách; số dư thực có không bắt buộc trong P0 |
| Trả sau / trả góp | Bỏ khỏi luồng mặc định, hoãn UI mới sang P1 khi người dùng chủ động yêu cầu |
| Khuyên trước mua | P0 có gợi ý có điều kiện bằng rules/template; Gemini bổ sung đọc sản phẩm và nhu cầu khi có cấu hình |
| Lưu sổ | Trên trình duyệt với opt-in rõ ràng, không tài khoản/đồng bộ server trong P0 |
| Mức tái sử dụng | Giữ stack, brand Cân Mua, DTO sản phẩm, Gemini adapter, format tiền/ngày, stale guards, chart và engine đã có |

Hướng chuyển đổi đã được triển khai trong luồng P0. Master prompt chuyển hướng đã hoàn thành nhiệm vụ và được gỡ; tiếp tục phát triển theo code, contract và handoff hiện hành.

## 2. Chẩn đoán bám repository hiện tại

HEAD khảo sát: `5aa28a7` (merge PR #1). Working tree có thay đổi frontend, README và handoff A chưa commit; phải giữ nguyên khi triển khai tiếp, không reset/clean/stash pop tùy tiện. Không giả định hai ngày trước vẫn là M0.

| Thành phần thật | Quan sát bằng đọc source | Hướng xử lý |
| --- | --- | --- |
| `apps/web/src/App.tsx`, `features/purchase/usePurchaseWizard.ts` | Luồng wizard 4 bước; hook quản lý analyze/confirmation/simulate, revision và abort | Tách phần phân tích/xác nhận cần dùng, thay app shell/luồng chính; không chỉ đổi nhãn Step 3 |
| `features/purchase/Step3Finance.tsx`, `lib/validation.ts` | Form ánh xạ `FinancialProfile` + ba `CreditOptionTerms` | Rút khỏi P0; không ẩn form rồi vẫn bắt điền, không bơm số giả cho đủ DTO |
| `features/purchase/draftDefaults.ts` | Ngày mẫu `2027-01-01`, các gói mặc định applicable | Ngày mới từ ngày Việt Nam trong UI; không dùng fixture date hay tự bật tín dụng trong chế độ mới |
| `features/purchase/Step4Report.tsx`, `components/CashflowChart.tsx` | Báo cáo xoay quanh năm phương án/dòng tiền nhiều tháng | Dùng lại Recharts/token, đổi nội dung sang thu/chi tháng và ảnh hưởng một món mua |
| `lib/storage.ts` | Opt-in key `can_mua_saved_profile_v1`, envelope schemaVersion 1 lưu Step3Draft | Giữ cơ chế sanitize/opt-in; cần envelope riêng cho sổ, migration có xác nhận |
| `apps/api/app/schemas/analyze.py`, `services/ai_adapter.py` | `ProductInput`, `ConfirmedProduct` ở simulate; `GeminiAnalyzer`, `build_sources`, `build_prompt_text`, `postprocess` đã có thật | Tái sử dụng extraction, source grounding, nhu cầu và xác nhận; không dựng provider client khác |
| `routes/analyze.py`, `routes/simulate.py` | `get_analyzer`/`analyze_product`, `simulate_plans` đã nối implementation; thiếu key analyze trả 503 | Không viết lại M0/stub, không khẳng định mọi endpoint vẫn 501 |
| `services/finance_engine.py` | `simulate_cashflow`, `_run_ledger`, `_split_even`, `_expand_recurring`, `SimulationLimitError` đã triển khai | Giữ arithmetic/regression; bổ sung phép tính ngân sách trong cùng module/service chuẩn, không engine thứ hai ở client |
| `routes/what_if.py` | `propose_what_if_patch` còn stub 501; UI có what-if thủ công riêng | Không biến what-if tự do thành dependency P0; sửa giá/ngân sách rồi tính lại là đủ |
| `config.py`, `services/limits.py`, `errors.py`, `main.py` | Settings, rate/concurrency, log an toàn, một origin/static phục vụ đã có | Giữ; không thêm auth/DB/queue để đơn giản hóa form |
| `apps/api/tests/test_finance_engine.py`, `test_ai_adapter.py`, `test_contracts.py`; web tests | Test thật cho v0.1; tài liệu cũ ghi kết quả các lần chạy trước | Bảo toàn regression; bổ sung case mới theo hành vi mới, không đổi expected cũ để ép xanh |
| `scripts/evaluate.py`, `fixtures/eval/` | **Không hiện diện** ở working tree khảo sát | Không dùng các lệnh eval từ cuộc trao đổi cũ như lệnh có sẵn, không khôi phục stash để lấy lại engine cũ |

Trạng thái live/key/deploy mới không được kiểm tra trong lượt sửa tài liệu. Không suy từ báo cáo 30/11 rằng cấu hình hiện tại còn hiệu lực hoặc đã thiếu key.

## 3. Trải nghiệm và ngân sách đầu vào

### Thu/chi

- Trang đầu là ghi chép, không phải bước khai hồ sơ. Chuyển **Tiền chi / Tiền thu** rõ ràng, mặc định Chi.
- Hai thao tác phải nhập/chọn: **số tiền** và **danh mục**. Ngày mặc định hôm nay theo Việt Nam; ghi chú tùy chọn, không mở lịch nếu không cần đổi ngày. Danh mục đã chọn gần đây có thể gợi ý, phải thấy rõ để sửa.
- Danh mục chi ban đầu: Ăn uống, Sinh hoạt, Quần áo, Sức khỏe, Học tập, Điện/nước, Đi lại, Liên lạc, Nhà ở, Khác. Thu: Lương, Thưởng, Thu khác. Đây là phân loại ghi chép, không phải thông tin nghề nghiệp bắt buộc.
- Một nút chính **Lưu khoản chi / Lưu khoản thu**. Lưu thành công hiển thị giao dịch và cho sửa/xóa; không gọi AI để nhập số tiền thủ công.
- Không mặc định dòng thu/chi lặp, lịch tương lai, tài khoản ngân hàng, nợ hay ngày neo. Chọn tháng/ngày được khi muốn xem/sửa quá khứ.

### Lịch

Lịch tháng có tổng thu và chi theo ngày. Chọn ngày xem danh sách, sửa/xóa hoặc thêm nhanh. Tháng trước/sau có điều hướng. Chỉ hiển thị giao dịch thật đã ghi; khoản đang cân nhắc không được xuất hiện như khoản đã chi.

### Báo cáo

Ba con số tháng: **Thu đã ghi · Chi đã ghi · Chênh lệch thu–chi đã ghi**. Biểu đồ danh mục + danh sách số tiền/tỷ lệ. Tên gọi không phải “số dư tài khoản”. Tháng chưa có dữ liệu: màn hình trống hữu ích, không tự nạp fixture. Có thể xem chi hoặc thu, không cần dashboard chuyên sâu; xem năm là P1.

### Ngân sách

Chỉ hỏi **Bạn dự định chi tối đa bao nhiêu trong tháng này?** Một giá trị tổng, lưu theo tháng. Hạn mức từng danh mục tùy chọn, thêm sau; không bắt chia hết ngân sách hoặc nhập thu nhập để bắt đầu. Tổng và danh mục là hai lớp ràng buộc, không cộng lại thành hai lần ngân sách. Không tự mang hạn mức tháng trước sang tháng mới mà không thông báo/xác nhận.

Ngân sách không buộc đặt ngay khi mở app. Chưa đặt vẫn ghi thu/chi và xem báo cáo; khi Cân mua cần số này, mở một ô nhập tổng ngân sách tại chỗ. Không có modal onboarding nhiều bước, không chặn nhập sổ nếu từ chối lưu bền.

### Cân mua

1. **Món gì / bao nhiêu?** Nhập tên + giá thực trả; hoặc ảnh/text để adapter hiện có điền nháp. Chọn danh mục để so ngân sách danh mục; nếu chưa chọn chỉ đánh giá ngân sách tổng và hỏi tùy chọn.
2. **Xác nhận tại cùng một màn hình**, không bắt wizard riêng. Giá gồm phí biết được và giảm giá đủ điều kiện; thiếu giá/biến thể quan trọng thì hỏi/sửa trước khi tính. Không bắt upload ảnh hoặc gọi AI để dùng mode nhập tay.
3. Tự lấy tháng hiện tại, ngân sách và các khoản chi đã ghi. Nhu cầu tối đa hai câu ngắn tùy ngữ cảnh: “Bạn cần món này để làm gì?” / “Đã có món thay thế dùng được chưa?”; có thể chọn “Chưa rõ”, không tự suy thành nice-to-have hay không có đồ thay thế.
4. **Kết quả ngắn:** “Nếu mua, ngân sách tháng còn …”, cảnh báo tổng/danh mục, nhu cầu/đồ thay thế, thông tin sản phẩm còn thiếu và một gợi ý hành động. Số tiền từ service xác định, không nhờ LLM làm toán.
5. CTA: **Để sau**, **Sửa giá/ngân sách**, **Đã mua — ghi khoản chi**. Chỉ nút cuối mở bản nháp giao dịch điền sẵn, người dùng xác nhận lưu mới ghi sổ. Xem kết quả, lưu nháp hay chọn “Để sau” không trừ tiền/ngân sách.

Người đã có ngân sách không phải nhập lại thu nhập, ngày nhận lương hay phí trả góp cho lần mua mới. P0 không có bảng năm phương án. Giữ brand/tokens hiện tại, ưu tiên mobile và chữ dễ hiểu; học thao tác trong ảnh, không sao màu cam, quảng cáo, logo hay thêm tính năng không phục vụ luồng này.

## 4. Mô hình tính và lời khuyên đề xuất

### Dữ liệu thật khác ngân sách và dự kiến

- `I`: tổng thu đã ghi trong tháng; `E`: tổng chi đã ghi trong tháng. Chênh lệch `I − E` **không phải tiền đang có**. Không có số dư mốc, tài khoản ngoài sổ và dữ liệu đủ thì không thể suy ra số dư.
- `B`: ngân sách tổng tháng do người dùng đặt (nullable; không suy từ I). `P`: giá thực trả người dùng đã xác nhận. Chỉ chi đã ghi đúng tháng mới vào E; không gồm kế hoạch, review đang cân nhắc, hay bản nháp.
- Trước mua: `R = B − E`; sau mua giả định: `R_after = B − E − P`. Số âm thể hiện vượt ngân sách, không clamp về 0 để che số vượt.
- Nếu danh mục có hạn mức `L` và đã chi `Ec`, kết quả danh mục là `L − Ec − P`. Vượt danh mục nhưng còn tổng vẫn phải nói rõ. Tổng ngân sách không bị cộng thêm L; không dùng tổng các danh mục thay cho B nếu B chưa đặt.
- Không dự báo lương/chi tương lai hoặc ước tính chi phần còn lại tháng trong P0. “Còn trong ngân sách đã đặt” không chứng minh đủ tiền trả hay không ảnh hưởng sinh hoạt.
- Người mới không phải nhập lại toàn bộ lịch sử tháng. Mỗi tháng có trạng thái coverage `unknown` / `partial` / `user_confirmed_complete` và ngày bắt đầu ghi. Sổ rỗng hay bắt đầu giữa tháng không đồng nghĩa đã chi 0 cả tháng. Vẫn tính theo các khoản đã ghi và nêu rõ “chưa gồm khoản chưa ghi”; kết quả dương khi coverage partial/unknown không được biến thành khẳng định đủ ngân sách hoặc khuyên mua chắc chắn. Chỉ người dùng xác nhận đã ghi đủ mới nâng coverage; đó vẫn là tự khai, không phải ngân hàng xác minh. P0 không tự ngoại suy hay thêm số chi trước tháng từ dữ liệu cũ.
- Tất cả phép tính VND dùng số nguyên, kiểm tổng không vượt safe integer. Tỷ lệ biểu đồ có thể làm tròn để trình bày; phép tính tiền không dùng float. Ngày mặc định ở UI lấy theo `Asia/Ho_Chi_Minh`; server tính từ tháng/ngày truyền rõ, không đổi tháng âm thầm theo UTC.

| Dữ kiện | Kết quả ngân sách | Gợi ý có điều kiện |
| --- | --- | --- |
| Giá chưa xác nhận | `needs_price_confirmation` (tên dự kiến) | Xác nhận giá/biến thể/phí còn thiếu; không bịa tổng |
| B chưa đặt | `budget_not_set` | Vẫn xem thông tin sản phẩm/nhu cầu; nhập một mức ngân sách để tính phần còn lại |
| `R_after > 0` | `within_budget` | Có thể cân nhắc nếu đáp ứng nhu cầu; nêu số còn lại theo sổ và giới hạn dữ liệu, không nói “chắc chắn đủ tiền” |
| `R_after = 0` | `at_limit` | Sẽ dùng hết ngân sách tháng; cân nhắc khoản chưa ghi và mức cần ưu tiên |
| `R_after < 0` | `over_budget` | Nêu vượt bao nhiêu; ưu tiên hoãn/giảm giá/chọn đồ rẻ hơn/sửa hoặc mượn đồ nếu phù hợp |
| Tổng còn nhưng danh mục âm | Tổng và danh mục trả hai trạng thái riêng | Cảnh báo vượt danh mục; đổi phân bổ là quyết định chủ động, không tạo thêm tiền |
| Nhu cầu cấp thiết nhưng vượt ngân sách | Giữ cảnh báo số học | Xét giải pháp tối thiểu đáp ứng nhu cầu, không tự đẩy người dùng sang vay/trả góp |
| Đã có đồ thay thế tốt | Giữ kết quả ngân sách, giải thích nhu cầu | Có thể chờ/nâng cấp sau; không quyết định thay người dùng |

Các enum trên là **thiết kế đề xuất**, chưa có trong contract hiện tại. Nội dung gợi ý P0 do template/rules dựa vào facts xác định và ngữ cảnh khai báo, đủ dùng khi không có Gemini. Không dựng điểm “đáng mua” 0–100 hoặc nhãn BUY/DONT_BUY duy nhất, không bảo chứng shop/khả năng trả nợ. Gemini hiện có tiếp tục trích xuất/đánh giá nhu cầu và bằng chứng; không cho tự sửa B/E/P, không cần thêm model sinh lời khuyên để hoàn thành P0.

### Một ví dụ kiểm bằng tay, không phải giao dịch của người dùng

Tháng tổng hợp có B = 5.000.000, E = 3.200.000. Tai nghe đã xác nhận P = 900.000 → còn trước 1.800.000, sau giả định 900.000. Thu đã ghi I = 8.000.000 không tự biến ngân sách thành 8.000.000 và không làm xuất hiện “tiền trong ví = 4.800.000”. Nếu hạn mức Học tập là 1.000.000 và đã chi 300.000, mua món này thuộc Học tập → vượt danh mục 200.000 dù ngân sách tổng vẫn còn 900.000. Nếu chỉ xem kết quả rồi thoát, E vẫn 3.200.000. Sau xác nhận ghi mua, E mới thành 4.100.000 và review chuyển “đã ghi”, không trừ P lần nữa.

## 5. Kiến trúc và contract cần thay sau khi duyệt

Không ép UX mới qua `SimulateRequest` cũ bằng cách tự điền số dư=0, reserve=0, ngày trả/phí=0 hay dựng lịch lương giả. DTO cũ yêu cầu dữ liệu phục vụ mô phỏng theo ngày, không phù hợp bảng ngân sách tháng. Đổi contract theo quy trình B, không vá type API song song phía client.

| Khái niệm / interface đề xuất, chưa tồn tại | Nội dung tối thiểu / ranh giới |
| --- | --- |
| Giao dịch sổ thu/chi | id, direction, amount_vnd > 0, occurred_on, category_id, note tùy chọn; transaction_revision; liên kết review nguồn nếu đã ghi từ Cân mua |
| Ngân sách tháng | month `YYYY-MM`, total_limit_vnd nullable, các category limit tùy chọn; budget_revision. 0 là hạn mức có chủ ý, null là chưa đặt |
| Phạm vi sổ tháng | coverage unknown/partial/user_confirmed_complete, ngày bắt đầu ghi; luôn đi cùng summary/check, không suy coverage từ số lượng entry |
| Purchase review | review_id, giá/tên đã xác nhận, danh mục hoặc chưa chọn, context nhu cầu; trạng thái draft/calculated/stale/recorded/dismissed |
| `POST /api/v1/budget-summary` — planned | DTO canonical nhận tháng + snapshot ledger đã lọc field cần thiết; trả I/E/net, daily/category totals, remaining budget. Không lưu server, không cần Gemini |
| `POST /api/v1/purchase-check` — planned | DTO canonical nhận confirmed product, month, budget + ledger projection, needs context nếu có; trả facts before/after, missing data, trạng thái ngân sách và advice template. Giá không xác nhận không được tính |

Hai endpoint là đề xuất additive trên prefix đang có; B chốt tên/file/operation_id qua DTO + route sau khi duyệt. Không tự đổi prefix, literal `contract_version` hay gắn nhãn API v0.2 chỉ vì revision tài liệu thay đổi. `GET health`, `/analyze`, `/simulate` hiện có giữ tương thích; `/what-if` không nằm trên đường quan trọng mới.

Browser giữ ledger + budgets trong một repository state có version, CRUD cục bộ. Backend stateless tổng hợp số bằng hàm dùng chung trong `services/finance_engine.py`; route summary và check gọi cùng logic tính E để không lệch. Chỉ gửi amount/direction/date/category và revision cần thiết, không gửi note cá nhân cho provider. UI không viết bản engine số học thứ hai. Khi mất backend, vẫn cho ghi sổ trong memory/lưu đã được phép; phần report/check báo chưa tính được hoặc kết quả cũ rõ ràng, không trả fixture. Không hứa có đầy đủ offline report ở P0.

Backend validate toàn bộ snapshot, ID trùng và input limits có lỗi rõ ràng; đặt giới hạn ledger theo tháng minh bạch, không âm thầm cắt bớt rồi cho kết quả thấp hơn thực tế. Không bê cap 20 flows của engine cũ thành giới hạn số giao dịch tháng mới. Chốt giới hạn trong DTO/test khi triển khai, không thêm input người dùng chỉ để khai cấu hình kỹ thuật.

## 6. Dữ liệu, persistence, chuyển đổi và an toàn

- Giữ backend không DB, không đăng nhập, không liên kết ngân hàng; không tự thêm Neon, auth, queue hay dịch vụ trả phí. Một currency VND, một sổ trên thiết bị là đủ P0.
- Reuse `getSafeStorage`/sanitization và opt-in. Envelope sổ mới có schema version; không ghi đè `can_mua_saved_profile_v1`. Cơ chế ghi ledger entry + đánh dấu review recorded phải atomic trong cùng envelope hoặc có kiểm tra idempotent khi phục hồi; double click/reload không được ghi đôi.
- Chỉ lưu bền sau khi người dùng đồng ý “Lưu sổ trên thiết bị này”, mặc định off. Từ chối vẫn dùng phiên memory và thấy rõ reload sẽ mất. Có nút xóa sổ riêng; không gọi `localStorage.clear()`, không xóa dữ liệu ứng dụng khác. Xóa dữ liệu người dùng cần xác nhận.
- Không đưa thu/chi tương lai trong Step3Draft cũ thành giao dịch đã phát sinh. Không suy budget từ initial_balance hoặc reserve cũ. Nếu import, trình bày giá trị đề xuất cho người dùng duyệt; giữ bản cũ, migration fail không làm mất dữ liệu, import lại không ghi đôi. Không bắt migration làm điều kiện sử dụng app mới.
- Chỉ confirmed/saved entries mới nằm trong sổ; draft/purchase review không tính vào E. Đổi giá, danh mục, tháng, budget hoặc thêm/sửa/xóa giao dịch phải làm check/report cũ stale, kể cả dữ liệu đổi ở tab khác. Revision snapshot là bộ ledger + budget + product/needs, không chỉ input text.
- Không lưu ảnh/base64/key; không đưa ghi chú thu/chi hoặc raw snapshot tài chính vào log/Gemini khi không cần. Dữ liệu sổ lưu local không được quảng cáo là đã mã hóa hay có backup cloud. Báo rõ dữ liệu không tự đồng bộ.

## 7. Giữ, thay, hoãn

| Giữ / tái sử dụng | Thay luồng mặc định | Hoãn P1 / không mở rộng P0 |
| --- | --- | --- |
| React/Vite/TS/Tailwind/Recharts, FastAPI/Pydantic, branding/tokens | App shell wizard → 5 mục đơn giản | Mô phỏng ngày/so sánh trả sau, trả góp nhiều gói |
| GeminiAnalyzer, nguồn/giá nháp, ConfirmedProduct | Step3Finance → dữ liệu sổ + một ngân sách tháng | Ngày nhận lương, thu/chi lặp, debt calendar nâng cao |
| Engine integer và regression cũ | Step4Report năm plan → budget impact + gợi ý | Cash balance nhiều tài khoản, đồng bộ, auth, ngân hàng |
| money/date helpers, validation, stale/abort, error envelope, logs, opt-in | Storage hồ sơ → ledger/budget versioned + migration có duyệt | AI what-if tự do, notification, RAG, eval platform lớn |
| Mock/live boundary, generated contracts, tests | Demo/acceptance/smoke theo P0 mới | Chart năm, export phức tạp, quảng cáo theo ảnh mẫu |

Không xóa engine cũ/fixtures/tests khi chưa xác minh phần nào còn được API public dùng. Bảng năm plan không còn là acceptance gate UX mới, nhưng arithmetic regression của service cũ vẫn cần pass nếu service còn tồn tại.

## 8. Kế hoạch bàn giao và gate

| Thứ tự | Owner | Kết quả phải review được |
| --- | --- | --- |
| 0 — bây giờ | Tài liệu A/B | Đặc tả và master prompt `DRAFT`; code/contract/fixtures giữ nguyên; người dùng duyệt định hướng |
| 1 — sau duyệt | A + B | Đọc lại working tree; chốt DTO/projection local state, revision, migration và một ví dụ số học; cập nhật generated types đúng script |
| 2 | B | Lát cắt thật: ngân sách 5 triệu + chi 3,2 triệu + món 0,9 triệu → result/template; không key, không mock; numeric tests có expected tính tay |
| 3 | A | Thu/chi + ngân sách + màn Cân mua dùng lát cắt; thêm/sửa/xóa giao dịch làm result stale; explicit ghi mua một lần |
| 4 | A/B | Lịch, báo cáo tháng, category budget, trạng thái thiếu dữ liệu; tích hợp lại Gemini extraction đang có, fallback nhập tay rõ ràng |
| 5 | A/B | Migration/opt-in/reload/two tabs, mobile/accessibility, regression cũ, fixture validation/contract drift, build và smoke thật |
| 6 | Nhóm | Người dùng review; sau đó mới bàn giao release/demo. Không tự deploy/commit/push vì tài liệu này |

### Acceptance chủ đạo đề xuất

1. Người mới lưu một khoản chi chỉ bằng tiền + danh mục; ngày hôm nay tự có, ghi chú tùy chọn. Không xuất hiện form hồ sơ tài chính/credit.
2. Người đã có sổ và ngân sách cân một món mới mà không khai lại thu nhập/lịch lương/nợ. Nhập tay vẫn có kết quả thật khi không có key.
3. Tháng chưa đặt ngân sách vẫn ghi sổ/báo cáo; Cân mua nói thiếu ngân sách, không coi null=0 và không kết luận chắc chắn đủ tiền.
4. Ví dụ số học ở mục 4 khớp, bằng 0 khác âm 1 đồng; tổng/danh mục không trộn; thu nhập không bị cộng vào hạn mức tự động.
5. Xem/để sau/nháp không tạo chi. Bấm ghi mua, double click và reload đều không ghi đôi hoặc trừ hai lần.
6. Lịch và báo cáo cùng snapshot ledger/tháng, sửa/xóa/đổi tháng làm số liệu đổi đúng; dữ liệu mock không bị gọi là mới phát sinh.
7. Số dư thực có/khả năng trả nợ không được suy từ chênh lệch thu–chi hay ngân sách; gợi ý có điều kiện và có bước tiếp theo.
8. Không phá API/engine/test cũ, không sửa generated tay; chế độ live không fallback fixture; log/storage không chứa key/ảnh.
9. Browser QA mobile là việc phải chạy sau triển khai, không đánh dấu pass bằng cách đọc tài liệu hay API smoke.
10. Sổ mới/rỗng/ghi giữa tháng được báo coverage thiếu, không suy chi cả tháng bằng 0; vẫn dùng được app mà không bị buộc nhập lại lịch sử.

Đặc tả/diff tài liệu là đầu ra của lượt hiện tại. Tất cả acceptance mới, các endpoint/module mới và trải nghiệm P0 đều **NOT_IMPLEMENTED / NOT_RUN**, chờ người dùng duyệt rồi triển khai.
