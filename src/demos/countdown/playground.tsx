"use client"

import { useEffect, useState } from "react"

import { Countdown, type CountdownProps } from "@/components/ui/countdown"
import { definePlayground } from "@/demos/playground"

/* The target is set on mount from the clock (never during render), `seconds` from then. */
function Stage({
  seconds,
  ...props
}: Omit<CountdownProps, "target" | "now"> & { seconds: number }) {
  const [clock, setClock] = useState<number | null>(null)
  useEffect(() => {
    const timer = setTimeout(() => {
      setClock(Date.now())
    }, 0)
    return () => {
      clearTimeout(timer)
    }
  }, [])
  if (clock === null) return <Countdown target={seconds * 1000} now={0} {...props} />
  return <Countdown target={clock + seconds * 1000} now={clock} {...props} />
}

export default definePlayground({
  component: "Countdown",
  controls: {
    seconds: { type: "number", min: 5, max: 400_000, step: 5, default: 75, code: false },
    variant: { type: "select", options: ["tiles", "inline"], default: "tiles" },
    size: { type: "select", options: ["sm", "md", "lg"], default: "md" },
    shed: { type: "boolean", default: true },
    completeContent: { type: "text", default: "Doors open" },
    temperament: { type: "select", options: ["calm", "lively", "playful"], default: "lively" },
  },
  // Remount on every change, so the countdown starts again from `seconds`.
  render: ({ seconds, ...props }) => (
    <Stage key={JSON.stringify({ seconds, ...props })} seconds={seconds} {...props} />
  ),
  code: ({ props }) =>
    `<Countdown target="2026-12-24T23:59:00+01:00"${props.length ? ` ${props.join(" ")}` : ""} />`,
})
