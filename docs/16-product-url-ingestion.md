# Thu thập sản phẩm từ URL — Triển khai và giới hạn

Ngày 2026-12-01. Phạm vi: additive P0 acquisition trước AI, giữ nguyên engine ngân sách.
**Code/offline đã tích hợp; P0 live acquisition chưa hoàn tất vì gate mạng bị BLOCKED.**

## 1. Khảo sát và tích hợp

Đã đọc toàn bộ 356 dòng `CAN_MUA_PRODUCT_URL_INGESTION_MASTER_PROMPT.txt` đính kèm. Yêu cầu này mở rộng quy tắc URL chỉ tham chiếu của phiên bản trước; không chỉnh AGENTS.md hoặc biến backend thành proxy URL tùy ý. Working tree đã có nhiều thay đổi P0 chưa commit; không reset/khôi phục stash hay thay engine bằng bản thử cũ.

| Layer | File/symbol thực tế | Thay đổi |
| --- | --- | --- |
| Form hiện tại | `apps/web/src/features/budget/PurchaseCheckTab.tsx` | Thêm `ProductUrlCapture`, bỏ ô URL tham chiếu trùng ở panel AI |
| Acquisition UI | `features/budget/ProductUrlCapture.tsx` | URL, pending/cancel, nguồn/thời điểm/status, nháp tên/ảnh/giá/variant, hướng tiếp tục text/ảnh |
| State và xác nhận | `features/budget/useCanMuaApp.ts`: `updatePurchaseDraft`, `updateAiInputAndInvalidate`, `submitAnalyzeForPurchase`, `submitPurchaseCheck` | Đổi dữ liệu nguồn bỏ xác nhận; response URL cũ bị bỏ; AI enrichment giữ giá/tên/variant đã xác nhận |
| Client | `apps/web/src/api/types.ts`, `liveClient.ts`, `mockClient.ts` | Method `acquireProductUrl` lấy type generated; mock từ chối rõ thay vì fixture fallback |
| Canonical DTO | `apps/api/app/schemas/ingestion.py`: `ProductUrlRequest`, `ProductUrlResult`, `AcquiredImage`, `ProductUrlVariant` | Metadata, price kind, evidence, partial/error và `analysis_input: ProductInput`; giá luôn chưa xác nhận |
| API | `routes/product_url.py::acquire_product_url`, `main.py` | `POST /api/v1/product-url`, guard/rate limit hiện có, semaphore acquisition 2, deadline request |
| Acquisition | `services/product_url.py`: `safe_url`, `public_addresses`, `fetch_public`, `normalize_page`, `acquire_product` | Một adapter JSON-LD công khai, hostname chính xác, DNS public + pinned dial, redirect thủ công |
| AI sẵn có | `services/ai_adapter.py`: `build_sources`, `build_prompt_text`, `GeminiAnalyzer` | Nhận text/ảnh bytes đã lấy qua `ProductInput` cũ; không provider client mới. Thông báo URL được làm rõ cho AI layer |
| Confirmation → engine | `ConfirmedProduct`, `/purchase-check`, `finance_engine.py::evaluate_purchase_check` | Không đổi logic tiền hoặc tự xác nhận. `/simulate` cũng giữ contract cũ |
| Settings | `config.py::Settings`, `.env.example` | Sáu giới hạn URL có bounds, không thêm secret |
| Tooling | `export_contracts.py`, `check_contracts.py`, `validate_fixtures.py` | Dùng API venv hiện có khi sẵn; tránh lỗi TEMP có ký tự `#` của Windows; regenerate thật, không sửa generated tay |

## 2. Capability theo nguồn

| Nguồn | Cách lấy | Trạng thái thực | Fields / giới hạn |
| --- | --- | --- | --- |
| `nhanam.vn`, `www.nhanam.vn` | HTTPS HTML, Product/Offer/ProductGroup JSON-LD | **Parser VERIFIED offline, live UNVERIFIED/BLOCKED** | Tên, mô tả, sku, size/color nếu có, giá raw/currency/VND, options variant, image candidates, evidence. Chưa có live page thành công |
| `bizweb.dktcdn.net` | Ảnh từ đúng Product.image | Policy + mapping có test; download/decode live chưa verified | Tối đa 3 ảnh. Không lấy logo/ảnh từ trang gợi ý, không tải mọi URL trong HTML |
| Shopee/Tiki và mọi host khác | Không adapter ở phiên bản này | `unsupported` trước kết nối | Có đường tiếp tục bằng ảnh/text. Không tuyên bố bị Shopee chặn khi chưa thực sự gọi; không có API/query/credential integration đã xác minh |
| Browser/managed provider | Không triển khai | NOT_IMPLEMENTED | Không tự thêm tài khoản, cookie, CAPTCHA solver hoặc đổi provider |

URL thử có thật, tìm được từ trang sản phẩm công khai: `https://nhanam.vn/nha-gia-kim-sach-in-an-ban-dac-biet-20-nam`.
Thử hai lần DNS trên cùng một URL (probe thăm dò và CLI sau triển khai), cả hai đều lỗi DNS. **0 HTTP response thành công, 0 trường sản phẩm lấy live, 0 ảnh tải live, 0 lần gọi Gemini**. Không dùng HTML fixture làm bằng chứng Nhã Nam live hoạt động. Môi trường có mạng khác hoặc IP deploy khác vẫn cần kiểm chứng lại.

Không có API Shopee chính thức được tích hợp trong source; không suy có/thiếu quyền từ việc chưa có client. Không tạo private endpoint hoặc tự đoán chữ ký/API fields.

## 3. Dữ liệu và bảo vệ ranh giới

- `ready_for_confirmation` chỉ nghĩa là đã có nháp để người dùng kiểm, không phải giá đã xác nhận hay AI đã phân tích. `partial` có thể có text dùng được nhưng thiếu giá/ảnh/variant.
- `unsupported` / `blocked` / `not_found` / `error` giữ lý do khác nhau. HTTP 200 challenge/login không thành success. Không trả title trang làm tên sản phẩm nếu thiếu Product data.
- JSON-LD object/array/@graph/mainEntity có parser; nhiều Product chỉ chọn identity đúng URL. Ambiguous không trộn dữ liệu sản phẩm gợi ý. ProductGroup/đa offers không tự chọn mức thấp nhất. Biến thể hiển thị để người dùng nhập/chọn xác nhận; không tự chọn một SKU từ danh sách.
- Giá `Offer.price` là giá niêm yết/offer, không tổng thanh toán. Chỉ normalize thành VND khi currency rõ `VND` và Decimal là integer trong safe range; currency thiếu/USD không đoán/tự đổi tiền. AggregateOffer là range, giá cọc/giá mỗi tháng không làm giá mua. Không lấy reviews/seller/rating trong adapter này và không kết luận uy tín.
- `analysis_input` chỉ chứa facts đã thu + URL nguồn + thời điểm và ảnh hợp lệ, không expected/financial profile. Nó đi qua cùng `ProductInput`/untrusted-data prompt hiện có. `/analyze` vẫn từ chối URL-only; acquisition phải qua `/product-url`.
- Images phân biệt discovered/downloaded/unavailable. URL ảnh không đồng nghĩa bytes/model đã xem. Ảnh chỉ có trong `analysis_input.images` sau khi giải mã; metadata `images_sent_to_model=0` của acquisition không bị giả nâng lên. Người dùng chủ động gọi AI sau đó, không đồng nhất việc prefill với AI success.
- Kiểm giải mã thật dùng Pillow nếu runtime có: MIME ↔ format, verify/load, tối thiểu 100px mỗi chiều, tối đa 20 triệu pixels, tối đa 2 MiB/ảnh. **Pillow chưa có trong API venv hiện tại**; default fail closed `IMAGE_DECODER_UNAVAILABLE`, giữ partial/text. Test mapping có stub decoder được ghi rõ, không chứng minh decode thật. Không cài package hệ thống, không sửa lockfile bằng tay.
- URL chỉ HTTPS, không userinfo/port lạ/backslash/control characters, exact hostname allowlist. Query/fragment không dùng cho identity adapter này nên bị loại, không truyền token/session đến nguồn hoặc log. Không trả raw HTML tới UI.
- DNS kiểm IPv4/IPv6 public; kết nối numeric IP đã kiểm, giữ hostname gốc cho Host/SNI/cert validation, không lookup lại khi dial. Mỗi redirect và ảnh áp dụng cùng policy. Không disable TLS, không dùng proxy môi trường/cookie/auth hoặc browser subrequest.
- Deadline 25s, fetch timeout 8s, 3 redirect/asset, stream cap HTML 2 MiB, 3 ảnh; không tin Content-Length. Yêu cầu identity encoding, từ chối compressed response thay vì giải nén không giới hạn. Không retry tự động/cache. Chỉ metadata tối thiểu trong probe, không base64/log profile.
- DNS OS và image decoding chạy trong worker thread; hủy HTTP/UI không cưỡng bức dừng thread ngay. Worker kiểm deadline trước connect/read/tải kế tiếp; OS DNS có thể trả muộn. Cần kiểm egress/DNS và cancellation/resource behavior trên deployment trước khi quảng cáo bảo đảm SSRF đầy đủ cho mọi nguồn. Không có browser adapter công khai.

## 4. Lệnh có thật

Chạy từ repository root:

```powershell
python scripts/export_contracts.py
python scripts/check_contracts.py
python scripts/validate_fixtures.py
pnpm typecheck
pnpm --filter @can-mua/web test
pnpm build
python scripts/probe_product_url.py https://nhanam.vn/nha-gia-kim-sach-in-an-ban-dac-biet-20-nam
```

Probe một URL đã chạy, trả JSON metadata `status=error`, `reason=DNS_UNAVAILABLE`, `http_status=null`. Exit logic CLI 2 khi không có nháp sản phẩm usable; PowerShell host có thể map native nonzero thành process 1, kiểm `$LASTEXITCODE` để biết child code. Process probe có hard timeout 30s, không xuất base64.

Backend test subset đã chạy (API venv hiện có, không cần uv cache/network):

```powershell
Set-Location apps/api
.\.venv\Scripts\python.exe -m pytest -q tests/test_product_url.py tests/test_contracts.py tests/test_fixtures.py tests/test_finance_engine.py tests/test_budget_ledger.py -k "not ec05 and not ec12 and not simulate_route and not golden_slice and not null_vs_zero and not validation_rejects"
```

Để thử UI ở môi trường cho phép socket (lệnh server/browser chưa xác minh trong lượt này):

```powershell
uv run --directory apps/api uvicorn app.main:app --host 127.0.0.1 --port 8000 --no-access-log
pnpm dev:web
```

Mở `http://127.0.0.1:5173`, vào **Cân mua**, dán link → Lấy thông tin → kiểm nháp → chọn/nhập variant và tổng giá thực trả → tích xác nhận. Có thể mở phần AI để đọc text/ảnh trước hoặc sau xác nhận; AI enrichment không ghi đè fields người dùng đã xác nhận. Sau đó dùng Kiểm tra Cân mua để gọi engine hiện có. Đổi link hủy kết quả URL cũ, bỏ xác nhận và làm kết quả phụ thuộc stale, không xóa ledger/budget. Lỗi nguồn: ảnh/text/manual vẫn độc lập. `pnpm dev:mock` cố ý không giả acquisition thành công.

Để bật decode ảnh thật sau khi có quyền/mạng: dùng `uv add --directory apps/api Pillow` rồi review pyproject/uv.lock và chạy lại decode/limits/live tests. **Lệnh cài này chưa chạy ở lượt hiện tại**; không gọi image gate đã pass chỉ từ import Pillow. Không cần key để acquire HTML hoặc check budget; Gemini vẫn theo GEMINI_API_KEY/AI_MODEL của Settings hiện có.

## 5. Kiểm chứng và gate

| Gate | Kết quả ở lượt triển khai |
| --- | --- |
| Parser/policy/mapping offline | 41 tests acquisition (gồm parameterized cases), synthetic fixture, không network |
| Backend subset + contract/schema/finance regression | **67 PASS, 6 deselected**; 6 là HTTP/TestClient cases, không gọi là full suite pass |
| Frontend unit/integration | **32 PASS / 8 test files**; gồm cancel/late response, source failure, confirm giữ nguyên sau AI |
| TS typecheck / production build | PASS; Vite có cảnh báo bundle >500kB, chưa tối ưu chunks trong scope này |
| Contract drift | PASS, OpenAPI và generated TS khớp generator; sửa lỗi tool TEMP path có `#`, không sửa artifact bằng tay |
| Fixtures | PASS: 12 API fixtures, golden và 14 edge case specifications; fixture mới là dữ liệu tổng hợp |
| Live HTTP acquisition | **BLOCKED**: DNS_UNAVAILABLE; thử escalation bị automatic approval review từ chối do sandbox_approval disabled |
| Image live/real decode | **BLOCKED**: không có live bytes, Pillow chưa cài; không nhận vơ decoder stub là decoder thật |
| Gemini xử lý dữ liệu lấy từ nguồn | **NOT_RUN**, 0 provider attempts; chỉ test projection/untrusted prompt và transport mapping |
| HTTP route integration / full suite | **NOT_VERIFIED**: in-process ASGI probe treo rồi dừng, chưa có traceback đủ kết luận nguyên nhân. OpenAPI wiring và direct services đã kiểm; không tự suy lỗi môi trường là nguyên nhân đã chứng minh |
| Browser flow | **NOT_RUN**: browser extension tool không có; CUA native pipe unavailable (os error 2) |
| Deploy | NOT_RUN; chưa commit/push/deploy |

Nhã Nam field coverage: offline có name/description/SKU/list-price-VND/source và image candidate; live mẫu số 1 URL / tử số 0 usable output. Variant range/cọc/giá tháng/currency thiếu/multi-product được kiểm bằng synthetic cases, không phải độ phủ hàng hóa thật. Không có tỷ lệ thành công toàn sàn hoặc accuracy AI đã đo.

## 6. Việc còn lại cụ thể

- **B:** chạy probe và HTTP integration ở CLI/deployment có DNS/egress; ghi status/name/price/image/variant đúng nguồn, không lấy dữ liệu từ web-search cache làm runtime proof. Review/cài Pillow bằng package manager, khóa dependency và chạy ảnh thật MIME/dimensions/pixel/decompression tests. Kiểm source layout/CDN thực trước khi coi adapter production-ready. Bổ sung nguồn/API Shopee chỉ khi có tài liệu/quyền đúng use case, không private API/CAPTCHA bypass.
- **A:** browser QA dán link→preview→confirm→AI/check budget, đổi URL/variant/giá giữa request, mobile ảnh không tràn; kiểm ledger/budget không mất khi lỗi và không persist ảnh. Frontend unit pass không thay bằng chứng browser.
- **Nhóm/người review:** phân biệt 4 gate parser, live fetch, AI thật và browser flow; chưa đóng P0 acquisition khi live/security/integration gate còn BLOCKED/NOT_RUN.

Các vấn đề đã chỉ ra ở lượt review trước chưa được sửa trong workstream acquisition: `already_recorded` còn tin cờ client/review link không đối chiếu tháng và direction; frontend gửi toàn bộ lịch sử có thể chạm cap 2000 entry; `usage_purpose` chưa được engine dùng trong advice. Giữ nguyên engine không có nghĩa các vấn đề đó đã được giải quyết. Cần B/A xử lý riêng với regression tests, không đổi đáp án engine chỉ để demo URL xanh.

Tài liệu chuẩn tham khảo: [Google Product structured data](https://developers.google.com/search/docs/appearance/structured-data/merchant-listing), [OWASP SSRF prevention](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html). Đây là cơ sở thiết kế, không là chứng cứ adapter live đã chạy.

## Kiểm tra bổ sung Shopee và Tiki — 2026-12-01

Sau yêu cầu kiểm tra nhiều nền tảng, đã thử thêm hai URL công khai, mỗi URL một HTTP diagnostic attempt bằng Python trong API venv, timeout 8s, đọc tối đa 64 KiB nếu có response. Đây là diagnostic nguồn cố định, không mở allowlist endpoint acquisition hoặc tạo proxy trong ứng dụng.

| URL / nguồn | Diagnostic runtime | Công cụ đọc web riêng | Kết luận |
| --- | --- | --- | --- |
| [Shopee — Nhà giả kim](https://shopee.vn/S%C3%A1ch-Nh%C3%A0-gi%E1%BA%A3-kim-%28Nh%C3%A3-Nam-HCM%29-i.1718869964.49757154036) | DNS getaddrinfo failed, HTTP status null, ~0,05s | Trả nội dung có tên sản phẩm, giá hiển thị 75.050 VND, giá gạch 95.000 VND và các URL ảnh; nguồn công cụ ghi crawled today | Có nội dung đọc được qua công cụ web, chưa chứng minh backend đọc được |
| [Tiki — Nhà giả kim](https://tiki.vn/product-p272164915.html?spid=272164916) | DNS getaddrinfo failed, HTTP status null, ~0,06s | Trả tên, giá hiển thị 95.000 VND, ảnh và các lựa chọn nhà bán; nguồn công cụ ghi crawled last month | Có nội dung được công cụ web trả lại, chưa có bằng chứng giá/thông tin realtime từ runtime |

Hai lần diagnostic không nhận được HTTP response; không kết luận website trả 403/CAPTCHA hoặc chặn request. Không tải bytes ảnh, không gửi ảnh vào model, không đưa các giá từ công cụ web vào fixture/gold hoặc giá xác nhận của người dùng. Giá hiển thị không phải tổng giá thanh toán, có thể thay đổi theo nhà bán/biến thể/địa chỉ/khuyến mại.

Code ứng dụng vẫn chưa có adapter Shopee/Tiki và endpoint vẫn trả unsupported cho hai host đó. Kết quả web-reader không được dùng để đổi capability thành verified live. Để mở hỗ trợ cần thử từ runtime có DNS/egress, lấy HTML/API phù hợp, kiểm identity/giá/ảnh thật rồi thêm adapter và policy riêng. Không thay guard hoặc xử lý CAPTCHA để biến hai lần DNS failure thành success.

## Cập nhật B — 2026-12-01: trang Nhã Nam thật + Pillow

- **Nguyên nhân `NO_PRODUCT_DATA` trên URL thật:** trang Nhã Nam (Sapo/Bizweb) **không có JSON-LD Product** (chỉ `BreadcrumbList`); adapter cũ chỉ được kiểm bằng HTML tự tạo có JSON-LD. Trang thật có schema.org **microdata** Product (giá `208000` VND) và **Open Graph** (`og:price:amount = "208.000"`).
- **Sửa:** thứ tự đọc JSON-LD → microdata → Open Graph (chỉ fallback khi không có JSON-LD Product). Giá có dấu nghìn `208.000` được chuẩn hóa thành 208.000 VND (không đọc thành 208). Bỏ qua giá gốc trong `Downpayment` và thẻ sản phẩm gợi ý khác URL; ảnh `http://` của CDN đổi sang `https://`, gộp `og:image`, loại trùng. Allowlist/SSRF guard không đổi.
- **Test:** fixture lược từ markup thật [nhanam_live_trimmed.html](../fixtures/ingestion/nhanam_live_trimmed.html) + 12 test parser trong `test_product_url.py`.
- **Pillow 13** đã thêm vào `apps/api/pyproject.toml` (khóa `uv.lock`) → ảnh được giải mã thật.
- **Live (máy dev, có DNS):** `python scripts/probe_product_url.py https://nhanam.vn/michel-schogoff-nguoi-dua-thu-cua-sa-hoang` → `ready_for_confirmation`, tên "Người đưa thư của Sa hoàng", 208.000 VND, **2/2 ảnh `downloaded`**. Còn cần chạy lại từ IP Render sau khi deploy.

## Cập nhật B — 2026-12-01: thêm Tiki, Điện Máy Xanh, Thế Giới Di Động, FPT Shop

Cả 4 nguồn đều có **JSON-LD Product công khai** trong HTML trả về (không cần JavaScript, không gọi API nội bộ). Allowlist host trang + CDN ảnh cố định trong `PLATFORM_BY_HOST` / `IMAGE_HOSTS`.

| Nguồn | Điểm riêng đã xử lý | Live từ máy dev (2026-12-01) |
| --- | --- | --- |
| Tiki (`salt.tikicdn.com`) | `url` trong JSON-LD đổi slug so với trang → so khớp theo mã `-p<id>.html` | `ready_for_confirmation`, 3.500.000 VND, không công bố điểm, 1/1 ảnh |
| Điện Máy Xanh (`cdn.tgdd.vn`, `cdnv2.tgdd.vn`) | chuẩn | `ready_for_confirmation`, 5.090.000 VND, 4,9★ (18.810), 3/3 ảnh |
| Thế Giới Di Động (cùng CDN) | `ProductGroup`; chỉ xét phiên bản **cùng trang** (khác `?code=` màu); cùng giá → lấy giá nhưng vẫn bắt chọn phiên bản; khác giá → `range` | `partial` (2 màu), 10.490.000 VND, 4,9★ (42.191), 2/2 ảnh |
| FPT Shop (`cdn2.fptshop.com.vn`) | `url` Product null → 1 Product duy nhất trên trang | `ready_for_confirmation`, 41.990.000 VND, 4,9★ (2.652), 1/1 ảnh |

- **Đánh giá:** chỉ đọc **điểm tổng hợp** `AggregateRating` (quy về thang 5 + số lượt), không đọc nội dung từng đánh giá hay tên người đánh giá.
- **Test:** fixture lược từ markup thật `fixtures/ingestion/{tiki,dienmayxanh,thegioididong,fptshop}_live_trimmed.html` + test giả mạo host/CDN (`tiki.vn.evil.test`, cổng lạ, http) và Shopee/Lazada vẫn `unsupported`.
- **Chưa làm / không làm:** Shopee (SPA, cần API nội bộ), Lazada (không có giá trong JSON-LD, có chống bot), TikTok Shop (trang chống bot), Sendo (không phản hồi). Các nguồn có Cloudflare (FPT Shop, có thể Tiki) cần dò lại từ IP Render sau deploy. Trước khi phát hành chính thức nhóm cần xem điều khoản/robots của từng nguồn và cập nhật ngoại lệ trong AGENTS.md (chủ repo sửa tay).


## Kiểm tra lại trước deploy — 2026-12-02

Phạm vi đã kiểm: nhánh `feat/purchase-timing`, HEAD `1ba79fa`, theo dõi `origin/feat/purchase-timing`. `git pull --ff-only` xác nhận nhánh này đã cập nhật; `main` vẫn ở `abf125b` và chưa chứa 7 commit của nhánh tính năng. Không merge/push/deploy trong lượt kiểm tra này. Các kết quả live dưới đây thay thế trạng thái DNS/parser bị chặn của những lượt cũ cho đúng các URL đã thử, không đại diện toàn bộ danh mục mỗi website.

- Môi trường: bootstrap theo lockfile thành công, Pillow 13.0.0 được cài vào API venv; giữ nguyên secret local. Backend chạy `STAGE=mvp`, model `gemini-3.5-flash-lite`.
- Backend: **244 tests PASS** khi chạy với `STAGE=m0_scaffold`, `GEMINI_API_KEY` và `AI_MODEL` rỗng trong riêng process kiểm thử. `.env` live không bị sửa. Chạy mặc định với `.env` MVP trước đó làm test health M0 sai kỳ vọng stage; đây là phụ thuộc cấu hình local của test, không phải bằng chứng route MVP hỏng.
- Frontend: **46 tests / 10 files PASS**, typecheck và production build PASS. Vite còn cảnh báo JS chunk khoảng 805 kB (228,5 kB gzip).
- Contract drift và tất cả fixtures PASS.
- Đã gọi HTTP `POST /api/v1/product-url` tới server local cho từng URL bên dưới; cả 5 nguồn trả HTTP 200, tên/giá và `analysis_input` dùng được, ảnh có state `downloaded` thật qua Pillow. Không fixture fallback.

Các mẫu live đã chạy:

- Nhã Nam: `https://nhanam.vn/michel-schogoff-nguoi-dua-thu-cua-sa-hoang` — `ready_for_confirmation`, 208.000 VND, 2/2 ảnh.
- Tiki: `https://tiki.vn/noi-com-dien-tu-tefal-rk818a68-1-8l-thuong-hieu-phap-hang-chinh-hang-p198944761.html` — `ready_for_confirmation`, 3.500.000 VND, 1/1 ảnh.
- Điện Máy Xanh: `https://www.dienmayxanh.com/tivi/google-tivi-qled-xiaomi-a-pro-32-inch-l32mb-apsea-2026` — `ready_for_confirmation`, 5.090.000 VND, 3/3 ảnh.
- Thế Giới Di Động: `https://www.thegioididong.com/dtdd/oppo-a6-pro-5g-8gb-256gb` — `partial`, 10.490.000 VND, 2 màu cần xác nhận, 2/2 ảnh.
- FPT Shop: `https://fptshop.com.vn/dien-thoai/iphone-18-pro-max` — `ready_for_confirmation`, 41.990.000 VND, 1/1 ảnh.

Luồng HTTP nối tiếp đã kiểm: link Nhã Nam → `analysis_input` chứa 2 ảnh tải thật → `/analyze` HTTP 200, `needs_confirmation`, model `gemini-3.5-flash-lite` → `/purchase-check` HTTP 200. Bước xác nhận trong probe được mô phỏng bằng payload test, không phải thao tác người dùng trên trình duyệt. Dùng ledger tổng hợp golden: ngân sách còn trước mua 1.800.000 VND, giá xác nhận thử 208.000 VND, còn sau mua đúng 1.592.000 VND. Giá trang chỉ là giá niêm yết; demo vẫn phải kiểm phí giao hàng/giảm giá và xác nhận tổng thực trả. Không lưu raw AI, ảnh base64 hoặc FinancialProfile vào báo cáo.

HTTP guard cũng đã kiểm: Shopee, Lazada và URL loopback trả `unsupported / UNSUPPORTED_HOST`, không có `analysis_input`. `python scripts/smoke.py --base-url http://127.0.0.1:8000` PASS gồm AI thật, timing, ngân sách, mô phỏng, static SPA và JSON 404; `/what-if` vẫn trả 501 theo phạm vi hiện có.

Gate còn lại trước phát hành: Docker Desktop Linux engine chưa chạy (`docker info` không kết nối được named pipe), nên chưa build/chạy image. Chrome DevTools không kết nối được (thiếu DevToolsActivePort / 403), nên chưa QA trình duyệt trong lượt này. Chưa deploy hoặc kiểm lại acquisition/ảnh/Gemini từ IP hosting. Khi deploy cần chọn nhánh tính năng đã kiểm hoặc merge theo quy trình review; deploy `main` hiện tại sẽ chưa có các adapter mới. Chưa xác minh production chịu tải, quota hoặc độ ổn định của nguồn trên nhiều URL.


## Kiểm chứng sau deploy Render — 2026-12-02

Bản `1ba79fa` đã live tại https://can-mua-staging.onrender.com, service `srv-dc7spp59el5s7394m6h0`, deploy `dep-dc7sppl9el5s7394m810`. Đã gọi API qua public URL, nên việc fetch nguồn và ảnh diễn ra từ runtime Render, không dùng fetch local hoặc fixture.

- Nhã Nam, cùng URL Người đưa thư của Sa hoàng ở trên: `ready_for_confirmation`, nguồn HTTP 200, 208.000 VND, 2/2 ảnh `downloaded`.
- Tiki, cùng URL nồi cơm Tefal: `blocked / SOURCE_HTTP_403`, không có giá/ảnh dùng được.
- Điện Máy Xanh, cùng URL tivi Xiaomi: `error / FETCH_TIMEOUT`, không có HTTP response nguồn được ghi nhận.
- Thế Giới Di Động, cùng URL OPPO: `error / FETCH_TIMEOUT`, không có HTTP response nguồn được ghi nhận.
- FPT Shop, cùng URL iPhone: `blocked / SOURCE_HTTP_403`, không có giá/ảnh dùng được.

Đây là một lượt thử mỗi nguồn từ IP hosting; không suy thành cấm vĩnh viễn hoặc độ phủ toàn nền tảng. Bốn nguồn còn lại không được xem là live-ready trên Render từ bằng chứng local. Nhã Nam đã chạy tiếp `/analyze` bằng `analysis_input` chứa 2 ảnh thật, Gemini 3.5 Flash Lite HTTP 200 `needs_confirmation`, rồi `/purchase-check` bằng xác nhận mô phỏng và ledger tổng hợp: 1.800.000 - 208.000 = 1.592.000 VND. Smoke public và JS/CSS assets đều đạt. Chưa QA tương tác trên trình duyệt; xem runbook mục deploy 2026-12-02 để vận hành và giới hạn còn lại.
