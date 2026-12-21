/**
 * Offline support: a saved copy of the last loaded data, and a queue of
 * changes made without signal that are sent when the phone is back online.
 * Everything lives in this browser's localStorage, per signed-in user.
 */

/** True for errors that mean "no connection", not "the server said no". */
export function isNetworkError(err: unknown): boolean {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return true
  const msg =
    err && typeof err === "object" && "message" in err ? String((err as { message: unknown }).message) : String(err ?? "")
  return /failed to fetch|networkerror|network request failed|load failed|fetch failed|err_internet_disconnected|timed? ?out/i.test(msg)
}

export const OFFLINE_MESSAGE = "You're offline. Connect to the internet and try again."

/** Text to show for an error: a plain offline message instead of the browser's
 * raw "TypeError: Load failed" / "Failed to fetch". */
/**
 * The sign-in "lock" was taken over by another request. supabase-js guards the
 * sign-in with a browser lock; when one holder takes too long (a background tab,
 * a slow token refresh) the next request takes the lock over and the waiting one
 * fails. Nothing is lost: trying again works.
 */
export function isLockError(err: unknown): boolean {
  const e = err as { name?: unknown; message?: unknown } | null
  const text = `${e?.name ?? ""} ${e?.message ?? ""}`
  return /Lock was stolen|NavigatorLockAcquireTimeout|lock.*(released|acquire)/i.test(text)
}

export const LOCK_MESSAGE = "That took a moment too long. Please try again."

/** Runs fn again (up to `tries` times, a moment apart) while it fails only because of the sign-in lock. */
export async function retryOnLock<T>(fn: () => Promise<T>, tries = 3): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await fn()
    } catch (err) {
      if (i >= tries || !isLockError(err)) throw err
      await new Promise((r) => setTimeout(r, 400 * i))
    }
  }
}

export function friendlyError(err: unknown, fallback: string): string {
  if (isNetworkError(err)) return OFFLINE_MESSAGE
  if (isLockError(err)) return LOCK_MESSAGE
  const msg = err && typeof err === "object" && "message" in err ? String((err as { message: unknown }).message) : ""
  return msg || fallback
}

export function isOffline(): boolean {
  return typeof navigator !== "undefined" && navigator.onLine === false
}

function read<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : null
  } catch {
    return null
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* storage full or unavailable: offline copy is best effort */
  }
}

// ── Who was signed in last (so the app can open offline without waiting for the login check) ──
const LAST_USER = "onecart.lastUser"
export const rememberUser = (uid: string) => write(LAST_USER, uid)
export const lastUser = () => read<string>(LAST_USER)

// ── Saved copies ───────────────────────────────────────────────────────────
export const readCache = <T>(key: string) => read<T & { savedAt: number }>(`onecart.cache.v1.${key}`)
export const writeCache = (key: string, value: object) => write(`onecart.cache.v1.${key}`, { ...value, savedAt: Date.now() })

/** Remove every saved copy and queued change (on log out). */
export function clearOfflineData() {
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i)
      if (k && (k.startsWith("onecart.cache.") || k.startsWith("onecart.outbox.") || k === LAST_USER)) localStorage.removeItem(k)
    }
  } catch {
    /* ignore */
  }
  // Pages stored for offline use show this account's data too.
  try {
    if (typeof caches !== "undefined") void caches.delete("oc-pages-v1")
  } catch {
    /* ignore */
  }
}

// ── Queue of changes made offline ──────────────────────────────────────────
export type QueuedOp =
  | { kind: "status"; itemId: string; status: "have" | "low" | "out" }
  | { kind: "adjust"; itemId: string; delta: number }
  | { kind: "set"; itemId: string; quantity: number }
  | { kind: "cartQty"; lineId: string; itemId: string | null; quantity: number }
  | { kind: "cartRemove"; lineId: string; itemId: string | null }
  | { kind: "cartAdd"; itemId: string; quantity: number }
  | {
      kind: "buy"
      lines: { lineId: string; itemId: string | null; quantity: number; unit: string; name: string }[]
      total: number | null
    }

export interface QueuedEntry {
  id: string
  homeId: string
  at: number
  op: QueuedOp
}

const OUTBOX = "onecart.outbox.v1"

export function readOutbox(): QueuedEntry[] {
  return read<QueuedEntry[]>(OUTBOX) ?? []
}

export function writeOutbox(entries: QueuedEntry[]) {
  write(OUTBOX, entries)
}

export function enqueue(homeId: string, op: QueuedOp): QueuedEntry {
  const entry: QueuedEntry = {
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    homeId,
    at: Date.now(),
    op,
  }
  writeOutbox([...readOutbox(), entry])
  return entry
}

export const tempId = () => `tmp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
export const isTempId = (id: string | null | undefined) => Boolean(id && id.startsWith("tmp-"))
