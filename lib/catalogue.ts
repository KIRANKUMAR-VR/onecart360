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
  { value: "pair", label: "pairs" },
  { value: "box", label: "boxes" },
  { value: "set", label: "sets" },
] as const

export type Unit = (typeof UNITS)[number]["value"]

export const UNIT_VALUES: readonly string[] = UNITS.map((u) => u.value)

// Old free-text units from the single-user app, mapped to the new set.
const UNIT_ALIASES: Record<string, Unit> = {
  liter: "L", liters: "L", litre: "L", litres: "L", l: "L",
  packet: "pack", packets: "pack", packs: "pack",
  piece: "pcs", pieces: "pcs", pc: "pcs", bottles: "pcs", bottle: "pcs",
  cans: "pcs", can: "pcs", boxes: "box", pairs: "pair", sets: "set",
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
  return variant ? `${name} · ${variant}` : name
}

/** How much one tap of + or − changes an item, by unit. */
export function stepFor(unit: string): number {
  switch (unit) {
    case "kg":
    case "L":
      return 0.5
    case "g":
    case "ml":
      return 100
    default:
      return 1
  }
}

export type ExpiryState = "expired" | "today" | "soon" | null

/**
 * Expiry badge, timed by how long the item keeps (expiry date minus the day it was stocked):
 * - keeps more than a month: show from 15 days before
 * - keeps up to a month:     show from 3 days before
 * - keeps only a few days:   show on the day itself
 */
export function expiryState(
  expiryDate: string | null | undefined,
  stockedAt: string | null | undefined,
  today: Date = new Date(),
): { state: ExpiryState; daysLeft: number | null } {
  if (!expiryDate) return { state: null, daysLeft: null }
  const day = (s: string) => {
    const [y, m, d] = s.slice(0, 10).split("-").map(Number)
    return Date.UTC(y, m - 1, d) / 86_400_000
  }
  const todayNum = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()) / 86_400_000
  const expiry = day(expiryDate)
  const daysLeft = Math.round(expiry - todayNum)
  if (daysLeft < 0) return { state: "expired", daysLeft }
  if (daysLeft === 0) return { state: "today", daysLeft }
  const shelfLife = stockedAt ? expiry - day(stockedAt) : 31
  const warnFrom = shelfLife > 30 ? 15 : shelfLife > 7 ? 3 : 0
  return { state: daysLeft <= warnFrom ? "soon" : null, daysLeft }
}

export function expiryLabel(state: ExpiryState, daysLeft: number | null): string | null {
  if (state === "expired") return "Expired"
  if (state === "today") return "Expires today"
  if (state === "soon") return daysLeft === 1 ? "Expires tomorrow" : `Expires in ${daysLeft} days`
  return null
}

export const FREQUENCIES = [
  { value: "daily", label: "Every day" },
  { value: "weekly", label: "Every week" },
  { value: "monthly", label: "Every month" },
  { value: "every_n_days", label: "Every few days" },
] as const

/** Today's date in India as YYYY-MM-DD (the daily job runs on Indian dates). */
export function todayIST(offsetDays = 0): string {
  const d = new Date(Date.now() + 5.5 * 3_600_000 + offsetDays * 86_400_000)
  return d.toISOString().slice(0, 10)
}

// ── Stock status ───────────────────────────────────────────────────────────
/** What is at home: enough, running low, or none left. */
export type StockStatus = "have" | "low" | "out"

export const STOCK_STATUSES: readonly { value: StockStatus; label: string; hint: string }[] = [
  { value: "have", label: "Have", hint: "Enough for now" },
  { value: "low", label: "Low", hint: "Buy soon" },
  { value: "out", label: "Over", hint: "None left" },
]

export function statusLabel(status: StockStatus): string {
  return STOCK_STATUSES.find((s) => s.value === status)?.label ?? "Have"
}
