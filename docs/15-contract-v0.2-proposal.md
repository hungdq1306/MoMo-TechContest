# Đề xuất Contract API v0.2 — Cân Mua (Tương thích Backend / Hoãn UI sang P1)

- **Owner:** Developer B
- **Trạng thái:** Đã merge backend vào `main` (từ `feat/b-finance-engine`, `fc9ab43`). **Phạm vi UX P0 hiện hành ([15-product-realignment.md](15-product-realignment.md)) giữ luồng 5 tab Thu/chi · Lịch · Cân mua · Báo cáo · Ngân sách và hoãn UI tín dụng/DTI/Ví Trả Sau sang P1.** Quy tắc tính tương thích: [docs/04 mục 5](04-financial-rules.md); contract: [docs/05 mục 1b](05-api-contract.md).
- **Ngày:** 2026-12-01
- **Phạm vi:** chỉ `POST /api/v1/simulate` + 1 endpoint mới tùy chọn. `/analyze`, `/health`, `/what-if` không đổi.

## 0. Tóm tắt cho người bận

| # | Tính năng | Thay đổi request | Thay đổi response | Vỡ code A hiện tại? |
|---|---|---|---|---|
| 1 | Nợ góp hiện tại + tỷ lệ nợ/thu nhập (DTI) | thêm giá trị enum `existing_debt` cho khoản định kỳ | thêm `max_debt_to_income_bps` mỗi phương án | Không |
| 2 | Thu nhập chỉ chắc chắn N tháng + "đường băng" | thêm `income_stable_months` | thêm `income_stop_date`, `runway_days_after_income_stop` | Không |
| 3 | Dự phòng thông minh hơn | thêm `spending_buffer_pct` | thêm `suggested_reserve_floor_vnd` | Không |
| 4 | Preset **Ví Trả Sau MoMo** + hạn mức + cảnh báo trả tối thiểu | thêm `credit_limit_vnd`; endpoint mới điền sẵn điều khoản | dùng `status`/`warnings` có sẵn | Không |
| — | ~~Phương án vay tiền~~ | — | — | **Đã loại bỏ** |
| — | Kỳ 9 / 12 tháng | — | — | **Không làm** (giữ đúng 5 phương án) |

**Nguyên tắc:** mọi trường mới đều **tùy chọn, có default giữ nguyên hành vi v0.1**. Request v0.1 gửi lên v0.2 cho ra kết quả số y hệt.

**Điểm duy nhất A phải để ý:** `contract_version` của `SimulationResult` (và kết quả preset mới) đổi từ `"v0.1"` sang `"v0.2"`. Health/analyze/what-if giữ `"v0.1"` vì không đổi schema. URL prefix giữ `/api/v1`.

---

## 1. Nợ góp hiện tại + DTI

### Vấn đề
Hiện nợ góp hằng tháng (góp xe, góp điện thoại cũ...) chỉ nhập được như "chi tiêu định kỳ", lẫn với tiền ăn/tiền nhà → không tính được áp lực nợ.

### Thay đổi
**Request** — `RecurringFlow.category` thêm giá trị:

```diff
- category: "income" | "living_expense" | "other"
+ category: "income" | "living_expense" | "existing_debt" | "other"
```

(`existing_debt_events` cho khoản nợ trả 1 lần đã có sẵn từ v0.1, không đổi.)

**Response** — mỗi `PlanSimulationResult` thêm:

| Trường | Kiểu | Ý nghĩa |
|---|---|---|
| `max_debt_to_income_bps` | `int \| null` | DTI cao nhất trong các tháng mô phỏng, đơn vị **basis point** (3513 = 35,13%). `null` nếu tháng đó không có thu nhập |

**Công thức (mỗi tháng):** `(nợ định kỳ existing_debt + existing_debt_events + kỳ trả của phương án) / thu nhập category=income` → lấy tháng cao nhất. Dùng số nguyên, không float.

### Ví dụ
Thu nhập 15.000.000, đang góp xe 2.000.000/tháng, chọn góp 3 kỳ mỗi kỳ 3.270.000:
`(2.000.000 + 3.270.000) / 15.000.000 = 35,13%` → `max_debt_to_income_bps: 3513`.

### UI gợi ý (A quyết định)
- Ô chọn loại khoản định kỳ thêm "Nợ đang trả góp".
- Hiển thị DTI cạnh mỗi phương án. **Không** gắn nhãn "nên/không nên" — chỉ hiển thị số (đúng nguyên tắc không khuyên mua).

---

## 2. Thu nhập chỉ chắc chắn N tháng + đường băng

### Vấn đề
Nhiều người có thu nhập chỉ chắc trong vài tháng (hợp đồng ngắn hạn, freelance, sắp nghỉ việc). Trả góp trông nhẹ nhưng **vẫn phải trả khi đã mất thu nhập** → cần thấy hậu quả.

### Thay đổi
**Request** — `FinancialProfile` thêm:

| Trường | Kiểu | Default | Ý nghĩa |
|---|---|---|---|
| `income_stable_months` | `int (1..12) \| null` | `null` | Thu nhập chắc chắn trong N tháng kể từ `as_of_date` |

**Hành vi engine khi có giá trị:**
1. `income_stop_date = as_of_date + N tháng`.
2. Mọi khoản định kỳ `category=income` **dừng** từ `income_stop_date` (giả định thận trọng: sau mốc đó thu nhập = 0). Ghi rõ vào `assumptions`.
3. Thời gian mô phỏng = `max(như v0.1, income_stop_date + 3 tháng)`, **tối đa 12 tháng** (giới hạn `MAX_HORIZON_MONTHS` hiện có).

**Response** — thêm:

| Vị trí | Trường | Kiểu | Ý nghĩa |
|---|---|---|---|
| `SimulationResult` | `income_stop_date` | `date \| null` | Ngày thu nhập được giả định dừng |
| `PlanSimulationResult` | `runway_days_after_income_stop` | `int \| null` | Số ngày từ khi mất thu nhập tới khi số dư **thủng dự phòng**. `null` = không thủng trong thời gian mô phỏng |

### Ví dụ hiển thị (số thật từ engine, fixture [scenario_income_stops.json](../fixtures/api/scenario_income_stops.json))
Số dư 5 triệu, dự phòng 3 triệu, lương 10 triệu ngày 5, sinh hoạt 5 triệu ngày 10, món 6 triệu, thu nhập chắc chắn 2 tháng:
> Nếu mất thu nhập từ 01/03/2027:
> - Không mua → còn **70 ngày** trước khi thủng dự phòng
> - Góp 6 kỳ (1.000.000/tháng) → còn **45 ngày**
> - Trả thẳng ngay → còn **40 ngày**

### Câu hỏi mở cho A
Có muốn hiển thị **cả 2 kịch bản** (thu nhập bình thường vs mất thu nhập) không? Nếu có, B đề xuất A gọi `/simulate` **2 lần** (một lần không có `income_stable_months`) thay vì nhân đôi response.

---

## 3. Dự phòng thông minh hơn

### Vấn đề
Engine v0.1 **đã** giữ `reserve_floor_vnd` (không tính "có bao nhiêu tiêu bấy nhiêu"), nhưng:
- Người dùng không biết nên đặt dự phòng bao nhiêu.
- Chi tiêu hằng ngày thực tế thường cao hơn con số người dùng khai.

### Thay đổi
**Request** — `FinancialProfile` thêm:

| Trường | Kiểu | Default | Ý nghĩa |
|---|---|---|---|
| `spending_buffer_pct` | `int (0..50)` | `0` | Cộng thêm X% vào mọi khoản chi `living_expense` để tính phát sinh. Làm tròn **lên** (thận trọng) |

**Response** — `SimulationResult` thêm:

| Trường | Kiểu | Ý nghĩa |
|---|---|---|
| `suggested_reserve_floor_vnd` | `int` | Gợi ý = **3 × chi tiêu thiết yếu trung bình/tháng** (`living_expense` sau buffer + `existing_debt`). Chỉ gợi ý — engine vẫn dùng `reserve_floor_vnd` người dùng nhập |

### UI gợi ý
- Bên cạnh ô dự phòng: *"Gợi ý: 3 tháng chi tiêu thiết yếu ≈ 18.000.000đ"* + nút "Dùng gợi ý" → UI gửi lại `/simulate` với giá trị mới.
- Thanh trượt "Chi tiêu thực tế có thể cao hơn: 0% / 10% / 20%".

---

## 4. Preset Ví Trả Sau MoMo

### Điều khoản tham chiếu (theo trang công bố của MoMo, cần đối chiếu biểu phí trong app)
- Trả sau: **0% tối đa 45 ngày** nếu trả đủ đúng hạn; sao kê chốt ngày 01 hằng tháng.
- Chuyển đổi trả góp: **phí 3%/tháng trên gốc ban đầu**, không giảm dần → 3 kỳ = 9%, 6 kỳ = 18%. Giao dịch tối thiểu 100.000đ.
- Gốc + phí phải nằm trong hạn mức.
- Trả tối thiểu 15% dư nợ; phần chuyển kỳ chịu phí 6,3%.

Mapping vào 3 phương án có sẵn — **không thêm phương án**:

| Phương án v0.1 | Ví Trả Sau | `total_fee_vnd` | `fee_collection_mode` |
|---|---|---|---|
| `pay_later_1` | Trả sau, trả đủ khi đến hạn | `0` | `spread_even` |
| `installments_3` | Chuyển đổi trả góp 3 kỳ | `3 × ceil(3% × giá)` | `spread_even` |
| `installments_6` | Chuyển đổi trả góp 6 kỳ | `6 × ceil(3% × giá)` | `spread_even` |

### 4a. Endpoint mới (tùy chọn dùng): điền sẵn điều khoản

`POST /api/v1/credit-presets/vi-tra-sau` — **thuần tính toán, không gọi AI, không gọi MoMo, không fetch URL.**

Request:
```json
{
  "price_vnd": 9000000,
  "purchase_date": "2026-12-05",
  "due_day": 10,
  "credit_limit_vnd": 20000000
}
```
- `due_day`: ngày đến hạn thanh toán, **người dùng xem trong app MoMo và nhập**. Không đoán. Nếu `null` → các phương án trả về thiếu `first_due_date` → engine cho `incomplete_terms` như v0.1, UI hỏi lại.

Response:
```json
{
  "payment_terms": {
    "purchase_date": "2026-12-05",
    "credit_limit_vnd": 20000000,
    "pay_later_1":    { "plan_code": "pay_later_1",    "term_months": 1, "first_due_date": "2027-01-10", "total_fee_vnd": 0,       "fee_collection_mode": "spread_even", "is_assumed_terms": true },
    "installments_3": { "plan_code": "installments_3", "term_months": 3, "first_due_date": "2027-01-10", "total_fee_vnd": 810000,  "fee_collection_mode": "spread_even", "is_assumed_terms": true },
    "installments_6": { "plan_code": "installments_6", "term_months": 6, "first_due_date": "2027-01-10", "total_fee_vnd": 1620000, "fee_collection_mode": "spread_even", "is_assumed_terms": true }
  },
  "preset": {
    "preset_code": "momo_vi_tra_sau",
    "monthly_fee_rate_bps": 300,
    "fee_basis": "original_principal",
    "notes": [
      "Phí theo biểu phí MoMo công bố; vui lòng đối chiếu trong ứng dụng trước khi quyết định.",
      "Giả định kỳ trả đầu tiên rơi vào ngày đến hạn của kỳ sao kê kế tiếp sau ngày mua."
    ]
  }
}
```

Luồng UI: người dùng bấm **"Dùng điều khoản Ví Trả Sau"** → UI gọi preset → **hiện cho người dùng xem/sửa** → gửi `payment_terms` vào `/simulate` như bình thường. Preset chỉ là công cụ điền form; `/simulate` không biết và không cần biết nguồn điều khoản.

**Vì sao làm ở backend, không để A tự tính:** có quy tắc làm tròn (ceil mỗi kỳ) và quy tắc ngày sao kê → đặt 1 chỗ, có unit test, tránh hai bên tính lệch.

### 4b. Hạn mức tín dụng

**Request** — `PaymentTerms` thêm:

| Trường | Kiểu | Default | Ý nghĩa |
|---|---|---|---|
| `credit_limit_vnd` | `int \| null` | `null` | Hạn mức trả sau còn lại. `null` = không kiểm tra (như v0.1) |

**Hành vi:** phương án tín dụng nào có `giá + total_fee_vnd > credit_limit_vnd` → `status = "not_applicable"` + `warnings` có câu *"Vượt hạn mức trả sau còn lại (…đ)"*. Dùng enum/trường **có sẵn**, không thêm kiểu mới.

### 4c. Cảnh báo "bẫy trả tối thiểu"

Không thêm phương án. Với `pay_later_1`: nếu vào ngày đến hạn số dư trước khi trả **không đủ** trả hết → thêm vào `warnings`:

> *"Số dư dự kiến không đủ trả hết vào ngày đến hạn. Nếu chỉ trả tối thiểu, phần còn lại sẽ bị chuyển kỳ và chịu phí theo biểu phí của nhà cung cấp."*

Dùng trường `warnings` có sẵn → không đổi schema.

---

## 5. Ngoài phạm vi v0.2

- Phương án vay tiền mua hàng — loại bỏ (rủi ro định vị "khuyến khích vay tiêu dùng").
- Kỳ trả góp 9 / 12 tháng — giữ đúng 5 phương án, không vỡ UI.
- Mô phỏng phí chậm trả chi tiết — biểu phí thay đổi theo thời điểm, chỉ cảnh báo bằng chữ.
- Tự lấy biểu phí live từ MoMo — cấm theo AGENTS.md (không fetch URL ngoài).

## 6. Kế hoạch triển khai (nếu A đồng ý)

| Bước | Ai | Việc |
|---|---|---|
| 1 | A | Duyệt đề xuất này, trả lời câu hỏi mở ở mục 2 |
| 2 | B | Sửa Pydantic schema → `export_contracts.py` → `check_contracts.py` |
| 3 | B | Engine + endpoint preset + unit test (DTI, runway, buffer, hạn mức, làm tròn phí 3%) |
| 4 | B | Fixture mới: `scenario_income_stops.json`, `scenario_vi_tra_sau_over_limit.json` → `validate_fixtures.py` |
| 5 | B | Cập nhật `docs/04`, `docs/05`, `traceability.json` |
| 6 | A | Pull `api.ts` mới, làm UI theo mục 1–4 (có thể làm từng phần, vì trường mới đều tùy chọn) |

**Ước lượng phía B:** ~1 ngày làm việc (mục 1 + 3: nửa ngày; mục 2 + 4: nửa ngày).

**Thứ tự ưu tiên đề xuất** nếu thiếu thời gian: **4 (Ví Trả Sau) → 2 (đường băng) → 1 (DTI) → 3 (dự phòng)** — hai mục đầu có giá trị demo cao nhất cho MoMo TechContest.
