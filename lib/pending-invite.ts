/**
 * Remembers an invite someone opened before they had an account, so that after
 * signing up, confirming their email and logging in, they are taken back to it.
 * Kept in this browser for 7 days (the life of an invite link).
 */
const KEY = "onecart.pendingInvite"
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000

export function savePendingInvite(token: string) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ token, at: Date.now() }))
  } catch {
    /* storage unavailable: the ?next= link still carries the invite */
  }
}

export function getPendingInvite(): string | null {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    const { token, at } = JSON.parse(raw) as { token?: string; at?: number }
    if (!token || !at || Date.now() - at > MAX_AGE_MS) {
      localStorage.removeItem(KEY)
      return null
    }
    return token
  } catch {
    return null
  }
}

export function clearPendingInvite() {
  try {
    localStorage.removeItem(KEY)
  } catch {
    /* ignore */
  }
}
