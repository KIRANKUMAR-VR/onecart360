import { NextRequest, NextResponse } from "next/server"
import { createClient as createSupabaseClient } from "@supabase/supabase-js"
import { displayName } from "@/lib/catalogue"

interface ProductRow {
  id: string
  name: string
  variant: string | null
  unit: string
  default_low: number | null
  default_target: number | null
  image_url: string | null
  categories: { name: string } | { name: string }[] | null
}

// Type-ahead over the master product list. Matches name, variant and local names
// (keywords such as "kandi pappu" for Toor Dal).
export async function GET(request: NextRequest) {
  try {
    const query = new URL(request.url).searchParams.get("query")?.trim() ?? ""
    if (query.length < 2 || query.length > 50) {
      return NextResponse.json([])
    }

    // Active products are public reference data, so the anonymous client is enough.
    const supabase = createSupabaseClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    )

    // Escape characters PostgREST treats specially inside or() filters.
    const term = query.replace(/[%,()*]/g, " ").trim()
    const pattern = `%${term}%`
    const { data, error } = await supabase
      .from("products")
      .select("id, name, variant, unit, default_low, default_target, image_url, categories(name)")
      .eq("is_active", true)
      .or(`name.ilike.${pattern},variant.ilike.${pattern},keywords.ilike.${pattern}`)
      .order("name", { ascending: true })
      .limit(12)

    if (error) {
      console.error("[products/search]", error.message)
      return NextResponse.json({ error: "Search failed" }, { status: 500 })
    }

    const results = ((data ?? []) as ProductRow[]).map((p) => {
      const cat = Array.isArray(p.categories) ? p.categories[0] : p.categories
      return {
        id: p.id,
        item_name: displayName(p.name, p.variant),
        category: cat?.name ?? "Uncategorized",
        unit: p.unit,
        quantity: p.default_target ?? 1,
        low_level: p.default_low,
        target_level: p.default_target,
        image_url: p.image_url ?? null,
      }
    })
    return NextResponse.json(results)
  } catch (err) {
    console.error("[products/search]", err)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
