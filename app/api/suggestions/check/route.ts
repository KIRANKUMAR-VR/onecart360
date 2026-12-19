import { NextResponse, type NextRequest } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { UNIT_VALUES } from "@/lib/catalogue"

// Product suggestions: an AI model looks at names families added that aren't
// OneCart products (only from homes that agreed) and decides for each one:
//   match       – the same as a product we have → saved as another name for it, automatically
//   new_product – a real product we don't have → added automatically once enough homes have it
//   unsure      – left for admin
//   rejected    – not a real product (typo, junk, a note)
// Runs once a day (Vercel cron) and when an admin presses "Check now".
// Only names are sent to the model: nothing about the homes.

export const maxDuration = 60

const GATEWAY_URL = "https://ai-gateway.vercel.sh/v1/chat/completions"
const DEFAULT_MODEL = "anthropic/claude-haiku-5.5"
const BATCH = 40
const MIN_GAP_MS = 60 * 60 * 1000 // the cron route runs at most once an hour

type Db = ReturnType<typeof createAdminClient>

interface Verdict {
  id: string
  status: "match" | "new_product" | "unsure" | "rejected"
  product_id: string | null
  name: string | null
  category_id: string | null
  unit: string | null
  usual_buy: number | null
  reason: string
}

function gatewayToken(request: NextRequest): string | null {
  return process.env.AI_GATEWAY_API_KEY || request.headers.get("x-vercel-oidc-token") || process.env.VERCEL_OIDC_TOKEN || null
}

function parseJson(text: string): Record<string, unknown> | null {
  const start = text.indexOf("{")
  const end = text.lastIndexOf("}")
  if (start < 0 || end <= start) return null
  try {
    return JSON.parse(text.slice(start, end + 1)) as Record<string, unknown>
  } catch {
    return null
  }
}

async function minHomes(db: Db): Promise<number> {
  const { data } = await db.from("app_settings").select("value").eq("key", "suggest_min_homes").maybeSingle()
  const n = Number(data?.value)
  return Number.isFinite(n) && n >= 1 ? Math.round(n) : 10
}

async function askModel(
  token: string,
  names: { id: string; name: string }[],
  products: { id: string; name: string }[],
  categories: { id: string; name: string }[],
): Promise<Verdict[]> {
  const prompt = `You help keep a product list for Indian households (groceries, household, personal care, baby, pets, pooja, kitchen, stationery and similar).
Families typed these item names because they did not find them in our product list. For each one, decide:
- "match": it is the same thing as one of OUR PRODUCTS (another spelling, a regional name, a short form, a brand-free name). Give product_id.
- "new_product": a real product people buy in India that our list does not have. Give a clear everyday name (no brand unless the product is only known by its brand), one category_id from CATEGORIES, a unit from ${JSON.stringify(UNIT_VALUES)}, and the usual amount bought (usual_buy, in that unit).
- "rejected": not a product (a typo you cannot place, a note, a person's name, a test, gibberish).
- "unsure": you cannot tell.
Be strict: choose "match" only when you are sure it is the same product, and "new_product" only when you are sure it is real and sold in India. Otherwise "unsure".

Return ONLY JSON: {"results":[{"id":"…","status":"match|new_product|rejected|unsure","product_id":null,"name":null,"category_id":null,"unit":null,"usual_buy":null,"reason":"a few words"}]}

ITEM NAMES:
${JSON.stringify(names)}

OUR PRODUCTS (id: name):
${products.map((p) => `${p.id}: ${p.name}`).join("\n")}

CATEGORIES (id: name):
${categories.map((c) => `${c.id}: ${c.name}`).join("\n")}`

  const res = await fetch(GATEWAY_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: process.env.AI_GATEWAY_MODEL || DEFAULT_MODEL,
      temperature: 0,
      max_tokens: 6000,
      messages: [{ role: "user", content: prompt }],
    }),
    signal: AbortSignal.timeout(50_000),
  })
  if (!res.ok) throw new Error(`gateway ${res.status}: ${(await res.text()).slice(0, 300)}`)
  const body = (await res.json()) as { choices?: { message?: { content?: unknown } }[] }
  const content = body.choices?.[0]?.message?.content
  const text = typeof content === "string" ? content : Array.isArray(content) ? content.map((c) => (c as { text?: string }).text ?? "").join("") : ""
  const parsed = parseJson(text)
  const rows = Array.isArray(parsed?.results) ? (parsed!.results as Record<string, unknown>[]) : []

  const productIds = new Set(products.map((p) => p.id))
  const categoryIds = new Set(categories.map((c) => c.id))
  const askedIds = new Set(names.map((n) => n.id))
  const out: Verdict[] = []
  for (const r of rows) {
    const id = typeof r.id === "string" ? r.id : ""
    if (!askedIds.has(id)) continue
    let status = r.status as Verdict["status"]
    const productId = typeof r.product_id === "string" && productIds.has(r.product_id) ? r.product_id : null
    const categoryId = typeof r.category_id === "string" && categoryIds.has(r.category_id) ? r.category_id : null
    const unit = typeof r.unit === "string" && UNIT_VALUES.includes(r.unit) ? r.unit : null
    const name = typeof r.name === "string" && r.name.trim().length >= 2 ? r.name.trim().slice(0, 80) : null
    const usual = typeof r.usual_buy === "number" && r.usual_buy > 0 && r.usual_buy < 100000 ? r.usual_buy : null
    // Anything incomplete goes to admin instead of being acted on.
    if (status === "match" && !productId) status = "unsure"
    if (status === "new_product" && (!name || !categoryId || !unit)) status = "unsure"
    if (!["match", "new_product", "unsure", "rejected"].includes(status)) status = "unsure"
    out.push({ id, status, product_id: productId, name, category_id: categoryId, unit, usual_buy: usual, reason: typeof r.reason === "string" ? r.reason : "" })
  }
  return out
}

async function run(db: Db, token: string) {
  const summary = { checked: 0, matched: 0, added: 0, waiting: 0, unsure: 0, rejected: 0 }

  // 1. Check new names with the model.
  const { data: fresh } = await db
    .from("product_suggestions")
    .select("id, display_name")
    .eq("status", "new")
    .order("created_at")
    .limit(BATCH)
  if (fresh && fresh.length) {
    const [{ data: products }, { data: categories }] = await Promise.all([
      db.from("products").select("id, name, variant").eq("is_active", true).order("name").limit(5000),
      db.from("categories").select("id, name").is("home_id", null).order("sort_order"),
    ])
    const verdicts = await askModel(
      token,
      fresh.map((s) => ({ id: s.id as string, name: s.display_name as string })),
      (products ?? []).map((p) => ({ id: p.id as string, name: p.variant ? `${p.name} (${p.variant})` : (p.name as string) })),
      (categories ?? []) as { id: string; name: string }[],
    )
    for (const v of verdicts) {
      const { error } = await db.rpc("record_suggestion_check", {
        p_id: v.id,
        p_status: v.status,
        p_product: v.product_id,
        p_name: v.name,
        p_category: v.category_id,
        p_unit: v.unit,
        p_usual_buy: v.usual_buy,
        p_reason: v.reason,
      })
      if (error) continue
      summary.checked++
      if (v.status === "unsure") summary.unsure++
      if (v.status === "rejected") summary.rejected++
      // A sure match becomes another name for that product straight away.
      if (v.status === "match" && v.product_id) {
        const { error: matchError } = await db.rpc("resolve_suggestion_match", { p_id: v.id, p_product: v.product_id, p_by: "ai" })
        if (!matchError) summary.matched++
      }
    }
  }

  // 2. New products join OneCart products once enough homes have them.
  const need = await minHomes(db)
  const { data: waiting } = await db.rpc("admin_list_suggestions", { p_status: "new_product", p_limit: 500 })
  for (const s of (waiting ?? []) as { id: string; homes: number; ai_name: string; ai_category_id: string; ai_unit: string; ai_usual_buy: number | null }[]) {
    if (s.homes < need) {
      summary.waiting++
      continue
    }
    const { error } = await db.rpc("resolve_suggestion_new", {
      p_id: s.id,
      p_name: s.ai_name,
      p_category: s.ai_category_id,
      p_unit: s.ai_unit,
      p_usual_buy: s.ai_usual_buy,
      p_by: "ai",
    })
    if (!error) summary.added++
  }

  await db.from("app_settings").upsert({ key: "suggest_last_check", value: new Date().toISOString(), updated_at: new Date().toISOString() })
  return summary
}

/** Daily job (Vercel cron). Safe to call more often: it only works through pending names, at most once an hour. */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET
  if (secret && request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Not allowed" }, { status: 401 })
  }
  const token = gatewayToken(request)
  if (!token) return NextResponse.json({ error: "AI isn't set up" }, { status: 503 })
  const db = createAdminClient()
  const { data: last } = await db.from("app_settings").select("value").eq("key", "suggest_last_check").maybeSingle()
  const lastAt = typeof last?.value === "string" ? Date.parse(last.value) : 0
  if (Date.now() - lastAt < MIN_GAP_MS) return NextResponse.json({ skipped: "ran recently" })
  try {
    return NextResponse.json(await run(db, token))
  } catch (err) {
    console.error("suggestions check failed", err)
    return NextResponse.json({ error: "Check failed" }, { status: 502 })
  }
}

/** Admin's "Check now" button. */
export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const { data: auth } = await supabase.auth.getUser()
  if (!auth.user) return NextResponse.json({ error: "Sign in" }, { status: 401 })
  const { data: admin } = await supabase.from("app_admins").select("user_id").eq("user_id", auth.user.id).maybeSingle()
  if (!admin) return NextResponse.json({ error: "Admins only" }, { status: 403 })
  const token = gatewayToken(request)
  if (!token) return NextResponse.json({ error: "AI isn't set up" }, { status: 503 })
  try {
    return NextResponse.json(await run(createAdminClient(), token))
  } catch (err) {
    console.error("suggestions check failed", err)
    return NextResponse.json({ error: "Couldn't run the check. Try again in a minute." }, { status: 502 })
  }
}
