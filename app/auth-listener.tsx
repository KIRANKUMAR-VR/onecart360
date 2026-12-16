'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

/**
 * Client-side auth side effects for the home page. Renders nothing.
 *
 * - Password-recovery links that land on "/" with a #type=recovery hash are
 *   forwarded to /auth/reset-password (the server can't see URL hashes).
 * - When the browser's auth state stops matching what the server rendered
 *   (sign-in / sign-out, including in another tab), refresh so the server
 *   re-renders the right view (landing page vs dashboard).
 */
export function AuthListener({ serverSignedIn }: { serverSignedIn: boolean }) {
  const router = useRouter()

  useEffect(() => {
    // Check for recovery hash BEFORE setting up any auth listeners, so the
    // hash is preserved for the reset-password page to process.
    const hashParams = new URLSearchParams(window.location.hash.slice(1))
    if (hashParams.get('type') === 'recovery') {
      window.location.replace(`/auth/reset-password${window.location.hash}`)
      return
    }

    // A sign-in link that landed here with ?code= (e.g. an email confirmation
    // sent to the site address): let the server finish it.
    const code = new URLSearchParams(window.location.search).get('code')
    if (code) {
      window.location.replace(`/auth/callback?code=${encodeURIComponent(code)}&next=/`)
      return
    }

    const supabase = createClient()
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') {
        window.location.replace(`/auth/reset-password${window.location.hash}`)
        return
      }
      const clientSignedIn = Boolean(session?.user)
      if (clientSignedIn !== serverSignedIn) {
        router.refresh()
      }
    })

    return () => subscription.unsubscribe()
  }, [router, serverSignedIn])

  return null
}
