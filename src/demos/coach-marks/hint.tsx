"use client"

import { useMemo, useState } from "react"

import { CoachMarks, type CoachMarksStep } from "@/components/ui/coach-marks"

import { part, primaryButton, secondaryButton } from "./_screen"

const REPORTS = [
  { name: "Revenue by customer", range: "Oct 1 – Oct 31" },
  { name: "Overdue invoices", range: "As of today" },
  { name: "Tax summary", range: "Q3" },
]

/** Reports page: a single announcement on the Export button. */
export default function CoachMarksHintDemo() {
  const [screen, setScreen] = useState<HTMLDivElement | null>(null)
  const steps = useMemo<CoachMarksStep[]>(
    () => [
      {
        id: "export",
        target: part(screen, "export"),
        title: "Exports include line items",
        body: "CSV and Excel exports now carry every line item, with tax per row.",
        side: "bottom",
      },
    ],
    [screen],
  )

  return (
    <div
      ref={setScreen}
      className="relative isolate w-full max-w-[40rem] overflow-hidden rounded-2xl border bg-card text-card-foreground shadow-[0_1px_2px_0_rgb(0_0_0/0.05),0_12px_32px_-16px_rgb(0_0_0/0.25)]"
    >
      <div className="flex items-center justify-between gap-3 p-4">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold">Reports</h3>
          <p className="mt-0.5 text-xs text-muted-foreground">3 saved reports</p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" className={secondaryButton}>
            Share
          </button>
          <button type="button" data-tour="export" className={primaryButton}>
            Export
          </button>
        </div>
      </div>
      <ul className="border-t text-sm">
        {REPORTS.map((r) => (
          <li
            key={r.name}
            className="flex items-center justify-between gap-3 border-b px-4 py-3 last:border-b-0"
          >
            <span className="font-medium">{r.name}</span>
            <span className="text-xs text-muted-foreground">{r.range}</span>
          </li>
        ))}
      </ul>
      <div className="h-20" />
      {screen ? (
        <CoachMarks preset="hint" container={screen} steps={steps} moveFocus={false} />
      ) : null}
    </div>
  )
}
