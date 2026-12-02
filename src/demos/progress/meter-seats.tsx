"use client"

import { useState } from "react"

import { Progress } from "@/components/ui/progress"

const MAX_SEATS = 50

export default function ProgressMeterSeatsDemo() {
  const [seats, setSeats] = useState(46)

  return (
    <div className="w-full max-w-md rounded-2xl border bg-card text-card-foreground shadow-[0_1px_2px_0_rgb(0_0_0/0.05),0_12px_32px_-16px_rgb(0_0_0/0.25)]">
      <div className="border-b px-4 py-3 sm:px-5">
        <h3 className="text-sm font-semibold">Plan</h3>
        <p className="text-xs text-muted-foreground">Seats in this workspace.</p>
      </div>
      <div className="grid gap-4 px-4 py-4 sm:px-5">
        <Progress
          variant="meter"
          label="Seats used"
          value={seats}
          max={MAX_SEATS}
          formatValue={(value, max) => `${String(value)} of ${String(max)}`}
          getValueLabel={(value, max) => `${String(value)} of ${String(max)} seats used`}
        />
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={() => {
              setSeats((current) => Math.max(0, current - 4))
            }}
            className="h-9 rounded-[8px] px-4 text-sm font-medium text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            Remove
          </button>
          <button
            type="button"
            onClick={() => {
              setSeats((current) => Math.min(MAX_SEATS, current + 2))
            }}
            className="h-9 rounded-[8px] bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90"
          >
            Invite
          </button>
        </div>
      </div>
    </div>
  )
}
