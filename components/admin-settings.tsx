"use client"

import { useEffect, useState } from "react"
import { createClient } from "@/lib/supabase/client"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { SETTINGS, loadAppSettings, type SettingDef } from "@/lib/app-settings"
import { friendlyError } from "@/lib/offline"

const GROUPS = ["Stores and orders", "Families", "Products", "Housekeeping"] as const

/** Admin › Settings: numbers the app's rules use, changed here without a code change. */
export function AdminSettings() {
  const [saved, setSaved] = useState<Record<string, number> | null>(null)
  const [draft, setDraft] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState<string | null>(null)
  const [notes, setNotes] = useState<Record<string, string>>({})

  useEffect(() => {
    void loadAppSettings(true).then((v) => {
      setSaved(v)
      setDraft(Object.fromEntries(Object.entries(v).map(([k, n]) => [k, String(n)])))
    })
  }, [])

  const save = async (s: SettingDef) => {
    const n = Math.round(Number(draft[s.key]))
    if (!Number.isFinite(n) || n < s.min || n > s.max) {
      setNotes((x) => ({ ...x, [s.key]: `Use a number from ${s.min} to ${s.max}.` }))
      return
    }
    setBusy(s.key)
    const { error } = await createClient()
      .from("app_settings")
      .upsert({ key: s.key, value: n, updated_at: new Date().toISOString() })
    setBusy(null)
    if (error) {
      setNotes((x) => ({ ...x, [s.key]: friendlyError(error, "Could not save") }))
      return
    }
    setSaved((x) => ({ ...(x ?? {}), [s.key]: n }))
    setNotes((x) => ({ ...x, [s.key]: "Saved." }))
    void loadAppSettings(true)
  }

  if (!saved) return <div className="h-40 animate-pulse rounded-xl bg-muted" />

  return (
    <div className="flex flex-col gap-6">
      <p className="text-sm text-muted-foreground">
        Numbers the app&apos;s rules use. A change takes effect straight away, with no new release. Each number has a safe range.
      </p>
      {GROUPS.map((g) => (
        <section key={g} className="flex flex-col gap-2">
          <h2 className="text-base font-semibold">{g}</h2>
          {SETTINGS.filter((s) => s.group === g).map((s) => {
            const changed = draft[s.key] !== String(saved[s.key])
            return (
              <div key={s.key} className="flex flex-col gap-2 rounded-xl border bg-card p-3">
                <div>
                  <p className="font-medium">{s.label}</p>
                  <p className="text-xs text-muted-foreground">
                    {s.help} Usual: {s.def} {s.unit}. Range {s.min}–{s.max}.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Input
                    type="number"
                    inputMode="numeric"
                    min={s.min}
                    max={s.max}
                    className="w-28"
                    aria-label={s.label}
                    value={draft[s.key] ?? ""}
                    onChange={(e) => {
                      setDraft((x) => ({ ...x, [s.key]: e.target.value }))
                      setNotes((x) => ({ ...x, [s.key]: "" }))
                    }}
                  />
                  <span className="text-sm text-muted-foreground">{s.unit}</span>
                  <Button size="sm" variant={changed ? "default" : "outline"} disabled={!changed || busy !== null} onClick={() => void save(s)}>
                    Save
                  </Button>
                </div>
                {notes[s.key] && <p className="text-xs text-muted-foreground">{notes[s.key]}</p>}
              </div>
            )
          })}
        </section>
      ))}
    </div>
  )
}
