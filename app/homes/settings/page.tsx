"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import Link from "next/link"
import { ArrowLeft, Camera, Home as HomeIcon, MapPin, PauseCircle, RotateCcw, Sparkles, Trash2 } from "lucide-react"
import { useHome } from "@/contexts/home-context"
import { HomeAvatar } from "@/components/home-avatar"
import { removeHomePhoto, uploadHomePhoto } from "@/lib/home-photo"
import { createClient } from "@/lib/supabase/client"
import { todayIST } from "@/lib/catalogue"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { isNetworkError, OFFLINE_MESSAGE } from "@/lib/offline"

interface DeletedHome {
  id: string
  name: string
  deleted_at: string
}

function messageOf(err: unknown, fallback: string) {
  if (isNetworkError(err)) return OFFLINE_MESSAGE
  return err && typeof err === "object" && "message" in err ? String((err as { message: unknown }).message) || fallback : fallback
}

function formatDate(d: string) {
  const [y, m, day] = d.slice(0, 10).split("-").map(Number)
  return new Date(y, m - 1, day).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })
}

export default function HomeSettingsPage() {
  const { currentHome, isOwner, userId, homes, reloadHomes, selectHome, isLoading } = useHome()

  const [name, setName] = useState("")
  const [address, setAddress] = useState("")
  const [pincode, setPincode] = useState("")
  const [lat, setLat] = useState<number | null>(null)
  const [lng, setLng] = useState<number | null>(null)
  const [pauseUntil, setPauseUntil] = useState("")
  const [busy, setBusy] = useState(false)
  const [locating, setLocating] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deletedHomes, setDeletedHomes] = useState<DeletedHome[]>([])
  const photoInput = useRef<HTMLInputElement>(null)
  const [photoBusy, setPhotoBusy] = useState(false)

  useEffect(() => {
    if (!currentHome) return
    setName(currentHome.name)
    setAddress(currentHome.address ?? "")
    setPincode(currentHome.pincode ?? "")
    setLat(currentHome.lat)
    setLng(currentHome.lng)
    setPauseUntil(currentHome.recurringPausedUntil && currentHome.recurringPausedUntil >= todayIST() ? currentHome.recurringPausedUntil : "")
  }, [currentHome])

  // Homes I deleted in the last 30 days, which can still be restored.
  const loadDeleted = useCallback(async () => {
    if (!userId) return
    const since = new Date(Date.now() - 30 * 86_400_000).toISOString()
    const { data } = await createClient()
      .from("homes")
      .select("id, name, deleted_at")
      .eq("owner_id", userId)
      .not("deleted_at", "is", null)
      .gt("deleted_at", since)
      .order("deleted_at", { ascending: false })
    setDeletedHomes((data ?? []) as DeletedHome[])
  }, [userId])

  useEffect(() => {
    void loadDeleted()
  }, [loadDeleted])

  const flash = (m: string) => {
    setNotice(m)
    setTimeout(() => setNotice(null), 3000)
  }

  const changePhoto = async (file: File | undefined) => {
    if (photoInput.current) photoInput.current.value = ""
    if (!file || !currentHome) return
    setError(null)
    setPhotoBusy(true)
    try {
      await uploadHomePhoto(currentHome.id, file, currentHome.photoPath)
      await reloadHomes()
      flash("Home photo saved.")
    } catch (err) {
      setError(messageOf(err, "Couldn't save the photo. Please try again."))
    } finally {
      setPhotoBusy(false)
    }
  }

  const deletePhoto = async () => {
    if (!currentHome?.photoPath) return
    setError(null)
    setPhotoBusy(true)
    try {
      await removeHomePhoto(currentHome.id, currentHome.photoPath)
      await reloadHomes()
      flash("Home photo removed.")
    } catch (err) {
      setError(messageOf(err, "Couldn't remove the photo. Please try again."))
    } finally {
      setPhotoBusy(false)
    }
  }

  const run = async (fn: () => Promise<void>) => {
    setError(null)
    try {
      setBusy(true)
      await fn()
    } catch (err) {
      setError(messageOf(err, "Something went wrong. Please try again."))
    } finally {
      setBusy(false)
    }
  }

  const saveDetails = () =>
    run(async () => {
      if (!currentHome) return
      if (!name.trim()) throw new Error("Enter a name for the home.")
      if (pincode.trim() && !/^\d{6}$/.test(pincode.trim())) throw new Error("Pincode should be 6 digits.")
      const { error } = await createClient()
        .from("homes")
        .update({
          name: name.trim(),
          address: address.trim() || null,
          pincode: pincode.trim() || null,
          lat,
          lng,
        })
        .eq("id", currentHome.id)
      if (error) throw error
      await reloadHomes()
      flash("Home details saved")
    })

  const useMyLocation = () => {
    setError(null)
    if (!("geolocation" in navigator)) {
      setError("This browser can't share your location.")
      return
    }
    setLocating(true)
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLat(Number(pos.coords.latitude.toFixed(6)))
        setLng(Number(pos.coords.longitude.toFixed(6)))
        setLocating(false)
        flash("Location found — tap Save to keep it")
      },
      (err) => {
        setLocating(false)
        setError(err.code === err.PERMISSION_DENIED
          ? "Location permission was refused. Allow location for this site in your browser settings and try again."
          : "Could not get your location. Please try again outdoors or near a window.")
      },
      { enableHighAccuracy: true, timeout: 15000 },
    )
  }

  const savePause = (until: string | null) =>
    run(async () => {
      if (!currentHome) return
      const { error } = await createClient()
        .from("homes")
        .update({ recurring_paused_until: until })
        .eq("id", currentHome.id)
      if (error) throw error
      setPauseUntil(until ?? "")
      await reloadHomes()
      flash(until ? `Regular items paused until ${formatDate(until)}` : "Regular items resumed")
    })

  const saveSuggest = (allow: boolean) =>
    run(async () => {
      if (!currentHome) return
      const { error } = await createClient().rpc("set_home_suggest_products", { p_home_id: currentHome.id, p_allow: allow })
      if (error) throw error
      await reloadHomes()
      flash(allow ? "Thanks! New item names will help OneCart grow" : "New item names won't be shared")
    })

  const deleteHome = () =>
    run(async () => {
      if (!currentHome) return
      const { error } = await createClient().rpc("delete_home", { p_home_id: currentHome.id })
      if (error) throw error
      setConfirmDelete(false)
      const other = homes.find((h) => h.id !== currentHome.id)
      if (other) selectHome(other.id)
      await reloadHomes()
      await loadDeleted()
      flash("Home deleted. You can restore it below for 30 days.")
    })

  const restoreHome = (h: DeletedHome) =>
    run(async () => {
      const { error } = await createClient().rpc("restore_home", { p_home_id: h.id })
      if (error) throw error
      await reloadHomes()
      selectHome(h.id)
      await loadDeleted()
      flash(`"${h.name}" is back`)
    })

  const mapsUrl = lat != null && lng != null ? `https://www.google.com/maps?q=${lat},${lng}` : null

  return (
    <main className="min-h-screen bg-background pb-16">
      <header className="sticky top-0 z-10 border-b border-border/60 bg-background/95 backdrop-blur">
        <div className="mx-auto flex max-w-lg items-center gap-3 px-4 py-3">
          <Button asChild variant="ghost" size="icon" className="h-9 w-9 shrink-0" aria-label="Back to home">
            <Link href="/"><ArrowLeft className="h-5 w-5" /></Link>
          </Button>
          <div className="min-w-0">
            <h1 className="text-lg font-bold leading-tight">Home settings</h1>
            {currentHome && <p className="truncate text-xs text-muted-foreground">{currentHome.name}</p>}
          </div>
        </div>
      </header>

      <div className="mx-auto flex max-w-lg flex-col gap-4 px-4 pt-4">
        {notice && <p className="rounded-xl bg-primary/10 px-3 py-2 text-sm font-medium text-primary">{notice}</p>}
        {error && <p className="rounded-xl bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}

        {isLoading ? (
          <div className="h-40 animate-pulse rounded-xl bg-muted" />
        ) : !currentHome ? (
          <Card className="gap-2 p-4">
            <p className="text-sm text-muted-foreground">You have no home yet.</p>
            <Button asChild><Link href="/homes/new">Create a home</Link></Button>
          </Card>
        ) : !isOwner ? (
          <Card className="gap-2 p-4">
            <h2 className="flex items-center gap-2 font-semibold"><HomeAvatar name={currentHome.name} photoPath={currentHome.photoPath} className="h-10 w-10" /> {currentHome.name}</h2>
            {currentHome.address && <p className="text-sm text-muted-foreground">{currentHome.address}{currentHome.pincode ? ` · ${currentHome.pincode}` : ""}</p>}
            <p className="text-sm text-muted-foreground">Only the home owner can change these settings. You can leave this home on the Family page.</p>
            <Button asChild variant="outline"><Link href="/family">Family page</Link></Button>
          </Card>
        ) : (
          <>
            <Card className="gap-0 p-4">
              <h2 className="flex items-center gap-2 font-semibold"><HomeIcon className="h-4 w-4 text-primary" /> Home details</h2>
              <div className="mt-4 flex flex-col gap-3">
                <div className="flex items-center gap-4">
                  <HomeAvatar name={currentHome.name} photoPath={currentHome.photoPath} className="h-16 w-16 text-2xl" />
                  <div className="flex flex-col gap-1.5">
                    <p className="text-xs font-medium">Home photo</p>
                    <input ref={photoInput} type="file" accept="image/*" className="hidden" onChange={(e) => void changePhoto(e.target.files?.[0])} />
                    <div className="flex items-center gap-2">
                      <Button type="button" variant="outline" size="sm" disabled={photoBusy} onClick={() => photoInput.current?.click()}>
                        <Camera className="mr-1.5 h-4 w-4" />
                        {photoBusy ? "Saving…" : currentHome.photoPath ? "Change photo" : "Add photo"}
                      </Button>
                      {currentHome.photoPath && (
                        <Button type="button" variant="ghost" size="sm" disabled={photoBusy} onClick={() => void deletePhoto()}>
                          Remove
                        </Button>
                      )}
                    </div>
                    <p className="text-[11px] text-muted-foreground">Only family members in this home can see it.</p>
                  </div>
                </div>
                <div>
                  <Label htmlFor="h-name" className="text-xs">Home name</Label>
                  <Input id="h-name" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} className="mt-1" />
                </div>
                <div>
                  <Label htmlFor="h-address" className="text-xs">Address</Label>
                  <Input id="h-address" value={address} maxLength={200} placeholder="Flat, building, area, city" onChange={(e) => setAddress(e.target.value)} className="mt-1" />
                </div>
                <div>
                  <Label htmlFor="h-pin" className="text-xs">Pincode</Label>
                  <Input id="h-pin" inputMode="numeric" maxLength={6} value={pincode} onChange={(e) => setPincode(e.target.value)} className="mt-1 w-32" />
                </div>
                <div className="rounded-lg border border-border/70 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="flex items-center gap-1.5 text-sm font-medium"><MapPin className="h-4 w-4 text-primary" /> Map location</p>
                    {mapsUrl && (
                      <a href={mapsUrl} target="_blank" rel="noopener noreferrer" className="text-xs font-medium text-primary underline-offset-4 hover:underline">
                        View on map
                      </a>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {lat != null && lng != null
                      ? `Saved: ${lat.toFixed(5)}, ${lng.toFixed(5)}`
                      : "Not set. Used later to find stores near your home. Tap the button while you are at home."}
                  </p>
                  <div className="mt-2 flex gap-2">
                    <Button type="button" variant="outline" size="sm" onClick={useMyLocation} disabled={locating}>
                      {locating ? "Finding…" : lat != null ? "Update to my location" : "Use my location"}
                    </Button>
                    {lat != null && (
                      <Button type="button" variant="ghost" size="sm" onClick={() => { setLat(null); setLng(null) }}>Clear</Button>
                    )}
                  </div>
                </div>
                <Button onClick={saveDetails} disabled={busy}>{busy ? "Saving…" : "Save"}</Button>
              </div>
            </Card>

            <Card className="gap-0 p-4">
              <h2 className="flex items-center gap-2 font-semibold"><PauseCircle className="h-4 w-4 text-primary" /> Pause all regular items</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Going away? Milk, bread and other regular items won&apos;t be added to the cart until after this date.
              </p>
              <div className="mt-3 flex flex-wrap items-end gap-2">
                <div>
                  <Label htmlFor="h-pause" className="text-xs">Pause until</Label>
                  <Input id="h-pause" type="date" min={todayIST()} value={pauseUntil} onChange={(e) => setPauseUntil(e.target.value)} className="mt-1 w-44" />
                </div>
                <Button variant="outline" onClick={() => savePause(pauseUntil || null)} disabled={busy || !pauseUntil}>Pause</Button>
                {currentHome.recurringPausedUntil && currentHome.recurringPausedUntil >= todayIST() && (
                  <Button variant="ghost" onClick={() => savePause(null)} disabled={busy}>Resume now</Button>
                )}
              </div>
              {currentHome.recurringPausedUntil && currentHome.recurringPausedUntil >= todayIST() && (
                <p className="mt-2 text-xs font-medium text-sky-700">Paused until {formatDate(currentHome.recurringPausedUntil)}</p>
              )}
            </Card>

            <Card className="gap-0 p-4">
              <h2 className="flex items-center gap-2 font-semibold"><Sparkles className="h-4 w-4 text-primary" /> Help OneCart grow</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                When you add an item that isn&apos;t in OneCart products, its name can help us add it for every family. Only the name is used, never who added it.
              </p>
              <div className="mt-3 flex items-center justify-between gap-3">
                <span className="text-sm font-medium">
                  {currentHome.suggestProducts ? "Sharing new item names" : currentHome.suggestProducts === false ? "Not sharing" : "Not asked yet"}
                </span>
                <Switch
                  checked={currentHome.suggestProducts === true}
                  disabled={busy}
                  onCheckedChange={(on) => saveSuggest(on)}
                  aria-label="Share names of new items with OneCart"
                />
              </div>
            </Card>

            <Card className="gap-0 border-destructive/30 p-4">
              <h2 className="flex items-center gap-2 font-semibold text-destructive"><Trash2 className="h-4 w-4" /> Delete this home</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                The home disappears for everyone in it. You can restore it here for 30 days; after that its items, cart and history are removed for good.
              </p>
              <Button variant="outline" className="mt-3 border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={() => setConfirmDelete(true)} disabled={busy}>
                Delete &ldquo;{currentHome.name}&rdquo;
              </Button>
            </Card>
          </>
        )}

        {deletedHomes.length > 0 && (
          <Card className="gap-0 p-4">
            <h2 className="flex items-center gap-2 font-semibold"><RotateCcw className="h-4 w-4 text-primary" /> Deleted homes</h2>
            <ul className="mt-3 flex flex-col divide-y divide-border/60">
              {deletedHomes.map((h) => {
                const removeOn = new Date(new Date(h.deleted_at).getTime() + 30 * 86_400_000).toISOString()
                return (
                  <li key={h.id} className="flex items-center justify-between gap-3 py-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{h.name}</p>
                      <p className="text-xs text-muted-foreground">Removed for good on {formatDate(removeOn)}</p>
                    </div>
                    <Button size="sm" variant="outline" onClick={() => restoreHome(h)} disabled={busy}>Restore</Button>
                  </li>
                )
              })}
            </ul>
          </Card>
        )}
      </div>

      <AlertDialog open={confirmDelete} onOpenChange={(o) => !o && !busy && setConfirmDelete(false)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete &ldquo;{currentHome?.name}&rdquo;?</AlertDialogTitle>
            <AlertDialogDescription>
              Everyone in this home loses access straight away. You can restore it from Home settings within 30 days.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Keep it</AlertDialogCancel>
            <AlertDialogAction onClick={(e) => { e.preventDefault(); void deleteHome() }} disabled={busy} className="bg-destructive text-white hover:bg-destructive/90">
              {busy ? "Deleting…" : "Delete home"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </main>
  )
}
