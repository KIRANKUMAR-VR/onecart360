"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import { CheckCircle2, Loader2, QrCode, RefreshCw } from "lucide-react"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { createClient } from "@/lib/supabase/client"
import { friendlyError } from "@/lib/offline"
import { qrModules, qrPath } from "@/lib/qr"

type Share = { id: string; token: string; code: string; expires_at: string }
type State = { state: "waiting" | "used" | "expired"; store_name: string | null; order_id: string | null }

/** The link a shop's phone camera opens: the store app's scan page with the code filled in. */
export function cartScanUrl(token: string): string {
  return `${window.location.origin}/store/scan?c=${token}`
}

/**
 * In the shop: shows a QR code (and a 6-digit backup code) for the home's cart. The shop
 * scans it in the store app and the cart opens there as an order. Works once, for 15 minutes.
 */
export function CartQrButton({ homeId }: { homeId: string }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex w-full items-center gap-3 rounded-xl border border-border bg-card p-3 text-left transition-colors hover:bg-muted"
      >
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <QrCode className="h-5 w-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold">At the shop? Show cart QR</span>
          <span className="block text-xs text-muted-foreground">The shop scans it and your whole cart opens in their app.</span>
        </span>
      </button>
      {open && <CartQrDialog homeId={homeId} onClose={() => setOpen(false)} />}
    </>
  )
}

function CartQrDialog({ homeId, onClose }: { homeId: string; onClose: () => void }) {
  const [share, setShare] = useState<Share | null>(null)
  const [state, setState] = useState<State | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const shareRef = useRef<Share | null>(null)

  const make = async () => {
    setError(null)
    setShare(null)
    setState(null)
    const { data, error: e } = await createClient().rpc("create_cart_share", { p_home_id: homeId })
    if (e) {
      setError(friendlyError(e, "Could not make a code. Please try again."))
      return
    }
    const row = (Array.isArray(data) ? data[0] : data) as Share | undefined
    if (!row) {
      setError("Could not make a code. Please try again.")
      return
    }
    shareRef.current = row
    setShare(row)
    setState({ state: "waiting", store_name: null, order_id: null })
  }

  useEffect(() => {
    void make()
    // Stop the code if the family closes it without a scan.
    return () => {
      const s = shareRef.current
      if (s) void createClient().rpc("cancel_cart_share", { p_id: s.id })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Watch for the shop's scan, and count down.
  useEffect(() => {
    if (!share || state?.state !== "waiting") return
    const tick = setInterval(() => setNow(Date.now()), 1000)
    const poll = setInterval(async () => {
      const { data } = await createClient().rpc("cart_share_state", { p_id: share.id })
      const row = (Array.isArray(data) ? data[0] : data) as State | undefined
      if (row && row.state !== "waiting") {
        setState(row)
        if (row.state === "used") shareRef.current = null
      }
    }, 3000)
    return () => {
      clearInterval(tick)
      clearInterval(poll)
    }
  }, [share, state?.state])

  const modules = useMemo(() => (share ? qrModules(cartScanUrl(share.token)) : null), [share])
  const left = share ? Math.max(0, new Date(share.expires_at).getTime() - now) : 0
  const expired = state?.state === "expired" || (share !== null && state?.state === "waiting" && left === 0)
  const mins = Math.floor(left / 60000)
  const secs = Math.floor((left % 60000) / 1000)

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Show this to the shop</DialogTitle>
          <DialogDescription>
            The shop scans it in the OneCart360 store app. Your cart opens there; they add prices, and you approve here.
          </DialogDescription>
        </DialogHeader>

        {error ? (
          <div className="space-y-3 text-center">
            <p className="text-sm text-destructive">{error}</p>
            <Button variant="outline" onClick={() => void make()}>
              <RefreshCw className="mr-2 h-4 w-4" /> Try again
            </Button>
          </div>
        ) : state?.state === "used" ? (
          <div className="space-y-3 py-4 text-center">
            <CheckCircle2 className="mx-auto h-12 w-12 text-primary" />
            <p className="font-semibold">{state.store_name ?? "The shop"} has your cart</p>
            <p className="text-sm text-muted-foreground">Their prices will show in Store orders. Approve there, then pay the shop.</p>
            <Button asChild className="w-full">
              <Link href="/orders">Open Store orders</Link>
            </Button>
          </div>
        ) : expired ? (
          <div className="space-y-3 py-4 text-center">
            <p className="text-sm text-muted-foreground">This code has expired.</p>
            <Button onClick={() => void make()}>
              <RefreshCw className="mr-2 h-4 w-4" /> Show a new code
            </Button>
          </div>
        ) : !share || !modules ? (
          <div className="flex h-72 items-center justify-center">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <div className="space-y-3 text-center">
            <div className="mx-auto w-64 rounded-xl bg-white p-3">
              <svg
                viewBox={`-4 -4 ${modules.length + 8} ${modules.length + 8}`}
                className="h-auto w-full"
                shapeRendering="crispEdges"
                role="img"
                aria-label="Cart QR code"
              >
                <rect x={-4} y={-4} width={modules.length + 8} height={modules.length + 8} fill="#ffffff" />
                <path d={qrPath(modules)} fill="#000000" />
              </svg>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Camera not working? The shop can type this code</p>
              <p className="font-mono text-3xl font-bold tracking-[0.3em]">{share.code}</p>
            </div>
            <p className="text-xs text-muted-foreground">
              Works once · expires in {mins}:{secs.toString().padStart(2, "0")}
            </p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
