"use client"

import {
  animate,
  type MotionValue,
  type Transition,
  useMotionValue,
  useTransform,
} from "motion/react"
import { useCallback, useEffect, useRef, useState } from "react"

import type { MotionTokens } from "@/lib/motion"

/**
 * The stretching pill ("la pillola"), the second shape of the MotionKit shape language
 * (docs/plan/SHAPE-LANGUAGE.md). A capsule marks the active item of a row (tabs,
 * segmented control, sidebar, menu highlight, date range). When the active item
 * changes, the pill does not slide as a rigid block: its leading edge is thrown toward
 * the destination on the temperament's spring while its trailing edge follows on a
 * slower one, so the pill stretches over the distance (charge and action together),
 * then contracts onto the destination (settle). On a long jump it briefly covers the
 * items in between, which is what makes the travel readable at a glance.
 */

/*
 * The trailing edge takes 1.35x the leading edge's time: enough stretch to read as
 * elastic over one or two items, short enough that the pill is whole again before the
 * leading edge finishes settling. Below 1.2 the stretch is invisible; above 1.6 the pill
 * looks torn from where it came.
 */
const TRAIL_LAG = 1.35

/*
 * The charge of a pill: on press, its edge facing the pressed item moves 2px toward it,
 * a hint of where it will go. More than that and it reads as the pill already leaving.
 */
const NUDGE_PX = 2

export type PillAxis = "x" | "y"

export interface PillOptions {
  /** Start edge of the active item along the axis, in px from the container's padding edge. */
  start: number
  /** End edge of the active item along the axis, in px. */
  end: number
  /** Resolved motion tokens of the component (`useMotionKit(temperament)`). */
  motion: MotionTokens
  /** Spring of the leading edge. Defaults to `motion.spring`. */
  transition?: Transition
}

export interface Pill {
  /** Position of the pill's start edge, in px. Bind to `x` (or `y`). */
  position: MotionValue<number>
  /** Length of the pill along the axis, in px. Bind to `width` (or `height`). */
  size: MotionValue<number>
  /** The two edges, for consumers that draw the pill themselves. */
  start: MotionValue<number>
  end: MotionValue<number>
  /** Charge beat: on press of an item, the edge facing it nudges 2px toward it. */
  nudge: (toward: -1 | 1) => void
  /** End of the charge beat: on release, leave, cancel, blur. */
  release: () => void
}

/** The trailing edge's spring: same character, slower. A tween or fade is kept as it is. */
function trailing(transition: Transition): Transition {
  if (transition.type !== "spring") return transition
  if ("visualDuration" in transition && typeof transition.visualDuration === "number") {
    return { ...transition, visualDuration: transition.visualDuration * TRAIL_LAG }
  }
  if ("duration" in transition && typeof transition.duration === "number") {
    return { ...transition, duration: transition.duration * TRAIL_LAG }
  }
  return transition
}

/**
 * Physics of the stretching pill. Give it the active item's edges (measure them with
 * `measureAlong`) and bind `position` and `size` to an absolutely positioned capsule.
 * With reduced motion both edges glide together in the short fade time: no stretch.
 */
export function usePill({ start, end, motion, transition }: PillOptions): Pill {
  const startValue = useMotionValue(start)
  const endValue = useMotionValue(end)
  const size = useTransform([startValue, endValue], ([a, b]) =>
    Math.max(0, (b as number) - (a as number)),
  )
  const previous = useRef({ start, end })
  const [nudged, setNudged] = useState<-1 | 0 | 1>(0)
  const nudgePx = motion.reduced ? 0 : NUDGE_PX

  const lead = transition ?? motion.spring
  useEffect(() => {
    const forward = start >= previous.current.start
    previous.current = { start, end }
    // The edge facing the destination leads; the one facing where it came from lags.
    const [startTransition, endTransition] = forward
      ? [trailing(lead), lead]
      : [lead, trailing(lead)]
    const controls = [
      animate(startValue, start + (nudged === -1 ? -nudgePx : 0), startTransition),
      animate(endValue, end + (nudged === 1 ? nudgePx : 0), endTransition),
    ]
    return () => {
      for (const control of controls) control.stop()
    }
  }, [start, end, lead, startValue, endValue, nudged, nudgePx])

  const nudge = useCallback((toward: -1 | 1) => {
    setNudged(toward)
  }, [])
  const release = useCallback(() => {
    setNudged(0)
  }, [])

  return { position: startValue, size, start: startValue, end: endValue, nudge, release }
}

/**
 * Edges of `item` along `axis`, relative to `container`'s padding box (where an absolutely
 * positioned pill lives), from layout offsets so a pressed, squashed item never moves the
 * measurement. Call it on selection change and from a ResizeObserver on the container.
 */
export function measureAlong(item: HTMLElement, container: HTMLElement, axis: PillAxis) {
  let start = 0
  let node: HTMLElement | null = item
  while (node && node !== container) {
    start += axis === "x" ? node.offsetLeft : node.offsetTop
    node = node.offsetParent instanceof HTMLElement ? node.offsetParent : null
  }
  const length = axis === "x" ? item.offsetWidth : item.offsetHeight
  return { start, end: start + length }
}
