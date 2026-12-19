"use client"

import { useEffect, useState } from "react"
import { createClient } from "@/lib/supabase/client"

// Admin settings (Admin › Settings). Everyone signed in can read them; only
// admins can change them. The database enforces each rule itself; the app reads
// the same numbers only to show the right limits and text.

export interface SettingDef {
  key: string
  label: string
  help: string
  unit: string
  def: number
  min: number
  max: number
  group: "Stores and orders" | "Families" | "Products" | "Housekeeping"
}

export const SETTINGS: SettingDef[] = [
  { key: "store_max_per_send", label: "Stores per request", help: "How many stores a family can send one shopping list to.", unit: "stores", def: 3, min: 1, max: 5, group: "Stores and orders" },
  { key: "store_request_days", label: "Days a request stays open", help: "After this, a request nobody decided on closes. Applies to new requests.", unit: "days", def: 3, min: 1, max: 14, group: "Stores and orders" },
  { key: "store_max_delivery_km", label: "Longest delivery distance", help: "The most a store can set as its delivery distance.", unit: "km", def: 25, min: 1, max: 50, group: "Stores and orders" },
  { key: "payment_reminder_minutes", label: "Minutes between payment reminders", help: "When a family marks an order paid and the store hasn't confirmed.", unit: "minutes", def: 30, min: 5, max: 1440, group: "Stores and orders" },
  { key: "payment_reminder_max", label: "Payment reminders before admin", help: "After this many reminders the order shows in Stores › Payments to check. 0 sends it there straight away.", unit: "reminders", def: 6, min: 0, max: 48, group: "Stores and orders" },
  { key: "bill_scans_per_month", label: "Bill scans per home each month", help: "Each scan uses the AI service, which costs a little.", unit: "scans", def: 30, min: 0, max: 300, group: "Families" },
  { key: "item_photos_max", label: "Own photos per item", help: "Photos a home can add to one item, private to that home.", unit: "photos", def: 5, min: 1, max: 10, group: "Families" },
  { key: "invite_emails_per_hour", label: "Invite emails per member each hour", help: "How many invites one family member can be sent in an hour, so a mailbox can't be flooded.", unit: "emails", def: 5, min: 1, max: 50, group: "Families" },
  { key: "suggest_min_homes", label: "Homes needed to suggest a new product", help: "A new product goes to Suggested › Ready to approve once this many homes have it.", unit: "homes", def: 10, min: 2, max: 1000, group: "Products" },
  { key: "activity_keep_months", label: "Months the activity log is kept", help: "Older entries are removed in the nightly tidy-up.", unit: "months", def: 18, min: 3, max: 60, group: "Housekeeping" },
]

export type SettingValues = Record<string, number>

const defaults = (): SettingValues => Object.fromEntries(SETTINGS.map((s) => [s.key, s.def]))

/** The setting's value, kept inside its safe range (same rule as the database). */
export function clampSetting(key: string, value: unknown): number {
  const def = SETTINGS.find((s) => s.key === key)
  const n = Math.round(Number(value))
  if (!def) return n
  if (!Number.isFinite(n)) return def.def
  return Math.min(def.max, Math.max(def.min, n))
}

let cache: SettingValues | null = null
let pending: Promise<SettingValues> | null = null

export function loadAppSettings(force = false): Promise<SettingValues> {
  if (cache && !force) return Promise.resolve(cache)
  if (pending && !force) return pending
  pending = (async () => {
    const values = defaults()
    const { data } = await createClient().from("app_settings").select("key, value").in("key", SETTINGS.map((s) => s.key))
    for (const row of data ?? []) values[row.key as string] = clampSetting(row.key as string, row.value)
    cache = values
    pending = null
    return values
  })()
  return pending
}

/** Admin settings, starting from the usual numbers until the saved ones arrive. */
export function useAppSettings(): SettingValues {
  const [values, setValues] = useState<SettingValues>(() => cache ?? defaults())
  useEffect(() => {
    let alive = true
    void loadAppSettings().then((v) => alive && setValues(v)).catch(() => undefined)
    return () => {
      alive = false
    }
  }, [])
  return values
}
