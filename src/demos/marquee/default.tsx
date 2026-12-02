"use client"

import { useState } from "react"

import { Marquee } from "@/components/ui/marquee"
import { cn } from "@/lib/utils"

type Tone = "ok" | "warn" | "info"

const events: {
  id: string
  time: string
  service: string
  text: string
  tone: Tone
  detail: string
}[] = [
  {
    id: "deploy",
    time: "14:02",
    service: "api-gateway",
    text: "Deployed v2.14.0",
    tone: "ok",
    detail: "Rolled out to 3 regions in 4 min 12 s by Mara Lind. No error-rate change.",
  },
  {
    id: "latency",
    time: "14:05",
    service: "checkout",
    text: "p95 latency 412 ms",
    tone: "warn",
    detail: "Above the 300 ms objective for 6 minutes. Paging the payments on-call.",
  },
  {
    id: "scale",
    time: "14:07",
    service: "worker-pool",
    text: "Scaled 6 → 9 nodes",
    tone: "info",
    detail: "Queue depth crossed 2,000 jobs. Autoscaler added 3 nodes in eu-west.",
  },
  {
    id: "incident",
    time: "14:11",
    service: "search",
    text: "Resolved INC-208",
    tone: "ok",
    detail: "Cache hit rate back to 97% after the index rebuild. Closed by Theo Varga.",
  },
]

const dot: Record<Tone, string> = {
  ok: "bg-success",
  warn: "bg-warning",
  info: "bg-muted-foreground/60",
}

export default function MarqueeDemo() {
  const [paused, setPaused] = useState(false)
  const [selected, setSelected] = useState("latency")
  const current = events.find((event) => event.id === selected) ?? events[0]

  return (
    <div className="w-full max-w-xl rounded-2xl border bg-card text-card-foreground shadow-[0_1px_2px_oklch(0_0_0/0.04),0_12px_32px_-16px_oklch(0.3_0.05_260/0.25)]">
      <div className="flex items-center justify-between gap-3 px-4 pt-4">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold">Live activity</h3>
          <p className="text-xs text-muted-foreground">Production · last 15 minutes</p>
        </div>
        <button
          type="button"
          aria-pressed={paused}
          onClick={() => {
            setPaused((value) => !value)
          }}
          className="inline-flex h-8 shrink-0 items-center gap-2 rounded-full border bg-background px-3 text-xs font-medium transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none active:scale-[0.97]"
        >
          <span
            aria-hidden
            className={cn(
              "size-2 rounded-full",
              paused
                ? "bg-muted-foreground/60"
                : "animate-pulse bg-success motion-reduce:animate-none",
            )}
          />
          {paused ? "Resume" : "Pause"}
        </button>
      </div>

      <Marquee
        aria-label="Production events"
        paused={paused}
        speed={28}
        gap="0.5rem"
        className="mt-3 border-y bg-muted/40 py-2.5"
      >
        {events.map((event) => (
          <button
            key={event.id}
            type="button"
            aria-pressed={selected === event.id}
            onClick={() => {
              setSelected(event.id)
            }}
            className={cn(
              "inline-flex h-8 items-center gap-2 rounded-full border px-3 text-xs whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
              selected === event.id
                ? "border-foreground/20 bg-background shadow-xs"
                : "border-transparent hover:bg-background/70",
            )}
          >
            <span aria-hidden className={cn("size-1.5 rounded-full", dot[event.tone])} />
            <span className="text-muted-foreground tabular-nums">{event.time}</span>
            <span className="font-medium">{event.service}</span>
            <span className="text-muted-foreground">{event.text}</span>
          </button>
        ))}
      </Marquee>

      {current && (
        <div aria-live="polite" className="flex items-start gap-3 px-4 py-4">
          <span
            aria-hidden
            className={cn("mt-1.5 size-2 shrink-0 rounded-full", dot[current.tone])}
          />
          <div className="min-w-0">
            <p className="text-sm font-medium">
              {current.service} · {current.text}
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {current.time} · {current.detail}
            </p>
          </div>
        </div>
      )}
    </div>
  )
}
