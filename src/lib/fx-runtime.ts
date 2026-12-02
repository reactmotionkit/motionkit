"use client"

// Shared runtime of the Effects collection (ported from the lab). Reduced motion is read with
// usePrefersReducedMotion by the effects themselves; here only the loop, viewport and pointer. Colours: `@/lib/fx-color`.
import { useEffect, useRef, useState, type RefObject } from "react"

import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion"
import { useShouldAnimate } from "@/hooks/use-should-animate"

/** True while the element is in the viewport AND the tab is visible (reduced motion is separate). */
export function useActive(ref: RefObject<Element | null>): boolean {
  const { inView, pageVisible } = useShouldAnimate(ref)
  return inView && pageVisible
}

/**
 * rAF loop that only runs while `active`. `cb(t, dt)` gets seconds since the loop first
 * started (paused time excluded) and the real frame delta (clamped to 1/20 s). `speed` scales
 * `t` only: the effect's clock follows the temperament, pointer easing on `dt` stays real time.
 */
export function useFrame(active: boolean, cb: (t: number, dt: number) => void, speed = 1) {
  const cbRef = useRef(cb)
  const speedRef = useRef(speed)
  useEffect(() => {
    cbRef.current = cb
    speedRef.current = speed
  })
  const tRef = useRef(0)
  useEffect(() => {
    if (!active) return
    let raf = 0
    let last = performance.now()
    const tick = (now: number) => {
      // the first rAF timestamp can precede the performance.now() taken before scheduling it
      const dt = Math.max(0, Math.min((now - last) / 1000, 0.05))
      last = now
      tRef.current += dt * speedRef.current
      cbRef.current(tRef.current, dt)
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(raf)
    }
  }, [active])
}

/** Pointer position normalised to the element (0..1), eased toward the target. */
export function createSmoothedPointer(ease = 6) {
  const target = { x: 0.5, y: 0.5, inside: 0 }
  const value = { x: 0.5, y: 0.5, inside: 0 }
  return {
    target,
    value,
    step(dt: number) {
      const k = 1 - Math.exp(-ease * dt)
      value.x += (target.x - value.x) * k
      value.y += (target.y - value.y) * k
      value.inside += (target.inside - value.inside) * k
    },
  }
}

/** Normalised position (0..1) of a ghost hand at `s` seconds of the effect's clock. */
export type EffectPath = (s: number) => readonly [number, number]
export type EffectPointerSource = "none" | "mouse" | "finger" | "ghost"

/** Read `.current` every frame; it is mutated in place (no React renders). */
export interface EffectPointer {
  /** Position in the element, 0..1. Raw with a mouse (the effect eases it as it always has). */
  x: number
  y: number
  /** The effect should react to (x, y). */
  inside: boolean
  source: EffectPointerSource
  /** The latest real input is touch, or the device has no hover. */
  touch: boolean
  /** Touch, with the `progress` option: 0..1, advances over time, a horizontal drag moves it. */
  progress: number
}

export interface EffectPointerOptions {
  /** `ghost` loops an automatic hand under touch; `enter` and `touch` only follow a finger. */
  mobile?: "ghost" | "enter" | "touch"
  /** Gesture of the ghost hand. Defaults to the cursor of the review videos. */
  path?: EffectPath
  /** Clock of the ghost hand and of `progress` (the temperament speed). */
  speed?: number
  /**
   * Touch only: `pointer.progress` runs 0..1 over `duration` seconds, stops off screen, and a
   * horizontal drag moves it (one element width = the whole range). `limit` caps how far it may
   * advance by itself, e.g. up to the parts already seen. It never follows scrolling.
   */
  progress?: { duration: number; limit?: () => number }
}

export const GHOST_PATH: EffectPath = (s) => [
  0.5 + 0.32 * Math.sin(1.3 * s),
  0.5 + 0.26 * Math.sin(2.1 * s + 0.6),
]

// Input timing, not effect motion: MISSION.md fixes the 1.5 s; the blend and the follow rate only
// keep the hand from snapping when a finger lands or lifts, whatever the temperament.
const GHOST_RESUME = 1.5
const GHOST_BLEND = 1.2
const TOUCH_FOLLOW = 18
// Movement (css px) before a gesture is read as horizontal or vertical; a vertical one is the page's.
const GESTURE_SLOP = 8

/**
 * The only input path of an effect. Mouse and pen: raw position, as a hover effect expects. Touch:
 * an automatic hand (`mobile: "ghost"`) until a finger lands; the hand comes back 1.5 s after
 * release, easing from where the finger left it. Touch listeners are passive and never cancel, so
 * the page always scrolls; they keep tracking through a pan, when pointer events are cancelled.
 */
export function useEffectPointer(
  ref: RefObject<Element | null>,
  { mobile = "ghost", path = GHOST_PATH, speed = 1, progress }: EffectPointerOptions = {},
): RefObject<EffectPointer> {
  const pointerRef = useRef<EffectPointer>({
    x: 0.5,
    y: 0.5,
    inside: false,
    source: "none",
    touch: false,
    progress: 0,
  })
  const [touch, setTouch] = useState(false)
  const reduced = usePrefersReducedMotion()
  const active = useActive(ref)
  const finger = useRef<readonly [number, number] | null>(null)
  const released = useRef({ at: -Infinity, x: 0.5, y: 0.5 })
  const gesture = useRef<{ cx: number; cy: number; base: number; axis: "x" | "y" | null } | null>(
    null,
  )
  const options = useRef({ mobile, path, progress })
  useEffect(() => {
    options.current = { mobile, path, progress }
  })

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const pointer = pointerRef.current
    const setMode = (on: boolean) => {
      pointer.touch = on
      setTouch(on)
    }
    if (window.matchMedia("(hover: none)").matches) setMode(true)
    const at = (cx: number, cy: number) => {
      const r = el.getBoundingClientRect()
      return [(cx - r.left) / (r.width || 1), (cy - r.top) / (r.height || 1)] as const
    }
    const place = (p: readonly [number, number], inside: boolean, source: EffectPointerSource) => {
      pointer.x = p[0]
      pointer.y = p[1]
      pointer.inside = inside
      pointer.source = source
    }
    const onPointer = (e: Event) => {
      const { pointerType, clientX, clientY } = e as PointerEvent
      if (pointerType === "touch") return
      setMode(false)
      finger.current = null
      place(at(clientX, clientY), true, "mouse")
    }
    const onLeave = (e: Event) => {
      if ((e as PointerEvent).pointerType === "touch") return
      pointer.inside = false
      pointer.source = "none"
    }
    const letGo = () => {
      const f = finger.current
      if (!f) return
      released.current = { at: performance.now(), x: f[0], y: f[1] }
      finger.current = null
      if (reduced) place(f, false, "none")
    }
    const onStart = (e: Event) => {
      const { touches } = e as TouchEvent
      const t = touches[0]
      if (!t) return
      if (touches.length > 1) {
        letGo() // a pinch belongs to the page
        return
      }
      gesture.current = { cx: t.clientX, cy: t.clientY, base: pointer.progress, axis: null }
      finger.current = at(t.clientX, t.clientY)
      setMode(true)
      if (reduced) place(finger.current, true, "finger")
    }
    const onMove = (e: Event) => {
      const { touches } = e as TouchEvent
      const t = touches[0]
      const g = gesture.current
      if (!t || !g) return
      const dx = t.clientX - g.cx
      const dy = t.clientY - g.cy
      if (!g.axis && Math.hypot(dx, dy) >= GESTURE_SLOP)
        g.axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y"
      if (g.axis === "y" || touches.length > 1) {
        letGo()
        return
      }
      finger.current = at(t.clientX, t.clientY)
      if (g.axis === "x" && options.current.progress) {
        const width = el.getBoundingClientRect().width || 1
        pointer.progress = Math.min(1, Math.max(0, g.base + dx / width))
      }
      if (reduced) place(finger.current, true, "finger")
    }
    const onLift = (e: Event) => {
      if ((e as TouchEvent).touches.length) return
      gesture.current = null
      letGo()
    }
    const passive = { passive: true }
    // A drag steers the effect; vertical scroll and page zoom stay with the page. Never `none`.
    const touchAction = (el as HTMLElement).style.touchAction
    ;(el as HTMLElement).style.touchAction = "pan-y pinch-zoom"
    el.addEventListener("pointermove", onPointer)
    el.addEventListener("pointerdown", onPointer)
    el.addEventListener("pointerleave", onLeave)
    el.addEventListener("touchstart", onStart, passive)
    el.addEventListener("touchmove", onMove, passive)
    el.addEventListener("touchend", onLift, passive)
    el.addEventListener("touchcancel", onLift, passive)
    return () => {
      el.removeEventListener("pointermove", onPointer)
      el.removeEventListener("pointerdown", onPointer)
      el.removeEventListener("pointerleave", onLeave)
      el.removeEventListener("touchstart", onStart)
      el.removeEventListener("touchmove", onMove)
      el.removeEventListener("touchend", onLift)
      el.removeEventListener("touchcancel", onLift)
      ;(el as HTMLElement).style.touchAction = touchAction
    }
  }, [ref, reduced])

  useFrame(
    touch && active && !reduced,
    (t, dt) => {
      const pointer = pointerRef.current
      const rest = released.current
      const held = (performance.now() - rest.at) / 1000
      const k = finger.current ? 0 : Math.min(1, Math.max(0, (held - GHOST_RESUME) / GHOST_BLEND))
      const blend = k * k * (3 - 2 * k)
      const run = options.current.progress
      if (run && blend > 0) {
        const next = pointer.progress + (dt * speed * blend) / run.duration
        // never pulled back: a drag may have gone past what `limit` allows
        pointer.progress = Math.max(pointer.progress, Math.min(run.limit?.() ?? 1, next))
      }
      let target: readonly [number, number] = finger.current ?? [rest.x, rest.y]
      let source: EffectPointerSource = "finger"
      if (!finger.current && held >= GHOST_RESUME) {
        if (options.current.mobile !== "ghost") {
          pointer.inside = false
          pointer.source = "none"
          return
        }
        const [gx, gy] = options.current.path(t)
        target = [rest.x + (gx - rest.x) * blend, rest.y + (gy - rest.y) * blend]
        source = "ghost"
      }
      const follow = 1 - Math.exp(-TOUCH_FOLLOW * dt)
      pointer.x += (target[0] - pointer.x) * follow
      pointer.y += (target[1] - pointer.y) * follow
      pointer.inside = true
      pointer.source = source
    },
    speed,
  )
  return pointerRef
}

/** Device pixel ratio capped (default 2). Call only in effects/handlers, never in render. */
export const cappedDpr = (cap = 2) => Math.min(window.devicePixelRatio || 1, cap)
