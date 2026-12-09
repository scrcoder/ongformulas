export type CalculatorId =
  | "pipe-capacity"
  | "hydrostatic-pressure"
  | "concrete-volume"
  | "gas-velocity"
  | "pig-speed"
  | "water-pig-tracker"
  | "pig-trap-dimensions";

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
      return {
        outputs: [
          { label: "Inside diameter", value: id, unit: "in" },
          { label: "Capacity per foot", value: gallonsPerFoot, unit: "gal/ft" },
          { label: "Total capacity", value: gallons, unit: "gal" },
          { label: "Total capacity", value: barrels, unit: "bbl" },
          { label: "Internal volume", value: cubicFeet, unit: "ft³" },
        ],
        equation: "ID = OD − 2 × WT; GPF = ID² × 0.0408; Volume = GPF × length",
        steps: [
          `Inside diameter = ${fmt(od, 3)} − (2 × ${fmt(wall, 3)}) = ${fmt(id, 3)} in`,
          `Gallons per foot = ${fmt(id, 3)}² × 0.0408 = ${fmt(gallonsPerFoot, 4)} gal/ft`,
          `Total gallons = ${fmt(gallonsPerFoot, 4)} × ${fmt(length, 1)} = ${fmt(gallons, 2)} gal`,
          `Barrels = ${fmt(gallons, 2)} ÷ 42 = ${fmt(barrels, 2)} bbl`,
          `Cubic feet = ${fmt(gallons, 2)} ÷ 7.48052 = ${fmt(cubicFeet, 2)} ft³`,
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
  }
  return null;
}

export function formatOutput(value: number): string {
  return Number(value.toFixed(2)).toLocaleString("en-US", { maximumFractionDigits: 2 });
}
