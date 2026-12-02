"use client"

import { useRef } from "react"

import { ScrollProgress, type ScrollProgressProps } from "@/components/ui/scroll-progress"
import { definePlayground } from "@/demos/playground"

const chapters = ["Setup", "Your first project", "Inviting the team", "Billing"]

function Reader({
  sections,
  readout,
  ...props
}: Omit<ScrollProgressProps, "container" | "sections" | "readout"> & {
  sections: "none" | "h4"
  readout: "off" | "time" | "percent"
}) {
  const scroller = useRef<HTMLDivElement>(null)
  return (
    <div className="relative w-full max-w-sm overflow-hidden rounded-2xl border bg-card">
      <ScrollProgress
        container={scroller}
        sections={sections === "none" ? undefined : sections}
        readout={readout === "off" ? false : readout}
        {...props}
      />
      <div
        ref={scroller}
        // A scroll region must be reachable with the keyboard.
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
        tabIndex={0}
        role="region"
        aria-label="Guide, scroll to see the bar"
        className="h-56 overflow-y-auto overscroll-contain px-5 pt-10 pb-6 text-sm leading-relaxed text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset"
      >
        <p className="font-medium text-foreground">Getting started guide</p>
        {chapters.map((chapter) => (
          <section key={chapter} className="mt-5">
            <h4 className="scroll-mt-8 font-medium text-foreground">{chapter}</h4>
            <p className="mt-2">
              A short chapter of the guide. Scroll inside the card, or press a tick on the bar to
              jump straight to this heading.
            </p>
            <p className="mt-2">The bar eases after the scroll and never runs ahead of it.</p>
          </section>
        ))}
      </div>
    </div>
  )
}

export default definePlayground({
  component: "ScrollProgress",
  controls: {
    temperament: { type: "select", options: ["calm", "lively", "playful"], default: "lively" },
    color: { type: "select", options: ["primary", "brand"], default: "primary" },
    position: { type: "select", options: ["top", "bottom"], default: "top" },
    // Defaults match the component's, so the generated code stays exact: pick "h4" to see the ticks.
    sections: { type: "select", options: ["none", "h4"], default: "none" },
    readout: { type: "select", options: ["off", "time", "percent"], default: "off" },
    glow: { type: "boolean", default: true },
  },
  render: (props) => <Reader {...props} />,
})
