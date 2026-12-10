import type { CalculatorDefinition, CalculatorField, CalculatorId } from "./calculators";

const R_UNIVERSAL = 1545.349;
const MW_AIR = 28.967;
const GC = 32.174;
const P_STD = 14.696;
const T_STD_R = 519.67;

function field(
  id: string,
  label: string,
  unit: string,
  defaultValue: number,
  step = 0.1,
  min = 0,
): CalculatorField {
  return { id, label, unit, defaultValue, step, min };
}

function result(
  outputs: { label: string; value: number; unit: string }[],
  equation: string,
  steps: string[],
  note?: string,
) {
  return { outputs, equation, steps, note };
}

function suttonCriticals(sg: number) {
  return {
    temperature: 169.2 + 349.5 * sg - 74 * sg ** 2,
    pressure: 756.8 - 131 * sg - 3.6 * sg ** 2,
  };
}

function hallYarborough(sg: number, pressurePsia: number, temperatureF: number) {
  const critical = suttonCriticals(sg);
  const temperatureR = temperatureF + 459.67;
  const reducedTemperature = temperatureR / critical.temperature;
  const reducedPressure = pressurePsia / critical.pressure;
  const t = 1 / reducedTemperature;
  const a = 0.06125 * t * Math.exp(-1.2 * (1 - t) ** 2);
  const b = t * (14.76 - 9.76 * t + 4.58 * t ** 2);
  const c = t * (90.7 - 242.2 * t + 42.4 * t ** 2);
  const d = 2.18 + 2.82 * t;
  const target = a * reducedPressure;
  let y = Math.max(0.0001, Math.min(0.95, 0.0125 * reducedPressure * t * Math.exp(-1.2 * (1 - t) ** 2)));
  for (let i = 0; i < 80; i += 1) {
    const oneMinusY = 1 - y;
    const f = -target + (y + y ** 2 + y ** 3 - y ** 4) / oneMinusY ** 3 - b * y ** 2 + c * y ** d;
    const derivative =
      (1 + 4 * y + 4 * y ** 2 - 4 * y ** 3 + y ** 4) / oneMinusY ** 4 -
      2 * b * y +
      c * d * y ** (d - 1);
    if (!Number.isFinite(derivative) || Math.abs(derivative) < 1e-12) break;
    const next = Math.max(1e-8, Math.min(0.999, y - f / derivative));
    if (Math.abs(next - y) < 1e-10) {
      y = next;
      break;
    }
    y = next;
  }
  const z = a * reducedPressure / y;
  return { z, reducedTemperature, reducedPressure, y };
}

function standardToActualCfm(flowMmscfd: number, pressurePsia: number, temperatureF: number, z: number) {
  return (flowMmscfd * 1_000_000 / 1440) *
    (P_STD / pressurePsia) *
    ((temperatureF + 459.67) / T_STD_R) *
    z;
}

function compressorHorsepower(): CalculatorDefinition {
  const fields = [
    field("flow", "Standard gas flow", "MMSCFD", 10, 0.1, 0.001),
    field("suctionPressure", "Suction pressure", "psia", 100, 1, 1),
    field("dischargePressure", "Discharge pressure", "psia", 500, 1, 1),
    field("suctionTemperature", "Suction temperature", "°F", 60, 1, -459),
    field("gasGravity", "Gas specific gravity (air = 1)", "ratio", 0.65, 0.01, 0.1),
    field("k", "Heat capacity ratio, k = Cp/Cv", "ratio", 1.3, 0.01, 1.001),
    field("polytropicN", "Polytropic exponent, n", "ratio", 1.25, 0.01, 1.001),
    field("isentropicEfficiency", "Isentropic efficiency", "%", 78, 1, 1),
    field("polytropicEfficiency", "Polytropic efficiency", "%", 78, 1, 1),
    field("mechanicalEfficiency", "Mechanical efficiency", "%", 96, 1, 1),
  ];
  return {
    id: "compressor-horsepower",
    title: "Compressor Horsepower",
    category: "Compression & Gas Processing",
    description: "Estimate isentropic and polytropic compressor power from inlet conditions and standard flow.",
    access: "pro",
    fields,
    calculate(inputs) {
      const suction = inputs.suctionPressure;
      const ratio = inputs.dischargePressure / suction;
      const z = hallYarborough(inputs.gasGravity, suction, inputs.suctionTemperature).z;
      const flow = standardToActualCfm(inputs.flow, suction, inputs.suctionTemperature, z);
      const k = inputs.k;
      const n = inputs.polytropicN;
      const mechanical = inputs.mechanicalEfficiency / 100;
      const isentropicIdeal = (k / (k - 1)) * suction * 144 * flow / 33000 *
        (ratio ** ((k - 1) / k) - 1);
      const polytropicIdeal = (n / (n - 1)) * suction * 144 * flow / 33000 *
        (ratio ** ((n - 1) / n) - 1);
      const isentropicBrake = isentropicIdeal / (inputs.isentropicEfficiency / 100 * mechanical);
      const polytropicBrake = polytropicIdeal / (inputs.polytropicEfficiency / 100 * mechanical);
      return result(
        [
          { label: "Inlet actual flow", value: flow, unit: "ACFM" },
          { label: "Compression ratio", value: ratio, unit: "ratio" },
          { label: "Isentropic ideal power", value: isentropicIdeal, unit: "hp" },
          { label: "Isentropic brake horsepower", value: isentropicBrake, unit: "hp" },
          { label: "Polytropic ideal power", value: polytropicIdeal, unit: "hp" },
          { label: "Polytropic brake horsepower", value: polytropicBrake, unit: "hp" },
          { label: "Estimated suction compressibility factor", value: z, unit: "ratio" },
        ],
        "Z₁ from Sutton + Hall–Yarborough; Q₁ = Qstd × (Pstd/P₁) × (T₁/Tstd) × Z₁; H = [m/(m−1)]P₁Q₁/33000 × [r^((m−1)/m)−1]; BHP = H/(η × ηmech)",
        [
          `Estimate suction Z=${z.toFixed(4)} from gas gravity and suction conditions; convert standard flow to ${flow.toFixed(1)} ACFM.`,
          `Calculate pressure ratio: ${ratio.toFixed(3)}.`,
          `Apply k for isentropic power and n for polytropic power, then divide by the entered efficiencies.`,
        ],
        "Ideal-gas screening estimate. It omits detailed gas composition, real-gas enthalpy, compressor maps, driver losses, and vendor corrections.",
      );
    },
  };
}

function compressionStaging(): CalculatorDefinition {
  return {
    id: "compression-staging",
    title: "Compression Ratio & Staging",
    category: "Compression & Gas Processing",
    description: "Estimate stage count and equalized per-stage pressure ratio using a selected ratio limit.",
    access: "pro",
    fields: [
      field("suction", "Suction pressure", "psia", 100, 1, 1),
      field("discharge", "Final discharge pressure", "psia", 900, 1, 1),
      field("maxRatio", "Maximum selected ratio per stage", "ratio", 3, 0.1, 1.01),
      field("suctionTemperature", "Suction temperature", "°F", 60, 1, -459),
      field("k", "Heat capacity ratio, k", "ratio", 1.3, 0.01, 1.001),
      field("intercoolerLimit", "Selected interstage temperature limit", "°F", 120, 1, -459),
    ],
    calculate(inputs) {
      const ratio = inputs.discharge / inputs.suction;
      const stages = Math.max(1, Math.ceil(Math.log(ratio) / Math.log(inputs.maxRatio) - 1e-12));
      const perStage = ratio ** (1 / stages);
      const stageOutletTemperature =
        (inputs.suctionTemperature + 459.67) * perStage ** ((inputs.k - 1) / inputs.k) - 459.67;
      const coolingIndicated = stages > 1 && stageOutletTemperature > inputs.intercoolerLimit;
      const recommendation = stages > 1
        ? coolingIndicated ? "Multi-stage; interstage cooling indicated" : "Multi-stage; check interstage cooling"
        : stageOutletTemperature > inputs.intercoolerLimit
          ? "Single-stage by ratio; aftercooler limit exceeded"
          : "Single-stage by selected ratio and temperature screen";
      return result(
        [
          { label: "Overall compression ratio", value: ratio, unit: "ratio" },
          { label: "Recommended minimum stages", value: stages, unit: "stages" },
          { label: "Equalized ratio per stage", value: perStage, unit: "ratio" },
          { label: "Estimated stage discharge temperature", value: stageOutletTemperature, unit: "°F" },
          { label: "Per-stage pressure ratio limit", value: inputs.maxRatio, unit: "ratio" },
          { label: "Interstage cooling indicated (1 = yes)", value: coolingIndicated ? 1 : 0, unit: "status" },
        ],
        "Overall ratio = Pd/Ps; N = ceil[ln(overall ratio)/ln(maximum stage ratio)]; Tstage = Ts × rstage^((k−1)/k)",
        [
          `Overall ratio is ${ratio.toFixed(2)}.`,
          `At the selected maximum ratio of ${inputs.maxRatio.toFixed(2)}, at least ${stages} stage(s) are indicated.`,
          `Equalized stage ratio is approximately ${perStage.toFixed(2)}.`,
          `Estimated per-stage discharge temperature is ${stageOutletTemperature.toFixed(1)} °F; recommendation: ${recommendation}.`,
        ],
        `Screening recommendation only. Selected temperature threshold: ${inputs.intercoolerLimit} °F. Confirm real-gas discharge temperature, cooler approach, gas properties, surge limits, and OEM design before selecting stages.`,
      );
    },
  };
}

function compressorDischargeTemperature(): CalculatorDefinition {
  return {
    id: "compressor-discharge-temperature",
    title: "Compressor Discharge Temperature",
    category: "Compression & Gas Processing",
    description: "Estimate adiabatic and polytropic discharge temperature from pressure ratio.",
    access: "pro",
    fields: [
      field("suctionTemperature", "Suction temperature", "°F", 60, 1, -459),
      field("suctionPressure", "Suction pressure", "psia", 100, 1, 1),
      field("dischargePressure", "Discharge pressure", "psia", 500, 1, 1),
      field("k", "Heat capacity ratio, k", "ratio", 1.3, 0.01, 1.001),
      field("n", "Polytropic exponent, n", "ratio", 1.25, 0.01, 1.001),
      field("temperatureLimit", "Selected coating / process temperature limit", "°F", 180, 1, -459),
    ],
    calculate(inputs) {
      const ratio = inputs.dischargePressure / inputs.suctionPressure;
      const suctionR = inputs.suctionTemperature + 459.67;
      const adiabaticF = suctionR * ratio ** ((inputs.k - 1) / inputs.k) - 459.67;
      const polytropicF = suctionR * ratio ** ((inputs.n - 1) / inputs.n) - 459.67;
      return result(
        [
          { label: "Pressure ratio", value: ratio, unit: "ratio" },
          { label: "Isentropic discharge temperature", value: adiabaticF, unit: "°F" },
          { label: "Polytropic discharge temperature", value: polytropicF, unit: "°F" },
          { label: "Selected temperature limit", value: inputs.temperatureLimit, unit: "°F" },
          { label: "Adiabatic margin to limit", value: inputs.temperatureLimit - adiabaticF, unit: "°F" },
        ],
        "T₂ = T₁ × (P₂/P₁)^((m−1)/m), with absolute temperature; m = k for isentropic or n for polytropic",
        [
          `Pressure ratio: ${ratio.toFixed(3)}.`,
          `Isentropic estimate: ${adiabaticF.toFixed(1)} °F.`,
          `Polytropic estimate: ${polytropicF.toFixed(1)} °F.`,
        ],
        "Temperature screen only; real-gas properties, efficiency, heat transfer, composition, and coating manufacturer limits must be evaluated separately.",
      );
    },
  };
}

function acfmCylinderSizing(): CalculatorDefinition {
  return {
    id: "acfm-cylinder-sizing",
    title: "ACFM & Volumetric Efficiency",
    category: "Compression & Gas Processing",
    description: "Convert standard flow to inlet ACFM and estimate required swept displacement.",
    access: "pro",
    fields: [
      field("flow", "Standard gas flow", "MMSCFD", 10, 0.1, 0.001),
      field("pressure", "Inlet pressure", "psia", 100, 1, 1),
      field("temperature", "Inlet temperature", "°F", 60, 1, -459),
      field("z", "Inlet compressibility factor, Z", "ratio", 0.9, 0.01, 0.01),
      field("volumetricEfficiency", "Volumetric efficiency", "%", 85, 1, 1),
    ],
    calculate(inputs) {
      const acfm = standardToActualCfm(inputs.flow, inputs.pressure, inputs.temperature, inputs.z);
      const displacement = acfm / (inputs.volumetricEfficiency / 100);
      return result(
        [
          { label: "Inlet actual flow", value: acfm, unit: "ACFM" },
          { label: "Required swept displacement", value: displacement, unit: "ACFM" },
          { label: "Volumetric efficiency", value: inputs.volumetricEfficiency, unit: "%" },
        ],
        "Qactual = Qstd × (Pstd/Pin) × (Tin/Tstd) × Zin; swept displacement = Qactual/volumetric efficiency",
        [
          `Convert ${inputs.flow} MMSCFD to inlet conditions: ${acfm.toFixed(1)} ACFM.`,
          `Divide by volumetric efficiency to estimate ${displacement.toFixed(1)} ACFM swept displacement.`,
        ],
        "Screening conversion only. Confirm base conditions, valve losses, clearance, speed, unloading, and OEM cylinder limits.",
      );
    },
  };
}

function gasZFactor(): CalculatorDefinition {
  return {
    id: "gas-z-factor",
    title: "Gas Compressibility (Z-Factor)",
    category: "Compression & Gas Processing",
    description: "Estimate natural-gas Z using Sutton pseudo-critical properties and Hall–Yarborough.",
    access: "free",
    fields: [
      field("gasGravity", "Gas specific gravity (air = 1)", "ratio", 0.65, 0.01, 0.1),
      field("pressure", "Absolute pressure", "psia", 1000, 1, 1),
      field("temperature", "Gas temperature", "°F", 100, 1, -459),
    ],
    calculate(inputs) {
      const { z, reducedTemperature, reducedPressure } = hallYarborough(
        inputs.gasGravity,
        inputs.pressure,
        inputs.temperature,
      );
      return result(
        [
          { label: "Estimated compressibility factor, Z", value: z, unit: "ratio" },
          { label: "Pseudo-reduced temperature", value: reducedTemperature, unit: "ratio" },
          { label: "Pseudo-reduced pressure", value: reducedPressure, unit: "ratio" },
        ],
        "Sutton pseudocritical properties + Hall–Yarborough implicit Z correlation",
        [
          `Estimate pseudocritical temperature and pressure from gas gravity.`,
          `Calculate reduced conditions: Tr = ${(reducedTemperature).toFixed(3)}, Pr = ${reducedPressure.toFixed(3)}.`,
          `Solve the Hall–Yarborough reduced-density equation iteratively; estimated Z = ${z.toFixed(4)}.`,
        ],
        "Correlation estimate for gas mixtures. It does not replace compositional EOS/PVT analysis; sour gas, unusual compositions, and near-critical conditions require specialist validation.",
      );
    },
  };
}

function makePressureCodeScreen(id: CalculatorId, name: string, category: string, code: string): CalculatorDefinition {
  return {
    id,
    title: name,
    category,
    description: `Barlow-based ${code} pressure-capacity screen with user-selected design factors.`,
    access: "pro",
    fields: [
      field("smys", "Specified minimum yield strength", "psi", 52000, 100, 1),
      field("od", "Pipe outside diameter", "in", 12.75, 0.01, 0.01),
      field("wall", "Nominal wall thickness", "in", 0.375, 0.001, 0.001),
      field("designFactor", "Design factor, F", "ratio", 0.72, 0.01, 0.01),
      field("jointFactor", "Longitudinal joint factor, E", "ratio", 1, 0.01, 0.01),
      field("temperatureFactor", "Temperature derating factor, T", "ratio", 1, 0.01, 0.01),
    ],
    calculate(inputs) {
      const pressure = 2 * inputs.smys * inputs.wall / inputs.od *
        inputs.designFactor * inputs.jointFactor * inputs.temperatureFactor;
      return result(
        [{ label: "Calculated pressure screen", value: pressure, unit: "psi" }],
        "P = 2 × SMYS × t / D × F × E × T",
        [
          `Barlow base term: 2 × ${inputs.smys} × ${inputs.wall} / ${inputs.od}.`,
          `Apply selected factors F=${inputs.designFactor}, E=${inputs.jointFactor}, T=${inputs.temperatureFactor}.`,
          `Screening pressure = ${pressure.toFixed(1)} psi.`,
        ],
        `Preliminary ${code} engineering screen only. This is not a code-compliant MAOP/MOP determination. Verify code edition, location/class factors, seam and manufacturing allowances, corrosion, loads, material records, and jurisdictional requirements with a qualified engineer.`,
      );
    },
  };
}

function hydrotestSqueeze(): CalculatorDefinition {
  return {
    id: "hydrotest-squeeze",
    title: "Hydrotest Squeeze & Temperature",
    category: "Pipeline Design & Integrity",
    description: "Approximate pressurization water volume and pressure change from temperature swing.",
    access: "pro",
    fields: [
      field("od", "Pipe outside diameter", "in", 24, 0.1, 0.1),
      field("wall", "Wall thickness", "in", 0.5, 0.01, 0.01),
      field("length", "Test section length", "mi", 10, 0.1, 0.001),
      field("startPressure", "Starting pressure", "psig", 0, 1, 0),
      field("targetPressure", "Target test pressure", "psig", 1500, 1, 0),
      field("temperatureChange", "Water / pipe temperature change", "Δ°F", 10, 0.1, -100),
      field("waterBulkModulus", "Water bulk modulus", "psi", 320000, 1000, 1),
      field("steelModulus", "Steel elastic modulus", "psi", 29000000, 100000, 1),
      field("poisson", "Poisson ratio", "ratio", 0.3, 0.01, 0),
    ],
    calculate(inputs) {
      const id = inputs.od - 2 * inputs.wall;
      const volumeGal = Math.PI / 4 * (id / 12) ** 2 * inputs.length * 5280 * 7.48052;
      const pressureRise = inputs.targetPressure - inputs.startPressure;
      const compliance = 1 / inputs.waterBulkModulus +
        id / inputs.wall / inputs.steelModulus * (1.25 - inputs.poisson);
      const squeeze = volumeGal * pressureRise * compliance;
      const thermalPressure = (0.00012 - 3 * 6.5e-6) * inputs.temperatureChange / compliance;
      return result(
        [
          { label: "Internal test-section volume", value: volumeGal, unit: "gal" },
          { label: "Approximate pressure-up water", value: squeeze, unit: "gal" },
          { label: "Approximate pressure swing from temperature", value: thermalPressure, unit: "psi" },
        ],
        "ΔV ≈ V × ΔP × [1/Kwater + D/(tE)(1.25−ν)]; ΔPthermal ≈ (αwater−3αsteel)ΔT/compliance",
        [
          `Internal diameter: ${id.toFixed(3)} in; section volume: ${volumeGal.toFixed(0)} gal.`,
          `Pressure rise: ${pressureRise.toFixed(1)} psi; estimated elastic/compressibility makeup: ${squeeze.toFixed(1)} gal.`,
          `Temperature contribution for the entered ΔT: ${thermalPressure.toFixed(1)} psi.`,
        ],
        "Approximation assumes uniform pipe and water properties, small elastic strain, and no elevation/static head, entrained air, leaks, restraint variation, or transient effects. Use an approved hydrotest procedure and pressure limits.",
      );
    },
  };
}

function corrosionB31G(): CalculatorDefinition {
  return {
    id: "corrosion-b31g-screen",
    title: "Corrosion Remaining Strength Screen",
    category: "Pipeline Design & Integrity",
    description: "Compare simplified original and modified B31G corrosion pressure-retention estimates.",
    access: "pro",
    fields: [
      field("smys", "Specified minimum yield strength", "psi", 52000, 100, 1),
      field("od", "Pipe outside diameter", "in", 24, 0.1, 0.1),
      field("wall", "Nominal wall thickness", "in", 0.5, 0.01, 0.01),
      field("depth", "Maximum corrosion depth", "in", 0.15, 0.001, 0.001),
      field("length", "Corrosion length", "in", 6, 0.1, 0.01),
      field("designFactor", "Reference design factor", "ratio", 0.72, 0.01, 0.01),
    ],
    calculate(inputs) {
      const depthRatio = inputs.depth / inputs.wall;
      const z = inputs.length ** 2 / (inputs.od * inputs.wall);
      const mOriginal = Math.sqrt(1 + 0.8 * z);
      const mModified = z <= 50
        ? Math.sqrt(1 + 0.6275 * z - 0.003375 * z ** 2)
        : 0.032 * z + 3.3;
      const base = 2 * inputs.smys * inputs.wall / inputs.od * inputs.designFactor;
      const rsfOriginal = (1 - (2 / 3) * depthRatio) /
        (1 - (2 / 3) * depthRatio / mOriginal);
      const rsfModified = (1 - 0.85 * depthRatio) /
        (1 - 0.85 * depthRatio / mModified);
      return result(
        [
          { label: "Original B31G remaining-strength factor", value: rsfOriginal, unit: "ratio" },
          { label: "Original B31G pressure screen", value: base * rsfOriginal, unit: "psi" },
          { label: "Modified B31G remaining-strength factor", value: rsfModified, unit: "ratio" },
          { label: "Modified B31G pressure screen", value: base * rsfModified, unit: "psi" },
          { label: "Depth / wall ratio", value: depthRatio, unit: "%" },
        ],
        "Original B31G: M = √(1+0.8L²/Dt), RSF = (1−(2/3)d/t)/(1−(2/3)(d/t)/M); modified B31G uses its M and 0.85d/t terms",
        [
          `Relative defect length z = ${z.toFixed(3)}; depth-to-wall ratio = ${(depthRatio * 100).toFixed(1)}%.`,
          `Reference Barlow pressure at selected design factor: ${base.toFixed(1)} psi.`,
          `Apply each simplified remaining-strength factor to the reference pressure.`,
        ],
        "Preliminary corrosion screen only, not a repair/derating decision. Requires qualified defect sizing, interaction rules, material data, pressure history, applicable B31G edition, and engineering review; do not use for immediate operating authorization.",
      );
    },
  };
}

function bendRadiusMiter(): CalculatorDefinition {
  return {
    id: "bend-radius-miter",
    title: "Field Bend Radius & Miter Angles",
    category: "Pipeline Design & Integrity",
    description: "Estimate a selected OD-multiple cold-bend radius and deflection per miter.",
    access: "pro",
    fields: [
      field("od", "Pipe outside diameter", "in", 12.75, 0.01, 0.01),
      field("radiusFactor", "Selected minimum radius factor", "ratio", 18, 0.5, 1),
      field("totalAngle", "Total bend deflection", "°", 90, 1, 0),
      field("miterCount", "Number of miter joints", "count", 4, 1, 1),
    ],
    calculate(inputs) {
      const radius = inputs.od * inputs.radiusFactor;
      const angle = inputs.totalAngle / inputs.miterCount;
      return result(
        [
          { label: "Selected minimum cold-bend radius", value: radius, unit: "in" },
          { label: "Radius", value: radius / 12, unit: "ft" },
          { label: "Deflection per miter joint", value: angle, unit: "°" },
        ],
        "Selected bend radius = OD × user-selected radius factor; miter deflection = total angle / joint count",
        [
          `Apply the entered factor ${inputs.radiusFactor.toFixed(1)} to OD ${inputs.od} in.`,
          `Divide ${inputs.totalAngle.toFixed(1)}° total deflection across ${inputs.miterCount} joints.`,
        ],
        "The radius factor is user-selected; verify applicable code, wall thickness, grade, ovality, strain limits, coating, and project specifications. Miter geometry is not a fabrication approval.",
      );
    },
  };
}

function pipeSpanSpacing(): CalculatorDefinition {
  return {
    id: "pipe-span-spacing",
    title: "Above-Ground Pipe Span",
    category: "Pipeline Design & Integrity",
    description: "Estimate simple-support span limits from bending stress and midspan deflection.",
    access: "pro",
    fields: [
      field("od", "Pipe outside diameter", "in", 12.75, 0.01, 0.01),
      field("wall", "Wall thickness", "in", 0.375, 0.001, 0.001),
      field("steelDensity", "Steel density", "lb/ft³", 490, 1, 1),
      field("fluidDensity", "Internal fluid density", "lb/ft³", 62.4, 0.1, 0),
      field("allowableStress", "Selected allowable bending stress", "psi", 18000, 100, 1),
      field("deflectionLimit", "Selected deflection limit", "in", 0.5, 0.1, 0.01),
      field("elasticModulus", "Steel elastic modulus", "psi", 29000000, 100000, 1),
    ],
    calculate(inputs) {
      const inner = inputs.od - 2 * inputs.wall;
      const steelArea = Math.PI / 4 * (inputs.od ** 2 - inner ** 2);
      const fluidArea = Math.PI / 4 * inner ** 2;
      const weightLbFt = steelArea / 144 * inputs.steelDensity + fluidArea / 144 * inputs.fluidDensity;
      const weightLbIn = weightLbFt / 12;
      const inertia = Math.PI / 64 * (inputs.od ** 4 - inner ** 4);
      const stressSpan = Math.sqrt(16 * inputs.allowableStress * inertia / (weightLbIn * inputs.od));
      const deflectionSpan = (inputs.deflectionLimit * 384 * inputs.elasticModulus * inertia /
        (5 * weightLbIn)) ** 0.25;
      const governing = Math.min(stressSpan, deflectionSpan) / 12;
      return result(
        [
          { label: "Combined pipe + contents weight", value: weightLbFt, unit: "lb/ft" },
          { label: "Stress-limited span", value: stressSpan / 12, unit: "ft" },
          { label: "Deflection-limited span", value: deflectionSpan / 12, unit: "ft" },
          { label: "Lower screening span", value: governing, unit: "ft" },
        ],
        "w = pipe weight + contents weight; σ = wL²D/(16I); δ = 5wL⁴/(384EI); choose lower span",
        [
          `Calculate pipe and contents weight: ${weightLbFt.toFixed(2)} lb/ft.`,
          `Simple-support bending stress limit gives ${ (stressSpan / 12).toFixed(2)} ft.`,
          `Deflection limit gives ${(deflectionSpan / 12).toFixed(2)} ft; the lower estimate governs.`,
        ],
        "Uniform-load, straight, simple-support estimate. Excludes wind, thermal loads, support settlement, dynamic/vibration, concentrated loads, code stress combinations, corrosion, and local buckling. Have a qualified engineer verify support design.",
      );
    },
  };
}

function hydrateInhibitor(): CalculatorDefinition {
  return {
    id: "hydrate-inhibitor",
    title: "Hydrate Inhibitor Dose (Hammerschmidt)",
    category: "Flow Assurance & Field Operations",
    description: "Estimate methanol-equivalent depression and inhibitor rate from a supplied hydrate temperature.",
    access: "pro",
    fields: [
      field("hydrateTemperature", "Hydrate equilibrium temperature", "°F", 60, 1, -459),
      field("operatingTemperature", "Minimum operating temperature", "°F", 35, 1, -459),
      field("waterRate", "Free-water rate", "GPM", 1, 0.1, 0),
      field("gasFlow", "Gas flow", "MMSCFD", 10, 0.1, 0.001),
      field("coefficient", "Hammerschmidt coefficient (selected)", "constant", 2335, 1, 1),
      field("inhibitorDensity", "Inhibitor density", "lb/gal", 6.63, 0.01, 0.01),
    ],
    calculate(inputs) {
      const depression = Math.max(0, inputs.hydrateTemperature - inputs.operatingTemperature);
      const massFractionPercent = depression === 0 ? 0 :
        100 * depression / (inputs.coefficient + depression);
      const waterLbDay = inputs.waterRate * 1440 * 8.34;
      const inhibitorLbDay = massFractionPercent >= 100
        ? Number.POSITIVE_INFINITY
        : waterLbDay * massFractionPercent / (100 - massFractionPercent);
      const gallonsDay = inhibitorLbDay / inputs.inhibitorDensity;
      return result(
        [
          { label: "Required temperature depression", value: depression, unit: "°F" },
          { label: "Estimated inhibitor mass fraction", value: massFractionPercent, unit: "%" },
          { label: "Estimated inhibitor injection", value: gallonsDay, unit: "gal/d" },
          { label: "Estimated dose per gas throughput", value: gallonsDay / inputs.gasFlow, unit: "gal/MMscf" },
        ],
        "ΔT = Thydrate − Toperating; W = 100ΔT/(K+ΔT); inhibitor mass = water mass × W/(100−W)",
        [
          `Required depression is ${depression.toFixed(1)} °F.`,
          `Hammerschmidt estimate using selected K=${inputs.coefficient}: ${massFractionPercent.toFixed(2)} wt%.`,
          `Convert water-rate basis to inhibitor volume: ${gallonsDay.toFixed(2)} gal/d.`,
        ],
        "Hammerschmidt screening estimate only. It does not calculate hydrate equilibrium or a pressure-temperature curve. Verify phase behavior, inhibitor partitioning, concentration, water chemistry, and injection/mixing design with a thermodynamic model.",
      );
    },
  };
}

function erosionalVelocity(): CalculatorDefinition {
  return {
    id: "erosional-velocity",
    title: "Erosional Velocity (API RP 14E)",
    category: "Flow Assurance & Field Operations",
    description: "Compare actual mixture velocity with a user-selected API RP 14E C-factor screen.",
    access: "pro",
    fields: [
      field("density", "Mixture density", "lb/ft³", 5, 0.1, 0.001),
      field("cFactor", "Selected C-factor", "ft/s·√(lb/ft³)", 100, 1, 1),
      field("actualVelocity", "Actual mixture velocity", "ft/s", 20, 0.1, 0),
    ],
    calculate(inputs) {
      const maximum = inputs.cFactor / Math.sqrt(inputs.density);
      return result(
        [
          { label: "Screening erosional velocity", value: maximum, unit: "ft/s" },
          { label: "Actual / screening velocity", value: inputs.actualVelocity / maximum * 100, unit: "%" },
          { label: "Velocity margin", value: maximum - inputs.actualVelocity, unit: "ft/s" },
        ],
        "Ve = C/√ρm",
        [
          `Selected C=${inputs.cFactor.toFixed(1)} and mixture density=${inputs.density.toFixed(3)} lb/ft³.`,
          `Screening velocity is ${maximum.toFixed(2)} ft/s versus actual ${inputs.actualVelocity.toFixed(2)} ft/s.`,
        ],
        "Empirical screening relationship only. C is service- and design-dependent; API RP 14E is not a universal erosion-corrosion predictor. Consider solids, droplets, corrosion, geometry, transients, and applicable operator criteria.",
      );
    },
  };
}

function pipelineBlowdown(): CalculatorDefinition {
  return {
    id: "pipeline-blowdown",
    title: "Pipeline Blowdown Time & Vent Volume",
    category: "Flow Assurance & Field Operations",
    description: "Integrate an idealized choked/subcritical vent estimate over a pressure decline.",
    access: "pro",
    fields: [
      field("id", "Pipeline internal diameter", "in", 24, 0.1, 0.1),
      field("length", "Isolated pipeline length", "mi", 10, 0.1, 0.001),
      field("startPressure", "Starting pressure", "psig", 1000, 1, 1),
      field("endPressure", "Ending pressure", "psig", 50, 1, 0),
      field("orifice", "Effective vent diameter", "in", 2, 0.1, 0.01),
      field("dischargeCoefficient", "Discharge coefficient", "ratio", 0.8, 0.01, 0.01),
      field("gasGravity", "Gas specific gravity (air = 1)", "ratio", 0.65, 0.01, 0.1),
      field("k", "Heat capacity ratio, k", "ratio", 1.3, 0.01, 1.001),
      field("temperature", "Gas temperature", "°F", 60, 1, -459),
      field("z", "Compressibility factor, Z", "ratio", 0.9, 0.01, 0.01),
    ],
    calculate(inputs) {
      const pipeVolume = Math.PI / 4 * (inputs.id / 12) ** 2 * inputs.length * 5280;
      const p1 = inputs.startPressure + P_STD;
      const p2 = inputs.endPressure + P_STD;
      const deltaP = (p1 - p2) / 300;
      const area = Math.PI / 4 * (inputs.orifice / 12) ** 2;
      const temperatureR = inputs.temperature + 459.67;
      const gasConstant = R_UNIVERSAL / (inputs.gasGravity * MW_AIR);
      const criticalRatio = (2 / (inputs.k + 1)) ** (inputs.k / (inputs.k - 1));
      let seconds = 0;
      const gasMass = (pressure: number) =>
        pressure * 144 * pipeVolume / (inputs.z * gasConstant * temperatureR);
      for (let i = 0; i < 300; i += 1) {
        const upstream = p1 - (i + 0.5) * deltaP;
        const ratio = P_STD / upstream;
        const massFlow = ratio <= criticalRatio
          ? inputs.dischargeCoefficient * area * upstream * 144 *
            Math.sqrt(inputs.k * GC / (gasConstant * temperatureR) *
              (2 / (inputs.k + 1)) ** ((inputs.k + 1) / (inputs.k - 1)))
          : inputs.dischargeCoefficient * area * upstream * 144 *
            Math.sqrt(2 * inputs.k * GC / (gasConstant * temperatureR * (inputs.k - 1)) *
              (ratio ** (2 / inputs.k) - ratio ** ((inputs.k + 1) / inputs.k)));
        const massChange = Math.max(0, gasMass(upstream) - gasMass(upstream - deltaP));
        seconds += massChange / Math.max(massFlow, 1e-12);
      }
      const releasedMass = gasMass(p1) - gasMass(p2);
      const standardScf = releasedMass * gasConstant * T_STD_R / (P_STD * 144);
      return result(
        [
          { label: "Initial line gas volume", value: pipeVolume, unit: "ft³" },
          { label: "Estimated depressurization time", value: seconds / 3600, unit: "h" },
          { label: "Estimated standard gas released", value: standardScf / 1000, unit: "MCF" },
        ],
        "Isothermal line inventory + ideal-gas orifice mass flow; integrate dM/mdot across 300 pressure increments",
        [
          `Estimated pipe inventory volume: ${pipeVolume.toFixed(0)} ft³.`,
          `Integrate vent flow from ${(inputs.startPressure).toFixed(1)} to ${inputs.endPressure.toFixed(1)} psig.`,
          `Estimated duration ${(seconds / 3600).toFixed(2)} h; standard released volume ${(standardScf / 1000).toFixed(1)} MCF.`,
        ],
        "Simplified idealized vent estimate, not a dispersion, noise, radiation, or safety study. Assumes fixed gas temperature/Z and idealized effective orifice; excludes pipe friction, changing gas properties, valve/stack geometry, backpressure, and operational limits. Follow approved blowdown procedures.",
      );
    },
  };
}

function orificeGasMeter(): CalculatorDefinition {
  return {
    id: "orifice-gas-meter",
    title: "Orifice Gas Flow Screen",
    category: "Flow Assurance & Field Operations",
    description: "Estimate gas flow through a sharp-edged orifice from differential pressure and user factors.",
    access: "pro",
    fields: [
      field("differential", "Differential pressure", "psi", 2, 0.01, 0.001),
      field("staticPressure", "Upstream static pressure", "psia", 500, 1, 1),
      field("pipeId", "Meter tube inside diameter", "in", 4, 0.01, 0.01),
      field("orifice", "Orifice bore diameter", "in", 2, 0.01, 0.01),
      field("temperature", "Gas temperature", "°F", 60, 1, -459),
      field("gasGravity", "Gas specific gravity (air = 1)", "ratio", 0.65, 0.01, 0.1),
      field("z", "Compressibility factor", "ratio", 0.9, 0.01, 0.01),
      field("dischargeCoefficient", "Discharge coefficient", "ratio", 0.61, 0.001, 0.01),
      field("expansibility", "Expansion factor", "ratio", 0.99, 0.001, 0.01),
    ],
    calculate(inputs) {
      const beta = inputs.orifice / inputs.pipeId;
      const gasConstant = R_UNIVERSAL / (inputs.gasGravity * MW_AIR);
      const density = inputs.staticPressure * 144 /
        (inputs.z * gasConstant * (inputs.temperature + 459.67));
      const area = Math.PI / 4 * (inputs.orifice / 12) ** 2;
      const actualCfs = inputs.dischargeCoefficient * inputs.expansibility * area *
        Math.sqrt(2 * GC * inputs.differential * 144 /
          (density * (1 - beta ** 4)));
      const standardScfDay = actualCfs * 86400 *
        (inputs.staticPressure / P_STD) *
        (T_STD_R / (inputs.temperature + 459.67)) / inputs.z;
      return result(
        [
          { label: "Bore / pipe diameter ratio", value: beta, unit: "ratio" },
          { label: "Estimated actual flow", value: actualCfs * 60, unit: "ft³/min" },
          { label: "Estimated standard flow", value: standardScfDay / 1_000_000, unit: "MMSCFD" },
        ],
        "Q = Cd·Y·A·√[2gcΔP/(ρ(1−β⁴))]; convert actual flow to standard conditions",
        [
          `Diameter ratio β=${beta.toFixed(4)}; calculated gas density ${density.toFixed(4)} lb/ft³.`,
          `Estimate actual flow: ${(actualCfs * 60).toFixed(2)} ft³/min.`,
          `Convert to standard conditions: ${(standardScfDay / 1_000_000).toFixed(4)} MMSCFD.`,
        ],
        "Approximation only, not an AGA Report No. 3/ISO 5167 custody-transfer calculation. It omits expansibility correlation, Reynolds-number iteration, tap geometry, material/thermal expansion, base-condition definitions, and meter-factor validation. Do not use for billing.",
      );
    },
  };
}

function separatorSizing(): CalculatorDefinition {
  return {
    id: "separator-sizing",
    title: "Two-Phase Separator Sizing",
    category: "Flow Assurance & Field Operations",
    description: "Estimate gas capacity and liquid hold-up for preliminary horizontal or vertical separator sizing.",
    access: "pro",
    fields: [
      field("gasFlow", "Gas flow", "MMSCFD", 10, 0.1, 0.001),
      field("pressure", "Operating pressure", "psia", 500, 1, 1),
      field("temperature", "Operating temperature", "°F", 100, 1, -459),
      field("gasGravity", "Gas specific gravity", "ratio", 0.65, 0.01, 0.1),
      field("z", "Compressibility factor", "ratio", 0.9, 0.01, 0.01),
      field("liquidDensity", "Liquid density", "lb/ft³", 50, 0.1, 0.1),
      field("kFactor", "Selected Souders–Brown K factor", "ft/s", 0.35, 0.01, 0.001),
      field("liquidRate", "Liquid flow", "GPM", 50, 1, 0),
      field("residence", "Liquid residence time", "min", 3, 0.1, 0),
      field("maxLd", "Selected maximum L/D ratio", "ratio", 4, 0.1, 0.1),
    ],
    calculate(inputs) {
      const actualCfm = standardToActualCfm(
        inputs.gasFlow,
        inputs.pressure,
        inputs.temperature,
        inputs.z,
      );
      const gasDensity = inputs.pressure * 144 /
        (inputs.z * (R_UNIVERSAL / (inputs.gasGravity * MW_AIR)) * (inputs.temperature + 459.67));
      const velocity = inputs.kFactor *
        Math.sqrt(Math.max(0, inputs.liquidDensity - gasDensity) / gasDensity);
      const gasAreaFt2 = actualCfm / 60 / Math.max(velocity, 1e-9);
      const verticalGasDiameter = Math.sqrt(4 * gasAreaFt2 / Math.PI);
      const horizontalGasDiameter = Math.sqrt(8 * gasAreaFt2 / Math.PI);
      const liquidVolume = inputs.liquidRate * 0.133681 * inputs.residence;
      const liquidBasedDiameter = liquidVolume > 0
        ? (8 * liquidVolume / (Math.PI * inputs.maxLd)) ** (1 / 3)
        : 0;
      const horizontalDiameter = Math.max(horizontalGasDiameter, liquidBasedDiameter);
      const horizontalLength = horizontalDiameter > 0
        ? 8 * liquidVolume / (Math.PI * horizontalDiameter ** 2)
        : 0;
      return result(
        [
          { label: "Gas density", value: gasDensity, unit: "lb/ft³" },
          { label: "Selected Souders–Brown capacity velocity", value: velocity, unit: "ft/s" },
          { label: "Vertical vessel minimum diameter screen", value: verticalGasDiameter, unit: "ft" },
          { label: "Horizontal vessel diameter screen", value: horizontalDiameter, unit: "ft" },
          { label: "Horizontal vessel length screen", value: horizontalLength, unit: "ft" },
          { label: "Liquid hold-up volume", value: liquidVolume, unit: "ft³" },
        ],
        "Souders–Brown: Vg = K√[(ρL−ρg)/ρg]; A = Qactual/Vg; liquid volume = QL × residence time",
        [
          `Convert gas flow to actual conditions: ${actualCfm.toFixed(1)} ACFM.`,
          `Estimate gas density ${gasDensity.toFixed(3)} lb/ft³ and allowable capacity velocity ${velocity.toFixed(2)} ft/s.`,
          `Combine gas area with entered liquid hold-up and L/D limit for preliminary vessel dimensions.`,
        ],
        "Preliminary sizing only. K, droplet size, internals, foaming, turndown, surge, mist extraction, design code, and mechanical design require process/vendor engineering.",
      );
    },
  };
}

function hddPullback(): CalculatorDefinition {
  return {
    id: "hdd-pullback",
    title: "HDD Pullback & Mud Volume",
    category: "Civil, Construction & Crossings",
    description: "Estimate annular drilling-fluid volume and a simple friction-based pullback load.",
    access: "pro",
    fields: [
      field("boreDiameter", "Borehole diameter", "in", 24, 0.1, 0.1),
      field("pipeDiameter", "Carrier pipe outside diameter", "in", 16, 0.1, 0.1),
      field("length", "Bore length", "ft", 1000, 1, 1),
      field("excess", "Mud volume excess", "%", 20, 1, 0),
      field("pipeWeight", "Pipe weight in air", "lb/ft", 100, 1, 0.1),
      field("dragFactor", "Selected pullback drag factor", "ratio", 0.25, 0.01, 0),
    ],
    calculate(inputs) {
      const annulusIn2 = Math.PI / 4 * (inputs.boreDiameter ** 2 - inputs.pipeDiameter ** 2);
      const annularGallons = annulusIn2 * inputs.length * 12 / 231;
      const mixGallons = annularGallons * (1 + inputs.excess / 100);
      const pullback = inputs.pipeWeight * inputs.length * inputs.dragFactor;
      return result(
        [
          { label: "Theoretical annular volume", value: annularGallons, unit: "gal" },
          { label: "Mud volume with excess", value: mixGallons, unit: "gal" },
          { label: "Simple pullback load estimate", value: pullback, unit: "lbf" },
        ],
        "Annular gal = π/4 × (Dbore²−Dpipe²) × length × 12/231; pullback ≈ pipe weight × length × selected drag factor",
        [
          `Annular area: ${annulusIn2.toFixed(1)} in².`,
          `Apply ${inputs.excess}% excess to theoretical annulus volume.`,
          `Simple pullback estimate uses the entered drag factor ${inputs.dragFactor}.`,
        ],
        "Planning estimate only. HDD fluid losses, bore enlargement, returns, buoyancy, bend geometry, soil, reaming, pipe stress, and rig limits are not modeled. A qualified HDD design must calculate the pull loads.",
      );
    },
  };
}

function cathodicProtection(): CalculatorDefinition {
  return {
    id: "cathodic-protection",
    title: "CP Anode Current & Life",
    category: "Civil, Construction & Crossings",
    description: "Estimate coated-pipe current demand and sacrificial-anode mass from user assumptions.",
    access: "pro",
    fields: [
      field("od", "Pipe outside diameter", "in", 12.75, 0.01, 0.01),
      field("length", "Protected pipe length", "mi", 10, 0.1, 0.001),
      field("breakdown", "Coating breakdown factor", "%", 2, 0.1, 0),
      field("currentDensity", "Current density on bare steel", "µA/ft²", 1, 0.1, 0),
      field("life", "Design life", "years", 20, 1, 1),
      field("capacity", "Anode electrochemical capacity", "Ah/lb", 500, 1, 1),
      field("utilization", "Anode utilization factor", "ratio", 0.85, 0.01, 0.01),
      field("anodeWeight", "Selected anode weight", "lb", 17, 1, 0.1),
    ],
    calculate(inputs) {
      const area = Math.PI * inputs.od / 12 * inputs.length * 5280;
      const current = area * inputs.currentDensity * 1e-6 * inputs.breakdown / 100;
      const mass = current * 8760 * inputs.life / (inputs.capacity * inputs.utilization);
      return result(
        [
          { label: "External pipe surface area", value: area, unit: "ft²" },
          { label: "Estimated protective current", value: current, unit: "A" },
          { label: "Estimated anode mass", value: mass, unit: "lb" },
          { label: "Count at selected anode weight", value: Math.ceil(mass / inputs.anodeWeight), unit: "count" },
        ],
        "Current = area × bare-steel current density × coating breakdown; anode mass = current × hours × life/(capacity × utilization)",
        [
          `Estimated external area: ${area.toFixed(0)} ft².`,
          `Apply coating breakdown ${inputs.breakdown}% and current density ${inputs.currentDensity} µA/ft².`,
          `Estimate required anode mass over ${inputs.life} years: ${mass.toFixed(1)} lb.`,
        ],
        "Conceptual CP estimate only. Soil resistivity, attenuation, native potential, anode driving voltage, current distribution, polarization, and applicable standards are not modeled. Perform a qualified CP design and field survey.",
      );
    },
  };
}

function casingClearance(): CalculatorDefinition {
  return {
    id: "casing-clearance",
    title: "Casing & Carrier Clearance",
    category: "Civil, Construction & Crossings",
    description: "Check radial clearance remaining after a selected spacer/insulator height and tolerance allowance.",
    access: "free",
    fields: [
      field("carrierOd", "Carrier pipe outside diameter", "in", 12.75, 0.01, 0.01),
      field("casingId", "Casing pipe inside diameter", "in", 20, 0.01, 0.01),
      field("spacerHeight", "Spacer radial height", "in", 1, 0.01, 0),
      field("tolerance", "Radial tolerance / allowance", "in", 0.25, 0.01, 0),
    ],
    calculate(inputs) {
      const radial = (inputs.casingId - inputs.carrierOd) / 2;
      const remaining = radial - inputs.spacerHeight - inputs.tolerance;
      return result(
        [
          { label: "Available radial clearance", value: radial, unit: "in" },
          { label: "Remaining clearance after spacer/tolerance", value: remaining, unit: "in" },
          { label: "Clearance status", value: remaining >= 0 ? 1 : 0, unit: "pass = 1 / no-fit = 0" },
        ],
        "Available radial clearance = (casing ID − carrier OD)/2; remaining = available − spacer height − tolerance",
        [
          `Available radial clearance: ${radial.toFixed(3)} in.`,
          `After spacer and tolerance allowance: ${remaining.toFixed(3)} in.`,
          remaining >= 0 ? "Selected spacer envelope fits within nominal clearance." : "Selected spacer envelope does not fit within nominal clearance.",
        ],
        "Geometric screen only. Verify actual pipe dimensions, coating, weld seams, spacer design, installation tolerances, casing alignment, and project requirements.",
      );
    },
  };
}

export const advancedCalculators: CalculatorDefinition[] = [
  compressorHorsepower(),
  compressionStaging(),
  compressorDischargeTemperature(),
  acfmCylinderSizing(),
  gasZFactor(),
  makePressureCodeScreen("gas-maop-screen", "Gas MAOP Pressure Screen", "Pipeline Design & Integrity", "ASME B31.8"),
  makePressureCodeScreen("liquid-mop-screen", "Liquid MOP Pressure Screen", "Pipeline Design & Integrity", "ASME B31.4"),
  hydrotestSqueeze(),
  corrosionB31G(),
  bendRadiusMiter(),
  pipeSpanSpacing(),
  hydrateInhibitor(),
  erosionalVelocity(),
  pipelineBlowdown(),
  orificeGasMeter(),
  separatorSizing(),
  hddPullback(),
  cathodicProtection(),
  casingClearance(),
];

