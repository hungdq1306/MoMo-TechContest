import { describe, expect, it } from "vitest";
import { buildPersona, daysInMonthIso, DEMO_PERSONAS } from "../demo/personas";

const byId = (id: string) => DEMO_PERSONAS.find((p) => p.id === id)!;

describe("Hồ sơ mẫu cho giám khảo", () => {
  it("có 8 hồ sơ với id duy nhất, Nam là một hồ sơ cả tháng để tua ngày", () => {
    expect(DEMO_PERSONAS).toHaveLength(8);
    expect(new Set(DEMO_PERSONAS.map((p) => p.id)).size).toBe(8);
    expect(byId("nam_ky_su").extra_checks?.[0].day).toBe(27);
  });

  for (const month of ["2026-12", "2027-01", "2027-02", "2027-04"]) {
    it(`tua mọi ngày trong tháng ${month}: khoản ≤ ngày giả lập, tiền không âm, ngày lương sau ngày giả lập`, () => {
      for (const persona of DEMO_PERSONAS.filter((p) => p.as_of_day)) {
        for (let day = 1; day <= daysInMonthIso(month); day++) {
          const built = buildPersona(persona, month, day);
          expect(built.asOfDate?.startsWith(month)).toBe(true);
          for (const e of built.entries) {
            if (e.occurred_on.startsWith(month)) expect(e.occurred_on <= built.asOfDate!).toBe(true);
          }
          if (built.draft.cashOnHandText) expect(built.draft.cashOnHandText.startsWith("-")).toBe(false);
          if (built.draft.nextPayday) expect(built.draft.nextPayday > built.asOfDate!).toBe(true);
          expect(new Set(built.entries.map((e) => e.entry_id)).size).toBe(built.entries.length);
        }
      }
    });
  }

  it("Nam: tua 3 ↔ 27 tính lại tiền đang có từ sổ", () => {
    const nam = byId("nam_ky_su");
    const early = buildPersona(nam, "2026-12", 3);
    const late = buildPersona(nam, "2026-12", 27);
    expect(early.draft.cashOnHandText).toBe("14.400.000");
    expect(late.draft.cashOnHandText).toBe("6.300.000");
    expect(early.entries.filter((e) => e.occurred_on.startsWith("2026-12"))).toHaveLength(3);
    expect(early.draft.nextPayday).toBe("2027-01-01");
    expect(early.draft.priceText).toBe("3.000.000");
  });

  it("qua ngày lương trong tháng thì lùi sang kỳ lương tháng sau", () => {
    const family = byId("gia_dinh_tre");
    expect(buildPersona(family, "2026-12", 20).draft.nextPayday).toBe("2026-12-25");
    expect(buildPersona(family, "2026-12", 25).draft.nextPayday).toBe("2027-01-25");
    expect(buildPersona(family, "2026-12").draft.cashOnHandText).toBe(""); // tính trên ngân sách
  });

  it("tháng 1 lấy sổ tháng trước của năm cũ", () => {
    const jan = buildPersona(byId("nam_ky_su"), "2027-01");
    expect(jan.entries.some((e) => e.occurred_on.startsWith("2026-12"))).toBe(true);
  });
});
