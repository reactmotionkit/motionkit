"use client"

import { useEffect, useRef, useState } from "react"

import { Progress } from "@/components/ui/progress"

const steps = [
  "Create a workspace",
  "Invite a teammate",
  "Connect a data source",
  "Build a first report",
  "Set up alerts",
]

/* The demo's stand-in for saving the step: the ring waits, indeterminate, meanwhile. */
const SAVE_MS = 1200

export default function ProgressRingChecklistDemo() {
  const [done, setDone] = useState(3)
  const [saving, setSaving] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current)
    },
    [],
  )

  function save(next: number) {
    if (timer.current) clearTimeout(timer.current)
    setSaving(true)
    timer.current = setTimeout(() => {
      setSaving(false)
      setDone(next)
    }, SAVE_MS)
  }

  const left = steps.length - done

  return (
    <div className="w-full max-w-sm rounded-2xl border bg-card text-card-foreground shadow-[0_1px_2px_0_rgb(0_0_0/0.05),0_12px_32px_-16px_rgb(0_0_0/0.25)]">
      <div className="flex items-center gap-4 border-b px-4 py-4 sm:px-5">
        <Progress
          variant="ring"
          value={saving ? null : done}
          max={steps.length}
          aria-label="Onboarding"
          getValueLabel={(value, max) => `${String(value)} of ${String(max)} steps`}
          formatValue={(value, max) => `${String(value)}/${String(max)}`}
        />
        <div className="min-w-0">
          <h3 className="text-sm font-semibold">Onboarding</h3>
          <p className="text-xs text-muted-foreground">
            {saving
              ? "Saving…"
              : left === 0
                ? "All steps done."
                : `${String(left)} ${left === 1 ? "step" : "steps"} left.`}
          </p>
        </div>
      </div>
      <ul className="grid gap-1 px-2 py-2">
        {steps.map((step, index) => {
          const checked = index < done
          return (
            <li key={step}>
              <button
                type="button"
                onClick={() => {
                  save(checked ? index : index + 1)
                }}
                aria-pressed={checked}
                className="flex h-9 w-full items-center gap-3 rounded-[8px] px-3 text-left text-sm hover:bg-accent"
              >
                <span
                  aria-hidden
                  className={
                    checked
                      ? "size-2 shrink-0 rounded-full bg-primary"
                      : "size-2 shrink-0 rounded-full shadow-[inset_0_0_0_1px_var(--muted-foreground)]"
                  }
                />
                <span
                  className={checked ? "text-muted-foreground line-through" : "text-foreground"}
                >
                  {step}
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
