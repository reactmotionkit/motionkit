"use client"

import { useMemo, useState } from "react"

import { CoachMarks, type CoachMarksPreset } from "@/components/ui/coach-marks"
import type { Temperament } from "@/lib/motion"
import { definePlayground } from "@/demos/playground"

import { InvoicesScreen, invoiceSteps } from "./_screen"

interface StageProps {
  preset: CoachMarksPreset
  temperament: Temperament
  scrim: number
  interactive: boolean
}

function Stage({ preset, temperament, scrim, interactive }: StageProps) {
  const [screen, setScreen] = useState<HTMLDivElement | null>(null)
  const [run, setRun] = useState(0)
  const [open, setOpen] = useState(true)
  const steps = useMemo(() => {
    const all = invoiceSteps(screen)
    return preset === "hint" ? all.slice(2, 3) : preset === "beacons" ? all.slice(0, 3) : all
  }, [screen, preset])
  return (
    <InvoicesScreen
      ref={setScreen}
      corner={
        <button
          type="button"
          onClick={() => {
            setOpen(true)
            setRun((r) => r + 1)
          }}
          className="inline-flex h-9 cursor-pointer items-center rounded-[8px] px-3 text-sm font-medium text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          Restart
        </button>
      }
    >
      {screen ? (
        <CoachMarks
          key={`${preset}-${String(run)}`}
          container={screen}
          preset={preset}
          temperament={temperament}
          scrim={scrim}
          interactive={interactive}
          steps={steps}
          open={open}
          onOpenChange={setOpen}
          moveFocus={false}
        />
      ) : null}
    </InvoicesScreen>
  )
}

export default definePlayground({
  component: "CoachMarks",
  controls: {
    preset: { type: "select", options: ["tour", "beacons", "hint"], default: "tour" },
    temperament: { type: "select", options: ["calm", "lively", "playful"], default: "lively" },
    scrim: { type: "number", min: 0.2, max: 0.8, step: 0.05, default: 0.55 },
    interactive: { type: "boolean", default: false },
  },
  render: (props) => <Stage {...props} />,
})
