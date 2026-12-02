"use client"

import {
  MISTED_DEFAULT_TESTIMONIALS,
  Misted,
  type MistedVariant,
} from "@/components/sections/misted"

const city = "/sections/city.webp"

const FONTS =
  "https://fonts.googleapis.com/css2?family=Caveat:wght@600&family=Gothic+A1:wght@500;600;700;800&family=Red+Hat+Mono:wght@500;600&display=swap"

const WALL = "oklch(0.30 0.035 50)"

const CSS = `
.on-root{min-height:100vh;min-height:100dvh;box-sizing:border-box;padding:clamp(10px,1.6vw,22px);
  background:radial-gradient(120% 90% at 50% 0%,oklch(0.36 0.04 55),${WALL} 70%);
  --misted-hand:"Caveat",cursive;--misted-sans:"Gothic A1",ui-sans-serif,system-ui,sans-serif;
  --misted-mono:"Red Hat Mono",ui-monospace,monospace}
.on-root .misted--pane,.on-root .misted--triptych{height:calc(100dvh - 2 * clamp(10px,1.6vw,22px));min-height:600px}
.on-root[data-v="porthole"]{display:grid;place-items:center}
.on-root .misted--porthole{width:min(100%,420px)}
@media (max-width:760px){.on-root .misted--pane,.on-root .misted--triptych{height:auto;min-height:0}}
`

/** The porthole shows the shorter notes first. */
const PORTHOLE = [2, 0, 3].flatMap((i) => MISTED_DEFAULT_TESTIMONIALS[i] ?? [])

export default function MistedDemo({ variant }: { variant?: string }) {
  const v = (variant ??
    new URLSearchParams(typeof location === "undefined" ? "" : location.search).get("variant") ??
    "pane") as MistedVariant
  return (
    <div className="on-root" data-v={v}>
      <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
      <link rel="stylesheet" href={FONTS} />
      <style>{CSS}</style>
      <Misted
        variant={v}
        image={city}
        content={v === "porthole" ? { testimonials: PORTHOLE } : undefined}
        imageFrame={{ bottom: 0.8, x: 0.5, y: 0.45 }}
      />
    </div>
  )
}
