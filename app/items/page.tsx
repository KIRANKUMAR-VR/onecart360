"use client"

import { useState } from "react"
import Link from "next/link"
import { ArrowLeft, Package, Pencil } from "lucide-react"
import { useItems } from "@/contexts/items-context"
import { ItemThumb } from "@/components/item-thumb"
import { ViewToggle } from "@/components/view-toggle"
import { useViewMode } from "@/lib/view-mode"
import { AddItemForm } from "@/components/add-item-form"
import { ImportItems } from "@/components/import-items"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Separator } from "@/components/ui/separator"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Empty, EmptyMedia, EmptyHeader, EmptyTitle, EmptyDescription } from "@/components/ui/empty"
import type { PantryItemData } from "@/components/pantry-item"
import { ItemSheet } from "@/components/item-sheet"
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { statusLabel } from "@/lib/catalogue"
import { statusOf } from "@/contexts/items-context"
import { friendlyError } from "@/lib/offline"

export default function ItemsPage() {
  const { items, addItem, addItems, updateItem, deleteItem, isLoading, error } = useItems()
  const [editingItem, setEditingItem] = useState<PantryItemData | null>(null)
  const [view, setView] = useViewMode("items", "list")
  const [openItemId, setOpenItemId] = useState<string | null>(null)
  const openItem = openItemId ? items.find((i) => i.id === openItemId) ?? null : null
  const [confirmDelete, setConfirmDelete] = useState<PantryItemData | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)
  const [apiError, setApiError] = useState<string | null>(null)

  const handleAddOrUpdate = async (
    name: string,
    quantity: number,
    unit: string,
    category: string,
    productId?: string,
    levels?: { lowLevel?: number | null; targetLevel?: number | null; buyQuantity?: number | null },
  ) => {
    try {
      setApiError(null)
      if (editingItem) {
        await updateItem(editingItem.id, name, quantity, unit, category)
        setEditingItem(null)
      } else {
        await addItem(name, quantity, unit, category, productId, levels)
      }
    } catch (err) {
      const message = friendlyError(err, 'An error occurred')
      setApiError(message)
    }
  }

  const handleEdit = (item: PantryItemData) => {
    setOpenItemId(item.id)
    setApiError(null)
  }

  const handleCancelEdit = () => {
    setEditingItem(null)
    setApiError(null)
  }

  const handleDelete = async () => {
    if (!confirmDelete) return
    const id = confirmDelete.id
    try {
      setApiError(null)
      setIsDeleting(true)
      await deleteItem(id)
      if (editingItem?.id === id) setEditingItem(null)
      setConfirmDelete(null)
    } catch (err) {
      setApiError(friendlyError(err, 'Failed to delete item'))
      setConfirmDelete(null)
    } finally {
      setIsDeleting(false)
    }
  }

  return (
    <main className="min-h-screen pb-8">
      <header className="sticky top-0 z-10 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60 border-b">
        <div className="max-w-lg mx-auto px-4 py-4">
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="icon" asChild>
              <Link href="/" aria-label="Back to dashboard">
                <ArrowLeft className="h-5 w-5" />
              </Link>
            </Button>
            <div>
              <h1 className="text-xl font-semibold">Manage Items</h1>
              <p className="text-sm text-muted-foreground">
                Add anything you keep at home
              </p>
            </div>
          </div>
        </div>
      </header>

      <div className="max-w-lg mx-auto px-4 pt-6">
        {(error || apiError) && (
          <Card className="mb-4 border-destructive/50 bg-destructive/10">
            <CardContent className="p-4">
              <p className="text-sm text-destructive">{error || apiError}</p>
            </CardContent>
          </Card>
        )}
        
        <Card className="mb-6">
          <CardHeader className="pb-4">
            <CardTitle className="text-lg">
              {editingItem ? "Update Item" : "Add New Items"}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {editingItem ? (
              <AddItemForm
                onAdd={handleAddOrUpdate}
                editingItem={editingItem}
                onCancel={handleCancelEdit}
              />
            ) : (
              <Tabs defaultValue="single" className="w-full">
                <TabsList className="grid w-full mb-4 grid-cols-2">
                  <TabsTrigger value="single">Add Single</TabsTrigger>
                  <TabsTrigger value="import">Import</TabsTrigger>
                </TabsList>
                <TabsContent value="single">
                  <AddItemForm
                    onAdd={handleAddOrUpdate}
                    editingItem={editingItem}
                    onCancel={undefined}
                  />
                </TabsContent>
                <TabsContent value="import">
                  <ImportItems
                    onImport={(list) =>
                      addItems(list.map((i) => ({ ...i, buyQuantity: i.quantity > 0 ? i.quantity : null })))
                    }
                  />
                </TabsContent>
              </Tabs>
            )}
          </CardContent>
        </Card>

        <Separator className="my-6" />

        <section aria-label="Added items">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 className="text-lg font-semibold">
              Added Items ({items.length})
            </h2>
            {items.length > 0 && <ViewToggle value={view} onChange={setView} />}
          </div>

          {items.length === 0 ? (
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <Package className="size-5" />
                </EmptyMedia>
                <EmptyTitle>No items yet</EmptyTitle>
                <EmptyDescription>
                  Add your first item using the form above.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : view === "grid" ? (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {items.map((item) => (
                <div
                  key={item.id}
                  className={`flex flex-col rounded-2xl border bg-card p-2 shadow-sm ${
                    editingItem?.id === item.id ? "ring-2 ring-primary" : ""
                  } ${!item.inStock ? "border-yellow-200 bg-yellow-50/60" : "border-border/60"}`}
                >
                  <div className="relative">
                    <ItemThumb productId={item.productId} name={item.name} category={item.category} className="aspect-square h-auto w-full rounded-xl" />
                    {!item.inStock && (
                      <span className="absolute left-1.5 top-1.5 rounded-full border border-yellow-200 bg-yellow-100 px-1.5 py-0.5 text-[10px] font-semibold text-yellow-800">
                        {statusLabel(statusOf(item))}
                      </span>
                    )}
                  </div>
                  <p className="mt-1.5 line-clamp-2 text-[13px] font-semibold leading-tight">{item.name}</p>
                  <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                    {item.category}
                  </p>
                  <div className="mt-auto flex items-center gap-1 pt-2">
                    {!item.productId && (
                      <Button variant="outline" size="sm" className="h-8 flex-1 px-2" onClick={() => handleEdit(item)}>
                        <Pencil className="h-3.5 w-3.5 mr-1" />
                        Edit
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-8 px-2 text-destructive hover:text-destructive hover:bg-destructive/10"
                      onClick={() => setConfirmDelete(item)}
                      aria-label={`Delete ${item.name}`}
                    >
                      Delete
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {items.map((item) => (
                <Card
                  key={item.id}
                  className={`transition-colors ${
                    editingItem?.id === item.id ? "ring-2 ring-primary" : ""
                  }`}
                >
                  <CardContent className="p-4">
                    <div className="flex items-center justify-between gap-3">
                      <ItemThumb productId={item.productId} name={item.name} category={item.category} />
                      <div className="flex-1 min-w-0">
                        <p className="font-medium truncate">{item.name}</p>
                        <div className="flex flex-wrap items-center gap-2 mt-1">
                          <Badge variant="outline" className="text-xs">
                            {item.category}
                          </Badge>
                          {!item.inStock && (
                            <Badge variant="outline" className="text-xs border-yellow-300 bg-yellow-50 text-yellow-800">
                              {statusLabel(statusOf(item))}
                            </Badge>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 ml-4">
                        {!item.productId && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleEdit(item)}
                          >
                            <Pencil className="h-3.5 w-3.5 mr-1" />
                            Edit
                          </Button>
                        )}
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-destructive hover:text-destructive hover:bg-destructive/10"
                          onClick={() => setConfirmDelete(item)}
                        >
                          Delete
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </section>
      </div>

      <ItemSheet item={openItem} onClose={() => setOpenItemId(null)} />

      <AlertDialog open={confirmDelete !== null} onOpenChange={(open) => !open && !isDeleting && setConfirmDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {confirmDelete?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              It will be removed for everyone in this home, along with its place in the cart and any regular schedule. This can&apos;t be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeleting}>Keep it</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => { e.preventDefault(); void handleDelete() }}
              disabled={isDeleting}
              className="bg-destructive text-white hover:bg-destructive/90"
            >
              {isDeleting ? "Deleting…" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </main>
  )
}
