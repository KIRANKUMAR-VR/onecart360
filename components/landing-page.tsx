'use client'

import Link from 'next/link'
import { ArrowRight, Archive, BellRing, Check, ChevronRight, ClipboardList, FileText, Home, House, KeyRound, Sofa, Wrench, ShieldCheck, Sparkles, Refrigerator, UsersRound } from 'lucide-react'
import { Button } from '@/components/ui/button'

const audiences = [
  { icon: House, title: 'Homeowners', copy: 'Keep appliances, home assets, warranties, maintenance and documents organized.' },
  { icon: KeyRound, title: 'Renters', copy: 'Track your belongings, purchase records and warranties wherever you live.' },
  { icon: UsersRound, title: 'Landlords', copy: 'Organize property assets, equipment, maintenance records and important documents.' },
]

const problems = [
  { icon: FileText, copy: 'Lost purchase bills and invoices' },
  { icon: BellRing, copy: 'Forgotten warranty expiry dates' },
  { icon: Archive, copy: 'Untracked appliances and belongings' },
  { icon: Wrench, copy: 'Missed maintenance and servicing' },
  { icon: ClipboardList, copy: 'Documents scattered across devices and folders' },
]

const inventory = [
  { icon: Refrigerator, name: 'Kitchen refrigerator', detail: 'Kitchen · Warranty to 2028', tint: 'bg-emerald-50 text-emerald-700' },
  { icon: Sofa, name: 'Living room sofa', detail: 'Living room · Added recently', tint: 'bg-amber-50 text-amber-700' },
  { icon: FileText, name: 'Home insurance', detail: 'Documents · Renews in 24 days', tint: 'bg-sky-50 text-sky-700' },
]

export function LandingPage() {
  return (
    <main className="min-h-screen overflow-hidden bg-white text-foreground">
      <header className="sticky top-0 z-40 border-b border-border/70 bg-white/90 backdrop-blur-xl">
        <nav aria-label="Main navigation" className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:h-[72px] sm:px-8">
          <Link href="/" className="flex min-w-0 items-center gap-2 sm:gap-2.5" aria-label="OneCart360 home">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm sm:size-10"><Home className="size-5" /></span>
            <span className="truncate text-base font-bold tracking-tight sm:text-lg">OneCart<span className="text-primary">360</span></span>
          </Link>
          <div className="hidden items-center gap-8 md:flex">
            <a href="#for-every-home" className="text-sm font-medium text-muted-foreground transition-colors hover:text-foreground">Who it&apos;s for</a>
            <a href="#how-it-works" className="text-sm font-medium text-muted-foreground transition-colors hover:text-foreground">How it works</a>
            <a href="#why-onecart" className="text-sm font-medium text-muted-foreground transition-colors hover:text-foreground">Why OneCart360</a>
          </div>
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <Link href="/auth/login"><Button variant="outline" size="sm" className="h-9 px-3 font-semibold sm:border-transparent sm:bg-transparent sm:shadow-none">Sign in</Button></Link>
            <Link href="/auth/sign-up"><Button size="sm" className="h-9 px-3 font-semibold sm:px-4"><span className="sm:hidden">Sign up</span><span className="hidden sm:inline">Get started</span> <ChevronRight className="ml-1 hidden size-4 sm:inline" /></Button></Link>
          </div>
        </nav>
      </header>

      <section className="relative isolate border-b border-emerald-950/5 bg-[radial-gradient(ellipse_at_82%_42%,rgba(184,225,195,0.42),transparent_43%),linear-gradient(120deg,#fbfdf9_0%,#fff_60%,#fffdf4_100%)]">
        <div aria-hidden="true" className="absolute -right-40 -top-40 -z-10 size-[32rem] rounded-full border border-emerald-900/[0.04]" />
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 py-10 sm:gap-12 sm:px-8 sm:py-20 lg:grid-cols-[1.03fr_0.97fr] lg:gap-14 lg:py-24">
          <div className="max-w-2xl">
            <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-primary/15 bg-white/80 px-3.5 py-1.5 text-xs font-semibold text-primary shadow-sm">
              <Sparkles className="size-3.5" /> A calmer way to care for your home
            </div>
            <h1 className="max-w-[650px] text-balance text-[2.35rem] font-semibold leading-[1.08] min-[400px]:text-[2.8rem] tracking-[-0.045em] sm:text-6xl lg:text-[4.2rem]">
              Your Home. <span className="text-primary">Everything</span> in One Place.
            </h1>
            <p className="mt-5 max-w-xl text-pretty text-base leading-7 text-muted-foreground sm:mt-6 sm:text-lg sm:leading-8">
              Keep track of everything you own at home — appliances, furniture, electronics, documents, warranties and maintenance — all in one simple, smart platform.
            </p>
            <p className="mt-4 max-w-lg text-sm leading-6 text-muted-foreground/90">
              Never lose track of your home essentials, forget warranty dates or struggle to find important documents again. OneCart360 helps you organize, track and manage your home effortlessly.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Link href="/auth/sign-up"><Button size="lg" className="h-12 w-full px-6 text-sm font-semibold shadow-md shadow-primary/15 sm:w-auto">Create Your Home Inventory <ArrowRight className="ml-2 size-4" /></Button></Link>
              <a href="#how-it-works"><Button size="lg" variant="outline" className="h-12 w-full border-border bg-white/70 px-6 text-sm font-semibold sm:w-auto">Explore How It Works</Button></a>
            </div>
            <p className="mt-4 text-sm text-muted-foreground sm:hidden">
              Already have an account? <Link href="/auth/login" className="font-semibold text-primary underline-offset-4 hover:underline">Sign in</Link>
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-medium text-muted-foreground">
              <span className="inline-flex items-center gap-1.5"><Check className="size-3.5 text-primary" /> Your home, neatly organized</span>
              <span className="inline-flex items-center gap-1.5"><Check className="size-3.5 text-primary" /> Find details when you need them</span>
            </div>
          </div>

          <div className="relative mx-auto w-full max-w-[590px] lg:ml-auto">
            <div aria-hidden="true" className="absolute -inset-5 rounded-[2.5rem] bg-gradient-to-br from-emerald-100/70 via-white/20 to-amber-100/70 blur-2xl" />
            <div className="relative rounded-[1.75rem] border border-white bg-white/90 p-4 shadow-[0_28px_80px_-30px_rgba(17,70,43,0.28)] sm:p-6">
              <div className="flex items-center justify-between border-b border-border/70 pb-5">
                <div className="flex items-center gap-3">
                  <span className="flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary"><Home className="size-5" /></span>
                  <div><p className="text-xs text-muted-foreground">Your home</p><h2 className="font-semibold tracking-tight">Everything at a glance</h2></div>
                </div>
                <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700">All organized</span>
              </div>
              <div className="grid grid-cols-3 gap-2.5 py-5 sm:gap-3">
                {[['24', 'Home items'], ['08', 'Documents'], ['03', 'Reminders']].map(([value, label]) => <div key={label} className="rounded-xl bg-[#f7f9f6] p-3 sm:p-4"><p className="text-xl font-semibold tracking-tight sm:text-2xl">{value}</p><p className="mt-1 text-[10px] text-muted-foreground sm:text-xs">{label}</p></div>)}
              </div>
              <div className="mb-3 flex items-center justify-between"><p className="text-sm font-semibold">Recently organized</p><span className="text-xs font-medium text-primary">View all</span></div>
              <div className="flex flex-col gap-2.5">
                {inventory.map((item) => <div key={item.name} className="flex items-center gap-3 rounded-xl border border-border/60 bg-white p-3">
                  <span className={`flex size-10 shrink-0 items-center justify-center rounded-lg ${item.tint}`}><item.icon className="size-[18px]" /></span>
                  <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{item.name}</p><p className="mt-0.5 truncate text-[11px] text-muted-foreground">{item.detail}</p></div>
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground/50" />
                </div>)}
              </div>
              <div className="mt-4 flex items-center gap-3 rounded-xl border border-amber-200/70 bg-amber-50/70 p-3.5">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-amber-700"><BellRing className="size-4" /></span>
                <div><p className="text-xs font-semibold text-amber-950">A little reminder, right on time</p><p className="mt-0.5 text-[11px] text-amber-900/70">Home insurance renewal coming up</p></div>
                <ShieldCheck className="ml-auto size-4 shrink-0 text-amber-700" />
              </div>
              <div className="mt-4 flex items-center gap-2 px-1 text-[11px] text-muted-foreground"><span className="size-1.5 rounded-full bg-primary" /> Items, documents and reminders — together at last</div>
            </div>
          </div>
        </div>
      </section>

      <section id="for-every-home" className="scroll-mt-24 py-14 sm:py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-8">
          <div className="mx-auto mb-11 max-w-xl text-center">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-primary">Made for real life</p>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">Designed for Every Home</h2>
            <p className="mt-3 text-muted-foreground">Wherever you live, keep the important details close at hand.</p>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            {audiences.map(({ icon: Icon, title, copy }, index) => <article key={title} className="group rounded-2xl border border-border/70 bg-white p-6 shadow-[0_8px_32px_-24px_rgba(17,70,43,0.22)] transition-shadow hover:shadow-[0_16px_40px_-24px_rgba(17,70,43,0.25)] sm:p-7">
              <span className={`flex size-12 items-center justify-center rounded-2xl ${index === 1 ? 'bg-amber-50 text-amber-700' : 'bg-emerald-50 text-primary'}`}><Icon className="size-5" /></span>
              <h3 className="mt-5 text-lg font-semibold">{title}</h3>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">{copy}</p>
            </article>)}
          </div>
        </div>
      </section>

      <section id="why-onecart" className="scroll-mt-24 border-y border-border/50 bg-[#fafbf8] py-14 sm:py-24">
        <div className="mx-auto grid max-w-7xl gap-12 px-4 sm:px-8 lg:grid-cols-[1fr_0.9fr] lg:items-center lg:gap-20">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-primary">A home, less scattered</p>
            <h2 className="mt-3 max-w-xl text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">Everything about your home is scattered. Let&apos;s organize it.</h2>
            <p className="mt-4 max-w-lg leading-7 text-muted-foreground">The details that keep a home running shouldn&apos;t be buried in drawers, inboxes and old photos.</p>
          </div>
          <ul className="grid gap-3 sm:grid-cols-2">
            {problems.map(({ icon: Icon, copy }) => <li key={copy} className="flex items-center gap-3 rounded-xl border border-border/60 bg-white p-4 text-sm font-medium leading-5 shadow-sm"><span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-700"><Icon className="size-4" /></span>{copy}</li>)}
          </ul>
        </div>
        <div className="mx-auto mt-14 max-w-4xl px-4 text-center sm:px-8">
          <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-sm"><Home className="size-5" /></span>
          <h3 className="mt-4 text-2xl font-semibold tracking-tight sm:text-3xl">OneCart360 brings it all together.</h3>
          <p className="mx-auto mt-2 max-w-xl text-muted-foreground">Organize, track and manage your home from a single platform.</p>
        </div>
      </section>

      <section id="how-it-works" className="scroll-mt-24 py-14 sm:py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-8">
          <div className="mx-auto mb-11 max-w-xl text-center">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-primary">A simple place to start</p>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">How it works</h2>
            <p className="mt-3 text-muted-foreground">Bring your home essentials into focus, one step at a time.</p>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            {[{ n: '01', icon: Home, title: 'Create your home', copy: 'Set up a home inventory that fits the way you live.' }, { n: '02', icon: Archive, title: 'Add what matters', copy: 'Keep your belongings, documents and key details together.' }, { n: '03', icon: BellRing, title: 'Stay in the know', copy: 'Find what you need and keep an eye on important dates.' }].map(({ n, icon: Icon, title, copy }) => <article key={n} className="rounded-2xl border border-border/70 p-6 sm:p-7">
              <div className="flex items-center justify-between"><span className="text-xs font-bold tracking-[0.14em] text-primary">{n}</span><Icon className="size-5 text-primary" /></div>
              <h3 className="mt-6 font-semibold">{title}</h3><p className="mt-2 text-sm leading-6 text-muted-foreground">{copy}</p>
            </article>)}
          </div>
        </div>
      </section>

      <section className="px-4 pb-16 sm:px-8 sm:pb-20">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-6 rounded-[1.75rem] bg-[#173c2b] px-5 py-8 sm:py-10 text-white sm:px-10 md:flex-row md:items-center md:py-12">
          <div><p className="text-sm font-medium text-emerald-200">Make room for peace of mind</p><h2 className="mt-2 max-w-xl text-2xl font-semibold tracking-tight sm:text-3xl">Your home essentials, finally in one place.</h2></div>
          <Link href="/auth/sign-up" className="w-full md:w-auto"><Button size="lg" className="h-12 w-full bg-white px-6 font-semibold text-[#173c2b] hover:bg-emerald-50 sm:w-auto">Create Your Home Inventory <ArrowRight className="ml-2 size-4" /></Button></Link>
        </div>
      </section>

      <footer className="border-t border-border/70 py-8">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 text-sm text-muted-foreground sm:px-8 md:flex-row md:items-center md:justify-between">
          <Link href="/" className="font-semibold text-foreground">OneCart<span className="text-primary">360</span></Link>
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            <Link href="/privacy-policy" className="transition-colors hover:text-foreground">Privacy Policy</Link>
            <Link href="/terms-and-conditions" className="transition-colors hover:text-foreground">Terms &amp; Conditions</Link>
            <a href="mailto:support@onecart360.com" className="transition-colors hover:text-foreground">Contact</a>
            <Link href="/auth/login" className="transition-colors hover:text-foreground">Sign in</Link>
          </div>
          <p className="text-xs">© {new Date().getFullYear()} OneCart360</p>
        </div>
      </footer>
    </main>
  )
}
