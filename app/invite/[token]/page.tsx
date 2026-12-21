"use client"

import { use, useEffect, useState } from "react"
import Image from "next/image"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useHome } from "@/contexts/home-context"
import { createClient } from "@/lib/supabase/client"
import { Button } from "@/components/ui/button"
import { clearPendingInvite, savePendingInvite } from "@/lib/pending-invite"
import { friendlyError } from "@/lib/offline"

interface InviteInfo {
  home_name: string
  member_name: string
  valid: boolean
}

export default function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params)
  const router = useRouter()
  const { userId, isLoading, reloadHomes, selectHome } = useHome()
  const [info, setInfo] = useState<InviteInfo | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [joining, setJoining] = useState(false)
  const next = encodeURIComponent(`/invite/${token}`)

  // Signed out: remember this invite so sign-up and login bring them back here.
  useEffect(() => {
    if (isLoading) return
    if (userId) clearPendingInvite()
    else savePendingInvite(token)
  }, [isLoading, userId, token])

  useEffect(() => {
    if (!userId) return
    const supabase = createClient()
    supabase.rpc("get_invite", { p_token: token }).then(({ data, error }) => {
      if (error) setError(friendlyError(error, error.message))
      else if (!data) setError("This invite link is not valid.")
      else setInfo(data as InviteInfo)
    })
  }, [userId, token])

  const join = async () => {
    try {
      setJoining(true)
      setError(null)
      const supabase = createClient()
      const { data, error } = await supabase.rpc("accept_invite", { p_token: token })
      if (error) throw error
      await reloadHomes()
      selectHome(data as string)
      router.push("/")
    } catch (err) {
      const m = friendlyError(err, "")
      setError(m || "Could not join this home")
    } finally {
      setJoining(false)
    }
  }

  return (
    <main className="min-h-screen flex items-center justify-center px-4">
      <div className="max-w-sm w-full text-center flex flex-col items-center gap-4">
        <Image src="/icon-512.png" alt="OneCart360" width={64} height={64} className="h-16 w-16 rounded-xl" />

        {isLoading ? (
          <p className="text-sm text-muted-foreground">Loading...</p>
        ) : !userId ? (
          <>
            <h1 className="text-2xl font-bold">You&apos;re invited to a home</h1>
            <p className="text-sm text-muted-foreground">
              Log in or sign up with the email or mobile number your family registered for you, then you&apos;ll join their home.
            </p>
            <Button asChild className="w-full">
              <Link href={`/auth/login?next=${next}`}>Log in</Link>
            </Button>
            <Button asChild variant="outline" className="w-full">
              <Link href={`/auth/sign-up?next=${next}`}>Sign up</Link>
            </Button>
            <p className="text-xs text-muted-foreground">
              New here? Sign up, confirm your email, then log in — you&apos;ll come straight back here to join.
            </p>
          </>
        ) : info ? (
          <>
            <h1 className="text-2xl font-bold">Join &ldquo;{info.home_name}&rdquo;</h1>
            {info.valid ? (
              <>
                <p className="text-sm text-muted-foreground">
                  You&apos;ll see the home&apos;s stock and cart, and can update them with your family.
                </p>
                <Button className="w-full" onClick={join} disabled={joining}>
                  {joining ? "Joining..." : "Join this home"}
                </Button>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">
                This invite has expired or was already used. Ask the home owner to share a new link.
              </p>
            )}
          </>
        ) : !error ? (
          <p className="text-sm text-muted-foreground">Checking your invite...</p>
        ) : null}

        {error && <p className="text-sm text-destructive">{error}</p>}
      </div>
    </main>
  )
}
