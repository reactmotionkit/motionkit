"use client"

import { useState } from "react"

import { CopyButton } from "@/components/ui/copy-button"
import { cn } from "@/lib/utils"

/** Placeholder keys for illustration only: rotating walks this list. */
const secrets = [
  "mk_live_7f3a91c4e2b84d06a5c1",
  "mk_live_2d8e05b7a9f14c63e1b0",
  "mk_live_c41f6a2e09d75b38f2a7",
]
const publishable = "mk_pub_5b1e8c7d2a904f36"

/* Fetched on copy, as key APIs do: the short wait shows the spinner. */
const reveal = (secret: string) =>
  new Promise<string>((resolve) => {
    window.setTimeout(() => {
      resolve(secret)
    }, 600)
  })

const mask = (key: string) => `${key.slice(0, 8)}${"•".repeat(12)}${key.slice(-4)}`

const ICON = "size-3.5 fill-none stroke-current stroke-[1.6] [stroke-linecap:round]"
const QUIET =
  "inline-flex shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors outline-none hover:bg-accent hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
const FIELD =
  "flex h-8 min-w-0 flex-1 items-center truncate rounded-lg border bg-muted/40 px-3 font-mono text-xs"

export default function CopyButtonDemo() {
  const [index, setIndex] = useState(0)
  const [shown, setShown] = useState(false)
  const secret = secrets[index % secrets.length] ?? ""

  return (
    <div className="w-full max-w-md min-w-0 rounded-2xl border bg-card text-card-foreground shadow-[inset_0_1px_0_0_rgb(255_255_255/0.6),0_1px_2px_rgb(0_0_0/0.05),0_16px_40px_-16px_color-mix(in_oklch,var(--foreground)_25%,transparent)] dark:shadow-[inset_0_1px_0_0_rgb(255_255_255/0.06),0_16px_40px_-16px_rgb(0_0_0/0.6)]">
      <div className="flex items-center justify-between gap-3 border-b px-4 py-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold">API keys</p>
          <p className="text-xs text-muted-foreground">Production · read and write</p>
        </div>
        <span className="inline-flex h-6 shrink-0 items-center rounded-full bg-muted px-2.5 text-xs font-medium shadow-[inset_0_0_0_1px_var(--border)]">
          Live
        </span>
      </div>

      <div className="flex flex-col gap-2 px-4 py-4">
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-xs font-medium text-muted-foreground">Secret key</span>
          <span className="text-xs text-muted-foreground">Clipboard wipes after 30 s</span>
        </div>
        <div className="flex min-w-0 items-center gap-2">
          <code className={FIELD}>{shown ? secret : mask(secret)}</code>
          <button
            type="button"
            aria-pressed={shown}
            aria-label="Show secret key"
            onClick={() => {
              setShown((s) => !s)
            }}
            className={cn(QUIET, "size-8")}
          >
            <svg aria-hidden viewBox="0 0 16 16" className={ICON}>
              <path d="M1.75 8s2.25-4.25 6.25-4.25S14.25 8 14.25 8 12 12.25 8 12.25 1.75 8 1.75 8Z" />
              <circle cx="8" cy="8" r="1.75" />
              <path d="m2.5 2.5 11 11" className={cn(shown && "hidden")} />
            </svg>
          </button>
          <CopyButton
            value={() => reveal(secret)}
            showLabel
            aria-label="Copy secret key"
            clearAfter={30}
            data-action="copy-secret"
          />
        </div>
      </div>

      <div className="flex flex-col gap-2 border-t px-4 py-4">
        <span className="text-xs font-medium text-muted-foreground">Publishable key</span>
        <div className="flex min-w-0 items-center gap-2">
          <code className={FIELD}>{publishable}</code>
          <CopyButton
            value={publishable}
            label="Copy publishable key"
            variant="ghost"
            data-action="copy-key"
          />
        </div>
      </div>

      <div className="flex items-center justify-between gap-3 rounded-b-2xl border-t bg-muted/30 px-4 py-2">
        <span className="min-w-0 truncate text-xs text-muted-foreground tabular-nums">
          Ending {secret.slice(-4)} · rotated {index === 0 ? "12 days ago" : "just now"}
        </span>
        <button
          type="button"
          onClick={() => {
            setIndex((i) => i + 1)
            setShown(false)
          }}
          className={cn(QUIET, "h-7 gap-1.5 px-2 text-xs font-medium")}
        >
          <svg aria-hidden viewBox="0 0 16 16" className={ICON}>
            <path d="M13.25 8a5.25 5.25 0 1 1-1.54-3.71M13.25 2.75v2.5h-2.5" />
          </svg>
          Rotate
        </button>
      </div>
    </div>
  )
}
