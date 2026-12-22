"use client"

import { Suspense, useCallback, useEffect, useRef, useState } from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { ArrowLeft, Camera, Clock, Loader2, QrCode, Store } from "lucide-react"
import { useHome } from "@/contexts/home-context"
import { createClient } from "@/lib/supabase/client"
import { messageOf } from "@/lib/orders"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"

// The browser's own QR reader (Chrome on Android). Where it's missing (every iPhone browser),
// a small QR reader (jsQR, pinned version) is loaded from jsDelivr when the camera starts.
type Detector = { detect: (src: CanvasImageSource) => Promise<{ rawValue: string }[]> }
type DetectorCtor = new (opts: { formats: string[] }) => Detector
type JsQr = (data: Uint8ClampedArray, w: number, h: number, o?: { inversionAttempts: string }) => { data: string } | null
const BarcodeDetectorCtor = (): DetectorCtor | null =>
  typeof window !== "undefined" && "BarcodeDetector" in window
    ? ((window as unknown as { BarcodeDetector: DetectorCtor }).BarcodeDetector)
    : null

const JSQR_URL = "https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js"
let jsQrLoading: Promise<JsQr> | null = null
function loadJsQr(): Promise<JsQr> {
  const w = window as unknown as { jsQR?: JsQr }
  if (w.jsQR) return Promise.resolve(w.jsQR)
  jsQrLoading ??= new Promise<JsQr>((resolve, reject) => {
    const el = document.createElement("script")
    el.src = JSQR_URL
    el.async = true
    el.crossOrigin = "anonymous"
    el.onload = () => (w.jsQR ? resolve(w.jsQR) : reject(new Error("QR reader missing")))
    el.onerror = () => {
      jsQrLoading = null
      reject(new Error("QR reader did not load"))
    }
    document.head.appendChild(el)
  })
  return jsQrLoading
}

/** A reader for the video: the browser's own where it has one, else jsQR on a canvas. */
async function makeReader(): Promise<(video: HTMLVideoElement) => Promise<string | null>> {
  const Ctor = BarcodeDetectorCtor()
  if (Ctor) {
    const detector = new Ctor({ formats: ["qr_code"] })
    return async (video) => {
      const found = await detector.detect(video)
      return found.length > 0 ? found[0].rawValue : null
    }
  }
  const jsQR = await loadJsQr()
  const canvas = document.createElement("canvas")
  const ctx = canvas.getContext("2d", { willReadFrequently: true })
  return async (video) => {
    if (!ctx || video.videoWidth === 0) return null
    const scale = Math.min(1, 640 / Math.max(video.videoWidth, video.videoHeight))
    canvas.width = Math.round(video.videoWidth * scale)
    canvas.height = Math.round(video.videoHeight * scale)
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
    const img = ctx.getImageData(0, 0, canvas.width, canvas.height)
    return jsQR(img.data, img.width, img.height, { inversionAttempts: "dontInvert" })?.data ?? null
  }
}

/** The code inside a scanned QR: the c= value of a OneCart link, or the text itself. */
function codeFrom(raw: string): string {
  const text = raw.trim()
  try {
    const u = new URL(text)
    return u.searchParams.get("c") ?? ""
  } catch {
    return text.replace(/\s+/g, "")
  }
}

function ScanInner() {
  const router = useRouter()
  const params = useSearchParams()
  const { myStore, isLoading } = useHome()
  const linkCode = params.get("c")
  const [code, setCode] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [scanning, setScanning] = useState(false)
  const triedLink = useRef(false)
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)

  const open = useCallback(
    async (value: string) => {
      const v = codeFrom(value)
      if (!v) {
        setError("Enter the 6-digit code from the family's phone.")
        return
      }
      setBusy(true)
      setError(null)
      const { data, error: e } = await createClient().rpc("store_open_cart_share", { p_code: v })
      if (e || !data) {
        setBusy(false)
        setError(
          e
            ? messageOf(e, "Could not open the cart. Please try again.")
            : "That code is not right, or it has expired. Check the code on the customer's phone, or ask them to show a new one.",
        )
        return
      }
      router.replace(`/store/orders/${data as string}`)
    },
    [router],
  )

  // Opened from the QR link with the phone's camera: open the cart straight away.
  useEffect(() => {
    if (linkCode && myStore?.status === "approved" && !triedLink.current) {
      triedLink.current = true
      void open(linkCode)
    }
  }, [linkCode, myStore?.status, open])

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop())
    streamRef.current = null
    setScanning(false)
  }
  useEffect(() => stopCamera, [])

  const startCamera = async () => {
    setError(null)
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } })
      streamRef.current = stream
      setScanning(true)
      let read: (video: HTMLVideoElement) => Promise<string | null>
      try {
        read = await makeReader()
      } catch {
        stopCamera()
        setError("The QR reader did not load. Use your phone's camera app, or type the 6-digit code.")
        return
      }
      requestAnimationFrame(async function look() {
        const video = videoRef.current
        if (!streamRef.current) return
        if (!video) {
          setTimeout(() => requestAnimationFrame(look), 100)
          return
        }
        if (video.srcObject !== stream) {
          video.srcObject = stream
          await video.play().catch(() => {})
        }
        try {
          const found = await read(video)
          if (found) {
            stopCamera()
            void open(found)
            return
          }
        } catch {
          // not ready yet
        }
        setTimeout(() => requestAnimationFrame(look), 250)
      })
    } catch {
      stopCamera()
      setError("Could not use the camera. Allow camera access, or type the 6-digit code.")
    }
  }

  if (isLoading && !myStore) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    )
  }

  // Not a shop on OneCart360 yet: ask them to join.
  if (!myStore) {
    return (
      <div className="space-y-4 rounded-xl border border-border bg-card p-5 text-center">
        <Store className="mx-auto h-10 w-10 text-primary" />
        <h1 className="text-lg font-bold">A customer wants to share their cart with you</h1>
        <p className="text-sm text-muted-foreground">
          Register your shop on OneCart360 to see their list, send prices and get orders from families near you. It&apos;s free.
        </p>
        <Button asChild className="h-12 w-full text-base font-semibold">
          <Link href="/store">Register my shop</Link>
        </Button>
        <p className="text-xs text-muted-foreground">
          After we approve your shop, ask the customer to show a new code.
        </p>
      </div>
    )
  }

  if (myStore.status !== "approved") {
    return (
      <div className="space-y-3 rounded-xl border border-border bg-card p-5 text-center">
        <Clock className="mx-auto h-10 w-10 text-amber-500" />
        <h1 className="text-lg font-bold">Your shop is waiting for approval</h1>
        <p className="text-sm text-muted-foreground">
          You can open customers&apos; carts once OneCart360 approves your shop. Ask the customer to show a new code then.
        </p>
        <Button asChild variant="outline">
          <Link href="/store">See my shop</Link>
        </Button>
      </div>
    )
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold">Scan a customer&apos;s cart</h1>
        <p className="text-sm text-muted-foreground">
          Ask the customer to tap &ldquo;Show cart QR&rdquo; in their cart. Their list opens here as a new request.
        </p>
      </div>

      {busy && (
        <div className="flex items-center justify-center gap-2 rounded-xl bg-muted p-4 text-sm">
          <Loader2 className="h-4 w-4 animate-spin" /> Opening the cart…
        </div>
      )}
      {error && <p className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}

      {scanning ? (
        <div className="space-y-2">
          <video ref={videoRef} playsInline muted autoPlay className="aspect-square w-full rounded-xl bg-black object-cover" />
          <Button variant="outline" className="w-full" onClick={stopCamera}>Stop camera</Button>
        </div>
      ) : (
        <Button className="h-14 w-full text-base font-semibold" onClick={() => void startCamera()} disabled={busy}>
          <Camera className="mr-2 h-5 w-5" /> Scan QR code
        </Button>
      )}
      <p className="flex items-start gap-2 text-xs text-muted-foreground">
        <QrCode className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
        You can also point your phone&apos;s camera app at the code and tap the link.
      </p>

      <form
        className="space-y-2"
        onSubmit={(e) => {
          e.preventDefault()
          void open(code)
        }}
      >
        <label htmlFor="cart-code" className="text-sm font-medium">Or type the 6-digit code</label>
        <div className="flex gap-2">
          <Input
            id="cart-code"
            inputMode="numeric"
            autoComplete="off"
            maxLength={6}
            placeholder="123456"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
            className="h-12 font-mono text-xl tracking-[0.3em]"
          />
          <Button type="submit" className="h-12" disabled={busy || code.length !== 6}>Open</Button>
        </div>
      </form>
    </div>
  )
}

export default function StoreScanPage() {
  return (
    <main className="mx-auto max-w-lg px-4 pb-16 pt-4">
      <Link href="/store" className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> My store
      </Link>
      <Suspense fallback={<div className="h-64 animate-pulse rounded-xl bg-muted" />}>
        <ScanInner />
      </Suspense>
    </main>
  )
}
