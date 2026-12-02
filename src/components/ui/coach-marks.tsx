"use client"

import {
  animate,
  AnimatePresence,
  motion,
  type MotionValue,
  useIsPresent,
  useMotionValue,
  useTransform,
} from "motion/react"
import {
  type ComponentProps,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react"
import { createPortal } from "react-dom"

import { ballScale, stopPosition, useBall } from "@/lib/ball"
import { cascade, sink, usePress } from "@/lib/beats"
import { composeRefs } from "@/lib/compose-refs"
import { MorphGroup, MorphRise, MorphSurface, morphTransition } from "@/lib/morph"
import { durations, type MotionTokens, type Temperament } from "@/lib/motion"
import { useMotionKit, useMotionKitSettings } from "@/lib/motion-kit"
import { Roll } from "@/lib/roll"
import { cn } from "@/lib/utils"

/**
 * Coach marks: onboarding tours and feature announcements. Tour libraries unmount the step
 * and mount the next one; here there is one window in the scrim and one callout. On Next the
 * window tile flies and resizes from the current target to the next (a morph: no bounce, its
 * radius interpolating between the two targets' real radii), the callout rides along on the
 * same spring and re-anchors to the side with room, the step ball rolls down its rail and
 * lands on its dot, the counter rolls, the new text rises after the surface.
 *
 * The scrim is the window's own `box-shadow` (one element draws window and scrim), so the
 * target under the window is never covered and keeps its contrast.
 */

/* Geometry, px. */
const PADDING = 8
const RIM = 2
const MIN_RADIUS = 8
/* The window's radius is the target's plus this (spec: a little rounder than what it frames). */
const RADIUS_EXTRA = 4
/* Callout: 280 wide when there is room, never under 240; 12 from its window, 8 from the edges. */
const CALLOUT = 280
const CALLOUT_MIN = 240
const CALLOUT_RADIUS = 14
const GAP = 12
const EDGE = 8
/* Below this layer width the callout becomes a sheet on the bottom (or top) edge. */
const SHEET_BELOW = 480
const SHEET_MARGIN = 12
const SHEET_RADIUS = 16
/* Rail: a 10px ball rolling over 6px dots, 8px apart (pitch 14). */
const BALL = 10
const DOT = 6
const PITCH = DOT + 8
/* Beacons: a 12px ball in a 24px hit area (WCAG 2.5.8). */
const BEACON = 12
const BEACON_HIT = 24
/*
 * One rule for every beacon: its centre 3px outside the target's top-right corner, like a
 * notification dot. The ball then clears any corner radius of 10px or more (it never lands on
 * a label or a control's rim) and a neighbour's callout still covers it whole.
 */
const BEACON_OUT = 3
/*
 * Charge: the 12px ball stretches toward where its callout will open. The temperament's
 * squash is a few percent, invisible on 12px, so it is amplified and bounded: about 15px on
 * the long axis at calm, 18px lively, 20px playful. Across, it thins by a third of that.
 */
const BEACON_STRETCH = 10
const BEACON_STRETCH_MIN = 0.3
const BEACON_STRETCH_MAX = 0.7
/* Opacity of the other beacons while one is open: they step back without vanishing. */
const BEACON_DIM = 0.6
/* Share of the flight the old step's text takes to fade out (the new one rises at 35%). */
const LEAVE_SHARE = 0.25
/* Callout height assumed before it is laid out (only used to clamp a side placement). */
const CALLOUT_GUESS = 160
/*
 * Charge: pressing Next nudges the window toward the next target by the temperament's squash
 * times this, capped: about 1px calm (reads as still), 4px lively, 6px playful.
 */
const NUDGE_PER_SQUASH = 80
const NUDGE_MAX = 6
/*
 * In dark themes the scrim ink is black (the foreground is light) and denser: a dark page
 * under 55% black barely changes, 85% sets the callout and the window apart.
 */
const DARK_EXTRA = 0.3

const FOCUS = "outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
const PRIMARY = cn(
  "inline-flex h-9 cursor-pointer items-center justify-center rounded-[8px] bg-primary px-4 text-sm font-medium whitespace-nowrap text-primary-foreground shadow-[inset_0_1px_0_0_rgb(255_255_255/0.18),0_1px_2px_0_color-mix(in_oklch,var(--primary)_40%,transparent)] transition-colors ease-out hover:bg-primary/90",
  FOCUS,
)
const SECONDARY = cn(
  "inline-flex h-9 cursor-pointer items-center justify-center rounded-[8px] px-4 text-sm font-medium whitespace-nowrap text-muted-foreground transition-colors ease-out hover:bg-accent hover:text-foreground disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:text-muted-foreground",
  FOCUS,
)
const DEPTH = cn(
  "[--coach-edge:var(--border)] [--coach-far:color-mix(in_oklch,var(--foreground)_28%,transparent)] [--coach-highlight:rgb(255_255_255/0.7)] [--coach-ink:var(--foreground)] [--coach-near:color-mix(in_oklch,var(--foreground)_10%,transparent)]",
  "dark:[--coach-edge:color-mix(in_oklch,var(--foreground)_18%,transparent)] dark:[--coach-far:rgb(0_0_0/0.7)] dark:[--coach-highlight:color-mix(in_oklch,var(--foreground)_14%,transparent)] dark:[--coach-ink:rgb(0_0_0)] dark:[--coach-near:rgb(0_0_0/0.5)]",
)
const CALLOUT_RIM =
  "0 0 0 1px var(--coach-edge), 0 2px 6px -2px var(--coach-near), 0 18px 40px -16px var(--coach-far), 0 12px 28px -18px color-mix(in oklch, var(--primary) 40%, transparent), inset 0 1px 0 0 var(--coach-highlight)"
/* The window's only accent: a 2px primary rim and a soft primary halo just outside it. */
const WINDOW_RIM = `0 0 0 ${String(RIM)}px var(--primary), 0 0 0 ${String(RIM + 5)}px color-mix(in oklch, var(--primary) 22%, transparent)`
const BALL_DEPTH =
  "shadow-[0_1px_2px_0_color-mix(in_oklch,var(--primary)_45%,transparent),0_3px_8px_-2px_color-mix(in_oklch,var(--primary)_55%,transparent),inset_0_1px_0_0_rgb(255_255_255/0.4),inset_0_-1px_0_0_rgb(0_0_0/0.14)]"
const BEACON_RIM =
  "0 0 0 4px color-mix(in oklch, var(--primary) 20%, transparent), 0 2px 6px -1px color-mix(in oklch, var(--primary) 60%, transparent), inset 0 1px 0 0 rgb(255 255 255/0.45), inset 0 -1px 0 0 rgb(0 0 0/0.15)"

export type CoachMarksSide = "top" | "right" | "bottom" | "left" | "auto"
/** A function may return several elements (a column's header and cells): the window frames them all. */
export type CoachMarksTarget =
  string | RefObject<Element | null> | (() => Element | readonly Element[] | null)
export type CoachMarksPreset = "tour" | "beacons" | "hint"

export interface CoachMarksStep {
  /** Stable id (also `data-beacon` on a beacon and the argument of `onDismiss`). */
  id: string
  /** The element to point at: a CSS selector, a ref or a function returning the element. */
  target: CoachMarksTarget
  /** Short title, read as "Step 2 of 4: {title}". */
  title: string
  /** Explanation under the title. */
  body?: ReactNode
  /** Where the callout sits. `auto` (default) picks the first side with room: right, bottom, left, top. */
  side?: CoachMarksSide
  /** Space between the target and the window, px. Default 8. */
  padding?: number
  /** Window radius, px. Default: the target's radius + 4 (at least 8). */
  radius?: number
  /** An extra link in the callout ("Open settings"). */
  action?: { label: string; onClick: () => void }
}

export interface CoachMarksLabels {
  next: string
  back: string
  skip: string
  /** The last button of a tour ("Done"); the single button of `hint` and `beacons` ("Got it"). */
  done: string
}

/* Motion owns these handlers on the callout. */
type MotionOwned = "onDrag" | "onDragStart" | "onDragEnd" | "onAnimationStart"

export interface CoachMarksProps extends Omit<
  ComponentProps<"div">,
  "title" | "children" | MotionOwned
> {
  /** The steps (`tour`), the beacons (`beacons`) or the single announcement (`hint`, first step). */
  steps: CoachMarksStep[]
  /** Controlled open state. */
  open?: boolean
  /** Initial open state when uncontrolled. Default true. */
  defaultOpen?: boolean
  onOpenChange?: (open: boolean) => void
  /** Controlled step index (`tour`). */
  step?: number
  /** Initial step index when uncontrolled. Default 0. */
  defaultStep?: number
  onStepChange?: (step: number) => void
  /** The person pressed Done on the last step (`tour`) or Got it (`hint`). */
  onComplete?: () => void
  /** A beacon (or the hint) was dismissed with Got it: it does not come back. */
  onDismiss?: (id: string) => void
  /** Button labels. */
  labels?: Partial<CoachMarksLabels>
  /** Scrim darkness, 0 to 1. Default 0.55. */
  scrim?: number
  /** Lets clicks through the window to the target (the rest of the screen stays blocked). */
  interactive?: boolean
  /**
   * Element to render into, `position: relative` (a card, a stage): the layer fills it and the
   * scrim stays inside it. Default: a `fixed` layer in the provider's `portalContainer` or `body`.
   */
  container?: HTMLElement | null
  /** `tour` (scrim, window, rail), `beacons` (a ball on every target) or `hint` (one callout). */
  preset?: CoachMarksPreset
  /** Moves focus to the callout title when it opens and on every step. Default true. */
  moveFocus?: boolean
  /** Motion intensity (how much it moves): calm, lively or playful. Wins over `MotionKitProvider`. */
  temperament?: Temperament
}

interface Box {
  x: number
  y: number
  w: number
  h: number
}

interface Placement {
  x: number
  y: number
}

/* Nothing to subscribe to: the client snapshot never changes. */
const subscribeNothing = () => () => undefined
const isClient = () => true
const isServer = () => false

/** The target's elements (empty when it is not in the page). */
function resolveTarget(target: CoachMarksTarget): readonly Element[] {
  if (typeof document === "undefined") return []
  const found =
    typeof target === "string"
      ? document.querySelector(target)
      : typeof target === "function"
        ? target()
        : target.current
  return found ? [found].flat() : []
}

/**
 * Focus fell to the page, or is about to: its element left the DOM (a beacon that grew into its
 * callout), was disabled (Back on the first step) or is the leaving step's text. Even without
 * `moveFocus` it then goes to the callout title.
 */
function focusLost() {
  if (typeof document === "undefined") return false
  const active = document.activeElement
  return (
    active === null ||
    active === document.body ||
    (active instanceof HTMLButtonElement && active.disabled) ||
    active.closest("[data-slot=coach-content][aria-hidden]") !== null
  )
}

/* A press on the scrim keeps focus where it is, so it never leaves the modal callout. */
const keepFocus = (event: { preventDefault: () => void }) => {
  event.preventDefault()
}

const clamp = (v: number, min: number, max: number) =>
  Math.min(Math.max(v, min), Math.max(min, max))

/** The box around the target's elements relative to the layer, and the first one's radius. */
function measure(elements: readonly Element[], layer: Element) {
  const rects = elements.map((e) => e.getBoundingClientRect())
  const left = Math.min(...rects.map((r) => r.left))
  const top = Math.min(...rects.map((r) => r.top))
  const right = Math.max(...rects.map((r) => r.right))
  const bottom = Math.max(...rects.map((r) => r.bottom))
  const origin = layer.getBoundingClientRect()
  const first = elements[0]
  const radius = first ? Number.parseFloat(getComputedStyle(first).borderTopLeftRadius) || 0 : 0
  return {
    box: { x: left - origin.left, y: top - origin.top, w: right - left, h: bottom - top },
    radius,
    layer: { w: origin.width, h: origin.height },
  }
}

/** The window around a target box: padded, kept 8px inside the layer. */
function windowBox(box: Box, padding: number, layer: { w: number; h: number }): Box {
  const x0 = clamp(box.x - padding, EDGE, layer.w - EDGE)
  const y0 = clamp(box.y - padding, EDGE, layer.h - EDGE)
  const x1 = clamp(box.x + box.w + padding, x0, layer.w - EDGE)
  const y1 = clamp(box.y + box.h + padding, y0, layer.h - EDGE)
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
}

/**
 * Where the callout goes, decided before any flight (never re-anchored mid-way). A sheet sits
 * on the bottom edge, or the top one when the window would be under it.
 */
function place(
  win: Box,
  layer: { w: number; h: number },
  width: number,
  height: number,
  side: CoachMarksSide,
  sheet: boolean,
): Placement {
  if (sheet) {
    const bottom = layer.h - height - SHEET_MARGIN
    const covers = win.y + win.h > bottom - GAP
    return {
      x: SHEET_MARGIN,
      y: covers && win.y > height + 2 * SHEET_MARGIN ? SHEET_MARGIN : bottom,
    }
  }
  const fits = {
    right: win.x + win.w + GAP + width <= layer.w - EDGE,
    bottom: win.y + win.h + GAP + height <= layer.h - EDGE,
    left: win.x - GAP - width >= EDGE,
    top: win.y - GAP - height >= EDGE,
  }
  const order = ["right", "bottom", "left", "top"] as const
  const chosen =
    side !== "auto" && fits[side]
      ? side
      : (order.find((s) => fits[s]) ?? (side === "auto" ? "bottom" : side))
  const alignY = clamp(win.y, EDGE, layer.h - height - EDGE)
  const alignX = clamp(win.x, EDGE, layer.w - width - EDGE)
  switch (chosen) {
    case "right":
      return { x: win.x + win.w + GAP, y: alignY }
    case "left":
      return { x: win.x - GAP - width, y: alignY }
    case "top":
      return { x: alignX, y: win.y - GAP - height }
    default:
      return { x: alignX, y: clamp(win.y + win.h + GAP, EDGE, layer.h - height - EDGE) }
  }
}

function calloutWidth(layerWidth: number) {
  return layerWidth < SHEET_BELOW
    ? Math.max(0, layerWidth - 2 * SHEET_MARGIN)
    : clamp(layerWidth - 2 * EDGE, CALLOUT_MIN, CALLOUT)
}

/** Open state and step, controlled or not, with the change callbacks. */
function useControllable<T>(value: T | undefined, initial: T, onChange?: (next: T) => void) {
  const [own, setOwn] = useState(initial)
  const current = value ?? own
  const set = useCallback(
    (next: T) => {
      setOwn(next)
      onChange?.(next)
    },
    [onChange],
  )
  return [current, set] as const
}

/**
 * The layer's size and a tick bumped when the layout really changes (layer or target resized,
 * a scroll). A `ResizeObserver`'s first report of an unchanged box bumps nothing, so a flight
 * that just started for a new target is never cut short by its observation.
 */
function useLayerSize(layer: HTMLElement | null, target: Element | null) {
  const [size, setSize] = useState({ w: 0, h: 0, tick: 0 })
  useLayoutEffect(() => {
    if (!layer) return
    let seen = ""
    const keyOf = () => {
      const box = target?.getBoundingClientRect()
      return `${String(layer.offsetWidth)}x${String(layer.offsetHeight)}:${String(box?.width ?? 0)}x${String(box?.height ?? 0)}`
    }
    const update = (force: boolean) => {
      const key = keyOf()
      if (key === seen && !force) return
      seen = key
      setSize((s) => ({ w: layer.offsetWidth, h: layer.offsetHeight, tick: s.tick + 1 }))
    }
    const onResize = () => {
      update(false)
    }
    const onScroll = () => {
      update(true)
    }
    // A new target is measured by the step change itself: only a new layer size bumps here.
    seen = keyOf()
    // The layer's first size is a layout read after commit; an unchanged size keeps the state.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSize((s) =>
      s.w === layer.offsetWidth && s.h === layer.offsetHeight
        ? s
        : { w: layer.offsetWidth, h: layer.offsetHeight, tick: s.tick + 1 },
    )
    const observer = new ResizeObserver(onResize)
    observer.observe(layer)
    if (target) observer.observe(target)
    window.addEventListener("scroll", onScroll, { capture: true, passive: true })
    return () => {
      observer.disconnect()
      window.removeEventListener("scroll", onScroll, { capture: true })
    }
  }, [layer, target])
  return size
}

/**
 * One window, one callout, any number of steps; or a ball on every target (`beacons`); or a
 * single anchored announcement (`hint`).
 *
 * @example
 * <CoachMarks steps={[{ id: "search", target: "#search", title: "Search", body: "…" }]} />
 */
export function CoachMarks({
  steps,
  open: openProp,
  defaultOpen = true,
  onOpenChange,
  step: stepProp,
  defaultStep = 0,
  onStepChange,
  onComplete,
  onDismiss,
  labels: labelsProp,
  scrim = 0.55,
  interactive = false,
  container,
  preset = "tour",
  moveFocus = true,
  temperament,
  className,
  ref,
  ...props
}: CoachMarksProps) {
  const m = useMotionKit(temperament)
  const { portalContainer } = useMotionKitSettings()
  const [open, setOpen] = useControllable(openProp, defaultOpen, onOpenChange)
  const [index, setIndex] = useControllable(stepProp, defaultStep, onStepChange)
  // False on the server and during hydration, true after: the portal needs `document`.
  const mounted = useSyncExternalStore(subscribeNothing, isClient, isServer)
  const labels: CoachMarksLabels = {
    next: "Next",
    back: "Back",
    skip: "Skip tour",
    done: preset === "tour" ? "Done" : "Got it",
    ...labelsProp,
  }

  // Focus goes back where it was when the tour closes.
  const returnFocus = useRef<Element | null>(null)
  useEffect(() => {
    if (!open) return
    returnFocus.current = document.activeElement
    return () => {
      const back = returnFocus.current
      if (back instanceof HTMLElement && back.isConnected) back.focus({ preventScroll: true })
    }
  }, [open])

  const host =
    container === undefined ? (portalContainer ?? (mounted ? document.body : null)) : container
  if (!mounted || !host) return null

  const shared = { m, labels, className, calloutRef: ref, moveFocus, ...props }
  return createPortal(
    <div
      data-slot="coach-marks"
      data-preset={preset}
      className={cn(
        "pointer-events-none z-50 overflow-hidden",
        container === undefined ? "fixed inset-0" : "absolute inset-0",
        DEPTH,
      )}
    >
      {preset === "beacons" ? (
        <Beacons {...shared} open={open} steps={steps} onDismiss={onDismiss} />
      ) : (
        <AnimatePresence>
          {open && steps.length > 0 ? (
            <Tour
              key="tour"
              {...shared}
              steps={preset === "hint" ? steps.slice(0, 1) : steps}
              hint={preset === "hint"}
              index={preset === "hint" ? 0 : clamp(index, 0, steps.length - 1)}
              scrim={preset === "hint" ? 0 : scrim}
              interactive={interactive}
              onIndex={setIndex}
              onClose={(completed) => {
                setOpen(false)
                if (completed) onComplete?.()
                const first = steps[0]
                if (preset === "hint" && first) onDismiss?.(first.id)
              }}
            />
          ) : null}
        </AnimatePresence>
      )}
    </div>,
    host,
  )
}

interface SharedProps extends Omit<
  ComponentProps<"div">,
  "title" | "children" | "ref" | MotionOwned
> {
  m: MotionTokens
  labels: CoachMarksLabels
  calloutRef: CoachMarksProps["ref"]
  moveFocus: boolean
}

/* -------------------------------------------------------------------------------------------------
 * Tour (and hint): the window and the callout
 * -----------------------------------------------------------------------------------------------*/

interface TourProps extends SharedProps {
  steps: CoachMarksStep[]
  index: number
  hint: boolean
  scrim: number
  interactive: boolean
  onIndex: (index: number) => void
  onClose: (completed: boolean) => void
}

function Tour({
  m,
  labels,
  calloutRef,
  moveFocus,
  steps,
  index,
  hint,
  scrim,
  interactive,
  onIndex,
  onClose,
  className,
  onKeyDown,
  ...props
}: TourProps) {
  const id = useId()
  const step = steps[index] ?? steps[0]
  const count = steps.length
  const last = index === count - 1
  const [layer, setLayer] = useState<HTMLDivElement | null>(null)
  const callout = useRef<HTMLDivElement | null>(null)
  const area = useRef<HTMLDivElement | null>(null)
  const contents = useRef(new Map<string, HTMLDivElement>())
  const title = useRef<HTMLHeadingElement | null>(null)
  const targetEl = step ? (resolveTarget(step.target)[0] ?? null) : null
  const size = useLayerSize(layer, targetEl)
  const sheet = size.w > 0 && size.w < SHEET_BELOW
  const width = calloutWidth(size.w)

  const winX = useMotionValue(0)
  const winY = useMotionValue(0)
  const winW = useMotionValue(0)
  const winH = useMotionValue(0)
  const winR = useMotionValue(MIN_RADIUS)
  const rimOpacity = useMotionValue(1)
  const callX = useMotionValue(0)
  const callY = useMotionValue(0)
  const callOpacity = useMotionValue(1)
  const areaH = useMotionValue<number | "auto">("auto")
  const placed = useRef<{ index: number; win: Box; y: number } | null>(null)

  const transition = morphTransition(m)

  useLayoutEffect(() => {
    if (!layer || !step || size.w === 0) return
    const elements = resolveTarget(step.target)
    const element = elements[0]
    const content = contents.current.get(step.id)
    const calloutEl = callout.current
    if (!calloutEl) return
    const contentH = content?.offsetHeight ?? 0
    const fixedH = calloutEl.offsetHeight - (area.current?.offsetHeight ?? 0)
    const height = fixedH + contentH
    let win: Box
    let radius = MIN_RADIUS
    if (element) {
      // An off-screen target is scrolled into view first (instantly), then the morph runs.
      const first = measure(elements, layer)
      const { box } = first
      if (
        box.y < 0 ||
        box.y + box.h > first.layer.h ||
        box.x < 0 ||
        box.x + box.w > first.layer.w
      ) {
        element.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" })
      }
      const pad = step.padding ?? PADDING
      if (sheet) {
        // A sheet spans the width: the target must clear it above (bottom sheet) or below (top
        // sheet). When neither band holds it, it is scrolled to the top, over the bottom sheet.
        const probe = measure(elements, layer)
        const top = probe.box.y - pad
        const end = probe.box.y + probe.box.h + pad
        const sheetTop = probe.layer.h - height - SHEET_MARGIN - GAP
        const clears = end <= sheetTop || top > height + 2 * SHEET_MARGIN
        if (!clears && end - top <= sheetTop - EDGE) {
          element.scrollIntoView({ block: "start", inline: "nearest", behavior: "instant" })
        }
      }
      const fresh = measure(elements, layer)
      win = windowBox(fresh.box, pad, fresh.layer)
      radius = step.radius ?? Math.max(MIN_RADIUS, fresh.radius + RADIUS_EXTRA)
    } else {
      win = { x: size.w / 2, y: size.h / 2, w: 0, h: 0 }
    }
    const spot = place(win, size, width, height, step.side ?? "auto", sheet)
    const previous = placed.current
    const moving = previous !== null && previous.index !== index
    placed.current = { index, win, y: spot.y }
    const winTo = { x: win.x, y: win.y, w: win.w, h: win.h, r: radius }
    const values = [
      [winX, winTo.x],
      [winY, winTo.y],
      [winW, winTo.w],
      [winH, winTo.h],
      [winR, winTo.r],
      [callX, spot.x],
      [callY, spot.y],
    ] as const
    if (!moving) {
      values.forEach(([value, to]) => {
        value.set(to)
      })
      areaH.set("auto")
      return
    }
    if (m.reduced) {
      // Reduced motion: no flight. Window and callout appear at the new target and fade in.
      values.forEach(([value, to]) => {
        value.set(to)
      })
      areaH.set("auto")
      rimOpacity.set(0)
      callOpacity.set(0)
      const fades = [animate(rimOpacity, 1, m.fade), animate(callOpacity, 1, m.fade)]
      return () => {
        fades.forEach((f) => {
          f.stop()
        })
      }
    }
    const from = area.current?.offsetHeight ?? contentH
    // A sheet changing edge (bottom to top or back) would sweep across the screen and the
    // targets: it fades out on its edge, then fades in on the other one while the window flies.
    const flips = sheet && (previous.y === SHEET_MARGIN) !== (spot.y === SHEET_MARGIN)
    if (flips) {
      const flights = values.slice(0, 5).map(([value, to]) => animate(value, to, transition))
      let fadeIn: ReturnType<typeof animate> | undefined
      let done = false
      // The leaving sheet keeps its height on its edge: it never grows past the screen.
      areaH.set(from)
      const fadeOut = animate(callOpacity, 0, m.fade)
      void fadeOut.then(() => {
        if (done) return
        callX.set(spot.x)
        callY.set(spot.y)
        areaH.set("auto")
        fadeIn = animate(callOpacity, 1, m.fade)
      })
      return () => {
        done = true
        flights.forEach((f) => {
          f.stop()
        })
        fadeOut.stop()
        fadeIn?.stop()
        callX.set(spot.x)
        callY.set(spot.y)
        areaH.set("auto")
        callOpacity.set(1)
      }
    }
    areaH.set(from)
    const flights = [
      ...values.map(([value, to]) => animate(value, to, transition)),
      animate(areaH, contentH, transition),
    ]
    void flights[flights.length - 1]?.then(() => {
      areaH.set("auto")
    })
    return () => {
      flights.forEach((f) => {
        f.stop()
      })
    }
    // Keyed on the step's id: a new `steps` array with the same steps never restarts a flight.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layer, step?.id, index, size, width, sheet, m])

  // Focus on the title at open and on every step: the screen reader reads the new step. Without
  // `moveFocus` the open never takes focus; a step change does only when focus fell to the page.
  const shown = useRef<number | null>(null)
  useEffect(() => {
    const changed = shown.current !== null && shown.current !== index
    shown.current = index
    if (!moveFocus && !(changed && focusLost())) return
    // The present title carries the step's id; the ref may still hold a title leaving the slot.
    const present = document.getElementById(`${id}-title-${String(index)}`) ?? title.current
    present?.focus({ preventScroll: true })
  }, [moveFocus, index, id])

  const go = (next: number) => {
    if (next >= 0 && next < count) onIndex(next)
  }

  /* Charge: the window leans toward the next target while Next is held. */
  const nudge = (pressed: boolean) => {
    const base = placed.current?.win
    const next = steps[index + 1]
    if (!base || !layer || m.reduced) return
    let dx = 0
    let dy = 0
    const nextEls = pressed && next ? resolveTarget(next.target) : []
    if (nextEls.length > 0) {
      const { box } = measure(nextEls, layer)
      const vx = box.x + box.w / 2 - (base.x + base.w / 2)
      const vy = box.y + box.h / 2 - (base.y + base.h / 2)
      const length = Math.hypot(vx, vy) || 1
      const amount = Math.min(NUDGE_MAX, m.values.squash * NUDGE_PER_SQUASH)
      dx = (vx / length) * amount
      dy = (vy / length) * amount
    }
    animate(winX, base.x + dx, m.springSmall)
    animate(winY, base.y + dy, m.springSmall)
  }

  const handleKey = (event: KeyboardEvent<HTMLDivElement>) => {
    onKeyDown?.(event)
    if (event.defaultPrevented) return
    if (event.key === "Escape") {
      event.preventDefault()
      onClose(false)
    } else if (!hint && event.key === "ArrowRight" && !last) {
      event.preventDefault()
      go(index + 1)
    } else if (!hint && event.key === "ArrowLeft" && index > 0) {
      event.preventDefault()
      go(index - 1)
    } else if (event.key === "Tab" && !interactive) {
      // Tab cycles inside the callout while the rest of the screen is blocked.
      const focusables = Array.from(
        event.currentTarget.querySelectorAll<HTMLElement>("button:not(:disabled), a[href]"),
      )
      const first = focusables[0]
      const end = focusables[focusables.length - 1]
      if (!first || !end) return
      const active = document.activeElement
      if (event.shiftKey && (active === first || !event.currentTarget.contains(active))) {
        event.preventDefault()
        end.focus()
      } else if (!event.shiftKey && (active === end || !event.currentTarget.contains(active))) {
        event.preventDefault()
        first.focus()
      }
    }
  }

  const ink = `color-mix(in srgb, var(--coach-ink) ${String(Math.round(scrim * 100))}%, transparent)`
  const inkDark = `color-mix(in srgb, var(--coach-ink) ${String(Math.round(Math.min(1, scrim + DARK_EXTRA) * 100))}%, transparent)`
  const fadeIn = m.reduced
    ? m.fade
    : { duration: m.seconds(durations.standard), ease: "easeOut" as const }
  const enter = cascade(m, 0, { after: 0 })
  if (!step) return null
  const titleId = `${id}-title-${String(index)}`
  const bodyId = `${id}-body-${String(index)}`

  return (
    <div
      ref={setLayer}
      className="absolute inset-0"
      style={{ "--coach-scrim-light": ink, "--coach-scrim-dark": inkDark } as CSSProperties}
    >
      {/* Hit rects: the screen is blocked (scrim clicks do nothing); `interactive` opens the window. */}
      {scrim > 0 ? (
        interactive ? (
          <HitRects x={winX} y={winY} w={winW} h={winH} />
        ) : (
          <div
            aria-hidden
            data-slot="coach-blocker"
            className="pointer-events-auto absolute inset-0"
            onMouseDown={keepFocus}
          />
        )
      ) : null}
      {/* The window: its box-shadow is the scrim, its child the rim. Nothing covers the target. */}
      <motion.div
        aria-hidden
        data-slot="coach-window"
        className={cn(
          "absolute top-0 left-0",
          scrim > 0 &&
            "[box-shadow:0_0_0_200vmax_var(--coach-scrim)] [--coach-scrim:var(--coach-scrim-light)] dark:[--coach-scrim:var(--coach-scrim-dark)]",
        )}
        style={{
          x: winX,
          y: winY,
          width: winW,
          height: winH,
          borderRadius: winR,
        }}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={fadeIn}
      >
        <motion.div
          className="absolute inset-0 [border-radius:inherit]"
          style={{ opacity: rimOpacity, boxShadow: WINDOW_RIM }}
        />
      </motion.div>
      {/* The callout rides with the window on the same spring. */}
      <motion.div
        className="absolute top-0 left-0"
        style={{ x: callX, y: callY, width, opacity: callOpacity }}
      >
        <motion.div
          {...props}
          ref={composeRefs(calloutRef, callout)}
          role="dialog"
          // Modal only when focus is inside it: without `moveFocus` focus may stay on the page.
          aria-modal={moveFocus && !interactive && scrim > 0 ? true : undefined}
          aria-labelledby={titleId}
          aria-describedby={step.body ? bodyId : undefined}
          data-slot="coach-callout"
          data-sheet={sheet ? "" : undefined}
          onKeyDown={handleKey}
          initial={enter.initial}
          animate={enter.animate}
          exit={enter.exit}
          transition={enter.transition}
          className={cn(
            "pointer-events-auto relative flex flex-col bg-popover p-4 text-popover-foreground",
            className,
          )}
          style={{
            borderRadius: sheet ? SHEET_RADIUS : CALLOUT_RADIUS,
            boxShadow: CALLOUT_RIM,
          }}
        >
          {hint ? null : (
            <div className="mb-2 flex h-7 items-center justify-between gap-2">
              <span className="flex min-w-0 items-center gap-2">
                <Rail m={m} index={index} count={count} />
                <span className="inline-flex h-5 shrink-0 items-center gap-1 rounded-[10px] bg-muted px-2 text-xs font-medium whitespace-nowrap text-muted-foreground tabular-nums shadow-[inset_0_0_0_1px_var(--border)]">
                  <Roll value={index + 1} reserveFor={count} temperament={m.temperament} />
                  <span>of {count}</span>
                </span>
              </span>
              <button
                type="button"
                data-slot="coach-skip"
                className={cn(
                  "-mr-2 inline-flex h-7 shrink-0 cursor-pointer items-center rounded-[6px] px-2 text-xs font-medium whitespace-nowrap text-muted-foreground transition-colors hover:bg-accent hover:text-foreground",
                  FOCUS,
                )}
                style={{ transitionDuration: `${String(m.seconds(durations.micro))}s` }}
                onClick={() => {
                  onClose(false)
                }}
              >
                {labels.skip}
              </button>
            </div>
          )}
          <motion.div ref={area} className="relative overflow-hidden" style={{ height: areaH }}>
            <AnimatePresence initial={false}>
              <StepContent
                key={step.id}
                m={m}
                step={step}
                titleId={titleId}
                bodyId={bodyId}
                titleRef={title}
                register={(node) => {
                  if (node) contents.current.set(step.id, node)
                  else contents.current.delete(step.id)
                }}
              />
            </AnimatePresence>
          </motion.div>
          <div className="mt-4 flex items-center justify-end">
            <div className="flex items-center gap-1">
              {hint ? null : (
                <PressButton
                  m={m}
                  slot="coach-back"
                  className={SECONDARY}
                  disabled={index === 0}
                  onClick={() => {
                    go(index - 1)
                  }}
                >
                  {labels.back}
                </PressButton>
              )}
              <PressButton
                m={m}
                slot={hint ? "coach-done" : "coach-next"}
                className={PRIMARY}
                onPress={hint || last ? undefined : nudge}
                onClick={() => {
                  if (hint || last) onClose(true)
                  else go(index + 1)
                }}
              >
                {hint ? labels.done : last ? labels.done : labels.next}
              </PressButton>
            </div>
          </div>
        </motion.div>
      </motion.div>
      <p className="sr-only" aria-live="polite">
        {hint ? step.title : `Step ${String(index + 1)} of ${String(count)}: ${step.title}`}
      </p>
    </div>
  )
}

interface StepContentProps {
  m: MotionTokens
  step: CoachMarksStep
  titleId: string
  bodyId: string
  titleRef: RefObject<HTMLHeadingElement | null>
  register: (node: HTMLDivElement | null) => void
}

/** Title and body of one step: they rise after the surface and leave in its first 40%. */
function StepContent({ m, step, titleId, bodyId, titleRef, register }: StepContentProps) {
  const present = useIsPresent()
  /*
   * The old text is gone before the new one starts rising (at 35% of the flight), so no frame
   * holds two readable copies: it fades in place over the first quarter (at once when reduced).
   */
  const leave = {
    exit: {
      opacity: 0,
      transition: { duration: m.reduced ? 0 : m.seconds(m.values.duration * LEAVE_SHARE) },
    },
  }
  const title = { ...cascade(m, 0), ...leave }
  const body = { ...cascade(m, 1), ...leave }
  return (
    // The leaving text is taken out of the flow: the area measures and grows to the new one.
    <div
      ref={register}
      data-slot="coach-content"
      aria-hidden={present ? undefined : true}
      className={present ? undefined : "absolute inset-x-0 top-0"}
    >
      <motion.h2
        ref={(node) => {
          if (node && present) titleRef.current = node
        }}
        id={present ? titleId : undefined}
        tabIndex={-1}
        className="text-[15px] leading-6 font-semibold outline-none"
        {...title}
      >
        {step.title}
      </motion.h2>
      {step.body || step.action ? (
        <motion.div {...body} className="mt-1 text-sm leading-5 text-muted-foreground">
          {step.body ? <div id={present ? bodyId : undefined}>{step.body}</div> : null}
          {step.action ? (
            <button
              type="button"
              className={cn(
                "mt-2 -ml-1 inline-flex h-7 cursor-pointer items-center rounded-[6px] px-1 text-sm font-medium text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground",
                FOCUS,
              )}
              onClick={step.action.onClick}
            >
              {step.action.label}
            </button>
          ) : null}
        </motion.div>
      ) : null}
    </div>
  )
}

/** The four rects around the window that block the screen while the window stays clickable. */
function HitRects({
  x,
  y,
  w,
  h,
}: {
  x: MotionValue<number>
  y: MotionValue<number>
  w: MotionValue<number>
  h: MotionValue<number>
}) {
  const right = useTransform(() => x.get() + w.get())
  const bottom = useTransform(() => y.get() + h.get())
  const rect = "pointer-events-auto absolute"
  return (
    <div aria-hidden data-slot="coach-hit" onMouseDown={keepFocus}>
      <motion.div className={cn(rect, "inset-x-0 top-0")} style={{ height: y }} />
      <motion.div className={cn(rect, "inset-x-0 bottom-0")} style={{ top: bottom }} />
      <motion.div className={cn(rect, "left-0")} style={{ top: y, height: h, width: x }} />
      <motion.div className={cn(rect, "right-0")} style={{ top: y, height: h, left: right }} />
    </div>
  )
}

/** The dots rail: the step ball rolls to its dot and squashes against it on landing. */
function Rail({ m, index, count }: { m: MotionTokens; index: number; count: number }) {
  const travel = (count - 1) * PITCH
  const ball = useBall({
    target: stopPosition(index, count, travel),
    travel,
    size: BALL,
    motion: m,
    squashOn: "stop",
  })
  return (
    <div
      aria-hidden
      data-slot="coach-rail"
      className="relative h-2.5 shrink-0"
      style={{ width: travel + BALL }}
    >
      {Array.from({ length: count }, (_, i) => (
        <span
          key={i}
          data-dot={i}
          className={cn(
            "absolute top-1/2 -translate-y-1/2 rounded-[3px] shadow-[inset_0_1px_1px_0_rgb(0_0_0/0.12)]",
            i < index ? "bg-primary/45" : "bg-muted-foreground/30",
          )}
          style={{ left: i * PITCH + (BALL - DOT) / 2, width: DOT, height: DOT }}
        />
      ))}
      <motion.span className="absolute top-0 left-0" style={{ x: ball.position }}>
        <motion.span
          className="block"
          style={{ scaleX: ball.wallAlong, scaleY: ball.wallAcross, originX: ball.wall }}
        >
          <motion.span
            data-slot="coach-ball"
            className={cn("block bg-primary", BALL_DEPTH)}
            style={{ width: BALL, height: BALL, borderRadius: BALL / 2, originX: ball.anchor }}
            animate={ballScale(ball.chargePose, "x")}
            transition={m.springSmall}
          />
        </motion.span>
      </motion.span>
    </div>
  )
}

interface PressButtonProps extends Omit<ComponentProps<"button">, "ref" | MotionOwned> {
  m: MotionTokens
  slot: string
  onPress?: (pressed: boolean) => void
}

/** A callout button that sinks under the finger; `onPress` reports the charge. */
function PressButton({
  m,
  slot,
  onPress,
  className,
  disabled,
  children,
  ...props
}: PressButtonProps) {
  const press = usePress<HTMLButtonElement>({ disabled })
  const pressed = press.pressed
  const report = useRef(onPress)
  useLayoutEffect(() => {
    report.current = onPress
  })
  const was = useRef(false)
  useEffect(() => {
    if (was.current === pressed) return
    was.current = pressed
    report.current?.(pressed)
  }, [pressed])
  return (
    <motion.button
      type="button"
      data-slot={slot}
      disabled={disabled}
      className={className}
      style={{ transitionDuration: `${String(m.seconds(durations.micro))}s` }}
      animate={sink(m, pressed)}
      transition={m.springSmall}
      {...press.handlers}
      {...props}
    >
      {children}
    </motion.button>
  )
}

/* -------------------------------------------------------------------------------------------------
 * Beacons: a ball on every target; pressing one grows it into its callout
 * -----------------------------------------------------------------------------------------------*/

interface BeaconsProps extends SharedProps {
  open: boolean
  steps: CoachMarksStep[]
  onDismiss?: (id: string) => void
}

function Beacons({
  m,
  labels,
  calloutRef,
  moveFocus,
  open,
  steps,
  onDismiss,
  className,
  ...props
}: BeaconsProps) {
  const [layer, setLayer] = useState<HTMLDivElement | null>(null)
  const [active, setActive] = useState<string | null>(null)
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(() => new Set())
  const size = useLayerSize(layer, null)
  const [boxes, setBoxes] = useState<Record<string, Box>>({})
  useLayoutEffect(() => {
    if (!layer) return
    const next: Record<string, Box> = {}
    steps.forEach((s) => {
      const els = resolveTarget(s.target)
      if (els.length > 0) next[s.id] = measure(els, layer).box
    })
    // Layout read after commit (the targets' boxes); unchanged boxes keep the same state.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setBoxes((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next))
  }, [layer, size, steps])

  const close = (id: string, dismiss: boolean) => {
    setActive(null)
    if (dismiss) {
      setDismissed((d) => new Set(d).add(id))
      onDismiss?.(id)
    }
    // Focus returns to a beacon (the same one when it stays, the next one otherwise).
    requestAnimationFrame(() => {
      const keep = layer?.querySelector<HTMLElement>(
        dismiss ? "[data-beacon]" : `[data-beacon="${id}"]`,
      )
      keep?.focus({ preventScroll: true })
    })
  }

  const sheet = size.w > 0 && size.w < SHEET_BELOW
  const width = calloutWidth(size.w)
  const layout = steps.map((s) => {
    const box = boxes[s.id]
    if (!box || dismissed.has(s.id)) return null
    const spot = place(
      windowBox(box, s.padding ?? PADDING, size),
      size,
      width,
      CALLOUT_GUESS,
      s.side ?? "auto",
      sheet,
    )
    const x = clamp(box.x + box.w + BEACON_OUT, BEACON_HIT / 2, size.w - BEACON_HIT / 2)
    const y = clamp(box.y - BEACON_OUT, BEACON_HIT / 2, size.h - BEACON_HIT / 2)
    return { s, spot, x, y }
  })
  const opened = layout.find((l) => l?.s.id === active)?.spot
  return (
    <div ref={setLayer} className="absolute inset-0">
      {open
        ? layout.map((l) => {
            if (!l) return null
            const { s, spot, x, y } = l
            const isActive = active === s.id
            // A beacon the open callout would half cover steps out of the way entirely.
            const covered =
              opened !== undefined &&
              x + BEACON_HIT / 2 > opened.x &&
              x - BEACON_HIT / 2 < opened.x + width &&
              y + BEACON_HIT / 2 > opened.y &&
              y - BEACON_HIT / 2 < opened.y + CALLOUT_GUESS
            return (
              <MorphGroup key={s.id} temperament={m.temperament}>
                {isActive ? null : (
                  <Beacon
                    m={m}
                    step={s}
                    x={x}
                    y={y}
                    toward={
                      (Math.atan2(spot.y + CALLOUT_GUESS / 2 - y, spot.x + width / 2 - x) * 180) /
                      Math.PI
                    }
                    opacity={covered ? 0 : active === null ? 1 : BEACON_DIM}
                    onOpen={() => {
                      setActive(s.id)
                    }}
                  />
                )}
                <AnimatePresence>
                  {isActive ? (
                    <BeaconCallout
                      {...props}
                      m={m}
                      step={s}
                      label={labels.done}
                      calloutRef={calloutRef}
                      moveFocus={moveFocus}
                      className={className}
                      sheet={sheet}
                      style={
                        sheet
                          ? spot.y === SHEET_MARGIN
                            ? { left: SHEET_MARGIN, right: SHEET_MARGIN, top: SHEET_MARGIN }
                            : { left: SHEET_MARGIN, right: SHEET_MARGIN, bottom: SHEET_MARGIN }
                          : { left: spot.x, top: spot.y, width }
                      }
                      onClose={(dismiss) => {
                        close(s.id, dismiss)
                      }}
                    />
                  ) : null}
                </AnimatePresence>
              </MorphGroup>
            )
          })
        : null}
    </div>
  )
}

interface BeaconProps {
  m: MotionTokens
  step: CoachMarksStep
  x: number
  y: number
  /** Direction of its callout, degrees: the charge stretches the ball that way. */
  toward: number
  opacity: number
  onOpen: () => void
}

function Beacon({ m, step, x, y, toward, opacity, onOpen }: BeaconProps) {
  const press = usePress<HTMLButtonElement>()
  const along = m.reduced
    ? 0
    : clamp(m.values.squash * BEACON_STRETCH, BEACON_STRETCH_MIN, BEACON_STRETCH_MAX)
  const pose = press.pressed
    ? { scaleX: 1 + along, scaleY: 1 - along / 3 }
    : { scaleX: 1, scaleY: 1 }
  return (
    <motion.button
      type="button"
      data-beacon={step.id}
      aria-label={`What's new: ${step.title}`}
      aria-haspopup="dialog"
      className={cn(
        "pointer-events-auto absolute flex cursor-pointer items-center justify-center rounded-[12px]",
        FOCUS,
      )}
      style={{
        left: x - BEACON_HIT / 2,
        top: y - BEACON_HIT / 2,
        width: BEACON_HIT,
        height: BEACON_HIT,
        pointerEvents: opacity === 0 ? "none" : undefined,
        transitionDuration: `${String(m.seconds(durations.micro))}s`,
      }}
      animate={{ opacity }}
      // Hidden under the open callout: out of the pointer's and the keyboard's way too.
      tabIndex={opacity === 0 ? -1 : undefined}
      aria-hidden={opacity === 0 || undefined}
      transition={m.tween}
      {...press.handlers}
      onClick={onOpen}
    >
      {/* Rotate, stretch along x, rotate back: a stretch toward the callout, highlight upright. */}
      <span className="block" style={{ rotate: `${String(toward)}deg` }}>
        <motion.span animate={pose} transition={m.springSmall} className="block">
          <span className="block" style={{ rotate: `${String(-toward)}deg` }}>
            <MorphSurface
              radius={BEACON / 2}
              rim={BEACON_RIM}
              className="bg-primary"
              style={{ width: BEACON, height: BEACON }}
            />
          </span>
        </motion.span>
      </span>
    </motion.button>
  )
}

interface BeaconCalloutProps extends Omit<
  ComponentProps<"div">,
  "ref" | "title" | "children" | MotionOwned
> {
  m: MotionTokens
  step: CoachMarksStep
  label: string
  calloutRef: CoachMarksProps["ref"]
  moveFocus: boolean
  sheet: boolean
  onClose: (dismiss: boolean) => void
}

/** The callout a beacon grows into (ball → tile from a point); text rises after 35% of it. */
function BeaconCallout({
  m,
  step,
  label,
  calloutRef,
  moveFocus,
  sheet,
  onClose,
  className,
  style,
  onKeyDown,
  ...props
}: BeaconCalloutProps) {
  const id = useId()
  const title = useRef<HTMLHeadingElement | null>(null)
  useEffect(() => {
    if (moveFocus || focusLost()) title.current?.focus({ preventScroll: true })
  }, [moveFocus])
  return (
    <MorphSurface
      {...props}
      ref={calloutRef}
      role="dialog"
      aria-labelledby={`${id}-title`}
      aria-describedby={step.body ? `${id}-body` : undefined}
      data-slot="coach-callout"
      data-sheet={sheet ? "" : undefined}
      radius={sheet ? SHEET_RADIUS : CALLOUT_RADIUS}
      rim={CALLOUT_RIM}
      className={cn(
        "pointer-events-auto absolute z-10 bg-popover p-4 text-popover-foreground",
        className,
      )}
      style={style}
      exit={{ opacity: 0, transition: { duration: m.seconds(durations.micro) } }}
      onKeyDown={(event) => {
        onKeyDown?.(event)
        if (event.key === "Escape" && !event.defaultPrevented) {
          event.preventDefault()
          onClose(false)
        }
      }}
    >
      <MorphRise index={0}>
        <h2
          ref={title}
          id={`${id}-title`}
          tabIndex={-1}
          className="text-[15px] leading-6 font-semibold outline-none"
        >
          {step.title}
        </h2>
      </MorphRise>
      {step.body ? (
        <MorphRise index={1}>
          <div id={`${id}-body`} className="mt-1 text-sm leading-5 text-muted-foreground">
            {step.body}
          </div>
        </MorphRise>
      ) : null}
      <MorphRise index={2} className="mt-4 flex justify-end">
        <PressButton
          m={m}
          slot="coach-done"
          className={PRIMARY}
          onClick={() => {
            onClose(true)
          }}
        >
          {label}
        </PressButton>
      </MorphRise>
    </MorphSurface>
  )
}
