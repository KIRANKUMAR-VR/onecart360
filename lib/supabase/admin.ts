import { createClient } from "@supabase/supabase-js"

/**
 * Server-only client with the service role key. Never import this from a
 * client component: it bypasses row level security.
 */
export function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) throw new Error("Server is missing Supabase admin credentials")
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
}
