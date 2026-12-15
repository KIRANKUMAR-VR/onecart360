"use client"

import { useCallback, useEffect, useState } from "react"
import { MessageCircle, Phone, Plus } from "lucide-react"
import { createClient } from "@/lib/supabase/client"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { cn } from "@/lib/utils"
import { friendlyError } from "@/lib/offline"

type LeadStatus = "new" | "contacted" | "joined" | "not_interested"

interface Lead {
  id: string
  name: string
  phone: string | null
  area: string | null
  pincode: string | null
  note: string | null
  source: "family" | "team"
  status: LeadStatus
  created_at: string
}

const STATUS: { value: LeadStatus; label: string }[] = [
  { value: "new", label: "New" },
  { value: "contacted", label: "Contacted" },
  { value: "joined", label: "Joined" },
  { value: "not_interested", label: "Not interested" },
]

const JOIN_TEXT =
  "Namaste! Families near you use OneCart360 for their shopping list. Join as a store to get their lists and reply with prices: https://www.onecart360.com/auth/sign-up?next=%2Fstore"

/** Admin › Stores › Shops to bring in: suggestions from families + shops the team adds. */
export function AdminStoreLeads() {
  const [filter, setFilter] = useState<LeadStatus>("new")
  const [leads, setLeads] = useState<Lead[]>([])
  const [counts, setCounts] = useState<Record<string, number>>({})
  const [loading, setLoading] = useState(true)
  const [adding, setAdding] = useState(false)
  const [form, setForm] = useState({ name: "", phone: "", area: "", pincode: "", note: "" })
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    const supabase = createClient()
    const [{ data }, { data: all }] = await Promise.all([
      supabase.from("store_leads").select("id, name, phone, area, pincode, note, source, status, created_at").eq("status", filter).order("created_at", { ascending: false }).limit(100),
      supabase.from("store_leads").select("status"),
    ])
    setLeads((data ?? []) as Lead[])
    const c: Record<string, number> = {}
    for (const r of (all ?? []) as { status: string }[]) c[r.status] = (c[r.status] ?? 0) + 1
    setCounts(c)
    setLoading(false)
  }, [filter])

  useEffect(() => {
    void load()
  }, [load])

  const setStatus = async (lead: Lead, status: LeadStatus) => {
    setError(null)
    const { error } = await createClient().from("store_leads").update({ status }).eq("id", lead.id)
    if (error) setError(friendlyError(error, error.message))
    await load()
  }

  const add = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    const digits = form.phone.replace(/\D/g, "")
    if (form.name.trim().length < 2) return setError("Enter the shop's name.")
    if (form.pincode && !/^\d{6}$/.test(form.pincode)) return setError("Pincode should be 6 digits.")
    const { data: auth } = await createClient().auth.getUser()
    const { error } = await createClient().from("store_leads").insert({
      name: form.name.trim(),
      phone: digits ? digits.slice(-10) : null,
      area: form.area.trim() || null,
      pincode: form.pincode || null,
      note: form.note.trim() || null,
      source: "team",
      suggested_by: auth.user?.id ?? null,
    })
    if (error) return setError(friendlyError(error, error.message))
    setForm({ name: "", phone: "", area: "", pincode: "", note: "" })
    setAdding(false)
    setFilter("new")
    await load()
  }

  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold">Shops to bring in</h2>
          <p className="text-xs text-muted-foreground">
            Contacts only: these shops have no account yet, so they can&apos;t be approved here. Send them the join link; once they sign up and add their shop, they appear under Pending above for you to approve.
          </p>
        </div>
        <Button size="sm" variant="outline" onClick={() => setAdding((v) => !v)}><Plus className="mr-1 h-4 w-4" /> Add shop</Button>
      </div>

      {adding && (
        <form onSubmit={add} className="grid grid-cols-2 gap-3 rounded-xl border border-border/60 bg-card p-4">
          <div className="col-span-2">
            <Label className="text-xs" htmlFor="lead-n">Shop name</Label>
            <Input id="lead-n" maxLength={80} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="mt-1" />
          </div>
          <div>
            <Label className="text-xs" htmlFor="lead-p">Phone</Label>
            <Input id="lead-p" inputMode="tel" maxLength={16} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="mt-1" />
          </div>
          <div>
            <Label className="text-xs" htmlFor="lead-pin">Pincode</Label>
            <Input id="lead-pin" inputMode="numeric" maxLength={6} value={form.pincode} onChange={(e) => setForm({ ...form, pincode: e.target.value.replace(/\D/g, "") })} className="mt-1" />
          </div>
          <div className="col-span-2">
            <Label className="text-xs" htmlFor="lead-a">Area or landmark</Label>
            <Input id="lead-a" maxLength={120} value={form.area} onChange={(e) => setForm({ ...form, area: e.target.value })} className="mt-1" />
          </div>
          <div className="col-span-2">
            <Label className="text-xs" htmlFor="lead-note">Note</Label>
            <Input id="lead-note" maxLength={300} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} className="mt-1" />
          </div>
          <div className="col-span-2 flex gap-2">
            <Button type="submit">Save</Button>
            <Button type="button" variant="ghost" onClick={() => setAdding(false)}>Cancel</Button>
          </div>
        </form>
      )}

      {error && <p className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}

      <div className="flex gap-2 overflow-x-auto pb-1">
        {STATUS.map((s) => (
          <button
            key={s.value}
            onClick={() => setFilter(s.value)}
            className={cn(
              "shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold",
              filter === s.value ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-muted-foreground",
            )}
          >
            {s.label} {counts[s.value] ? `(${counts[s.value]})` : ""}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="h-20 animate-pulse rounded-xl bg-muted" />
      ) : leads.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border px-3 py-4 text-center text-sm text-muted-foreground">Nothing here.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {leads.map((l) => (
            <li key={l.id} className="rounded-xl border border-border/60 bg-card p-3 shadow-sm">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold">{l.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {[l.area, l.pincode].filter(Boolean).join(" · ") || "No area given"} · {l.source === "family" ? "suggested by a family" : "added by the team"} · {new Date(l.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
                  </p>
                  {l.note && <p className="mt-1 text-xs">{l.note}</p>}
                </div>
                <select
                  value={l.status}
                  onChange={(e) => setStatus(l, e.target.value as LeadStatus)}
                  className="h-8 shrink-0 rounded-md border border-border bg-background px-2 text-xs"
                  aria-label="Status"
                >
                  {STATUS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                </select>
              </div>
              {l.phone && (
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button asChild size="sm" variant="outline" className="h-8">
                    <a href={`tel:+91${l.phone}`}><Phone className="mr-1.5 h-3.5 w-3.5" /> {l.phone}</a>
                  </Button>
                  <Button asChild size="sm" variant="outline" className="h-8">
                    <a href={`https://wa.me/91${l.phone}?text=${encodeURIComponent(JOIN_TEXT)}`} target="_blank" rel="noopener noreferrer">
                      <MessageCircle className="mr-1.5 h-3.5 w-3.5" /> Send join link
                    </a>
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
