"use client"

import {
  cancelFrame,
  frame,
  type HTMLMotionProps,
  LayoutGroup,
  motion,
  type MotionValue,
  type Transition,
  useIsPresent,
  useMotionValue,
} from "motion/react"
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react"

import { cascade, type CascadeOptions } from "@/lib/beats"
import { composeRefs } from "@/lib/compose-refs"
import type { MotionTokens, Temperament } from "@/lib/motion"
import { useMotionKit } from "@/lib/motion-kit"
import { cn } from "@/lib/utils"

/**
 * The morph ("il morphing"), the third shape of the MotionKit shape language
 * (docs/plan/SHAPE-LANGUAGE.md): one surface becomes another. A button becomes its
 * popover, a search field becomes the command palette, a toast's icon disc becomes the
 * toast, a skeleton block becomes the content it stood for. The Morphing Dialog is the
 * reference; this is its grammar for everything smaller than a dialog:
 *
 * - one `MorphSurface` on each side shares a layout id, so Motion flies the box from one
 *   to the other and crossfades the two looks;
 * - the surface never bounces: a bouncing box re-wraps its text twice and can cross the
 *   screen edge. It takes the temperament's duration and nothing else of its character;
 * - text travels in `MorphContent` (`layout="position"`): its box moves, letters never stretch;
 * - the rim and shadow are a `box-shadow` list held in the `--morph-rim` variable and
 *   counter-scaled every frame of a flight (Motion's own correction skips shadow lists), so
 *   a 1px line stays 1px while a CSS border would stretch with the box. The surface's
 *   `box-shadow` itself composes that variable with Tailwind's ring and shadow utilities: a
 *   consumer's `focus-visible:ring-*` halo draws next to the rim instead of being replaced;
 * - parts that exist on one side only arrive in a `MorphRise` cascade after the surface,
 *   and leave in the first 40% of the way back.
 *
 * `solid` (opt-in) is the family rule for surfaces that must never read as an empty tile: the
 * surface always draws a rim and a fill while it flies, clips its content to its corners, and
 * its `MorphContent` arrives from 35% of the morph and leaves in the first 40% of the way back,
 * the same beats as `MorphRise`.
 *
 * Render the growing side inside `AnimatePresence` so the way back is animated too. When
 * the origin must stay visible under the destination (a field under its list), give it
 * `ghost`: a copy of its look flies and the real element stays.
 */

/**
 * Who is flying right now. The ghost copy is visible while any flight of the group is on
 * (the destination arriving, the ghost flying back, or both when closed mid-way); at rest it
 * is invisible. A surface ends its flight when its layout animation completes or when it
 * unmounts, and the end of the flight that started last ends them all: an interrupted flight
 * whose completion never comes (a flight back cut by a reopen, a panel closed before its
 * arrival started) cannot leave the ghost visible over the origin.
 */
interface Flight {
  addGhost: (opacity: MotionValue<number>) => () => void
  /** A surface whose rim is counter-scaled while any flight of the group is on. */
  addRim: (rim: RimCorrection) => () => void
  start: (owner: object) => void
  end: (owner: object) => void
}

function createFlight(): Flight {
  const ghosts = new Set<MotionValue<number>>()
  const rims = new Set<RimCorrection>()
  const flying = new Set<object>()
  let latest: object | null = null
  return {
    addGhost: (opacity) => {
      ghosts.add(opacity)
      return () => {
        ghosts.delete(opacity)
      }
    },
    addRim: (rim) => {
      rims.add(rim)
      if (flying.size > 0) rim.begin("flight")
      return () => {
        rims.delete(rim)
      }
    },
    start: (owner) => {
      const idle = flying.size === 0
      flying.add(owner)
      latest = owner
      if (!idle) return
      ghosts.forEach((opacity) => {
        opacity.set(1)
      })
      rims.forEach((rim) => {
        rim.begin("flight")
      })
    },
    end: (owner) => {
      if (!flying.delete(owner)) return
      if (owner === latest) {
        flying.clear()
        latest = null
      }
      if (flying.size > 0) return
      ghosts.forEach((opacity) => {
        opacity.set(0)
      })
      rims.forEach((rim) => {
        rim.finish("flight")
      })
    },
  }
}

/** The CSS variable that holds a surface's rim; the surface's `box-shadow` reads it. */
const RIM_VAR = "--morph-rim"

/*
 * The surface's box-shadow: Tailwind's shadow slot carries the rim, so `ring-*`,
 * `inset-ring-*` and `ring-offset-*` utilities on the same element (a focus halo) compose
 * with it as they do with any `shadow-*`. A consumer `shadow-*` class would replace the rim.
 */
const RIM_CLASS = "shadow-[var(--morph-rim)]"

/*
 * What a `solid` surface draws when the consumer gives no rim or fill: a 1px line in the
 * shadcn border colour and the popover surface, so the flying box is never a rimless,
 * see-through tile. A consumer `rim` or `bg-*` class replaces them.
 */
const SOLID_RIM = "0 0 0 1px var(--border)"
const SOLID_FILL = "bg-popover"

/** Splits a CSS list on the commas outside parentheses (`rgb(0 0 0/0.2)` stays whole). */
function splitTopLevel(value: string, separator: RegExp) {
  const parts: string[] = []
  let depth = 0
  let current = ""
  for (const char of value) {
    if (char === "(") depth++
    else if (char === ")") depth--
    if (depth === 0 && separator.test(char)) {
      if (current.trim()) parts.push(current.trim())
      current = ""
    } else current += char
  }
  if (current.trim()) parts.push(current.trim())
  return parts
}

const LENGTH = /^(-?\d*\.?\d+)(px)?$/

/**
 * A `box-shadow` list as it must be written on a box drawn at `scaleX` × `scaleY` so it
 * reads at its written size on screen: offsets divide by their axis' scale, blur and
 * spread by the mean scale (they apply to both axes), as Motion corrects a single shadow.
 */
export function counterScaleShadow(shadow: string, scaleX: number, scaleY: number) {
  if (!(scaleX > 0) || !(scaleY > 0) || (scaleX === 1 && scaleY === 1)) return shadow
  const mean = (scaleX + scaleY) / 2
  const divisors = [scaleX, scaleY, mean, mean]
  return splitTopLevel(shadow, /,/)
    .map((layer) => {
      let index = 0
      return splitTopLevel(layer, /\s/)
        .map((token) => {
          const match = LENGTH.exec(token)
          const divisor = divisors[index]
          if (!match?.[1] || divisor === undefined) return token
          index++
          return `${String(Number(match[1]) / divisor)}px`
        })
        .join(" ")
    })
    .join(", ")
}

type RimSource = "flight" | "self"

interface RimCorrection {
  begin: (source: RimSource) => void
  finish: (source: RimSource) => void
}

/**
 * Keeps the rim of a scaled surface at its written size: while the surface is flying (its
 * own layout animation or a flight of its group), every frame after Motion has written the
 * projection transform, the rim variable is rewritten for the scale actually drawn. The
 * element's CSS transitions are paused meanwhile, so the box-shadow follows each frame.
 */
function useRimCorrection(rim: string | undefined) {
  const element = useRef<HTMLDivElement | null>(null)
  const latestRim = useRef(rim)
  const [correction] = useState(() => {
    const sources = new Set<RimSource>()
    let transition: string | null = null
    const update = () => {
      const node = element.current
      const value = latestRim.current
      if (!node || value === undefined || !node.offsetWidth || !node.offsetHeight) return
      const box = node.getBoundingClientRect()
      node.style.setProperty(
        RIM_VAR,
        counterScaleShadow(value, box.width / node.offsetWidth, box.height / node.offsetHeight),
      )
    }
    const stop = () => {
      cancelFrame(update)
      const node = element.current
      if (!node) return
      if (latestRim.current !== undefined) node.style.setProperty(RIM_VAR, latestRim.current)
      if (transition !== null) node.style.transition = transition
      transition = null
    }
    const value: RimCorrection & { stop: () => void } = {
      begin: (source) => {
        if (latestRim.current === undefined) return
        const idle = sources.size === 0
        sources.add(source)
        if (!idle) return
        const node = element.current
        if (node) {
          transition = node.style.transition
          node.style.transition = "none"
        }
        frame.postRender(update, true)
      },
      finish: (source) => {
        if (!sources.delete(source) || sources.size > 0) return
        stop()
      },
      stop: () => {
        sources.clear()
        stop()
      },
    }
    return value
  })
  useLayoutEffect(() => {
    latestRim.current = rim
  }, [rim])
  useLayoutEffect(
    () => () => {
      correction.stop()
    },
    [correction],
  )
  return { correction, element }
}

interface MorphContextValue {
  id: string
  motion: MotionTokens
  flight: Flight
  /** Changes whenever a surface mounts into a live group: every part re-renders with it. */
  revision: number
  /** Called by a surface that mounted after the group: starts the morph (see `MorphGroup`). */
  surfaceMounted: () => void
  /** True once the group has mounted: a part rendered from then on is arriving. */
  isLive: () => boolean
}

const MorphContext = createContext<MorphContextValue | null>(null)

/**
 * Set by a `solid` surface for its content: `arrival` when the surface mounted into a live
 * group (its content fades in from 35%), false when it was there from the first paint.
 */
const SolidContext = createContext<{ arrival: boolean } | null>(null)

function useMorphContext(part: string) {
  const context = useContext(MorphContext)
  if (!context) throw new Error(`<${part}> must be inside <MorphGroup>.`)
  return context
}

/** The spring of a morphing surface: the temperament's duration, no bounce (see above). */
export function morphTransition(motion: MotionTokens): Transition {
  if (motion.reduced) return motion.fade
  return { type: "spring", visualDuration: motion.seconds(motion.values.duration), bounce: 0 }
}

export interface MorphGroupProps {
  /** Motion character; defaults to the provider's, else `lively`. */
  temperament?: Temperament
  children: ReactNode
}

/**
 * Scope of one morph: the two surfaces inside it share a layout id. Put the origin (the
 * button, the field, the disc) and the destination (the panel, the card) both inside.
 */
export function MorphGroup({ temperament, children }: MorphGroupProps) {
  const id = useId()
  const motionKit = useMotionKit(temperament)
  const [flight] = useState(createFlight)
  const [revision, setRevision] = useState(0)
  const mounted = useRef(false)
  useLayoutEffect(() => {
    mounted.current = true
  }, [])
  const surfaceMounted = useCallback(() => {
    if (mounted.current) setRevision((current) => current + 1)
  }, [])
  const isLive = useCallback(() => mounted.current, [])
  /*
   * Motion only flies a shared layout id from a box it measured before the commit, and it
   * measures a surface only when that surface re-renders. A destination that mounts on its
   * own (its open state lives in a sibling, the origin is memoised) would find no origin
   * measurement and appear in place. So a surface mounting into a live group re-renders
   * every part of the group in the same frame, before paint: the origin's box is measured
   * (it has not moved) and the flight starts from it.
   */
  const value = useMemo(
    () => ({
      id,
      motion: motionKit,
      flight,
      revision,
      surfaceMounted,
      isLive,
    }),
    [id, motionKit, flight, revision, surfaceMounted, isLive],
  )
  return (
    <MorphContext value={value}>
      <LayoutGroup id={id}>{children}</LayoutGroup>
    </MorphContext>
  )
}

/** Resolved motion tokens and the surface transition of the enclosing `MorphGroup`. */
export function useMorph() {
  const { motion: motionKit } = useMorphContext("useMorph")
  return { motion: motionKit, transition: morphTransition(motionKit) }
}

export interface MorphSurfaceProps extends HTMLMotionProps<"div"> {
  /** Corner radius in px. Inline, so Motion can keep the corners round while the box flies. */
  radius?: number
  /**
   * Rim and shadow as a `box-shadow` list, e.g. `"0 0 0 1px var(--border), 0 8px 24px -12px rgb(0 0 0/0.2)"`.
   * Drawn this way they stay 1px while the surface is scaled. They take Tailwind's shadow
   * slot, so ring utilities on the surface (`focus-visible:ring-[3px]`, `has-[:focus-visible]:ring-*`)
   * draw beside them; do not add a `shadow-*` class to a surface that has a rim.
   */
  rim?: string
  /**
   * Keeps this surface visible and in the layout while the other one exists: a field that
   * must stay focused under its list, a thumb under its value bubble, a button under its
   * menu. The surface renders as a plain element and a ghost copy of its look (background,
   * radius, rim: not its content) carries the layout id and flies instead, the Morphing
   * Dialog's technique in one prop. The copy is drawn under this surface's content and only
   * while a morph is in flight; at rest it is invisible and inert. Without it, Motion hides
   * this surface while the other one exists, and the two read as one object that moved.
   */
  ghost?: boolean
  /**
   * Opt-in. The surface always draws its rim and fill during the morph (default rim
   * `0 0 0 1px var(--border)` and `bg-popover` when none is given), clips its content to
   * its corners (`overflow-hidden`), and its `MorphContent` (without `slot`) fades in from
   * 35% of the morph when the surface arrives and out in the first 40% when it leaves. On
   * a `ghost` origin only the flying copy takes the default rim and fill; the origin's own
   * look and content are untouched. Default `false`: the surface behaves as before.
   */
  solid?: boolean
}

/**
 * A surface that morphs into (or from) the other `MorphSurface` of the group. Give it the
 * padding, background and the `rim`; put text in `MorphContent` and one-side-only parts in
 * `MorphRise`. Avoid CSS `border` on it.
 */
export function MorphSurface({
  radius = 12,
  rim,
  ghost = false,
  solid = false,
  className,
  style,
  transition,
  ref,
  children,
  ...props
}: MorphSurfaceProps) {
  const { id, motion: motionKit, flight, surfaceMounted, isLive } = useMorphContext("MorphSurface")
  const surfaceTransition = transition ?? morphTransition(motionKit)
  const [token] = useState(() => ({}))
  const ghostOpacity = useMotionValue(0)
  const present = useIsPresent()
  // Set while this surface is arriving (mounted or re-entering): its next flight is the morph.
  const arriving = useRef(false)
  // Whether this surface mounted into a live group: then its solid content is arriving.
  const [solidContent] = useState(() => (solid && !ghost ? { arrival: isLive() } : null))
  // The rim of the element that flies (the surface itself, or its ghost copy).
  const flightRim = rim ?? (solid ? SOLID_RIM : undefined)
  const flightFill = solid ? SOLID_FILL : undefined
  const { correction, element } = useRimCorrection(flightRim)
  const rimLook = rim === undefined ? undefined : RIM_CLASS
  const rimStyle = rim === undefined ? undefined : { [RIM_VAR]: rim }
  const flightRimLook = flightRim === undefined ? undefined : RIM_CLASS
  const flightRimStyle = flightRim === undefined ? undefined : { [RIM_VAR]: flightRim }

  useLayoutEffect(() => {
    surfaceMounted()
  }, [surfaceMounted])
  useLayoutEffect(() => {
    if (ghost) return flight.addGhost(ghostOpacity)
    return () => {
      flight.end(token)
    }
  }, [ghost, flight, ghostOpacity, token])
  useLayoutEffect(() => flight.addRim(correction), [flight, correction])
  useLayoutEffect(() => {
    if (present) arriving.current = true
  }, [present])

  if (ghost) {
    return (
      <motion.div
        ref={ref}
        data-slot="morph-surface"
        data-ghost
        className={cn("relative", rimLook, className)}
        // The copy sits under the content (z -1 inside an isolated surface): the origin's
        // text and icons stay visible over it while it leaves and when it lands back.
        style={{ borderRadius: radius, ...rimStyle, isolation: "isolate", ...style }}
        {...props}
      >
        {children as ReactNode}
        {/* The copy that flies: the surface's look at the surface's box, invisible at rest. */}
        <motion.div
          ref={element}
          aria-hidden
          data-slot="morph-ghost"
          layoutId={`${id}-surface`}
          layout
          transition={surfaceTransition}
          onLayoutAnimationStart={() => {
            flight.start(token)
            props.onLayoutAnimationStart?.()
          }}
          onLayoutAnimationComplete={() => {
            flight.end(token)
            props.onLayoutAnimationComplete?.()
          }}
          className={cn(
            flightFill,
            flightRimLook,
            className,
            "pointer-events-none absolute inset-0",
          )}
          style={{ borderRadius: radius, ...flightRimStyle, opacity: ghostOpacity, zIndex: -1 }}
        />
      </motion.div>
    )
  }
  return (
    <motion.div
      ref={composeRefs(ref, element)}
      data-slot="morph-surface"
      layoutId={`${id}-surface`}
      layout
      transition={surfaceTransition}
      className={cn("relative", flightFill, flightRimLook, solid && "overflow-hidden", className)}
      style={{ borderRadius: radius, ...flightRimStyle, ...style }}
      {...props}
      onLayoutAnimationStart={() => {
        // Only the arrival is a morph from the ghost; later resizes of this surface are not.
        if (arriving.current) flight.start(token)
        arriving.current = false
        // A resize scales the surface too: its rim is corrected for every layout animation.
        correction.begin("self")
        props.onLayoutAnimationStart?.()
      }}
      onLayoutAnimationComplete={() => {
        flight.end(token)
        correction.finish("self")
        props.onLayoutAnimationComplete?.()
      }}
    >
      {solidContent ? (
        <SolidContext value={solidContent}>{children as ReactNode}</SolidContext>
      ) : (
        children
      )}
    </motion.div>
  )
}

export interface MorphContentProps extends HTMLMotionProps<"div"> {
  /**
   * Parts with the same `slot` on both sides travel as one (a label that becomes a
   * title). Without it the content only moves with its surface, never stretching.
   */
  slot?: string
}

/**
 * Content inside a surface: its box travels (`layout="position"`), its letters are never
 * stretched. The same `slot` on both sides makes the two texts one travelling text.
 */
export function MorphContent({ slot, className, transition, ...props }: MorphContentProps) {
  const { id, motion: motionKit } = useMorphContext("MorphContent")
  const solid = useContext(SolidContext)
  const surfaceTransition = transition ?? morphTransition(motionKit)
  /*
   * Inside a `solid` surface, unslotted content keeps the cascade's beats (it is the
   * cascade's first part, without the rise): in from 35% of the morph, out in the first
   * 40% of the way back. A slotted text travels as one shared element instead, whose
   * opacity Motion crossfades itself, so it keeps the default.
   */
  const timed = solid !== null && !slot
  const beats = timed ? cascade(motionKit, 0) : null
  const exitTransition = beats ? (beats.exit.transition ?? beats.transition) : undefined
  return (
    <motion.div
      data-slot="morph-content"
      layoutId={slot ? `${id}-${slot}` : undefined}
      layout="position"
      transition={
        beats ? { ...surfaceTransition, opacity: { ...beats.transition } } : surfaceTransition
      }
      {...(beats
        ? {
            initial: solid?.arrival ? { opacity: 0 } : false,
            animate: { opacity: 1 },
            exit: { opacity: 0, transition: exitTransition },
          }
        : {})}
      className={cn("relative", className)}
      {...props}
    />
  )
}

export interface MorphRiseProps
  extends Omit<HTMLMotionProps<"div">, "initial" | "animate" | "exit">, CascadeOptions {
  /** Position in the cascade: each part starts a stagger step after the previous one. */
  index?: number
}

/**
 * A part that exists on one side only (a list under the morphed button, a close
 * button). It rises in after the surface, one stagger step per `index`, and leaves in the
 * first 40% of the way back. Needs `AnimatePresence` above the surface for the exit.
 */
export function MorphRise({
  index = 0,
  after,
  maxTotal,
  from,
  className,
  ...props
}: MorphRiseProps) {
  const { motion: motionKit } = useMorphContext("MorphRise")
  const beats = cascade(motionKit, index, { after, maxTotal, from })
  return (
    <motion.div
      data-slot="morph-rise"
      initial={beats.initial}
      animate={beats.animate}
      exit={beats.exit}
      transition={beats.transition}
      className={cn("relative", className)}
      {...props}
    />
  )
}
