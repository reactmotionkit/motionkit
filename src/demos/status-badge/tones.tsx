"use client"

import { useState } from "react"

import { StatusBadge, type StatusBadgeTone } from "@/components/ui/status-badge"

const rows: { tone: StatusBadgeTone; label: string }[] = [
  { tone: "neutral", label: "Archived" },
  { tone: "info", label: "In review" },
  { tone: "success", label: "Paid" },
  { tone: "warning", label: "Due soon" },
  { tone: "destructive", label: "Overdue" },
  { tone: "live", label: "Live" },
]

function Clock() {
  return (
    <svg
      viewBox="0 0 12 12"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
    >
      <circle cx="6" cy="6" r="4.75" />
      <path d="M6 3.5V6l1.5 1" />
    </svg>
  )
}

const filters: { tone: StatusBadgeTone; label: string }[] = [
  { tone: "live", label: "Running" },
  { tone: "warning", label: "Due soon" },
  { tone: "destructive", label: "Overdue" },
]

export default function StatusBadgeTones() {
  const [filter, setFilter] = useState<StatusBadgeTone | null>(null)
  return (
    <div className="grid w-full max-w-md gap-3 rounded-2xl border bg-card p-4 text-card-foreground sm:p-5">
      {rows.map((row) => (
        <div key={row.tone} className="flex flex-wrap items-center gap-2">
          <span className="w-20 text-xs text-muted-foreground">{row.tone}</span>
          <StatusBadge tone={row.tone} size="sm">
            {row.label}
          </StatusBadge>
          <StatusBadge tone={row.tone}>{row.label}</StatusBadge>
          <StatusBadge tone={row.tone} marker="icon" icon={<Clock />}>
            {row.label}
          </StatusBadge>
          <StatusBadge tone={row.tone} labelHidden>
            {row.label}
          </StatusBadge>
        </div>
      ))}
      <div className="mt-1 flex flex-wrap items-center gap-2 border-t pt-4">
        <span className="w-20 text-xs text-muted-foreground">Filter</span>
        {filters.map((item) => (
          <StatusBadge key={item.tone} asChild tone={item.tone}>
            <button
              type="button"
              aria-pressed={filter === item.tone}
              className="aria-pressed:[--sb-rim:60%] aria-pressed:[--sb-tint:22%]"
              onClick={() => {
                setFilter((value) => (value === item.tone ? null : item.tone))
              }}
            >
              {item.label}
            </button>
          </StatusBadge>
        ))}
      </div>
    </div>
  )
}
