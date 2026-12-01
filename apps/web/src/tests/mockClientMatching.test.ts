import { describe, expect, it } from "vitest";
import { createMockClient } from "../api/mockClient";
import { ApiClientError, DevMockNoMatchError } from "../api/types";
import { getMockScenario } from "../fixtures/scenarios";

describe("mockClient canonical request matching", () => {
  it("returns analyze & simulate fixtures only when normalized requests match", async () => {
    const scenario = getMockScenario("scenario_ready_within_reserve");
    const client = createMockClient("scenario_ready_within_reserve");

    const analyzeRes = await client.analyze({
      ...scenario.analyze_request!,
      input_revision: 99,
    });
    expect(analyzeRes.input_revision).toBe(99);
    expect(analyzeRes.extracted_product.estimated_total_price_vnd).toBe(6000000);

    const simRes = await client.simulate({
      ...scenario.simulate_request!,
      input_revision: 12,
      confirmed_product: {
        ...scenario.simulate_request!.confirmed_product,
        confirmed_by_user_at: "2028-05-05T12:00:00Z",
      },
    });
    expect(simRes.input_revision).toBe(12);
    expect(simRes.plans).toHaveLength(5);
  });

  it("throws DevMockNoMatchError (not ApiError) when price, text, image, or fee differs from fixture", async () => {
    const scenario = getMockScenario("scenario_ready_within_reserve");
    const client = createMockClient("scenario_ready_within_reserve");

    await expect(
      client.analyze({
        ...scenario.analyze_request!,
        text: "Van ban da bi sua khac fixture",
      })
    ).rejects.toThrowError(DevMockNoMatchError);

    await expect(
      client.analyze({
        ...scenario.analyze_request!,
        images: [
          {
            image_id: "img_new",
            mime_type: "image/png",
            data_base64: "AAAA",
            filename: "new.png",
          },
        ],
      })
    ).rejects.toThrowError(
      "Chưa có kết quả mẫu cho dữ liệu này. Nạp lại ca mẫu hoặc dùng backend live."
    );

    await expect(
      client.simulate({
        ...scenario.simulate_request!,
        confirmed_product: {
          ...scenario.simulate_request!.confirmed_product,
          confirmed_price_vnd: 6500000,
        },
      })
    ).rejects.toThrowError(DevMockNoMatchError);
  });

  it("surfaces validated 503 and 504 error fixtures as ApiClientError", async () => {
    const unavailClient = createMockClient("scenario_provider_unavailable");
    const scenario = getMockScenario("scenario_ready_within_reserve");

    await expect(unavailClient.analyze(scenario.analyze_request!)).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof ApiClientError &&
        err.status === 503 &&
        err.apiError.error.code === "PROVIDER_NOT_CONFIGURED" &&
        err.apiError.error.retryable === false
    );

    const timeoutClient = createMockClient("scenario_provider_timeout");
    await expect(timeoutClient.analyze(scenario.analyze_request!)).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof ApiClientError &&
        err.status === 504 &&
        err.apiError.error.code === "PROVIDER_TIMEOUT" &&
        err.apiError.error.retryable === true
    );
  });

  it("matches golden P0 budgetSummary & purchaseCheck fixtures strictly and rejects mismatches", async () => {
    const summaryScenario = getMockScenario("scenario_budget_summary_golden");
    const summaryClient = createMockClient("scenario_budget_summary_golden");

    const sumRes = await summaryClient.budgetSummary(
      summaryScenario.budget_summary_request!
    );
    expect(sumRes.total_income_vnd).toBe(8000000);
    expect(sumRes.total_expense_vnd).toBe(3200000);
    expect(sumRes.remaining_budget_vnd).toBe(1800000);

    await expect(
      summaryClient.budgetSummary({
        ...summaryScenario.budget_summary_request!,
        budget: {
          ...summaryScenario.budget_summary_request!.budget!,
          total_limit_vnd: 6000000,
        },
      })
    ).rejects.toThrowError(DevMockNoMatchError);

    const checkScenario = getMockScenario("scenario_purchase_check_golden");
    const checkClient = createMockClient("scenario_purchase_check_golden");

    const checkRes = await checkClient.purchaseCheck({
      ...checkScenario.purchase_check_request!,
      review_id: "rev_custom_override",
    });
    expect(checkRes.review_id).toBe("rev_custom_override");
    expect(checkRes.remaining_before_vnd).toBe(1800000);
    expect(checkRes.remaining_after_vnd).toBe(900000);
    expect(checkRes.category_remaining_after_vnd).toBe(-200000);

    await expect(
      checkClient.purchaseCheck({
        ...checkScenario.purchase_check_request!,
        confirmed_product: {
          ...checkScenario.purchase_check_request!.confirmed_product,
          confirmed_price_vnd: 950000,
        },
      })
    ).rejects.toThrowError(DevMockNoMatchError);
  });
});
