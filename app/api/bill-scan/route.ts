import { NextResponse, type NextRequest } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { UNIT_VALUES, normaliseUnit } from "@/lib/catalogue"

// Bill scan: reads a photo of a shop bill with an AI model (through Vercel AI
// Gateway) and matches each line to the home's items. The photo is only held
// in memory for this request: it is never stored.

export const maxDuration = 60

const GATEWAY_URL = "https://ai-gateway.vercel.sh/v1/chat/completions"
const DEFAULT_MODEL = "anthropic/claude-haiku-5.5"
const MAX_IMAGE_CHARS = 4_000_000 // base64 data URL, about 3 MB of image
const MAX_LINES = 80

interface ItemRow {
  id: string
  name: string
  variant: string | null
  unit: string
}

interface ScannedLine {
  billText: string
  name: string
  /** The name as read from the bill, before matching. */
  readName: string
  quantity: number
  unit: string
  price: number | null
  itemId: string | null
  sure: boolean
}

const key = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase().slice(0, 120)

function gatewayToken(request: NextRequest): string | null {
  return (
    process.env.AI_GATEWAY_API_KEY ||
    request.headers.get("x-vercel-oidc-token") ||
    process.env.VERCEL_OIDC_TOKEN ||
    null
  )
}

function instructions(items: ItemRow[]) {
  const list = items.map((i) => ({ id: i.id, name: i.variant ? `${i.name} (${i.variant})` : i.name, unit: i.unit }))
  return `You read photos of shop bills and receipts from India (kirana stores, supermarkets, pharmacies, online orders). Bills may be printed, faded, crumpled, handwritten, or mix English with Indian languages, and use short forms like "TUR DAL", "AMUL TZ MLK", "SF ATTA 5KG".

Return ONLY a JSON object, no other text:
{
  "is_bill": true or false,
  "shop": "shop name or null",
  "date": "YYYY-MM-DD or null",
  "total": number or null (the final amount paid, in rupees),
  "lines": [
    {
      "bill_text": "the item text exactly as printed on the bill",
      "name": "a clear everyday name, e.g. Toor Dal, Amul Taaza Milk, Aashirvaad Atta",
      "quantity": number,
      "unit": one of ${JSON.stringify(UNIT_VALUES)},
      "price": number or null (line amount in rupees),
      "item_id": "id from the home's list below, or null",
      "confidence": "high" or "low"
    }
  ]
}

Rules:
- One entry per item bought. Skip taxes, discounts, totals, delivery fees, bag charges and payment lines.
- quantity is how much was bought in total: pack size times count. "AMUL MILK 500ML x2" is 1 L or 1000 ml. If only a count is clear, use pcs or pack.
- When the item matches one in the home's list, set item_id to that id and express quantity in that item's unit (convert kg/g and L/ml).
- Set confidence "high" only when both the match (or that it's new) and the quantity are clear. Otherwise "low".
- If the photo isn't a bill, return {"is_bill": false, "lines": []}.
- Never invent lines you can't read.

The home's items:
${JSON.stringify(list)}`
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

const num = (v: unknown): number | null => {
  const n = typeof v === "string" ? Number(v.replace(/[^\d.]/g, "")) : typeof v === "number" ? v : NaN
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 1000) / 1000 : null
}

export async function POST(request: NextRequest) {
  let homeId = ""
  let image = ""
  try {
    const body = (await request.json()) as { homeId?: unknown; image?: unknown }
    homeId = typeof body.homeId === "string" ? body.homeId : ""
    image = typeof body.image === "string" ? body.image : ""
  } catch {
    return NextResponse.json({ error: "Bad request" }, { status: 400 })
  }
  if (!/^[0-9a-f-]{36}$/i.test(homeId)) return NextResponse.json({ error: "Bad request" }, { status: 400 })
  if (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(image) || image.length > MAX_IMAGE_CHARS) {
    return NextResponse.json({ error: "That photo couldn't be used. Try taking it again." }, { status: 400 })
  }

  const token = gatewayToken(request)
  if (!token) return NextResponse.json({ error: "Bill scan isn't set up yet." }, { status: 503 })

  const supabase = await createClient()
  const { data: auth } = await supabase.auth.getUser()
  if (!auth.user) return NextResponse.json({ error: "Sign in" }, { status: 401 })

  // Counts against the home's monthly limit; also checks the caller belongs to the home.
  const { data: scanId, error: startError } = await supabase.rpc("start_bill_scan", { p_home_id: homeId })
  if (startError || typeof scanId !== "string") {
    const limit = startError?.hint === "scan_limit"
    return NextResponse.json(
      { error: limit ? startError!.message : "Could not start the scan." },
      { status: limit ? 429 : 400 },
    )
  }
  const cancel = () => supabase.rpc("cancel_bill_scan", { p_scan_id: scanId }).then(() => undefined, () => undefined)

  const [{ data: itemRows }, { data: aliasRows }] = await Promise.all([
    supabase.from("inventory_items").select("id, name, variant, unit").eq("home_id", homeId).order("name").limit(400),
    supabase.from("bill_aliases").select("bill_text, item_id").eq("home_id", homeId),
  ])
  const items = (itemRows ?? []) as ItemRow[]
  const byId = new Map(items.map((i) => [i.id, i]))
  const aliases = new Map((aliasRows ?? []).map((a) => [a.bill_text as string, a.item_id as string]))

  let reply: Record<string, unknown> | null = null
  try {
    const res = await fetch(GATEWAY_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: process.env.AI_GATEWAY_MODEL || DEFAULT_MODEL,
        temperature: 0,
        max_tokens: 4000,
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: instructions(items) },
              { type: "image_url", image_url: { url: image } },
            ],
          },
        ],
      }),
      signal: AbortSignal.timeout(50_000),
    })
    if (!res.ok) {
      console.error("bill scan: gateway", res.status, (await res.text()).slice(0, 500))
      await cancel()
      return NextResponse.json({ error: "Couldn't read the bill right now. Try again in a minute." }, { status: 502 })
    }
    const body = (await res.json()) as { choices?: { message?: { content?: unknown } }[] }
    const content = body.choices?.[0]?.message?.content
    const text = typeof content === "string" ? content : Array.isArray(content) ? content.map((c) => (c as { text?: string }).text ?? "").join("") : ""
    reply = parseJson(text)
  } catch (err) {
    console.error("bill scan: request failed", err)
    await cancel()
    return NextResponse.json({ error: "Couldn't read the bill right now. Try again in a minute." }, { status: 502 })
  }

  if (!reply || reply.is_bill === false || !Array.isArray(reply.lines) || reply.lines.length === 0) {
    await cancel()
    return NextResponse.json(
      { error: "Couldn't find any items on that photo. Make sure the whole bill is in the picture, flat and in good light." },
      { status: 422 },
    )
  }

  const lines: ScannedLine[] = []
  for (const raw of (reply.lines as Record<string, unknown>[]).slice(0, MAX_LINES)) {
    const billText = typeof raw.bill_text === "string" ? raw.bill_text.trim().slice(0, 120) : ""
    const name = typeof raw.name === "string" && raw.name.trim() ? raw.name.trim().slice(0, 80) : billText
    if (!name) continue
    // A match the family confirmed before beats the model's guess.
    const remembered = billText ? aliases.get(key(billText)) : undefined
    let itemId = remembered && byId.has(remembered) ? remembered : typeof raw.item_id === "string" && byId.has(raw.item_id) ? raw.item_id : null
    const item = itemId ? byId.get(itemId) : undefined
    if (!item) itemId = null
    const unit = item ? item.unit : normaliseUnit(typeof raw.unit === "string" ? raw.unit : "")
    const quantity = num(raw.quantity)
    lines.push({
      billText,
      name: item ? item.name : name,
      readName: name,
      quantity: quantity && quantity > 0 ? quantity : 1,
      unit,
      price: num(raw.price),
      itemId,
      sure: Boolean(remembered && item) || (raw.confidence === "high" && Boolean(quantity)),
    })
  }

  const date = typeof reply.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(reply.date) ? reply.date : null
  const { data: left } = await supabase.rpc("bill_scans_left", { p_home_id: homeId })
  return NextResponse.json({
    shop: typeof reply.shop === "string" ? reply.shop.slice(0, 80) : null,
    date,
    total: num(reply.total),
    lines,
    scansLeft: typeof left === "number" ? left : null,
  })
}
