"use client"

import { STOCK_STATUSES, type StockStatus } from "@/lib/catalogue"
import { cn } from "@/lib/utils"

const ON: Record<StockStatus, string> = {
  have: "bg-emerald-100 text-emerald-800 border-emerald-300",
  low: "bg-amber-100 text-amber-800 border-amber-300",
  out: "bg-red-100 text-red-700 border-red-300",
}

/**
 * Have · Low · Over. One tap sets what is at home; Low or Over puts the item
 * in the cart. `size="lg"` adds a short hint under each choice (item details).
 */
export function StatusPicker({
  value,
  onChange,
  itemName,
  size = "sm",
  disabled = false,
  className,
}: {
  value: StockStatus
  onChange: (status: StockStatus) => void
  itemName: string
  size?: "sm" | "lg"
  disabled?: boolean
  className?: string
}) {
  if (size === "lg") {
    return (
      <div role="group" aria-label={`At home: ${itemName}`} className={cn("grid grid-cols-3 gap-2", className)}>
        {STOCK_STATUSES.map((s) => {
          const on = value === s.value
          return (
            <button
              key={s.value}
              type="button"
              aria-pressed={on}
              disabled={disabled}
              onClick={() => !on && onChange(s.value)}
              className={cn(
                "flex h-16 flex-col items-center justify-center rounded-xl border-2 transition-colors disabled:opacity-60",
                on ? ON[s.value] : "border-border bg-card text-muted-foreground hover:border-foreground/20",
              )}
            >
              <span className="text-[15px] font-bold">{s.label}</span>
              <span className="mt-0.5 text-[11px] font-medium">{s.hint}</span>
            </button>
          )
        })}
      </div>
    )
  }

  return (
    <div
      role="group"
      aria-label={`At home: ${itemName}`}
      className={cn("flex shrink-0 gap-0.5 rounded-xl bg-muted p-0.5", className)}
    >
      {STOCK_STATUSES.map((s) => {
        const on = value === s.value
        return (
          <button
            key={s.value}
            type="button"
            aria-pressed={on}
            aria-label={`${s.label}: ${itemName}`}
            disabled={disabled}
            onClick={() => !on && onChange(s.value)}
            className={cn(
              "h-9 min-w-[42px] rounded-[10px] border px-2 text-xs font-semibold transition-colors disabled:opacity-60",
              on ? ON[s.value] : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {s.label}
          </button>
        )
      })}
    </div>
  )
}
