"use client"

import { useEffect, useState } from "react"

import { Countdown } from "@/components/ui/countdown"

/*
 * Placeholder store, for illustration only. The instants are computed on the client after mount
 * (never during render); the server and the first paint use a fixed reading of the same length.
 */
const FIXED_NOW = Date.UTC(2026, 11, 1, 9, 0, 0)
/* Today's last dispatch: 2 h 14 min 3 s away, so the first borrow hop comes a few seconds in. */
const CUTOFF_IN = (2 * 3600 + 14 * 60 + 3) * 1000

/* Midnight starting 25 December where the visitor is: the caller decides the zone, not the component. */
function christmas(from: number) {
  const now = new Date(from)
  const year =
    now.getMonth() === 11 && now.getDate() >= 25 ? now.getFullYear() + 1 : now.getFullYear()
  return new Date(year, 11, 25).getTime()
}

export default function CountdownDemo() {
  const [now, setNow] = useState(FIXED_NOW)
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
      aria-labelledby="countdown-demo-title"
      className="w-full max-w-xl overflow-hidden rounded-2xl border bg-card text-card-foreground shadow-[0_1px_2px_0_rgb(0_0_0/0.05),0_12px_32px_-16px_rgb(0_0_0/0.25)]"
    >
      <p className="flex flex-wrap items-baseline justify-center gap-x-1.5 border-b bg-muted/60 px-4 py-2 text-center text-sm">
        <span>Order within</span>
        <Countdown
          variant="inline"
          units={["hours", "minutes", "seconds"]}
          target={now + CUTOFF_IN}
          now={now}
          labels={{ timer: "Time left to order for Christmas delivery" }}
          completeContent="Next dispatch: tomorrow"
          className="font-semibold"
        />
        <span>for delivery before the 24th</span>
      </p>
      <div className="flex flex-col gap-5 p-4 sm:p-6">
        <header className="flex flex-col-reverse items-start justify-between gap-3 sm:flex-row sm:gap-4">
          <div className="flex flex-col gap-1">
            <h2 id="countdown-demo-title" className="text-base font-semibold tracking-tight">
              Winter gift shop
            </h2>
            <p className="text-sm text-muted-foreground">
              Wrapping is free on every order until Christmas Eve.
            </p>
          </div>
          <span className="shrink-0 rounded-full border bg-background px-2.5 py-1 text-xs font-medium">
            Larchwood Supply
          </span>
        </header>
        <div className="flex flex-col items-center gap-2 rounded-xl border bg-background px-2 py-5">
          <p className="text-xs font-medium text-muted-foreground">Christmas Day in</p>
          <Countdown
            target={christmas(now)}
            now={now}
            labels={{ timer: "Time left to Christmas Day" }}
            completeContent="Merry Christmas"
          />
        </div>
      </div>
    </section>
  )
}
