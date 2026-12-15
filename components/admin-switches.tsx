"use client"

import { useCallback, useEffect, useState } from "react"
import { createClient } from "@/lib/supabase/client"
import { resetFeatures } from "@/lib/features"
import { writeCache, friendlyError } from "@/lib/offline"
import { Switch } from "@/components/ui/switch"

interface Feature {
  key: string
  label: string
  description: string | null
  enabled: boolean
  updated_at: string
}

/** Admin › Switches: turn app-wide features on or off for everyone. */
export function AdminSwitches() {
  const [features, setFeatures] = useState<Feature[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    const { data, error } = await createClient()
      .from("app_features").select("key, label, description, enabled, updated_at").order("key")
    if (error) setError(friendlyError(error, error.message))
    const list = (data ?? []) as Feature[]
    setFeatures(list)
    writeCache("features", Object.fromEntries(list.map((f) => [f.key, f.enabled])))
    setLoading(false)
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const toggle = async (f: Feature, enabled: boolean) => {
    setError(null)
    setBusy(f.key)
    setFeatures((list) => list.map((x) => (x.key === f.key ? { ...x, enabled } : x)))
    const supabase = createClient()
    const { data: auth } = await supabase.auth.getUser()
    const { error } = await supabase
      .from("app_features").update({ enabled, updated_by: auth.user?.id ?? null }).eq("key", f.key)
    setBusy(null)
    if (error) setError(friendlyError(error, error.message))
    resetFeatures()
    await load()
  }

  if (loading) return <div className="h-32 animate-pulse rounded-xl bg-muted" />

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">These apply to everyone. People see the change the next time they open the app.</p>
      {error && <p className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
      {features.map((f) => (
        <div key={f.key} className="flex items-start gap-3 rounded-xl border border-border/60 bg-card p-4 shadow-sm">
          <div className="min-w-0 flex-1">
            <p className="font-semibold">{f.label}</p>
            {f.description && <p className="mt-0.5 text-sm text-muted-foreground">{f.description}</p>}
            <p className="mt-1 text-xs text-muted-foreground">
              {f.enabled ? "On" : "Off"} · changed {new Date(f.updated_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}
            </p>
          </div>
          <Switch checked={f.enabled} disabled={busy === f.key} onCheckedChange={(v) => toggle(f, v)} aria-label={f.label} />
        </div>
      ))}
    </div>
  )
}
