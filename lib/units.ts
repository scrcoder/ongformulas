export type UnitSystem = "us" | "metric";

type UnitConversion = {
  metricUnit: string;
  factor: number;
  offset?: number;
};

const conversions: Record<string, UnitConversion> = {
  "10⁻⁶ in/in/°F": { metricUnit: "10⁻⁶ mm/mm/°C", factor: 1.8 },
  "BTU": { metricUnit: "kJ", factor: 0.0010550559 },
  "BTU/scf": { metricUnit: "MJ/m³", factor: 0.0372589 },
  "CF/min": { metricUnit: "m³/min", factor: 0.0283168466 },
  "GPM": { metricUnit: "L/min", factor: 3.785411784 },
  "hp": { metricUnit: "kW", factor: 0.745699872 },
  "MCF": { metricUnit: "m³", factor: 28.3168466 },
  "MCF/h": { metricUnit: "m³/h", factor: 28.3168466 },
  "MCFD": { metricUnit: "m³/d", factor: 28.3168466 },
  "MMBtu": { metricUnit: "GJ", factor: 1.0550559 },
  "MMCFD": { metricUnit: "10³ m³/d", factor: 28.3168466 },
  "MMSCF": { metricUnit: "10³ m³", factor: 28.3168466 },
  "MMSCFD": { metricUnit: "10³ m³/d", factor: 28.3168466 },
  "ACFM": { metricUnit: "m³/min", factor: 0.0283168466 },
  "SCFM": { metricUnit: "m³/min", factor: 0.0283168466 },
  "ft": { metricUnit: "m", factor: 0.3048 },
  "ft from launch": { metricUnit: "m from launch", factor: 0.3048 },
  "ft/min": { metricUnit: "m/min", factor: 0.3048 },
  "ft/s": { metricUnit: "m/s", factor: 0.3048 },
  "ft/s·√(lb/ft³)": { metricUnit: "m/s·√(kg/m³)", factor: 0.3048 * Math.sqrt(16.01846337) },
  "ft²": { metricUnit: "m²", factor: 0.09290304 },
  "ft²/roll": { metricUnit: "m²/roll", factor: 0.09290304 },
  "ft³": { metricUnit: "m³", factor: 0.0283168466 },
  "ft³/h": { metricUnit: "m³/h", factor: 0.0283168466 },
  "ft³/mi": { metricUnit: "m³/km", factor: 0.0283168466 / 1.609344 },
  "ft³/min": { metricUnit: "m³/min", factor: 0.0283168466 },
  "ft³/s": { metricUnit: "m³/s", factor: 0.0283168466 },
  "ft H₂O": { metricUnit: "m H₂O", factor: 0.3048 },
  "gal": { metricUnit: "L", factor: 3.785411784 },
  "gal/ft": { metricUnit: "L/m", factor: 3.785411784 / 0.3048 },
  "gal/mi": { metricUnit: "L/km", factor: 3.785411784 / 1.609344 },
  "gal/min": { metricUnit: "L/min", factor: 3.785411784 },
  "gal/rev": { metricUnit: "L/rev", factor: 3.785411784 },
  "gal/stroke": { metricUnit: "L/stroke", factor: 3.785411784 },
  "gal/MMscf": { metricUnit: "L/10³ m³", factor: 3.785411784 / 28.3168466 },
  "bbl": { metricUnit: "m³", factor: 0.1589872949 },
  "bbl/mi": { metricUnit: "m³/km", factor: 0.1589872949 / 1.609344 },
  "bbl/min": { metricUnit: "m³/min", factor: 0.1589872949 },
  "in": { metricUnit: "mm", factor: 25.4 },
  "in²": { metricUnit: "cm²", factor: 6.4516 },
  "lb": { metricUnit: "kg", factor: 0.45359237 },
  "lb/gal": { metricUnit: "kg/L", factor: 0.1198264273 },
  "lb/ft": { metricUnit: "kg/m", factor: 1.4881639436 },
  "lb/ft³": { metricUnit: "kg/m³", factor: 16.01846337 },
  "lb/MMCFD": { metricUnit: "kg/(10³ m³/d)", factor: 0.45359237 / 28.3168466 },
  "lb/weld": { metricUnit: "kg/weld", factor: 0.45359237 },
  "lbf": { metricUnit: "N", factor: 4.4482216153 },
  "µA/ft²": { metricUnit: "µA/m²", factor: 10.7639104167 },
  "mi": { metricUnit: "km", factor: 1.609344 },
  "mi from launch": { metricUnit: "km from launch", factor: 1.609344 },
  "mph": { metricUnit: "km/h", factor: 1.609344 },
  "psi": { metricUnit: "kPa", factor: 6.8947572932 },
  "psi/ft": { metricUnit: "kPa/m", factor: 6.8947572932 / 0.3048 },
  "psia": { metricUnit: "kPa(a)", factor: 6.8947572932 },
  "psig": { metricUnit: "kPa(g)", factor: 6.8947572932 },
  "scf": { metricUnit: "m³", factor: 0.0283168466 },
  "yd³": { metricUnit: "m³", factor: 0.764554858 },
  "Δ°F": { metricUnit: "Δ°C", factor: 5 / 9 },
  "Δ°C": { metricUnit: "Δ°C", factor: 1 },
  "°F": { metricUnit: "°C", factor: 5 / 9, offset: -32 * (5 / 9) },
  "°R": { metricUnit: "K", factor: 5 / 9 },
  "cP": { metricUnit: "mPa·s", factor: 1 },
};

export function getUnitLabel(unit: string, system: UnitSystem): string {
  return system === "metric" ? conversions[unit]?.metricUnit ?? unit : unit;
}

export function toDisplayValue(value: number, unit: string, system: UnitSystem): number {
  if (system === "us") return value;
  const conversion = conversions[unit];
  return conversion ? value * conversion.factor + (conversion.offset ?? 0) : value;
}

export function fromDisplayValue(value: number, unit: string, system: UnitSystem): number {
  if (system === "us") return value;
  const conversion = conversions[unit];
  return conversion ? (value - (conversion.offset ?? 0)) / conversion.factor : value;
}

export function toDisplayDelta(value: number, unit: string, system: UnitSystem): number {
  if (system === "us") return value;
  return value * (conversions[unit]?.factor ?? 1);
}
