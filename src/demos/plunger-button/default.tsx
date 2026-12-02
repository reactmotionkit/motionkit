"use client"

import { useInView } from "motion/react"
import { useEffect, useRef, useState } from "react"

import { PlungerButton, type PlungerButtonState } from "@/components/ui/plunger-button"
import { cn } from "@/lib/utils"

/* Placeholder release of a fictional service. */
const CHECKS = [
  { name: "Build", meta: "2m 14s" },
  { name: "Tests", meta: "412 passed" },
  { name: "Review", meta: "2 approvals" },
]

/*
 * First view: when the card scrolls into view, one full hold plays by itself (a held Space on the
 * button, no focus moved), the deploy runs and lands, then the card rolls back to rest. Module
 * level, so a remount (temperament switch) never replays.
 */
let played = false
/* The hold starts this long after the card enters the viewport (ms): the eye has found it. */
const HINT_DELAY_MS = 900
/* Held a little past the 900 ms charge. */
const HINT_HOLD_MS = 1000
/* Placeholder deploy time (ms). */
const DEPLOY_MS = 1600
/* After the hint, the card rests on the done state this long before rolling back (ms). */
const HINT_REST_MS = 2600

const STATUS: Record<PlungerButtonState, string> = {
  idle: "Ready for production",
  running: "Deploying v2.14.0…",
  done: "Live on production",
  error: "Deploy failed",
}
const DETAIL: Record<PlungerButtonState, string> = {
  idle: "Hold to deploy · release early to cancel",
  running: "Hold to deploy · release early to cancel",
  done: "3 regions, 0 errors",
  error: "Hold again to retry",
}

/*
 * Every string of a line stacked in one grid cell, only the current one visible: the line is as
 * tall as its longest string, so nothing below moves when the status changes.
 */
function Stacked({
  values,
  current,
  className,
}: {
  values: Record<PlungerButtonState, string>
  current: PlungerButtonState
  className?: string
}) {
  const distinct = [...new Set(Object.values(values))]
  return (
    <p className={cn("grid", className)}>
      {distinct.map((text) => (
        <span
          key={text}
          aria-hidden={text !== values[current] || undefined}
          className={cn("col-start-1 row-start-1", text !== values[current] && "invisible")}
        >
          {text}
        </span>
      ))}
    </p>
  )
}

const wait = (ms: number) =>
  new Promise<void>((resolve) => {
    window.setTimeout(resolve, ms)
  })

/** The release card of a deployment dashboard: deploying to production takes a held plunger. */
export default function PlungerButtonDemo() {
  const [state, setState] = useState<PlungerButtonState>("idle")
  const host = useRef<HTMLDivElement>(null)
  const inView = useInView(host, { once: true, amount: 0.6 })

  useEffect(() => {
    if (played || !inView) return
    const key = (type: "keydown" | "keyup") => {
      host.current
        ?.querySelector("[data-slot=plunger-button-trigger]")
        ?.dispatchEvent(new KeyboardEvent(type, { key: " ", bubbles: true }))
    }
    const timers = [
      window.setTimeout(() => {
        played = true
        key("keydown")
      }, HINT_DELAY_MS),
      window.setTimeout(() => {
        key("keyup")
      }, HINT_DELAY_MS + HINT_HOLD_MS),
      window.setTimeout(
        () => {
          setState("idle")
        },
        HINT_DELAY_MS + HINT_HOLD_MS + DEPLOY_MS + HINT_REST_MS,
      ),
    ]
    return () => {
      timers.forEach((t) => {
        window.clearTimeout(t)
      })
    }
  }, [inView])

  return (
    <section className="w-full max-w-xl min-w-0 rounded-2xl border-2 border-foreground bg-card text-card-foreground">
      <div className="flex flex-col gap-1 border-b-2 border-border px-4 py-4 sm:px-6">
        <p className="text-xs font-medium tracking-[0.08em] text-muted-foreground uppercase">
          Release
        </p>
        <h2 className="text-lg font-semibold tracking-tight">v2.14.0 to production</h2>
        <p className="text-sm text-muted-foreground">Billing export, faster search, two fixes.</p>
      </div>
      <ul className="flex flex-col gap-2 px-4 py-4 sm:flex-row sm:px-6">
        {CHECKS.map((check) => (
          <li
            key={check.name}
            className="flex flex-1 items-center gap-2 rounded-lg border border-border px-3 py-2"
          >
            <span aria-hidden className="size-2.5 shrink-0 rounded-full bg-foreground" />
            <span className="text-sm font-medium">{check.name}</span>
            <span className="ml-auto text-xs text-muted-foreground">{check.meta}</span>
          </li>
        ))}
      </ul>
      <div
        ref={host}
        className="flex flex-col gap-3 border-t border-border px-4 py-5 sm:flex-row sm:items-center sm:gap-5 sm:px-6"
      >
        <PlungerButton
          data-action="deploy"
          state={state}
          onStateChange={setState}
          hint="Hold to deploy v2.14.0 to production, or activate twice. Release early to cancel."
          announcements={{
            running: "Deploying v2.14.0",
            done: "v2.14.0 is live on production",
            error: "Deploy failed",
          }}
          onCommit={() => wait(DEPLOY_MS)}
        >
          Deploy
        </PlungerButton>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <Stacked
            values={STATUS}
            current={state}
            className={cn(
              "text-sm font-medium",
              state === "done" ? "text-foreground" : "text-muted-foreground",
            )}
          />
          <Stacked values={DETAIL} current={state} className="text-xs text-muted-foreground" />
        </div>
        {/* Always laid out (invisible until done), so the card never changes height. */}
        <button
          type="button"
          disabled={state !== "done"}
          aria-hidden={state !== "done" || undefined}
          onClick={() => {
            setState("idle")
          }}
          className={cn(
            "inline-flex min-h-9 cursor-pointer items-center justify-center self-start rounded-md px-3 text-sm font-medium shadow-[inset_0_0_0_1px_var(--border)] outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:self-center",
            state !== "done" && "invisible",
          )}
        >
          Roll back
        </button>
      </div>
    </section>
  )
}
