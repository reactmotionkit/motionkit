"use client"

import { useEffect, useState } from "react"

import { Countdown } from "@/components/ui/countdown"

/* Placeholder engineering dashboard, for illustration only. */
const FIXED_NOW = Date.UTC(2026, 11, 31, 14, 32, 0)

/* Midnight starting 1 January where the visitor is, computed on the client. */
function newYear(from: number) {
  return new Date(new Date(from).getFullYear() + 1, 0, 1).getTime()
}

const QUEUE = [
  { name: "billing-api", note: "3 PRs approved" },
  { name: "web-app", note: "1 PR approved" },
] as const

export default function CountdownNewYearDemo() {
  const [now, setNow] = useState(FIXED_NOW)
  const [lifted, setLifted] = useState(false)
  useEffect(() => {
    // Read the clock once after mount, in a callback (never during render).
    const timer = setTimeout(() => {
      setNow(Date.now())
    }, 0)
    return () => {
      clearTimeout(timer)
    }
  }, [])

  return (
    <section
      aria-labelledby="countdown-new-year-title"
      className="w-full max-w-lg rounded-2xl border bg-card p-1.5 text-card-foreground shadow-[0_1px_2px_0_rgb(0_0_0/0.05),0_12px_32px_-16px_rgb(0_0_0/0.25)]"
    >
      <header className="flex items-center justify-between gap-3 px-4 pt-3.5 pb-3">
        <h2 id="countdown-new-year-title" className="text-sm font-semibold tracking-tight">
          Code freeze lifts at midnight
        </h2>
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <span
            aria-hidden
            className={
              lifted
                ? "size-1.5 rounded-full bg-primary"
                : "size-1.5 rounded-full bg-muted-foreground"
            }
          />
          {lifted ? "Deploys open" : "Frozen"}
        </p>
      </header>
      <div className="flex flex-col items-center gap-3 rounded-xl border bg-background px-3 py-6">
        <Countdown
          size="lg"
          target={newYear(now)}
          now={now}
          labels={{ timer: "Time left until the code freeze lifts" }}
          completeContent="Happy new year"
          onComplete={() => {
            setLifted(true)
          }}
        />
        <p className="text-xs text-muted-foreground">1 January, 00:00 your time</p>
      </div>
      <ul className="flex flex-col gap-1 px-4 pt-3 pb-2.5">
        {QUEUE.map((item) => (
          <li key={item.name} className="flex items-center justify-between text-xs">
            <span className="font-medium">{item.name}</span>
            <span className="text-muted-foreground">{item.note} · ships first</span>
          </li>
        ))}
      </ul>
    </section>
  )
}
