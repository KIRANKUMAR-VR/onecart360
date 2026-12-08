import type { Metadata } from 'next'
import { createClient } from '@/lib/supabase/server'
import { LandingPage } from '@/components/landing-page'
import Dashboard from './dashboard'
import { AuthListener } from './auth-listener'

// Auth depends on request cookies, so this page is rendered per request.
export const dynamic = 'force-dynamic'

// onecart360.in serves the same site; point search engines at the .com page.
export const metadata: Metadata = {
  alternates: { canonical: '/' },
}

/**
 * Home page — rendered on the server so crawlers and no-JS visitors get the
 * full landing page HTML instead of a client-side "Loading..." spinner.
 *
 * Signed-in users get the dashboard; everyone else gets the landing page.
 * Client-only concerns (password-recovery hash links, reacting to sign-in /
 * sign-out in other tabs) live in <AuthListener />.
 */
export default async function HomePage() {
  let isSignedIn = false

  try {
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()
    isSignedIn = Boolean(user)
  } catch (error) {
    // Missing env vars or a Supabase outage should never blank the public
    // landing page — fall back to the signed-out view.
    console.error('[home] Failed to resolve Supabase user:', error)
  }

  return (
    <>
      <AuthListener serverSignedIn={isSignedIn} />
      {isSignedIn ? <Dashboard /> : <LandingPage />}
    </>
  )
}
