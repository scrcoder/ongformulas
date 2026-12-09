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
  | "hoop-stress-screen";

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

export const calculators: CalculatorDefinition[] = [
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
        note: "The 0.0408 factor is the workbook's gallons-per-foot conversion for inside diameter in inches.",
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
        note: "Uses the source workbook's freshwater gradient of 0.433 psi per foot and 14.7 psi atmospheric pressure.",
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
        note: "For rectangular pours only. The source workbook also includes a separate cylindrical-volume equation.",
      };
    },
  },
  {
    id: "gas-velocity",
    title: "Gas velocity",
    category: "Gas flow",
    description: "Estimate gas velocity in a pipe using the source workbook's pressure and temperature correction.",
    access: "pro",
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
        note: "The equation and unit conventions follow the “Gas Velocity” tab in Handy Formulas.",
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
    description: "Calculate the source workbook's min/max dimension ranges from barrel and smart-pig sizes.",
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
        note: "Dimension letters and range equations follow the Pig Trap Calculator workbook. Verify the trap drawing and project requirements before fabrication.",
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
    access: "pro",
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
    access: "pro",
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
    access: "pro",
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
    access: "pro",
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
];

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
  }
  return null;
}

export function formatOutput(value: number): string {
  return Number(value.toFixed(2)).toLocaleString("en-US", { maximumFractionDigits: 2 });
}
