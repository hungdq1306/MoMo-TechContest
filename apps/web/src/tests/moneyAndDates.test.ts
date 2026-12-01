import { describe, expect, it } from "vitest";
import {
  addMonthsAnchored,
  formatDateVi,
  isValidDateIso,
} from "../lib/dates";
import {
  formatVnd,
  formatVndInput,
  MAX_SAFE_VND,
  parseVndInput,
} from "../lib/money";

describe("parseVndInput & formatVnd (unknown vs 0)", () => {
  it("treats empty string as null (unknown), distinct from 0", () => {
    expect(parseVndInput("")).toEqual({ value: null, error: null });
    expect(parseVndInput("   ")).toEqual({ value: null, error: null });
    expect(parseVndInput("0")).toEqual({ value: 0, error: null });

    expect(formatVnd(null)).toBe("Chưa rõ");
    expect(formatVnd(undefined)).toBe("Chưa rõ");
    expect(formatVnd(0)).toBe("0 ₫");
    expect(formatVnd(-300000)).toBe("-300.000 ₫");
  });

  it("parses plain integers and Vietnamese dot-separated thousands without parseFloat", () => {
    expect(parseVndInput("1500000")).toEqual({ value: 1500000, error: null });
    expect(parseVndInput("1.500.000")).toEqual({ value: 1500000, error: null });
    expect(parseVndInput("6.000.000")).toEqual({ value: 6000000, error: null });
    expect(formatVndInput(6000000)).toBe("6.000.000");
    expect(formatVndInput(0)).toBe("0");
    expect(formatVndInput(null)).toBe("");
  });

  it("rejects decimals, comma formats, negatives, non-digits, and unsafe integers", () => {
    expect(parseVndInput("1.5").error).not.toBeNull();
    expect(parseVndInput("1,500,000").error).not.toBeNull();
    expect(parseVndInput("1.500,5").error).not.toBeNull();
    expect(parseVndInput("-1000").error).not.toBeNull();
    expect(parseVndInput("1500k").error).not.toBeNull();
    expect(parseVndInput(String(MAX_SAFE_VND + 10)).error).not.toBeNull();
  });
});

describe("date string handling (YYYY-MM-DD, no UTC shift)", () => {
  it("validates leap years and formats DD/MM/YYYY cleanly", () => {
    expect(isValidDateIso("2028-02-29")).toBe(true);
    expect(isValidDateIso("2027-02-29")).toBe(false);
    expect(formatDateVi("2027-02-05")).toBe("05/02/2027");
    expect(formatDateVi(null)).toBe("Chưa có");
  });

  it("clamps anchor day 31 on short months and restores 31 afterward", () => {
    expect(addMonthsAnchored("2028-01-31", 1, 31)).toBe("2028-02-29");
    expect(addMonthsAnchored("2028-01-31", 2, 31)).toBe("2028-03-31");
    expect(addMonthsAnchored("2027-01-31", 1, 31)).toBe("2027-02-28");
  });
});
