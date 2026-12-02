"use client"

import { useEffect, useRef, useState } from "react"

import { TangramWord } from "@/components/ui/tangram-word"

const FOCUS = "outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
const BUTTON = `inline-flex h-9 items-center justify-center rounded-lg px-4 text-sm font-medium whitespace-nowrap transition-colors disabled:pointer-events-none disabled:opacity-50 ${FOCUS}`

/** How long the placeholder build runs before the deploy goes live (s). */
const BUILD_S = 6

type Status = "live" | "building" | "paused"

const clock = (s: number) => `0:${String(s).padStart(2, "0")}`

/**
 * A deploy panel in a hosting dashboard. The status word is driven by `status`: Redeploy folds LIVE
 * into tangram squares and unfolds them as BUILD, with the elapsed build time under it; when the
 * build is done the squares rearrange into LIVE again. Pause does the same with PAUSED.
 */
export default function TangramWordDemo() {
  const [status, setStatus] = useState<Status>("live")
  const [elapsed, setElapsed] = useState(0)
  const timer = useRef(0)

  useEffect(
    () => () => {
      window.clearInterval(timer.current)
    },
    [],
  )

  const redeploy = () => {
    const start = Date.now()
    setElapsed(0)
    setStatus("building")
    window.clearInterval(timer.current)
    timer.current = window.setInterval(() => {
      const s = Math.round((Date.now() - start) / 1000)
      setElapsed(s)
      if (s >= BUILD_S) {
        window.clearInterval(timer.current)
        setStatus("live")
      }
    }, 1000)
  }

  const note =
    status === "building"
      ? `Building a41f9c2 · ${clock(elapsed)} elapsed`
      : status === "paused"
        ? "Paused · visitors see the maintenance page"
        : elapsed > 0
          ? `Live · built in ${clock(elapsed)}`
          : "Live · serving a41f9c2 from three regions"

  return (
    <div className="@container w-full">
      <div className="overflow-hidden rounded-2xl border bg-card text-card-foreground shadow-[0_1px_0_0_color-mix(in_oklab,var(--foreground)_4%,transparent),0_12px_32px_-16px_color-mix(in_oklab,var(--primary)_28%,transparent)]">
        <header className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
          <p className="min-w-0 text-sm">
            <span className="text-muted-foreground">Deployments / </span>
            <span className="font-medium">atlas-web</span>
          </p>
          <span className="shrink-0 rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
            Production
          </span>
        </header>
        <div className="flex flex-col gap-6 p-5 @lg:p-8">
          <div className="flex flex-col gap-5 @2xl:flex-row @2xl:items-end @2xl:justify-between">
            <div className="flex min-w-0 flex-col gap-3">
              <p className="text-xs font-medium text-muted-foreground">Status</p>
              <TangramWord status={status} size={112} className="self-start" />
              <p className="text-sm text-muted-foreground tabular-nums">{note}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={redeploy}
                disabled={status === "building"}
                className={`${BUTTON} bg-primary text-primary-foreground hover:bg-primary/90`}
              >
                {status === "building" ? "Building…" : "Redeploy"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setElapsed(0)
                  setStatus(status === "paused" ? "live" : "paused")
                }}
                disabled={status === "building"}
                className={`${BUTTON} border bg-background hover:bg-accent`}
              >
                {status === "paused" ? "Resume" : "Pause"}
              </button>
            </div>
          </div>
          <dl className="grid grid-cols-1 gap-3 @md:grid-cols-3">
            {[
              { label: "Branch", value: "main" },
              { label: "Commit", value: "a41f9c2" },
              { label: "Regions", value: "3" },
            ].map((f) => (
              <div key={f.label} className="rounded-xl border bg-background/60 p-4">
                <dt className="text-xs text-muted-foreground">{f.label}</dt>
                <dd className="mt-1 font-mono text-lg font-semibold tracking-tight">{f.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </div>
  )
}
