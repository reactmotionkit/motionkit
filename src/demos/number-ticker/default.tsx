"use client"

import { useEffect, useRef, useState } from "react"

import { NumberTicker } from "@/components/ui/number-ticker"
import { useShouldAnimate } from "@/hooks/use-should-animate"

/* Placeholder order amounts, in euros, that arrive one after another. */
const AMOUNTS = [38, 124, 64, 19, 210, 86, 42]
/* A new order every few seconds: slow enough to read each change before the next one. */
const TICK_MS = 3200

const euros = { style: "currency", currency: "EUR", maximumFractionDigits: 0 } as const

/** Placeholder store numbers, for illustration only. */
export default function NumberTickerDemo() {
  const ref = useRef<HTMLElement>(null)
  // Pause off screen and in hidden tabs; new data is not motion, so it still ticks when reduced.
  const { inView, pageVisible } = useShouldAnimate(ref)
  const [store, setStore] = useState({
    orders: 1284,
    revenue: 48210,
    last: { id: 4820, amount: 64, refunded: false },
  })
  const { orders, revenue, last } = store

  // Orders keep arriving while the panel is on screen and the tab is visible.
  useEffect(() => {
    if (!inView || !pageVisible) return
    const timer = setInterval(() => {
      setStore((s) => {
        const id = s.last.id + 1
        const amount = AMOUNTS[id % AMOUNTS.length] ?? 0
        return {
          orders: s.orders + 1,
          revenue: s.revenue + amount,
          last: { id, amount, refunded: false },
        }
      })
    }, TICK_MS)
    return () => {
      clearInterval(timer)
    }
  }, [inView, pageVisible])

  const refund = () => {
    setStore((s) =>
      s.last.refunded
        ? s
        : { ...s, revenue: s.revenue - s.last.amount, last: { ...s.last, refunded: true } },
    )
  }

  return (
    <section
      ref={ref}
      aria-labelledby="number-ticker-demo-title"
      className="w-full max-w-xl rounded-2xl border bg-card p-1.5 text-card-foreground shadow-[0_1px_2px_0_rgb(0_0_0/0.05),0_12px_32px_-16px_rgb(0_0_0/0.25)]"
    >
      <header className="flex items-center justify-between gap-3 px-4 pt-3.5 pb-3">
        <h2 id="number-ticker-demo-title" className="text-sm font-semibold tracking-tight">
          Storefront today
        </h2>
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <span aria-hidden className="size-1.5 rounded-full bg-success" />
          Live
        </p>
      </header>
      <dl className="grid grid-cols-1 divide-y rounded-xl border bg-background sm:grid-cols-2 sm:divide-x sm:divide-y-0">
        <div className="flex flex-col gap-2 px-4 py-4">
          <dt className="text-xs font-medium text-muted-foreground">Orders</dt>
          <dd className="text-3xl font-semibold tracking-tight">
            <NumberTicker value={orders} from={1248} trend />
          </dd>
        </div>
        <div className="flex flex-col gap-2 px-4 py-4">
          <dt className="text-xs font-medium text-muted-foreground">Net revenue</dt>
          <dd className="text-3xl font-semibold tracking-tight">
            <NumberTicker value={revenue} from={46900} format={euros} delay={0.15} trend announce />
          </dd>
        </div>
      </dl>
      <footer className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 pt-3 pb-2.5">
        <p className="text-xs text-muted-foreground tabular-nums">
          Order #{last.id} · {new Intl.NumberFormat("en-US", euros).format(last.amount)}
          {last.refunded && " · refunded"}
        </p>
        <button
          type="button"
          onClick={refund}
          disabled={last.refunded}
          className="rounded-lg border bg-background px-2.5 py-1 text-xs font-medium shadow-xs transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none active:translate-y-px disabled:pointer-events-none disabled:opacity-50"
        >
          Refund
        </button>
      </footer>
    </section>
  )
}
