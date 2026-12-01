import { describe, expect, it } from "vitest";
import { buildPersona, DEMO_PERSONAS } from "../demo/personas";

describe("Hồ sơ mẫu cho giám khảo", () => {
  it("có 8 hồ sơ với id duy nhất", () => {
    expect(DEMO_PERSONAS).toHaveLength(8);
    expect(new Set(DEMO_PERSONAS.map((p) => p.id)).size).toBe(8);
  });

  for (const month of ["2026-12", "2027-01", "2027-02", "2027-04"]) {
    it(`dựng ngày hợp lệ trong tháng ${month} (khớp quy tắc backend)`, () => {
      for (const persona of DEMO_PERSONAS) {
        const built = buildPersona(persona, month);
        const thisMonth = built.entries.filter((e) => e.occurred_on.startsWith(month));
        expect(thisMonth).toHaveLength(persona.entries.length);
        if (built.asOfDate) {
          expect(built.asOfDate.startsWith(month)).toBe(true);
          for (const e of thisMonth) expect(e.occurred_on <= built.asOfDate).toBe(true);
          if (built.draft.nextPayday) expect(built.draft.nextPayday > built.asOfDate).toBe(true);
        }
        for (const e of built.entries) expect(/^\d{4}-\d{2}-\d{2}$/.test(e.occurred_on)).toBe(true);
        expect(built.budget?.month ?? month).toBe(month);
        expect(new Set(built.entries.map((e) => e.entry_id)).size).toBe(built.entries.length);
      }
    });
  }

  it("clamp ngày lương 1 tháng sau và tháng trước năm cũ", () => {
    const nam = DEMO_PERSONAS.find((p) => p.id === "nam_dau_thang")!;
    const jan = buildPersona(nam, "2027-01");
    expect(jan.draft.nextPayday).toBe("2027-02-01");
    expect(jan.entries.some((e) => e.occurred_on.startsWith("2026-12"))).toBe(true);
    expect(jan.draft.priceText).toBe("3.000.000");
    expect(jan.draft.cashOnHandText).toBe("14.700.000");
  });
});
