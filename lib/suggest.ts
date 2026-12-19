/** Fired when the family adds an item that isn't a OneCart product, so the one-time question can show. */
export const OWN_ITEM_EVENT = "onecart:own-item-added"

export function noteOwnItemAdded() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(OWN_ITEM_EVENT))
}
