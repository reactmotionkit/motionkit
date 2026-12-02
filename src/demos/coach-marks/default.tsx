"use client"

import { useEffect, useMemo, useState } from "react"

import { CoachMarks } from "@/components/ui/coach-marks"

import { InvoicesScreen, invoiceSteps } from "./_screen"

/*
 * The tour advances from Search to Filters by itself, once per page load: a remount (switching
 * the temperament in the docs) opens at rest on Filters instead of replaying it. "Replay"
 * plays it again. Advancing at 250 ms leaves the slowest flight settled before 1500 ms.
 */
let played = false
const ADVANCE_MS = 250

/** Billing → Invoices with a four-step onboarding tour. */
export default function CoachMarksDemo() {
  const [screen, setScreen] = useState<HTMLDivElement | null>(null)
  const [open, setOpen] = useState(true)
  const [step, setStep] = useState(played ? 1 : 0)
  const [run, setRun] = useState(played ? -1 : 0)
  const steps = useMemo(() => invoiceSteps(screen), [screen])

  useEffect(() => {
    if (run < 0) return
    const timer = setTimeout(() => {
      played = true
      setStep(1)
    }, ADVANCE_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [run])

  return (
    <InvoicesScreen
      ref={setScreen}
      corner={
        <button
          type="button"
          data-slot="replay"
          onClick={() => {
            setOpen(true)
            setStep(0)
            setRun((r) => Math.max(0, r) + 1)
          }}
          className="inline-flex h-9 cursor-pointer items-center rounded-[8px] px-3 text-sm font-medium text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          Replay
        </button>
      }
    >
      {screen ? (
        <CoachMarks
          container={screen}
          steps={steps}
          open={open}
          onOpenChange={setOpen}
          step={step}
          onStepChange={setStep}
          moveFocus={false}
        />
      ) : null}
    </InvoicesScreen>
  )
}
