import { NextResponse, type NextRequest } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { mailConfigured, sendMail } from "@/lib/mailer"

// Creates a fresh invite link for a family member and emails it to them.
// create_invite runs on the caller's own session, so only the home owner can
// invite, and only to the email they registered for that member.

const SITE = "https://www.onecart360.com"

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!)

export async function POST(request: NextRequest) {
  let memberId = ""
  try {
    const body = (await request.json()) as { memberId?: unknown }
    memberId = typeof body.memberId === "string" ? body.memberId : ""
  } catch {
    return NextResponse.json({ error: "Bad request" }, { status: 400 })
  }
  if (!/^[0-9a-f-]{36}$/i.test(memberId)) return NextResponse.json({ error: "Bad request" }, { status: 400 })

  const supabase = await createClient()
  const { data: auth } = await supabase.auth.getUser()
  if (!auth.user) return NextResponse.json({ error: "Sign in" }, { status: 401 })

  // Limit how often one member can be invited, so a mailbox can't be flooded.
  const admin = createAdminClient()
  const { count } = await admin
    .from("home_invites")
    .select("id", { count: "exact", head: true })
    .eq("member_id", memberId)
    .gte("created_at", new Date(Date.now() - 60 * 60 * 1000).toISOString())
  const { data: perHour } = await admin.rpc("setting_int", { p_key: "invite_emails_per_hour", p_default: 5, p_min: 1, p_max: 50 })
  if ((count ?? 0) >= (typeof perHour === "number" ? perHour : 5)) {
    return NextResponse.json({ error: "Too many invites for this member. Try again in an hour." }, { status: 429 })
  }

  const { data: token, error } = await supabase.rpc("create_invite", { p_member_id: memberId })
  if (error || typeof token !== "string") {
    return NextResponse.json({ error: error?.message ?? "Could not create the invite" }, { status: 400 })
  }
  const url = `${SITE}/invite/${token}`

  const { data: member } = await supabase
    .from("home_members")
    .select("name, email, homes(name)")
    .eq("id", memberId)
    .single()
  const { data: me } = await supabase.from("profiles").select("full_name").eq("id", auth.user.id).maybeSingle()

  let emailed = false
  let emailError: string | null = null
  const to = member?.email?.trim()
  if (to && mailConfigured()) {
    const homeRel = member?.homes as unknown as { name?: string } | { name?: string }[] | null
    const homeName = (Array.isArray(homeRel) ? homeRel[0]?.name : homeRel?.name) ?? "our home"
    const inviter = me?.full_name?.trim() || "Your family"
    try {
      await sendMail({
        to,
        subject: `${inviter} invited you to ${homeName} on OneCart360`,
        text: invitationText(member?.name ?? "", inviter, homeName, to, url),
        html: invitationHtml(member?.name ?? "", inviter, homeName, to, url),
      })
      emailed = true
    } catch (err) {
      console.error("invite email failed", err)
      emailError = "The invite email could not be sent. Share the link instead."
    }
  }

  return NextResponse.json({ url, emailed, emailError })
}

function invitationText(name: string, inviter: string, home: string, email: string, url: string) {
  return [
    `Hi ${name || "there"},`,
    "",
    `${inviter} has added you to "${home}" on OneCart360, so your family can keep one shared list of everything at home and know what is running low.`,
    "",
    `Join here: ${url}`,
    "",
    `Sign in or sign up with ${email}. The link works for 7 days.`,
    "",
    "If you weren't expecting this, you can ignore this email.",
    "",
    "OneCart360 · onecart360.com",
  ].join("\n")
}

function invitationHtml(name: string, inviter: string, home: string, email: string, url: string) {
  const p = "margin:0 0 12px 0;font-size:15px;line-height:1.6;color:#333333;"
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light"><title>You're invited to OneCart360</title></head>
<body style="margin:0;padding:0;background:#f4f6f3;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f4f6f3;"><tr><td align="center" style="padding:32px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:520px;">
<tr><td align="center" style="padding:0 0 20px 0;"><a href="${SITE}" style="text-decoration:none;"><img src="${SITE}/icon-192.png" width="48" height="48" alt="OneCart360" style="display:block;border:0;border-radius:12px;"></a>
<div style="font-family:Arial,Helvetica,sans-serif;font-size:18px;font-weight:bold;color:#1a1a1a;padding-top:8px;">OneCart360</div></td></tr>
<tr><td style="background:#ffffff;border-radius:16px;padding:32px 28px;font-family:Arial,Helvetica,sans-serif;color:#1a1a1a;">
<h1 style="margin:0 0 16px 0;font-size:22px;line-height:1.3;color:#1a1a1a;">Join ${esc(home)} on OneCart360</h1>
<p style="${p}">Hi ${esc(name || "there")},</p>
<p style="${p}"><strong>${esc(inviter)}</strong> has added you to <strong>${esc(home)}</strong>. OneCart360 keeps one shared list of everything at home, so the whole family knows what is running low and what to buy.</p>
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:24px 0;"><tr><td align="center" style="border-radius:10px;background:#278733;">
<a href="${url}" style="display:inline-block;padding:14px 28px;font-family:Arial,Helvetica,sans-serif;font-size:16px;font-weight:bold;color:#ffffff;text-decoration:none;border-radius:10px;">Join the home</a></td></tr></table>
<p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;color:#555555;">Sign in or sign up with <strong>${esc(email)}</strong>. The link works for 7 days.</p>
<p style="margin:0;font-size:13px;line-height:1.6;color:#777777;word-break:break-all;">If the button doesn't work, open this link: <a href="${url}" style="color:#278733;">${url}</a></p>
</td></tr>
<tr><td align="center" style="padding:20px 8px 0 8px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.6;color:#888888;">If you weren't expecting this, you can ignore this email.<br>OneCart360 · <a href="${SITE}" style="color:#888888;">onecart360.com</a></td></tr>
</table></td></tr></table></body></html>`
}
