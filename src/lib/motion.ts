import type { Transition } from "motion/react"

/**
 * Motion language of React MotionKit.
 *
 * Every interactive animation has three beats: a short charge (anticipation),
 * the action (a spring with weight) and the settle (a bounce, then rest). The
 * amount of each beat comes from the component's temperament, so one setting
 * changes the character of every component:
 *
 * - `calm`: no bounce, 1.5% squash, 260ms. Fintech, enterprise, dashboards.
 * - `lively`: light bounce, 5% squash, 400ms. The default for components.
 * - `playful`: clear bounce, 11% squash, 540ms. The default of the site and its demos.
 *
 * The numbers live in one table, `motion/temperaments.ts` (the brand's motion tokens,
 * copied as they are). This file turns them into Motion transitions; components
 * read them through the `useMotionKit` hook (`lib/motion-kit.tsx`), which also
 * applies the global time scale and the reduced-motion fallback. Docs: MOTION.md.
 */

import {
  DEFAULT_TEMPERAMENT,
  reducedMotion,
  type Temperament,
  temperaments,
} from "@/lib/temperaments"

export { DEFAULT_TEMPERAMENT, type Temperament, temperaments }

export const temperamentNames = ["calm", "lively", "playful"] as const satisfies Temperament[]

type Bezier = readonly [number, number, number, number]

/** A temperament's values in the units Motion uses (seconds, fractions, degrees). */
export interface TemperamentValues {
  /** Perceived duration of the spring, in seconds. */
  duration: number
  /** When the spring really comes to rest (0.3% threshold), in seconds. */
  settle: number
  /** Spring bounciness, 0 (critically damped) to 1. */
  bounce: number
  /** Squash & stretch amount for small elements (fraction of their size). */
  squash: number
  /** Length of the charge beat, in seconds; its amount is `squash`. */
  anticipation: number
  /** Measured overshoot of the spring (fraction), for keyframed settles. */
  overshoot: number
  /** Maximum tilt toward the pointer, in degrees. */
  tilt: number
  /** Delay between siblings in a group, in seconds. */
  stagger: number
}

/** `temperaments` converted to seconds and fractions. */
export function temperamentValues(temperament: Temperament): TemperamentValues {
  const t = temperaments[temperament]
  return {
    duration: t.spring.visualDuration,
    settle: t.settle / 1000,
    bounce: t.spring.bounce,
    squash: t.squash,
    anticipation: t.anticipation / 1000,
    overshoot: t.overshoot / 100,
    tilt: t.tilt,
    stagger: t.stagger / 1000,
  }
}

/**
 * Easing function for a CSS `linear()` curve, so JS tweens follow exactly the
 * sampled spring that CSS transitions use.
 */
export function linearEasing(css: string) {
  const points = (/linear\(([^)]*)\)/.exec(css)?.[1] ?? "0, 1")
    .split(",")
    .map((value) => Number.parseFloat(value))
  const last = points.length - 1
  return (progress: number) => {
    if (progress <= 0) return points[0] ?? 0
    if (progress >= 1) return points[last] ?? 1
    const position = progress * last
    const index = Math.floor(position)
    const from = points[index] ?? 0
    const to = points[index + 1] ?? from
    return from + (to - from) * (position - index)
  }
}

/** Durations in seconds for UI feedback, independent of temperament. */
export const durations = {
  /** Hover, press and focus feedback. */
  micro: 0.15,
  /** The reduced-motion fade that replaces the three beats. */
  fade: reducedMotion.duration / 1000,
  /** Elements entering, leaving or changing state. */
  standard: 0.3,
  /** The one hero moment of a section. */
  emphasis: 0.65,
} as const

/** Named cubic-bezier curves. */
export const easings = {
  /** Fast start, long soft landing. Default for entrances. */
  outExpo: [0.16, 1, 0.3, 1],
  /** Gentler entrance for small elements. */
  outQuart: [0.25, 1, 0.5, 1],
  /** Symmetric, for elements moving between two resting states. */
  inOutQuart: [0.76, 0, 0.24, 1],
  /** Material-style emphasized curve, for large surfaces. */
  emphasized: [0.2, 0, 0, 1],
} as const satisfies Record<string, Bezier>

/** Delay steps between siblings, in seconds. */
export const stagger = {
  /** Letters and small tokens. */
  tight: 0.025,
  /** Words, list items, cards. */
  base: 0.06,
  /** Large blocks and sections. */
  loose: 0.12,
} as const

/**
 * Returns a per-child delay that caps the total stagger so long lists
 * don't take forever to appear.
 */
export function staggerDelay(index: number, step: number = stagger.base, maxTotal = 0.6) {
  return Math.min(index * step, maxTotal)
}

export interface SpringParams {
  stiffness: number
  damping: number
  mass: number
}

/**
 * Physical spring for a perceived duration and bounce (the same mapping Motion
 * uses for `visualDuration`). Explicit numbers let GSAP, CSS and charts share
 * exactly the spring Motion runs.
 */
export function springParams(duration: number, bounce: number): SpringParams {
  const root = (2 * Math.PI) / (duration * 1.2)
  const stiffness = root * root
  const damping = 2 * Math.min(1, Math.max(0.05, 1 - bounce)) * Math.sqrt(stiffness)
  return { stiffness, damping, mass: 1 }
}

/**
 * Slows a spring down by `timeScale` (0.25 = four times slower) without
 * changing its shape: time stretches by 1/s, so stiffness scales by s² and
 * damping by s.
 */
export function scaleSpring(spring: SpringParams, timeScale: number): SpringParams {
  return {
    stiffness: spring.stiffness * timeScale * timeScale,
    damping: spring.damping * timeScale,
    mass: spring.mass,
  }
}

/** Where a spring travels from 0 to 1 at time `t` (seconds). */
export function springAt({ stiffness, damping, mass }: SpringParams, t: number) {
  const w0 = Math.sqrt(stiffness / mass)
  const zeta = damping / (2 * Math.sqrt(stiffness * mass))
  if (zeta < 1) {
    const wd = w0 * Math.sqrt(1 - zeta * zeta)
    return 1 - Math.exp(-zeta * w0 * t) * (Math.cos(wd * t) + ((zeta * w0) / wd) * Math.sin(wd * t))
  }
  return 1 - Math.exp(-w0 * t) * (1 + w0 * t)
}

/**
 * Resolved motion for one temperament, time scale and reduced-motion state.
 * Built by the `useMotionKit` hook; also usable directly outside React.
 */
export interface MotionTokens {
  temperament: Temperament
  /** 1 = normal speed, 0.25 = slow motion. */
  timeScale: number
  /** The user (or the docs) asked for reduced motion: the three beats become a fade. */
  reduced: boolean
  /** The temperament's values (squash, anticipation, overshoot, tilt are 0 when reduced). */
  values: TemperamentValues
  /** Main spring for user-driven motion (position, layout, drag release). */
  spring: Transition
  /**
   * The calm spring whatever the temperament: tables, long text, forms with
   * errors, checkout and payments never bounce.
   */
  springCalm: Transition
  /** Quicker spring with the same character for small elements (thumbs, icons, presses). */
  springSmall: Transition
  /** Physical parameters of `spring` after the time scale, for GSAP, CSS and charts. */
  springParams: SpringParams
  /** Tween that follows the spring's own curve, for choreography (entrances, reveals). */
  tween: Transition
  /** Short fade that replaces movement for reduced motion. */
  fade: Transition
  /** Scales a duration in seconds by the time scale. */
  seconds: (value: number) => number
  /** Per-child delay using the temperament's stagger step. */
  staggerDelay: (index: number, maxTotal?: number) => number
}

export function createMotion(
  temperament: Temperament = DEFAULT_TEMPERAMENT,
  timeScale = 1,
  reduced = false,
): MotionTokens {
  const base = temperamentValues(temperament)
  const scale = timeScale > 0 ? timeScale : 1
  const seconds = (value: number) => value / scale
  const fade: Transition = { duration: seconds(durations.fade), ease: "easeOut" }

  const values: TemperamentValues = reduced
    ? { ...base, squash: 0, anticipation: 0, overshoot: 0, tilt: 0 }
    : base

  // Motion's own spring format: dividing the perceived duration by the time scale
  // slows it down without changing its shape.
  const spring = (visualDuration: number, bounce: number): Transition => ({
    type: "spring",
    visualDuration: seconds(visualDuration),
    bounce,
  })
  const calm = temperaments.calm.spring

  return {
    temperament,
    timeScale: scale,
    reduced,
    values,
    spring: reduced ? fade : spring(base.duration, base.bounce),
    // Small elements (thumbs, icons, presses) move a shorter distance: 70% of the
    // time keeps their speed in line with the main spring.
    springSmall: reduced ? fade : spring(base.duration * 0.7, base.bounce),
    springCalm: reduced ? fade : spring(calm.visualDuration, calm.bounce),
    springParams: scaleSpring(springParams(base.duration, base.bounce), scale),
    tween: reduced
      ? fade
      : {
          duration: seconds(base.settle),
          ease: linearEasing(temperaments[temperament].cssEasing),
        },
    fade,
    seconds,
    staggerDelay: (index, maxTotal = 0.6) =>
      reduced ? 0 : seconds(staggerDelay(index, base.stagger, maxTotal)),
  }
}

/** Squash & stretch pose: wider and shorter (or the reverse with a negative amount). */
export function squash(amount: number) {
  return { scaleX: 1 + amount, scaleY: 1 - amount }
}

/** Zero-duration transition, for state that must change without animating. */
export const instant = { duration: 0 } as const satisfies Transition
