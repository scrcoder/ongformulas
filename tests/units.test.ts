import { describe, expect, it } from "vitest";
import {
  fromDisplayValue,
  getUnitLabel,
  toDisplayDelta,
  toDisplayValue,
} from "../lib/units";

describe("unit display conversions", () => {
  it("converts pressure and pipe dimensions between US and metric", () => {
    expect(toDisplayValue(14.6959, "psia", "metric")).toBeCloseTo(101.325, 2);
    expect(getUnitLabel("psig", "metric")).toBe("kPa(g)");
    expect(toDisplayValue(8, "in", "metric")).toBeCloseTo(203.2, 8);
    expect(fromDisplayValue(203.2, "in", "metric")).toBeCloseTo(8, 8);
  });

  it("converts temperatures with offset and increments without offset", () => {
    expect(toDisplayValue(32, "°F", "metric")).toBeCloseTo(0, 8);
    expect(fromDisplayValue(100, "°F", "metric")).toBeCloseTo(212, 8);
    expect(toDisplayDelta(10, "°F", "metric")).toBeCloseTo(50 / 9, 8);
    expect(toDisplayValue(10, "Δ°F", "metric")).toBeCloseTo(50 / 9, 8);
    expect(fromDisplayValue(50 / 9, "Δ°F", "metric")).toBeCloseTo(10, 8);
  });

  it("converts standard gas flow using the stated MMSCFD basis", () => {
    expect(getUnitLabel("MMSCFD", "metric")).toBe("10³ m³/d");
    expect(toDisplayValue(1, "MMSCFD", "metric")).toBeCloseTo(28.3168466, 8);
    expect(fromDisplayValue(28.3168466, "MMSCFD", "metric")).toBeCloseTo(1, 8);
    expect(toDisplayValue(100, "hp", "metric")).toBeCloseTo(74.5699872, 8);
  });

  it("leaves dimensionless and unsupported units unchanged", () => {
    expect(getUnitLabel("factor", "metric")).toBe("factor");
    expect(toDisplayValue(0.72, "factor", "metric")).toBe(0.72);
    expect(getUnitLabel("bar(g)", "metric")).toBe("bar(g)");
  });
});
