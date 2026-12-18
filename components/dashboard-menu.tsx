'use client'

import { ListChecks, Menu, LogOut, User, Users, Home, ShieldCheck, ShoppingCart, History, Plus, Receipt, Settings, Store, Send, Share2, ScanLine } from 'lucide-react'
import { SHARE_URL, shareApp } from '@/lib/share-app'
import { useHome } from '@/contexts/home-context'
import { useState } from 'react'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { createClient } from '@/lib/supabase/client'
import { useRouter } from 'next/navigation'
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet'

export function DashboardMenu() {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const { isAdmin, myStore } = useHome()
  const [shareNote, setShareNote] = useState<string | null>(null)

  const handleShare = async () => {
    const result = await shareApp()
    if (result === 'copied') setShareNote('Link copied — paste it in any chat')
    else if (result === 'failed') setShareNote(SHARE_URL)
    else setShareNote(null)
  }

  const handleLogout = async () => {
    const supabase = createClient()
    await supabase.auth.signOut()
    setOpen(false)
    router.push('/auth/login')
  }

  return (
    <Sheet open={open} onOpenChange={(v) => { setOpen(v); if (!v) setShareNote(null) }}>
      <SheetTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className="h-9 w-9 p-0"
          aria-label="Menu"
        >
          <Menu className="h-4 w-4" />
        </Button>
      </SheetTrigger>
      <SheetContent side="right" className="w-64 overflow-y-auto sm:w-80">
        <SheetHeader className="mb-6">
          <SheetTitle>Menu</SheetTitle>
        </SheetHeader>
        
        <div className="flex flex-col gap-1">
          <Link
            href="/cart"
            onClick={() => setOpen(false)}
            className="flex items-center gap-3 px-4 py-3 rounded-lg hover:bg-accent transition-colors text-foreground"
          >
            <ShoppingCart className="h-5 w-5 text-primary" />
            <span className="font-medium">Shopping cart</span>
          </Link>

          <Link
            href="/items"
            onClick={() => setOpen(false)}
            className="flex items-center gap-3 px-4 py-3 rounded-lg hover:bg-accent transition-colors text-foreground"
          >
            <Plus className="h-5 w-5 text-primary" />
            <span className="font-medium">Add items</span>
          </Link>

          <Link
            href="/my-items"
            onClick={() => setOpen(false)}
            className="flex items-center gap-3 px-4 py-3 rounded-lg hover:bg-accent transition-colors text-foreground"
          >
            <ListChecks className="h-5 w-5 text-primary" />
            <span className="font-medium">Your items</span>
          </Link>

          <Link
            href="/purchases/new"
            onClick={() => setOpen(false)}
            className="flex items-center gap-3 px-4 py-3 rounded-lg hover:bg-accent transition-colors text-foreground"
          >
            <ScanLine className="h-5 w-5 text-primary" />
            <span className="font-medium">Scan a bill</span>
          </Link>

          <Link
            href="/purchases"
            onClick={() => setOpen(false)}
            className="flex items-center gap-3 px-4 py-3 rounded-lg hover:bg-accent transition-colors text-foreground"
          >
            <Receipt className="h-5 w-5 text-primary" />
            <span className="font-medium">Purchase history</span>
          </Link>

          <Link
            href="/stores"
            onClick={() => setOpen(false)}
            className="flex items-center gap-3 px-4 py-3 rounded-lg hover:bg-accent transition-colors text-foreground"
          >
            <Store className="h-5 w-5 text-primary" />
            <span className="font-medium">Stores near you</span>
          </Link>

          <Link
            href="/orders"
            onClick={() => setOpen(false)}
            className="flex items-center gap-3 px-4 py-3 rounded-lg hover:bg-accent transition-colors text-foreground"
          >
            <Send className="h-5 w-5 text-primary" />
            <span className="font-medium">Store orders</span>
          </Link>

          <Link
            href="/activity"
            onClick={() => setOpen(false)}
            className="flex items-center gap-3 px-4 py-3 rounded-lg hover:bg-accent transition-colors text-foreground"
          >
            <History className="h-5 w-5 text-primary" />
            <span className="font-medium">Activity</span>
          </Link>

          <Link
            href="/family"
            onClick={() => setOpen(false)}
            className="flex items-center gap-3 px-4 py-3 rounded-lg hover:bg-accent transition-colors text-foreground"
          >
            <Users className="h-5 w-5 text-primary" />
            <span className="font-medium">Family members</span>
          </Link>

          <Link
            href="/homes/settings"
            onClick={() => setOpen(false)}
            className="flex items-center gap-3 px-4 py-3 rounded-lg hover:bg-accent transition-colors text-foreground"
          >
            <Settings className="h-5 w-5 text-primary" />
            <span className="font-medium">Home settings</span>
          </Link>

          <Link
            href="/homes/new"
            onClick={() => setOpen(false)}
            className="flex items-center gap-3 px-4 py-3 rounded-lg hover:bg-accent transition-colors text-foreground"
          >
            <Home className="h-5 w-5 text-primary" />
            <span className="font-medium">Create another home</span>
          </Link>

          {isAdmin && (
            <Link
              href="/admin"
              onClick={() => setOpen(false)}
              className="flex items-center gap-3 px-4 py-3 rounded-lg hover:bg-accent transition-colors text-foreground"
            >
              <ShieldCheck className="h-5 w-5 text-primary" />
              <span className="font-medium">Admin</span>
            </Link>
          )}

          <Link
            href="/profile"
            onClick={() => setOpen(false)}
            className="flex items-center gap-3 px-4 py-3 rounded-lg hover:bg-accent transition-colors text-foreground"
          >
            <User className="h-5 w-5 text-primary" />
            <span className="font-medium">Profile</span>
          </Link>
          
          {myStore && (
            <Link
              href="/store"
              onClick={() => setOpen(false)}
              className="flex items-center gap-3 px-4 py-3 rounded-lg hover:bg-accent transition-colors text-foreground"
            >
              <Store className="h-5 w-5 text-primary" />
              <span className="font-medium">{myStore.status === 'approved' ? 'Switch to my store' : 'My store'}</span>
            </Link>
          )}

          <button
            onClick={handleShare}
            className="flex items-center gap-3 px-4 py-3 rounded-lg hover:bg-accent transition-colors text-foreground text-left"
          >
            <Share2 className="h-5 w-5 text-primary" />
            <span className="min-w-0">
              <span className="block font-medium">Share OneCart360</span>
              {shareNote && <span className="block break-all text-xs text-muted-foreground">{shareNote}</span>}
            </span>
          </button>

          <a
            href="mailto:support@onecart360.com"
            className="flex items-center gap-3 px-4 py-3 rounded-lg hover:bg-accent transition-colors text-muted-foreground text-sm"
          >
            <span>Help: support@onecart360.com</span>
          </a>

          <div className="my-2 h-px bg-border" />

          <button
            onClick={handleLogout}
            className="flex items-center gap-3 px-4 py-3 rounded-lg hover:bg-destructive/10 transition-colors text-destructive font-medium"
          >
            <LogOut className="h-5 w-5" />
            <span>Logout</span>
          </button>
        </div>
      </SheetContent>
    </Sheet>
  )
}

