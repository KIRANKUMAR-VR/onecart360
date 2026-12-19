"use client"

import { useEffect } from "react"
import { useHome } from "@/contexts/home-context"
import { createClient } from "@/lib/supabase/client"

const KEY = "onecart:visit-day"

/** Records once a day that this person opened the app (for Admin › Overview). */
export function VisitPing() {
  const { userId } = useHome()
  useEffect(() => {
    if (!userId) return
    const day = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })
    const mark = `${userId}:${day}`
    try {
      if (window.localStorage.getItem(KEY) === mark) return
    } catch {
      // storage off: just send it
    }
    void createClient()
      .rpc("note_visit")
      .then(({ error }) => {
        if (error) return
        try {
          window.localStorage.setItem(KEY, mark)
        } catch {
          // ignore
        }
      })
  }, [userId])
  return null
}
