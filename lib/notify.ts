// Ask the server to send phone alerts for a store-order event. Never blocks
// the screen: an alert that fails to send is not an error for the person.
export type OrderEvent =
  | "order_sent" | "order_quoted" | "order_accepted" | "order_cancelled" | "order_declined"
  | "order_out_for_delivery" | "order_delivered" | "order_received" | "order_paid"

export function notifyOrder(event: OrderEvent, id: string) {
  void fetch("/api/notify", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ event, id }),
    keepalive: true,
  }).catch(() => {})
}
