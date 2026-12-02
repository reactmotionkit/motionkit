"use client"

import { useInView } from "motion/react"
import { type RefObject } from "react"

import { usePageVisible } from "@/hooks/use-page-visible"
import { useReducedMotionPolicy } from "@/lib/motion-kit"

type Margin =
  `${number}px` | `${number}px ${number}px` | `${number}px ${number}px ${number}px ${number}px`

interface UseShouldAnimateOptions {
  /** Margin around the viewport, as in IntersectionObserver `rootMargin`. */
  margin?: Margin
}

/**
 * Whether a continuous animation (loop, canvas, shader) should be running:
 * the element is on screen, the tab is visible and neither the user nor the
 * `MotionKitProvider` asked for reduced motion.
 */
export function useShouldAnimate(
  ref: RefObject<Element | null>,
  { margin = "100px" }: UseShouldAnimateOptions = {},
) {
  const inView = useInView(ref, { margin })
  const pageVisible = usePageVisible()
  const reducedMotion = useReducedMotionPolicy()

  return {
    shouldAnimate: inView && pageVisible && !reducedMotion,
    inView,
    pageVisible,
    reducedMotion,
  }
}
