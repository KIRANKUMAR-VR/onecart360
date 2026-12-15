'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowLeft, KeyRound, LogOut, Trash2, User } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { isNetworkError, OFFLINE_MESSAGE } from "@/lib/offline"

function messageOf(err: unknown, fallback: string): string {
  if (isNetworkError(err)) return OFFLINE_MESSAGE
  if (err && typeof err === 'object' && 'message' in err) {
    const m = String((err as { message: unknown }).message)
    if (m.includes('profiles_mobile_uq')) return 'This mobile number is already used by another account.'
    if (m) return m
  }
  return fallback
}

export default function ProfilePage() {
  const router = useRouter()
  const [userId, setUserId] = useState<string | null>(null)
  const [email, setEmail] = useState('')
  const [name, setName] = useState('')
  const [mobile, setMobile] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [pwSaving, setPwSaving] = useState(false)
  const [pwNotice, setPwNotice] = useState<string | null>(null)
  const [pwError, setPwError] = useState<string | null>(null)

  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  useEffect(() => {
    const load = async () => {
      const supabase = createClient()
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) {
        router.push('/auth/login?next=/profile')
        return
      }
      setUserId(user.id)
      setEmail(user.email ?? '')
      const { data: profile } = await supabase
        .from('profiles')
        .select('full_name, mobile')
        .eq('id', user.id)
        .maybeSingle()
      setName(profile?.full_name ?? user.user_metadata?.full_name ?? '')
      setMobile(profile?.mobile ?? '')
      setLoading(false)
    }
    void load()
  }, [router])

  const saveDetails = async () => {
    setError(null)
    setNotice(null)
    const digits = mobile.replace(/\D/g, '')
    if (mobile.trim() && digits.length < 10) {
      setError('Enter a 10-digit mobile number, or leave it empty.')
      return
    }
    if (!userId) return
    try {
      setSaving(true)
      const supabase = createClient()
      const { error: pErr } = await supabase
        .from('profiles')
        .update({ full_name: name.trim() || null, mobile: mobile.trim() || null })
        .eq('id', userId)
      if (pErr) throw pErr
      await supabase.auth.updateUser({ data: { full_name: name.trim(), phone: mobile.trim() } })
      setNotice('Saved')
      setTimeout(() => setNotice(null), 2500)
    } catch (err) {
      setError(messageOf(err, 'Could not save. Please try again.'))
    } finally {
      setSaving(false)
    }
  }

  const changePassword = async () => {
    setPwError(null)
    setPwNotice(null)
    if (newPassword.length < 8) return setPwError('Use at least 8 characters.')
    if (newPassword !== confirmPassword) return setPwError('The two passwords don’t match.')
    try {
      setPwSaving(true)
      const supabase = createClient()
      const { error } = await supabase.auth.updateUser({ password: newPassword })
      if (error) throw error
      setNewPassword('')
      setConfirmPassword('')
      setPwNotice('Password changed')
    } catch (err) {
      setPwError(messageOf(err, 'Could not change the password.'))
    } finally {
      setPwSaving(false)
    }
  }

  const deleteAccount = async () => {
    setDeleteError(null)
    try {
      setDeleting(true)
      const supabase = createClient()
      const { error } = await supabase.rpc('delete_my_account')
      if (error) throw error
      await supabase.auth.signOut()
      window.location.assign('/auth/login?deleted=1')
    } catch (err) {
      setDeleteError(messageOf(err, 'Could not delete the account.'))
      setDeleting(false)
    }
  }

  const logOut = async () => {
    await createClient().auth.signOut()
    window.location.assign('/')
  }

  return (
    <main className="min-h-screen bg-background pb-16">
      <header className="sticky top-0 z-10 border-b border-border/60 bg-background/95 backdrop-blur">
        <div className="mx-auto flex max-w-lg items-center gap-3 px-4 py-3">
          <Button asChild variant="ghost" size="icon" className="h-9 w-9 shrink-0" aria-label="Back to home">
            <Link href="/"><ArrowLeft className="h-5 w-5" /></Link>
          </Button>
          <h1 className="text-lg font-bold">Profile</h1>
        </div>
      </header>

      {loading ? (
        <div className="mx-auto flex max-w-lg flex-col gap-3 px-4 pt-4">
          {[1, 2, 3].map((i) => <div key={i} className="h-32 animate-pulse rounded-xl bg-muted" />)}
        </div>
      ) : (
        <div className="mx-auto flex max-w-lg flex-col gap-4 px-4 pt-4">
          <Card className="gap-0 p-4">
            <h2 className="flex items-center gap-2 font-semibold"><User className="h-4 w-4 text-primary" /> Your details</h2>
            <div className="mt-4 flex flex-col gap-3">
              <div>
                <Label htmlFor="p-name" className="text-xs">Name</Label>
                <Input id="p-name" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} className="mt-1" />
              </div>
              <div>
                <Label htmlFor="p-email" className="text-xs">Email</Label>
                <Input id="p-email" value={email} disabled className="mt-1 bg-muted" />
              </div>
              <div>
                <Label htmlFor="p-mobile" className="text-xs">Mobile number</Label>
                <Input
                  id="p-mobile"
                  type="tel"
                  inputMode="tel"
                  placeholder="98765 43210"
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value)}
                  className="mt-1"
                />
                <p className="mt-1 text-xs text-muted-foreground">
                  Lets you log in with your mobile number, and lets family invites sent to this number find you.
                </p>
              </div>
              {error && <p className="text-sm text-destructive">{error}</p>}
              {notice && <p className="text-sm font-medium text-primary">{notice}</p>}
              <Button onClick={saveDetails} disabled={saving}>{saving ? 'Saving…' : 'Save'}</Button>
            </div>
          </Card>

          <Card className="gap-0 p-4">
            <h2 className="flex items-center gap-2 font-semibold"><KeyRound className="h-4 w-4 text-primary" /> Change password</h2>
            <div className="mt-4 flex flex-col gap-3">
              <div>
                <Label htmlFor="p-new" className="text-xs">New password</Label>
                <Input id="p-new" type="password" autoComplete="new-password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className="mt-1" />
              </div>
              <div>
                <Label htmlFor="p-confirm" className="text-xs">Type it again</Label>
                <Input id="p-confirm" type="password" autoComplete="new-password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} className="mt-1" />
              </div>
              {pwError && <p className="text-sm text-destructive">{pwError}</p>}
              {pwNotice && <p className="text-sm font-medium text-primary">{pwNotice}</p>}
              <Button variant="outline" onClick={changePassword} disabled={pwSaving || !newPassword}>
                {pwSaving ? 'Changing…' : 'Change password'}
              </Button>
            </div>
          </Card>

          <Card className="gap-0 p-4">
            <Button variant="outline" onClick={logOut}><LogOut className="mr-2 h-4 w-4" /> Log out</Button>
          </Card>

          <Card className="gap-0 border-destructive/30 p-4">
            <h2 className="flex items-center gap-2 font-semibold text-destructive"><Trash2 className="h-4 w-4" /> Delete account</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Your account is kept for 30 days in case you change your mind — just log in again to restore it. After that it is removed for good.
            </p>
            <ul className="mt-2 list-disc pl-5 text-sm text-muted-foreground">
              <li>Homes only you use are deleted with your account (and come back if you restore it).</li>
              <li>You leave homes owned by others; you would need a new invite to rejoin.</li>
              <li>If you own a home others use, make someone else the owner first on the Family page.</li>
            </ul>
            {deleteError && <p className="mt-3 text-sm text-destructive">{deleteError}</p>}
            <Button variant="outline" className="mt-3 border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={() => setDeleteOpen(true)}>
              Delete my account
            </Button>
          </Card>
        </div>
      )}

      <AlertDialog open={deleteOpen} onOpenChange={(o) => !o && !deleting && setDeleteOpen(false)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete your account?</AlertDialogTitle>
            <AlertDialogDescription>
              You will be logged out. You can restore your account by logging in within 30 days.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Keep my account</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => { e.preventDefault(); void deleteAccount().then(() => setDeleteOpen(false)) }}
              disabled={deleting}
              className="bg-destructive text-white hover:bg-destructive/90"
            >
              {deleting ? 'Deleting…' : 'Delete account'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </main>
  )
}
