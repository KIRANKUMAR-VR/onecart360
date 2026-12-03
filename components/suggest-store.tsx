"use client"

import { useState } from "react"
import { Check, Plus } from "lucide-react"
import { createClient } from "@/lib/supabase/client"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

/** "Your kirana not here?" — the family tells the OneCart360 team about a shop. */
export function SuggestStore({ homeId, userId, pincode }: { homeId: string | null; userId: string | null; pincode?: string | null }) {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState("")
  const [phone, setPhone] = useState("")
  const [area, setArea] = useState("")
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    if (name.trim().length < 2) return setError("Enter the shop's name.")
    const digits = phone.replace(/\D/g, "")
    if (phone && digits.length < 10) return setError("Enter a 10-digit phone number, or leave it empty.")
    setBusy(true)
    const { error } = await createClient().from("store_leads").insert({
      name: name.trim(),
      phone: digits ? digits.slice(-10) : null,
      area: area.trim() || null,
      pincode: pincode && /^\d{6}$/.test(pincode) ? pincode : null,
      home_id: homeId,
      suggested_by: userId,
      source: "family",
    })
    setBusy(false)
    if (error) return setError("Could not send. Please try again.")
    setDone(true)
    setName("")
    setPhone("")
    setArea("")
  }

  if (done) {
    return (
      <p className="flex items-center justify-center gap-2 rounded-xl bg-primary/10 px-3 py-2 text-sm font-medium text-primary">
        <Check className="h-4 w-4" /> Thanks! We&apos;ll contact the shop and add it once it&apos;s approved.
      </p>
    )
  }

  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className="flex w-full items-center justify-center gap-1.5 text-sm font-semibold text-primary">
        <Plus className="h-4 w-4" /> Your kirana not here? Tell us about it
      </button>
    )
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3 rounded-xl border border-border/60 bg-card p-4 shadow-sm">
      <div>
        <p className="font-semibold">Suggest a store</p>
        <p className="text-xs text-muted-foreground">The OneCart360 team will call the shop and invite it.</p>
      </div>
      <div>
        <Label htmlFor="lead-name" className="text-xs">Shop name</Label>
        <Input id="lead-name" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Sri Balaji Stores" className="mt-1" />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label htmlFor="lead-phone" className="text-xs">Shop phone (optional)</Label>
          <Input id="lead-phone" inputMode="tel" maxLength={16} value={phone} onChange={(e) => setPhone(e.target.value)} className="mt-1" />
        </div>
        <div>
          <Label htmlFor="lead-area" className="text-xs">Area or landmark</Label>
          <Input id="lead-area" maxLength={120} value={area} onChange={(e) => setArea(e.target.value)} className="mt-1" />
        </div>
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      <div className="flex gap-2">
        <Button type="submit" disabled={busy}>{busy ? "Sending…" : "Send"}</Button>
        <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
      </div>
    </form>
  )
}
