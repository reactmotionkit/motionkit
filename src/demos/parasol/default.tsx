"use client"

import { useEffect } from "react"

import { Parasol, type ParasolVariant } from "@/components/sections/parasol"

const FONTS =
  "https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@0;1&family=Geist+Mono:wght@400;500&family=Geist:wght@400;500;600&display=swap"

export default function Demo({ variant }: { variant?: string }) {
  useEffect(() => {
    if (document.querySelector("link[data-parasol-fonts]")) return
    const l = document.createElement("link")
    l.rel = "stylesheet"
    l.href = FONTS
    l.dataset.parasolFonts = ""
    document.head.append(l)
  }, [])
  const v = (variant ?? "striped") as ParasolVariant
  return (
    <Parasol
      variant={v}
      gores={v === "scalloped" ? 12 : 8}
      content={{
        brand: "Kiosco Azahar",
        eyebrow: "Plaza del Patriarca · Valencia · since 1964",
      }}
      colors={{
        canopy: "oklch(0.90 0.15 100)",
        stripe: "oklch(0.97 0.02 95)",
        paving: "oklch(0.84 0.07 45)",
        shade: "oklch(0.50 0.09 350)",
        pole: "oklch(0.62 0.21 30)",
        ink: "oklch(0.24 0.04 300)",
      }}
      displayFont='"Instrument Serif", Georgia, serif'
      bodyFont='"Geist", ui-sans-serif, system-ui, sans-serif'
      monoFont='"Geist Mono", ui-monospace, monospace'
    />
  )
}
