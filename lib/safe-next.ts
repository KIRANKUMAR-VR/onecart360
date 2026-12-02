/** The ?next= path from the current URL, if it is a path on this site. */
export function safeNextPath(fallback = "/"): string {
  if (typeof window === "undefined") return fallback
  const next = new URLSearchParams(window.location.search).get("next")
  return next && next.startsWith("/") && !next.startsWith("//") ? next : fallback
}
