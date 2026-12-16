"use client"

import { LayoutGrid, List } from "lucide-react"
import type { ViewMode } from "@/lib/view-mode"
import { cn } from "@/lib/utils"

/** Small list / grid switch shown above product lists. */
export function ViewToggle({ value, onChange, className }: { value: ViewMode; onChange: (v: ViewMode) => void; className?: string }) {
  const btn = (mode: ViewMode, label: string, Icon: typeof List) => (
    <button
      type="button"
      onClick={() => onChange(mode)}
      aria-label={label}
      aria-pressed={value === mode}
      title={label}
      className={cn(
        "flex h-9 w-9 items-center justify-center transition-colors",
        value === mode ? "bg-primary text-primary-foreground" : "bg-card text-muted-foreground hover:text-foreground",
      )}
    >
      <Icon className="h-4 w-4" />
    </button>
  )
  return (
    <div className={cn("flex shrink-0 overflow-hidden rounded-xl border border-border/60", className)}>
      {btn("list", "List view", List)}
      {btn("grid", "Grid view", LayoutGrid)}
    </div>
  )
}
