import { describe, it, expect } from "vitest";
import { formatSar, sarToHalalas, lineTotalHalalas, sumHalalas, formatQty } from "../money";

describe("formatSar", () => {
  it("formats whole riyals with two decimals", () => {
    expect(formatSar(800)).toBe("8.00 ر.س");
  });
  it("formats halalas", () => {
    expect(formatSar(895)).toBe("8.95 ر.س");
  });
  it("pads a single halala digit", () => {
    expect(formatSar(50)).toBe("0.50 ر.س");
  });
  it("handles zero", () => {
    expect(formatSar(0)).toBe("0.00 ر.س");
  });
  it("handles large values", () => {
    expect(formatSar(123456)).toBe("1234.56 ر.س");
  });
  it("handles negative values", () => {
    expect(formatSar(-475)).toBe("-4.75 ر.س");
  });
});

describe("sarToHalalas", () => {
  it("converts a decimal number", () => {
    expect(sarToHalalas(8.95)).toBe(895);
  });
  it("converts a string and rounds", () => {
    expect(sarToHalalas("12.5")).toBe(1250);
  });
  it("returns 0 for invalid input", () => {
    expect(sarToHalalas("abc")).toBe(0);
  });
});

describe("lineTotalHalalas", () => {
  it("multiplies by an integer quantity", () => {
    expect(lineTotalHalalas(895, 2)).toBe(1790);
  });
  it("multiplies by a half-kilo quantity and rounds", () => {
    expect(lineTotalHalalas(895, 0.5)).toBe(448);
  });
  it("multiplies by 1.5", () => {
    expect(lineTotalHalalas(1000, 1.5)).toBe(1500);
  });
  it("zero quantity yields zero", () => {
    expect(lineTotalHalalas(895, 0)).toBe(0);
  });
});

describe("sumHalalas", () => {
  it("sums values", () => {
    expect(sumHalalas([1790, 475, 0])).toBe(2265);
  });
  it("empty array is 0", () => {
    expect(sumHalalas([])).toBe(0);
  });
});

describe("formatQty", () => {
  it("formats integer step", () => {
    expect(formatQty(2, 1)).toBe("2");
  });
  it("formats half-step integer value", () => {
    expect(formatQty(2, 0.5)).toBe("2");
  });
  it("formats half-step decimal value", () => {
    expect(formatQty(1.5, 0.5)).toBe("1.5");
  });
});