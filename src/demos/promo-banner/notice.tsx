"use client"

import { useState } from "react"

import { PromoBanner, PromoBannerAction } from "@/components/ui/promo-banner"

/* Placeholder support desk, for illustration only. */
const ROWS = [
  { ticket: "#4812", subject: "Invoice export stuck at 80%", state: "Open" },
  { ticket: "#4809", subject: "SSO login loops on Safari", state: "Waiting" },
  { ticket: "#4801", subject: "Change billing contact", state: "Solved" },
] as const

export default function PromoBannerNoticeDemo() {
  const [open, setOpen] = useState(true)

  return (
    <div className="w-full max-w-3xl overflow-hidden rounded-2xl border bg-background text-foreground shadow-[0_1px_2px_0_rgb(0_0_0/0.05),0_12px_32px_-16px_rgb(0_0_0/0.25)]">
      <PromoBanner
        id="support-holiday-2026"
        open={open}
        onOpenChange={setOpen}
        heightVariable={false}
        label="Support notice"
        dismissLabel="Dismiss the support notice"
        messages={[
          "Support is closed 24 to 26 December. Urgent? Call the duty line.",
          "Replies resume on 27 December from 08:00 CET.",
        ]}
        action={<PromoBannerAction href="#duty-line">Duty line</PromoBannerAction>}
      />
      <div className="flex items-center justify-between gap-3 border-b px-4 py-3 sm:px-6">
        <h2 className="text-sm font-semibold">Tickets</h2>
        {open ? (
          <span className="text-xs text-muted-foreground">3 this week</span>
        ) : (
          <button
            type="button"
            onClick={() => {
              setOpen(true)
            }}
            className="rounded-full border px-3 py-1 text-xs font-medium hover:bg-accent"
          >
            Show the notice again
          </button>
        )}
      </div>
      <ul className="divide-y text-sm">
        {ROWS.map((row) => (
          <li key={row.ticket} className="flex items-center gap-3 px-4 py-2.5 sm:px-6">
            <span className="w-12 shrink-0 text-xs text-muted-foreground tabular-nums">
              {row.ticket}
            </span>
            <span className="min-w-0 flex-1 truncate">{row.subject}</span>
            <span className="shrink-0 rounded-full border px-2 py-0.5 text-xs">{row.state}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
