"use client"

import { useEffect, useState } from "react"
import { Sparkles } from "lucide-react"
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { useHome } from "@/contexts/home-context"
import { createClient } from "@/lib/supabase/client"
import { OWN_ITEM_EVENT } from "@/lib/suggest"

/**
 * Asked once per home, the first time the family adds something that isn't a
 * OneCart product: may OneCart use the names of such items to add them for everyone?
 * The answer can be changed later in Home settings.
 */
export function SuggestPrompt() {
  const { currentHome, reloadHomes } = useHome()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const unasked = currentHome?.suggestProducts === null

  useEffect(() => {
    if (!unasked) return
    const show = () => setOpen(true)
    window.addEventListener(OWN_ITEM_EVENT, show)
    return () => window.removeEventListener(OWN_ITEM_EVENT, show)
  }, [unasked])

  if (!currentHome || !unasked) return null

  const answer = async (allow: boolean) => {
    setBusy(true)
    try {
      await createClient().rpc("set_home_suggest_products", { p_home_id: currentHome.id, p_allow: allow })
      await reloadHomes()
    } catch {
      // Not saved: the question simply comes back next time.
    } finally {
      setBusy(false)
      setOpen(false)
    }
  }

  return (
    <AlertDialog open={open} onOpenChange={(o) => !busy && setOpen(o)}>
      <AlertDialogContent className="max-w-sm">
        <AlertDialogHeader>
          <AlertDialogTitle className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-primary" /> Help OneCart grow?
          </AlertDialogTitle>
          <AlertDialogDescription className="space-y-2 text-left">
            <span className="block">
              You added something that isn&apos;t in OneCart products yet. When you add items like this, can we use their names to add
              them for every family?
            </span>
            <span className="block text-xs">
              Only the item name is used. We never keep who added it. You can change this any time in Home settings.
            </span>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="flex-row gap-2 sm:justify-stretch">
          <Button variant="outline" className="h-11 flex-1" disabled={busy} onClick={() => answer(false)}>
            No, thanks
          </Button>
          <Button className="h-11 flex-1" disabled={busy} onClick={() => answer(true)}>
            Yes, share names
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
