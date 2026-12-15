"use client"

import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ArrowLeft, Copy, Crown, MessageCircle, Pencil, Trash2, UserPlus } from "lucide-react"
import { useHome } from "@/contexts/home-context"
import { createClient } from "@/lib/supabase/client"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { friendlyError, isNetworkError, OFFLINE_MESSAGE } from "@/lib/offline"

type Status = "invited" | "active" | "no_app" | "removed"

interface Member {
  id: string
  user_id: string | null
  name: string
  mobile: string | null
  email: string | null
  status: Status
  can_place_orders: boolean
}

const STATUS_LABEL: Record<Status, string> = {
  active: "Active",
  invited: "Invited",
  no_app: "Doesn't use the app",
  removed: "Removed",
}

type Confirm =
  | { kind: "remove"; member: Member }
  | { kind: "transfer"; member: Member }
  | { kind: "leave" }
  | null

function errorText(err: unknown, fallback: string) {
  if (isNetworkError(err)) return OFFLINE_MESSAGE
  if (err && typeof err === "object" && "message" in err) {
    const m = String((err as { message: unknown }).message)
    if (m.includes("home_members_mobile_uq")) return "That mobile number is already registered in this home."
    if (m.includes("home_members_email_uq")) return "That email is already registered in this home."
    return m
  }
  return fallback
}

export default function FamilyPage() {
  const router = useRouter()
  const { currentHome, isOwner, userId, reloadHomes } = useHome()
  const [members, setMembers] = useState<Member[]>([])
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState<Confirm>(null)
  const [inviteLink, setInviteLink] = useState<{ memberName: string; url: string } | null>(null)

  // Add-member form
  const [name, setName] = useState("")
  const [mobile, setMobile] = useState("")
  const [email, setEmail] = useState("")
  const [usesApp, setUsesApp] = useState(true)
  const [canOrder, setCanOrder] = useState(false)

  // Edit-member form (one member at a time)
  const [editing, setEditing] = useState<{ id: string; name: string; mobile: string; email: string } | null>(null)

  const homeId = currentHome?.id

  const load = useCallback(async () => {
    if (!homeId) return
    const supabase = createClient()
    const { data, error } = await supabase
      .from("home_members")
      .select("id, user_id, name, mobile, email, status, can_place_orders")
      .eq("home_id", homeId)
      .neq("status", "removed")
      .order("created_at")
    if (error) setError(friendlyError(error, error.message))
    else setMembers((data ?? []) as Member[])
  }, [homeId])

  useEffect(() => {
    void load()
  }, [load])

  const run = async (fn: () => Promise<void>) => {
    try {
      setBusy(true)
      setError(null)
      setNotice(null)
      await fn()
    } catch (err) {
      setError(errorText(err, "Something went wrong"))
    } finally {
      setBusy(false)
    }
  }

  const addMember = (e: React.FormEvent) => {
    e.preventDefault()
    if (!homeId || !name.trim()) return
    if (usesApp && !mobile.trim() && !email.trim()) {
      setError("Add a mobile number or email so they can join with it.")
      return
    }
    void run(async () => {
      const supabase = createClient()
      const { data: added, error } = await supabase.from("home_members").insert({
        home_id: homeId,
        name: name.trim(),
        // Members without the app are stored by name only until invited.
        mobile: usesApp ? mobile.trim() || null : null,
        email: usesApp ? email.trim().toLowerCase() || null : null,
        status: usesApp ? "invited" : "no_app",
        can_place_orders: canOrder,
      }).select("id, name").single()
      if (error) throw error
      setName("")
      setMobile("")
      setEmail("")
      setCanOrder(false)
      if (usesApp && added) {
        const sent = await sendInvite(added.id, added.name)
        setNotice(sent.emailed ? "Member added. Invite sent by email. You can also share the link below." : "Member added. Share their invite link below.")
      } else {
        setNotice("Member added.")
      }
      await load()
    })
  }

  // Creates a fresh invite link and emails it when the member has an email.
  const sendInvite = async (memberId: string, memberName: string) => {
    const res = await fetch("/api/invite-member", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ memberId }),
    })
    const body = (await res.json().catch(() => ({}))) as { url?: string; emailed?: boolean; emailError?: string | null; error?: string }
    if (!res.ok || !body.url) throw new Error(body.error ?? "Could not create the invite")
    setInviteLink({ memberName, url: body.url })
    if (body.emailError) setError(body.emailError)
    return { emailed: Boolean(body.emailed) }
  }

  const shareInvite = (m: Member) =>
    run(async () => {
      const sent = await sendInvite(m.id, m.name)
      if (sent.emailed) setNotice(`Invite emailed to ${m.email}.`)
    })

  const saveEdit = (m: Member) => {
    if (!editing) return
    const newName = editing.name.trim()
    if (!newName) {
      setError("Enter a name.")
      return
    }
    const contactEditable = m.status !== "active"
    const newMobile = editing.mobile.trim() || null
    const newEmail = editing.email.trim().toLowerCase() || null
    void run(async () => {
      const supabase = createClient()
      const changes: Record<string, unknown> = { name: newName }
      if (contactEditable) {
        changes.mobile = newMobile
        changes.email = newEmail
        // Adding contact details lets them be invited; removing them all means name only.
        changes.status = newMobile || newEmail ? "invited" : "no_app"
      }
      const { error } = await supabase.from("home_members").update(changes).eq("id", m.id)
      if (error) throw error
      setEditing(null)
      setNotice(
        contactEditable && (newMobile !== m.mobile || newEmail !== m.email) && (newMobile || newEmail)
          ? `${newName}'s details were updated. Share a new invite link so they can join with them.`
          : `${newName}'s details were updated.`,
      )
      await load()
    })
  }

  const setOrders = (m: Member, value: boolean) =>
    run(async () => {
      const supabase = createClient()
      const { error } = await supabase.from("home_members").update({ can_place_orders: value }).eq("id", m.id)
      if (error) throw error
      await load()
    })

  const doConfirmed = () => {
    const c = confirm
    setConfirm(null)
    if (!c || !homeId) return
    void run(async () => {
      const supabase = createClient()
      if (c.kind === "remove") {
        const { error } = await supabase.from("home_members").update({ status: "removed" }).eq("id", c.member.id)
        if (error) throw error
        setNotice(`${c.member.name} was removed. Items they added stay in the home.`)
        await load()
      } else if (c.kind === "transfer") {
        const { error } = await supabase.rpc("transfer_ownership", { p_home_id: homeId, p_member_id: c.member.id })
        if (error) throw error
        await reloadHomes()
        setNotice(`${c.member.name} is now the owner.`)
        await load()
      } else {
        const { error } = await supabase.rpc("leave_home", { p_home_id: homeId })
        if (error) throw error
        await reloadHomes()
        router.push("/")
      }
    })
  }

  const whatsappHref = inviteLink
    ? `https://wa.me/?text=${encodeURIComponent(
        `You're invited to join our home "${currentHome?.name ?? ""}" on OneCart360, so we can track what we have at home together. Open this link and sign in with the email or mobile number I registered for you: ${inviteLink.url}`,
      )}`
    : "#"

  if (!currentHome) {
    return (
      <main className="min-h-screen flex items-center justify-center px-4">
        <p className="text-sm text-muted-foreground">
          Create a home first. <Link className="underline" href="/homes/new">Create a home</Link>
        </p>
      </main>
    )
  }

  return (
    <main className="min-h-screen pb-10">
      <header className="sticky top-0 z-10 bg-background/95 backdrop-blur border-b">
        <div className="max-w-lg mx-auto px-4 py-4 flex items-center gap-3">
          <Button variant="ghost" size="icon" asChild>
            <Link href="/" aria-label="Back">
              <ArrowLeft className="h-5 w-5" />
            </Link>
          </Button>
          <div>
            <h1 className="text-xl font-semibold">Family members</h1>
            <p className="text-sm text-muted-foreground">{currentHome.name}</p>
          </div>
        </div>
      </header>

      <div className="max-w-lg mx-auto px-4 pt-6 flex flex-col gap-4">
        {error && <p className="text-sm text-destructive bg-destructive/10 border border-destructive/40 rounded-md p-3">{error}</p>}
        {notice && <p className="text-sm text-primary bg-primary/10 border border-primary/30 rounded-md p-3">{notice}</p>}

        {inviteLink && (
          <Card className="border-primary/40">
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Invite link for {inviteLink.memberName}</CardTitle>
              <CardDescription>Valid for 7 days. Only the email or mobile you registered can use it.</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-2">
              <Input readOnly value={inviteLink.url} onFocus={(e) => e.currentTarget.select()} />
              <div className="flex gap-2">
                <Button asChild className="flex-1">
                  <a href={whatsappHref} target="_blank" rel="noopener noreferrer">
                    <MessageCircle className="h-4 w-4 mr-2" /> Share on WhatsApp
                  </a>
                </Button>
                <Button
                  variant="outline"
                  className="flex-1"
                  onClick={() => {
                    void navigator.clipboard?.writeText(inviteLink.url)
                    setNotice("Link copied.")
                  }}
                >
                  <Copy className="h-4 w-4 mr-2" /> Copy link
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">In this home</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col divide-y">
            {members.map((m) => {
              const isHomeOwner = m.user_id !== null && m.user_id === currentHome.ownerId
              const isMe = m.user_id !== null && m.user_id === userId
              return (
                <div key={m.id} className="py-3 flex flex-col gap-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-medium flex items-center gap-1.5">
                        {m.name}
                        {isMe && <span className="text-xs text-muted-foreground">(you)</span>}
                        {isHomeOwner && <Crown className="h-3.5 w-3.5 text-amber-500" aria-label="Owner" />}
                      </p>
                      <p className="text-xs text-muted-foreground truncate">
                        {[m.mobile, m.email].filter(Boolean).join(" · ") || "No contact details"}
                      </p>
                    </div>
                    <Badge variant={m.status === "active" ? "default" : "secondary"}>
                      {isHomeOwner ? "Owner" : STATUS_LABEL[m.status]}
                    </Badge>
                  </div>

                  {isOwner && !isHomeOwner && editing?.id === m.id && (
                    <div className="flex flex-col gap-2 rounded-lg border border-border p-3">
                      <div className="flex flex-col gap-1.5">
                        <Label htmlFor={`e-name-${m.id}`} className="text-xs">Name</Label>
                        <Input id={`e-name-${m.id}`} value={editing.name} maxLength={60} onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
                      </div>
                      {m.status !== "active" ? (
                        <>
                          <div className="flex flex-col gap-1.5">
                            <Label htmlFor={`e-mobile-${m.id}`} className="text-xs">Mobile number</Label>
                            <Input id={`e-mobile-${m.id}`} type="tel" inputMode="tel" placeholder="+91 98765 43210" value={editing.mobile} onChange={(e) => setEditing({ ...editing, mobile: e.target.value })} />
                          </div>
                          <div className="flex flex-col gap-1.5">
                            <Label htmlFor={`e-email-${m.id}`} className="text-xs">Email</Label>
                            <Input id={`e-email-${m.id}`} type="email" value={editing.email} onChange={(e) => setEditing({ ...editing, email: e.target.value })} />
                          </div>
                          <p className="text-xs text-muted-foreground">Leave both empty if they won&apos;t use the app.</p>
                        </>
                      ) : (
                        <p className="text-xs text-muted-foreground">{m.name} has joined, so they sign in with their own account. Only the name can be changed here.</p>
                      )}
                      <div className="flex gap-2">
                        <Button size="sm" onClick={() => saveEdit(m)} disabled={busy}>Save</Button>
                        <Button size="sm" variant="ghost" onClick={() => setEditing(null)} disabled={busy}>Cancel</Button>
                      </div>
                    </div>
                  )}

                  {isOwner && !isHomeOwner && editing?.id !== m.id && (
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                      <label className="flex items-center gap-2 text-sm">
                        <Switch checked={m.can_place_orders} onCheckedChange={(v) => setOrders(m, v)} disabled={busy} />
                        Can place orders
                      </label>
                      {m.status !== "active" && (
                        <Button size="sm" variant="outline" onClick={() => shareInvite(m)} disabled={busy || (!m.mobile && !m.email)}>
                          <UserPlus className="h-3.5 w-3.5 mr-1" /> {m.status === "invited" ? "Send invite again" : "Invite to the app"}
                        </Button>
                      )}
                      {m.status === "active" && (
                        <Button size="sm" variant="ghost" onClick={() => setConfirm({ kind: "transfer", member: m })} disabled={busy}>
                          Make owner
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setEditing({ id: m.id, name: m.name, mobile: m.mobile ?? "", email: m.email ?? "" })}
                        disabled={busy}
                      >
                        <Pencil className="h-3.5 w-3.5 mr-1" /> Edit
                      </Button>
                      <Button size="sm" variant="ghost" className="text-destructive" onClick={() => setConfirm({ kind: "remove", member: m })} disabled={busy}>
                        <Trash2 className="h-3.5 w-3.5 mr-1" /> Remove
                      </Button>
                    </div>
                  )}
                </div>
              )
            })}
          </CardContent>
        </Card>

        {isOwner ? (
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Add a family member</CardTitle>
              <CardDescription>They join with the mobile number or email you enter here.</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={addMember} className="flex flex-col gap-3">
                <div className="flex flex-col gap-2">
                  <Label htmlFor="m-name">Name</Label>
                  <Input id="m-name" value={name} onChange={(e) => setName(e.target.value)} required maxLength={60} />
                </div>
                <label className="flex items-center gap-2 text-sm">
                  <Switch checked={usesApp} onCheckedChange={setUsesApp} />
                  Will use the app
                </label>
                {usesApp && (
                  <>
                    <div className="flex flex-col gap-2">
                      <Label htmlFor="m-mobile">Mobile number</Label>
                      <Input id="m-mobile" type="tel" inputMode="tel" placeholder="+91 98765 43210" value={mobile} onChange={(e) => setMobile(e.target.value)} />
                    </div>
                    <div className="flex flex-col gap-2">
                      <Label htmlFor="m-email">Email</Label>
                      <Input id="m-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
                    </div>
                  </>
                )}
                <label className="flex items-center gap-2 text-sm">
                  <Switch checked={canOrder} onCheckedChange={setCanOrder} />
                  Can place orders (share the cart with stores, buy online)
                </label>
                <Button type="submit" disabled={busy || !name.trim()}>
                  Add member
                </Button>
              </form>
            </CardContent>
          </Card>
        ) : (
          <Button variant="outline" className="text-destructive" onClick={() => setConfirm({ kind: "leave" })} disabled={busy}>
            Leave this home
          </Button>
        )}
      </div>

      <AlertDialog open={confirm !== null} onOpenChange={(open) => !open && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirm?.kind === "remove" && `Remove ${confirm.member.name}?`}
              {confirm?.kind === "transfer" && `Make ${confirm.member.name} the owner?`}
              {confirm?.kind === "leave" && "Leave this home?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirm?.kind === "remove" && "They lose access at once. Items they added stay in the home."}
              {confirm?.kind === "transfer" && "They will manage members and the home. You stay as a member."}
              {confirm?.kind === "leave" && "You will no longer see this home. Items you added stay."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={doConfirmed}>Confirm</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </main>
  )
}
