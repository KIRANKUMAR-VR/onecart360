"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ArrowLeft, Check, Home as HomeIcon, Search } from "lucide-react"
import { useHome } from "@/contexts/home-context"
import { useItems } from "@/contexts/items-context"
import { createClient } from "@/lib/supabase/client"
import { displayName, UNITS } from "@/lib/catalogue"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion"
import { friendlyError } from "@/lib/offline"

interface StarterProduct {
  id: string
  name: string
  variant: string | null
  unit: string
  default_target: number | null
  categories: { name: string; sort_order: number } | { name: string; sort_order: number }[] | null
}

interface Picked {
  quantity: string
}

function unitLabel(unit: string) {
  return UNITS.find((u) => u.value === unit)?.label ?? unit
}

export default function NewHomePage() {
  const router = useRouter()
  const { createHome, homes } = useHome()
  const { addItems } = useItems()
  const [step, setStep] = useState<"details" | "items">("details")
  const [name, setName] = useState("")
  const [address, setAddress] = useState("")
  const [pincode, setPincode] = useState("")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [products, setProducts] = useState<StarterProduct[]>([])
  const [picked, setPicked] = useState<Record<string, Picked>>({})
  const [filter, setFilter] = useState("")

  useEffect(() => {
    if (step !== "items" || products.length > 0) return
    const supabase = createClient()
    supabase
      .from("products")
      .select("id, name, variant, unit, default_target, categories(name, sort_order)")
      .eq("is_active", true)
      .order("name")
      .then(({ data }) => setProducts((data ?? []) as StarterProduct[]))
  }, [step, products.length])

  const groups = useMemo(() => {
    const q = filter.trim().toLowerCase()
    const map = new Map<string, { order: number; items: StarterProduct[] }>()
    for (const p of products) {
      const label = displayName(p.name, p.variant)
      if (q && !label.toLowerCase().includes(q)) continue
      const cat = Array.isArray(p.categories) ? p.categories[0] : p.categories
      const key = cat?.name ?? "Other"
      const entry = map.get(key) ?? { order: cat?.sort_order ?? 999, items: [] }
      entry.items.push(p)
      map.set(key, entry)
    }
    return Array.from(map.entries()).sort((a, b) => a[1].order - b[1].order)
  }, [products, filter])

  const pickedCount = Object.keys(picked).length

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return
    if (pincode.trim() && !/^\d{6}$/.test(pincode.trim())) {
      setError("Pincode should be 6 digits")
      return
    }
    try {
      setSaving(true)
      setError(null)
      await createHome({ name, address, pincode })
      setStep("items")
    } catch (err) {
      setError(friendlyError(err, "Could not create the home"))
    } finally {
      setSaving(false)
    }
  }

  const toggle = (p: StarterProduct, on: boolean) => {
    setPicked((prev) => {
      const next = { ...prev }
      if (on) next[p.id] = { quantity: "" }
      else delete next[p.id]
      return next
    })
  }

  const handleAddItems = async () => {
    try {
      setSaving(true)
      setError(null)
      const list = products
        .filter((p) => picked[p.id])
        .map((p) => ({
          name: p.name,
          productId: p.id,
          unit: p.unit,
          quantity: 0,
          // How much they buy; left empty, the pick's usual amount is used.
          buyQuantity: Number(picked[p.id].quantity) > 0 ? Number(picked[p.id].quantity) : null,
        }))
      await addItems(list)
      router.push("/")
    } catch (err) {
      setError(friendlyError(err, "Could not add the items"))
    } finally {
      setSaving(false)
    }
  }

  return (
    <main className="min-h-screen pb-28">
      <header className="sticky top-0 z-10 bg-background/95 backdrop-blur border-b">
        <div className="max-w-lg mx-auto px-4 py-4 flex items-center gap-3">
          <Button variant="ghost" size="icon" asChild>
            <Link href="/" aria-label="Back">
              <ArrowLeft className="h-5 w-5" />
            </Link>
          </Button>
          <div>
            <h1 className="text-xl font-semibold">
              {step === "details" ? (homes.length ? "Create another home" : "Create your home") : "What does your home keep?"}
            </h1>
            <p className="text-sm text-muted-foreground">
              {step === "details" ? "Step 1 of 2: home details" : "Step 2 of 2: tick what you use, and how much you buy"}
            </p>
          </div>
        </div>
      </header>

      <div className="max-w-lg mx-auto px-4 pt-6">
        {error && (
          <p className="mb-4 text-sm text-destructive bg-destructive/10 border border-destructive/40 rounded-md p-3">{error}</p>
        )}

        {step === "details" ? (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <HomeIcon className="h-5 w-5 text-primary" /> Home details
              </CardTitle>
              <CardDescription>The name your family will see, such as your flat number.</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleCreate} className="flex flex-col gap-4">
                <div className="flex flex-col gap-2">
                  <Label htmlFor="home-name">Home name</Label>
                  <Input id="home-name" placeholder="e.g. 1002 or Sharma Home" value={name} onChange={(e) => setName(e.target.value)} required maxLength={60} />
                </div>
                <div className="flex flex-col gap-2">
                  <Label htmlFor="home-address">Address <span className="text-muted-foreground text-xs">(optional)</span></Label>
                  <Input id="home-address" placeholder="Flat, building, area, city" value={address} onChange={(e) => setAddress(e.target.value)} maxLength={200} />
                </div>
                <div className="flex flex-col gap-2">
                  <Label htmlFor="home-pincode">Pincode</Label>
                  <Input id="home-pincode" inputMode="numeric" placeholder="6-digit pincode" value={pincode} onChange={(e) => setPincode(e.target.value)} maxLength={6} />
                  <p className="text-xs text-muted-foreground">Used later to compare prices and find stores near you.</p>
                </div>
                <Button type="submit" disabled={!name.trim() || saving}>
                  {saving ? "Creating..." : "Create home"}
                </Button>
              </form>
            </CardContent>
          </Card>
        ) : (
          <div className="flex flex-col gap-4">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
              <Input placeholder="Find an item (rice, dal, soap...)" value={filter} onChange={(e) => setFilter(e.target.value)} className="pl-9" />
            </div>

            {products.length === 0 ? (
              <p className="text-sm text-muted-foreground">Loading OneCart picks...</p>
            ) : (
              <Accordion type="multiple" className="w-full">
                {groups.map(([category, { items }]) => {
                  const count = items.filter((p) => picked[p.id]).length
                  return (
                    <AccordionItem key={category} value={category}>
                      <AccordionTrigger>
                        <span className="flex items-center gap-2">
                          {category}
                          {count > 0 && <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-primary/10 text-primary">{count}</span>}
                        </span>
                      </AccordionTrigger>
                      <AccordionContent>
                        <ul className="flex flex-col gap-2">
                          {items.map((p) => {
                            const on = Boolean(picked[p.id])
                            return (
                              <li key={p.id} className="flex items-center gap-3">
                                <Checkbox id={`p-${p.id}`} checked={on} onCheckedChange={(v) => toggle(p, v === true)} />
                                <label htmlFor={`p-${p.id}`} className="flex-1 text-sm cursor-pointer">
                                  {displayName(p.name, p.variant)}
                                </label>
                                {on && (
                                  <div className="flex items-center gap-1">
                                    <Input
                                      aria-label={`How much ${displayName(p.name, p.variant)} you buy`}
                                      inputMode="decimal"
                                      placeholder="Buy"
                                      value={picked[p.id].quantity}
                                      onChange={(e) => setPicked((prev) => ({ ...prev, [p.id]: { quantity: e.target.value } }))}
                                      className="h-8 w-20 text-right"
                                    />
                                    <span className="text-xs text-muted-foreground w-12">{unitLabel(p.unit)}</span>
                                  </div>
                                )}
                              </li>
                            )
                          })}
                        </ul>
                      </AccordionContent>
                    </AccordionItem>
                  )
                })}
              </Accordion>
            )}
          </div>
        )}
      </div>

      {step === "items" && (
        <div className="fixed bottom-0 inset-x-0 bg-background border-t">
          <div className="max-w-lg mx-auto px-4 py-3 flex gap-2">
            <Button variant="outline" className="flex-1" onClick={() => router.push("/")} disabled={saving}>
              Skip for now
            </Button>
            <Button className="flex-1" onClick={handleAddItems} disabled={pickedCount === 0 || saving}>
              <Check className="h-4 w-4 mr-2" />
              {saving ? "Adding..." : `Add ${pickedCount} item${pickedCount === 1 ? "" : "s"}`}
            </Button>
          </div>
        </div>
      )}
    </main>
  )
}
