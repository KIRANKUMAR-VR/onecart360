// Share the OneCart360 link with the phone's own share sheet, or copy it.
export const SHARE_URL = "https://www.onecart360.com/?from=share"
export const SHARE_TEXT =
  "I use OneCart360 to keep track of groceries and everything at home with family. Try it — it's free:"

export async function shareApp(): Promise<"shared" | "copied" | "cancelled" | "failed"> {
  if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
    try {
      await navigator.share({ title: "OneCart360", text: SHARE_TEXT, url: SHARE_URL })
      return "shared"
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return "cancelled"
      // fall through to copying
    }
  }
  try {
    await navigator.clipboard.writeText(`${SHARE_TEXT} ${SHARE_URL}`)
    return "copied"
  } catch {
    return "failed"
  }
}
