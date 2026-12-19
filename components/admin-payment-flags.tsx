"use client"

import { useCallback, useEffect, useState } from "react"
import { Phone } from "lucide-react"
import { createClient } from "@/lib/supabase/client"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { friendlyError } from "@/lib/offline"

interface Flag {
  order_id: string
  store_name: string
  store_phone: string | null
  total: number
  method: string | null
  paid_at: string
  reminders: number
  flagged_at: string
}

const ref = (id: string) => id.replace(/-/g, "").slice(0, 6).toUpperCase()
const rupees = (n: number) => `₹${Number(n).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`
const when = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })

/** Admin › Stores › Payments to check: paid orders the store never confirmed after its reminders. */
export function AdminPaymentFlags() {
  const [flags, setFlags] = useState<Flag[] | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  // Admin settings: minutes between reminders, and how many before admin sees it.
  const [minutes, setMinutes] = useState("30")
  const [maxCount, setMaxCount] = useState("6")
  const [saved, setSaved] = useState({ minutes: 30, max: 6 })
  const [savingSettings, setSavingSettings] = useState(false)

  const load = useCallback(async () => {
    const supabase = createClient()
    const [{ data, error }, { data: settings }] = await Promise.all([
      supabase.rpc("admin_list_payment_flags"),
      supabase.from("app_settings").select("key, value").in("key", ["payment_reminder_minutes", "payment_reminder_max"]),
    ])
    if (error) setMessage(friendlyError(error, "Could not load payments to check"))
    setFlags((data ?? []) as Flag[])
    const get = (k: string, d: number) => Number((settings ?? []).find((r) => r.key === k)?.value ?? d)
    const next = { minutes: get("payment_reminder_minutes", 30), max: get("payment_reminder_max", 6) }
    setSaved(next)
    setMinutes(String(next.minutes))
    setMaxCount(String(next.max))
  }, [])

  const saveSettings = async () => {
    const m = Math.round(Number(minutes))
    const n = Math.round(Number(maxCount))
    if (!Number.isFinite(m) || m < 5 || m > 1440) return setMessage("Minutes between reminders: 5 to 1440.")
    if (!Number.isFinite(n) || n < 0 || n > 48) return setMessage("Number of reminders: 0 to 48.")
    setSavingSettings(true)
    setMessage(null)
    const now = new Date().toISOString()
    const { error } = await createClient()
      .from("app_settings")
      .upsert([
        { key: "payment_reminder_minutes", value: m, updated_at: now },
        { key: "payment_reminder_max", value: n, updated_at: now },
      ])
    setSavingSettings(false)
    if (error) return setMessage(friendlyError(error, "Could not save the reminder settings"))
    setSaved({ minutes: m, max: n })
    setMessage(n === 0 ? "Saved. Stores get no reminders; unconfirmed payments come straight here." : `Saved. Stores get a reminder every ${m} minutes, up to ${n}.`)
  }

  useEffect(() => {
    void load()
  }, [load])

  const resolve = async (f: Flag, action: "confirm" | "close") => {
    setBusy(f.order_id)
    setMessage(null)
    const { error } = await createClient().rpc("admin_resolve_payment", { p_order_id: f.order_id, p_action: action })
    setBusy(null)
    if (error) {
      setMessage(friendlyError(error, "Could not update the order"))
      return
    }
    setMessage(action === "confirm" ? `Payment for request #${ref(f.order_id)} marked as received.` : `Request #${ref(f.order_id)} closed.`)
    void load()
  }

  return (
    <section className="flex flex-col gap-3">
      <div>
        <h2 className="text-base font-semibold">Payments to check</h2>
        <p className="text-sm text-muted-foreground">
          The family marked these paid, but the store didn&apos;t confirm, even after its reminders (every {saved.minutes} minutes, up to{" "}
          {saved.max}). Call the store, then confirm the payment or close it.
        </p>
      </div>
      <div className="flex flex-wrap items-end gap-2 rounded-xl border bg-card p-3">
        <div className="flex flex-col gap-1">
          <Label htmlFor="pay-min" className="text-xs">Minutes between reminders</Label>
          <Input id="pay-min" type="number" inputMode="numeric" min={5} max={1440} className="w-28" value={minutes} onChange={(e) => setMinutes(e.target.value)} />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="pay-max" className="text-xs">Reminders before admin</Label>
          <Input id="pay-max" type="number" inputMode="numeric" min={0} max={48} className="w-28" value={maxCount} onChange={(e) => setMaxCount(e.target.value)} />
        </div>
        <Button size="sm" variant="outline" disabled={savingSettings} onClick={() => void saveSettings()}>
          Save
        </Button>
      </div>
      {message && <p className="rounded-xl bg-muted px-3 py-2 text-sm">{message}</p>}
      {flags === null ? (
        <div className="h-16 animate-pulse rounded-xl bg-muted" />
      ) : flags.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing to check.</p>
      ) : (
        flags.map((f) => (
          <div key={f.order_id} className="flex flex-col gap-2 rounded-xl border bg-card p-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-medium">{f.store_name}</p>
                <p className="text-xs text-muted-foreground">
                  Request #{ref(f.order_id)} · paid by {f.method === "upi" ? "UPI" : "cash"} {when(f.paid_at)} · {f.reminders} reminder{f.reminders === 1 ? "" : "s"} sent
                </p>
              </div>
              <p className="shrink-0 font-semibold">{rupees(f.total)}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" disabled={busy !== null} onClick={() => void resolve(f, "confirm")}>
                Mark payment received
              </Button>
              <Button size="sm" variant="outline" disabled={busy !== null} onClick={() => void resolve(f, "close")}>
                Close
              </Button>
              {f.store_phone && (
                <Button size="sm" variant="ghost" asChild>
                  <a href={`tel:${f.store_phone}`}>
                    <Phone className="mr-1 h-4 w-4" /> Call
                  </a>
                </Button>
              )}
            </div>
          </div>
        ))
      )}
    </section>
  )
}
