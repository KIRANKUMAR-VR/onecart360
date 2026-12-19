"use client"

import { useCallback, useEffect, useState } from "react"
import { Loader2, RefreshCw } from "lucide-react"
import { createClient } from "@/lib/supabase/client"
import { UNITS } from "@/lib/catalogue"
import { friendlyError } from "@/lib/offline"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { cn } from "@/lib/utils"

interface Suggestion {
  id: string
  display_name: string
  status: "new" | "match" | "new_product" | "unsure" | "added" | "rejected"
  homes: number
  matched_product: string | null
  ai_name: string | null
  ai_category_id: string | null
  ai_category: string | null
  ai_unit: string | null
  ai_usual_buy: number | null
  ai_reason: string | null
  decided_by: string | null
}

type View = "ready" | "review" | "waiting" | "done"
const VIEW_LABELS: Record<View, string> = {
  ready: "Ready to approve",
  review: "Needs review",
  waiting: "Waiting for homes",
  done: "Done",
}

function viewOf(s: Suggestion, need: number): View {
  if (s.status === "added" || s.status === "rejected") return "done"
  if (s.status === "new_product") return s.homes >= need ? "ready" : "waiting"
  return "review"
}

const STATUS_TEXT: Record<Suggestion["status"], string> = {
  new: "Not checked yet",
  match: "Same as a product",
  new_product: "New product",
  unsure: "AI unsure",
  added: "Added",
  rejected: "Rejected",
}

/**
 * Admin: item names families shared (only homes that said yes), how many homes have each,
 * and the AI's verdict. Sure matches and new products with enough homes are handled
 * automatically; this screen is for the rest and for the "homes needed" setting.
 */
export function AdminSuggestions({ categories }: { categories: { id: string; name: string }[] }) {
  const [view, setView] = useState<View>("ready")
  const [rows, setRows] = useState<Suggestion[] | null>(null)
  const [minHomes, setMinHomes] = useState("10")
  const [busy, setBusy] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [open, setOpen] = useState<{ id: string; mode: "same" | "new" } | null>(null)

  const load = useCallback(async () => {
    const supabase = createClient()
    const [{ data, error }, { data: setting }] = await Promise.all([
      supabase.rpc("admin_list_suggestions", { p_status: null, p_limit: 500 }),
      supabase.from("app_settings").select("value").eq("key", "suggest_min_homes").maybeSingle(),
    ])
    if (error) return setError(friendlyError(error, error.message))
    setRows((data ?? []) as Suggestion[])
    if (setting?.value != null) setMinHomes(String(setting.value))
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const act = async (key: string, fn: () => Promise<string>) => {
    setBusy(key)
    setError(null)
    setMessage(null)
    try {
      setMessage(await fn())
      setOpen(null)
      await load()
    } catch (err) {
      setError(friendlyError(err, "That didn't work. Please try again."))
    } finally {
      setBusy(null)
    }
  }

  const saveMinHomes = () =>
    act("setting", async () => {
      const n = Math.round(Number(minHomes))
      if (!(n >= 1 && n <= 1000)) throw new Error("Enter a number from 1 to 1000.")
      const { error } = await createClient()
        .from("app_settings")
        .upsert({ key: "suggest_min_homes", value: n, updated_at: new Date().toISOString() })
      if (error) throw error
      return `New products are now added once ${n} home${n === 1 ? "" : "s"} have them.`
    })

  const checkNow = () =>
    act("check", async () => {
      const res = await fetch("/api/suggestions/check", { method: "POST" })
      const body = (await res.json().catch(() => ({}))) as Record<string, number | string>
      if (!res.ok) throw new Error(String(body.error ?? "Check failed"))
      return `Checked ${body.checked} · matched ${body.matched} · ready to approve ${body.ready} · waiting for homes ${body.waiting} · unsure ${body.unsure} · rejected ${body.rejected}`
    })

  const need = Number(minHomes) || 10
  const shown = (rows ?? []).filter((r) => viewOf(r, need) === view)

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Suggested products</CardTitle>
          <CardDescription>
            Items families added that aren&apos;t OneCart products, only from homes that agreed. Names and home counts only, never which
            home. The AI check runs every night: sure matches become another name for the product straight away. New products: once
            enough homes have them they wait here for your approval, with the details filled in.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-end gap-3">
          <div>
            <Label htmlFor="min-homes" className="text-xs">Homes needed to add a product</Label>
            <Input id="min-homes" type="number" min={1} max={1000} value={minHomes} onChange={(e) => setMinHomes(e.target.value)} className="mt-1 w-28" />
          </div>
          <Button variant="outline" onClick={saveMinHomes} disabled={busy !== null}>Save</Button>
          <Button onClick={checkNow} disabled={busy !== null} className="ml-auto">
            {busy === "check" ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />} Check now
          </Button>
        </CardContent>
      </Card>

      {message && <p className="rounded-lg bg-primary/10 p-3 text-sm text-primary">{message}</p>}
      {error && <p className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}

      <div className="flex flex-wrap gap-1.5">
        {(Object.keys(VIEW_LABELS) as View[]).map((v) => {
          const n = (rows ?? []).filter((r) => viewOf(r, need) === v).length
          return (
            <Button key={v} size="sm" variant={view === v ? "default" : "outline"} onClick={() => setView(v)}>
              {VIEW_LABELS[v]} ({n})
            </Button>
          )
        })}
      </div>

      {rows === null ? (
        <div className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
      ) : shown.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing here.</p>
      ) : (
        <div className="flex flex-col gap-2">
          {shown.map((s) => (
            <Card key={s.id} className="gap-2 p-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold">{s.display_name}</p>
                  <p className="text-xs text-muted-foreground">
                    {STATUS_TEXT[s.status]}
                    {s.status === "added" && s.matched_product && ` → ${s.matched_product}`}
                    {s.decided_by && ` · by ${s.decided_by === "ai" ? "AI" : "admin"}`}
                  </p>
                  {s.ai_reason && <p className="mt-1 text-xs italic text-muted-foreground">AI: {s.ai_reason}</p>}
                  {(s.status === "new_product" || s.status === "unsure") && s.ai_name && (
                    <p className="mt-1 text-xs">
                      Suggests <span className="font-medium">{s.ai_name}</span>
                      {s.ai_category && ` · ${s.ai_category}`}
                      {s.ai_unit && ` · ${s.ai_usual_buy ?? ""} ${s.ai_unit}`}
                    </p>
                  )}
                </div>
                <span
                  className={cn(
                    "shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums",
                    s.status === "new_product" && s.homes >= need ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground",
                  )}
                  title="Homes that have this item"
                >
                  {s.homes} / {minHomes} homes
                </span>
              </div>

              {s.status !== "added" && s.status !== "rejected" && (
                <div className="flex flex-wrap gap-1.5">
                  {s.status === "new_product" && s.ai_name && s.ai_category_id && s.ai_unit && (
                    <Button
                      size="sm"
                      disabled={busy !== null}
                      onClick={() =>
                        act(s.id, async () => {
                          const { error } = await createClient().rpc("resolve_suggestion_new", {
                            p_id: s.id,
                            p_name: s.ai_name,
                            p_category: s.ai_category_id,
                            p_unit: s.ai_unit,
                            p_usual_buy: s.ai_usual_buy,
                            p_by: "admin",
                          })
                          if (error) throw error
                          return `Approved “${s.ai_name}”. It's now a OneCart product; add a photo in the Products tab.`
                        })
                      }
                    >
                      Approve
                    </Button>
                  )}
                  <Button size="sm" variant="outline" onClick={() => setOpen({ id: s.id, mode: "same" })}>Same as…</Button>
                  <Button size="sm" variant="outline" onClick={() => setOpen({ id: s.id, mode: "new" })}>
                    {s.status === "new_product" ? "Edit, then add" : "Add as new product"}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-destructive"
                    disabled={busy !== null}
                    onClick={() =>
                      act(s.id, async () => {
                        const { error } = await createClient().rpc("reject_suggestion", { p_id: s.id })
                        if (error) throw error
                        return `Rejected “${s.display_name}”.`
                      })
                    }
                  >
                    Reject
                  </Button>
                </div>
              )}

              {open?.id === s.id && open.mode === "same" && (
                <SameAsForm
                  busy={busy !== null}
                  onPick={(productId, productName) =>
                    act(s.id, async () => {
                      const { data, error } = await createClient().rpc("resolve_suggestion_match", { p_id: s.id, p_product: productId, p_by: "admin" })
                      if (error) throw error
                      return `“${s.display_name}” is now another name for ${productName}. ${data ?? 0} item(s) linked.`
                    })
                  }
                />
              )}
              {open?.id === s.id && open.mode === "new" && (
                <NewProductForm
                  suggestion={s}
                  categories={categories}
                  busy={busy !== null}
                  onSave={(form) =>
                    act(s.id, async () => {
                      const { error } = await createClient().rpc("resolve_suggestion_new", {
                        p_id: s.id,
                        p_name: form.name,
                        p_category: form.categoryId,
                        p_unit: form.unit,
                        p_usual_buy: form.usual ? Number(form.usual) : null,
                        p_by: "admin",
                      })
                      if (error) throw error
                      return `Added “${form.name}” to OneCart products. Add a photo in the Products tab.`
                    })
                  }
                />
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}

function SameAsForm({ busy, onPick }: { busy: boolean; onPick: (id: string, name: string) => void }) {
  const [q, setQ] = useState("")
  const [hits, setHits] = useState<{ id: string; name: string; variant: string | null }[]>([])
  useEffect(() => {
    const term = q.replace(/[%,()*]/g, " ").trim()
    if (term.length < 2) return setHits([])
    const t = setTimeout(async () => {
      const p = `%${term}%`
      const { data } = await createClient()
        .from("products")
        .select("id, name, variant")
        .or(`name.ilike.${p},variant.ilike.${p},keywords.ilike.${p}`)
        .order("name")
        .limit(10)
      setHits((data ?? []) as { id: string; name: string; variant: string | null }[])
    }, 250)
    return () => clearTimeout(t)
  }, [q])
  return (
    <div className="rounded-lg border border-border/70 p-2">
      <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search OneCart products" className="h-9" autoFocus />
      <div className="mt-1 flex flex-col">
        {hits.map((h) => {
          const name = h.variant ? `${h.name} (${h.variant})` : h.name
          return (
            <button key={h.id} type="button" disabled={busy} onClick={() => onPick(h.id, name)} className="rounded px-2 py-1.5 text-left text-sm hover:bg-muted">
              {name}
            </button>
          )
        })}
      </div>
    </div>
  )
}

function NewProductForm({
  suggestion,
  categories,
  busy,
  onSave,
}: {
  suggestion: Suggestion
  categories: { id: string; name: string }[]
  busy: boolean
  onSave: (form: { name: string; categoryId: string; unit: string; usual: string }) => void
}) {
  const [form, setForm] = useState({
    name: suggestion.ai_name ?? suggestion.display_name,
    categoryId: suggestion.ai_category_id ?? "",
    unit: suggestion.ai_unit ?? "pcs",
    usual: suggestion.ai_usual_buy?.toString() ?? "",
  })
  return (
    <div className="grid gap-2 rounded-lg border border-border/70 p-2 sm:grid-cols-2">
      <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Product name" className="h-9 sm:col-span-2" />
      <Select value={form.categoryId} onValueChange={(v) => setForm({ ...form, categoryId: v })}>
        <SelectTrigger className="h-9"><SelectValue placeholder="Category" /></SelectTrigger>
        <SelectContent>
          {categories.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
        </SelectContent>
      </Select>
      <div className="flex gap-2">
        <Select value={form.unit} onValueChange={(v) => setForm({ ...form, unit: v })}>
          <SelectTrigger className="h-9 w-28"><SelectValue /></SelectTrigger>
          <SelectContent>
            {UNITS.map((u) => <SelectItem key={u.value} value={u.value}>{u.label}</SelectItem>)}
          </SelectContent>
        </Select>
        <Input type="number" min={0} value={form.usual} onChange={(e) => setForm({ ...form, usual: e.target.value })} placeholder="Usual buy" className="h-9" />
      </div>
      <Button
        size="sm"
        className="sm:col-span-2"
        disabled={busy || form.name.trim().length < 2 || !form.categoryId}
        onClick={() => onSave(form)}
      >
        Add to OneCart products
      </Button>
    </div>
  )
}
