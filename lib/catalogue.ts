// Units the database accepts (see supabase unit_type). kg/g and L/ml convert.
export const UNITS = [
  { value: "kg", label: "kg" },
  { value: "g", label: "g" },
  { value: "L", label: "litres" },
  { value: "ml", label: "ml" },
  { value: "pcs", label: "pcs" },
  { value: "pack", label: "packs" },
  { value: "dozen", label: "dozen" },
  { value: "bunch", label: "bunch" },
] as const

export type Unit = (typeof UNITS)[number]["value"]

export const UNIT_VALUES: readonly string[] = UNITS.map((u) => u.value)

// Old free-text units from the single-user app, mapped to the new set.
const UNIT_ALIASES: Record<string, Unit> = {
  liter: "L", liters: "L", litre: "L", litres: "L", l: "L",
  packet: "pack", packets: "pack", packs: "pack",
  piece: "pcs", pieces: "pcs", pc: "pcs", bottles: "pcs", bottle: "pcs",
  cans: "pcs", can: "pcs", boxes: "pack", box: "pack",
  kgs: "kg", gm: "g", gms: "g", grams: "g", gram: "g",
}

export function normaliseUnit(raw: string | null | undefined): Unit {
  const value = (raw ?? "").trim()
  if (UNIT_VALUES.includes(value)) return value as Unit
  const lower = value.toLowerCase()
  if (UNIT_VALUES.includes(lower)) return lower as Unit
  return UNIT_ALIASES[lower] ?? "pcs"
}

export function formatQuantity(quantity: number): string {
  // Avoid long decimals such as 9.5000000000 after unit conversion.
  return Number.isInteger(quantity) ? String(quantity) : String(Number(quantity.toFixed(3)))
}

export function displayName(name: string, variant: string | null | undefined): string {
  return variant ? `${name} (${variant})` : name
}
