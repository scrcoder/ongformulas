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

  it("keeps the free tier at 18 tools with the selected field essentials", () => {
    const freeIds = calculators.filter(({ access }) => access === "free").map(({ id }) => id);
    expect(calculators).toHaveLength(56);
    expect(freeIds).toHaveLength(18);
    expect(freeIds).toEqual(expect.arrayContaining([
      "pipe-capacity",
      "hydrostatic-pressure",
      "concrete-volume",
      "gas-velocity",
      "cylindrical-volume",
      "annular-volume",
      "liquid-flow-velocity",
      "pipe-steel-weight",
      "pipe-coating-area",
      "thermal-expansion",
      "trench-backfill-volume",
      "pressure-conversion",
      "welding-rod-quantity",
      "h2s-conversion",
      "gas-energy-conversion",
      "gauging-plate-sizing",
      "horizontal-tank-volume",
      "gas-z-factor",
    ]));
    expect(getCalculator("casing-clearance").access).toBe("pro");
    expect(getCalculator("pipe-buoyancy").access).toBe("pro");
    expect(getCalculator("hoop-stress-screen").access).toBe("pro");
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

  it("calculates workbook gas flow, linepack, and line-sizing examples", () => {
    const flow = getCalculator("gas-rate-time").calculate({
      flowRate: 85000,
      hours: 24,
      minutes: 0,
      targetVolume: 354000,
    });
    expect(flow.outputs[0].value).toBeCloseTo(85000, 5);
    expect(flow.outputs[1].value).toBeCloseTo(99.95294, 4);

    const storage = getCalculator("tank-gas-storage").calculate({
      tankVolume: 8000,
      fillPressure: 250,
      minimumPressure: 20,
      standardPressure: 13.65,
      meterPressure: 56,
      meterFlow: 20,
    });
    expect(storage.outputs[0].value).toBeCloseTo(18022.56, 1);
    expect(storage.outputs[1].value).toBeCloseTo(6123.08, 1);
    expect(storage.outputs[2].value).toBeCloseTo(2.94338, 4);

    const linepack = getCalculator("gas-linepack").calculate({
      od: 36,
      wall: 0.5,
      length: 760320,
      startingPressure: 200,
      endingPressure: 1050,
    });
    expect(linepack.outputs[0].value).toBeCloseTo(76622.16, 1);
    expect(linepack.outputs[1].value).toBeCloseTo(430857.22, 1);
    expect(linepack.outputs[2].value).toBeCloseTo(354235.06, 1);

    const sizing = getCalculator("gas-line-sizing").calculate({
      od: 4,
      wall: 0.237,
      startingPressure: 100,
      endingPressure: 60,
      barometricPressure: 14.1,
      length: 4,
    });
    expect(sizing.outputs[1].value).toBeCloseTo(950.88224, 4);
  });

  it("reproduces selected workbook pressure, blending, and materials estimates", () => {
    const pressure = getCalculator("pipeline-pressure-screens").calculate({
      smys: 42000,
      wall: 0.322,
      od: 8.625,
      designFactor: 0.5,
    });
    expect(pressure.outputs[0].value).toBeCloseTo(1568, 5);
    expect(pressure.outputs[2].value).toBeCloseTo(0.55, 5);
    expect(pressure.outputs[1].value).toBeCloseTo((2 * 42000 * 0.322 * 0.55) / 8.625, 5);

    const blend = getCalculator("gas-blending").calculate({
      startingVolume: 20000000,
      startingBtu: 1060,
      targetBtu: 1015,
      blendBtu: 950,
    });
    expect(blend.outputs[0].value).toBeCloseTo(13846153.846, 2);
    expect(blend.outputs[2].value).toBeCloseTo(blend.outputs[3].value, 3);

    const airBlend = getCalculator("gas-blending").calculate({
      startingVolume: 140000000,
      startingBtu: 1040,
      targetBtu: 1015,
      blendBtu: 0,
    });
    expect(airBlend.outputs[0].value).toBeCloseTo(3448275.862, 2);

    const tape = getCalculator("tape-coating").calculate({
      od: 4.5,
      length: 40,
      rollLength: 100,
      rollWidth: 4,
      overlapPercent: 25,
    });
    expect(tape.outputs[0].value).toBeCloseTo(47.124, 3);
    expect(tape.outputs[2].value).toBeCloseTo(1.88496, 4);
    expect(tape.outputs[3].value).toBe(2);
  });

  it("calculates workbook pump, nozzle, chemical, and conversion formulas", () => {
    const nozzle = getCalculator("nozzle-discharge").calculate({
      diameter: 2,
      pressure: 250,
      nozzleCount: 1,
    });
    expect(nozzle.outputs[0].value).toBeCloseTo(1853.3206, 3);

    const pump = getCalculator("piston-pump-capacity").calculate({
      diameter: 1,
      stroke: 4,
      pistonCount: 3,
      rpm: 400,
    });
    expect(pump.outputs[1].value).toBeCloseTo(16.31995, 4);

    const chemical = getCalculator("chemical-injection").calculate({
      od: 12.75,
      wall: 0.406,
      length: 100,
      ppm: 250,
      waterRate: 100,
      pumpVolume: 0.0019,
    });
    expect(chemical.outputs[1].value).toBeCloseTo((chemical.outputs[0].value * 250) / 1000000, 7);
    expect(chemical.outputs[5].value).toBeGreaterThan(0);

    const gel = getCalculator("gel-slug-sizing").calculate({ od: 12.75, wall: 0.406, length: 10 });
    expect(gel.outputs[0].value).toBeCloseTo(10 * (12.75 - 0.812) * 10, 6);
    expect(gel.outputs[2].value).toBeGreaterThan(0);

    const gaugingPlate = getCalculator("gauging-plate-sizing").calculate({
      od: 12.75,
      wall: 0.562,
      percent: 94,
    });
    expect(gaugingPlate.outputs[1].value).toBeCloseTo(10.92844, 5);

    const odorant = getCalculator("odorant-conversion").calculate({
      ppm: 10,
      poundsPerMmcf: 1,
      percent: 0.25,
      gallons: 1,
      pounds: 5,
    });
    expect(odorant.outputs[0].value).toBeCloseTo(10 / 4.1, 8);
    expect(odorant.outputs[4].value).toBeCloseTo(6.73, 8);

    const coupon = getCalculator("weld-coupon-strength").calculate({
      width1: 1.129,
      width2: 1.1245,
      thickness1: 0.281,
      thickness2: 0.275,
      gagePressure: 12000,
      multiplier: 2,
    });
    expect(coupon.outputs[3].value).toBeCloseTo(76619.4233, 3);

    const methanol = getCalculator("methanol-drying").calculate({ diameter: 42, length: 100 });
    expect(methanol.outputs[0].value).toBeCloseTo(420, 8);
    expect(methanol.outputs[1].value).toBeCloseTo(17640, 8);

    const h2s = getCalculator("h2s-conversion").calculate({ ppm: 38000, grains: 2.45 });
    expect(h2s.outputs[0].value).toBeCloseTo(2389.9371, 3);
    expect(h2s.outputs[1].value).toBeCloseTo(38.955, 5);

    const energy = getCalculator("gas-energy-conversion").calculate({
      mcf: 1,
      heatingValue: 900,
      mmbtu: 1,
    });
    expect(energy.outputs[0].value).toBeCloseTo(0.9, 8);
    expect(energy.outputs[1].value).toBeCloseTo(1000 / 900, 8);
  });

  it("uses explicit geometry for tank volume and pipe buoyancy", () => {
    const tank = getCalculator("horizontal-tank-volume").calculate({
      diameter: 45,
      length: 146,
      level: 22.5,
    });
    expect(tank.outputs[0].value).toBeCloseTo((Math.PI * 45 ** 2 * 146) / (4 * 231 * 2), 8);
    expect(tank.outputs[2].value).toBeCloseTo(50, 8);

    const buoyancy = getCalculator("pipe-buoyancy").calculate({
      od: 12.75,
      wall: 0.406,
      length: 100,
      coatingThickness: 5,
      steelDensity: 490,
      coatingDensity: 150,
      fluidDensity: 62.4,
    });
    expect(buoyancy.outputs[3].value).toBeLessThan(0);
    expect(buoyancy.outputs[4].value).toBeCloseTo(buoyancy.outputs[3].value * 100, 8);
  });

  it("rejects invalid workbook-derived sizing inputs", () => {
    expect(
      validateCalculatorInputs(getCalculator("gas-line-sizing"), {
        od: 4,
        wall: 0.237,
        startingPressure: 60,
        endingPressure: 100,
        barometricPressure: 14.1,
        length: 4,
      }),
    ).toContain("Starting absolute pressure");
    expect(
      validateCalculatorInputs(getCalculator("gas-blending"), {
        startingVolume: 1000,
        startingBtu: 1000,
        targetBtu: 1100,
        blendBtu: 900,
      }),
    ).toContain("strictly between");
    expect(
      validateCalculatorInputs(getCalculator("horizontal-tank-volume"), {
        diameter: 45,
        length: 146,
        level: 46,
      }),
    ).toContain("cannot exceed");
    expect(
      validateCalculatorInputs(getCalculator("tape-coating"), {
        od: 4.5,
        length: 40,
        rollLength: 100,
        rollWidth: 4,
        overlapPercent: 100,
      }),
    ).toContain("less than 100%");
    expect(
      validateCalculatorInputs(getCalculator("tank-gas-storage"), {
        tankVolume: 8000,
        fillPressure: 10,
        minimumPressure: 20,
        standardPressure: 13.65,
        meterPressure: 56,
        meterFlow: 20,
      }),
    ).toContain("fill pressure must exceed");
  });

  it("calculates compression, Z-factor, and code pressure screening outputs", () => {
    const staging = getCalculator("compression-staging").calculate(
      getInitialInputs(getCalculator("compression-staging")),
    );
    expect(staging.outputs[1].value).toBe(2);
    expect(staging.outputs[5].value).toBe(1);

    const compressor = getCalculator("compressor-horsepower").calculate(
      getInitialInputs(getCalculator("compressor-horsepower")),
    );
    expect(compressor.outputs[0].value).toBeGreaterThan(0);
    expect(compressor.outputs[3].value).toBeGreaterThan(compressor.outputs[2].value);

    const zFactor = getCalculator("gas-z-factor").calculate(
      getInitialInputs(getCalculator("gas-z-factor")),
    );
    expect(zFactor.outputs[0].value).toBeGreaterThan(0.5);
    expect(zFactor.outputs[0].value).toBeLessThan(1.5);

    const maop = getCalculator("gas-maop-screen").calculate({
      smys: 52000,
      od: 12.75,
      wall: 0.375,
      designFactor: 0.72,
      jointFactor: 1,
      temperatureFactor: 1,
    });
    expect(maop.outputs[0].value).toBeCloseTo((2 * 52000 * 0.375 / 12.75) * 0.72, 8);
    expect(maop.note).toContain("not a code-compliant MAOP");
  });

  it("calculates construction quantities and rejects invalid advanced geometry", () => {
    const hdd = getCalculator("hdd-pullback").calculate({
      boreDiameter: 24,
      pipeDiameter: 16,
      length: 1000,
      excess: 20,
      pipeWeight: 100,
      dragFactor: 0.25,
    });
    expect(hdd.outputs[1].value).toBeGreaterThan(hdd.outputs[0].value);
    expect(hdd.outputs[2].value).toBe(25000);

    expect(
      validateCalculatorInputs(getCalculator("orifice-gas-meter"), {
        ...getInitialInputs(getCalculator("orifice-gas-meter")),
        orifice: 5,
      }),
    ).toContain("smaller than the meter tube");
    expect(
      validateCalculatorInputs(getCalculator("corrosion-b31g-screen"), {
        ...getInitialInputs(getCalculator("corrosion-b31g-screen")),
        depth: 0.5,
      }),
    ).toContain("less than the nominal wall");
  });
});
