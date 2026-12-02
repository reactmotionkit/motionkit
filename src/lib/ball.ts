"use client"

import {
  animate,
  type MotionValue,
  type Transition,
  useMotionValue,
  useTransform,
} from "motion/react"
import { useCallback, useEffect, useState } from "react"

import { type MotionTokens, springParams } from "@/lib/motion"

/**
 * The travelling ball ("la pallina"), the first shape of the MotionKit shape language
 * (docs/plan/SHAPE-LANGUAGE.md). A round body rests on one of several stops; when
 * the person moves it, it charges (stretches from the side it rests on toward where
 * it will go), is thrown on the temperament's spring, and instead of overshooting
 * the track its overshoot becomes a squash against the wall it lands on, with part of
 * its volume kept so it reads as soft. Then it settles round. The Switch thumb is the
 * reference: this hook is that thumb's physics, for radio dots, slider thumbs, OTP
 * carets, pagination, stepper markers and sidebar rails.
 */

/*
 * The temperament's squash is a fraction of an element's size. A ball is tiny
 * (8-28px), so the charge stretch is that amount amplified: about 6% calm, 20%
 * lively and 44% playful of the ball's width.
 */
export const CHARGE_STRETCH = 4

/*
 * Wall squash stops at about a third of the ball's width: past that a small circle
 * stops reading as a soft ball and starts reading as broken.
 */
export const MAX_WALL_SQUASH = 0.35

/*
 * Volume is only partly kept while flattening (exact preservation would be 1 + v):
 * the full bulge looks like the ball inflating, 0.6 of it reads as soft.
 */
export const WALL_BULGE = 0.6

/*
 * A kick throws the ball at its own stop so the squash happens without travel (a status
 * dot on change, a thumb tapped in place). Velocity in ball widths per second: at 8 the
 * lively spring overshoots a 20px ball by about 3px, a 15% squash; the calm spring, with
 * no bounce, still shows a short press against the wall.
 */
export const KICK_WIDTHS_PER_SECOND = 8

/**
 * The one wall-squash law of the shape language: a round body (a ball, or the tip of a pill
 * that is a ball) pressed `overflow` px past its wall flattens by that fraction of its `size`,
 * up to `MAX_WALL_SQUASH`. The kept volume bulges across by `impact * WALL_BULGE`.
 */
export function wallImpact(overflow: number, size: number) {
  if (overflow <= 0 || size <= 0) return 0
  return Math.min(overflow / size, MAX_WALL_SQUASH)
}

/**
 * A spring that honours a starting `velocity`, for a kick in place. Motion ignores the velocity
 * of a time-defined spring (`visualDuration` and `bounce`, the shape of every `useMotionKit`
 * token) and settles a spring with no distance at once, so a ball kicked at its own stop on a
 * token never moves. This is the same spring as physics (`springParams`, the token's duration is
 * already time-scaled), so the velocity carries it past the stop and the overshoot squashes.
 * Opt-in: `useBall().kick` and `throwTo` still pass the token as is.
 */
export function kickTransition(transition: Transition, velocity: number): Transition {
  const { type, visualDuration, bounce } = transition as {
    type?: unknown
    visualDuration?: unknown
    bounce?: unknown
  }
  if (type !== "spring" || typeof visualDuration !== "number") return { ...transition, velocity }
  const physics = springParams(visualDuration, typeof bounce === "number" ? bounce : 0)
  return { type: "spring", ...physics, velocity }
}

export type Wall = 0 | 1

export interface BallOptions {
  /** Where the ball should rest, in px from the first wall (0) along the axis. */
  target: number
  /** Distance between the two walls as the ball's center travels, in px. `target` is clamped to it. */
  travel: number
  /** Diameter of the ball, in px: squash is a fraction of it. */
  size: number
  /** Resolved motion tokens of the component (`useMotionKit(temperament)`). */
  motion: MotionTokens
  /**
   * Spring that throws the ball. Defaults to `motion.springSmall`, the right weight for
   * thumbs and dots; pass `motion.spring` for a ball that travels a long rail.
   */
  transition?: Transition
  /**
   * Where the overshoot becomes a squash. `walls` (default): only at the two ends of the
   * rail, as a switch thumb does; the ball may overshoot a middle stop freely. `stop`: at
   * every stop, so a radio dot, a sidebar marker or a stepper ball squashes against the
   * item it lands on, from the side it arrives from.
   */
  squashOn?: "walls" | "stop"
}

export interface BallPose {
  /** Scale along the travel axis (`scaleX` for a horizontal ball). */
  along: number
  /** Scale across the travel axis (`scaleY` for a horizontal ball). */
  across: number
}

export interface Ball {
  /** Clamped position along the axis, in px. Bind it to `x` (or `y`). */
  position: MotionValue<number>
  /**
   * Raw spring value: it may overshoot the walls, the overshoot is what squashes. While
   * dragging, stop the spring once (`raw.stop()`) and drive it by hand (`raw.set(px)`); the
   * next `target` change springs from wherever it is.
   */
  raw: MotionValue<number>
  /** Scale along the axis while squashed against a wall (1 at rest, down to 0.65). */
  wallAlong: MotionValue<number>
  /** Scale across the axis while squashed: the kept volume bulges (1 at rest, up to 1.21). */
  wallAcross: MotionValue<number>
  /** The wall the ball is travelling toward: the transform origin of the wall squash. */
  wall: Wall
  /** True between `charge()` and `release()`. */
  charged: boolean
  /** The side the ball rested on when charged: the transform origin of the charge stretch. */
  anchor: Wall
  /**
   * Pose for the ball's body while charged: wider toward the travel direction, a touch
   * flatter. Round again after release. Animate it with `motion.springSmall`.
   */
  chargePose: BallPose
  /** Charge beat: call on pointer down or Space/Enter down. `toward` defaults to the far wall. */
  charge: (toward?: Wall) => void
  /** End of the charge beat: call on pointer up, leave, cancel, key up and blur. */
  release: () => void
  /**
   * Throws the ball against the wall it rests on without travelling (a status dot on
   * change). `toward` is the wall it hits: 1 for the far one. Needs `squashOn: "stop"` for
   * a ball resting on a middle stop.
   */
  kick: (toward?: Wall) => void
  /**
   * Releases the ball toward its target with a starting velocity in px/s (a drawer or a
   * slider thumb let go mid-drag): the spring carries the throw and the overshoot squashes.
   */
  throwTo: (velocity: number) => void
}

/**
 * Physics of the travelling ball. Returns motion values to bind on two nested layers:
 * the mover (`position`), the wall-squash layer (`wallAlong`, `wallAcross`, origin at
 * `wall`) and, inside it, the body that takes `chargePose` (origin at `anchor`).
 */
export function useBall({
  target,
  travel,
  size,
  motion,
  transition,
  squashOn = "walls",
}: BallOptions): Ball {
  const clampedTarget = Math.min(Math.max(target, 0), travel)
  const raw = useMotionValue(clampedTarget)

  /*
   * The wall it travels toward: where the overshoot, and so the squash, happens. It is
   * derived in the same render as the new target (React's "adjust state while rendering"),
   * never in an effect: the transforms below read it on the trip's first frame, and a stale
   * direction would draw the ball already at the new stop, fully squashed, for one frame.
   */
  const [trip, setTrip] = useState<{ target: number; wall: Wall }>(() => ({
    target: clampedTarget,
    wall: clampedTarget > travel / 2 ? 1 : 0,
  }))
  let wall = trip.wall
  // NaN never equals itself: a target without a value must not set state on every render.
  if (clampedTarget !== trip.target && !Number.isNaN(clampedTarget)) {
    wall = clampedTarget > trip.target ? 1 : 0
    setTrip({ target: clampedTarget, wall })
  }

  // In `stop` mode the stop it lands on is the wall: nothing is drawn past it.
  const stopAt = squashOn === "stop" ? clampedTarget : wall === 1 ? travel : 0
  const position = useTransform(raw, (v) => {
    const clamped = Math.min(Math.max(v, 0), travel)
    if (squashOn !== "stop") return clamped
    return wall === 1 ? Math.min(clamped, stopAt) : Math.max(clamped, stopAt)
  })
  const impact = useTransform(raw, (v) => {
    const overflow =
      squashOn === "stop"
        ? wall === 1
          ? Math.max(0, v - stopAt)
          : Math.max(0, stopAt - v)
        : v > travel
          ? v - travel
          : v < 0
            ? -v
            : 0
    return wallImpact(overflow, size)
  })
  const wallAlong = useTransform(impact, (v) => 1 - v)
  const wallAcross = useTransform(impact, (v) => 1 + v * WALL_BULGE)
  const [charged, setCharged] = useState(false)
  const [anchor, setAnchor] = useState<Wall>(wall)

  const spring = transition ?? motion.springSmall
  useEffect(() => {
    const controls = animate(raw, clampedTarget, spring)
    return () => {
      controls.stop()
    }
  }, [clampedTarget, raw, spring])

  const charge = useCallback(
    (toward?: Wall) => {
      // It stretches away from the side it rests on, toward where it will go.
      const resting: Wall = raw.get() > travel / 2 ? 1 : 0
      setAnchor(toward === undefined ? resting : toward === 1 ? 0 : 1)
      setCharged(true)
    },
    [raw, travel],
  )
  const release = useCallback(() => {
    setCharged(false)
  }, [])

  const kick = useCallback(
    (toward: Wall = wall) => {
      if (motion.reduced) return
      const velocity = (toward === 1 ? 1 : -1) * size * KICK_WIDTHS_PER_SECOND
      animate(raw, clampedTarget, { ...spring, velocity })
    },
    [raw, clampedTarget, spring, size, wall, motion.reduced],
  )

  const throwTo = useCallback(
    (velocity: number) => {
      animate(raw, clampedTarget, motion.reduced ? spring : { ...spring, velocity })
    },
    [raw, clampedTarget, spring, motion.reduced],
  )

  const stretch = motion.values.squash * CHARGE_STRETCH
  const chargePose: BallPose = charged
    ? { along: 1 + stretch, across: 1 - motion.values.squash }
    : { along: 1, across: 1 }

  return {
    position,
    raw,
    wallAlong,
    wallAcross,
    wall,
    charged,
    anchor,
    chargePose,
    charge,
    release,
    kick,
    throwTo,
  }
}

export type BallAxis = "x" | "y"

/** `chargePose` as Motion scale props for a horizontal (`x`) or vertical (`y`) ball. */
export function ballScale(pose: BallPose, axis: BallAxis) {
  return axis === "x"
    ? { scaleX: pose.along, scaleY: pose.across }
    : { scaleX: pose.across, scaleY: pose.along }
}

/** Position of stop `index` among `count` equal stops along a `travel` long rail. */
export function stopPosition(index: number, count: number, travel: number) {
  if (count <= 1) return 0
  return (travel / (count - 1)) * Math.min(Math.max(index, 0), count - 1)
}

/* -------------------------------------------------------------------------------------------------
 * Hop: a jump in place that lands on a stop
 * -----------------------------------------------------------------------------------------------*/

/*
 * `kick` throws the ball at its own wall on `springSmall`: at lively it peaks in about 60 ms and
 * comes back with about 1% of squash, so no 80 ms frame shows a raised hand or a landing. A hop is
 * air time plus damped landing lobes, and the lobe that goes below the landing height is drawn with
 * the one wall law (`wallImpact`), never as travel. Pure functions: the component binds the height
 * to its own motion values.
 */

/*
 * Air time as a share of the temperament's perceived duration: a 12 px hop that reads as a hop,
 * not a float (0.34 s at lively, peak near 170 ms, so an 80 ms frame grid always catches it up).
 */
export const HOP_AIR_SHARE = 0.85
/*
 * Each landing lobe lasts 40% of the perceived duration (160 ms at lively): any 80 ms frame grid
 * lands inside the landing squash at least once, past 70% of its depth.
 */
export const HOP_LOBE_SHARE = 0.4
/*
 * Landing squash as a multiple of the temperament's squash: 5% is invisible on a 48 px ball; 3.5x
 * gives 17.5% at lively and reaches the wall cap at playful. None at calm (no overshoot).
 */
export const HOP_SQUASH_GAIN = 3.5
/* Three lobes: the squash, a small rebound, the settle. */
const HOP_LOBES = 3

export interface Hop {
  /** Highest point of the jump, px above the ground. */
  apex: number
  /** Landing height, px above the ground (a raised stop). */
  rest: number
  /** Seconds in the air. */
  air: number
  /** Seconds of each landing lobe. */
  lobe: number
  /** Depth of the first lobe below `rest`, px: the overflow that becomes the squash. */
  depth: number
  bounce: number
  lobes: number
}

export interface HopOptions {
  /** Diameter of the ball, px. */
  size: number
  /** Highest point, px above the ground. */
  apex: number
  /** Where it lands, px above the ground. */
  rest: number
}

/** A hop for the temperament (time scale included); no landing squash at calm or reduced. */
export function hopOf(motion: MotionTokens, { size, apex, rest }: HopOptions): Hop {
  const d = motion.seconds(motion.values.duration)
  const squash =
    motion.values.overshoot > 0
      ? Math.min(motion.values.squash * HOP_SQUASH_GAIN, MAX_WALL_SQUASH)
      : 0
  return {
    apex,
    rest,
    air: HOP_AIR_SHARE * d,
    lobe: HOP_LOBE_SHARE * d,
    depth: squash * size,
    bounce: motion.values.bounce,
    lobes: squash > 0 ? HOP_LOBES : 0,
  }
}

/** Total seconds of a hop, air and lobes. */
export const hopDuration = (hop: Hop) => hop.air + hop.lobes * hop.lobe

/**
 * Height above the ground `t` s after take-off from `from` px: a parabola from `from` to `rest`
 * whose top is `apex`, then lobes around `rest` (the first one dips below it: that is the squash).
 */
export function hopHeight(hop: Hop, from: number, t: number) {
  if (t < hop.air) {
    const u = Math.max(0, t) / hop.air
    const lift = Math.max(0, 4 * (hop.apex - (from + hop.rest) / 2))
    return from + (hop.rest - from) * u + lift * u * (1 - u)
  }
  const after = t - hop.air
  const k = Math.floor(after / hop.lobe)
  if (k >= hop.lobes) return hop.rest
  const phase = (after - k * hop.lobe) / hop.lobe
  const amp = hop.depth * Math.pow(hop.bounce, k)
  return hop.rest + (k % 2 === 0 ? -1 : 1) * amp * Math.sin(Math.PI * phase)
}

/** The squash of a ball at `height` over a floor at `floor`: the wall law. */
export const hopImpact = (height: number, floor: number, size: number) =>
  wallImpact(floor - height, size)
