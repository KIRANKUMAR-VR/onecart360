import { createBrowserClient } from '@supabase/ssr'

export function createClient() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

  if (!supabaseUrl || !supabaseAnonKey) {
    console.error('[v0] Missing Supabase environment variables:', {
      url: supabaseUrl ? 'set' : 'missing',
      anonKey: supabaseAnonKey ? 'set' : 'missing',
    })
    throw new Error('Missing Supabase credentials')
  }

  // detectSessionInUrl is off: sign-in links are handled on purpose elsewhere
  // (/auth/callback exchanges ?code= on the server; the reset page reads the
  // #access_token itself). Left on, this shared client also tried to read a
  // password-reset link, rejected its format and signed the page out, so the
  // reset page reported a valid link as "expired".
  return createBrowserClient(supabaseUrl, supabaseAnonKey, {
    auth: { detectSessionInUrl: false },
  })
}

/**
 * Browser client configured for the IMPLICIT auth flow.
 *
 * Use this ONLY for sending password-reset emails.
 *
 * WHY: The default PKCE client makes resetPasswordForEmail() generate a
 * `pkce_`-prefixed token AND store a secret code-verifier in the browser that
 * requested it. verifyOtp() then needs that verifier to succeed — which means
 * the reset link only works on the exact same browser/device that requested it.
 * Password-reset emails are almost always opened on a different device, so the
 * verifier is missing and the link fails ("invalid/expired").
 *
 * The implicit flow generates a plain recovery token (no `pkce_` prefix) that
 * verifyOtp() can confirm on ANY device with no stored verifier, while staying
 * scanner-safe because verification still happens in client-side JavaScript.
 */
export function createImplicitClient() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

  if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error('Missing Supabase credentials')
  }

  // isSingleton: false is REQUIRED. @supabase/ssr caches one browser client
  // per page by default, so without it this call silently returns the PKCE
  // singleton already created by ItemsProvider/AuthListener and the reset
  // email is sent with a device-bound PKCE link anyway. Storage (cookies) is
  // still shared, so the session it creates is visible to createClient().
  return createBrowserClient(supabaseUrl, supabaseAnonKey, {
    isSingleton: false,
    // Only sends the reset email; it never reads sign-in links itself.
    auth: { flowType: 'implicit', detectSessionInUrl: false },
  })
}
