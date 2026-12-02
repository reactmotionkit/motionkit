"use client"

import { useInView } from "motion/react"
import { type RefObject, useEffect, useState } from "react"

/*
 * The demos' stand-in for a network request: the first answer is quick (the page has just
 * asked), a refresh takes long enough to watch the sweep cross the placeholders.
 */
const FIRST_MS = 600
const REFRESH_MS = 1200

/** A simulated fetch that starts when the card enters the viewport; `refresh` runs it again. */
export function useSimulatedFetch(ref: RefObject<HTMLElement | null>) {
  const inView = useInView(ref, { once: true, amount: 0.4 })
  const [request, setRequest] = useState(0)
  const [done, setDone] = useState(-1)

  useEffect(() => {
    if (!inView) return
    const timer = window.setTimeout(
      () => {
        setDone(request)
      },
      request === 0 ? FIRST_MS : REFRESH_MS,
    )
    return () => {
      window.clearTimeout(timer)
    }
  }, [inView, request])

  return {
    loading: done !== request,
    refresh: () => {
      setRequest((n) => n + 1)
    },
  }
}

/** The refresh icon of the demos' card headers. */
export function RefreshIcon({ spinning }: { spinning: boolean }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={spinning ? "size-4 animate-spin motion-reduce:animate-none" : "size-4"}
    >
      <path d="M21 12a9 9 0 1 1-2.64-6.36" />
      <path d="M21 4v5h-5" />
    </svg>
  )
}

export const secondaryButton =
  "inline-flex h-9 items-center gap-2 rounded-[8px] px-4 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-60"
