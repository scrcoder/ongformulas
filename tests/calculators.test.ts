import { describe, expect, it } from "vitest";
import {
  calculators,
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
    expect(result.outputs.find(({ unit }) => unit === "gal/mi")?.value).toBeCloseTo(13722, 0);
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
    const gasCalculator = getCalculator("gas-velocity");
    expect(getInitialInputs(gasCalculator)).toEqual({
      flow: 85000,
      od: 42,
      wall: 0.5,
      pressure: 920,
      barometric: 14.7,
      temperature: 60,
    });

    for (const calculator of calculators) {
      const inputs = getInitialInputs(calculator);
      expect(validateCalculatorInputs(calculator, inputs), calculator.title).toBeNull();
      expect(
        calculator.calculate(inputs).outputs.every(({ value }) => Number.isFinite(value)),
        calculator.title,
      ).toBe(true);
    }
  });

  it("rejects a pipe wall that leaves no positive inside diameter", () => {
    const calculator = getCalculator("pipe-capacity");
    expect(validateCalculatorInputs(calculator, { od: 8, wall: 4, length: 5280 })).toContain(
      "inside diameter",
    );
  });

  it("calculates cylindrical and annular volumes with US customary outputs", () => {
    const cylinder = getCalculator("cylindrical-volume").calculate({ diameter: 12, length: 10 });
    expect(cylinder.outputs[0].value).toBeCloseTo(Math.PI * 2.5, 6);
    expect(cylinder.outputs[1].value).toBeCloseTo(Math.PI * 2.5 * 7.48052, 4);

    const annulus = getCalculator("annular-volume").calculate({
      outerDiameter: 12,
      innerDiameter: 6,
      length: 10,
    });
    expect(annulus.outputs[0].value).toBeCloseTo((Math.PI / 4) * 0.75 * 10, 6);
  });

  it("calculates liquid velocity and Darcy-Weisbach straight-pipe loss", () => {
    const velocity = getCalculator("liquid-flow-velocity").calculate({
      flow: 100,
      insideDiameter: 6,
    });
    expect(velocity.outputs[0].value).toBeCloseTo(1.135, 2);

    const lossCalculator = getCalculator("liquid-pressure-loss");
    const inputs = getInitialInputs(lossCalculator);
    const turbulent = lossCalculator.calculate(inputs);
    expect(turbulent.outputs[0].value).toBeGreaterThan(0);
    expect(turbulent.outputs[3].value).toBeGreaterThan(4000);
    expect(turbulent.outputs[4].value).toBeGreaterThan(0.01);
    expect(turbulent.outputs[4].value).toBeLessThan(0.1);

    const laminar = lossCalculator.calculate({ ...inputs, flow: 1 });
    expect(laminar.outputs[4].value).toBeCloseTo(64 / laminar.outputs[3].value, 8);
  });

  it("estimates pipe steel weight, external coating area, and trench quantities", () => {
    const steel = getCalculator("pipe-steel-weight").calculate({
      od: 8.625,
      wall: 0.322,
      length: 40,
      density: 490,
    });
    expect(steel.outputs[0].value).toBeGreaterThan(8);
    expect(steel.outputs[1].value).toBeGreaterThan(0);
    expect(steel.outputs[2].value).toBeCloseTo(steel.outputs[1].value * 40, 6);

    const coating = getCalculator("pipe-coating-area").calculate({
      od: 8.625,
      length: 100,
      coatingThickness: 0.1,
    });
    expect(coating.outputs[0].value).toBeCloseTo(Math.PI * (8.625 / 12) * 100, 6);
    expect(coating.outputs[1].value).toBeGreaterThan(0);

    const trench = getCalculator("trench-backfill-volume").calculate({
      length: 1000,
      width: 2,
      depth: 3,
      pipeDiameter: 12,
    });
    expect(trench.outputs[0].value).toBeCloseTo(6000 / 27, 6);
    expect(trench.outputs[2].value).toBeCloseTo((6000 - (Math.PI / 4) * 1000) / 27, 6);
  });

  it("calculates thermal expansion, pressure conversions, and hoop-stress screening", () => {
    const expansion = getCalculator("thermal-expansion").calculate({
      length: 1000,
      temperatureChange: 100,
      coefficient: 6.5,
    });
    expect(expansion.outputs[0].value).toBeCloseTo(7.8, 8);

    const pressure = getCalculator("pressure-conversion").calculate({
      gaugePressure: 100,
      barometricPressure: 14.7,
    });
    expect(pressure.outputs[0].value).toBeCloseTo(114.7, 8);
    expect(pressure.outputs[1].value).toBeCloseTo(689.4757, 4);

    const hoop = getCalculator("hoop-stress-screen").calculate({
      pressure: 600,
      od: 8.625,
      wall: 0.322,
      allowableStress: 30000,
    });
    expect(hoop.outputs[0].value).toBeCloseTo((600 * 8.625) / (2 * 0.322), 6);
    expect(hoop.outputs[2].value).toBeGreaterThan(0);
    expect(hoop.note).toContain("not MAOP");
  });

  it("rejects invalid annulus, pressure-loss, and trench geometries", () => {
    expect(
      validateCalculatorInputs(getCalculator("annular-volume"), {
        outerDiameter: 6,
        innerDiameter: 12,
        length: 10,
      }),
    ).toContain("Outer diameter");
    expect(
      validateCalculatorInputs(getCalculator("liquid-pressure-loss"), {
        ...getInitialInputs(getCalculator("liquid-pressure-loss")),
        viscosity: 0,
      }),
    ).toContain("viscosity");
    expect(
      validateCalculatorInputs(getCalculator("liquid-pressure-loss"), {
        ...getInitialInputs(getCalculator("liquid-pressure-loss")),
        roughness: 6,
        insideDiameter: 6,
      }),
    ).toContain("smaller than pipe inside diameter");
    expect(
      validateCalculatorInputs(getCalculator("trench-backfill-volume"), {
        length: 100,
        width: 1,
        depth: 2,
        pipeDiameter: 12,
      }),
    ).toContain("smaller than trench width");
  });
});
