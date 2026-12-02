"use client"

import { useEffect, useState } from "react"

import { Countdown } from "@/components/ui/countdown"

/* Placeholder cart, for illustration only. */
const LINES = [
  { name: "Merino base layer", detail: "Slate · M", was: 89, now: 62 },
  { name: "Down mitts", detail: "Ochre · One size", was: 54, now: 38 },
] as const

const FIXED_NOW = Date.UTC(2026, 11, 3, 15, 20, 0)

/* Sunday 23:59 where the shopper is, computed on the client (never during render). */
function sundayEnd(from: number) {
  const end = new Date(from)
  end.setDate(end.getDate() + ((7 - end.getDay()) % 7))
  end.setHours(23, 59, 0, 0)
  return end.getTime()
}

const euros = new Intl.NumberFormat("en-US", { style: "currency", currency: "EUR" })

export default function CountdownSaleDemo() {
  const [clock, setClock] = useState<{ now: number; zone: string | null }>({
    now: FIXED_NOW,
    zone: null,
  })
  useEffect(() => {
    const timer = setTimeout(() => {
      const now = Date.now()
      // The zone name is read on the client, so the line says whose 23:59 it is.
      const zone =
        new Intl.DateTimeFormat("en-GB", { timeZoneName: "short" })
          .formatToParts(now)
          .find((part) => part.type === "timeZoneName")?.value ?? null
      setClock({ now, zone })
    }, 0)
    return () => {
      clearTimeout(timer)
    }
  }, [])

  const total = LINES.reduce((sum, line) => sum + line.now, 0)
  const saved = LINES.reduce((sum, line) => sum + line.was - line.now, 0)

  return (
    <section
      aria-labelledby="countdown-sale-title"
      className="w-full max-w-md rounded-2xl border bg-card p-1.5 text-card-foreground shadow-[0_1px_2px_0_rgb(0_0_0/0.05),0_12px_32px_-16px_rgb(0_0_0/0.25)]"
    >
      <h2
        id="countdown-sale-title"
        className="px-4 pt-3.5 pb-3 text-sm font-semibold tracking-tight"
      >
        Order summary
      </h2>
      <ul className="divide-y rounded-xl border bg-background">
        {LINES.map((line) => (
          <li key={line.name} className="flex items-center justify-between gap-3 px-4 py-3">
            <div className="flex min-w-0 flex-col">
              <span className="truncate text-sm font-medium">{line.name}</span>
              <span className="text-xs text-muted-foreground">{line.detail}</span>
            </div>
            <div className="flex flex-col items-end text-sm tabular-nums">
              <span className="font-medium">{euros.format(line.now)}</span>
              <s className="text-xs text-muted-foreground">{euros.format(line.was)}</s>
            </div>
          </li>
        ))}
      </ul>
      <div className="flex flex-col gap-3 px-4 pt-4 pb-3">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
          <div className="flex flex-col gap-0.5">
            <p className="text-sm font-medium">Sale prices held until Sunday 23:59</p>
            <p className="text-xs text-muted-foreground">
              {clock.zone ? `Ends 23:59 ${clock.zone}, your time` : "Ends 23:59, your time"}
            </p>
          </div>
          <Countdown
            size="sm"
            temperament="calm"
            target={sundayEnd(clock.now)}
            now={clock.now}
            labels={{ timer: "Time left at sale prices" }}
            completeContent="Sale ended"
          />
        </div>
        <dl className="flex items-center justify-between border-t pt-3 text-sm tabular-nums">
          <dt className="text-muted-foreground">You save {euros.format(saved)}</dt>
          <dd className="text-base font-semibold">{euros.format(total)}</dd>
        </dl>
        <button
          type="button"
          className="h-10 rounded-lg bg-primary text-sm font-medium text-primary-foreground shadow-xs transition-[transform,background-color] hover:bg-primary/90 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none active:translate-y-px"
        >
          Checkout
        </button>
      </div>
    </section>
  )
}
