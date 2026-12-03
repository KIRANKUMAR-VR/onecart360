"use client"

import { useHome } from "@/contexts/home-context"
import { StoreDashboard } from "@/components/store/store-dashboard"
import { StoreProfile } from "@/components/store/store-profile"

// Approved shops get their order dashboard; everyone else sees the join form
// or their store's review status.
export default function MyStorePage() {
  const { myStore, isLoading } = useHome()
  if (isLoading && !myStore) {
    return (
      <main className="mx-auto max-w-lg px-4 pt-6">
        <div className="h-64 animate-pulse rounded-xl bg-muted" />
      </main>
    )
  }
  if (myStore?.status === "approved") return <StoreDashboard />
  return <StoreProfile />
}
