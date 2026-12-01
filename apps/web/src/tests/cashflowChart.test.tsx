import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { CashflowChart } from "../components/CashflowChart";
import { getMockScenario } from "../fixtures/scenarios";

afterEach(() => {
  cleanup();
});

describe("CashflowChart component", () => {
  it("renders month-end title, reserve floor pill, and all 5 interactive series chips for ready scenario", () => {
    const scenario = getMockScenario("scenario_ready_within_reserve");
    const sim = scenario.simulate_response;
    if (!sim) throw new Error("Expected simulate_response fixture");

    render(
      <CashflowChart
        plans={sim.plans}
        reserveFloorVnd={sim.reserve_floor_vnd}
      />
    );

    expect(
      screen.getByText("Số dư cuối tháng theo năm phương án (VND)")
    ).toBeTruthy();
    expect(screen.getByText(/Mức dự phòng:/i)).toBeTruthy();
    expect(screen.getByRole("button", { name: /Chưa mua/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Trả thẳng/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Trả sau 1 kỳ/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Trả góp 3 kỳ/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Trả góp 6 kỳ/i })).toBeTruthy();

    const payLaterChip = screen.getByRole("button", { name: /Trả sau 1 kỳ/i });
    expect(payLaterChip.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(payLaterChip);
    expect(payLaterChip.getAttribute("aria-pressed")).toBe("true");

    fireEvent.click(screen.getByRole("button", { name: /Hiện tất cả/i }));
    expect(payLaterChip.getAttribute("aria-pressed")).toBe("false");
  });

  it("omits incomplete_terms plans from chart lines and states non-ready plans explicitly", () => {
    const scenario = getMockScenario("scenario_incomplete_terms_missing_fee");
    const sim = scenario.simulate_response;
    if (!sim) throw new Error("Expected simulate_response fixture");

    render(
      <CashflowChart
        plans={sim.plans}
        reserveFloorVnd={sim.reserve_floor_vnd}
      />
    );

    expect(
      screen.getByText(/Không vẽ đường cho phương án chưa đủ điều kiện:/i)
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: /Chưa mua/i })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Trả sau 1 kỳ/i })).toBeNull();
  });

  it("renders honest empty message when no plan has ready month_summaries", () => {
    const scenario = getMockScenario("scenario_ready_within_reserve");
    const sim = scenario.simulate_response;
    if (!sim) throw new Error("Expected simulate_response fixture");
    const incompleteOnly = sim.plans.map((p) => ({
      ...p,
      status: "incomplete_terms" as const,
      month_summaries: [],
    }));

    render(<CashflowChart plans={incompleteOnly} reserveFloorVnd={5_000_000} />);

    expect(
      screen.getByText(
        /Chưa có chuỗi số dư cuối tháng ở trạng thái sẵn sàng/i
      )
    ).toBeTruthy();
  });
});
