'use client'

import Link from 'next/link'
import {
  ArrowRight,
  BellRing,
  Check,
  ScanLine,
  Tag,
  ChevronRight,
  Home,
  MessageCircle,
  Repeat,
  Scale,
  Search,
  ShoppingCart,
  Sparkles,
  Store,
  Truck,
  UsersRound,
} from 'lucide-react'
import { Button } from '@/components/ui/button'

const painPoints = [
  'Ran out of cooking oil in the middle of making dinner',
  'Two people bought the same thing, and nobody bought what was missing',
  'Standing in the shop trying to remember what was finished at home',
  'Found an old packet at the back of the shelf, well past its date',
  'Calling home to ask “do we still have atta?”',
]

const features = [
  {
    icon: UsersRound,
    title: 'One home, the whole family',
    copy: 'Everyone in the house sees the same list, kept in step on every phone. Invite family on WhatsApp and choose who can place orders.',
  },
  {
    icon: Check,
    title: 'Have, Low or Over',
    copy: 'No weighing or counting. Tap Have, Low or Over on any item, and the whole family sees it straight away.',
  },
  {
    icon: ShoppingCart,
    title: 'A cart that fills itself',
    copy: 'Low and Over items go into the shared cart with the amount you usually buy. Tick what you bought and stock goes back to Have.',
  },
  {
    icon: ScanLine,
    title: 'Scan your shopping bill',
    copy: 'Back from the shop? Take a photo of the bill and the items are filled in for you to check. The photo is read and not kept.',
  },
  {
    icon: Tag,
    title: 'Your brands',
    copy: 'Pick up to 3 favourite brands for any item, each with the shop you buy it from. The first choice shows on your list.',
  },
  {
    icon: Store,
    title: 'Order from stores near you',
    copy: 'Send your cart to up to 3 approved kirana stores nearby. They reply with prices, you approve one, they deliver, and stock goes up when it arrives. Pay by cash or UPI.',
  },
  {
    icon: Search,
    title: 'Nearly 1,000 OneCart picks',
    copy: 'Dals, atta, masalas, dairy, cleaning, stationery, batteries and more, each with a photo. Add anything else, with your own photos.',
  },
  {
    icon: Repeat,
    title: 'Regulars and expiry reminders',
    copy: 'Milk, bread and other regulars join the cart on your schedule. Items close to their expiry date are flagged in time.',
  },
]

const steps = [
  { n: '01', icon: Home, title: 'Create your home', copy: 'Give your home a name and pick the items you usually keep from OneCart picks.' },
  { n: '02', icon: MessageCircle, title: 'Invite your family', copy: 'Send each member their own invite link on WhatsApp. Choose who is allowed to place orders.' },
  { n: '03', icon: Check, title: 'Tap as you use', copy: 'Running low? Tap Low. Finished? Tap Over. Either way it goes into the cart by itself.' },
  { n: '04', icon: ShoppingCart, title: 'Shop from the cart', copy: 'Send the list to stores near you or shop yourself, scan the bill or tick what you bought, and stock updates for the whole family.' },
]

const comingSoon = [
  { icon: Tag, title: 'The right brand for each shop', copy: 'When you send your cart, each store gets the brand you chose for it, and can suggest one it has.' },
  { icon: Scale, title: 'Compare before you buy', copy: 'Check prices across online shopping and quick-delivery apps before placing an order.' },
  { icon: Truck, title: 'Order from delivery apps', copy: 'Send your cart straight to the delivery app you already use.' },
]

const faqs = [
  {
    q: 'Do I need to download an app?',
    a: 'No. OneCart360 works in your phone’s browser. You can add it to your home screen so it opens like an app, with no app store download, and it keeps working when the signal drops.',
  },
  {
    q: 'Who can see my home’s list?',
    a: 'Only the family members you invite to your home. Each member gets their own invite link, and you choose who is allowed to place orders with stores.',
  },
  {
    q: 'How does the cart fill itself?',
    a: 'Tap Low when something is running low, or Over when it is finished. The item goes into the shared cart with the amount you usually buy, and daily or weekly regulars are added on your schedule.',
  },
  {
    q: 'Can I order from my local kirana store?',
    a: 'Yes, if the store is on OneCart360. Send your cart to up to 3 approved stores near you. They reply with prices, you choose one, and they deliver. You pay the store directly by cash or UPI. If your kirana is not listed yet, you can invite them.',
  },
  {
    q: 'What happens to the photo of my bill?',
    a: 'It is read once to fill in what you bought, and then it is not kept. You check the items before anything is saved.',
  },
  {
    q: 'Which items can I keep track of?',
    a: 'Nearly 1,000 everyday items come ready with photos, from dals, atta and masalas to cleaning supplies, stationery and batteries. You can add anything else with your own name, category and photos.',
  },
]

const SITE = 'https://www.onecart360.com'
const structuredData = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Organization',
      '@id': `${SITE}/#organization`,
      name: 'OneCart360',
      url: SITE,
      logo: `${SITE}/icon-512.png`,
      email: 'support@onecart360.com',
    },
    {
      '@type': 'WebApplication',
      name: 'OneCart360',
      url: SITE,
      applicationCategory: 'LifestyleApplication',
      operatingSystem: 'Any (web browser)',
      inLanguage: 'en-IN',
      description:
        'A shared grocery and home stock list for Indian families. Tap Have, Low or Over, let the cart fill itself, scan shopping bills and order from kirana stores nearby.',
      publisher: { '@id': `${SITE}/#organization` },
    },
    {
      '@type': 'FAQPage',
      mainEntity: faqs.map(({ q, a }) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })),
    },
  ],
}

type Status = 'have' | 'low' | 'over'
const stockRows: { photo: string; name: string; detail: string; detailCls: string; status: Status }[] = [
  { photo: '/products/photo/a66500dd-88e9-47fa-adb7-4d1728c16701.webp', name: 'Toor Dal', detail: 'In cart · 1 kg', detailCls: 'text-primary', status: 'low' },
  { photo: '/products/photo/058f3663-8846-4e81-b7c7-ecf99e37d126.webp', name: 'Sunflower Oil', detail: 'In cart · 1 L', detailCls: 'text-primary', status: 'over' },
  { photo: '/products/photo/bd464303-708c-4eb5-8415-41060c25edd7.webp', name: 'Milk', detail: 'Regular · daily', detailCls: 'text-sky-700', status: 'have' },
]
const statusStyle: Record<Status, string> = {
  have: 'border-emerald-300 bg-emerald-50 text-emerald-800',
  low: 'border-amber-300 bg-amber-50 text-amber-800',
  over: 'border-red-300 bg-red-50 text-red-700',
}

export function LandingPage() {
  return (
    <main className="min-h-screen overflow-hidden bg-white text-foreground">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData).replace(/</g, '\\u003c') }} />
      <header className="sticky top-0 z-40 border-b border-border/70 bg-white/90 backdrop-blur-xl">
        <nav aria-label="Main navigation" className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:h-[72px] sm:px-8">
          <Link href="/" className="flex min-w-0 items-center gap-2 sm:gap-2.5" aria-label="OneCart360 home">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/icon-192.png" alt="" width={40} height={40} className="size-9 shrink-0 rounded-xl sm:size-10" />
            <span className="truncate text-base font-bold tracking-tight sm:text-lg">OneCart<span className="text-primary">360</span></span>
          </Link>
          <div className="hidden items-center gap-8 md:flex">
            <a href="#features" className="text-sm font-medium text-muted-foreground transition-colors hover:text-foreground">Features</a>
            <a href="#how-it-works" className="text-sm font-medium text-muted-foreground transition-colors hover:text-foreground">How it works</a>
            <a href="#coming-soon" className="text-sm font-medium text-muted-foreground transition-colors hover:text-foreground">Coming soon</a>
            <a href="#faq" className="text-sm font-medium text-muted-foreground transition-colors hover:text-foreground">FAQ</a>
          </div>
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <Link href="/auth/login"><Button variant="outline" size="sm" className="h-9 px-3 font-semibold sm:border-transparent sm:bg-transparent sm:shadow-none">Sign in</Button></Link>
            <Link href="/auth/sign-up"><Button size="sm" className="h-9 px-3 font-semibold sm:px-4"><span className="sm:hidden">Sign up</span><span className="hidden sm:inline">Get started</span> <ChevronRight className="ml-1 hidden size-4 sm:inline" /></Button></Link>
          </div>
        </nav>
      </header>

      {/* Hero */}
      <section className="relative isolate border-b border-emerald-950/5 bg-[radial-gradient(ellipse_at_82%_42%,rgba(184,225,195,0.42),transparent_43%),linear-gradient(120deg,#fbfdf9_0%,#fff_60%,#fffdf4_100%)]">
        <div aria-hidden="true" className="absolute -right-40 -top-40 -z-10 size-[32rem] rounded-full border border-emerald-900/[0.04]" />
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 py-10 [&>*]:min-w-0 sm:gap-12 sm:px-8 sm:py-20 lg:grid-cols-[1.03fr_0.97fr] lg:gap-14 lg:py-24">
          <div className="max-w-2xl">
            <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-primary/15 bg-white/80 px-3.5 py-1.5 text-xs font-semibold text-primary shadow-sm">
              <Sparkles className="size-3.5" /> Made for Indian homes
            </div>
            <h1 className="max-w-[650px] text-balance text-[2.35rem] font-semibold leading-[1.08] tracking-[-0.045em] min-[400px]:text-[2.8rem] sm:text-6xl lg:text-[4.2rem]">
              Never run out of <span className="text-primary">home essentials</span> again.
            </h1>
            <p className="mt-5 max-w-xl text-pretty text-base leading-7 text-muted-foreground sm:mt-6 sm:text-lg sm:leading-8">
              OneCart360 is a shared grocery and home stock list for your whole family — groceries, household items, gadgets and more. Everyone sees what is at home, what is running low and what needs to be bought, and the cart fills itself.
            </p>
            <p className="mt-4 max-w-lg text-sm leading-6 text-muted-foreground/90">
              No more calling home from the shop, buying the same thing twice or finding the dal tin empty.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Link href="/auth/sign-up"><Button size="lg" className="h-12 w-full px-6 text-sm font-semibold shadow-md shadow-primary/15 sm:w-auto">Create your home <ArrowRight className="ml-2 size-4" /></Button></Link>
              <a href="#how-it-works"><Button size="lg" variant="outline" className="h-12 w-full border-border bg-white/70 px-6 text-sm font-semibold sm:w-auto">See how it works</Button></a>
            </div>
            <p className="mt-4 text-sm text-muted-foreground sm:hidden">
              Already have an account? <Link href="/auth/login" className="font-semibold text-primary underline-offset-4 hover:underline">Sign in</Link>
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-medium text-muted-foreground">
              <span className="inline-flex items-center gap-1.5"><Check className="size-3.5 text-primary" /> Shared with your family</span>
              <span className="inline-flex items-center gap-1.5"><Check className="size-3.5 text-primary" /> Tap Low and it goes into the cart</span>
              <span className="inline-flex items-center gap-1.5"><Check className="size-3.5 text-primary" /> Works on any phone</span>
            </div>
          </div>

          {/* Illustrative preview of the app */}
          <div className="relative mx-auto w-full min-w-0 max-w-[590px] lg:ml-auto" aria-hidden="true">
            <div className="absolute -inset-5 rounded-[2.5rem] bg-gradient-to-br from-emerald-100/70 via-white/20 to-amber-100/70 blur-2xl" />
            <div className="relative rounded-[1.75rem] border border-white bg-white/90 p-4 shadow-[0_28px_80px_-30px_rgba(17,70,43,0.28)] sm:p-6">
              <div className="flex items-center justify-between border-b border-border/70 pb-5">
                <div className="flex items-center gap-3">
                  <span className="flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary"><Home className="size-5" /></span>
                  <div><p className="text-xs text-muted-foreground">Our home · 4 members</p><p className="font-semibold tracking-tight">Home stock</p></div>
                </div>
                <div className="flex -space-x-2">
                  {['A', 'R', 'M', 'S'].map((initial, i) => <span key={initial} className={`flex size-7 items-center justify-center rounded-full border-2 border-white text-[11px] font-semibold ${['bg-emerald-100 text-emerald-800', 'bg-amber-100 text-amber-800', 'bg-sky-100 text-sky-800', 'bg-rose-100 text-rose-800'][i]}`}>{initial}</span>)}
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2.5 py-5 sm:gap-3">
                {[['42', 'Items at home'], ['2', 'Needs buying'], ['4', 'Family members']].map(([value, label]) => <div key={label} className="rounded-xl bg-[#f7f9f6] p-3 sm:p-4"><p className="text-xl font-semibold tracking-tight sm:text-2xl">{value}</p><p className="mt-1 text-[10px] text-muted-foreground sm:text-xs">{label}</p></div>)}
              </div>
              <div className="mb-3 flex items-center justify-between"><p className="text-sm font-semibold">Your list</p><span className="text-xs font-medium text-primary">View all</span></div>
              <div className="flex flex-col gap-2.5">
                {stockRows.map((item) => <div key={item.name} className="flex items-center gap-3 rounded-xl border border-border/60 bg-white p-2.5 sm:p-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={item.photo} alt="" className="size-10 shrink-0 rounded-lg object-cover sm:size-11" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{item.name}</p>
                    <p className={`mt-0.5 truncate text-[11px] font-medium ${item.detailCls}`}>{item.detail}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-0.5 rounded-lg bg-[#f2f1ec] p-0.5 text-[10px] font-semibold text-muted-foreground sm:text-[11px]">
                    {(['have', 'low', 'over'] as Status[]).map((st) => <span key={st} className={`rounded-md border px-1 py-1 min-[400px]:px-1.5 sm:px-2 ${item.status === st ? statusStyle[st] : 'border-transparent'}`}>{st === 'have' ? 'Have' : st === 'low' ? 'Low' : 'Over'}</span>)}
                  </div>
                </div>)}
              </div>
              <div className="mt-4 flex items-center gap-3 rounded-xl border border-amber-200/70 bg-amber-50/70 p-3.5">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-amber-700"><ShoppingCart className="size-4" /></span>
                <div className="min-w-0"><p className="text-xs font-semibold text-amber-950">2 items in the cart</p><p className="mt-0.5 truncate text-[11px] text-amber-900/70">Toor Dal, Sunflower Oil · send to stores near you</p></div>
                <ChevronRight className="ml-auto size-4 shrink-0 text-amber-700" />
              </div>
              <div className="mt-4 flex items-center gap-2 px-1 text-[11px] text-muted-foreground"><span className="size-1.5 rounded-full bg-primary" /> Updated by Ravi a few minutes ago</div>
            </div>
          </div>
        </div>
      </section>

      {/* Problems */}
      <section id="why-onecart" className="scroll-mt-24 border-b border-border/50 bg-[#fafbf8] py-14 sm:py-24">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 sm:px-8 lg:grid-cols-[1fr_0.9fr] lg:items-center lg:gap-20">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-primary">Sound familiar?</p>
            <h2 className="mt-3 max-w-xl text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">Running a home together shouldn&apos;t mean guessing.</h2>
            <p className="mt-4 max-w-lg leading-7 text-muted-foreground">When the shopping list lives in one person&apos;s head, things get missed. OneCart360 puts it in one place the whole family can see.</p>
          </div>
          <ul className="grid gap-3">
            {painPoints.map((copy) => <li key={copy} className="flex items-center gap-3 rounded-xl border border-border/60 bg-white p-4 text-sm font-medium leading-5 shadow-sm"><span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-700"><BellRing className="size-4" /></span>{copy}</li>)}
          </ul>
        </div>
      </section>

      {/* Features */}
      <section id="features" className="scroll-mt-24 py-14 sm:py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-8">
          <div className="mx-auto mb-11 max-w-xl text-center">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-primary">Available today</p>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">Everything your home needs to stay stocked</h2>
            <p className="mt-3 text-muted-foreground">Simple enough for everyone in the family to use, from day one.</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {features.map(({ icon: Icon, title, copy }, index) => <article key={title} className="rounded-2xl border border-border/70 bg-white p-6 shadow-[0_8px_32px_-24px_rgba(17,70,43,0.22)] transition-shadow hover:shadow-[0_16px_40px_-24px_rgba(17,70,43,0.25)]">
              <span className={`flex size-11 items-center justify-center rounded-2xl ${index % 3 === 1 ? 'bg-amber-50 text-amber-700' : 'bg-emerald-50 text-primary'}`}><Icon className="size-5" /></span>
              <h3 className="mt-5 font-semibold">{title}</h3>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">{copy}</p>
            </article>)}
          </div>
        </div>
      </section>

      {/* How it works */}
      <section id="how-it-works" className="scroll-mt-24 border-y border-border/50 bg-[#fafbf8] py-14 sm:py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-8">
          <div className="mx-auto mb-11 max-w-xl text-center">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-primary">Up and running in minutes</p>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">How it works</h2>
            <p className="mt-3 text-muted-foreground">Four steps from an empty list to a home that keeps itself in check.</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {steps.map(({ n, icon: Icon, title, copy }) => <article key={n} className="rounded-2xl border border-border/70 bg-white p-6 sm:p-7">
              <div className="flex items-center justify-between"><span className="text-xs font-bold tracking-[0.14em] text-primary">{n}</span><Icon className="size-5 text-primary" /></div>
              <h3 className="mt-6 font-semibold">{title}</h3><p className="mt-2 text-sm leading-6 text-muted-foreground">{copy}</p>
            </article>)}
          </div>
        </div>
      </section>

      {/* Coming soon */}
      <section id="coming-soon" className="scroll-mt-24 py-14 sm:py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-8">
          <div className="mx-auto mb-11 max-w-xl text-center">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-primary">On the way</p>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">Coming soon to OneCart360</h2>
            <p className="mt-3 text-muted-foreground">Next up: the right brand from the right shop, and more ways to buy.</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {comingSoon.map(({ icon: Icon, title, copy }) => <article key={title} className="relative rounded-2xl border border-dashed border-border bg-white p-6">
              <span className="absolute right-4 top-4 rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Soon</span>
              <span className="flex size-10 items-center justify-center rounded-xl bg-muted text-foreground/70"><Icon className="size-5" /></span>
              <h3 className="mt-5 font-semibold">{title}</h3>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">{copy}</p>
            </article>)}
          </div>
        </div>
      </section>

      {/* Questions */}
      <section id="faq" className="scroll-mt-24 border-t border-border/50 bg-[#fafbf8] py-14 sm:py-24">
        <div className="mx-auto max-w-3xl px-4 sm:px-8">
          <div className="mb-10 text-center">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-primary">Questions</p>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">Questions families ask</h2>
          </div>
          <div className="flex flex-col gap-3">
            {faqs.map(({ q, a }) => <details key={q} className="group rounded-2xl border border-border/70 bg-white p-5 open:shadow-sm">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-semibold [&::-webkit-details-marker]:hidden">
                <h3 className="text-base">{q}</h3>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-90" />
              </summary>
              <p className="mt-3 text-sm leading-6 text-muted-foreground">{a}</p>
            </details>)}
          </div>
        </div>
      </section>

      {/* For shop owners */}
      <section className="px-4 pb-6 pt-10 sm:px-8 sm:pt-14">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-3 rounded-2xl border border-border/70 bg-[#fafbf8] px-5 py-5 sm:flex-row sm:items-center">
          <div className="flex items-center gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"><Store className="size-5" /></span>
            <div>
              <p className="font-semibold">Own a kirana or local shop?</p>
              <p className="text-sm text-muted-foreground">Join OneCart360 and get shopping lists from families near you.</p>
            </div>
          </div>
          <Link href="/auth/sign-up?next=%2Fstore"><Button variant="outline" className="font-semibold">Join as a store <ArrowRight className="ml-2 size-4" /></Button></Link>
        </div>
      </section>

      {/* Final call to action */}
      <section className="px-4 pb-16 sm:px-8 sm:pb-20">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-6 rounded-[1.75rem] bg-[#173c2b] px-5 py-8 text-white sm:px-10 sm:py-10 md:flex-row md:items-center md:py-12">
          <div><p className="text-sm font-medium text-emerald-200">Everything at home, in one list</p><h2 className="mt-2 max-w-xl text-2xl font-semibold tracking-tight sm:text-3xl">Set up your home and invite your family today.</h2></div>
          <Link href="/auth/sign-up" className="w-full md:w-auto"><Button size="lg" className="h-12 w-full bg-white px-6 font-semibold text-[#173c2b] hover:bg-emerald-50 md:w-auto">Create your home <ArrowRight className="ml-2 size-4" /></Button></Link>
        </div>
      </section>

      <footer className="border-t border-border/70 py-8">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 text-sm text-muted-foreground sm:px-8 md:flex-row md:items-center md:justify-between">
          <Link href="/" className="flex items-center gap-2 font-semibold text-foreground">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/icon-192.png" alt="" width={28} height={28} className="size-7 rounded-lg" />
            <span>OneCart<span className="text-primary">360</span></span>
          </Link>
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            <Link href="/privacy-policy" className="transition-colors hover:text-foreground">Privacy Policy</Link>
            <Link href="/terms-and-conditions" className="transition-colors hover:text-foreground">Terms &amp; Conditions</Link>
            <a href="mailto:support@onecart360.com" className="transition-colors hover:text-foreground">Contact</a>
            <Link href="/auth/login" className="transition-colors hover:text-foreground">Sign in</Link>
            <Link href="/store" className="transition-colors hover:text-foreground">For stores</Link>
          </div>
          <p className="text-xs">© {new Date().getFullYear()} OneCart360</p>
        </div>
      </footer>
    </main>
  )
}
