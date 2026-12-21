import Link from 'next/link'
import { ArrowLeft, Package, Shield } from 'lucide-react'
import type { Metadata } from 'next'
import { PRIVACY_DATE as LAST_UPDATED, PRIVACY_SECTIONS as sections } from '@/lib/legal/privacy'

export const metadata: Metadata = {
  title: 'Privacy Policy – OneCart360',
  description:
    'Learn how OneCart360 collects, uses, and protects your personal information. Our privacy policy explains your rights and how we handle your data.',
}

export default function PrivacyPolicyPage() {
  return (
    <div className="min-h-screen bg-background">

      {/* Sticky header */}
      <header className="sticky top-0 z-50 border-b border-border bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-4">
          <Link
            href="/"
            className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Home
          </Link>
          <Link href="/" className="flex items-center gap-2">
            <div className="h-7 w-7 rounded-lg bg-primary flex items-center justify-center">
              <Package className="h-4 w-4 text-primary-foreground" />
            </div>
            <span className="font-bold text-foreground text-sm">OneCart360</span>
          </Link>
        </div>
      </header>

      {/* Main content */}
      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-12">

        {/* Page header */}
        <div className="mb-10">
          <div className="flex items-center gap-3 mb-4">
            <div className="h-10 w-10 rounded-xl bg-primary/10 flex items-center justify-center">
              <Shield className="h-5 w-5 text-primary" />
            </div>
            <div>
              <h1 className="text-3xl font-bold text-foreground text-balance">Privacy Policy</h1>
              <p className="text-sm text-muted-foreground mt-0.5">
                Last updated: {LAST_UPDATED}
              </p>
            </div>
          </div>
          <div className="rounded-xl border border-border bg-muted/40 px-5 py-4">
            <p className="text-sm text-muted-foreground leading-relaxed">
              This Privacy Policy describes how <span className="font-medium text-foreground">OneCart360</span> collects,
              uses, and protects your personal information when you use our home inventory
              management application. By using OneCart360, you agree to the practices described
              in this policy.
            </p>
          </div>
        </div>

        {/* Table of contents */}
        <nav className="mb-10 rounded-xl border border-border bg-card p-5">
          <h2 className="text-sm font-semibold text-foreground mb-3">Table of Contents</h2>
          <ol className="grid sm:grid-cols-2 gap-x-8 gap-y-1.5">
            {sections.map((section) => (
              <li key={section.id}>
                <a
                  href={`#${section.id}`}
                  className="text-sm text-primary hover:opacity-80 transition-opacity underline-offset-2 hover:underline"
                >
                  {section.title}
                </a>
              </li>
            ))}
          </ol>
        </nav>

        {/* Policy sections */}
        <div className="space-y-6">
          {sections.map((section) => (
            <section
              key={section.id}
              id={section.id}
              className="rounded-xl border border-border bg-card px-6 py-5 scroll-mt-20"
            >
              <h2 className="text-base font-semibold text-foreground mb-3">{section.title}</h2>
              <div className="text-sm leading-relaxed">{section.content}</div>
            </section>
          ))}
        </div>

        {/* Footer nav */}
        <div className="mt-12 pt-8 border-t border-border flex flex-col sm:flex-row items-center justify-between gap-4 text-sm text-muted-foreground">
          <p>&copy; {new Date().getFullYear()} OneCart360. All rights reserved.</p>
          <div className="flex items-center gap-4">
            <Link href="/" className="hover:text-foreground transition-colors">
              Home
            </Link>
            <Link href="/terms-and-conditions" className="hover:text-foreground transition-colors">
              Terms &amp; Conditions
            </Link>
            <a
              href="mailto:support@onecart360.com"
              className="hover:text-foreground transition-colors"
            >
              Contact
            </a>
          </div>
        </div>

      </main>
    </div>
  )
}
