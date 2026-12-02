"use client"

import { useEffect, useState } from "react"

import { Countdown } from "@/components/ui/countdown"
import { PromoBanner, PromoBannerAction } from "@/components/ui/promo-banner"

/*
 * Rifugio Selle is an invented alpine outfitter, for illustration only. In a real store the end is
 * a fixed instant ("2026-12-31T23:59:00+01:00"); here it stays 2 days 14 h ahead of the visitor's
 * clock, read after mount (never during render), from a fixed reading before.
 */
const FIXED_NOW = Date.UTC(2026, 11, 27, 9, 47, 12)
const SALE_LEFT = ((2 * 24 + 14) * 3600 + 12 * 60 + 5) * 1000

const PRODUCTS = [
  { name: "Ridge shell jacket", price: "€189", was: "€270", tone: "bg-brand/25" },
  { name: "Merino base layer", price: "€62", was: "€89", tone: "bg-muted" },
  { name: "Down mitts", price: "€38", was: "€54", tone: "bg-secondary" },
  { name: "Touring poles", price: "€84", was: "€120", tone: "bg-brand/10" },
] as const

export default function PromoBannerDemo() {
  const [open, setOpen] = useState(true)
  const [now, setNow] = useState(FIXED_NOW)
  useEffect(() => {
    const timer = setTimeout(() => {
      setNow(Date.now())
    }, 0)
    return () => {
      clearTimeout(timer)
    }
  }, [])

  return (
    <div className="w-full max-w-3xl overflow-hidden rounded-2xl border bg-background text-foreground shadow-[0_1px_2px_0_rgb(0_0_0/0.05),0_12px_32px_-16px_rgb(0_0_0/0.25)]">
      <PromoBanner
        id="winter-sale-2026"
        variant="sale"
        open={open}
        onOpenChange={setOpen}
        heightVariable={false}
        figure="−30%"
        dismissLabel="Dismiss the winter sale banner"
        countdown={
          <span className="flex flex-wrap items-baseline gap-x-1.5">
            <span className="whitespace-nowrap">Ends in</span>
            <Countdown
              variant="inline"
              target={now + SALE_LEFT}
              now={now}
              labels={{ timer: "Time left in the winter sale" }}
              completeContent="Sale ended"
            />
          </span>
        }
        action={<PromoBannerAction href="#sale">Shop the sale</PromoBannerAction>}
      >
        Winter sale, last week: shells, layers and mitts.
      </PromoBanner>

      <header className="flex items-center justify-between gap-4 border-b px-4 py-3 sm:px-6">
        <span className="text-sm font-semibold tracking-tight">Rifugio Selle</span>
        <nav aria-label="Store" className="hidden gap-5 text-sm text-muted-foreground sm:flex">
          <a href="#men" className="hover:text-foreground">
            Men
          </a>
          <a href="#women" className="hover:text-foreground">
            Women
          </a>
          <a href="#gear" className="hover:text-foreground">
            Gear
          </a>
        </nav>
        <a
          href="#bag"
          className="rounded-full border px-3 py-1 text-xs font-medium hover:bg-accent"
        >
          Bag · 2
        </a>
      </header>

      <div className="flex flex-col gap-3 p-4 sm:p-6">
        <div className="flex min-h-7 items-center justify-between gap-3">
          <h2 className="text-sm font-semibold">Winter sale</h2>
          {!open && (
            <button
              type="button"
              onClick={() => {
                setOpen(true)
              }}
              className="rounded-full border px-3 py-1 text-xs font-medium hover:bg-accent"
            >
              Show the bar again
            </button>
          )}
        </div>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {PRODUCTS.map((product) => (
            <li key={product.name} className="flex flex-col gap-1.5">
              <div aria-hidden className={`aspect-[4/5] rounded-xl ${product.tone}`} />
              <span className="text-xs font-medium">{product.name}</span>
              <span className="text-xs">
                {product.price}{" "}
                <span className="text-muted-foreground line-through">{product.was}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
