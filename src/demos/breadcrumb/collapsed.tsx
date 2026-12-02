"use client"

import { useInView } from "motion/react"
import { useEffect, useLayoutEffect, useRef, useState } from "react"

import { Breadcrumb, type BreadcrumbItem } from "@/components/ui/breadcrumb"

const PATH: BreadcrumbItem[] = [
  { id: "workspace", label: "Workspace", href: "#workspace" },
  { id: "projects", label: "Projects", href: "#projects" },
  { id: "project-a", label: "Project A", href: "#project-a" },
  { id: "design", label: "Design", href: "#design" },
  { id: "handoff", label: "Handoff", href: "#handoff" },
  { id: "invoice-1042", label: "Invoice #1042" },
]

/* How long the record's name takes to arrive after the card comes into view (ms). */
const LOAD_MS = 900

/* Below this card width only the root and the record stay around "…" (the toolbar meta keeps its room). */
const NARROW_PX = 400

/** A table toolbar deep in a project: the middle levels wait inside "…" (`sm`, `maxItems` 3). */
export default function BreadcrumbCollapsed() {
  const card = useRef<HTMLDivElement>(null)
  const inView = useInView(card, { once: true, amount: 0.6 })
  const [loaded, setLoaded] = useState(false)
  const [narrow, setNarrow] = useState(false)

  /*
   * Measured before the first paint (and on resize): a 320 px card never shows the wide path,
   * and the Breadcrumb remounts on the breakpoint (key below) so the switch never plays a fold.
   */
  useLayoutEffect(() => {
    const node = card.current
    if (!node) return
    setNarrow(node.clientWidth < NARROW_PX)
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setNarrow(entry.contentRect.width < NARROW_PX)
    })
    observer.observe(node)
    return () => {
      observer.disconnect()
    }
  }, [])

  // The invoice's name is fetched once the toolbar is on screen: a muted pill stands in.
  useEffect(() => {
    if (!inView) return
    const timer = setTimeout(() => {
      setLoaded(true)
    }, LOAD_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [inView])

  return (
    <div
      ref={card}
      className="w-full max-w-xl overflow-hidden rounded-2xl border bg-card text-card-foreground shadow-[0_1px_2px_0_rgb(0_0_0/0.05),0_12px_32px_-18px_rgb(0_0_0/0.25)]"
    >
      <div className="flex items-center gap-2 border-b px-3 py-2">
        <Breadcrumb
          key={narrow ? "narrow" : "wide"}
          size="sm"
          className="min-w-0 flex-1"
          aria-label="Record path"
          items={PATH.map((item, index) =>
            index === PATH.length - 1 ? { ...item, loading: !loaded } : item,
          )}
          maxItems={3}
          itemsBeforeCollapse={1}
          itemsAfterCollapse={narrow ? 1 : 2}
          onNavigate={(_item, event) => {
            event.preventDefault()
          }}
        />
        <span className="shrink-0 text-xs text-muted-foreground tabular-nums">3 lines</span>
      </div>
      <table className="w-full text-sm">
        <caption className="sr-only">Invoice lines</caption>
        <thead>
          <tr className="text-left text-xs text-muted-foreground">
            <th scope="col" className="px-3 py-2 font-medium">
              Item
            </th>
            <th scope="col" className="px-3 py-2 text-right font-medium">
              Amount
            </th>
          </tr>
        </thead>
        <tbody className="tabular-nums">
          {[
            ["Design review", "1,200.00"],
            ["Prototype", "860.00"],
            ["Handoff notes", "240.00"],
          ].map(([item, amount]) => (
            <tr key={item} className="border-t">
              <td className="px-3 py-2">{item}</td>
              <td className="px-3 py-2 text-right">{amount}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
