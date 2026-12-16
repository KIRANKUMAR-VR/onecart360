"use client"

import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { ArrowLeft, Plus, Save, Search } from "lucide-react"
import { useHome } from "@/contexts/home-context"
import { createClient } from "@/lib/supabase/client"
import { displayName, UNITS } from "@/lib/catalogue"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { AdminStores } from "@/components/admin-stores"
import { AdminSwitches } from "@/components/admin-switches"
import { AdminStoreLeads } from "@/components/admin-store-leads"
import { AdminProductImage } from "@/components/admin-product-image"
import { friendlyError } from "@/lib/offline"

const FREQUENCIES = [
  { value: "none", label: "Not recurring" },
  { value: "daily", label: "Daily" },
  { value: "weekly", label: "Weekly" },
  { value: "monthly", label: "Monthly" },
]

interface Category {
  id: string
  name: string
}

interface Product {
  id: string
  category_id: string
  name: string
  variant: string | null
  unit: string
  pack_sizes: string | null
  default_low: number | null
  default_target: number | null
  default_frequency: string | null
  keywords: string | null
  is_active: boolean
  image_url: string | null
}

interface Draft {
  default_low: string
  default_target: string
  default_frequency: string
  is_active: boolean
}

const PRODUCT_COLUMNS =
  "id, category_id, name, variant, unit, pack_sizes, default_low, default_target, default_frequency, keywords, is_active, image_url"

function numOrNull(v: string): number | null {
  if (!v.trim()) return null
  const n = Number(v)
  return Number.isFinite(n) && n >= 0 ? n : null
}

export default function AdminPage() {
  const { isAdmin, isLoading } = useHome()
  const [categories, setCategories] = useState<Category[]>([])
  const [query, setQuery] = useState("")
  const [results, setResults] = useState<Product[]>([])
  const [drafts, setDrafts] = useState<Record<string, Draft>>({})
  const [report, setReport] = useState<{ item_name: string; homes: number }[]>([])
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  // New product form
  const [np, setNp] = useState({
    category_id: "",
    name: "",
    variant: "",
    unit: "kg",
    pack_sizes: "",
    default_low: "",
    default_target: "",
    default_frequency: "none",
    keywords: "",
  })

  useEffect(() => {
    if (!isAdmin) return
    const supabase = createClient()
    supabase
      .from("categories")
      .select("id, name")
      .is("home_id", null)
      .order("sort_order")
      .then(({ data }) => setCategories((data ?? []) as Category[]))
    supabase.rpc("admin_free_text_report", { p_limit: 50 }).then(({ data, error }) => {
      if (error) setError(friendlyError(error, error.message))
      else setReport((data ?? []) as { item_name: string; homes: number }[])
    })
  }, [isAdmin])

  const search = useCallback(async () => {
    const supabase = createClient()
    const term = query.replace(/[%,()*]/g, " ").trim()
    let req = supabase.from("products").select(PRODUCT_COLUMNS).order("name").order("variant").limit(50)
    if (term) {
      const p = `%${term}%`
      req = req.or(`name.ilike.${p},variant.ilike.${p},keywords.ilike.${p}`)
    }
    const { data, error } = await req
    if (error) {
      setError(friendlyError(error, error.message))
      return
    }
    const list = (data ?? []) as Product[]
    setResults(list)
    setDrafts(
      Object.fromEntries(
        list.map((p) => [
          p.id,
          {
            default_low: p.default_low?.toString() ?? "",
            default_target: p.default_target?.toString() ?? "",
            default_frequency: p.default_frequency ?? "none",
            is_active: p.is_active,
          },
        ]),
      ),
    )
  }, [query])

  useEffect(() => {
    if (isAdmin) void search()
    // Run once when access is confirmed; later searches are on demand.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin])

  const saveProduct = async (p: Product) => {
    const d = drafts[p.id]
    setError(null)
    setMessage(null)
    const supabase = createClient()
    const { error } = await supabase
      .from("products")
      .update({
        default_low: numOrNull(d.default_low),
        default_target: numOrNull(d.default_target),
        default_frequency: d.default_frequency === "none" ? null : d.default_frequency,
        is_active: d.is_active,
      })
      .eq("id", p.id)
    if (error) setError(friendlyError(error, error.message))
    else setMessage(`Saved ${displayName(p.name, p.variant)}.`)
  }

  const addProduct = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setMessage(null)
    if (!np.category_id || !np.name.trim()) {
      setError("Choose a category and enter a name.")
      return
    }
    const supabase = createClient()
    const { error } = await supabase.from("products").insert({
      category_id: np.category_id,
      name: np.name.trim(),
      variant: np.variant.trim() || null,
      unit: np.unit,
      pack_sizes: np.pack_sizes.trim() || null,
      default_low: numOrNull(np.default_low),
      default_target: numOrNull(np.default_target),
      default_frequency: np.default_frequency === "none" ? null : np.default_frequency,
      keywords: np.keywords.trim() || null,
    })
    if (error) {
      setError(error.message.includes("products_name_variant_uq") ? "That product and variant already exist." : error.message)
      return
    }
    setMessage(`Added ${displayName(np.name.trim(), np.variant.trim() || null)}.`)
    setNp({ ...np, name: "", variant: "", pack_sizes: "", default_low: "", default_target: "", keywords: "" })
  }

  if (isLoading) {
    return <main className="min-h-screen flex items-center justify-center text-sm text-muted-foreground">Loading...</main>
  }

  if (!isAdmin) {
    return (
      <main className="min-h-screen flex flex-col items-center justify-center gap-3 px-4 text-center">
        <h1 className="text-xl font-semibold">Admins only</h1>
        <p className="text-sm text-muted-foreground">This area is for the OneCart360 team.</p>
        <Button asChild variant="outline">
          <Link href="/">Back to my home</Link>
        </Button>
      </main>
    )
  }

  return (
    <main className="min-h-screen pb-10">
      <header className="sticky top-0 z-10 bg-background/95 backdrop-blur border-b">
        <div className="max-w-3xl mx-auto px-4 py-4 flex items-center gap-3">
          <Button variant="ghost" size="icon" asChild>
            <Link href="/" aria-label="Back">
              <ArrowLeft className="h-5 w-5" />
            </Link>
          </Button>
          <div>
            <h1 className="text-xl font-semibold">Admin</h1>
            <p className="text-sm text-muted-foreground">Products, stores and switches</p>
          </div>
        </div>
      </header>

      <div className="max-w-3xl mx-auto px-4 pt-6 flex flex-col gap-4">
        {error && <p className="text-sm text-destructive bg-destructive/10 border border-destructive/40 rounded-md p-3">{error}</p>}
        {message && <p className="text-sm text-primary bg-primary/10 border border-primary/30 rounded-md p-3">{message}</p>}

        <Tabs defaultValue="products">
          <TabsList className="grid grid-cols-5 w-full">
            <TabsTrigger value="products">Products</TabsTrigger>
            <TabsTrigger value="add">Add</TabsTrigger>
            <TabsTrigger value="requests">Free text</TabsTrigger>
            <TabsTrigger value="stores">Stores</TabsTrigger>
            <TabsTrigger value="switches">Switches</TabsTrigger>
          </TabsList>

          <TabsContent value="switches" className="pt-3">
            <AdminSwitches />
          </TabsContent>

          <TabsContent value="stores" className="flex flex-col gap-8 pt-3">
            <AdminStores />
            <AdminStoreLeads />
          </TabsContent>

          <TabsContent value="products" className="flex flex-col gap-3 pt-3">
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault()
                void search()
              }}
            >
              <Input placeholder="Search name, variant or local name" value={query} onChange={(e) => setQuery(e.target.value)} />
              <Button type="submit" variant="outline">
                <Search className="h-4 w-4" />
              </Button>
            </form>
            <p className="text-xs text-muted-foreground">Showing up to 50 products. Low and target levels are in the product&apos;s unit.</p>

            {results.map((p) => {
              const d = drafts[p.id]
              if (!d) return null
              const set = (patch: Partial<Draft>) => setDrafts((prev) => ({ ...prev, [p.id]: { ...prev[p.id], ...patch } }))
              return (
                <Card key={p.id}>
                  <CardContent className="p-4 flex flex-col gap-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-medium truncate">{displayName(p.name, p.variant)}</p>
                        <p className="text-xs text-muted-foreground truncate">
                          {categories.find((c) => c.id === p.category_id)?.name ?? ""} · {p.unit}
                          {p.keywords ? ` · ${p.keywords}` : ""}
                        </p>
                      </div>
                      <label className="flex items-center gap-2 text-xs shrink-0">
                        <Switch checked={d.is_active} onCheckedChange={(v) => set({ is_active: v })} />
                        Active
                      </label>
                    </div>
                    <AdminProductImage
                      productId={p.id}
                      name={displayName(p.name, p.variant)}
                      category={categories.find((c) => c.id === p.category_id)?.name ?? ""}
                      imageUrl={p.image_url}
                      onChange={(url) => setResults((prev) => prev.map((x) => (x.id === p.id ? { ...x, image_url: url } : x)))}
                    />
                    <div className="grid grid-cols-3 gap-2 items-end">
                      <div className="flex flex-col gap-1">
                        <Label className="text-xs">Low level</Label>
                        <Input inputMode="decimal" value={d.default_low} onChange={(e) => set({ default_low: e.target.value })} />
                      </div>
                      <div className="flex flex-col gap-1">
                        <Label className="text-xs">Target level</Label>
                        <Input inputMode="decimal" value={d.default_target} onChange={(e) => set({ default_target: e.target.value })} />
                      </div>
                      <div className="flex flex-col gap-1">
                        <Label className="text-xs">Recurring</Label>
                        <Select value={d.default_frequency} onValueChange={(v) => set({ default_frequency: v })}>
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {FREQUENCIES.map((f) => (
                              <SelectItem key={f.value} value={f.value}>
                                {f.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                    <Button size="sm" variant="outline" className="self-end" onClick={() => saveProduct(p)}>
                      <Save className="h-3.5 w-3.5 mr-1" /> Save
                    </Button>
                  </CardContent>
                </Card>
              )
            })}
          </TabsContent>

          <TabsContent value="add" className="pt-3">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Add a product</CardTitle>
                <CardDescription>Local names help search: for example &quot;arhar, kandi pappu&quot; for Toor Dal.</CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={addProduct} className="grid grid-cols-2 gap-3">
                  <div className="col-span-2 flex flex-col gap-1">
                    <Label>Category</Label>
                    <Select value={np.category_id} onValueChange={(v) => setNp({ ...np, category_id: v })}>
                      <SelectTrigger>
                        <SelectValue placeholder="Choose a category" />
                      </SelectTrigger>
                      <SelectContent>
                        {categories.map((c) => (
                          <SelectItem key={c.id} value={c.id}>
                            {c.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="flex flex-col gap-1">
                    <Label>Name</Label>
                    <Input value={np.name} onChange={(e) => setNp({ ...np, name: e.target.value })} placeholder="e.g. Rice" required />
                  </div>
                  <div className="flex flex-col gap-1">
                    <Label>Variant</Label>
                    <Input value={np.variant} onChange={(e) => setNp({ ...np, variant: e.target.value })} placeholder="e.g. Sona Masoori" />
                  </div>
                  <div className="flex flex-col gap-1">
                    <Label>Unit</Label>
                    <Select value={np.unit} onValueChange={(v) => setNp({ ...np, unit: v })}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {UNITS.map((u) => (
                          <SelectItem key={u.value} value={u.value}>
                            {u.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="flex flex-col gap-1">
                    <Label>Pack sizes</Label>
                    <Input value={np.pack_sizes} onChange={(e) => setNp({ ...np, pack_sizes: e.target.value })} placeholder="1 kg, 5 kg" />
                  </div>
                  <div className="flex flex-col gap-1">
                    <Label>Default low level</Label>
                    <Input inputMode="decimal" value={np.default_low} onChange={(e) => setNp({ ...np, default_low: e.target.value })} />
                  </div>
                  <div className="flex flex-col gap-1">
                    <Label>Default target level</Label>
                    <Input inputMode="decimal" value={np.default_target} onChange={(e) => setNp({ ...np, default_target: e.target.value })} />
                  </div>
                  <div className="flex flex-col gap-1">
                    <Label>Recurring default</Label>
                    <Select value={np.default_frequency} onValueChange={(v) => setNp({ ...np, default_frequency: v })}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {FREQUENCIES.map((f) => (
                          <SelectItem key={f.value} value={f.value}>
                            {f.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="flex flex-col gap-1">
                    <Label>Local names</Label>
                    <Input value={np.keywords} onChange={(e) => setNp({ ...np, keywords: e.target.value })} placeholder="comma separated" />
                  </div>
                  <Button type="submit" className="col-span-2">
                    <Plus className="h-4 w-4 mr-2" /> Add product
                  </Button>
                </form>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="requests" className="pt-3">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Items homes type that are not in the list</CardTitle>
                <CardDescription>Names and counts only. Add the popular ones as products.</CardDescription>
              </CardHeader>
              <CardContent>
                {report.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Nothing yet.</p>
                ) : (
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-muted-foreground">
                        <th className="py-1 font-medium">Item name</th>
                        <th className="py-1 font-medium text-right">Homes</th>
                      </tr>
                    </thead>
                    <tbody>
                      {report.map((r) => (
                        <tr key={r.item_name} className="border-t">
                          <td className="py-1.5">{r.item_name}</td>
                          <td className="py-1.5 text-right tabular-nums">{r.homes}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>
    </main>
  )
}
