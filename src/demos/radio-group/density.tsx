"use client"

import { useId, useState } from "react"

import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"

const densities = ["Compact", "Default", "Comfortable"]
const rowHeights: Record<string, string> = { Compact: "h-7", Default: "h-9", Comfortable: "h-11" }
const rows = ["Invoice 0142", "Invoice 0143", "Invoice 0144"]

export default function RadioGroupDensityDemo() {
  const id = useId()
  const [density, setDensity] = useState("Default")

  return (
    <div className="w-full max-w-md rounded-2xl border bg-card text-card-foreground shadow-[0_1px_2px_0_rgb(0_0_0/0.05),0_12px_32px_-16px_rgb(0_0_0/0.25)]">
      <div className="border-b px-4 py-3">
        <h2 id={`${id}-title`} className="text-xs font-medium text-muted-foreground">
          Row density
        </h2>
        <RadioGroup
          orientation="horizontal"
          size="sm"
          aria-labelledby={`${id}-title`}
          value={density}
          onValueChange={setDensity}
          className="mt-2.5"
        >
          {densities.map((option) => (
            <RadioGroupItem key={option} value={option}>
              {option}
            </RadioGroupItem>
          ))}
        </RadioGroup>
      </div>
      <ul className="divide-y text-sm">
        {rows.map((row, index) => (
          <li
            key={row}
            className={`flex items-center justify-between px-4 transition-[height] duration-200 ${rowHeights[density] ?? "h-9"}`}
          >
            <span>{row}</span>
            <span className="text-muted-foreground tabular-nums">
              {(240 + index * 85).toFixed(2)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}
