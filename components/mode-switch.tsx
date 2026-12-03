"use client"

import Link from "next/link"
import { Home, Store } from "lucide-react"
import { useHome } from "@/contexts/home-context"
import { cn } from "@/lib/utils"

/**
 * "My home / My store" switch for people who run a shop and also use
 * OneCart360 for their own family. Hidden for everyone else.
 */
export function ModeSwitch({ active, className }: { active: "home" | "store"; className?: string }) {
  const { myStore, homes } = useHome()
  if (!myStore || homes.length === 0) return null

  const tab = (mode: "home" | "store", href: string, label: string, Icon: typeof Home) => (
    <Link
      href={href}
      aria-current={active === mode ? "page" : undefined}
      className={cn(
        "flex flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors",
        active === mode ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
      )}
    >
      <Icon className="h-3.5 w-3.5" />
      {label}
    </Link>
  )

  return (
    <div className={cn("flex rounded-lg bg-muted p-1", className)} role="navigation" aria-label="Switch between your home and your store">
      {tab("home", "/", "My home", Home)}
      {tab("store", "/store", "My store", Store)}
    </div>
  )
}
