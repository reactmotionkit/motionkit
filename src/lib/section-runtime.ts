"use client"

// Shared runtime of the Sections collection (ADR 0062): heavy graphics (ogl, big canvases) load the
// first time the section nears the viewport; until then the section shows its still frame.
import { useEffect, useRef, useState, type RefObject } from "react"

export interface LazyGraphicsOptions {
  /**
   * Margin around the viewport, as in IntersectionObserver `rootMargin`: loading starts this far
   * before the section scrolls in, so the graphics are usually ready when it appears.
   */
  margin?: string
  /** Load right away, without waiting for the viewport (e.g. the reduced-motion still needs it). */
  eager?: boolean
}

export interface LazyGraphics<T> {
  /** What `load` resolved to, `null` until then (and if it failed). */
  module: T | null
  /** True once `load` resolved: build the graphics now, show the still frame until then. */
  ready: boolean
  /** True if `load` rejected: keep the still frame for good. */
  failed: boolean
}

const noLoad = () => Promise.resolve(true as const)

/**
 * Loads a section's heavy graphics once, the first time `ref` comes within `margin` of the
 * viewport (or right away with `eager`). `load` is usually a dynamic import, e.g.
 * `() => import("ogl")`; without it the hook only reports when the section was first seen.
 * SSR-safe (nothing runs before mount) and never sets state after unmount.
 */
export function useLazyGraphics<T = true>(
  ref: RefObject<Element | null>,
  load?: () => Promise<T>,
  { margin = "200px", eager = false }: LazyGraphicsOptions = {},
): LazyGraphics<T> {
  const loadRef = useRef(load)
  useEffect(() => {
    loadRef.current = load
  })
  const [seen, setSeen] = useState(false)
  const [state, setState] = useState<{ module: T | null; failed: boolean }>({
    module: null,
    failed: false,
  })
  // Effects only run in the browser, so reading the global here never loads anything on the server.
  const want = seen || eager || typeof IntersectionObserver === "undefined"

  // First sighting: the first intersection, `margin` ahead of the viewport.
  useEffect(() => {
    const el = ref.current
    if (want || !el) return
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setSeen(true)
      },
      { rootMargin: margin },
    )
    io.observe(el)
    return () => {
      io.disconnect()
    }
  }, [ref, want, margin])

  useEffect(() => {
    if (!want) return
    let alive = true
    const run = (loadRef.current ?? noLoad) as () => Promise<T>
    run().then(
      (module) => {
        if (alive) setState({ module, failed: false })
      },
      () => {
        if (alive) setState({ module: null, failed: true })
      },
    )
    return () => {
      alive = false
    }
  }, [want])

  return { module: state.module, ready: state.module !== null, failed: state.failed }
}
