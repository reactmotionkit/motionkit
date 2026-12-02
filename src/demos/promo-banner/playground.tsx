"use client"

import { useState } from "react"

import { PromoBanner, type PromoBannerProps } from "@/components/ui/promo-banner"
import { definePlayground } from "@/demos/playground"

/* A strip of placeholder page under the banner, with a way back after a dismissal. */
function Stage(props: Omit<PromoBannerProps, "id" | "open" | "onOpenChange">) {
  const [open, setOpen] = useState(true)
  return (
    <div className="w-full max-w-2xl overflow-hidden rounded-2xl border bg-background">
      <PromoBanner
        id="playground"
        open={open}
        onOpenChange={setOpen}
        heightVariable={false}
        {...props}
      />
      <div className="flex min-h-24 items-center justify-center p-4 text-xs text-muted-foreground">
        {open ? (
          "Page content"
        ) : (
          <button
            type="button"
            onClick={() => {
              setOpen(true)
            }}
            className="rounded-full border px-3 py-1 font-medium text-foreground hover:bg-accent"
          >
            Show again
          </button>
        )}
      </div>
    </div>
  )
}

export default definePlayground({
  component: "PromoBanner",
  controls: {
    variant: { type: "select", options: ["announcement", "sale"], default: "sale" },
    figure: { type: "text", default: "−30%" },
    children: { type: "text", default: "Winter sale, last week: shells, layers and mitts." },
    dismissible: { type: "boolean", default: true },
    temperament: { type: "select", options: ["calm", "lively", "playful"], default: "lively" },
  },
  // Remount on every change, so the flap swings in again.
  render: ({ children, ...props }) => (
    <Stage key={JSON.stringify(props)} {...props}>
      {children}
    </Stage>
  ),
  code: ({ values, props }) =>
    `<PromoBanner id="winter-sale-2026"${props.length ? ` ${props.filter((p) => !p.startsWith("children")).join(" ")}` : ""}>\n  ${String(values.children)}\n</PromoBanner>`,
})
