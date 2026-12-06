"use client"

import { useCallback, useEffect, useState } from "react"
import { MapPin, Phone } from "lucide-react"
import { createClient } from "@/lib/supabase/client"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

type Status = "pending" | "approved" | "rejected" | "suspended"

interface AdminStore {
  id: string
  name: string
  owner_name: string | null
  phone: string | null
  address: string | null
  pincode: string | null
  lat: number | string | null
  lng: number | string | null
  delivery_km: number | string
  open_hours: string | null
  upi_id: string | null
  status: Status
  review_note: string | null
  created_at: string
}

const TABS: { value: Status; label: string }[] = [
  { value: "pending", label: "Waiting" },
  { value: "approved", label: "Approved" },
  { value: "rejected", label: "Rejected" },
  { value: "suspended", label: "Suspended" },
]

/** OneCart360 admins check each store before families can see it. */
export function AdminStores() {
  const [tab, setTab] = useState<Status>("pending")
  const [stores, setStores] = useState<AdminStore[]>([])
  const [counts, setCounts] = useState<Record<Status, number>>({ pending: 0, approved: 0, rejected: 0, suspended: 0 })
  const [notes, setNotes] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    const supabase = createClient()
    const [list, all] = await Promise.all([
      supabase
        .from("stores")
        .select("id, name, owner_name, phone, address, pincode, lat, lng, delivery_km, open_hours, upi_id, status, review_note, created_at")
        .eq("status", tab)
        .order("created_at", { ascending: tab === "pending" })
        .limit(100),
      supabase.from("stores").select("status"),
    ])
    if (list.error) setError(list.error.message)
    setStores((list.data ?? []) as AdminStore[])
    const c: Record<Status, number> = { pending: 0, approved: 0, rejected: 0, suspended: 0 }
    for (const r of (all.data ?? []) as { status: Status }[]) c[r.status] += 1
    setCounts(c)
    setLoading(false)
  }, [tab])

  useEffect(() => {
    void load()
  }, [load])

  const review = async (s: AdminStore, status: Status) => {
    setError(null)
    const note = (notes[s.id] ?? "").trim()
    if ((status === "rejected" || status === "suspended") && !note) {
      setError(`Write a reason for ${s.name} first — the store owner sees it.`)
      return
    }
    try {
      setBusy(s.id)
      const { error } = await createClient().rpc("admin_review_store", { p_store_id: s.id, p_status: status, p_note: note || null })
      if (error) throw error
      await load()
    } catch (err) {
      setError(err && typeof err === "object" && "message" in err ? String((err as { message: unknown }).message) : "Could not update the store")
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-2 overflow-x-auto pb-1">
        {TABS.map((t) => (
          <button
            key={t.value}
            onClick={() => setTab(t.value)}
            className={cn(
              "shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold",
              tab === t.value ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background text-muted-foreground",
            )}
          >
            {t.label} ({counts[t.value]})
          </button>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        Check the shop is real: call the phone number, and look at the location on the map. Approved stores are shown to families within their delivery distance.
      </p>
      {error && <p className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}

      {loading ? (
        <div className="h-32 animate-pulse rounded-xl bg-muted" />
      ) : stores.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted-foreground">
          {tab === "pending"
            ? "No shop is waiting for approval. A shop appears here after its owner signs up with a store account and saves the shop details. Shops in \u201cShops to bring in\u201d below are only contacts: send them the join link first."
            : "No stores here."}
        </p>
      ) : (
        stores.map((s) => (
          <Card key={s.id}>
            <CardContent className="flex flex-col gap-2 p-4 text-sm">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold">{s.name}</p>
                  <p className="text-xs text-muted-foreground">
                    Owner: {s.owner_name ?? "—"} · Joined {new Date(s.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}
                  </p>
                </div>
              </div>
              <p className="flex items-start gap-1.5 text-muted-foreground">
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  {s.address ?? "No address"} · {s.pincode ?? "no pincode"}
                  {s.lat != null && s.lng != null && (
                    <>
                      {" · "}
                      <a href={`https://www.google.com/maps?q=${s.lat},${s.lng}`} target="_blank" rel="noopener noreferrer" className="font-medium text-primary underline-offset-4 hover:underline">
                        View on map
                      </a>
                    </>
                  )}
                </span>
              </p>
              {s.phone && (
                <p className="flex items-center gap-1.5 text-muted-foreground">
                  <Phone className="h-3.5 w-3.5" />
                  <a href={`tel:${s.phone.replace(/[^\d+]/g, "")}`} className="font-medium text-primary">{s.phone}</a>
                </p>
              )}
              <p className="text-xs text-muted-foreground">
                Delivers up to {Number(s.delivery_km)} km{s.open_hours ? ` · ${s.open_hours}` : ""}{s.upi_id ? ` · UPI ${s.upi_id}` : " · no UPI ID"}
              </p>
              {s.review_note && <p className="text-xs"><span className="font-medium">Last note:</span> {s.review_note}</p>}

              <Input
                placeholder={tab === "approved" ? "Reason (needed to suspend)" : "Reason (needed to reject)"}
                value={notes[s.id] ?? ""}
                onChange={(e) => setNotes((n) => ({ ...n, [s.id]: e.target.value }))}
                className="mt-1 h-9"
              />
              <div className="flex flex-wrap gap-2">
                {s.status !== "approved" && (
                  <Button size="sm" onClick={() => review(s, "approved")} disabled={busy === s.id}>Approve</Button>
                )}
                {s.status === "pending" && (
                  <Button size="sm" variant="outline" onClick={() => review(s, "rejected")} disabled={busy === s.id}>Reject</Button>
                )}
                {s.status === "approved" && (
                  <Button size="sm" variant="outline" className="text-destructive" onClick={() => review(s, "suspended")} disabled={busy === s.id}>Suspend</Button>
                )}
              </div>
            </CardContent>
          </Card>
        ))
      )}
    </div>
  )
}
