"use client"

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode, useRef } from "react"
import { createClient } from "@/lib/supabase/client"
import { clearOfflineData, isNetworkError, isOffline, lastUser, readCache, rememberUser, writeCache } from "@/lib/offline"

export interface Home {
  id: string
  name: string
  address: string | null
  pincode: string | null
  lat: number | null
  lng: number | null
  recurringPausedUntil: string | null
  ownerId: string
  /** Path of the home's photo in the private home-photos bucket. */
  photoPath: string | null
  /** May OneCart learn from items this home adds that aren't OneCart products? null = not asked yet. */
  suggestProducts: boolean | null
}

export interface MyStore {
  id: string
  name: string
  status: "pending" | "approved" | "rejected" | "suspended"
}

export interface HomeInput {
  name: string
  address?: string
  pincode?: string
}

interface HomeContextType {
  userId: string | null
  homes: Home[]
  currentHome: Home | null
  isOwner: boolean
  canPlaceOrders: boolean
  isAdmin: boolean
  isLoading: boolean
  /** The shop this person runs on OneCart360, if any. */
  myStore: MyStore | null
  /** Set when this account was deleted and can still be restored. */
  accountDeletedAt: string | null
  selectHome: (id: string) => void
  createHome: (input: HomeInput) => Promise<Home>
  reloadHomes: () => Promise<void>
}

const HomeContext = createContext<HomeContextType | undefined>(undefined)
const STORAGE_KEY = "onecart.homeId"

function readStoredHomeId(): string | null {
  try {
    return window.localStorage.getItem(STORAGE_KEY)
  } catch {
    return null
  }
}

function storeHomeId(id: string) {
  try {
    window.localStorage.setItem(STORAGE_KEY, id)
  } catch {
    // Storage can be unavailable (private mode); the choice then lasts for this visit only.
  }
}

export function HomeProvider({ children }: { children: ReactNode }) {
  const [userId, setUserId] = useState<string | null>(null)
  const [homes, setHomes] = useState<Home[]>([])
  const [currentId, setCurrentId] = useState<string | null>(null)
  const [orderHomes, setOrderHomes] = useState<Set<string>>(new Set())
  const [isAdmin, setIsAdmin] = useState(false)
  const [myStore, setMyStore] = useState<MyStore | null>(null)
  const [accountDeletedAt, setAccountDeletedAt] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(true)

  // No signal: show the homes saved the last time this phone was online.
  const loadSaved = useCallback((uid: string): boolean => {
    type Saved = { homes: Home[]; orderHomes: string[]; isAdmin: boolean; myStore?: MyStore | null }
    const saved = readCache<Saved>(`homes.${uid}`)
    if (!saved) return false
    setHomes(saved.homes)
    setOrderHomes(new Set(saved.orderHomes))
    setIsAdmin(saved.isAdmin)
    setMyStore(saved.myStore ?? null)
    const storedId = readStoredHomeId()
    const pick = saved.homes.find((h) => h.id === storedId) ?? saved.homes[0] ?? null
    setCurrentId(pick ? pick.id : null)
    return true
  }, [])

  const load = useCallback(async (uid: string) => {
    if (isOffline()) {
      loadSaved(uid)
      return
    }
    const supabase = createClient()
    const [homesRes, membersRes, adminRes, profileRes, storeRes] = await Promise.all([
      supabase
        .from("homes")
        .select("id, name, address, pincode, lat, lng, recurring_paused_until, owner_id, photo_path, suggest_products")
        .is("deleted_at", null)
        .order("created_at", { ascending: true }),
      supabase
        .from("home_members")
        .select("home_id, can_place_orders")
        .eq("user_id", uid)
        .eq("status", "active"),
      supabase.from("app_admins").select("user_id").eq("user_id", uid).maybeSingle(),
      supabase.from("profiles").select("deleted_at").eq("id", uid).maybeSingle(),
      supabase.from("stores").select("id, name, status").eq("owner_id", uid).maybeSingle(),
    ])

    // Signal dropped during the request: use the saved copy.
    if (homesRes.error && isNetworkError(homesRes.error)) {
      loadSaved(uid)
      return
    }
    setAccountDeletedAt((profileRes.data?.deleted_at as string | null) ?? null)

    const list: Home[] = (homesRes.data ?? []).map((h) => ({
      id: h.id as string,
      name: h.name as string,
      address: (h.address as string | null) ?? null,
      pincode: (h.pincode as string | null) ?? null,
      lat: h.lat == null ? null : Number(h.lat),
      lng: h.lng == null ? null : Number(h.lng),
      recurringPausedUntil: (h.recurring_paused_until as string | null) ?? null,
      ownerId: h.owner_id as string,
      photoPath: (h.photo_path as string | null) ?? null,
      suggestProducts: (h.suggest_products as boolean | null) ?? null,
    }))
    setHomes(list)
    setOrderHomes(
      new Set(
        (membersRes.data ?? [])
          .filter((m) => m.can_place_orders)
          .map((m) => m.home_id as string),
      ),
    )
    setIsAdmin(Boolean(adminRes.data))
    const shop = (storeRes.data as MyStore | null) ?? null
    setMyStore(shop)
    writeCache(`homes.${uid}`, {
      homes: list,
      myStore: shop,
      orderHomes: (membersRes.data ?? []).filter((m) => m.can_place_orders).map((m) => m.home_id as string),
      isAdmin: Boolean(adminRes.data),
    })

    const stored = readStoredHomeId()
    const chosen = list.find((h) => h.id === stored) ?? list[0] ?? null
    setCurrentId(chosen ? chosen.id : null)
  }, [loadSaved])

  // On opening, show the last signed-in person's saved homes straight away, online or
  // not: the login check and first requests can take a while on a weak connection.
  // The fresh copy replaces it as soon as it arrives.
  const showingSavedRef = useRef(false)
  useEffect(() => {
    const uid = lastUser()
    if (uid && loadSaved(uid)) {
      showingSavedRef.current = true
      setUserId(uid)
      setIsLoading(false)
    }
  }, [loadSaved])

  // Back online: refresh homes.
  useEffect(() => {
    const onOnline = () => {
      const uid = lastUser()
      if (uid) void load(uid)
    }
    window.addEventListener("online", onOnline)
    return () => window.removeEventListener("online", onOnline)
  }, [load])

  useEffect(() => {
    const supabase = createClient()
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      const uid = session?.user?.id ?? null
      // Logged out: forget this phone's offline copy and any unsent changes.
      if (event === "SIGNED_OUT") clearOfflineData()
      // Offline, a missing session usually means the login check could not reach the server: keep the saved view.
      if (!uid && event !== "SIGNED_OUT" && isOffline() && lastUser()) return
      if (uid) rememberUser(uid)
      setUserId(uid)
      // Defer database calls: awaiting Supabase inside this callback can deadlock the client.
      setTimeout(() => {
        if (uid) {
          // Saved homes already on screen: refresh quietly instead of showing a spinner.
          if (!showingSavedRef.current) setIsLoading(true)
          load(uid).finally(() => setIsLoading(false))
        } else {
          setHomes([])
          setCurrentId(null)
          setIsAdmin(false)
          setMyStore(null)
          setAccountDeletedAt(null)
          setIsLoading(false)
        }
      }, 0)
    })
    return () => subscription.unsubscribe()
  }, [load])

  const selectHome = useCallback((id: string) => {
    setCurrentId(id)
    storeHomeId(id)
  }, [])

  const reloadHomes = useCallback(async () => {
    if (userId) await load(userId)
  }, [load, userId])

  const createHome = useCallback(
    async (input: HomeInput): Promise<Home> => {
      if (!userId) throw new Error("Please log in first")
      const supabase = createClient()
      const { data, error } = await supabase
        .from("homes")
        .insert({
          name: input.name.trim(),
          address: input.address?.trim() || null,
          pincode: input.pincode?.trim() || null,
          owner_id: userId,
        })
        .select("id, name, address, pincode, owner_id")
        .single()
      if (error || !data) throw new Error(error?.message ?? "Could not create the home")
      const home: Home = {
        id: data.id as string,
        name: data.name as string,
        address: (data.address as string | null) ?? null,
        pincode: (data.pincode as string | null) ?? null,
        lat: null,
        lng: null,
        recurringPausedUntil: null,
        ownerId: data.owner_id as string,
        photoPath: null,
        suggestProducts: null,
      }
      await load(userId)
      selectHome(home.id)
      return home
    },
    [load, selectHome, userId],
  )

  const currentHome = homes.find((h) => h.id === currentId) ?? null
  const isOwner = Boolean(currentHome && userId && currentHome.ownerId === userId)
  const canPlaceOrders = isOwner || Boolean(currentHome && orderHomes.has(currentHome.id))

  return (
    <HomeContext.Provider
      value={{
        userId,
        homes,
        currentHome,
        isOwner,
        canPlaceOrders,
        isAdmin,
        isLoading,
        myStore,
        accountDeletedAt,
        selectHome,
        createHome,
        reloadHomes,
      }}
    >
      {children}
    </HomeContext.Provider>
  )
}

export function useHome() {
  const context = useContext(HomeContext)
  if (context === undefined) {
    throw new Error("useHome must be used within a HomeProvider")
  }
  return context
}
