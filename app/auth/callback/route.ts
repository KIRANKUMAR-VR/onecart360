import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

/**
 * /auth/callback — handles all Supabase email redirect flows (PKCE).
 *
 * Supabase appends ?code=XXX to whatever redirectTo URL we specify.
 * For password reset we set redirectTo to:
 *   https://onecart360.com/auth/callback?next=/auth/reset-password
 *
 * So this route receives:
 *   ?code=XXX&next=/auth/reset-password
 *
 * We exchange the code server-side (sets session cookies), then redirect
 * to the `next` param. The reset-password page reads the session from
 * the cookie and shows the new-password form.
 *
 * For token_hash flows (OTP email templates) we forward to reset-password
 * for client-side verifyOtp().
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl
  const code      = searchParams.get('code')
  const tokenHash = searchParams.get('token_hash')
  const type      = searchParams.get('type')
  const rawNext   = searchParams.get('next') ?? '/'
  // Only paths on this site.
  const next      = rawNext.startsWith('/') && !rawNext.startsWith('//') ? rawNext : '/'
  const loginAfterConfirm = `${origin}/auth/login?confirmed=1${next !== '/' ? `&next=${encodeURIComponent(next)}` : ''}`

  // ── token_hash / OTP flow ─────────────────────────────────────────────────
  if (tokenHash) {
    const url = new URL(`${origin}/auth/reset-password`)
    url.searchParams.set('token_hash', tokenHash)
    url.searchParams.set('type', type ?? 'recovery')
    return NextResponse.redirect(url.toString())
  }

  // ── PKCE code flow ────────────────────────────────────────────────────────
  if (code) {
    const supabase = await createClient()
    const { error } = await supabase.auth.exchangeCodeForSession(code)

    if (error) {
      if (next === '/auth/reset-password') {
        // Reset link expired or already used — the reset page explains this.
        return NextResponse.redirect(`${origin}/auth/reset-password?error=invalid_token`)
      }
      // Sign-up confirmation opened in a different browser or app than the one
      // used to sign up: the email is confirmed, but the session can't be
      // created here. Ask them to log in, keeping where they were going.
      return NextResponse.redirect(loginAfterConfirm)
    }

    // Redirect to wherever `next` says — for password reset this is
    // /auth/reset-password, which reads the session cookie we just set.
    return NextResponse.redirect(`${origin}${next}`)
  }

  // ── Expired / already-used link (Supabase adds ?error=...) ────────────────
  if (searchParams.get('error') || searchParams.get('error_code')) {
    if (next === '/auth/reset-password') {
      return NextResponse.redirect(`${origin}/auth/reset-password?error=invalid_token`)
    }
    return NextResponse.redirect(`${origin}/auth/error`)
  }

  if (next !== '/auth/reset-password') {
    return NextResponse.redirect(loginAfterConfirm)
  }

  // ── Implicit flow (#access_token=...&type=recovery) ───────────────────────
  // The server never sees the #fragment. For password reset, forward to the
  // reset page; browsers carry the fragment across a redirect whose Location
  // has none, so the reset page receives the tokens and creates the session.
  if (next === '/auth/reset-password') {
    return NextResponse.redirect(`${origin}/auth/reset-password`)
  }

  return NextResponse.redirect(`${origin}/auth/login`)
}
