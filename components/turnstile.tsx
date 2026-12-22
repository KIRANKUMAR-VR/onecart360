"use client"

import { useCallback, useEffect, useRef, useState } from "react"

// Cloudflare Turnstile: a free, mostly invisible check that a person (not a bot)
// is signing in. It only switches on when NEXT_PUBLIC_TURNSTILE_SITE_KEY is set,
// so the app works the same as before until the key is added in Vercel.
// Supabase checks the token when "Enable CAPTCHA protection" is on in
// Authentication > Attack Protection (with the Turnstile secret key there).

const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? ""
const SCRIPT_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"

type TurnstileApi = {
  render: (el: HTMLElement, opts: Record<string, unknown>) => string
  reset: (id?: string) => void
  remove: (id: string) => void
}

declare global {
  interface Window {
    turnstile?: TurnstileApi
  }
}

let scriptPromise: Promise<TurnstileApi> | null = null

function loadScript(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile)
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve, reject) => {
      const s = document.createElement("script")
      s.src = SCRIPT_SRC
      s.async = true
      s.defer = true
      s.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error("Turnstile not available")))
      s.onerror = () => {
        scriptPromise = null
        reject(new Error("Could not load the security check"))
      }
      document.head.appendChild(s)
    })
  }
  return scriptPromise
}

export const captchaEnabled = SITE_KEY.length > 0

/**
 * The security check for login, sign-up and password reset.
 * `token` is null until the check passes; call `reset()` after every attempt
 * (each token works once).
 */
export function useCaptcha() {
  const [token, setToken] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  const holder = useRef<HTMLDivElement>(null)
  const widgetId = useRef<string | null>(null)

  useEffect(() => {
    if (!captchaEnabled || !holder.current) return
    let cancelled = false
    loadScript()
      .then((api) => {
        if (cancelled || !holder.current || widgetId.current) return
        widgetId.current = api.render(holder.current, {
          sitekey: SITE_KEY,
          appearance: "interaction-only",
          theme: "light",
          callback: (t: string) => {
            setToken(t)
            setFailed(false)
          },
          "expired-callback": () => setToken(null),
          "error-callback": () => {
            setToken(null)
            setFailed(true)
          },
        })
      })
      .catch(() => {
        if (!cancelled) setFailed(true)
      })
    return () => {
      cancelled = true
      if (widgetId.current && window.turnstile) {
        try {
          window.turnstile.remove(widgetId.current)
        } catch {
          // already gone
        }
      }
      widgetId.current = null
    }
  }, [])

  const reset = useCallback(() => {
    setToken(null)
    if (widgetId.current && window.turnstile) {
      try {
        window.turnstile.reset(widgetId.current)
      } catch {
        // ignore
      }
    }
  }, [])

  /** Ready to submit: no check needed, or the check has passed. */
  const ready = !captchaEnabled || token !== null

  const widget = captchaEnabled ? (
    <div className="flex flex-col items-center gap-1">
      <div ref={holder} />
      {failed && (
        <p className="text-center text-xs text-destructive">
          The security check could not load. Check your connection and refresh the page.
        </p>
      )}
    </div>
  ) : null

  return { token: token ?? undefined, ready, reset, widget }
}

/** Shown when someone presses the button before the check has finished. */
export const CAPTCHA_WAIT_MESSAGE = "Please wait a moment for the security check, then try again."
