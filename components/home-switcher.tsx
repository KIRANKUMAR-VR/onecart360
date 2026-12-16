"use client"

import Link from "next/link"
import { Check, ChevronDown, Plus } from "lucide-react"
import { useHome } from "@/contexts/home-context"
import { HomeAvatar } from "@/components/home-avatar"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

/** The current home's name; tapping it switches homes or creates a new one. */
export function HomeSwitcher() {
  const { homes, currentHome, selectHome } = useHome()

  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="flex items-center gap-1 min-w-0 text-left text-lg font-bold text-foreground leading-tight focus:outline-none">
        {currentHome && <HomeAvatar name={currentHome.name} photoPath={currentHome.photoPath} className="mr-1 h-7 w-7 text-xs" />}
        <span className="truncate">{currentHome?.name ?? "OneCart360"}</span>
        <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-56">
        <DropdownMenuLabel>Your homes</DropdownMenuLabel>
        {homes.map((home) => (
          <DropdownMenuItem key={home.id} onSelect={() => selectHome(home.id)}>
            <HomeAvatar name={home.name} photoPath={home.photoPath} className="h-6 w-6 text-[11px]" />
            <span className="flex-1 truncate">{home.name}</span>
            {home.id === currentHome?.id && <Check className="h-4 w-4 text-primary" />}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/homes/new">
            <Plus className="h-4 w-4" />
            Create another home
          </Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
