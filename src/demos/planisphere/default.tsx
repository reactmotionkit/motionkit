"use client"

import { useEffect } from "react"

import { Planisphere, type PlanisphereVariant } from "@/components/sections/planisphere"

const FONTS =
  "https://fonts.googleapis.com/css2?family=EB+Garamond:ital,wght@0,400;0,500;1,400&family=Jost:wght@400;500&family=IBM+Plex+Mono:wght@400;600&display=swap"

const VARIANTS: PlanisphereVariant[] = ["sleeve", "day-print", "slot"]
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

const CSS = `
.kn-root{min-height:100vh;min-height:100dvh;background:oklch(0.2 0.055 268);display:flex;flex-direction:column;justify-content:center}
.kn-root .ps{width:100%;max-width:1520px;margin:0 auto}
`

/** Places already taken: a busy Saturday, a quiet Thursday. */
const TAKEN: Record<string, number> = {
  "2026-11-13": 2,
  "2026-11-14": 3,
  "2026-11-12": 5,
  "2026-11-20": 8,
}
const places = (iso: string) => {
  if (iso in TAKEN) return 8 - (TAKEN[iso] ?? 0)
  let h = 0
  for (const c of iso) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return 8 - (h % 7)
}

/**
 * `?autotype`: a visitor turns the wheel a night forward onto a Sunday (closed), back to Saturday,
 * picks three guests, writes the log and stamps the hold.
 */
async function autotype(alive: () => boolean) {
  const root = document.querySelector<HTMLElement>(".ps")
  if (!root) return
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- typed query helper
  const q = <T extends Element>(sel: string) => (alive() ? root.querySelector<T>(sel) : null)
  const type = async (name: string, text: string, ms: number) => {
    const el = q<HTMLInputElement>(`input[name="${name}"]`)
    if (!el || !alive()) return
    el.focus({ preventScroll: true })
    // eslint-disable-next-line @typescript-eslint/unbound-method -- called with `.call(el, …)` below
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set
    let v = ""
    for (const ch of text) {
      if (!alive()) return
      v += ch
      setter?.call(el, v)
      el.dispatchEvent(new Event("input", { bubbles: true }))
      await wait(ms)
    }
    el.blur()
  }
  await wait(1500)
  q<HTMLButtonElement>(".ps-step--next")?.click()
  await wait(650)
  q<HTMLButtonElement>(".ps-step--next")?.click()
  await wait(900)
  q<HTMLButtonElement>(".ps-step--prev")?.click()
  await wait(500)
  if (alive()) root.querySelectorAll<HTMLInputElement>(`.ps-seats input`)[2]?.click()
  await type("name", "Thandi M.", 34)
  await type("email", "thandi@example.com", 22)
  await wait(500)
  if (alive()) q<HTMLFormElement>("form")?.requestSubmit()
}

export default function PlanisphereDemo({ variant }: { variant?: string }) {
  const params =
    typeof location === "undefined"
      ? new URLSearchParams()
      : new URLSearchParams(typeof location === "undefined" ? "" : location.search)
  const raw = variant ?? params.get("variant") ?? "sleeve"
  const v = (VARIANTS as string[]).includes(raw) ? (raw as PlanisphereVariant) : "sleeve"
  useEffect(() => {
    if (!params.has("autotype")) return
    let on = true
    void autotype(() => on)
    return () => {
      on = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return (
    <div className="kn-root">
      <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
      <link rel="stylesheet" href={FONTS} />
      <style>{CSS}</style>
      <Planisphere variant={v} today="2026-11-11" defaultDate="2026-11-13" placesLeft={places} />
    </div>
  )
}
