"use client"

import { useRef } from "react"

import { Snowfall } from "@/components/effects/snowfall"

// Rifugio Selle, an invented alpine outfitter. The snow falls behind the shop: it passes under the
// product cards and ends on the translucent header (`shelter`), so nothing is ever crossed.
const PRODUCTS = [
  { name: "Merino base layer", note: "200 g/m², three colours", price: "€89", art: "ball" },
  { name: "Down hood jacket", note: "800 fill, packs to a fist", price: "€329", art: "pill" },
  { name: "Ridge wool beanie", note: "Double-knit, one size", price: "€39", art: "tile" },
  { name: "Touring gloves", note: "Goat leather palm", price: "€74", art: "pair" },
] as const

type Art = (typeof PRODUCTS)[number]["art"]

/** Placeholder product art: kit shapes on a lit card, no photography. */
function ProductArt({ art }: { art: Art }) {
  return (
    <div
      aria-hidden
      className="relative grid aspect-[4/3] place-items-center overflow-hidden rounded-xl bg-gradient-to-b from-muted to-background"
    >
      <span className="absolute right-[18%] bottom-[16%] left-[18%] h-3 rounded-full bg-foreground/10 blur-md" />
      {art === "ball" && (
        <span className="size-[42%] rounded-full bg-gradient-to-br from-brand/80 to-brand shadow-[inset_-6px_-8px_16px_rgb(0_0_0/0.18),inset_6px_6px_12px_rgb(255_255_255/0.35)]" />
      )}
      {art === "pill" && (
        <span className="h-[30%] w-[64%] -rotate-12 rounded-full bg-gradient-to-br from-foreground/70 to-foreground shadow-[inset_4px_6px_12px_rgb(255_255_255/0.22)]" />
      )}
      {art === "tile" && (
        <span className="size-[40%] rotate-6 rounded-2xl bg-gradient-to-br from-brand-muted to-brand/60 shadow-[inset_4px_6px_12px_rgb(255_255_255/0.4)]" />
      )}
      {art === "pair" && (
        <span className="flex gap-[6%]">
          <span className="h-16 w-10 -rotate-6 rounded-full bg-gradient-to-b from-foreground/60 to-foreground/85" />
          <span className="h-16 w-10 rotate-6 rounded-full bg-gradient-to-b from-brand/70 to-brand" />
        </span>
      )}
    </div>
  )
}

export default function Demo() {
  const header = useRef<HTMLElement>(null)
  return (
    <Snowfall
      shelter={[header]}
      className="@container min-h-[100cqh] w-full bg-[radial-gradient(120%_70%_at_20%_0%,var(--muted),var(--background)_70%)] text-foreground"
    >
      <header
        ref={header}
        className="sticky top-0 z-10 border-b border-border/70 bg-background/70 backdrop-blur-md"
      >
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 @md:px-8">
          <span className="flex items-center gap-2 text-base font-semibold tracking-tight">
            <span aria-hidden className="size-3 rounded-full bg-brand" />
            Rifugio Selle
          </span>
          <nav aria-label="Shop" className="hidden gap-6 text-sm text-muted-foreground @2xl:flex">
            <a href="#touring" className="hover:text-foreground">
              Touring
            </a>
            <a href="#layers" className="hover:text-foreground">
              Layers
            </a>
            <a href="#journal" className="hover:text-foreground">
              Journal
            </a>
          </nav>
          <button
            type="button"
            className="rounded-full border border-border bg-background px-4 py-1.5 text-sm font-medium transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            Cart · 2
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pt-10 pb-14 @md:px-8 @md:pt-16">
        <p className="inline-flex items-center gap-2 rounded-full border border-border bg-background px-3 py-1 text-xs font-medium">
          <span aria-hidden className="size-1.5 rounded-full bg-brand" />
          Winter sale · 20% off shells until 6 January
        </p>
        <h2 className="mt-5 max-w-[16ch] text-4xl leading-[1.02] font-semibold tracking-tight text-balance @2xl:text-6xl">
          Kit for long days above the tree line.
        </h2>
        <p className="mt-4 max-w-md text-base text-muted-foreground">
          Wool, down and leather, tested on the Selle ridge every season. Free shipping over €120.
        </p>

        <ul className="mt-10 grid grid-cols-1 gap-4 @sm:grid-cols-2 @4xl:mt-14 @4xl:grid-cols-4">
          {PRODUCTS.map((p) => (
            <li
              key={p.name}
              className="group rounded-2xl border border-border bg-card p-3 text-card-foreground shadow-sm transition-transform hover:-translate-y-0.5"
            >
              <ProductArt art={p.art} />
              <div className="flex items-start justify-between gap-3 px-1 pt-3 pb-1">
                <div>
                  <h2 className="text-sm font-medium">{p.name}</h2>
                  <p className="mt-0.5 text-xs text-muted-foreground">{p.note}</p>
                </div>
                <span className="text-sm font-semibold tabular-nums">{p.price}</span>
              </div>
            </li>
          ))}
        </ul>
      </main>
    </Snowfall>
  )
}
