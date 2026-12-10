import { advancedCalculators } from "./advanced-calculators";

export type CalculatorId =
  | "pipe-capacity"
  | "hydrostatic-pressure"
  | "concrete-volume"
  | "gas-velocity"
  | "pig-speed"
  | "water-pig-tracker"
  | "pig-trap-dimensions"
  | "cylindrical-volume"
  | "annular-volume"
  | "liquid-flow-velocity"
  | "liquid-pressure-loss"
  | "pipe-steel-weight"
  | "pipe-coating-area"
  | "thermal-expansion"
  | "trench-backfill-volume"
  | "pressure-conversion"
  | "hoop-stress-screen"
  | "gas-rate-time"
  | "gas-linepack"
  | "gas-line-sizing"
  | "pipeline-pressure-screens"
  | "welding-rod-quantity"
  | "odorant-conversion"
  | "tape-coating"
  | "gas-blending"
  | "weld-coupon-strength"
  | "methanol-drying"
  | "h2s-conversion"
  | "gas-energy-conversion"
  | "nozzle-discharge"
  | "piston-pump-capacity"
  | "chemical-injection"
  | "gel-slug-sizing"
  | "gauging-plate-sizing"
  | "pipe-buoyancy"
  | "horizontal-tank-volume"
  | "tank-gas-storage"
  | "compressor-horsepower"
  | "compression-staging"
  | "compressor-discharge-temperature"
  | "acfm-cylinder-sizing"
  | "gas-z-factor"
  | "gas-maop-screen"
  | "liquid-mop-screen"
  | "hydrotest-squeeze"
  | "corrosion-b31g-screen"
  | "bend-radius-miter"
  | "pipe-span-spacing"
  | "hydrate-inhibitor"
  | "erosional-velocity"
  | "pipeline-blowdown"
  | "orifice-gas-meter"
  | "separator-sizing"
  | "hdd-pullback"
  | "cathodic-protection"
  | "casing-clearance";

export type CalculatorInputs = Record<string, number>;

export interface CalculatorField {
  id: string;
  label: string;
  unit: string;
  min: number;
  step: number;
  defaultValue: number;
}

export interface CalculatorOutput {
  label: string;
  value: number;
  unit: string;
}

export interface CalculatorResult {
  outputs: CalculatorOutput[];
  equation: string;
  steps: string[];
  note?: string;
}

export interface CalculatorDefinition {
  id: CalculatorId;
  title: string;
  category: string;
  description: string;
  access: "free" | "pro";
  fields: CalculatorField[];
  calculate: (inputs: CalculatorInputs) => CalculatorResult;
}

const fmt = (value: number, decimals = 2) =>
  Number(value.toFixed(decimals)).toLocaleString("en-US", {
    maximumFractionDigits: decimals,
  });

const field = (
  id: string,
  label: string,
  unit: string,
  defaultValue: number,
  step = 0.1,
  min = 0,
): CalculatorField => ({ id, label, unit, defaultValue, step, min });

function darcyFrictionFactor(reynolds: number, relativeRoughness: number): number {
  if (reynolds < 2300) return 64 / reynolds;

  let factor = 0.02;
  for (let iteration = 0; iteration < 50; iteration += 1) {
    const inverseRoot = -2 * Math.log10(
      relativeRoughness / 3.7 + 2.51 / (reynolds * Math.sqrt(factor)),
    );
    const nextFactor = 1 / inverseRoot ** 2;
    if (Math.abs(nextFactor - factor) < 1e-10) return nextFactor;
    factor = nextFactor;
  }
  return factor;
}

const baseCalculators: CalculatorDefinition[] = [
  {
    id: "pipe-capacity",
    title: "Pipeline capacity",
    category: "Volume",
    description: "Estimate internal pipe capacity from outside diameter, wall, and line length.",
    access: "free",
    fields: [
      field("od", "Pipe outside diameter", "in", 8.625, 0.001),
      field("wall", "Wall thickness", "in", 0.322, 0.001),
      field("length", "Pipeline length", "ft", 5280, 1),
    ],
    calculate: ({ od, wall, length }) => {
      const id = od - 2 * wall;
      const gallonsPerFoot = id ** 2 * 0.0408;
      const gallons = gallonsPerFoot * length;
      const barrels = gallons / 42;
      const cubicFeet = gallons / 7.48052;
      const gallonsPerMile = gallonsPerFoot * 5280;
      return {
        outputs: [
          { label: "Inside diameter", value: id, unit: "in" },
          { label: "Capacity per foot", value: gallonsPerFoot, unit: "gal/ft" },
          { label: "Total capacity", value: gallons, unit: "gal" },
          { label: "Total capacity", value: barrels, unit: "bbl" },
          { label: "Internal volume", value: cubicFeet, unit: "ft³" },
          { label: "Capacity per mile", value: gallonsPerMile, unit: "gal/mi" },
          { label: "Capacity per mile", value: gallonsPerMile / 42, unit: "bbl/mi" },
          { label: "Capacity per mile", value: gallonsPerMile / 7.48052, unit: "ft³/mi" },
        ],
        equation: "ID = OD − 2 × WT; GPF = ID² × 0.0408; Volume = GPF × length; per-mile capacity = GPF × 5,280",
        steps: [
          `Inside diameter = ${fmt(od, 3)} − (2 × ${fmt(wall, 3)}) = ${fmt(id, 3)} in`,
          `Gallons per foot = ${fmt(id, 3)}² × 0.0408 = ${fmt(gallonsPerFoot, 4)} gal/ft`,
          `Total gallons = ${fmt(gallonsPerFoot, 4)} × ${fmt(length, 1)} = ${fmt(gallons, 2)} gal`,
          `Barrels = ${fmt(gallons, 2)} ÷ 42 = ${fmt(barrels, 2)} bbl`,
          `Cubic feet = ${fmt(gallons, 2)} ÷ 7.48052 = ${fmt(cubicFeet, 2)} ft³`,
          `Capacity per mile = ${fmt(gallonsPerFoot, 4)} × 5,280 = ${fmt(gallonsPerMile, 2)} gal/mi (${fmt(gallonsPerMile / 42, 2)} bbl/mi)`,
        ],
        note: "The 0.0408 factor converts inside diameter in inches to gallons per foot.",
      };
    },
  },
  {
    id: "hydrostatic-pressure",
    title: "Hydrostatic pressure",
    category: "Pressure",
    description: "Convert a water depth into gauge and absolute pressure.",
    access: "free",
    fields: [field("depth", "Water depth", "ft", 100, 1)],
    calculate: ({ depth }) => {
      const gauge = depth * 0.433;
      const absolute = gauge + 14.7;
      return {
        outputs: [
          { label: "Gauge pressure", value: gauge, unit: "psig" },
          { label: "Absolute pressure", value: absolute, unit: "psia" },
        ],
        equation: "Gauge pressure = depth × 0.433; Absolute pressure = gauge pressure + 14.7",
        steps: [
          `Gauge pressure = ${fmt(depth, 1)} ft × 0.433 psi/ft = ${fmt(gauge, 2)} psig`,
          `Absolute pressure = ${fmt(gauge, 2)} + 14.7 = ${fmt(absolute, 2)} psia`,
        ],
        note: "Uses a freshwater gradient of 0.433 psi per foot and atmospheric pressure of 14.7 psi.",
      };
    },
  },
  {
    id: "concrete-volume",
    title: "Concrete volume",
    category: "Field math",
    description: "Calculate concrete volume for a rectangular pad, footing, or slab.",
    access: "free",
    fields: [
      field("length", "Length", "ft", 8, 0.1),
      field("width", "Width", "ft", 8, 0.1),
      field("thickness", "Thickness", "in", 6, 0.1),
    ],
    calculate: ({ length, width, thickness }) => {
      const thicknessFeet = thickness / 12;
      const cubicFeet = length * width * thicknessFeet;
      const cubicYards = cubicFeet / 27;
      return {
        outputs: [
          { label: "Concrete required", value: cubicYards, unit: "yd³" },
          { label: "Concrete volume", value: cubicFeet, unit: "ft³" },
        ],
        equation: "Volume (yd³) = length(ft) × width(ft) × thickness(ft) ÷ 27",
        steps: [
          `Thickness = ${fmt(thickness, 1)} in ÷ 12 = ${fmt(thicknessFeet, 4)} ft`,
          `Volume = ${fmt(length, 2)} × ${fmt(width, 2)} × ${fmt(thicknessFeet, 4)} = ${fmt(cubicFeet, 3)} ft³`,
          `Cubic yards = ${fmt(cubicFeet, 3)} ÷ 27 = ${fmt(cubicYards, 3)} yd³`,
        ],
        note: "For rectangular pours only.",
      };
    },
  },
  {
    id: "gas-velocity",
    title: "Gas velocity",
    category: "Gas flow",
    description: "Estimate gas velocity in a pipe with pressure and temperature corrections.",
    access: "free",
    fields: [
      field("flow", "Gas flow rate", "MCFD", 85000, 100),
      field("od", "Nominal pipe diameter", "in", 42, 0.125),
      field("wall", "Pipe wall thickness", "in", 0.5, 0.001),
      field("pressure", "Line pressure", "psig", 920, 1),
      field("barometric", "Barometric pressure", "psi", 14.7, 0.1),
      field("temperature", "Gas temperature", "°F", 60, 1),
    ],
    calculate: ({ flow, od, wall, pressure, barometric, temperature }) => {
      const id = od - 2 * wall;
      const numerator = 748.7 * (flow / 24) * (temperature + 460);
      const denominator = id ** 2 * (pressure + barometric) * 520;
      const feetPerSecond = numerator / denominator;
      const milesPerHour = (feetPerSecond * 3600) / 5280;
      return {
        outputs: [
          { label: "Gas velocity", value: feetPerSecond, unit: "ft/s" },
          { label: "Gas velocity", value: milesPerHour, unit: "mph" },
          { label: "Pipe inside diameter", value: id, unit: "in" },
        ],
        equation: "v(ft/s) = [748.7 × (Q/24) × (T + 460)] ÷ [ID² × (P + Pb) × 520]",
        steps: [
          `ID = ${fmt(od, 3)} − 2 × ${fmt(wall, 3)} = ${fmt(id, 3)} in`,
          `Numerator = 748.7 × (${fmt(flow, 1)} ÷ 24) × (${fmt(temperature, 1)} + 460) = ${fmt(numerator, 2)}`,
          `Denominator = ${fmt(id, 3)}² × (${fmt(pressure, 1)} + ${fmt(barometric, 2)}) × 520 = ${fmt(denominator, 2)}`,
          `Velocity = ${fmt(numerator, 2)} ÷ ${fmt(denominator, 2)} = ${fmt(feetPerSecond, 3)} ft/s`,
          `Miles per hour = ${fmt(feetPerSecond, 3)} × 3600 ÷ 5280 = ${fmt(milesPerHour, 3)} mph`,
        ],
        note: "Uses absolute pressure (line pressure plus barometric pressure) and converts temperature from Fahrenheit to Rankine.",
      };
    },
  },
  {
    id: "pig-speed",
    title: "Pig speed & run time",
    category: "Pigging",
    description: "Estimate gas-driven pig speed and travel time over a known distance.",
    access: "pro",
    fields: [
      field("flow", "Gas volume", "MMCFD", 30, 0.1),
      field("pressure", "Average line pressure", "psig", 1050, 1),
      field("barometric", "Barometric pressure", "psia", 14.7, 0.1),
      field("od", "Pipe outside diameter", "in", 8.625, 0.001),
      field("wall", "Pipe wall thickness", "in", 0.322, 0.001),
      field("distance", "Travel distance", "mi", 3.2, 0.1),
    ],
    calculate: ({ flow, pressure, barometric, od, wall, distance }) => {
      const id = od - 2 * wall;
      const speed = (1447 * flow * barometric) / ((pressure + barometric) * 1.1397 * id ** 2);
      const hours = distance / speed;
      const feetPerSecond = (speed * 5280) / 3600;
      return {
        outputs: [
          { label: "Estimated pig speed", value: speed, unit: "mph" },
          { label: "Estimated pig speed", value: feetPerSecond, unit: "ft/s" },
          { label: "Estimated travel time", value: hours, unit: "hr" },
          { label: "Estimated travel time", value: hours * 60, unit: "min" },
        ],
        equation: "Speed(mph) = 1447 × Q × Pb ÷ [(Pavg + Pb) × 1.1397 × ID²]; Time = distance ÷ speed",
        steps: [
          `ID = ${fmt(od, 3)} − 2 × ${fmt(wall, 3)} = ${fmt(id, 3)} in`,
          `Speed = (1447 × ${fmt(flow, 2)} × ${fmt(barometric, 2)}) ÷ [(${fmt(pressure, 1)} + ${fmt(barometric, 2)}) × 1.1397 × ${fmt(id, 3)}²] = ${fmt(speed, 3)} mph`,
          `Travel time = ${fmt(distance, 2)} mi ÷ ${fmt(speed, 3)} mph = ${fmt(hours, 3)} hr (${fmt(hours * 60, 1)} min)`,
          `Speed in ft/s = ${fmt(speed, 3)} × 5280 ÷ 3600 = ${fmt(feetPerSecond, 3)} ft/s`,
        ],
        note: "This is the empirical equation in the “Pig Speed” tab; actual pig speed varies with operating conditions.",
      };
    },
  },
  {
    id: "water-pig-tracker",
    title: "Water pig tracker",
    category: "Pigging",
    description: "Track estimated pig location, remaining fill volume, speed, and run time from pump data.",
    access: "pro",
    fields: [
      field("od", "Pipe outside diameter", "in", 6.625, 0.001),
      field("wall", "Pipe wall thickness", "in", 0.432, 0.001),
      field("length", "Pipeline length", "mi", 1, 0.1),
      field("rate", "Pump rate", "gal/min", 100, 1),
      field("pumped", "Water pumped", "gal", 5000, 1),
    ],
    calculate: ({ od, wall, length, rate, pumped }) => {
      const id = od - 2 * wall;
      const gallonsPerFoot = id ** 2 * 0.0408;
      const feet = length * 5280;
      const capacity = gallonsPerFoot * feet;
      const location = Math.min(pumped / gallonsPerFoot, feet);
      const remainingGallons = Math.max(capacity - pumped, 0);
      const speedFeetPerMinute = rate / gallonsPerFoot;
      const remainingMinutes = remainingGallons / rate;
      return {
        outputs: [
          { label: "Pig location", value: location, unit: "ft from launch" },
          { label: "Pig location", value: location / 5280, unit: "mi from launch" },
          { label: "Pipeline capacity", value: capacity, unit: "gal" },
          { label: "Water remaining", value: remainingGallons, unit: "gal" },
          { label: "Estimated pig speed", value: speedFeetPerMinute, unit: "ft/min" },
          { label: "Estimated time remaining", value: remainingMinutes, unit: "min" },
        ],
        equation: "GPF = ID² × 0.0408; Location(ft) = pumped gallons ÷ GPF; Speed(ft/min) = GPM ÷ GPF",
        steps: [
          `ID = ${fmt(od, 3)} − 2 × ${fmt(wall, 3)} = ${fmt(id, 3)} in`,
          `Gallons per foot = ${fmt(id, 3)}² × 0.0408 = ${fmt(gallonsPerFoot, 4)} gal/ft`,
          `Line capacity = ${fmt(gallonsPerFoot, 4)} × (${fmt(length, 2)} × 5280) = ${fmt(capacity, 2)} gal`,
          `Pig location = ${fmt(pumped, 1)} ÷ ${fmt(gallonsPerFoot, 4)} = ${fmt(location, 1)} ft from launch`,
          `Estimated speed = ${fmt(rate, 1)} ÷ ${fmt(gallonsPerFoot, 4)} = ${fmt(speedFeetPerMinute, 2)} ft/min`,
          `Time remaining = ${fmt(remainingGallons, 1)} ÷ ${fmt(rate, 1)} = ${fmt(remainingMinutes, 1)} min`,
        ],
        note: "Assumes a constant pump rate, uniform pipe ID, and no leakage or fluid bypass. Location is capped at the line length.",
      };
    },
  },
  {
    id: "pig-trap-dimensions",
    title: "Pig trap dimensions",
    category: "Pigging",
    description: "Calculate min/max dimension ranges from barrel and smart-pig sizes.",
    access: "pro",
    fields: [
      field("nominal", "Nominal barrel diameter (x)", "in", 12, 0.1),
      field("oversized", "Oversized barrel diameter (y)", "in", 16, 0.1),
      field("pigLength", "Smart pig length (z)", "in", 48, 0.1),
    ],
    calculate: ({ nominal: x, oversized: y, pigLength: z }) => {
      const ranges = [
        { label: "Dimension a", min: x, max: 1.5 * x },
        { label: "Dimension b", min: z + 1.5 * x, max: z + 3 * x },
        { label: "Dimension c", min: 0.5 * y, max: 1.5 * y },
        { label: "Dimension d", min: z + y, max: z + 3 * y },
      ];
      return {
        outputs: ranges.map(({ label, min, max }) => ({
          label,
          value: min,
          unit: `in (min) · ${fmt(max, 2)} in (max)`,
        })),
        equation: "a = x … 1.5x; b = z + 1.5x … z + 3x; c = 0.5y … 1.5y; d = z + y … z + 3y",
        steps: [
          `a range = x … 1.5x = ${fmt(x, 2)} … ${fmt(1.5 * x, 2)} in`,
          `b range = z + 1.5x … z + 3x = ${fmt(z + 1.5 * x, 2)} … ${fmt(z + 3 * x, 2)} in`,
          `c range = 0.5y … 1.5y = ${fmt(0.5 * y, 2)} … ${fmt(1.5 * y, 2)} in`,
          `d range = z + y … z + 3y = ${fmt(z + y, 2)} … ${fmt(z + 3 * y, 2)} in`,
        ],
        note: "Verify the trap drawing and project requirements before fabrication.",
      };
    },
  },
  {
    id: "cylindrical-volume",
    title: "Cylindrical volume",
    category: "Volume",
    description: "Estimate the volume of a cylindrical pipe, tank, or concrete form from its diameter and length.",
    access: "free",
    fields: [
      field("diameter", "Inside diameter", "in", 12, 0.1),
      field("length", "Cylinder length", "ft", 10, 0.1),
    ],
    calculate: ({ diameter, length }) => {
      const radiusFeet = diameter / 24;
      const cubicFeet = Math.PI * radiusFeet ** 2 * length;
      const gallons = cubicFeet * 7.48052;
      const barrels = gallons / 42;
      const cubicYards = cubicFeet / 27;
      return {
        outputs: [
          { label: "Cylindrical volume", value: cubicFeet, unit: "ft³" },
          { label: "Cylindrical volume", value: gallons, unit: "gal" },
          { label: "Cylindrical volume", value: barrels, unit: "bbl" },
          { label: "Cylindrical volume", value: cubicYards, unit: "yd³" },
        ],
        equation: "V = π × (D ÷ 24)² × L; gallons = ft³ × 7.48052",
        steps: [
          `Radius = ${fmt(diameter, 3)} in ÷ 24 = ${fmt(radiusFeet, 4)} ft`,
          `Volume = π × ${fmt(radiusFeet, 4)}² × ${fmt(length, 2)} = ${fmt(cubicFeet, 3)} ft³`,
          `Gallons = ${fmt(cubicFeet, 3)} × 7.48052 = ${fmt(gallons, 2)} gal`,
          `Barrels = ${fmt(gallons, 2)} ÷ 42 = ${fmt(barrels, 2)} bbl`,
          `Cubic yards = ${fmt(cubicFeet, 3)} ÷ 27 = ${fmt(cubicYards, 3)} yd³`,
        ],
        note: "Uses the cylindrical-volume relationship listed in the supplied calculations sheet. Assumes a true cylinder and uses the clear inside diameter.",
      };
    },
  },
  {
    id: "annular-volume",
    title: "Annular volume",
    category: "Volume",
    description: "Calculate the space between concentric pipes or cylinders for displacement and fill estimates.",
    access: "free",
    fields: [
      field("outerDiameter", "Outer diameter", "in", 12, 0.1),
      field("innerDiameter", "Inner diameter", "in", 6, 0.1),
      field("length", "Annulus length", "ft", 100, 0.1),
    ],
    calculate: ({ outerDiameter, innerDiameter, length }) => {
      const outerRadiusFeet = outerDiameter / 24;
      const innerRadiusFeet = innerDiameter / 24;
      const cubicFeet = Math.PI * (outerRadiusFeet ** 2 - innerRadiusFeet ** 2) * length;
      const gallons = cubicFeet * 7.48052;
      const barrels = gallons / 42;
      return {
        outputs: [
          { label: "Annular volume", value: cubicFeet, unit: "ft³" },
          { label: "Annular volume", value: gallons, unit: "gal" },
          { label: "Annular volume", value: barrels, unit: "bbl" },
        ],
        equation: "V = π ÷ 4 × (OD² − ID²) × L, with diameters converted to feet",
        steps: [
          `Outer radius = ${fmt(outerDiameter, 3)} in ÷ 24 = ${fmt(outerRadiusFeet, 4)} ft`,
          `Inner radius = ${fmt(innerDiameter, 3)} in ÷ 24 = ${fmt(innerRadiusFeet, 4)} ft`,
          `Annular volume = π × (${fmt(outerRadiusFeet, 4)}² − ${fmt(innerRadiusFeet, 4)}²) × ${fmt(length, 2)} = ${fmt(cubicFeet, 3)} ft³`,
          `Gallons = ${fmt(cubicFeet, 3)} × 7.48052 = ${fmt(gallons, 2)} gal`,
        ],
        note: "Assumes concentric, uniform cylinders. Actual cement or fill quantities should account for caliper data, eccentricity, washouts, and job-specific excess.",
      };
    },
  },
  {
    id: "liquid-flow-velocity",
    title: "Liquid flow velocity",
    category: "Flow",
    description: "Convert a liquid pump rate and pipe inside diameter to average line velocity.",
    access: "free",
    fields: [
      field("flow", "Liquid flow rate", "gal/min", 100, 1),
      field("insideDiameter", "Pipe inside diameter", "in", 6, 0.01),
    ],
    calculate: ({ flow, insideDiameter }) => {
      const flowCubicFeetPerSecond = flow * 0.133680556 / 60;
      const diameterFeet = insideDiameter / 12;
      const areaSquareFeet = Math.PI * diameterFeet ** 2 / 4;
      const feetPerSecond = flowCubicFeetPerSecond / areaSquareFeet;
      return {
        outputs: [
          { label: "Average liquid velocity", value: feetPerSecond, unit: "ft/s" },
          { label: "Average liquid velocity", value: feetPerSecond * 60, unit: "ft/min" },
          { label: "Flow rate", value: flowCubicFeetPerSecond, unit: "ft³/s" },
        ],
        equation: "v = Q ÷ A; Q(ft³/s) = GPM × 0.133680556 ÷ 60; A = π × (ID ÷ 12)² ÷ 4",
        steps: [
          `Flow = ${fmt(flow, 2)} GPM × 0.133680556 ÷ 60 = ${fmt(flowCubicFeetPerSecond, 5)} ft³/s`,
          `Pipe area = π × (${fmt(insideDiameter, 3)} in ÷ 12)² ÷ 4 = ${fmt(areaSquareFeet, 5)} ft²`,
          `Average velocity = ${fmt(flowCubicFeetPerSecond, 5)} ÷ ${fmt(areaSquareFeet, 5)} = ${fmt(feetPerSecond, 3)} ft/s`,
        ],
        note: "Calculates the cross-sectional average for a full, circular pipe; it does not account for fittings, multiphase flow, or transient conditions.",
      };
    },
  },
  {
    id: "liquid-pressure-loss",
    title: "Liquid line pressure loss",
    category: "Hydraulics",
    description: "Estimate straight-pipe friction loss for steady, single-phase liquid flow using Darcy-Weisbach.",
    access: "pro",
    fields: [
      field("flow", "Liquid flow rate", "gal/min", 100, 1),
      field("insideDiameter", "Pipe inside diameter", "in", 6, 0.01),
      field("length", "Straight pipe length", "ft", 1000, 1),
      field("density", "Liquid density", "lb/ft³", 62.4, 0.1),
      field("viscosity", "Dynamic viscosity", "cP", 1, 0.01),
      field("roughness", "Absolute pipe roughness", "in", 0.001, 0.0001),
    ],
    calculate: ({ flow, insideDiameter, length, density, viscosity, roughness }) => {
      const flowCubicFeetPerSecond = flow * 0.133680556 / 60;
      const diameterFeet = insideDiameter / 12;
      const velocity = flowCubicFeetPerSecond / (Math.PI * diameterFeet ** 2 / 4);
      const viscosityLbmPerFootSecond = viscosity * 0.000671968975;
      const reynolds = density * velocity * diameterFeet / viscosityLbmPerFootSecond;
      const frictionFactor = darcyFrictionFactor(reynolds, roughness / insideDiameter);
      const headLossFeet = frictionFactor * (length / diameterFeet) * velocity ** 2 / (2 * 32.174);
      const pressureLossPsi = density * frictionFactor * (length / diameterFeet) * velocity ** 2 /
        (2 * 32.174 * 144);
      return {
        outputs: [
          { label: "Friction pressure loss", value: pressureLossPsi, unit: "psi" },
          { label: "Equivalent liquid head loss", value: headLossFeet, unit: "ft" },
          { label: "Average liquid velocity", value: velocity, unit: "ft/s" },
          { label: "Reynolds number", value: reynolds, unit: "dimensionless" },
          { label: "Darcy friction factor", value: frictionFactor, unit: "dimensionless" },
        ],
        equation: "ΔP = fD × (L ÷ D) × ρv² ÷ (2gc); 1 psi = 144 lb/ft²; fD from Colebrook-White",
        steps: [
          `Flow = ${fmt(flow, 2)} GPM × 0.133680556 ÷ 60 = ${fmt(flowCubicFeetPerSecond, 5)} ft³/s`,
          `Velocity = flow ÷ pipe area = ${fmt(velocity, 4)} ft/s`,
          `Reynolds number = ρvD ÷ μ = ${fmt(reynolds, 0)}`,
          `Darcy friction factor = ${fmt(frictionFactor, 5)} using the Colebrook-White relation`,
          `Pressure loss = fD × (L ÷ D) × ρv² ÷ (2gc × 144) = ${fmt(pressureLossPsi, 3)} psi`,
        ],
        note: "Darcy-Weisbach major-loss estimate for fully developed, steady, incompressible flow. Colebrook-White is approximate in the transitional regime (Re 2,300–4,000); fittings, elevation, temperature effects, and transient flow are excluded. Not for gas flow or code design.",
      };
    },
  },
  {
    id: "pipe-steel-weight",
    title: "Pipe steel weight",
    category: "Materials",
    description: "Estimate bare steel pipe weight from outside diameter, wall thickness, length, and material density.",
    access: "free",
    fields: [
      field("od", "Pipe outside diameter", "in", 8.625, 0.001),
      field("wall", "Pipe wall thickness", "in", 0.322, 0.001),
      field("length", "Pipe length", "ft", 40, 0.1),
      field("density", "Steel density", "lb/ft³", 490, 1),
    ],
    calculate: ({ od, wall, length, density }) => {
      const id = od - 2 * wall;
      const metalAreaSquareInches = Math.PI / 4 * (od ** 2 - id ** 2);
      const weightPerFoot = metalAreaSquareInches * density / 144;
      const totalWeight = weightPerFoot * length;
      const metalVolume = metalAreaSquareInches * length / 144;
      return {
        outputs: [
          { label: "Pipe metal area", value: metalAreaSquareInches, unit: "in²" },
          { label: "Bare pipe weight", value: weightPerFoot, unit: "lb/ft" },
          { label: "Total bare pipe weight", value: totalWeight, unit: "lb" },
          { label: "Steel volume", value: metalVolume, unit: "ft³" },
        ],
        equation: "ID = OD − 2 × WT; metal area = π ÷ 4 × (OD² − ID²); weight/ft = area × density ÷ 144",
        steps: [
          `ID = ${fmt(od, 3)} − 2 × ${fmt(wall, 3)} = ${fmt(id, 3)} in`,
          `Metal area = π ÷ 4 × (${fmt(od, 3)}² − ${fmt(id, 3)}²) = ${fmt(metalAreaSquareInches, 4)} in²`,
          `Weight per foot = ${fmt(metalAreaSquareInches, 4)} × ${fmt(density, 1)} ÷ 144 = ${fmt(weightPerFoot, 3)} lb/ft`,
          `Total weight = ${fmt(weightPerFoot, 3)} × ${fmt(length, 2)} = ${fmt(totalWeight, 2)} lb`,
        ],
        note: "Uses the entered material density (default 490 lb/ft³). Excludes coating, contents, fittings, weld metal, tolerances, and corrosion allowance.",
      };
    },
  },
  {
    id: "pipe-coating-area",
    title: "Pipe coating area",
    category: "Materials",
    description: "Estimate external pipe surface area and coating volume for a straight pipe run.",
    access: "free",
    fields: [
      field("od", "Pipe outside diameter", "in", 8.625, 0.001),
      field("length", "Pipe length", "ft", 1000, 1),
      field("coatingThickness", "Coating thickness", "in", 0.125, 0.001),
    ],
    calculate: ({ od, length, coatingThickness }) => {
      const coatedDiameter = od + 2 * coatingThickness;
      const surfaceArea = Math.PI * (od / 12) * length;
      const coatingCrossSection = Math.PI / 4 * (coatedDiameter ** 2 - od ** 2);
      const coatingVolume = coatingCrossSection * length / 144;
      const coatingGallons = coatingVolume * 7.48052;
      return {
        outputs: [
          { label: "External pipe area", value: surfaceArea, unit: "ft²" },
          { label: "Estimated coating volume", value: coatingVolume, unit: "ft³" },
          { label: "Estimated coating volume", value: coatingGallons, unit: "gal" },
        ],
        equation: "Area = π × OD × L; coating volume = π ÷ 4 × [(OD + 2t)² − OD²] × L",
        steps: [
          `External area = π × (${fmt(od, 3)} in ÷ 12) × ${fmt(length, 2)} ft = ${fmt(surfaceArea, 2)} ft²`,
          `Coated diameter = ${fmt(od, 3)} + 2 × ${fmt(coatingThickness, 3)} = ${fmt(coatedDiameter, 3)} in`,
          `Coating volume = annular area × length = ${fmt(coatingVolume, 4)} ft³ (${fmt(coatingGallons, 2)} gal)`,
        ],
        note: "Straight-pipe geometric estimate. Does not include surface profile, application losses, fittings, joints, end caps, or manufacturer coverage rates.",
      };
    },
  },
  {
    id: "thermal-expansion",
    title: "Thermal expansion",
    category: "Design",
    description: "Estimate free linear length change from a temperature change and material expansion coefficient.",
    access: "free",
    fields: [
      field("length", "Original length", "ft", 1000, 1),
      field("temperatureChange", "Temperature change", "°F", 100, 1, -1000),
      field("coefficient", "Expansion coefficient", "10⁻⁶ in/in/°F", 6.5, 0.1),
    ],
    calculate: ({ length, temperatureChange, coefficient }) => {
      const expansionInches = length * 12 * coefficient * 1e-6 * temperatureChange;
      const expansionMillimeters = expansionInches * 25.4;
      const percentChange = (expansionInches / (length * 12)) * 100;
      return {
        outputs: [
          { label: "Length change", value: expansionInches, unit: "in" },
          { label: "Length change", value: expansionMillimeters, unit: "mm" },
          { label: "Relative length change", value: percentChange, unit: "%" },
        ],
        equation: "ΔL = L₀ × α × ΔT; α is entered in 10⁻⁶ in/in/°F",
        steps: [
          `Expansion = ${fmt(length, 2)} ft × 12 × ${fmt(coefficient, 2)} × 10⁻⁶ × ${fmt(temperatureChange, 2)} °F = ${fmt(expansionInches, 4)} in`,
          `Millimeters = ${fmt(expansionInches, 4)} × 25.4 = ${fmt(expansionMillimeters, 3)} mm`,
        ],
        note: "Free, uniform linear expansion estimate (ΔL = L₀αΔT). The default 6.5 × 10⁻⁶ in/in/°F is a typical steel estimate; verify the material-specific coefficient. Restraint, soil interaction, and stress are not modeled.",
      };
    },
  },
  {
    id: "trench-backfill-volume",
    title: "Trench & backfill volume",
    category: "Civil",
    description: "Estimate rectangular trench excavation and approximate backfill around one pipe.",
    access: "free",
    fields: [
      field("length", "Trench length", "ft", 1000, 1),
      field("width", "Trench width", "ft", 2, 0.1),
      field("depth", "Trench depth", "ft", 3, 0.1),
      field("pipeDiameter", "Pipe outside diameter", "in", 12, 0.1),
    ],
    calculate: ({ length, width, depth, pipeDiameter }) => {
      const trenchVolume = length * width * depth;
      const pipeVolume = Math.PI / 4 * (pipeDiameter / 12) ** 2 * length;
      const backfillVolume = trenchVolume - pipeVolume;
      return {
        outputs: [
          { label: "Excavated volume", value: trenchVolume / 27, unit: "yd³" },
          { label: "Pipe displacement", value: pipeVolume / 27, unit: "yd³" },
          { label: "Approximate backfill", value: backfillVolume / 27, unit: "yd³" },
        ],
        equation: "Trench = L × W × H; pipe displacement = π × (OD ÷ 12)² × L ÷ 4; backfill = trench − pipe",
        steps: [
          `Trench volume = ${fmt(length, 2)} × ${fmt(width, 2)} × ${fmt(depth, 2)} = ${fmt(trenchVolume, 2)} ft³ (${fmt(trenchVolume / 27, 2)} yd³)`,
          `Pipe displacement = π × (${fmt(pipeDiameter, 2)} in ÷ 12)² × ${fmt(length, 2)} ÷ 4 = ${fmt(pipeVolume, 2)} ft³`,
          `Approximate backfill = (${fmt(trenchVolume, 2)} − ${fmt(pipeVolume, 2)}) ÷ 27 = ${fmt(backfillVolume / 27, 2)} yd³`,
        ],
        note: "Rectangular trench and one straight pipe only. Excludes bedding, multiple utilities, slopes, swell/shrink, compaction, groundwater, and construction tolerances.",
      };
    },
  },
  {
    id: "pressure-conversion",
    title: "Pressure conversions",
    category: "Pressure",
    description: "Convert gauge pressure into absolute pressure, SI units, bar, and water head.",
    access: "free",
    fields: [
      field("gaugePressure", "Gauge pressure", "psig", 100, 1, -14.7),
      field("barometricPressure", "Local barometric pressure", "psi", 14.7, 0.1),
    ],
    calculate: ({ gaugePressure, barometricPressure }) => {
      const absolutePressure = gaugePressure + barometricPressure;
      const gaugeKpa = gaugePressure * 6.894757;
      const absoluteKpa = absolutePressure * 6.894757;
      const gaugeBar = gaugePressure * 0.06894757;
      const waterHeadFeet = gaugePressure / 0.433;
      return {
        outputs: [
          { label: "Absolute pressure", value: absolutePressure, unit: "psia" },
          { label: "Gauge pressure", value: gaugeKpa, unit: "kPa(g)" },
          { label: "Absolute pressure", value: absoluteKpa, unit: "kPa(a)" },
          { label: "Gauge pressure", value: gaugeBar, unit: "bar(g)" },
          { label: "Equivalent freshwater head", value: waterHeadFeet, unit: "ft H₂O" },
        ],
        equation: "Pabs = Pg + Pb; kPa = psi × 6.894757; ft H₂O ≈ psig ÷ 0.433",
        steps: [
          `Absolute pressure = ${fmt(gaugePressure, 2)} + ${fmt(barometricPressure, 2)} = ${fmt(absolutePressure, 2)} psia`,
          `Gauge pressure = ${fmt(gaugePressure, 2)} × 6.894757 = ${fmt(gaugeKpa, 2)} kPa`,
          `Freshwater head ≈ ${fmt(gaugePressure, 2)} ÷ 0.433 = ${fmt(waterHeadFeet, 2)} ft`,
        ],
        note: "Uses the entered local barometric pressure for absolute pressure. The freshwater head conversion is approximate and temperature/density dependent.",
      };
    },
  },
  {
    id: "hoop-stress-screen",
    title: "Thin-wall hoop stress screen",
    category: "Design",
    description: "Compare a simple thin-wall hoop-stress estimate with a user-entered allowable stress.",
    access: "pro",
    fields: [
      field("pressure", "Internal pressure", "psi", 600, 1),
      field("od", "Pipe outside diameter", "in", 8.625, 0.001),
      field("wall", "Pipe wall thickness", "in", 0.322, 0.001),
      field("allowableStress", "User-specified allowable hoop stress", "psi", 30000, 100),
    ],
    calculate: ({ pressure, od, wall, allowableStress }) => {
      const insideDiameter = od - 2 * wall;
      const diameterToThickness = od / wall;
      const hoopStress = pressure * od / (2 * wall);
      const utilization = hoopStress / allowableStress * 100;
      return {
        outputs: [
          { label: "Estimated hoop stress", value: hoopStress, unit: "psi" },
          { label: "User-specified allowable stress", value: allowableStress, unit: "psi" },
          { label: "Allowable stress utilization", value: utilization, unit: "%" },
          { label: "Outside diameter / wall ratio", value: diameterToThickness, unit: "D/t" },
        ],
        equation: "Thin-wall hoop stress ≈ P × OD ÷ (2 × WT); utilization = hoop stress ÷ allowable stress × 100%",
        steps: [
          `Inside diameter = ${fmt(od, 3)} − 2 × ${fmt(wall, 3)} = ${fmt(insideDiameter, 3)} in`,
          `Estimated hoop stress = ${fmt(pressure, 1)} × ${fmt(od, 3)} ÷ (2 × ${fmt(wall, 3)}) = ${fmt(hoopStress, 1)} psi`,
          `Utilization = ${fmt(hoopStress, 1)} ÷ ${fmt(allowableStress, 1)} × 100% = ${fmt(utilization, 2)}%`,
        ],
        note: `Screening calculation only. The thin-wall assumption is weak at D/t = ${fmt(diameterToThickness, 1)}. This is not MAOP, code compliance, or design approval; allowable stress must be established by a qualified engineer under the governing code, considering material, seam, temperature, corrosion, loads, and other required factors.`,
      };
    },
  },
  {
    id: "gas-rate-time",
    title: "Gas flow volume & time",
    category: "Gas",
    description: "Convert a gas delivery rate and elapsed time to volume, or estimate time for a target volume.",
    access: "pro",
    fields: [
      field("flowRate", "Gas flow rate", "MCFD", 85, 1),
      field("hours", "Elapsed hours", "h", 24, 0.25),
      field("minutes", "Additional minutes", "min", 0, 1),
      field("targetVolume", "Target gas volume", "MCF", 3540, 1),
    ],
    calculate: ({ flowRate, hours, minutes, targetVolume }) => {
      const elapsedHours = hours + minutes / 60;
      const volume = (flowRate / 24) * elapsedHours;
      const targetTime = targetVolume / (flowRate / 24);
      return {
        outputs: [
          { label: "Volume flowed", value: volume, unit: "MCF" },
          { label: "Time for target volume", value: targetTime, unit: "h" },
          { label: "Time for target volume", value: targetTime / 24, unit: "days" },
        ],
        equation: "Volume (MCF) = (flow rate (MCFD) ÷ 24) × elapsed hours; time (h) = target MCF ÷ (MCFD ÷ 24)",
        steps: [
          `Elapsed time = ${fmt(hours, 2)} + ${fmt(minutes, 1)} ÷ 60 = ${fmt(elapsedHours, 3)} h`,
          `Volume flowed = (${fmt(flowRate, 2)} ÷ 24) × ${fmt(elapsedHours, 3)} = ${fmt(volume, 3)} MCF`,
          `Target time = ${fmt(targetVolume, 2)} ÷ (${fmt(flowRate, 2)} ÷ 24) = ${fmt(targetTime, 3)} h`,
        ],
        note: "Assumes a constant flow rate. The daily rate is expressed in MCFD and does not model changing pressure or flow.",
      };
    },
  },
  {
    id: "gas-linepack",
    title: "Gas linepack inventory",
    category: "Gas",
    description: "Estimate standard gas inventory at two pressures using a linear compressibility approximation.",
    access: "pro",
    fields: [
      field("od", "Pipe outside diameter", "in", 36, 0.001),
      field("wall", "Pipe wall thickness", "in", 0.5, 0.001),
      field("length", "Pipeline length", "ft", 760320, 1),
      field("startingPressure", "Starting pressure", "psig", 200, 1),
      field("endingPressure", "Ending pressure", "psig", 1050, 1),
    ],
    calculate: ({ od, wall, length, startingPressure, endingPressure }) => {
      const insideDiameter = od - 2 * wall;
      const radiusFeet = insideDiameter / 24;
      const pipeVolume = 3.1416 * radiusFeet ** 2 * length;
      const inventoryAtPressure = (pressure: number) => {
        const zFactor = 0.00016194 * pressure + 0.99705;
        return (pipeVolume * ((pressure + 14.65) / 14.65) * zFactor) / 1000;
      };
      const startingInventory = inventoryAtPressure(startingPressure);
      const endingInventory = inventoryAtPressure(endingPressure);
      const change = endingInventory - startingInventory;
      return {
        outputs: [
          { label: "Starting inventory", value: startingInventory, unit: "MCF" },
          { label: "Ending inventory", value: endingInventory, unit: "MCF" },
          { label: "Inventory change (end − start)", value: change, unit: "MCF" },
        ],
        equation: "ID = OD − 2 × WT; Vline = π × (ID ÷ 24)² × length; MCF = Vline × ((Pg + 14.65) ÷ 14.65) × Z ÷ 1,000; Z = 0.00016194 × Pg + 0.99705",
        steps: [
          `Inside diameter = ${fmt(od, 3)} − 2 × ${fmt(wall, 3)} = ${fmt(insideDiameter, 3)} in`,
          `Geometric line volume = π × (${fmt(insideDiameter, 3)} ÷ 24)² × ${fmt(length, 1)} = ${fmt(pipeVolume, 2)} ft³`,
          `Starting linepack = ${fmt(startingInventory, 2)} MCF; ending linepack = ${fmt(endingInventory, 2)} MCF`,
          `Inventory change = ${fmt(endingInventory, 2)} − ${fmt(startingInventory, 2)} = ${fmt(change, 2)} MCF`,
        ],
        note: "Uses a pressure-dependent linear Z approximation and 14.65 psia reference pressure; temperature and gas composition are not modeled. Inventory estimate only, not a custody-transfer or operating value.",
      };
    },
  },
  {
    id: "gas-line-sizing",
    title: "Gas line flow capacity",
    category: "Gas",
    description: "Estimate gas throughput from pipe ID, pressure endpoints, and route length using a simplified line-sizing relation.",
    access: "pro",
    fields: [
      field("od", "Pipe outside diameter", "in", 4, 0.001),
      field("wall", "Wall thickness", "in", 0.237, 0.001),
      field("startingPressure", "Starting pressure", "psig", 100, 1),
      field("endingPressure", "Ending pressure", "psig", 60, 1),
      field("barometricPressure", "Atmospheric pressure", "psia", 14.1, 0.1),
      field("length", "Pipeline length", "mi", 4, 0.1),
    ],
    calculate: ({ od, wall, startingPressure, endingPressure, barometricPressure, length }) => {
      const insideDiameter = od - 2 * wall;
      const startAbsolute = startingPressure + barometricPressure;
      const endAbsolute = endingPressure + barometricPressure;
      const capacity = (500 * insideDiameter ** 3 * Math.sqrt(startAbsolute ** 2 - endAbsolute ** 2)) /
        (Math.sqrt(length) * 1000);
      return {
        outputs: [
          { label: "Pipe inside diameter", value: insideDiameter, unit: "in" },
          { label: "Estimated gas capacity", value: capacity, unit: "MCFD" },
          { label: "Estimated gas capacity", value: capacity / 24, unit: "MCF/h" },
        ],
        equation: "Q (MCFD) = 500 × ID³ × √(P₁abs² − P₂abs²) ÷ √(length in mi) ÷ 1,000; Pabs = Pg + Patm",
        steps: [
          `Inside diameter = ${fmt(od, 3)} − 2 × ${fmt(wall, 3)} = ${fmt(insideDiameter, 3)} in`,
          `Absolute pressures = ${fmt(startAbsolute, 2)} psia and ${fmt(endAbsolute, 2)} psia`,
          `Capacity = 500 × ${fmt(insideDiameter, 3)}³ × √(${fmt(startAbsolute, 2)}² − ${fmt(endAbsolute, 2)}²) ÷ √${fmt(length, 2)} ÷ 1,000 = ${fmt(capacity, 2)} MCFD`,
        ],
        note: "This simplified sizing relation is labeled ±10% and omits gas composition, temperature, fittings, elevation, and a complete equation-of-state model. Screening estimate only; not a design or operating approval.",
      };
    },
  },
  {
    id: "pipeline-pressure-screens",
    title: "Pipeline pressure screens",
    category: "Design",
    description: "Compare a class-factor pressure estimate with a wall-thickness hot-tap screening factor.",
    access: "pro",
    fields: [
      field("smys", "Specified minimum yield strength", "psi", 52000, 100),
      field("wall", "Pipe wall thickness", "in", 0.5, 0.001),
      field("od", "Pipe outside diameter", "in", 24, 0.001),
      field("designFactor", "User-selected design factor (e.g. 0.72 / 0.60 / 0.50)", "factor", 0.6, 0.01),
    ],
    calculate: ({ smys, wall, od, designFactor }) => {
      const hotTapFactor = wall < 0.15 ? 0.2
        : wall < 0.188 ? 0.3
          : wall < 0.21 ? 0.4
            : wall < 0.281 ? 0.45
              : wall < 0.322 ? 0.5
                : wall < 0.406 ? 0.55
                  : 0.6;
      const designPressure = (2 * smys * wall * designFactor) / od;
      const hotTapPressure = (2 * smys * wall * hotTapFactor) / od;
      return {
        outputs: [
          { label: "Class-factor pressure screen", value: designPressure, unit: "psi" },
          { label: "Hot-tap pressure screen", value: hotTapPressure, unit: "psi" },
          { label: "Hot-tap wall-thickness factor", value: hotTapFactor, unit: "factor" },
        ],
        equation: "Class-factor screen: P = 2 × SMYS × WT × design factor ÷ OD; hot-tap screen: P = 2 × SMYS × WT × F(WT) ÷ OD",
        steps: [
          `Class-factor estimate = 2 × ${fmt(smys, 0)} × ${fmt(wall, 3)} × ${fmt(designFactor, 3)} ÷ ${fmt(od, 3)} = ${fmt(designPressure, 1)} psi`,
          `Hot-tap wall factor = ${fmt(hotTapFactor, 2)} for ${fmt(wall, 3)} in wall`,
          `Hot-tap estimate = 2 × ${fmt(smys, 0)} × ${fmt(wall, 3)} × ${fmt(hotTapFactor, 2)} ÷ ${fmt(od, 3)} = ${fmt(hotTapPressure, 1)} psi`,
        ],
        note: "Screening equations only. The first factor must be selected for the applicable class and governing code; the hot-tap factor bands are not a procedure qualification. Neither output is MAOP, a permissible hot-tap pressure, code compliance, or engineering approval. Have a qualified pipeline engineer verify the applicable requirements and procedure.",
      };
    },
  },
  {
    id: "welding-rod-quantity",
    title: "Welding rod estimate",
    category: "Field",
    description: "Estimate welding rod quantity using an empirical per-weld rule.",
    access: "free",
    fields: [
      field("pipeSize", "Nominal pipe size", "in", 12, 0.1),
      field("weldCount", "Number of welds", "welds", 100, 1),
    ],
    calculate: ({ pipeSize, weldCount }) => {
      const poundsPerWeld = (pipeSize / 2) * 0.25;
      const totalPounds = poundsPerWeld * weldCount;
      return {
        outputs: [
          { label: "Estimated rod per weld", value: poundsPerWeld, unit: "lb/weld" },
          { label: "Estimated total rod", value: totalPounds, unit: "lb" },
        ],
        equation: "Rod per weld (lb) = (nominal pipe size (in) ÷ 2) × 0.25; total rod = rod per weld × weld count",
        steps: [
          `Rod per weld = (${fmt(pipeSize, 2)} ÷ 2) × 0.25 = ${fmt(poundsPerWeld, 3)} lb/weld`,
          `Total rod = ${fmt(poundsPerWeld, 3)} × ${fmt(weldCount, 0)} = ${fmt(totalPounds, 2)} lb`,
        ],
        note: "Empirical material estimate only. Actual consumable requirements depend on joint preparation, wall thickness, weld process, pass sequence, procedure, and waste.",
      };
    },
  },
  {
    id: "odorant-conversion",
    title: "Odorant conversions",
    category: "Gas",
    description: "Convert between odorant concentration units and liquid mass/volume.",
    access: "pro",
    fields: [
      field("ppm", "Odorant concentration", "ppm", 10, 0.1),
      field("poundsPerMmcf", "Odorant rate", "lb/MMCFD", 1, 0.1),
      field("percent", "Odorant concentration", "%", 0.25, 0.01),
      field("gallons", "Odorant volume", "gal", 1, 0.1),
      field("pounds", "Odorant mass", "lb", 5, 0.1),
    ],
    calculate: ({ ppm, poundsPerMmcf, percent, gallons, pounds }) => {
      const ppmAsRate = ppm / 4.1;
      const rateAsPpm = poundsPerMmcf * 4.1;
      const percentAsPpm = percent * 10000;
      const ppmAsPercent = ppm * 0.0001;
      const poundsFromGallons = gallons * 6.73;
      const gallonsFromPounds = pounds / 6.73;
      return {
        outputs: [
          { label: "Equivalent rate", value: ppmAsRate, unit: "lb/MMCFD" },
          { label: "Equivalent concentration", value: rateAsPpm, unit: "ppm" },
          { label: "Equivalent concentration", value: percentAsPpm, unit: "ppm" },
          { label: "Equivalent concentration", value: ppmAsPercent, unit: "%" },
          { label: "Equivalent mass", value: poundsFromGallons, unit: "lb" },
          { label: "Equivalent liquid volume", value: gallonsFromPounds, unit: "gal" },
        ],
        equation: "lb/MMCFD = ppm ÷ 4.1; ppm = (lb/MMCFD) × 4.1; ppm = % × 10,000; % = ppm × 0.0001; lb = gal × 6.73; gal = lb ÷ 6.73",
        steps: [
          `${fmt(ppm, 3)} ppm ÷ 4.1 = ${fmt(ppmAsRate, 4)} lb/MMCFD`,
          `${fmt(poundsPerMmcf, 3)} lb/MMCFD × 4.1 = ${fmt(rateAsPpm, 3)} ppm`,
          `${fmt(percent, 4)}% × 10,000 = ${fmt(percentAsPpm, 3)} ppm; ${fmt(ppm, 3)} ppm × 0.0001 = ${fmt(ppmAsPercent, 5)}%`,
          `${fmt(gallons, 3)} gal × 6.73 = ${fmt(poundsFromGallons, 3)} lb; ${fmt(pounds, 3)} lb ÷ 6.73 = ${fmt(gallonsFromPounds, 3)} gal`,
        ],
        note: "Uses a fixed conversion factor of 4.1 and odorant density of 6.73 lb/gal. Verify the odorant product, gas-volume basis, and units before dosing.",
      };
    },
  },
  {
    id: "tape-coating",
    title: "Pipe tape coating",
    category: "Materials",
    description: "Estimate tape surface coverage and rolls, including the entered overlap allowance.",
    access: "pro",
    fields: [
      field("od", "Pipe outside diameter", "in", 4.5, 0.001),
      field("length", "Pipe length", "ft", 40, 1),
      field("rollLength", "Tape length per roll", "ft", 100, 1),
      field("rollWidth", "Tape width", "in", 4, 0.1),
      field("overlapPercent", "Tape overlap", "%", 25, 1),
    ],
    calculate: ({ od, length, rollLength, rollWidth, overlapPercent }) => {
      const pipeArea = (3.1416 * od * length) / 12;
      const grossRollCoverage = (rollLength * rollWidth) / 12;
      const effectiveCoverage = grossRollCoverage * (1 - overlapPercent / 100);
      const rolls = pipeArea / effectiveCoverage;
      return {
        outputs: [
          { label: "Pipe surface area", value: pipeArea, unit: "ft²" },
          { label: "Effective coverage per roll", value: effectiveCoverage, unit: "ft²/roll" },
          { label: "Calculated rolls", value: rolls, unit: "rolls" },
          { label: "Whole rolls to purchase", value: Math.ceil(rolls), unit: "rolls" },
        ],
        equation: "Pipe area = π × OD(in) × length(ft) ÷ 12; effective roll area = roll length × width ÷ 12 × (1 − overlap%); rolls = pipe area ÷ effective roll area",
        steps: [
          `Pipe surface area = π × ${fmt(od, 3)} × ${fmt(length, 2)} ÷ 12 = ${fmt(pipeArea, 3)} ft²`,
          `Effective roll coverage = ${fmt(rollLength, 1)} × ${fmt(rollWidth, 2)} ÷ 12 × (1 − ${fmt(overlapPercent, 1)}%) = ${fmt(effectiveCoverage, 3)} ft²`,
          `Rolls required = ${fmt(pipeArea, 3)} ÷ ${fmt(effectiveCoverage, 3)} = ${fmt(rolls, 3)}; purchase ${Math.ceil(rolls)} whole rolls`,
        ],
        note: "Straight-pipe area estimate only. Excludes fittings, joints, end coverage, surface profile, application loss, and manufacturer-specific coverage guidance.",
      };
    },
  },
  {
    id: "gas-blending",
    title: "Gas blending",
    category: "Gas",
    description: "Calculate the blending-gas volume needed to reach a target heating value by BTU balance.",
    access: "pro",
    fields: [
      field("startingVolume", "Starting gas volume", "scf", 20000000, 1000),
      field("startingBtu", "Starting gas heating value", "BTU/scf", 1060, 1),
      field("targetBtu", "Target blended heating value", "BTU/scf", 1015, 1),
      field("blendBtu", "Blending gas heating value", "BTU/scf", 950, 1),
    ],
    calculate: ({ startingVolume, startingBtu, targetBtu, blendBtu }) => {
      const blendVolume = startingVolume * (startingBtu - targetBtu) / (targetBtu - blendBtu);
      const totalVolume = startingVolume + blendVolume;
      const balance = startingVolume * startingBtu + blendVolume * blendBtu;
      return {
        outputs: [
          { label: "Required blending gas", value: blendVolume, unit: "scf" },
          { label: "Total blended volume", value: totalVolume, unit: "scf" },
          { label: "BTU balance (both streams)", value: balance, unit: "BTU" },
          { label: "Target BTU balance", value: totalVolume * targetBtu, unit: "BTU" },
        ],
        equation: "Vblend = Vstarting × (BTUstarting − BTUtarget) ÷ (BTUtarget − BTUblend); Vtotal = Vstarting + Vblend",
        steps: [
          `Blending volume = ${fmt(startingVolume, 0)} × (${fmt(startingBtu, 2)} − ${fmt(targetBtu, 2)}) ÷ (${fmt(targetBtu, 2)} − ${fmt(blendBtu, 2)}) = ${fmt(blendVolume, 2)} scf`,
          `Total volume = ${fmt(startingVolume, 0)} + ${fmt(blendVolume, 2)} = ${fmt(totalVolume, 2)} scf`,
          `BTU balance = ${fmt(balance, 0)} BTU; target balance = ${fmt(totalVolume * targetBtu, 0)} BTU`,
        ],
        note: "Ideal two-stream BTU balance only. Assumes additive volumes and consistent standard conditions; does not model gas composition, compressibility, contaminants, or operating controls.",
      };
    },
  },
  {
    id: "weld-coupon-strength",
    title: "Weld coupon tensile strength",
    category: "Field",
    description: "Estimate tensile strength from two coupon dimension readings and test-gage pressure.",
    access: "pro",
    fields: [
      field("width1", "Coupon width reading 1", "in", 1.129, 0.001),
      field("width2", "Coupon width reading 2", "in", 1.1245, 0.001),
      field("thickness1", "Coupon thickness reading 1", "in", 0.281, 0.001),
      field("thickness2", "Coupon thickness reading 2", "in", 0.275, 0.001),
      field("gagePressure", "Test-gage pressure", "psi", 12000, 1),
      field("multiplier", "Workbook multiplier", "factor", 2, 0.1),
    ],
    calculate: ({ width1, width2, thickness1, thickness2, gagePressure, multiplier }) => {
      const averageWidth = (width1 + width2) / 2;
      const averageThickness = (thickness1 + thickness2) / 2;
      const area = averageWidth * averageThickness;
      const strength = (gagePressure * multiplier) / area;
      return {
        outputs: [
          { label: "Average coupon width", value: averageWidth, unit: "in" },
          { label: "Average coupon thickness", value: averageThickness, unit: "in" },
          { label: "Coupon cross-sectional area", value: area, unit: "in²" },
          { label: "Estimated tensile strength", value: strength, unit: "psi" },
        ],
        equation: "Average dimension = (reading 1 + reading 2) ÷ 2; area = average width × average thickness; tensile estimate = gage pressure × multiplier ÷ area",
        steps: [
          `Average width = (${fmt(width1, 4)} + ${fmt(width2, 4)}) ÷ 2 = ${fmt(averageWidth, 5)} in`,
          `Average thickness = (${fmt(thickness1, 4)} + ${fmt(thickness2, 4)}) ÷ 2 = ${fmt(averageThickness, 5)} in`,
          `Area = ${fmt(averageWidth, 5)} × ${fmt(averageThickness, 5)} = ${fmt(area, 6)} in²`,
          `Strength = ${fmt(gagePressure, 1)} × ${fmt(multiplier, 2)} ÷ ${fmt(area, 6)} = ${fmt(strength, 1)} psi`,
        ],
        note: "Confirm machine calibration, test setup, specimen preparation, and the required test standard; this estimate is not a certified material property.",
      };
    },
  },
  {
    id: "methanol-drying",
    title: "Pipeline methanol estimate",
    category: "Operations",
    description: "Estimate methanol volume for pipeline drying using a diameter-mile rule.",
    access: "pro",
    fields: [
      field("diameter", "Pipe diameter", "in", 42, 0.1),
      field("length", "Pipeline length", "mi", 100, 0.1),
    ],
    calculate: ({ diameter, length }) => {
      const barrels = 0.1 * diameter * length;
      const gallons = barrels * 42;
      return {
        outputs: [
          { label: "Estimated methanol", value: barrels, unit: "bbl" },
          { label: "Estimated methanol", value: gallons, unit: "gal" },
        ],
        equation: "Methanol (bbl) = 0.1 × pipe diameter(in) × pipeline length(mi); gallons = barrels × 42",
        steps: [
          `Methanol = 0.1 × ${fmt(diameter, 2)} × ${fmt(length, 2)} = ${fmt(barrels, 2)} bbl`,
          `Gallons = ${fmt(barrels, 2)} × 42 = ${fmt(gallons, 2)} gal`,
        ],
        note: "Empirical estimate only. It does not account for moisture load, pipe volume, temperature, chemical compatibility, recovery, disposal, or the project drying procedure.",
      };
    },
  },
  {
    id: "h2s-conversion",
    title: "H₂S concentration conversion",
    category: "Gas",
    description: "Convert hydrogen sulfide concentration between parts per million and grains.",
    access: "free",
    fields: [
      field("ppm", "Hydrogen sulfide concentration", "ppm", 38000, 1),
      field("grains", "Hydrogen sulfide concentration", "grains", 2.45, 0.01),
    ],
    calculate: ({ ppm, grains }) => {
      const grainsFromPpm = ppm / 15.9;
      const ppmFromGrains = grains * 15.9;
      return {
        outputs: [
          { label: "Equivalent grains", value: grainsFromPpm, unit: "grains" },
          { label: "Equivalent concentration", value: ppmFromGrains, unit: "ppm" },
        ],
        equation: "Grains = ppm ÷ 15.9; ppm = grains × 15.9",
        steps: [
          `${fmt(ppm, 2)} ppm ÷ 15.9 = ${fmt(grainsFromPpm, 4)} grains`,
          `${fmt(grains, 4)} grains × 15.9 = ${fmt(ppmFromGrains, 4)} ppm`,
        ],
        note: "Use only with a consistent basis and conventions; verify whether the reported concentration is by volume, mass, or another standard basis.",
      };
    },
  },
  {
    id: "gas-energy-conversion",
    title: "Gas volume & energy conversion",
    category: "Gas",
    description: "Convert between MCF and MMBtu using the entered gas heating value.",
    access: "free",
    fields: [
      field("mcf", "Gas volume", "MCF", 1, 0.1),
      field("heatingValue", "Heating value", "BTU/scf", 900, 1),
      field("mmbtu", "Gas energy", "MMBtu", 1, 0.1),
    ],
    calculate: ({ mcf, heatingValue, mmbtu }) => {
      const energy = (mcf * heatingValue) / 1000;
      const volume = (mmbtu * 1000) / heatingValue;
      return {
        outputs: [
          { label: "Energy from entered volume", value: energy, unit: "MMBtu" },
          { label: "Volume for entered energy", value: volume, unit: "MCF" },
        ],
        equation: "MMBtu = MCF × heating value(BTU/scf) ÷ 1,000; MCF = MMBtu × 1,000 ÷ heating value(BTU/scf)",
        steps: [
          `${fmt(mcf, 3)} MCF × ${fmt(heatingValue, 2)} BTU/scf ÷ 1,000 = ${fmt(energy, 4)} MMBtu`,
          `${fmt(mmbtu, 3)} MMBtu × 1,000 ÷ ${fmt(heatingValue, 2)} = ${fmt(volume, 4)} MCF`,
        ],
        note: "Assumes MCF means 1,000 standard cubic feet and the entered heating value is on a compatible standard basis. Confirm contract and billing conditions before use.",
      };
    },
  },
  {
    id: "nozzle-discharge",
    title: "Nozzle discharge estimate",
    category: "Flow",
    description: "Estimate theoretical discharge from nozzle diameter and pressure using a fixed coefficient.",
    access: "pro",
    fields: [
      field("diameter", "Nozzle orifice diameter", "in", 2, 0.01),
      field("pressure", "Orifice pressure", "psi", 250, 1),
      field("nozzleCount", "Number of nozzles", "nozzles", 1, 1),
    ],
    calculate: ({ diameter, pressure, nozzleCount }) => {
      const headFeet = pressure / 0.433;
      const perNozzle = 19.636 * (0.982 * diameter ** 2) * Math.sqrt(headFeet);
      const total = perNozzle * nozzleCount;
      return {
        outputs: [
          { label: "Theoretical flow per nozzle", value: perNozzle, unit: "GPM" },
          { label: "Total theoretical flow", value: total, unit: "GPM" },
          { label: "Total theoretical flow", value: total * 0.0238077214, unit: "bbl/min" },
        ],
        equation: "Head(ft H₂O) = pressure(psi) ÷ 0.433; flow(nozzle) = 19.636 × (0.982 × diameter²) × √head; total flow = flow × nozzle count",
        steps: [
          `Head = ${fmt(pressure, 2)} ÷ 0.433 = ${fmt(headFeet, 3)} ft H₂O`,
          `Per-nozzle flow = 19.636 × (0.982 × ${fmt(diameter, 3)}²) × √${fmt(headFeet, 3)} = ${fmt(perNozzle, 2)} GPM`,
          `Total flow = ${fmt(perNozzle, 2)} × ${fmt(nozzleCount, 0)} = ${fmt(total, 2)} GPM`,
        ],
        note: "Uses a theoretical coefficient and does not model discharge coefficient changes, fluid properties, piping losses, nozzle limits, or pump curves. Do not use alone to select or operate pressurized equipment.",
      };
    },
  },
  {
    id: "piston-pump-capacity",
    title: "Piston pump volume",
    category: "Flow",
    description: "Estimate displacement and flow from piston size, stroke, piston count, and engine RPM.",
    access: "pro",
    fields: [
      field("diameter", "Piston diameter", "in", 1, 0.01),
      field("stroke", "Piston stroke", "in", 4, 0.1),
      field("pistonCount", "Number of pistons", "pistons", 3, 1),
      field("rpm", "Engine speed", "RPM", 400, 1),
    ],
    calculate: ({ diameter, stroke, pistonCount, rpm }) => {
      const cubicInchesPerRevolution = (3.14159 / 4) * diameter ** 2 * stroke * pistonCount;
      const gallonsPerRevolution = cubicInchesPerRevolution * 0.00432900433;
      const gallonsPerMinute = gallonsPerRevolution * rpm;
      return {
        outputs: [
          { label: "Displacement per revolution", value: gallonsPerRevolution, unit: "gal/rev" },
          { label: "Estimated pump flow", value: gallonsPerMinute, unit: "GPM" },
          { label: "Displacement per revolution", value: gallonsPerRevolution * 3785.4411931711, unit: "cm³/rev" },
        ],
        equation: "Displacement = (π ÷ 4) × piston diameter² × stroke × piston count × 0.00432900433; GPM = displacement × engine RPM",
        steps: [
          `Piston displacement = (π ÷ 4) × ${fmt(diameter, 3)}² × ${fmt(stroke, 3)} × ${fmt(pistonCount, 0)} = ${fmt(cubicInchesPerRevolution, 4)} in³/rev`,
          `Gallons per revolution = ${fmt(cubicInchesPerRevolution, 4)} × 0.00432900433 = ${fmt(gallonsPerRevolution, 6)} gal/rev`,
          `Estimated flow = ${fmt(gallonsPerRevolution, 6)} × ${fmt(rpm, 1)} = ${fmt(gallonsPerMinute, 3)} GPM`,
        ],
        note: "Uses a displacement model and assumes one pumping stroke per engine revolution. Does not account for drive ratio, volumetric efficiency, leakage, valve behavior, or pressure.",
      };
    },
  },
  {
    id: "chemical-injection",
    title: "Pipeline chemical injection",
    category: "Operations",
    description: "Estimate pipeline liquid volume, chemical dose, and injection rate using a ppm method.",
    access: "pro",
    fields: [
      field("od", "Pipe outside diameter", "in", 12.75, 0.001),
      field("wall", "Pipe wall thickness", "in", 0.406, 0.001),
      field("length", "Pipeline length", "ft", 5280, 1),
      field("ppm", "Target chemical concentration", "ppm", 250, 1),
      field("waterRate", "Water fill rate", "GPM", 100, 1),
      field("pumpVolume", "Chemical pump volume per stroke", "gal/stroke", 0.0019, 0.0001),
    ],
    calculate: ({ od, wall, length, ppm, waterRate, pumpVolume }) => {
      const insideDiameter = od - 2 * wall;
      const gallonsPerFoot = insideDiameter ** 2 * 0.0408;
      const pipelineGallons = gallonsPerFoot * length;
      const chemicalGallons = (ppm * pipelineGallons) / 1000000;
      const chemicalPounds = chemicalGallons * 8;
      const fillTimeMinutes = pipelineGallons / waterRate;
      const chemicalRate = chemicalGallons / fillTimeMinutes;
      const strokesPerMinute = chemicalRate / pumpVolume;
      return {
        outputs: [
          { label: "Pipeline liquid volume", value: pipelineGallons, unit: "gal" },
          { label: "Chemical required", value: chemicalGallons, unit: "gal" },
          { label: "Chemical mass estimate", value: chemicalPounds, unit: "lb" },
          { label: "Line fill time", value: fillTimeMinutes, unit: "min" },
          { label: "Chemical injection rate", value: chemicalRate, unit: "GPM" },
          { label: "Pump rate", value: strokesPerMinute, unit: "strokes/min" },
        ],
        equation: "ID = OD − 2 × WT; pipe gal = ID² × 0.0408 × length; chemical gal = pipe gal × ppm ÷ 1,000,000; injection GPM = chemical gal ÷ (pipe gal ÷ water GPM)",
        steps: [
          `Inside diameter = ${fmt(od, 3)} − 2 × ${fmt(wall, 3)} = ${fmt(insideDiameter, 3)} in`,
          `Pipeline volume = ${fmt(insideDiameter, 3)}² × 0.0408 × ${fmt(length, 1)} = ${fmt(pipelineGallons, 2)} gal`,
          `Chemical dose = ${fmt(pipelineGallons, 2)} × ${fmt(ppm, 2)} ÷ 1,000,000 = ${fmt(chemicalGallons, 4)} gal (about ${fmt(chemicalPounds, 2)} lb at 8 lb/gal)`,
          `Fill time = ${fmt(pipelineGallons, 2)} ÷ ${fmt(waterRate, 2)} = ${fmt(fillTimeMinutes, 2)} min; injection = ${fmt(chemicalRate, 5)} GPM or ${fmt(strokesPerMinute, 2)} strokes/min`,
        ],
        note: "Assumes chemical density of 8 lb/gal and constant water flow. Replace that assumption for the product in use. Verify dose, compatibility, discharge controls, and procedure with qualified personnel.",
      };
    },
  },
  {
    id: "gel-slug-sizing",
    title: "Gel slug estimate",
    category: "Operations",
    description: "Estimate gel volume and slug length using a gallons-per-inch-mile rule.",
    access: "pro",
    fields: [
      field("od", "Pipe outside diameter", "in", 12.75, 0.001),
      field("wall", "Pipe wall thickness", "in", 0.406, 0.001),
      field("length", "Pipeline length", "mi", 10, 0.1),
    ],
    calculate: ({ od, wall, length }) => {
      const insideDiameter = od - 2 * wall;
      const gallonsPerFoot = insideDiameter ** 2 * 0.0408;
      const gallons = 10 * insideDiameter * length;
      const slugLength = gallons / gallonsPerFoot;
      return {
        outputs: [
          { label: "Estimated gel volume", value: gallons, unit: "gal" },
          { label: "Estimated gel volume", value: gallons / 42, unit: "bbl" },
          { label: "Estimated slug length", value: slugLength, unit: "ft" },
        ],
        equation: "ID = OD − 2 × WT; gel volume = 10 × ID(in) × length(mi); slug length = gel gallons ÷ (ID² × 0.0408 gal/ft)",
        steps: [
          `Inside diameter = ${fmt(od, 3)} − 2 × ${fmt(wall, 3)} = ${fmt(insideDiameter, 3)} in`,
          `Gel volume = 10 × ${fmt(insideDiameter, 3)} × ${fmt(length, 2)} = ${fmt(gallons, 2)} gal (${fmt(gallons / 42, 2)} bbl)`,
          `Gallons per foot = ${fmt(insideDiameter, 3)}² × 0.0408 = ${fmt(gallonsPerFoot, 4)} gal/ft; slug length = ${fmt(slugLength, 2)} ft`,
        ],
        note: "Empirical estimate only. Confirm the gel formulation, required slug size, line condition, and job procedure; this rule is not a displacement or cleaning design model.",
      };
    },
  },
  {
    id: "gauging-plate-sizing",
    title: "Gauging plate sizing",
    category: "Field",
    description: "Estimate plate diameter as a selected percentage of the pipe's calculated inside diameter.",
    access: "free",
    fields: [
      field("od", "Pipe outside diameter", "in", 12.75, 0.001),
      field("wall", "Heaviest pipe wall thickness", "in", 0.562, 0.001),
      field("percent", "Plate percentage of inside diameter", "%", 94, 0.1),
    ],
    calculate: ({ od, wall, percent }) => {
      const insideDiameter = od - 2 * wall;
      const plateDiameter = insideDiameter * percent / 100;
      return {
        outputs: [
          { label: "Pipe inside diameter", value: insideDiameter, unit: "in" },
          { label: "Estimated gauging plate diameter", value: plateDiameter, unit: "in" },
        ],
        equation: "Inside diameter = OD − 2 × heaviest wall; plate diameter = inside diameter × selected percentage",
        steps: [
          `Inside diameter = ${fmt(od, 3)} − 2 × ${fmt(wall, 3)} = ${fmt(insideDiameter, 3)} in`,
          `Plate diameter = ${fmt(insideDiameter, 3)} × ${fmt(percent, 2)}% = ${fmt(plateDiameter, 3)} in`,
        ],
        note: "Uses a default 94% factor and user-entered OD rather than a limited nominal-size lookup table. Verify the governing specification, pig/plate requirements, welds, bends, and actual pipe dimensions before fabrication.",
      };
    },
  },
  {
    id: "pipe-buoyancy",
    title: "Pipe buoyancy estimate",
    category: "Design",
    description: "Estimate static upward or downward force from pipe, coating, and displaced fluid geometry.",
    access: "pro",
    fields: [
      field("od", "Pipe outside diameter", "in", 12.75, 0.001),
      field("wall", "Pipe wall thickness", "in", 0.406, 0.001),
      field("length", "Pipe length", "ft", 100, 1),
      field("coatingThickness", "Coating thickness", "in", 0, 0.01),
      field("steelDensity", "Steel density", "lb/ft³", 490, 1),
      field("coatingDensity", "Coating density", "lb/ft³", 150, 1),
      field("fluidDensity", "Surrounding fluid density", "lb/ft³", 62.4, 0.1),
    ],
    calculate: ({ od, wall, length, coatingThickness, steelDensity, coatingDensity, fluidDensity }) => {
      const outsideRadiusFeet = od / 24;
      const insideRadiusFeet = (od - 2 * wall) / 24;
      const coatedRadiusFeet = (od + 2 * coatingThickness) / 24;
      const steelArea = Math.PI * (outsideRadiusFeet ** 2 - insideRadiusFeet ** 2);
      const coatingArea = Math.PI * (coatedRadiusFeet ** 2 - outsideRadiusFeet ** 2);
      const displacedArea = Math.PI * coatedRadiusFeet ** 2;
      const steelWeightPerFoot = steelArea * steelDensity;
      const coatingWeightPerFoot = coatingArea * coatingDensity;
      const buoyancyPerFoot = displacedArea * fluidDensity - steelWeightPerFoot - coatingWeightPerFoot;
      return {
        outputs: [
          { label: "Displaced fluid weight", value: displacedArea * fluidDensity, unit: "lb/ft" },
          { label: "Steel weight", value: steelWeightPerFoot, unit: "lb/ft" },
          { label: "Coating weight", value: coatingWeightPerFoot, unit: "lb/ft" },
          { label: "Net force (positive is upward)", value: buoyancyPerFoot, unit: "lb/ft" },
          { label: "Net force over entered length", value: buoyancyPerFoot * length, unit: "lbf" },
        ],
        equation: "Net buoyancy per foot = fluid density × coated outside area − steel density × steel-wall area − coating density × coating-annulus area",
        steps: [
          `Inside diameter = ${fmt(od, 3)} − 2 × ${fmt(wall, 3)} = ${fmt(od - 2 * wall, 3)} in`,
          `Displaced weight = π × (${fmt(od + 2 * coatingThickness, 3)} ÷ 24)² × ${fmt(fluidDensity, 2)} = ${fmt(displacedArea * fluidDensity, 3)} lb/ft`,
          `Steel = ${fmt(steelArea, 5)} ft² × ${fmt(steelDensity, 2)} = ${fmt(steelWeightPerFoot, 3)} lb/ft; coating = ${fmt(coatingArea, 5)} ft² × ${fmt(coatingDensity, 2)} = ${fmt(coatingWeightPerFoot, 3)} lb/ft`,
          `Net = ${fmt(displacedArea * fluidDensity, 3)} − ${fmt(steelWeightPerFoot, 3)} − ${fmt(coatingWeightPerFoot, 3)} = ${fmt(buoyancyPerFoot, 3)} lb/ft`,
        ],
        note: "Simplified fully submerged static geometry. Positive values indicate upward force. Excludes contents, soil cover, anchors, current, restraint, safety factors, and construction conditions; not an uplift or anchoring design.",
      };
    },
  },
  {
    id: "horizontal-tank-volume",
    title: "Horizontal tank volume",
    category: "Volume",
    description: "Calculate liquid volume in a horizontal flat-end cylindrical tank from its level height.",
    access: "free",
    fields: [
      field("diameter", "Tank inside diameter", "in", 45, 0.1),
      field("length", "Tank inside length", "in", 146, 0.1),
      field("level", "Liquid height from bottom", "in", 22.5, 0.1),
    ],
    calculate: ({ diameter, length, level }) => {
      const radius = diameter / 2;
      const offset = radius - level;
      const segmentArea = radius ** 2 * Math.acos(offset / radius) -
        offset * Math.sqrt(Math.max(0, radius ** 2 - offset ** 2));
      const cubicInches = segmentArea * length;
      const gallons = cubicInches / 231;
      return {
        outputs: [
          { label: "Liquid volume", value: gallons, unit: "gal" },
          { label: "Liquid volume", value: gallons / 42, unit: "bbl" },
          { label: "Fill percentage", value: (segmentArea / (Math.PI * radius ** 2)) * 100, unit: "%" },
        ],
        equation: "Segment area = r² × arccos((r − h) ÷ r) − (r − h) × √(r² − (r − h)²); gallons = segment area × tank length ÷ 231",
        steps: [
          `Radius = ${fmt(diameter, 3)} ÷ 2 = ${fmt(radius, 3)} in; liquid height = ${fmt(level, 3)} in`,
          `Circular-segment area = ${fmt(segmentArea, 3)} in²`,
          `Volume = ${fmt(segmentArea, 3)} × ${fmt(length, 2)} ÷ 231 = ${fmt(gallons, 3)} gal (${fmt(gallons / 42, 3)} bbl)`,
        ],
        note: "Exact circular-segment geometry for a horizontal cylinder with flat ends. Assumes the entered dimensions are internal; excludes dished ends, internals, tilt, dead volume, and calibration-table corrections.",
      };
    },
  },
  {
    id: "tank-gas-storage",
    title: "Tank gas storage & runtime",
    category: "Gas",
    description: "Estimate usable standard gas volume and runtime from tank capacity, pressure range, and meter demand.",
    access: "pro",
    fields: [
      field("tankVolume", "Tank water capacity", "gal", 8000, 1),
      field("fillPressure", "Tank fill pressure", "psig", 250, 1),
      field("minimumPressure", "Minimum usable tank pressure", "psig", 20, 1),
      field("standardPressure", "Reference atmospheric pressure", "psia", 13.65, 0.01),
      field("meterPressure", "Meter pressure", "psig", 56, 1),
      field("meterFlow", "Meter flow", "CF/min", 20, 0.1),
    ],
    calculate: ({ tankVolume, fillPressure, minimumPressure, standardPressure, meterPressure, meterFlow }) => {
      const tankVolumeCubicFeet = tankVolume * 0.1337;
      const usableGas = tankVolumeCubicFeet * ((fillPressure - minimumPressure) / standardPressure);
      const correctedDemand = ((meterPressure + standardPressure) / standardPressure) * 60 * meterFlow;
      const runtime = usableGas / correctedDemand;
      return {
        outputs: [
          { label: "Estimated usable gas", value: usableGas, unit: "ft³" },
          { label: "Pressure-corrected meter demand", value: correctedDemand, unit: "ft³/h" },
          { label: "Estimated runtime", value: runtime, unit: "h" },
        ],
        equation: "Tank volume(ft³) = water capacity(gal) × 0.1337; usable gas = tank volume × (fill psig − minimum psig) ÷ reference psia; corrected demand = ((meter psig + reference psia) ÷ reference psia) × 60 × meter CF/min",
        steps: [
          `Tank volume = ${fmt(tankVolume, 2)} × 0.1337 = ${fmt(tankVolumeCubicFeet, 3)} ft³`,
          `Usable gas = ${fmt(tankVolumeCubicFeet, 3)} × (${fmt(fillPressure, 2)} − ${fmt(minimumPressure, 2)}) ÷ ${fmt(standardPressure, 2)} = ${fmt(usableGas, 2)} ft³`,
          `Corrected demand = ((${fmt(meterPressure, 2)} + ${fmt(standardPressure, 2)}) ÷ ${fmt(standardPressure, 2)}) × 60 × ${fmt(meterFlow, 2)} = ${fmt(correctedDemand, 2)} ft³/h`,
          `Runtime = ${fmt(usableGas, 2)} ÷ ${fmt(correctedDemand, 2)} = ${fmt(runtime, 3)} h`,
        ],
        note: "Uses a pressure-ratio estimate for an ideal gas and assumes constant meter demand. Verify the tank's rated water capacity, minimum usable pressure, gas standard conditions, and regulator/meter behavior.",
      };
    },
  },
];

export const calculators: CalculatorDefinition[] = [...baseCalculators, ...advancedCalculators];

export function getCalculator(id: CalculatorId): CalculatorDefinition {
  const calculator = calculators.find((item) => item.id === id);
  if (!calculator) throw new Error(`Unknown calculator: ${id}`);
  return calculator;
}

export function getInitialInputs(calculator: CalculatorDefinition): CalculatorInputs {
  return Object.fromEntries(calculator.fields.map(({ id, defaultValue }) => [id, defaultValue]));
}

export function validateCalculatorInputs(
  calculator: CalculatorDefinition,
  inputs: CalculatorInputs,
): string | null {
  for (const item of calculator.fields) {
    if (!Number.isFinite(inputs[item.id]) || inputs[item.id] < item.min) {
      return `${item.label} must be ${item.min === 0 ? "zero or greater" : `at least ${item.min}`}.`;
    }
  }

  const insideDiameter = (od: number, wall: number) => od - 2 * wall;
  switch (calculator.id) {
    case "pipe-capacity":
      if (insideDiameter(inputs.od, inputs.wall) <= 0) return "Pipe inside diameter must be greater than zero.";
      if (inputs.length <= 0) return "Pipeline length must be greater than zero.";
      break;
    case "hydrostatic-pressure":
      break;
    case "concrete-volume":
      if (inputs.length <= 0 || inputs.width <= 0 || inputs.thickness <= 0) {
        return "Length, width, and thickness must be greater than zero.";
      }
      break;
    case "gas-velocity":
      if (insideDiameter(inputs.od, inputs.wall) <= 0) return "Pipe inside diameter must be greater than zero.";
      if (inputs.barometric <= 0 || inputs.pressure + inputs.barometric <= 0) {
        return "Absolute line pressure must be greater than zero.";
      }
      if (inputs.temperature <= -460) return "Gas temperature must be above absolute zero.";
      break;
    case "pig-speed":
      if (insideDiameter(inputs.od, inputs.wall) <= 0) return "Pipe inside diameter must be greater than zero.";
      if (inputs.flow <= 0) return "Gas volume must be greater than zero.";
      if (inputs.barometric <= 0 || inputs.pressure + inputs.barometric <= 0) {
        return "Absolute line pressure must be greater than zero.";
      }
      break;
    case "water-pig-tracker":
      if (insideDiameter(inputs.od, inputs.wall) <= 0) return "Pipe inside diameter must be greater than zero.";
      if (inputs.length <= 0) return "Pipeline length must be greater than zero.";
      if (inputs.rate <= 0) return "Pump rate must be greater than zero.";
      break;
    case "pig-trap-dimensions":
      if (inputs.nominal <= 0 || inputs.oversized <= 0 || inputs.pigLength <= 0) {
        return "Barrel diameters and smart pig length must be greater than zero.";
      }
      break;
    case "cylindrical-volume":
      if (inputs.diameter <= 0 || inputs.length <= 0) return "Diameter and length must be greater than zero.";
      break;
    case "annular-volume":
      if (inputs.outerDiameter <= inputs.innerDiameter) {
        return "Outer diameter must be greater than inner diameter.";
      }
      if (inputs.length <= 0) return "Annulus length must be greater than zero.";
      break;
    case "liquid-flow-velocity":
      if (inputs.flow <= 0 || inputs.insideDiameter <= 0) {
        return "Flow rate and inside diameter must be greater than zero.";
      }
      break;
    case "liquid-pressure-loss":
      if (inputs.flow <= 0 || inputs.insideDiameter <= 0 || inputs.length <= 0) {
        return "Flow rate, inside diameter, and pipe length must be greater than zero.";
      }
      if (inputs.density <= 0 || inputs.viscosity <= 0) {
        return "Density and viscosity must be greater than zero.";
      }
      if (inputs.roughness >= inputs.insideDiameter) {
        return "Absolute roughness must be smaller than pipe inside diameter.";
      }
      break;
    case "pipe-steel-weight":
      if (insideDiameter(inputs.od, inputs.wall) <= 0) return "Pipe inside diameter must be greater than zero.";
      if (inputs.length <= 0 || inputs.density <= 0) return "Length and material density must be greater than zero.";
      break;
    case "pipe-coating-area":
      if (inputs.od <= 0 || inputs.length <= 0) return "Outside diameter and length must be greater than zero.";
      break;
    case "thermal-expansion":
      if (inputs.length <= 0 || inputs.coefficient <= 0) {
        return "Length and expansion coefficient must be greater than zero.";
      }
      break;
    case "trench-backfill-volume":
      if (inputs.length <= 0 || inputs.width <= 0 || inputs.depth <= 0 || inputs.pipeDiameter <= 0) {
        return "Trench dimensions and pipe diameter must be greater than zero.";
      }
      if (inputs.pipeDiameter / 12 >= inputs.width || inputs.pipeDiameter / 12 >= inputs.depth) {
        return "Pipe outside diameter must be smaller than trench width and depth.";
      }
      break;
    case "pressure-conversion":
      if (inputs.barometricPressure <= 0 || inputs.gaugePressure + inputs.barometricPressure <= 0) {
        return "Barometric pressure and absolute pressure must be greater than zero.";
      }
      break;
    case "hoop-stress-screen":
      if (insideDiameter(inputs.od, inputs.wall) <= 0) return "Pipe inside diameter must be greater than zero.";
      if (inputs.allowableStress <= 0) return "User-specified allowable stress must be greater than zero.";
      break;
    case "gas-rate-time":
      if (inputs.flowRate <= 0) return "Gas flow rate must be greater than zero.";
      if (inputs.hours + inputs.minutes / 60 <= 0) return "Elapsed time must be greater than zero.";
      if (inputs.targetVolume <= 0) return "Target gas volume must be greater than zero.";
      break;
    case "gas-linepack":
      if (insideDiameter(inputs.od, inputs.wall) <= 0) return "Pipe inside diameter must be greater than zero.";
      if (inputs.wall <= 0 || inputs.length <= 0) return "Wall thickness and pipeline length must be greater than zero.";
      break;
    case "gas-line-sizing":
      if (insideDiameter(inputs.od, inputs.wall) <= 0) return "Pipe inside diameter must be greater than zero.";
      if (inputs.wall <= 0 || inputs.length <= 0 || inputs.barometricPressure <= 0) {
        return "Wall thickness, pipeline length, and atmospheric pressure must be greater than zero.";
      }
      if (inputs.startingPressure + inputs.barometricPressure <= inputs.endingPressure + inputs.barometricPressure) {
        return "Starting absolute pressure must be greater than ending absolute pressure.";
      }
      break;
    case "pipeline-pressure-screens":
      if (insideDiameter(inputs.od, inputs.wall) <= 0) return "Pipe inside diameter must be greater than zero.";
      if (inputs.wall <= 0 || inputs.smys <= 0 || inputs.designFactor <= 0 || inputs.designFactor > 1) {
        return "Wall thickness, specified yield strength, and design factor (up to 1) must be valid.";
      }
      break;
    case "welding-rod-quantity":
      if (inputs.pipeSize <= 0 || inputs.weldCount <= 0) {
        return "Pipe size and weld count must be greater than zero.";
      }
      if (!Number.isInteger(inputs.weldCount)) return "Weld count must be a whole number.";
      break;
    case "odorant-conversion":
      break;
    case "tape-coating":
      if (inputs.od <= 0 || inputs.length <= 0 || inputs.rollLength <= 0 || inputs.rollWidth <= 0) {
        return "Pipe dimensions and roll dimensions must be greater than zero.";
      }
      if (inputs.overlapPercent >= 100) return "Tape overlap must be less than 100%.";
      break;
    case "gas-blending":
      if (inputs.startingVolume <= 0 || inputs.startingBtu <= 0 || inputs.targetBtu <= 0 || inputs.blendBtu < 0) {
        return "Starting volume and starting/target heating values must be positive; blending-stream heating value cannot be negative.";
      }
      if (inputs.targetBtu <= Math.min(inputs.startingBtu, inputs.blendBtu) ||
        inputs.targetBtu >= Math.max(inputs.startingBtu, inputs.blendBtu)) {
        return "Target heating value must lie strictly between the two stream heating values.";
      }
      break;
    case "weld-coupon-strength":
      if (
        inputs.width1 <= 0 || inputs.width2 <= 0 ||
        inputs.thickness1 <= 0 || inputs.thickness2 <= 0 ||
        inputs.gagePressure <= 0 || inputs.multiplier <= 0
      ) {
        return "Coupon dimensions, test pressure, and multiplier must be greater than zero.";
      }
      break;
    case "methanol-drying":
      if (inputs.diameter <= 0 || inputs.length <= 0) {
        return "Pipe diameter and pipeline length must be greater than zero.";
      }
      break;
    case "h2s-conversion":
      break;
    case "gas-energy-conversion":
      if (inputs.heatingValue <= 0) return "Heating value must be greater than zero.";
      break;
    case "nozzle-discharge":
      if (inputs.diameter <= 0 || inputs.nozzleCount <= 0) {
        return "Nozzle diameter and nozzle count must be greater than zero.";
      }
      if (!Number.isInteger(inputs.nozzleCount)) return "Nozzle count must be a whole number.";
      break;
    case "piston-pump-capacity":
      if (inputs.diameter <= 0 || inputs.stroke <= 0 || inputs.pistonCount <= 0 || inputs.rpm <= 0) {
        return "Piston dimensions, piston count, and engine speed must be greater than zero.";
      }
      if (!Number.isInteger(inputs.pistonCount)) return "Piston count must be a whole number.";
      break;
    case "chemical-injection":
      if (insideDiameter(inputs.od, inputs.wall) <= 0) return "Pipe inside diameter must be greater than zero.";
      if (inputs.wall <= 0 || inputs.length <= 0 || inputs.waterRate <= 0 || inputs.pumpVolume <= 0) {
        return "Wall thickness, pipeline length, water fill rate, and pump volume per stroke must be greater than zero.";
      }
      break;
    case "gel-slug-sizing":
      if (insideDiameter(inputs.od, inputs.wall) <= 0) return "Pipe inside diameter must be greater than zero.";
      if (inputs.wall <= 0 || inputs.length <= 0) return "Wall thickness and pipeline length must be greater than zero.";
      break;
    case "gauging-plate-sizing":
      if (insideDiameter(inputs.od, inputs.wall) <= 0) return "Pipe inside diameter must be greater than zero.";
      if (inputs.wall <= 0 || inputs.percent <= 0 || inputs.percent > 100) {
        return "Plate percentage must be greater than zero and no more than 100%.";
      }
      break;
    case "pipe-buoyancy":
      if (insideDiameter(inputs.od, inputs.wall) <= 0) return "Pipe inside diameter must be greater than zero.";
      if (inputs.wall <= 0 || inputs.length <= 0 || inputs.steelDensity <= 0 || inputs.fluidDensity <= 0) {
        return "Wall thickness, pipe length, steel density, and fluid density must be greater than zero.";
      }
      break;
    case "horizontal-tank-volume":
      if (inputs.diameter <= 0 || inputs.length <= 0) {
        return "Tank diameter and length must be greater than zero.";
      }
      if (inputs.level > inputs.diameter) return "Liquid height cannot exceed tank diameter.";
      break;
    case "tank-gas-storage":
      if (inputs.tankVolume <= 0 || inputs.fillPressure <= inputs.minimumPressure) {
        return "Tank capacity must be positive and fill pressure must exceed minimum usable pressure.";
      }
      if (inputs.standardPressure <= 0 || inputs.meterFlow <= 0) {
        return "Reference pressure and meter flow must be greater than zero.";
      }
      break;
    case "compressor-horsepower":
      if (inputs.dischargePressure <= inputs.suctionPressure) {
        return "Discharge pressure must exceed suction pressure.";
      }
      if (inputs.suctionTemperature <= -459.67) return "Suction temperature must be above absolute zero.";
      if (inputs.gasGravity > 2) return "Gas specific gravity is outside the supported screening range (0.1 to 2.0).";
      if (inputs.isentropicEfficiency > 100 || inputs.polytropicEfficiency > 100 || inputs.mechanicalEfficiency > 100) {
        return "Compressor efficiencies cannot exceed 100%.";
      }
      break;
    case "compression-staging":
      if (inputs.discharge <= inputs.suction) return "Final discharge pressure must exceed suction pressure.";
      if (inputs.intercoolerLimit <= -459.67 || inputs.suctionTemperature <= -459.67) {
        return "Suction and interstage temperatures must be above absolute zero.";
      }
      break;
    case "compressor-discharge-temperature":
      if (inputs.dischargePressure <= inputs.suctionPressure) return "Discharge pressure must exceed suction pressure.";
      if (inputs.suctionTemperature <= -459.67 || inputs.temperatureLimit <= -459.67) {
        return "Temperatures must be above absolute zero.";
      }
      break;
    case "acfm-cylinder-sizing":
      if (inputs.pressure <= 0 || inputs.temperature <= -459.67) {
        return "Inlet pressure must be positive and temperature must be above absolute zero.";
      }
      if (inputs.volumetricEfficiency > 100) return "Volumetric efficiency cannot exceed 100%.";
      break;
    case "gas-z-factor":
      if (inputs.pressure <= 0 || inputs.temperature <= -459.67) {
        return "Absolute pressure must be positive and temperature must be above absolute zero.";
      }
      if (inputs.gasGravity > 2) return "Gas specific gravity is outside the supported screening range (0.1 to 2.0).";
      break;
    case "gas-maop-screen":
    case "liquid-mop-screen":
      if (inputs.od <= 2 * inputs.wall) return "Pipe wall thickness must be less than half the outside diameter.";
      if (inputs.designFactor > 1 || inputs.jointFactor > 1 || inputs.temperatureFactor > 1) {
        return "Design, joint, and temperature factors cannot exceed 1.0.";
      }
      break;
    case "hydrotest-squeeze":
      if (inputs.od <= 2 * inputs.wall) return "Pipe wall thickness must be less than half the outside diameter.";
      if (inputs.length <= 0 || inputs.targetPressure <= inputs.startPressure) {
        return "Test length must be positive and target pressure must exceed starting pressure.";
      }
      if (inputs.waterBulkModulus <= 0 || inputs.steelModulus <= 0 || inputs.poisson >= 0.5) {
        return "Material moduli must be positive and Poisson ratio must be less than 0.5.";
      }
      break;
    case "corrosion-b31g-screen":
      if (inputs.od <= 2 * inputs.wall) return "Pipe wall thickness must be less than half the outside diameter.";
      if (inputs.depth >= inputs.wall) return "Corrosion depth must be less than the nominal wall thickness.";
      if (inputs.length <= 0 || inputs.designFactor > 1) {
        return "Corrosion length must be positive and design factor cannot exceed 1.0.";
      }
      break;
    case "bend-radius-miter":
      if (inputs.od <= 0 || inputs.radiusFactor <= 0 || inputs.totalAngle <= 0) {
        return "Pipe diameter, radius factor, and total deflection must be greater than zero.";
      }
      if (!Number.isInteger(inputs.miterCount)) return "Miter joint count must be a whole number.";
      break;
    case "pipe-span-spacing":
      if (inputs.od <= 2 * inputs.wall) return "Pipe wall thickness must be less than half the outside diameter.";
      if (inputs.steelDensity <= 0 || inputs.allowableStress <= 0 ||
        inputs.deflectionLimit <= 0 || inputs.elasticModulus <= 0) {
        return "Steel density, allowable stress, deflection limit, and elastic modulus must be positive.";
      }
      break;
    case "hydrate-inhibitor":
      if (inputs.gasFlow <= 0 || inputs.coefficient <= 0 || inputs.inhibitorDensity <= 0) {
        return "Gas flow, Hammerschmidt coefficient, and inhibitor density must be positive.";
      }
      if (inputs.hydrateTemperature <= -459.67 || inputs.operatingTemperature <= -459.67) {
        return "Temperatures must be above absolute zero.";
      }
      break;
    case "erosional-velocity":
      if (inputs.density <= 0 || inputs.cFactor <= 0) return "Mixture density and C-factor must be positive.";
      break;
    case "pipeline-blowdown":
      if (inputs.id <= 0 || inputs.length <= 0 || inputs.orifice <= 0) {
        return "Pipeline diameter, length, and vent diameter must be positive.";
      }
      if (inputs.startPressure <= inputs.endPressure) {
        return "Starting pressure must exceed ending pressure.";
      }
      if (inputs.dischargeCoefficient > 1 || inputs.temperature <= -459.67) {
        return "Discharge coefficient cannot exceed 1.0 and gas temperature must be above absolute zero.";
      }
      break;
    case "orifice-gas-meter":
      if (inputs.orifice >= inputs.pipeId) return "Orifice bore must be smaller than the meter tube inside diameter.";
      if (inputs.staticPressure <= 0 || inputs.temperature <= -459.67) {
        return "Static pressure must be positive and gas temperature must be above absolute zero.";
      }
      if (inputs.expansibility > 1 || inputs.dischargeCoefficient > 1) {
        return "Discharge and expansion factors cannot exceed 1.0.";
      }
      break;
    case "separator-sizing":
      if (inputs.pressure <= 0 || inputs.temperature <= -459.67) {
        return "Operating pressure must be positive and temperature must be above absolute zero.";
      }
      if (inputs.liquidDensity <= 0 || inputs.kFactor <= 0 || inputs.maxLd <= 0) {
        return "Liquid density, Souders–Brown K factor, and maximum L/D must be positive.";
      }
      if (inputs.gasGravity > 2) return "Gas specific gravity is outside the supported screening range (0.1 to 2.0).";
      if (inputs.liquidDensity <= inputs.pressure * 144 *
        (inputs.gasGravity * 28.967) /
        (inputs.z * 1545.349 * (inputs.temperature + 459.67))) {
        return "Liquid density must exceed calculated gas density for the Souders–Brown screen.";
      }
      break;
    case "hdd-pullback":
      if (inputs.boreDiameter <= inputs.pipeDiameter) return "Borehole diameter must exceed carrier pipe diameter.";
      if (inputs.length <= 0) return "Bore length must be greater than zero.";
      break;
    case "cathodic-protection":
      if (inputs.length <= 0 || inputs.life <= 0 || inputs.capacity <= 0 || inputs.anodeWeight <= 0) {
        return "Protected length, design life, anode capacity, and anode weight must be positive.";
      }
      if (inputs.breakdown > 100 || inputs.utilization > 1) {
        return "Coating breakdown cannot exceed 100% and utilization factor cannot exceed 1.0.";
      }
      break;
    case "casing-clearance":
      if (inputs.casingId <= inputs.carrierOd) return "Casing inside diameter must exceed carrier pipe outside diameter.";
      break;
  }
  return null;
}

export function formatOutput(value: number): string {
  return Number(value.toFixed(2)).toLocaleString("en-US", { maximumFractionDigits: 2 });
}
