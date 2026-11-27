# User Stories & Acceptance Criteria — Cân Mua

- **Owner:** Developer A (nhận đề xuất sửa đổi nghiệp vụ từ Developer B qua PR/patch)
- **Cập nhật lần cuối:** 2026-11-27
- **Liên kết liên quan:** [docs/00-scope.md](00-scope.md) · [docs/07-team-plan.md](07-team-plan.md) · [docs/09-quality-plan.md](09-quality-plan.md) · [docs/traceability.json](traceability.json)

## Quy chuẩn Definition of Ready / Done

- **Definition of Ready (DoR):** Story có DTO trong `contracts/openapi.json`, fixture mẫu đã validate, owner & dependency rõ ràng.
- **Definition of Done (DoD):** Hành vi chạy thật (không tính mock là live), kiểm tra tương ứng đã thực thi và pass sau lần sửa cuối, trạng thái trong [docs/traceability.json](traceability.json) và [docs/14-verification.md](14-verification.md) được cập nhật.

## Danh sách User Stories (Must & Should)

### US-01 — Nhập sản phẩm mới bằng ảnh chụp hoặc văn bản (`Must`)
- **Actor:** Người mua cân nhắc chốt đơn
- **Giá trị:** Gửi mô tả hoặc tối đa 3 ảnh chụp màn hình sản phẩm mới để hệ thống phân tích thay vì chỉ thử trên dữ liệu mẫu.
- **Owner & Tasks:** Cross-stack — A (`T-02`: 4h dùng chung cho form nhập/xác nhận/hồ sơ), B (`T-04`: 4h cho AI live adapter).
- **Given / When / Then:**
  - *Given* người dùng mở trang chính ở chế độ live và dán text sản phẩm (<= 20.000 ký tự) hoặc chọn 1–3 ảnh JPEG/PNG/WebP (mỗi ảnh <= 2 MiB decoded).
  - *When* bấm **Phân tích sản phẩm**.
  - *Then* hệ thống gọi `POST /api/v1/analyze` và trả về `AnalysisResult` có `sources`, `extracted_product`, `evidence_items`, `needs_assessment` và tối đa 3 `follow_up_questions`.
- **Missing / Failure path:** Nếu người dùng chỉ nhập `reference_url` mà thiếu text và ảnh, API trả `422 VALIDATION_ERROR` kèm thông báo hướng dẫn dán mô tả hoặc tải ảnh; giao diện nói rõ chưa tự đọc link trong bản đầu.
- **Fixture & Verification:** [scenario_ready_within_reserve.json](../fixtures/api/scenario_ready_within_reserve.json), [scenario_validation_error.json](../fixtures/api/scenario_validation_error.json) · Test M0 `test_analyze_rejects_url_only_and_oversized_image` (`verified`), test MVP live (`planned`).

### US-02 — Xác nhận và chỉnh sửa thông tin sản phẩm AI trích xuất (`Must`)
- **Actor:** Người mua
- **Giá trị:** Kiểm soát giá thực trả (đã gồm ship/giảm giá) và tên/biến thể trước khi tính tiền, không để AI tự suy diễn sai ảnh hưởng đến con số dòng tiền.
- **Owner & Tasks:** A (`T-02`).
- **Given / When / Then:**
  - *Given* đã có `AnalysisResult.extracted_product`.
  - *When* người dùng sửa `confirmed_price_vnd`, biến thể và đánh dấu xác nhận giá (`is_price_confirmed = true`).
  - *Then* `ConfirmedProduct` được lưu tách riêng với `provenance = "user_confirmed"`, giữ nguyên ngay cả khi có response AI đến muộn.
- **Missing / Failure path:** Khi `extracted_product.estimated_total_price_vnd` là `null` ([scenario_missing_price_variant.json](../fixtures/api/scenario_missing_price_variant.json)) hoặc người dùng chưa xác nhận giá, nút mô phỏng bị khóa và nếu gửi `/simulate` với `is_price_confirmed=false` API trả `422`.
- **Fixture & Verification:** [scenario_missing_price_variant.json](../fixtures/api/scenario_missing_price_variant.json), `EC-05` trong [edge_cases.json](../fixtures/finance/edge_cases.json) · Test `planned`.

### US-03 — Tự nhập và chỉnh sửa hồ sơ tài chính (`Must`)
- **Actor:** Người mua
- **Giá trị:** Phản ánh trung thực số dư đầu ngày `as_of_date`, ngày nhận thu nhập, chi phí định kỳ/một lần, nghĩa vụ nợ cũ tách riêng và ngưỡng dự phòng cá nhân.
- **Owner & Tasks:** A (`T-02`), B (`T-03`: validate giới hạn flow/event).
- **Given / When / Then:**
  - *Given* người dùng mở khu vực hồ sơ tài chính.
  - *When* nhập số dư đầu kỳ, ngưỡng dự phòng, dòng thu/chi định kỳ (<= 20) và khoản chi một lần / nợ cũ (<= 200).
  - *Then* toàn bộ được đóng gói thành `FinancialProfile` hợp lệ (tiền nguyên VND, ngày `YYYY-MM-DD`).
- **Missing / Failure path:** Nếu người dùng nhập ngày mua `< as_of_date` hoặc vượt giới hạn số flow, UI chặn hoặc API trả `422 VALIDATION_ERROR` với `field_errors` rõ ràng.
- **Fixture & Verification:** [golden_case.json](../fixtures/finance/golden_case.json), `EC-12` trong [edge_cases.json](../fixtures/finance/edge_cases.json) · Test `planned`.

### US-04 — Phân tách nhu cầu, bằng chứng có `source_id` và thông tin thiếu (`Must`)
- **Actor:** Người mua
- **Giá trị:** Đánh giá công bằng dựa trên chứng cứ thực tế và tối đa 3 câu hỏi nhu cầu có tác dụng đổi đánh giá, không bị đánh lừa bởi một điểm số mơ hồ.
- **Owner & Tasks:** A (`T-05`: 4h), B (`T-04`).
- **Given / When / Then:**
  - *Given* người dùng trả lời câu hỏi nhu cầu trong `needs_context` và gửi phân tích.
  - *When* nhận `AnalysisResult`.
  - *Then* UI hiển thị 3 phần tách biệt: Nhu cầu, Bằng chứng (mỗi claim dẫn tới `source_id` thật và `provenance`), và Thông tin còn thiếu; không hiển thị điểm đáng mua hay xác suất lừa đảo.
- **Missing / Failure path:** Khi thiếu đánh giá người mua ([scenario_missing_reviews.json](../fixtures/api/scenario_missing_reviews.json)), hệ thống ghi nhận `provenance = "missing"` và cảnh báo chưa đủ dữ liệu về chất lượng/uy tín shop.
- **Fixture & Verification:** [scenario_missing_reviews.json](../fixtures/api/scenario_missing_reviews.json) · Test `planned`.

### US-05 — Mô phỏng và so sánh 5 phương án thanh toán (`Must`)
- **Actor:** Người mua
- **Giá trị:** Nhìn thấy ngay phương án nào giữ được ngưỡng dự phòng, phương án nào chạm ngưỡng hoặc âm tiền trước ngày lương và phải trả thêm bao nhiêu phí.
- **Owner & Tasks:** B (`T-03`: 5h engine), A (`T-05`: bảng & biểu đồ Recharts).
- **Given / When / Then:**
  - *Given* `ConfirmedProduct` đã xác nhận giá, `FinancialProfile` và `PaymentTerms` hợp lệ.
  - *When* gọi `POST /api/v1/simulate`.
  - *Then* nhận `SimulationResult` với đủ 5 phương án trên cùng `[simulation_start_date, simulation_end_date]`, bảng số liệu và biểu đồ dòng tiền theo tháng có đường ngưỡng dự phòng.
- **Missing / Failure path:** Khi toàn bộ phương án mua kéo số dư dưới dự phòng ([scenario_below_reserve.json](../fixtures/api/scenario_below_reserve.json)), bảng và biểu đồ cảnh báo rõ ngày chạm ngưỡng (`first_breach_date`) và ngày âm tiền (`first_negative_date`).
- **Fixture & Verification:** [scenario_ready_within_reserve.json](../fixtures/api/scenario_ready_within_reserve.json), [golden_case.json](../fixtures/finance/golden_case.json) · Test engine golden + edge cases `planned` (`T-03`).

### US-06 — Xử lý thiếu phí / điều khoản không hỗ trợ (`Must`)
- **Actor:** Người mua
- **Giá trị:** Không bị nhầm lẫn giữa "chưa biết phí" và "miễn phí 0 đồng", cũng không bị mất báo cáo các phương án khác nếu chỉ một gói thiếu phí.
- **Owner & Tasks:** B (`T-03`), A (`T-05`).
- **Given / When / Then:**
  - *Given* gói `pay_later_1` có `total_fee_vnd = null` còn `installments_3` có `total_fee_vnd = 0`.
  - *When* chạy mô phỏng.
  - *Then* `pay_later_1` trả `status = "incomplete_terms"` kèm `missing_fields`, trong khi `no_purchase`, `cash_now` và `installments_3` vẫn hiển thị kết quả đầy đủ.
- **Missing / Failure path:** Nếu gói dùng công thức lãi dư nợ giảm dần (`fee_collection_mode = "unsupported"`), trả `unsupported_terms` và chỉ cho chạy kịch bản giả định nếu người dùng chủ động bật nhãn `is_assumed_terms`.
- **Fixture & Verification:** [scenario_incomplete_terms_missing_fee.json](../fixtures/api/scenario_incomplete_terms_missing_fee.json), `EC-02`, `EC-03`, `EC-14` · Test `planned`.

### US-07 — What-if thủ công và chống hiển thị kết quả cũ (`Must`)
- **Actor:** Người mua
- **Giá trị:** Thử thay đổi thu nhập, thêm khoản chi hoặc sửa giá để kiểm tra độ an toàn trước quyết định, mà không đọc nhầm số liệu cũ.
- **Owner & Tasks:** A (`T-07`: 3h).
- **Given / When / Then:**
  - *Given* đang hiển thị `SimulationResult` của `input_revision = 2`.
  - *When* người dùng sửa giá hoặc thêm chi phí dự kiến (`input_revision` tăng lên 3).
  - *Then* giao diện lập tức đánh dấu kết quả cũ là `stale` (đã cũ, cần tính lại) và khi bấm Tính lại sẽ gọi `/simulate` giữ nguyên baseline trước đó nếu hủy hoặc hoàn tác.
- **Missing / Failure path:** Nếu người dùng bấm Tính lại liên tiếp, `AbortController` hủy request trước và chỉ nhận response khớp `input_revision` mới nhất.
- **Fixture & Verification:** `EC-13` · Test frontend integration `planned` (`T-07`).

### US-08 — Phiên độc lập, lưu tùy chọn trong trình duyệt và Reset (`Must`)
- **Actor:** Người mua dùng chung trình duyệt hoặc quay lại lần sau
- **Giá trị:** Dữ liệu giữa hai người dùng khác trình duyệt hoàn toàn tách biệt; người dùng chủ động quyết định có lưu hồ sơ trên máy mình hay xóa sạch.
- **Owner & Tasks:** A (`T-07`), B (`T-06`: xác nhận backend stateless).
- **Given / When / Then:**
  - *Given* người dùng mở tùy chọn "Lưu hồ sơ trên trình duyệt này".
  - *When* tải lại trang hoặc bấm "Xóa dữ liệu đã lưu / Đặt lại".
  - *Then* hồ sơ số học (`FinancialProfile`) được khôi phục khi bật lưu (tuyệt đối không lưu ảnh base64 hay API key) và bị xóa sạch khi bấm Reset.
- **Missing / Failure path:** Backend không giữ state giữa hai request nên hai người dùng mở cùng lúc không bao giờ thấy dữ liệu của nhau.
- **Fixture & Verification:** Unit & E2E check `planned` (`T-07`, `T-09`).

### US-09 — Xử lý lỗi, timeout, thiếu cấu hình AI và nhãn Mock/Live (`Must`)
- **Actor:** Người mua & Developer
- **Giá trị:** Khi server thiếu key, quá tải hoặc AI timeout, hệ thống báo lỗi rõ ràng kèm nút Thử lại thay vì âm thầm hiển thị dữ liệu giả.
- **Owner & Tasks:** B (`T-04`, `T-06`), A (`T-07`).
- **Given / When / Then:**
  - *Given* `POST /api/v1/analyze` gặp lỗi `503 PROVIDER_NOT_CONFIGURED`, `504 PROVIDER_TIMEOUT` hoặc `429 RATE_LIMITED`.
  - *When* frontend nhận `ApiError`.
  - *Then* hiển thị thông báo tiếng Việt, `request_id`, và chỉ bật nút Thử lại khi `retryable = true`; không fallback sang mock fixtures.
- **Missing / Failure path:** Ở chế độ `pnpm dev:mock`, thanh `DỮ LIỆU MẪU PHÁT TRIỂN` luôn hiển thị; bản build production cấm hoàn toàn `VITE_API_MODE=mock`.
- **Fixture & Verification:** [scenario_provider_unavailable.json](../fixtures/api/scenario_provider_unavailable.json), [scenario_provider_timeout.json](../fixtures/api/scenario_provider_timeout.json) · M0 test `apiMode.test.tsx` (`verified`), MVP error tests (`planned`).

### US-10 — Triển khai bản web trực tuyến single-origin trên container (`Must`)
- **Actor:** Ban giám khảo / Người dùng thử nghiệm trực tuyến
- **Giá trị:** Truy cập một URL duy nhất, chạy AI thật và mô phỏng thật với đầu vào mới ngoài fixtures.
- **Owner & Tasks:** B (`T-08`: 3h), A & B (`T-09`, `T-11`).
- **Given / When / Then:**
  - *Given* image build từ [Dockerfile](../Dockerfile) với `GEMINI_API_KEY` và `AI_MODEL` cấu hình tại runtime.
  - *When* mở `/` và kiểm tra `/api/v1/health`, `/api/khong-ton-tai`, và chạy trọn luồng nhập -> xác nhận -> simulate với sản phẩm mới.
  - *Then* `/api/v1/health` báo `stage="mvp"`, `ai_status="ready"`, `/api/khong-ton-tai` trả JSON 404 `NOT_FOUND`, và luồng live hoàn tất không dùng mock.
- **Missing / Failure path:** Nếu thiếu `GEMINI_API_KEY` khi deploy, `/api/v1/health` vẫn trả 200 với `ai_status="not_configured"`, `/simulate` vẫn hoạt động, còn `/analyze` trả `503 PROVIDER_NOT_CONFIGURED`.
- **Fixture & Verification:** [docs/11-deployment-runbook.md](11-deployment-runbook.md) · `smoke.py` M0 (`verified`), live hosting smoke (`planned` / `blocked` chưa có hosting).

### US-11 — Hoàn thiện bộ hồ sơ nộp bài từ bản live (`Must`)
- **Actor:** Đội thi (Developer A chủ trì, B kiểm chứng kỹ thuật)
- **Giá trị:** Đủ 4 thành phần nộp hợp lệ (Web live, HDSD PDF 1 trang A4, Slide <= 10 trang, Video <= 3 phút + Source ZIP sạch) phản ánh đúng tính năng thật.
- **Owner & Tasks:** A (`T-10`: 3h, `T-11`: 1h), B (`T-11`: 1h).
- **Given / When / Then:**
  - *Given* bản web production live đã qua QA (`T-09`) và chạy 3 kịch bản demo trên đầu vào thật.
  - *When* hoàn thiện tài liệu theo outline trong [docs/12-demo-submission.md](12-demo-submission.md) và chạy `python scripts/package_source.py`.
  - *Then* source ZIP không chứa `.env`, `.venv`, `node_modules`, và mọi số liệu/ảnh chụp trong PDF/slide/video khớp bản live.
- **Missing / Failure path:** Nếu thiếu bằng chứng live, không được tạo screenshot giả; phải dời hạng mục Should sang sau để hoàn thiện hồ sơ nộp trước.
- **Fixture & Verification:** [docs/12-demo-submission.md](12-demo-submission.md), `scripts/package_source.py` (`verified` script).

### US-12 — What-if bằng tiếng Việt cho trường hợp hẹp (`Should`, Ngày 4)
- **Actor:** Người mua
- **Giá trị:** Hỏi nhanh bằng tiếng Việt ("Nếu tháng sau chi sửa xe 2.000.000 ngày 15/02 thì sao?"), xem trước bản thay đổi và xác nhận trước khi tính lại.
- **Owner & Tasks:** B & A (`T-D4-02`: tối đa 4h tổng cộng, chỉ làm sau khi Must & hồ sơ nộp xong).
- **Given / When / Then:**
  - *Given* toàn bộ Must và hồ sơ nộp đã hoàn tất trong ngày 1–3 hoặc phần ổn định ngày 4.
  - *When* gửi câu hỏi tiếng Việt đủ số tiền và ngày tới `POST /api/v1/what-if`.
  - *Then* backend trả `ScenarioPatch` thuộc whitelist với `requires_user_confirmation = true`; người dùng bấm Xác nhận mới áp dụng lên bản sao cục bộ và gọi `/simulate`.
- **Missing / Failure path:** Nếu câu hỏi thiếu số tiền hoặc ngày ([scenario_what_if_clarification.json](../fixtures/api/scenario_what_if_clarification.json)), API trả `status = "needs_more_data"` và `clarification_question`.
- **Fixture & Verification:** [scenario_what_if_clarification.json](../fixtures/api/scenario_what_if_clarification.json) · Test `planned` (`T-D4-02`).
