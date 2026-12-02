"use client"

import { useEffect } from "react"

import { BluePeter, type BluePeterVariant } from "@/components/sections/blue-peter"

const FONTS =
  "https://fonts.googleapis.com/css2?family=Libre+Caslon+Display&family=Libre+Caslon+Text:ital@1&family=IBM+Plex+Mono:wght@400;500&family=IBM+Plex+Sans:wght@400;500;600&display=swap"

export default function Demo({ variant }: { variant?: string }) {
  useEffect(() => {
    if (document.querySelector("link[data-blue-peter-fonts]")) return
    const l = document.createElement("link")
    l.rel = "stylesheet"
    l.href = FONTS
    l.dataset.bluePeterFonts = ""
    document.head.append(l)
  }, [])
  const v = (variant ?? "frame") as BluePeterVariant
  return (
    <BluePeter
      variant={v}
      content={{
        eyebrow: "Skonnert Idun · 1913 · Svendborg → Bergen",
        headline: { lead: "We sail on the", emphasis: "fourteenth", tail: "." },
        lede: "Twelve berths, nine taken. No experience asked: you will stand watches, steer and haul.",
        action: { label: "Sign on as crew", href: "#sign-on" },
        link: { label: "Read the passage plan", href: "#passage" },
        reassurance: "€1,480, oilskins included. Deposit back in full until 1 May.",
        count: { value: 3, from: 12, label: "berths left" },
      }}
      colors={{
        field: "oklch(0.42 0.16 262)",
        panel: "oklch(0.96 0.02 95)",
        rope: "oklch(0.78 0.07 80)",
        brass: "oklch(0.76 0.12 85)",
        signal: "oklch(0.60 0.22 30)",
        ink: "oklch(0.22 0.05 265)",
      }}
      displayFont='"Libre Caslon Display", "Libre Caslon Text", Georgia, serif'
      emphasisFont='"Libre Caslon Text", Georgia, serif'
      bodyFont='"IBM Plex Sans", ui-sans-serif, system-ui, sans-serif'
      monoFont='"IBM Plex Mono", ui-monospace, monospace'
    />
  )
}
