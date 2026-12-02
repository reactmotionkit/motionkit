"use client"

import { AnimatePresence, motion } from "motion/react"
import { useId, useState } from "react"

import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { useMotionKit } from "@/lib/motion-kit"

const methods = [
  {
    value: "standard",
    title: "Standard",
    description: "3–5 business days · Free",
    summary: "Arrives in 3–5 business days",
  },
  {
    value: "express",
    title: "Express",
    description: "1–2 business days · 9.00",
    summary: "Arrives in 1–2 business days",
  },
  {
    value: "pickup",
    title: "Pickup point",
    description: "Collect from a nearby locker · Free",
    summary: "Ready at the locker in 2–3 business days",
  },
]

export default function RadioGroupDemo() {
  const id = useId()
  const [method, setMethod] = useState("standard")
  const motionKit = useMotionKit()
  const summary = methods.find((option) => option.value === method)?.summary

  return (
    <div className="w-full max-w-sm rounded-2xl border bg-card p-1.5 text-card-foreground shadow-[0_1px_2px_0_rgb(0_0_0/0.05),0_12px_32px_-16px_rgb(0_0_0/0.25)]">
      <div className="flex items-baseline justify-between gap-3 px-4 pt-3.5 pb-3">
        <h2 id={`${id}-title`} className="text-sm font-semibold tracking-tight">
          Delivery
        </h2>
        <span className="text-xs text-muted-foreground tabular-nums">Step 2 of 3</span>
      </div>
      <div className="rounded-xl border bg-background px-4 py-4">
        <RadioGroup aria-labelledby={`${id}-title`} value={method} onValueChange={setMethod}>
          {methods.map((option) => (
            <RadioGroupItem
              key={option.value}
              value={option.value}
              description={option.description}
            >
              {option.title}
            </RadioGroupItem>
          ))}
        </RadioGroup>
      </div>
      <div className="relative h-9 overflow-hidden px-4">
        <AnimatePresence initial={false} mode="popLayout">
          <motion.p
            key={summary}
            className="absolute inset-x-4 top-1/2 -translate-y-1/2 truncate text-xs text-muted-foreground"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={motionKit.fade}
          >
            {summary}
          </motion.p>
        </AnimatePresence>
      </div>
    </div>
  )
}
