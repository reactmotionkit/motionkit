"use client"

import type { TargetAndTransition, Transition } from "motion/react"
import type { FocusEvent, KeyboardEvent, PointerEvent } from "react"
import { useCallback, useState } from "react"

import type { MotionTokens } from "@/lib/motion"

/**
 * The three beats as reusable pieces (docs/plan/SHAPE-LANGUAGE.md): the charge of a
 * press (`usePress`, `sink`, `stretch`), the cascade of secondary parts after a hero
 * movement (`cascade`), the put-down of a part that lands (`putDown`) and the reflow of
 * siblings around a change (`reflow`).
 */

/* -------------------------------------------------------------------------------------------------
 * Press: the charge beat
 * -----------------------------------------------------------------------------------------------*/

export interface PressHandlers<E extends Element = HTMLElement> {
  onPointerDown?: (event: PointerEvent<E>) => void
  onPointerUp?: (event: PointerEvent<E>) => void
  onPointerLeave?: (event: PointerEvent<E>) => void
  onPointerCancel?: (event: PointerEvent<E>) => void
  onKeyDown?: (event: KeyboardEvent<E>) => void
  onKeyUp?: (event: KeyboardEvent<E>) => void
  onBlur?: (event: FocusEvent<E>) => void
}

export interface PressOptions<E extends Element = HTMLElement> extends PressHandlers<E> {
  /** A disabled control never charges. */
  disabled?: boolean
  /** Keys that charge the control, default Space and Enter (buttons, switches, checkboxes). */
  keys?: readonly string[]
}

export interface Press<E extends Element = HTMLElement> {
  /** True while the person holds the control down (pointer or key). */
  pressed: boolean
  /** Handlers to spread on the control. The customer's handlers in `options` still fire. */
  handlers: Required<PressHandlers<E>>
}

const PRESS_KEYS = [" ", "Enter"] as const

/**
 * Tracks the charge beat of a press. The control is "pressed" from pointer down (main
 * button) or key down (Space/Enter, not repeated) until pointer up, leave, cancel, key up
 * or blur, whichever comes first. Pair it with `sink` or `stretch` for the pose.
 */
export function usePress<E extends Element = HTMLElement>({
  disabled = false,
  keys = PRESS_KEYS,
  onPointerDown,
  onPointerUp,
  onPointerLeave,
  onPointerCancel,
  onKeyDown,
  onKeyUp,
  onBlur,
}: PressOptions<E> = {}): Press<E> {
  const [pressed, setPressed] = useState(false)
  const release = useCallback(() => {
    setPressed(false)
  }, [])

  return {
    pressed,
    handlers: {
      onPointerDown: (event) => {
        if (event.button === 0 && !disabled) setPressed(true)
        onPointerDown?.(event)
      },
      onPointerUp: (event) => {
        release()
        onPointerUp?.(event)
      },
      onPointerLeave: (event) => {
        release()
        onPointerLeave?.(event)
      },
      onPointerCancel: (event) => {
        release()
        onPointerCancel?.(event)
      },
      onKeyDown: (event) => {
        if (keys.includes(event.key) && !event.repeat && !disabled) setPressed(true)
        onKeyDown?.(event)
      },
      onKeyUp: (event) => {
        release()
        onKeyUp?.(event)
      },
      onBlur: (event) => {
        release()
        onBlur?.(event)
      },
    },
  }
}

/**
 * Pose of a surface under the finger: it sinks by the temperament's squash, uniformly,
 * so text inside is not distorted. For cards, rows, buttons with text.
 */
export function sink(motion: MotionTokens, pressed: boolean): TargetAndTransition {
  return { scale: pressed ? 1 - motion.values.squash : 1 }
}

/*
 * Small round things (thumbs, dots, icon buttons) get the squash amplified: a fraction
 * of a 20-36px circle is otherwise invisible. The Switch and the Morphing Dialog's close
 * button use 2x; the travelling ball uses 4x along its axis.
 */
export const SMALL_SQUASH = 2

/**
 * Pose of a small shape charging toward a direction: wider along `axis`, flatter across.
 * `amplify` multiplies the temperament's squash (see `SMALL_SQUASH`).
 */
export function stretch(
  motion: MotionTokens,
  pressed: boolean,
  axis: "x" | "y" = "x",
  amplify = SMALL_SQUASH,
): TargetAndTransition {
  if (!pressed) return { scaleX: 1, scaleY: 1 }
  const along = 1 + motion.values.squash * amplify
  const across = 1 - motion.values.squash
  return axis === "x" ? { scaleX: along, scaleY: across } : { scaleX: across, scaleY: along }
}

/* -------------------------------------------------------------------------------------------------
 * Cascade: secondary parts arrive after the hero movement
 * -----------------------------------------------------------------------------------------------*/

/*
 * Rising parts travel about half a line of body text: enough to read as arriving from
 * below the surface they belong to, short enough not to look like a slide.
 */
const RISE_PX = 12

/*
 * Secondary parts start once the hero movement is clearly under way, at 35% of its
 * perceived duration: earlier and they compete with it, later and the surface sits empty.
 */
const AFTER_SHARE = 0.35

/*
 * On the way back they leave in the first 40% of the hero movement: long enough to read
 * as leaving with the surface, short enough that nothing of them is left on a shrinking one.
 */
const EXIT_SHARE = 0.4

export interface CascadeOptions {
  /** Delay before the first part, in seconds, after the time scale. Default: 35% of the spring's perceived duration. */
  after?: number
  /** Cap on the total stagger of the group, in seconds. Default 0.6. */
  maxTotal?: number
  /** Where the parts come from. Default `below` (they rise). */
  from?: "below" | "above" | "left" | "right"
  /**
   * Where they go on exit: `back` (default) returns where they came from, as parts of a
   * surface that is closing; `through` continues in the same direction, as a tab panel
   * that leaves while the next one arrives.
   */
  exit?: "back" | "through"
}

export interface Cascade {
  initial: TargetAndTransition
  animate: TargetAndTransition
  exit: TargetAndTransition
  transition: Transition
}

/**
 * Variants for part `index` of a group that follows a hero movement (the contents of a
 * morphed panel, menu items, toast description, sidebar labels). Spread the result on a
 * `motion` element inside `AnimatePresence`. With reduced motion the parts fade in place,
 * all at once (`staggerDelay` is 0 when reduced).
 */
export function cascade(motion: MotionTokens, index = 0, options: CascadeOptions = {}): Cascade {
  const after = options.after ?? motion.seconds(motion.values.duration * AFTER_SHARE)
  const delay = after + motion.staggerDelay(index, options.maxTotal)
  const exitDuration = motion.seconds(motion.values.duration * EXIT_SHARE)
  if (motion.reduced) {
    /*
     * Every state names the final pose explicitly: a part that was mid-rise (or whose
     * component spreads its own offset) must not keep a 12 px offset under reduced motion.
     */
    const inPlace = { x: 0, y: 0, scale: 1 }
    return {
      initial: { opacity: 0, ...inPlace },
      animate: { opacity: 1, ...inPlace },
      exit: { opacity: 0, ...inPlace },
      transition: { ...motion.fade, delay },
    }
  }
  const from = options.from ?? "below"
  const offset =
    from === "below"
      ? { y: RISE_PX }
      : from === "above"
        ? { y: -RISE_PX }
        : from === "left"
          ? { x: -RISE_PX }
          : { x: RISE_PX }
  const exitOffset =
    options.exit === "through" ? { x: -(offset.x ?? 0), y: -(offset.y ?? 0) } : offset
  return {
    initial: { opacity: 0, ...offset },
    animate: { opacity: 1, x: 0, y: 0 },
    exit: { opacity: 0, ...exitOffset, transition: { duration: exitDuration, ease: "easeIn" } },
    transition: { ...motion.tween, delay },
  }
}

/* -------------------------------------------------------------------------------------------------
 * Put-down: a part lands with weight
 * -----------------------------------------------------------------------------------------------*/

/*
 * The box squashes by 2x the temperament's squash (the small-shape amplification: a 5%
 * squash is invisible on a tile), capped so the far edge never moves more than 6 px: the
 * text sits on an unscaled layer with 16-20 px of padding, and 6 px is the most a tile can
 * give before the box visibly crosses it (playful reaches the cap on a 170 px tile).
 */
const PUTDOWN_AMPLIFY = 2
const PUTDOWN_MAX_PX = 6
/* The squash lasts 60% of the temperament's duration: shorter reads as a flicker. */
const PUTDOWN_SHARE = 0.6
/* Fast in (35% of the time to the flattest frame), slow back: an impact, then the rebound. */
const PUTDOWN_TIMES = [0, 0.35, 1]

export interface PutDownOptions {
  /** Height of the box that lands, in px (measured at the landing frame). */
  height: number
  /** The edge it lands on, which stays still. Default `bottom`. */
  origin?: "bottom" | "top"
}

export interface PutDown {
  /** Keyframes for the box's `scaleY`: `[1, 1 - amount, 1]`. */
  scaleY: [number, number, number]
  /** `originY` for the box: 1 for `bottom`, 0 for `top`. */
  originY: 0 | 1
  /** Keyframed transition, after the time scale. */
  transition: Transition
}

/**
 * The settle of a part that lands on a surface (a result tile, a card from a deck, a cell
 * in a bento): its box, never its text, squashes against the edge it lands on and rounds
 * back. Start it on the landing frame. Returns `null` when there is nothing to play: the
 * calm temperament (no overshoot), reduced motion, or a box not measured yet.
 */
export function putDown(
  motion: MotionTokens,
  { height, origin = "bottom" }: PutDownOptions,
): PutDown | null {
  if (motion.reduced || motion.values.overshoot <= 0 || height <= 0) return null
  const amount = Math.min(motion.values.squash * PUTDOWN_AMPLIFY, PUTDOWN_MAX_PX / height)
  return {
    scaleY: [1, 1 - amount, 1],
    originY: origin === "bottom" ? 1 : 0,
    transition: {
      duration: motion.seconds(motion.values.duration * PUTDOWN_SHARE),
      times: PUTDOWN_TIMES,
      ease: "easeOut",
    },
  }
}

/* -------------------------------------------------------------------------------------------------
 * Reflow: siblings make room
 * -----------------------------------------------------------------------------------------------*/

export interface ReflowOptions {
  /**
   * Dense, serious contexts (tables, long lists, forms with errors, payments) never
   * bounce whatever the temperament: they use the calm spring.
   */
  calm?: boolean
}

/**
 * Transition for Motion `layout` animations of siblings around a change (a chip
 * added, a row sorted, a toast dismissed). One spring for the whole group, so every
 * item arrives together.
 */
export function reflow(motion: MotionTokens, { calm = false }: ReflowOptions = {}): Transition {
  return calm ? motion.springCalm : motion.spring
}
