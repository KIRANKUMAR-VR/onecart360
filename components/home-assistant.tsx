'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useChat } from '@ai-sdk/react'
import { DefaultChatTransport } from 'ai'
import { ArrowLeft, ArrowUp, Bot, LoaderCircle, MessageCircle, Sparkles, StopCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'

const suggestions = [
  'Give me a quick summary of my inventory',
  'What items do I have in each category?',
  'What should I organize next?',
]

export function HomeAssistant() {
  const [input, setInput] = useState('')
  const { messages, sendMessage, status, stop, error } = useChat({
    transport: new DefaultChatTransport({ api: '/api/home-assistant' }),
  })
  const isResponding = status === 'submitted' || status === 'streaming'

  function submitMessage(text: string) {
    const trimmed = text.trim()
    if (!trimmed || isResponding || trimmed.length > 1500) return
    sendMessage({ text: trimmed })
    setInput('')
  }

  return (
    <main className="min-h-screen bg-[#f8faf7]">
      <header className="border-b border-border/70 bg-white">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="inline-flex items-center gap-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground">
            <ArrowLeft className="size-4" /> Back to your home
          </Link>
          <span className="flex items-center gap-2 text-sm font-semibold text-foreground"><span className="flex size-8 items-center justify-center rounded-lg bg-primary/10 text-primary"><Sparkles className="size-4" /></span> OneCart360 Assistant</span>
        </div>
      </header>

      <div className="mx-auto flex min-h-[calc(100svh-4rem)] max-w-4xl flex-col px-4 py-6 sm:px-6 sm:py-8">
        <section className="flex flex-1 flex-col overflow-hidden rounded-2xl border border-border/70 bg-white shadow-sm">
          <div className="border-b border-border/60 px-5 py-5 sm:px-7">
            <div className="flex items-start gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground"><Bot className="size-5" /></span>
              <div>
                <h1 className="text-lg font-semibold tracking-tight">Your home, a little more organized.</h1>
                <p className="mt-1 text-sm leading-5 text-muted-foreground">Ask Claude about your OneCart360 inventory or get ideas for keeping it tidy.</p>
              </div>
            </div>
          </div>

          <div className="flex flex-1 flex-col gap-5 overflow-y-auto px-4 py-5 sm:px-7" aria-live="polite" aria-relevant="additions text">
            {messages.length === 0 ? (
              <div className="my-auto flex flex-col items-center py-10 text-center">
                <span className="flex size-14 items-center justify-center rounded-2xl bg-emerald-50 text-primary"><MessageCircle className="size-6" /></span>
                <h2 className="mt-4 text-base font-semibold">What would you like to know?</h2>
                <p className="mt-1 max-w-sm text-sm leading-6 text-muted-foreground">Claude can use your saved inventory to help you find patterns and plan what to organize next.</p>
                <div className="mt-6 flex max-w-xl flex-wrap justify-center gap-2">
                  {suggestions.map((suggestion) => <button key={suggestion} type="button" onClick={() => submitMessage(suggestion)} disabled={isResponding} className="rounded-full border border-border bg-white px-3.5 py-2 text-xs font-medium text-foreground transition-colors hover:border-primary/40 hover:bg-primary/5 disabled:opacity-50">{suggestion}</button>)}
                </div>
              </div>
            ) : messages.map((message) => {
              const text = message.parts.filter((part) => part.type === 'text').map((part) => part.text).join('')
              if (!text) return null
              const isUser = message.role === 'user'
              return (
                <article key={message.id} className={`flex ${isUser ? 'justify-end' : 'justify-start'}`} aria-label={isUser ? 'Your message' : 'Claude response'}>
                  <div className={`max-w-[90%] rounded-2xl px-4 py-3 text-sm leading-6 sm:max-w-[82%] ${isUser ? 'rounded-br-md bg-primary text-primary-foreground' : 'rounded-bl-md bg-[#f4f7f3] text-foreground'}`}>
                    <p className="whitespace-pre-wrap break-words">{text}</p>
                  </div>
                </article>
              )
            })}
            {isResponding && <div className="flex items-center gap-2 self-start rounded-2xl bg-[#f4f7f3] px-4 py-3 text-sm text-muted-foreground"><LoaderCircle className="size-4 animate-spin" /> Claude is thinking…</div>}
            {error && <p role="alert" className="rounded-xl border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm text-destructive">Something went wrong. Please try again.</p>}
          </div>

          <div className="border-t border-border/60 bg-white p-4 sm:p-5">
            <form onSubmit={(event) => { event.preventDefault(); submitMessage(input) }} className="rounded-xl border border-border bg-white p-2 shadow-sm focus-within:border-primary/40 focus-within:ring-2 focus-within:ring-primary/10">
              <label htmlFor="assistant-message" className="sr-only">Ask the OneCart360 assistant</label>
              <Textarea id="assistant-message" value={input} onChange={(event) => setInput(event.target.value)} onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey) {
                  if (event.nativeEvent.isComposing || event.keyCode === 229) return
                  event.preventDefault()
                  event.currentTarget.form?.requestSubmit()
                }
              }} placeholder="Ask about your home inventory…" maxLength={1500} rows={2} disabled={isResponding} className="max-h-36 min-h-12 resize-none border-0 px-2 py-2 shadow-none focus-visible:ring-0" />
              <div className="flex items-center justify-between gap-3 px-2 pb-1 pt-2">
                <p className="text-[11px] leading-4 text-muted-foreground">Your inventory is sent to Claude for answers; chats aren&apos;t saved in OneCart360.</p>
                {isResponding ? <Button type="button" size="sm" variant="outline" onClick={() => stop()} aria-label="Stop Claude response"><StopCircle className="size-4" /><span className="sr-only">Stop response</span></Button> : <Button type="submit" size="sm" disabled={!input.trim()} aria-label="Send message"><ArrowUp className="size-4" /><span className="sr-only">Send message</span></Button>}
              </div>
            </form>
            <p className="mt-2 text-center text-[10px] text-muted-foreground">AI responses can be inaccurate. Check important details before acting.</p>
          </div>
        </section>
      </div>
    </main>
  )
}
