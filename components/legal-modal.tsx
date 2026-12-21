'use client'

import { useEffect, useRef } from 'react'
import { X, FileText, Shield } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { TERMS_SECTIONS, TERMS_DATE } from '@/lib/legal/terms'
import { PRIVACY_SECTIONS, PRIVACY_DATE } from '@/lib/legal/privacy'

// ── Types ─────────────────────────────────────────────────────────────────────
export type LegalModalType = 'terms' | 'privacy' | null


// ── Modal component ───────────────────────────────────────────────────────────
interface LegalModalProps {
  type: LegalModalType
  onClose: () => void
}

export function LegalModal({ type, onClose }: LegalModalProps) {
  const closeButtonRef = useRef<HTMLButtonElement>(null)
  const modalRef = useRef<HTMLDivElement>(null)

  const isTerms = type === 'terms'
  const title = isTerms ? 'Terms & Conditions' : 'Privacy Policy'
  const sections = isTerms ? TERMS_SECTIONS : PRIVACY_SECTIONS
  const Icon = isTerms ? FileText : Shield
  const effectiveDate = isTerms ? TERMS_DATE : PRIVACY_DATE

  // Focus the close button when modal opens
  useEffect(() => {
    if (type) {
      closeButtonRef.current?.focus()
      // Prevent background scroll
      document.body.style.overflow = 'hidden'
    }
    return () => {
      document.body.style.overflow = ''
    }
  }, [type])

  // ESC key closes modal
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()

      // Focus trap: keep focus inside modal
      if (e.key === 'Tab' && modalRef.current) {
        const focusable = modalRef.current.querySelectorAll<HTMLElement>(
          'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
        )
        const first = focusable[0]
        const last = focusable[focusable.length - 1]
        if (e.shiftKey) {
          if (document.activeElement === first) {
            e.preventDefault()
            last?.focus()
          }
        } else {
          if (document.activeElement === last) {
            e.preventDefault()
            first?.focus()
          }
        }
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  if (!type) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="legal-modal-title"
    >
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/50 backdrop-blur-sm transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Modal panel */}
      <div
        ref={modalRef}
        className={cn(
          'relative z-10 flex flex-col w-full sm:max-w-lg max-h-[92svh] sm:max-h-[80vh]',
          'bg-card border border-border rounded-t-2xl sm:rounded-2xl shadow-xl',
          'animate-in fade-in-0 slide-in-from-bottom-4 duration-200'
        )}
      >
        {/* Sticky header */}
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-border shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
              <Icon className="h-4 w-4 text-primary" />
            </div>
            <div>
              <h2 id="legal-modal-title" className="text-base font-semibold text-foreground leading-tight">
                {title}
              </h2>
              <p className="text-xs text-muted-foreground">
                {isTerms ? 'Effective' : 'Last updated'}: {effectiveDate}
              </p>
            </div>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="shrink-0 h-8 w-8 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable content */}
        <div className="flex-1 overflow-y-auto overscroll-contain px-5 py-4 space-y-5">
          {sections.map((section) => (
            <div key={section.id}>
              <h3 className="text-sm font-semibold text-foreground mb-2">{section.title}</h3>
              <div className="text-sm text-muted-foreground leading-relaxed space-y-2">
                {section.content}
              </div>
            </div>
          ))}
        </div>

        {/* Sticky footer */}
        <div className="shrink-0 px-5 py-4 border-t border-border">
          <Button
            type="button"
            variant="outline"
            className="w-full h-10"
            onClick={onClose}
          >
            Close
          </Button>
        </div>
      </div>
    </div>
  )
}
