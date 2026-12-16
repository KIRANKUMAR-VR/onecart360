import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

// A phone can keep an old sign-in (expired, signed out elsewhere, or replaced on
// another tab). Supabase then answers "Invalid Refresh Token". Treat it as signed
// out and clear the old sign-in cookies so the error doesn't repeat on every page.
const STALE_SESSION_CODES = new Set([
  'refresh_token_not_found',
  'refresh_token_already_used',
  'session_not_found',
  'session_expired',
])

function isStaleSession(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const e = error as { code?: string; message?: string }
  return (
    (typeof e.code === 'string' && STALE_SESSION_CODES.has(e.code)) ||
    (typeof e.message === 'string' && /refresh token/i.test(e.message))
  )
}

const isAuthCookie = (name: string) => name.startsWith('sb-') && name.includes('-auth-token')

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({
    request,
  })

  // Get Supabase credentials from environment variables
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

  // Check if required environment variables are set
  if (!supabaseUrl || !supabaseAnonKey) {
    console.error('[v0] Missing Supabase environment variables:', {
      url: supabaseUrl ? 'set' : 'missing',
      anonKey: supabaseAnonKey ? 'set' : 'missing',
    })
    // Return the response without auth for public routes
    return supabaseResponse
  }

  // With Fluid compute, don't put this client in a global environment
  // variable. Always create a new one on each request.
  const supabase = createServerClient(
    supabaseUrl,
    supabaseAnonKey,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value),
          )
          supabaseResponse = NextResponse.next({
            request,
          })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options),
          )
        },
      },
    },
  )

  const pathname = request.nextUrl.pathname

  // Skip getUser() for the auth callback route.
  // The proxy's getUser() internally tries to exchange any ?code= param it
  // finds, which silently consumes the one-time PKCE code before the
  // /auth/callback Route Handler can call exchangeCodeForSession(). This
  // causes an "invalid_token" error every time a password reset link is clicked.
  //
  // Also skip for any URL with a ?code= param to be extra safe.
  const hasCodeParam = request.nextUrl.searchParams.has('code')
  if (pathname === '/auth/callback' || pathname === '/auth/callback/' || hasCodeParam) {
    return supabaseResponse
  }

  // Do not run code between createServerClient and
  // supabase.auth.getUser(). A simple mistake could make it very hard to debug
  // issues with users being randomly logged out.

  // IMPORTANT: If you remove getUser() and you use server-side rendering
  // with the Supabase client, your users may be randomly logged out.
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()

  if (!user && isStaleSession(authError)) {
    for (const { name } of request.cookies.getAll()) {
      if (!isAuthCookie(name)) continue
      request.cookies.delete(name)
      supabaseResponse.cookies.set(name, '', { path: '/', maxAge: 0 })
    }
  }

  // Only redirect (not API routes — they handle their own 401)
  const isApiRoute = pathname.startsWith('/api/')
  const isAuthRoute = pathname.startsWith('/auth/')
  const isPublicRoute =
    pathname === '/' ||
    pathname.startsWith('/landing') ||
    pathname === '/privacy-policy' ||
    pathname === '/terms-and-conditions'
  const protectedPaths = ['/items', '/dashboard', '/family', '/homes', '/admin', '/profile', '/cart', '/activity', '/purchases', '/store', '/stores', '/orders']
  const isProtectedPath = protectedPaths.some(path =>
    pathname === path || pathname.startsWith(path + '/')
  )

  // Redirect to login only for protected paths without auth
  if (!isApiRoute && !isAuthRoute && !isPublicRoute && isProtectedPath && !user) {
    const url = request.nextUrl.clone()
    url.pathname = '/auth/login'
    // Come back to the page they were opening after logging in.
    url.search = ''
    url.searchParams.set('next', pathname + request.nextUrl.search)
    return withCookies(NextResponse.redirect(url), supabaseResponse)
  }

  // If a recovery session lands on / (Supabase default redirect when no redirectTo
  // is set), send the user straight to the reset-password page.
  // Note: the server cannot read hash fragments, so this handles the ?code= PKCE flow.
  // Hash-fragment recovery (#type=recovery) is handled client-side in page.tsx.
  if (pathname === '/' && user) {
    const typeParam = request.nextUrl.searchParams.get('type')
    if (typeParam === 'recovery') {
      const url = request.nextUrl.clone()
      url.pathname = '/auth/reset-password'
      url.searchParams.delete('type')
      return withCookies(NextResponse.redirect(url), supabaseResponse)
    }
  }

  // IMPORTANT: You *must* return the supabaseResponse object as it is.
  // If you're creating a new response object with NextResponse.next() make sure to:
  // 1. Pass the request in it, like so:
  //    const myNewResponse = NextResponse.next({ request })
  // 2. Copy over the cookies, like so:
  //    myNewResponse.cookies.setAll(supabaseResponse.cookies.getAll())
  // 3. Change the myNewResponse object to fit your needs, but avoid changing
  //    the cookies!
  // 4. Finally:
  //    return myNewResponse
  // If this is not done, you may be causing the browser and server to go out
  // of sync and terminate the user's session prematurely!

  return supabaseResponse
}

/** Keep any sign-in cookie changes (refreshed or cleared) when redirecting. */
function withCookies(target: NextResponse, source: NextResponse): NextResponse {
  for (const cookie of source.cookies.getAll()) target.cookies.set(cookie)
  return target
}
