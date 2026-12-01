# Quy tắc ngân sách & số học P0 — Không đồng nhất ngân sách và số dư

> **2026-12-01 · budget-first.v1 · ĐÃ PHÊ DUYỆT & TRIỂN KHAI P0.**

[Đặc tả đầy đủ](15-product-realignment.md)

Logic xác định tập trung tại [apps/api/app/services/finance_engine.py](../apps/api/app/services/finance_engine.py) (`aggregate_monthly_ledger`, `summarize_monthly_budget`, `evaluate_purchase_check`); đồng thời giữ nguyên `simulate_cashflow` và toàn bộ Golden Case / 14 edge cases `v0.1` để bảo toàn tương thích ngược.

| Đại lượng | Nguồn / công thức | Ranh giới triển khai |
| --- | --- | --- |
| `I` / `E` | Thu / chi đã ghi đúng `YYYY-MM` | Bỏ qua khoản ngoài tháng (`ignored_other_month_count`), không gồm draft hay món đang cân nhắc |
| `recorded_net_vnd` | `I - E` | Chỉ là hiệu số thu − chi đã ghi; UI ghi rõ không phải số dư ví hay ngân sách |
| `B` (`total_limit_vnd`) | Tổng ngân sách chi tháng (nullable `>= 0`) | `null` (`not_set` / `budget_not_set`) tách biệt hẳn `0 đ`; không suy từ `I` |
| `P` (`confirmed_price_vnd`) | Giá thực trả đã tích xác nhận | Nếu `is_price_confirmed = false` hoặc `null` -> `needs_price_confirmation`, không trừ giả định |
| `remaining_before` / `after` | `B - E` và `B - E - P` (chỉ còn trước và sau) | Giữ nguyên số âm khi vượt trần (`< 0` -> `over_budget`, `0` -> `at_limit`); không clamp về 0 |
| Hạn mức danh mục `L` | `L - Ec - P` (tùy chọn, độc lập) | Không cộng dồn vào `B`; nếu `already_recorded = true` thì không trừ `P` lần thứ hai |

Golden Case P0 (`B = 5.000.000`, `E = 3.200.000`, `I = 8.000.000`, `L_education = 1.000.000`, `Ec = 300.000`, `P = 900.000`): trước mua `+1.800.000 đ`, sau mua `+900.000 đ` (`within_budget`), danh mục Học tập còn `-200.000 đ` (`over_limit`). Coverage `unknown` / `partial` luôn kèm lưu ý chỉ tính theo sổ đã ghi. Mọi phép tính dùng số nguyên VND và kiểm tra vượt ngưỡng `MAX_SAFE_INT_JS` (`9_007_199_254_740_991`).

---

## Tham chiếu v0.1 còn phục vụ tương thích và vận hành

> Nội dung dưới bảo toàn từ lúc khảo sát. Yêu cầu wizard hồ sơ/5 phương án không là hướng mặc định mới sau khi đề xuất được duyệt. Chứng cứ test giữ nguyên thời điểm cũ, không tự nghiệm thu BF-*.

# Quy tắc tài chính & Golden Case — Cân Mua

- **Owner:** Developer B
- **Cập nhật lần cuối:** 2026-12-01
- **Liên kết liên quan:** [apps/api/app/schemas/simulate.py](../apps/api/app/schemas/simulate.py) · [fixtures/finance/golden_case.json](../fixtures/finance/golden_case.json) · [fixtures/finance/edge_cases.json](../fixtures/finance/edge_cases.json)

## Bảng trạng thái triển khai

| Hạng mục | Trạng thái | Vị trí |
|---|---|---|
| Đặc tả công thức, lịch ngày & Golden Case tính tay | `verified` | Tài liệu này & [golden_case.json](../fixtures/finance/golden_case.json) |
| Ràng buộc schema & validate ranh giới input | `implemented` | [simulate.py](../apps/api/app/schemas/simulate.py) |
| Engine tính toán thuần Python (`simulate_cashflow`) | `implemented` | [finance_engine.py](../apps/api/app/services/finance_engine.py) · test [test_finance_engine.py](../apps/api/tests/test_finance_engine.py) (golden + EC-01..EC-14) |
| Quy tắc v0.2: DTI, thu nhập ổn định N tháng + đường băng, buffer chi tiêu, dự phòng gợi ý, hạn mức, preset Ví Trả Sau | `implemented` | Mục 5 bên dưới · [credit_presets.py](../apps/api/app/services/credit_presets.py) · test [test_contract_v02.py](../apps/api/tests/test_contract_v02.py) |

## 1. Quy tắc số học & Năm kịch bản

- **Số nguyên VND tuyệt đối:** Không dùng `float` trong mọi phép tính tiền, phí hay số dư.
- **5 kịch bản bắt buộc:** `no_purchase`, `cash_now`, `pay_later_1`, `installments_3`, `installments_6`.
- **Giá thực trả $P$:** Là `confirmed_price_vnd` đã bao gồm ship/thuế/giảm giá theo xác nhận của người dùng (`is_price_confirmed == true`); không tự cộng thêm phí ẩn chưa biết.
- **Mô hình phí MVP ($F$ cố định):**
  - `cash_now`: Chi $P$ tại `purchase_date`, $F = 0$. `no_purchase`: không phát sinh dòng tiền món mới.
  - Tín dụng (`pay_later_1`, `installments_3`, `installments_6` với kỳ hạn $n \in \{1, 3, 6\}$):
    - `spread_even`: Gốc mỗi kỳ $= \lfloor P / n \rfloor$, phần dư $P \bmod n$ dồn vào kỳ cuối ($k = n$). Phí mỗi kỳ $= \lfloor F / n \rfloor$, phần dư $F \bmod n$ dồn vào kỳ cuối.
    - `upfront`: Toàn bộ phí $F$ chi tại `purchase_date` (`installment_number = 0`); $n$ kỳ sau chỉ trả gốc theo quy tắc $\lfloor P / n \rfloor$ + phần dư vào kỳ cuối.
    - Tổng tiền chi cho món mới của các phương án mua luôn bằng $P + F$.
- **Xử lý thiếu dữ liệu & điều khoản không hỗ trợ:**
  - Nếu `total_fee_vnd` hoặc `first_due_date` hoặc `fee_collection_mode` là `null` -> chỉ riêng phương án đó trả `status = "incomplete_terms"`, **tuyệt đối không coi `null` là `0`**. Các phương án khác đủ dữ liệu vẫn chạy bình thường.
  - Nếu `fee_collection_mode == "unsupported"` (ví dụ lãi dư nợ giảm dần, APR, trả trước một phần) -> trả `status = "unsupported_terms"`; không tự chế công thức lender. Người dùng có thể chủ động chọn nhập kịch bản giả định có gắn cờ `is_assumed_terms = true`.

## 5. Quy tắc bổ sung contract v0.2 (xem [docs/15](15-contract-v0.2-proposal.md))

Mọi trường mới đều tùy chọn; để mặc định thì kết quả số **giống hệt v0.1** (có test so sánh 120 input ngẫu nhiên).

- **Phân loại dòng tiền cho DTI:**
  - *Thu nhập:* `inflow` có `category = "income"` (định kỳ hoặc một lần).
  - *Nợ:* `outflow` có `category = "existing_debt"` (định kỳ hoặc một lần), mọi `outflow` trong `existing_debt_events`, và mọi kỳ trả của phương án tín dụng (kể cả phí `upfront`). `cash_now` **không** tính là nợ.
- **`max_debt_to_income_bps`:** với mỗi tháng dương lịch có thu nhập $> 0$: $\lfloor 	ext{nợ} 	imes 10000 / 	ext{thu nhập} floor$; lấy tháng cao nhất. Không tháng nào có thu nhập -> `null`. Nếu có tháng phải trả nợ mà thu nhập bằng 0, phương án có thêm cảnh báo.
- **`income_stable_months = N`:** `income_stop_date = add_months_anchored(as_of_date, N)`. Mọi lần phát sinh của khoản **định kỳ** `inflow` + `income` vào ngày $\ge$ `income_stop_date` bị bỏ (thu nhập một lần và thu nhập `other` giữ nguyên). Horizon chung $= \max(	ext{horizon v0.1},\ 	ext{as\_of} + \min(12, N + 3)\ 	ext{tháng})$. Ngày `income_stop_date` luôn có mặt trong `daily_series`.
- **`runway_days_after_income_stop`:** số ngày từ `income_stop_date` tới ngày đầu tiên ($\ge$ mốc) có `intraday_min < reserve_floor_vnd`; `null` nếu không thủng trong horizon. Nếu đã dưới dự phòng ngay tại mốc -> `0`.
- **`spending_buffer_pct = X`:** mọi `outflow` có `category = "living_expense"` (định kỳ và một lần) đổi thành $\lceil a 	imes (100 + X) / 100 ceil$. Nợ, thu nhập và khoản khác không đổi.
- **`suggested_reserve_floor_vnd`:** $3 	imes$ tổng số tiền tháng của các khoản **định kỳ** `outflow` loại `living_expense` (sau buffer) và `existing_debt` còn hiệu lực tại `as_of_date`. Chỉ là gợi ý; engine vẫn dùng `reserve_floor_vnd` người dùng nhập.
- **`credit_limit_vnd = L`:** phương án tín dụng có $P + (F 	ext{ hoặc } 0) > L$ -> `status = "not_applicable"` + cảnh báo "Vượt hạn mức", không mô phỏng. Phí `null` mà $P \le L$ -> vẫn `incomplete_terms` (không kết luận khi chưa biết phí).
- **Cảnh báo trả tối thiểu (`pay_later_1`):** nếu ngày đến hạn có `below_zero = true` (số dư không đủ trả hết) -> thêm cảnh báo về việc chỉ trả tối thiểu và phí chuyển kỳ.
- **Preset Ví Trả Sau** (`POST /api/v1/credit-presets/vi-tra-sau`): phí tháng $= \lceil P 	imes 300 / 10000 ceil$; `installments_3` có $F = 3 	imes$ phí tháng, `installments_6` có $F = 6 	imes$ phí tháng, `pay_later_1` có $F = 0$; tất cả `spread_even`, `is_assumed_terms = true`. Kỳ đầu = `due_day` của tháng kế tiếp sau ngày mua (sao kê chốt ngày 01), clamp cuối tháng. Thiếu `due_day` -> `first_due_date = null` -> `/simulate` trả `incomplete_terms`. $P < 100.000$ -> 2 phương án trả góp `not_applicable`.

## 6. Cân nhắc theo thời điểm (`purchase-check.timing`, 2026-12-01)

Mục tiêu: đầu tháng nhiều tiền nhưng còn cả tháng phải chi thiết yếu; sát ngày lương chỉ cần giữ vài ngày. Engine giữ lại tiền thiết yếu rồi mới tính **phần dư thật**. Mọi phép tính là số nguyên VND ([finance_engine.py](../apps/api/app/services/finance_engine.py) `evaluate_purchase_timing`).

- **Mốc giữ tiền:** `reserve_until = next_payday` nếu có và sau `as_of`, ngược lại là ngày 1 tháng kế tiếp. `days_remaining = reserve_until − as_of` (tính cả hôm nay — thận trọng).
- **Chi thiết yếu/ngày** (nhóm `food`, `transport`, `living`, `health`; bỏ khoản có `source_review_id` của Cân mua): người dùng nhập > sổ tháng này nếu quan sát ≥ 7 ngày (từ `max(đầu tháng, tracking_started_on)` tới `as_of`, `⌊tổng / số ngày⌋`) > sổ tháng trước (`⌊tổng / số ngày tháng trước⌋`) > **thiếu → `insufficient_data`, không tự đặt số mặc định**.
- **Khoản cố định** (`housing`, `utilities`, `telecom`): tháng trước có trả mà tháng này chưa thấy ghi → giữ nguyên số tháng trước.
- `total_reserve = daily × days_remaining + cố định`.
- **Điểm xuất phát:** `cash_on_hand_vnd` nếu có (`basis = cash_on_hand`), không thì ngân sách còn lại `B − E` (`basis = budget`, không phải số dư thật), không có cả hai → `insufficient_data`.
- `available_before = start − total_reserve`; `available_after = available_before − P` (P = 0 nếu món đã ghi sổ).
- **Trạng thái:** `available_after < 0` → `eats_into_essentials`; `< 3 × daily` → `tight`; còn lại `comfortable`.
- Ví dụ khóa bằng test (tháng 12/2026, hồ sơ Nam tua ngày): ngày 3 có 14.400.000 nhưng phải giữ 150.000 × 29 ngày + 4.700.000 tiền nhà/điện/internet chưa trả = 9.050.000 → dư thật 2.350.000 sau khi mua tai nghe 3tr; ngày 27 chỉ còn 6.300.000 nhưng chỉ giữ ≈ 740k cho 5 ngày → dư thật 2.559.260.
- **Khoản cố định đã trả** chỉ tính khi ngày trả ≤ `as_of` (tua ngày về trước ngày trả tiền nhà thì tiền nhà lại được giữ).

## 7. Trả góp 3/6/12 tháng (`purchase-check.installment`, 2026-12-01)

Dùng chung ước tính từ sổ với mục 6 (`_ledger_estimate`). Mọi phép tính là số nguyên VND ([finance_engine.py](../apps/api/app/services/finance_engine.py) `evaluate_installments`).

- **Thu nhập/tháng:** người dùng nhập > tổng thu (`salary`, `bonus`, `other_income`) tháng trước > tổng thu tháng này tới `as_of` > thiếu → mọi kỳ hạn `insufficient_data`.
- **Chi/tháng:** thiết yếu = chi thiết yếu mỗi ngày (mục 6) × 30; cố định = `max(tháng trước, tháng này)` cho `housing`, `utilities`, `telecom`. **Dư mỗi tháng** `F = thu nhập − thiết yếu − cố định`.
- **Mỗi kỳ hạn n:** vay `V = P − trả trước`; phí tháng `⌈V × bps / 10000⌉`; tổng phí = phí tháng × n; góp `G = ⌈(V + tổng phí) / n⌉`; tổng tiền = trả trước + V + tổng phí. Phí `null` → `insufficient_data`.
- **Thu nhập ổn định S tháng:** số tháng góp sau khi hết thu nhập `a = max(0, n − S)`; cần `a × (G + thiết yếu + cố định)` từ tiền dự phòng. Dự phòng = *dư thật trước khi mua* (mục 6, chỉ khi có tiền đang có) − trả trước. S chưa khai → giả định ổn định suốt kỳ và ghi chú.
- **Trạng thái** (xét theo thứ tự): `G > F` → `not_affordable`; dự phòng < 0 (không đủ trả trước) → `not_affordable`; `a > 0` mà chưa biết tiền đang có → `insufficient_data`; `a > 0` và dự phòng < số cần → `not_affordable`; `G > 30%` thu nhập hoặc `F − G < 10%` thu nhập → `tight`; còn lại `affordable`.
- Ví dụ khóa bằng test (Linh, 41.990.000, trả trước 8tr, 0%, lương 18tr, cố định 5,3tr, thiết yếu 4,5tr → dư 8,2tr, ổn định 6 tháng): 3 tháng góp 11.330.000 > 8,2tr → không nên; 6 tháng 5.665.000 = 31,5% thu nhập → sát; 12 tháng 2.832.500 nhưng 6 tháng cuối cần 75.795.000 trong khi dự phòng 5.300.000 → không nên.

## 2. Quy tắc ngày, thứ tự sự kiện & Horizon chung

- **Số dư đầu kỳ (`as_of_date`):** `initial_balance_vnd` là số dư đầu ngày `as_of_date` (trước mọi sự kiện của ngày này). Các giao dịch trước `as_of_date` (ví dụ kỳ lặp có `start_date < as_of_date`) **không** được trừ/cộng lại vào mô phỏng.
- **Mở rộng lịch tháng theo ngày neo (`anchor_day` 1..31):**
  - Hàm `add_months_anchored(base_date, months, anchor_day)` ([simulate.py](../apps/api/app/schemas/simulate.py)) giữ nguyên `anchor_day`; khi gặp tháng ngắn hơn (ví dụ 28/02, 29/02 năm nhuận, 30/04) sẽ clamp về ngày cuối tháng đó, nhưng các tháng sau tiếp tục quay lại đúng `anchor_day` (ví dụ `2028-01-31 -> 2028-02-29 -> 2028-03-31 -> 2028-04-30`).
- **Thứ tự sự kiện trong cùng một ngày (giả định bảo thủ):**
  - Với mọi sự kiện chỉ có ngày (chưa có giờ), engine thực hiện **tất cả khoản chi (outflow) trước, rồi mới cộng khoản thu (inflow)** để xác định `intraday_min_balance_vnd` và phát hiện chạm ngưỡng dự phòng. Giả định này được ghi rõ trong `assumptions` của response.
- **Không chồng lặp nhóm chi:** Chi sinh hoạt nằm trong `recurring_flows`/`one_off_events`; nghĩa vụ nợ hiện có nằm riêng trong `existing_debt_events`.
- **Horizon chung cho cả 5 phương án:**
  $$\text{simulation\_end\_date} = \max\Big(\text{add\_months\_anchored}(\text{as\_of\_date}, 6),\ \max_{p \in \text{ready plans}} \text{last\_due\_date}(p)\Big)$$
  Toàn bộ 5 phương án (kể cả `no_purchase`) chạy trên cùng khoảng ngày `[as_of_date, simulation_end_date]` (tính cả ngày cuối).
- **Giới hạn an toàn & validation:**
  - `purchase_date >= as_of_date`; mọi kỳ trả món mới $\ge$ `purchase_date`, tăng dần và không trùng ngày.
  - Toàn bộ mô phỏng tối đa **12 tháng** từ `as_of_date`, tối đa **20** `recurring_flows`, **200** `one_off_events + existing_debt_events` và **1.000** sự kiện sau mở rộng. Vượt giới hạn trả `422 VALIDATION_ERROR`, không âm thầm cắt bớt lịch.
- **Ngưỡng dự phòng:** Vi phạm khi $\text{balance} < \text{reserve\_floor\_vnd}$ (dấu `<`, không phải `<=`). Ghi nhận riêng ngày đầu tiên âm tiền (`balance < 0` -> `first_negative_date`). Nếu không có vi phạm, trả `null`.

## 3. Golden Case bắt buộc (tính độc lập bằng tay)

Đầu vào ([fixtures/finance/golden_case.json](../fixtures/finance/golden_case.json)):
- `as_of_date = 2027-01-01`, `initial_balance_vnd = 9.000.000`, `reserve_floor_vnd = 5.000.000`.
- Thu nhập ròng minh họa `+1.500.000` VND vào ngày `01` các tháng `02..07/2027` (tổng 6 kỳ = `+9.000.000`; không có trong tháng 01).
- Khoản chi một lần `-3.000.000` VND vào `2027-03-10`.
- Mua ngày `2027-01-01`, $P = 6.000.000$, `first_due_date = 2027-02-05`, neo ngày `05`, phí `spread_even`:
  - `pay_later_1`: $F = 120.000$
  - `installments_3`: $F = 300.000$
  - `installments_6`: $F = 600.000$
- Horizon chung: `2027-01-01` đến `2027-07-05` (bao phủ kỳ 6 ngày `2027-07-05`).

Đối chiếu từng bước:

| Phương án | Tổng chi món mới | Mức trả | Min balance (Ngày) | First breach | Số dư cuối sau `2027-07-05` |
|---|---:|---|---:|---|---:|
| `no_purchase` | 0 | 0 | 9.000.000 (`2027-01-01`) | `null` | 15.000.000 |
| `cash_now` | 6.000.000 | 6.000.000 ngày `01-01` | 3.000.000 (`2027-01-01`) | `2027-01-01` | 9.000.000 |
| `pay_later_1` | 6.120.000 | 6.120.000 ngày `02-05` | 2.880.000 (`2027-03-10`) | `2027-02-05` | 8.880.000 |
| `installments_3` | 6.300.000 | 2.100.000/kỳ (`02-05..04-05`) | 4.200.000 (`2027-04-05`) | `2027-03-10` | 8.700.000 |
| `installments_6` | 6.600.000 | 1.100.000/kỳ (`02-05..07-05`) | 6.800.000 (`2027-03-10`) | `null` | 8.400.000 |

*Diễn giải khách quan:* Trong ví dụ tổng hợp này, `installments_6` giữ số dư luôn trên ngưỡng dự phòng 5.000.000 VND (thấp nhất 6.800.000 VND vào `2027-03-10`) nhưng tăng tổng chi phí thêm 600.000 VND so với trả thẳng; hệ thống chỉ trình bày sự đánh đổi này, không tự kết luận "nên mua".

## 4. Danh mục Edge Cases tối thiểu cho MVP (`T-03`)

Chi tiết 14 nhóm edge case (`EC-01`..`EC-14`) nằm trong [fixtures/finance/edge_cases.json](../fixtures/finance/edge_cases.json):
1. `EC-01`: Chia kỳ lẻ (dồn phần dư gốc & phí vào kỳ cuối, kiểm chứng không mất 1 đồng).
2. `EC-02`: Phí `0` đã xác nhận (`total_fee_vnd = 0`).
3. `EC-03`: Phí `null` -> `incomplete_terms` (không làm hỏng các phương án đủ thông tin).
4. `EC-04`: Phí `upfront` trừ tại `purchase_date` (`installment_number = 0`).
5. `EC-05`: Thiếu xác nhận giá (`is_price_confirmed = false`) -> từ chối với `422`.
6. `EC-06`: Tách biệt nợ cũ trong `existing_debt_events`.
7. `EC-07`: Ngày đến hạn rơi trước ngày nhận lương trong tháng.
8. `EC-08`: Hai sự kiện cùng ngày -> chi ra trước, thu vào sau.
9. `EC-09`: Ngày neo `31` qua tháng 2 năm nhuận (`2028-02-29`) và năm thường (`2027-02-28`).
10. `EC-10`: `first_due_date` trễ kéo `simulation_end_date` chung vượt quá 6 tháng.
11. `EC-11`: Biên ngưỡng dự phòng (`balance == reserve_floor_vnd` không vi phạm; `reserve_floor_vnd - 1` vi phạm).
12. `EC-12`: Ngày/số lượng flow vượt giới hạn -> trả `422` rõ ràng.
13. `EC-13`: What-if không làm biến đổi (`mutate`) `FinancialProfile` gốc.
14. `EC-14`: Điều khoản không hỗ trợ (`unsupported_terms`).
