import { describe, expect, it } from "vitest";
import {
  getCalculator,
  getInitialInputs,
  validateCalculatorInputs,
} from "../lib/calculators";

describe("pipeline calculators", () => {
  it("calculates pipeline volume from the workbook gallons-per-foot relationship", () => {
    const calculator = getCalculator("pipe-capacity");
    const result = calculator.calculate({ od: 8.625, wall: 0.322, length: 5280 });
    expect(result.outputs[0].value).toBeCloseTo(7.981, 3);
    expect(result.outputs[1].value).toBeCloseTo(2.5988, 3);
    expect(result.outputs[2].value).toBeCloseTo(13722, 0);
  });

  it("converts water depth to gauge and absolute pressure", () => {
    const result = getCalculator("hydrostatic-pressure").calculate({ depth: 100 });
    expect(result.outputs[0].value).toBeCloseTo(43.3, 5);
    expect(result.outputs[1].value).toBeCloseTo(58, 5);
  });

  it("calculates pig trap min/max dimensions from x, y, and z", () => {
    const result = getCalculator("pig-trap-dimensions").calculate({
      nominal: 12,
      oversized: 16,
      pigLength: 48,
    });
    expect(result.outputs.map(({ value, unit }) => [value, unit])).toEqual([
      [12, "in (min) · 18 in (max)"],
      [66, "in (min) · 84 in (max)"],
      [8, "in (min) · 24 in (max)"],
      [64, "in (min) · 96 in (max)"],
    ]);
  });

  it("supplies valid initial values for each calculator field", () => {
    const calculator = getCalculator("gas-velocity");
    expect(getInitialInputs(calculator)).toEqual({
      flow: 85000,
      od: 42,
      wall: 0.5,
      pressure: 920,
      barometric: 14.7,
      temperature: 60,
    });
  });

  it("rejects a pipe wall that leaves no positive inside diameter", () => {
    const calculator = getCalculator("pipe-capacity");
    expect(validateCalculatorInputs(calculator, { od: 8, wall: 4, length: 5280 })).toContain(
      "inside diameter",
    );
  });
});
