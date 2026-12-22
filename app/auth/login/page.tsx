'use client'

import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { safeNextPath } from '@/lib/safe-next'
import { useEffect, useState, useRef } from 'react'
import Image from 'next/image'
import { Eye, EyeOff, Mail, XCircle } from 'lucide-react'
import { cn } from '@/lib/utils'
import { friendlyError } from "@/lib/offline"
import { useCaptcha, CAPTCHA_WAIT_MESSAGE } from "@/components/turnstile"

const CONFIRM_EMAIL_MESSAGE = 'Almost there! Please confirm your email first. Tap the link we sent to your inbox (check spam too), then log in.'

export default function Page() {
  const captcha = useCaptcha()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [isLoading, setIsLoading] = useState(false)
  const router = useRouter()

  const passwordRef = useRef<HTMLInputElement>(null)

  // Arrived from the email confirmation link, and/or with an invite to return to.
  const [confirmed, setConfirmed] = useState(false)
  const [deleted, setDeleted] = useState(false)
  const [signUpHref, setSignUpHref] = useState('/auth/sign-up')
  const [isStore, setIsStore] = useState(false)
  const [isCartScan, setIsCartScan] = useState(false)
  useEffect(() => {
    const q = new URLSearchParams(window.location.search)
    setConfirmed(q.get('confirmed') === '1')
    setDeleted(q.get('deleted') === '1')
    const n = safeNextPath('')
    if (n) setSignUpHref(`/auth/sign-up?next=${encodeURIComponent(n)}`)
    setIsStore(n === '/store' || n.startsWith('/store/') || n.startsWith('/store?'))
    setIsCartScan(n.startsWith('/store/scan'))
  }, [])

  const validateEmail = (value: string) =>
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)

  const validateFields = () => {
    const errors: Record<string, string> = {}
    const id = email.trim()
    if (!id) errors.email = 'Enter your email or mobile number'
    else if (id.includes('@')) {
      if (!validateEmail(id)) errors.email = 'Enter a valid email address'
    } else if (id.replace(/\D/g, '').length < 10) {
      errors.email = 'Enter a valid email or 10-digit mobile number'
    }
    if (!password) errors.password = 'Password is required'
    return errors
  }

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)

    const errors = validateFields()
    setFieldErrors(errors)
    if (Object.keys(errors).length > 0) return

    if (!captcha.ready) {
      setError(CAPTCHA_WAIT_MESSAGE)
      return
    }
    const captchaToken = captcha.token

    const supabase = createClient()
    setIsLoading(true)

    try {
      const id = email.trim()
      if (!id.includes('@')) {
        // Mobile number: the server finds the account and signs in.
        const res = await fetch('/api/auth/mobile-login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mobile: id, password, captchaToken }),
        })
        const body = (await res.json().catch(() => ({}))) as { error?: string }
        if (!res.ok) {
          setError(body.error ?? 'Could not sign in. Please try again.')
          return
        }
        // Full page load so the app picks up the new session.
        window.location.assign(safeNextPath('/'))
        return
      }
      const { error } = await supabase.auth.signInWithPassword({ email: id, password, options: { captchaToken } })
      if (error) {
        if (error.message.toLowerCase().includes('captcha')) {
          setError('The security check failed. Please try again.')
        } else if (
          error.message.toLowerCase().includes('invalid') ||
          error.message.toLowerCase().includes('credentials')
        ) {
          setError('Invalid email or password. Please try again.')
        } else if (error.message.toLowerCase().includes('not confirmed')) {
          setError(CONFIRM_EMAIL_MESSAGE)
        } else {
          throw error
        }
        return
      }
      router.push(safeNextPath('/'))
    } catch (err: unknown) {
      const message = friendlyError(err, 'An error occurred')
      setError(message)
    } finally {
      setIsLoading(false)
      captcha.reset()
    }
  }

  return (
    <div className="flex min-h-svh w-full items-center justify-center bg-background p-4 md:p-10">
      <div className="w-full max-w-sm">
        <div className="flex flex-col gap-6">

          {/* Branding */}
          <Link
            href="/"
            className="flex flex-col items-center gap-2 cursor-pointer hover:opacity-80 transition-opacity"
          >
            <Image src="/icon-512.png" alt="OneCart360" width={56} height={56} className="h-14 w-14 rounded-xl" />
            <h1 className="text-2xl font-bold text-foreground">OneCart360</h1>
            <p className="text-xs text-muted-foreground">All Your Essentials. One Place.</p>
          </Link>

          {/* Card */}
          <div className="rounded-2xl border border-border bg-card shadow-sm p-6">
            <div className="mb-5">
              {isStore && (
                <span className="mb-3 inline-flex items-center rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-900">
                  Store account
                </span>
              )}
              <h2 className="text-xl font-bold text-foreground">{isStore ? 'Store login' : 'Welcome Back'}</h2>
              <p className="text-sm text-muted-foreground mt-1">
                {isCartScan
                  ? "A customer is sharing their cart. Log in to your store, or create a free store account, to see it."
                  : isStore ? 'Log in to your store dashboard' : 'Log in to see everything at home with your family'}
              </p>
            </div>

            <form onSubmit={handleLogin} noValidate>
              <div className="flex flex-col gap-4">

                {/* Email */}
                <div className="grid gap-1.5">
                  <Label htmlFor="email">
                    Email or mobile number <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    id="email"
                    type="text"
                    inputMode="email"
                    placeholder="you@example.com or 98765 43210"
                    autoComplete="username"
                    autoFocus
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value)
                      if (fieldErrors.email) setFieldErrors((p) => ({ ...p, email: '' }))
                      if (error) setError(null)
                    }}
                    onKeyDown={(e) => e.key === 'Enter' && passwordRef.current?.focus()}
                    className={cn(
                      fieldErrors.email && 'border-destructive focus-visible:ring-destructive/30'
                    )}
                  />
                  {fieldErrors.email && (
                    <p className="text-xs text-destructive flex items-center gap-1">
                      <XCircle className="h-3 w-3" /> {fieldErrors.email}
                    </p>
                  )}
                </div>

                {/* Password */}
                <div className="grid gap-1.5">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="password">
                      Password <span className="text-destructive">*</span>
                    </Label>
                    <Link
                      href="/auth/forgot-password"
                      className="text-xs text-primary underline underline-offset-2 hover:opacity-80"
                    >
                      Forgot password?
                    </Link>
                  </div>
                  <div className="relative">
                    <Input
                      id="password"
                      ref={passwordRef}
                      type={showPassword ? 'text' : 'password'}
                      placeholder="Enter your password"
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value)
                        if (fieldErrors.password) setFieldErrors((p) => ({ ...p, password: '' }))
                        if (error) setError(null)
                      }}
                      className={cn(
                        'pr-10',
                        fieldErrors.password && 'border-destructive focus-visible:ring-destructive/30'
                      )}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                  {fieldErrors.password && (
                    <p className="text-xs text-destructive flex items-center gap-1">
                      <XCircle className="h-3 w-3" /> {fieldErrors.password}
                    </p>
                  )}
                </div>

                {deleted && !error && (
                  <div className="rounded-lg bg-muted border border-border px-3 py-2">
                    <p className="text-sm text-muted-foreground">Your account will be removed in 30 days. Changed your mind? Log in to restore it.</p>
                  </div>
                )}

                {confirmed && !error && (
                  <div className="rounded-lg bg-primary/10 border border-primary/20 px-3 py-2">
                    <p className="text-sm text-primary">Your email is confirmed. Log in to continue.</p>
                  </div>
                )}

                {/* Global error */}
                {error && error === CONFIRM_EMAIL_MESSAGE && (
                  // Not a mistake by the person, just a step left: a calm reminder, not an error.
                  <div className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2.5 dark:bg-amber-950/30 dark:border-amber-900">
                    <p className="text-sm text-amber-900 dark:text-amber-200 flex items-start gap-2">
                      <Mail className="h-4 w-4 shrink-0 mt-0.5" /> {error}
                    </p>
                  </div>
                )}
                {error && error !== CONFIRM_EMAIL_MESSAGE && (
                  <div className="rounded-lg bg-destructive/10 border border-destructive/20 px-3 py-2">
                    <p className="text-sm text-destructive flex items-center gap-2">
                      <XCircle className="h-4 w-4 shrink-0" /> {error}
                    </p>
                  </div>
                )}

                {captcha.widget}

                {/* Submit */}
                <Button
                  type="submit"
                  className="w-full h-11 text-base font-semibold mt-1"
                  disabled={isLoading}
                >
                  {isLoading ? (
                    <span className="flex items-center gap-2">
                      <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none">
                        <circle
                          className="opacity-25"
                          cx="12"
                          cy="12"
                          r="10"
                          stroke="currentColor"
                          strokeWidth="4"
                        />
                        <path
                          className="opacity-75"
                          fill="currentColor"
                          d="M4 12a8 8 0 018-8v8z"
                        />
                      </svg>
                      Logging In...
                    </span>
                  ) : (
                    'Log In'
                  )}
                </Button>

              </div>
            </form>

            <p className="mt-5 text-center text-sm text-muted-foreground">
              {isStore ? 'New store?' : <>Don&apos;t have an account?</>}{' '}
              <Link
                href={signUpHref}
                className="text-primary font-medium underline underline-offset-4 hover:opacity-80"
              >
                {isStore ? 'Create a store account' : 'Sign Up'}
              </Link>
            </p>
          </div>

        </div>
      </div>
    </div>
  )
}
