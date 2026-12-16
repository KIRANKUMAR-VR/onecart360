import { NextResponse, type NextRequest } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"

const INVALID = "Invalid mobile number or password. Please try again."

/**
 * Sign in with mobile number + password.
 * The account's email is looked up on the server and never sent to the browser;
 * the session cookies are set exactly as for an email login.
 */
export async function POST(request: NextRequest) {
  let mobile = ""
  let password = ""
  let captchaToken: string | undefined
  try {
    const body = (await request.json()) as { mobile?: unknown; password?: unknown; captchaToken?: unknown }
    mobile = typeof body.mobile === "string" ? body.mobile : ""
    password = typeof body.password === "string" ? body.password : ""
    captchaToken = typeof body.captchaToken === "string" ? body.captchaToken : undefined
  } catch {
    return NextResponse.json({ error: "Bad request" }, { status: 400 })
  }

  const digits = mobile.replace(/\D/g, "")
  if (digits.length < 10 || !password) {
    return NextResponse.json({ error: "Enter your 10-digit mobile number and password." }, { status: 400 })
  }

  let email: string | null = null
  try {
    const admin = createAdminClient()
    const { data, error } = await admin.rpc("email_for_mobile", { p_mobile: mobile })
    if (error) throw error
    email = typeof data === "string" ? data : null
  } catch {
    return NextResponse.json({ error: "Could not sign in right now. Please try again." }, { status: 500 })
  }
  if (!email) {
    return NextResponse.json({ error: INVALID }, { status: 401 })
  }

  const supabase = await createClient()
  const { error } = await supabase.auth.signInWithPassword({ email, password, options: { captchaToken } })
  if (error) {
    const m = error.message.toLowerCase()
    if (m.includes("not confirmed")) {
      return NextResponse.json(
        { error: "Please confirm your email first — check the inbox of the email you signed up with." },
        { status: 401 },
      )
    }
    if (m.includes("captcha")) {
      return NextResponse.json({ error: "The security check failed. Please try again." }, { status: 400 })
    }
    if (m.includes("rate") || m.includes("too many")) {
      return NextResponse.json({ error: "Too many attempts. Please wait a few minutes and try again." }, { status: 429 })
    }
    return NextResponse.json({ error: INVALID }, { status: 401 })
  }
  return NextResponse.json({ ok: true })
}
