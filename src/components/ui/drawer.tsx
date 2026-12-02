"use client"

import * as DialogPrimitive from "@radix-ui/react-dialog"
import { FocusScope } from "@radix-ui/react-focus-scope"
import { hideOthers } from "aria-hidden"
import {
  animate,
  type AnimationPlaybackControls,
  AnimatePresence,
  motion,
  type MotionValue,
  type PanInfo,
  useMotionValue,
  useTransform,
} from "motion/react"
import {
  Children,
  type ComponentProps,
  createContext,
  type CSSProperties,
  type FocusEvent,
  isValidElement,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type Ref,
  type RefObject,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react"

import { cascade, usePress } from "@/lib/beats"
import { composeRefs } from "@/lib/compose-refs"
import { durations, type MotionTokens, type Temperament } from "@/lib/motion"
import { useMotionKit, useMotionKitSettings } from "@/lib/motion-kit"
import { cn } from "@/lib/utils"

/** A spread on purpose: the shadcn CLI rewrites a literal `asChild` for Base UI projects. */
const slotted = { asChild: true } as const

/* -------------------------------------------------------------------------------------------------
 * Configuration
 * -----------------------------------------------------------------------------------------------*/

export type DrawerDirection = "bottom" | "top" | "left" | "right"
/** A fraction of the viewport (0-1) or a length in px along the drag axis. */
export type DrawerSnapPoint = number | `${number}px`
export type DrawerPreset = "bottom" | "side" | "stacked"
export type DrawerSize = "sm" | "md" | "lg"

/**
 * What each preset configures; the temperament decides how it moves.
 * `bottom`: a mobile sheet with a low and a high snap point. `side`: a details panel on the
 * right. `stacked`: a side panel that recedes when a second drawer opens inside it.
 */
const PRESETS = {
  bottom: {
    direction: "bottom",
    snapPoints: [0.4, 0.9],
    snapLabels: ["Half height", "Full height"],
    stack: false,
  },
  side: { direction: "right", snapPoints: null, snapLabels: ["Open"], stack: false },
  stacked: { direction: "right", snapPoints: null, snapLabels: ["Open"], stack: true },
} as const satisfies Record<
  DrawerPreset,
  {
    direction: DrawerDirection
    snapPoints: readonly DrawerSnapPoint[] | null
    snapLabels: readonly string[]
    stack: boolean
  }
>

/** Width of side drawers in px, always clamped to the viewport minus `SIDE_GUTTER`. */
const SIZES = { sm: 360, md: 420, lg: 560 } as const satisfies Record<DrawerSize, number>

/** A side drawer keeps 16 px of the page visible so it still reads as a panel over it. */
const SIDE_GUTTER = 16
/** Bottom and top sheets stop growing wider than a comfortable reading column. */
const SHEET_MAX_WIDTH = 640
/** Below this viewport width a side drawer becomes a bottom sheet (thumb reach). */
const RESPONSIVE_BELOW = 640
/** Snap point of a side drawer turned into a bottom sheet on a narrow screen. */
const RESPONSIVE_SNAP = 0.9

/*
 * The sheet's background reaches this far past the edge it is attached to, off screen. A
 * rubber-band pull past the open edge or a squash against a snap point moves the sheet's free
 * edge, never its attached one: the bleed is what keeps it glued to the screen edge in every
 * frame. It must exceed `RUBBER_MAX`.
 */
const BLEED = 64
/** Closed, the sheet parks this far past the edge so its 48 px shadow leaves with it. */
const CLOSED_CLEARANCE = 56

/** Past the fully open edge the sheet follows a third of the finger (spec `DRAG_RESISTANCE`)... */
const DRAG_RESISTANCE = 0.35
/** ...and never more than this many px, however far the finger goes. */
const RUBBER_MAX = 40
/** A release is aimed at where the sheet would be 0.2 s later at its release speed. */
const PROJECTION = 0.2

/*
 * Wall squash. When a throw carries the sheet past the snap point it is heading to, the
 * overshoot is turned into a squash against that point: the free edge stops at the point and
 * the sheet gives way under it instead of flying past (the Switch thumb hitting its wall).
 * The amount is the temperament's squash scaled for a surface hundreds of px long, capped at
 * 4% of the sheet: past that a sheet stops reading as soft and starts reading as broken.
 */
const SHEET_SQUASH = 0.6
const MAX_SHEET_SQUASH = 0.04
/** Volume kept while squashed: the background widens across by half the squash. */
const WALL_BULGE = 0.5

/** Held: the sheet sinks 1% under the finger (uniform, so its text is never distorted). */
const HOLD_SINK = 0.01
/** A drawer behind an open child drawer: 8 px back and 4% smaller (the toast stack rule). */
const STACK_OFFSET = 8
const STACK_SCALE = 0.04

/*
 * Handle stretch, as a transform of the 40 x 5 px pill. The temperament's squash alone would
 * move it a fraction of a pixel, so it is multiplied. Pressed (the charge), the pill stretches
 * along its length by 4x the squash (lively: 40 -> 48 px) and thins by half that, like a band
 * pulled taut; pulled, it thickens across by up to 14x the squash with the finger's speed
 * (lively: 5 -> 8.5 px at `PULL_SPEED`), so a fast pull reads heavier than a slow one.
 */
const HANDLE_STRETCH = 4
const HANDLE_THIN = 0.5
const HANDLE_PULL = 14
/** Finger speed in px/s at which the handle is fully pulled. */
const PULL_SPEED = 2000
/** The content starts its cascade when the sheet first reaches its snap point (within 1 px). */
const ARRIVE_PX = 1

/* -------------------------------------------------------------------------------------------------
 * Geometry
 * -----------------------------------------------------------------------------------------------*/

interface StageSize {
  width: number
  height: number
}

interface Geometry {
  direction: DrawerDirection
  axis: "x" | "y"
  /** +1 when closing travels toward +axis (bottom, right). */
  sign: 1 | -1
  /** Length of the sheet along the axis: its largest snap point. */
  length: number
  /** Width of a bottom/top sheet, height of a side one. */
  cross: number
  /** px from the attached edge to the free edge at each snap point. */
  extents: number[]
}

function toPx(point: DrawerSnapPoint, total: number) {
  return typeof point === "number" ? point * total : Number.parseFloat(point)
}

function geometryOf(
  stage: StageSize,
  direction: DrawerDirection,
  points: readonly DrawerSnapPoint[],
): Geometry {
  const axis = direction === "bottom" || direction === "top" ? "y" : "x"
  const total = axis === "y" ? stage.height : stage.width
  const max = axis === "y" ? total : total - SIDE_GUTTER
  const extents = points.map((point) => Math.max(0, Math.min(toPx(point, total), max)))
  return {
    direction,
    axis,
    sign: direction === "bottom" || direction === "right" ? 1 : -1,
    length: Math.max(0, ...extents),
    cross: axis === "y" ? Math.min(stage.width, SHEET_MAX_WIDTH) : stage.height,
    extents,
  }
}

/** Corners of the sheet: 24 px on the free edge, square where it meets the screen. */
function cornersOf(direction: DrawerDirection): CSSProperties {
  const r = 24
  return {
    borderTopLeftRadius: direction === "bottom" || direction === "right" ? r : 0,
    borderTopRightRadius: direction === "bottom" || direction === "left" ? r : 0,
    borderBottomLeftRadius: direction === "top" || direction === "right" ? r : 0,
    borderBottomRightRadius: direction === "top" || direction === "left" ? r : 0,
  }
}

/*
 * Depth: 1 px rim, one large soft shadow cast away from the edge (`--drawer-shadow`) and a
 * highlight on the free edge (`--drawer-highlight`), both tuned per theme. In light the shadow is
 * the foreground at 35%; in dark a light foreground would paint a grey haze over the page, so
 * it is black, which always reads darker than the background.
 */
function shadowOf(direction: DrawerDirection) {
  const cast = {
    bottom: ["0 -16px", "inset 0 1px"],
    top: ["0 16px", "inset 0 -1px"],
    right: ["-16px 0", "inset 1px 0"],
    left: ["16px 0", "inset -1px 0"],
  }[direction]
  return [
    "0 0 0 1px var(--border)",
    `${cast[0]} 48px -20px var(--drawer-shadow)`,
    `${cast[1]} 0 var(--drawer-highlight)`,
  ].join(", ")
}

/** The background reaches `BLEED` px past the attached edge (see `BLEED`). */
function bleedOf(direction: DrawerDirection): CSSProperties {
  return {
    top: direction === "top" ? -BLEED : 0,
    bottom: direction === "bottom" ? -BLEED : 0,
    left: direction === "left" ? -BLEED : 0,
    right: direction === "right" ? -BLEED : 0,
  }
}

/** Squash and push scale around the free edge, so the edge under the finger stays put. */
function originOf(direction: DrawerDirection) {
  return {
    originX: direction === "right" ? 0 : direction === "left" ? 1 : 0.5,
    originY: direction === "bottom" ? 0 : direction === "top" ? 1 : 0.5,
  }
}

function defaultLabel(point: DrawerSnapPoint, axis: "x" | "y") {
  const unit = axis === "y" ? "height" : "width"
  return typeof point === "number" ? `${String(Math.round(point * 100))}% ${unit}` : point
}

/* -------------------------------------------------------------------------------------------------
 * Context
 * -----------------------------------------------------------------------------------------------*/

interface DrawerContextValue {
  open: boolean
  present: boolean
  modal: boolean
  dismissible: boolean
  draggable: boolean
  geometry: Geometry | null
  direction: DrawerDirection
  snapPoints: readonly DrawerSnapPoint[]
  snapLabels: readonly string[]
  target: number
  rest: number
  arrived: boolean
  held: boolean
  pushed: boolean
  stack: boolean
  motionKit: MotionTokens
  scheme: string | undefined
  travel: { x: MotionValue<number>; y: MotionValue<number> }
  shown: MotionValue<number>
  bulge: MotionValue<number>
  overlay: MotionValue<number>
  opacity: MotionValue<number>
  footerShift: MotionValue<number>
  handle: { thickness: MotionValue<number>; length: MotionValue<number> }
  triggerRef: RefObject<HTMLElement | null>
  contentRef: RefObject<HTMLDivElement | null>
  setStage: (stage: StageSize | null) => void
  setSnap: (index: number) => void
  requestClose: (velocity?: number) => void
  grab: () => void
  drag: (info: PanInfo) => void
  release: (info: PanInfo | null) => void
  press: (pressed: boolean) => void
  childOpened: (open: boolean) => void
}

const DrawerContext = createContext<DrawerContextValue | null>(null)
/** Set by `Drawer.Portal`: where the stage renders and whether it is scoped to a container. */
const PortalContext = createContext<{ scoped: boolean } | null>(null)

function useDrawer(part: string) {
  const context = useContext(DrawerContext)
  if (!context) throw new Error(`Drawer.${part} must be used inside Drawer.Root`)
  return context
}

/** Locks page scroll while active and releases it the moment it is not. */
function useScrollLock(active: boolean) {
  useEffect(() => {
    if (!active) return
    const root = document.documentElement
    const gap = window.innerWidth - root.clientWidth
    const previous = { overflow: root.style.overflow, paddingRight: root.style.paddingRight }
    root.style.overflow = "hidden"
    if (gap > 0) root.style.paddingRight = `${String(gap)}px`
    return () => {
      root.style.overflow = previous.overflow
      root.style.paddingRight = previous.paddingRight
    }
  }, [active])
}

/* -------------------------------------------------------------------------------------------------
 * Root
 * -----------------------------------------------------------------------------------------------*/

export interface DrawerRootProps {
  /** Controlled open state. */
  open?: boolean
  /** Uncontrolled initial open state. */
  defaultOpen?: boolean
  /** Called when a throw, Escape, an outside click or the close button closes it. */
  onOpenChange?: (open: boolean) => void
  /** Fractions of the viewport (0-1) or px lengths along the drag axis, ascending. */
  snapPoints?: DrawerSnapPoint[]
  /** Controlled active snap point (one of `snapPoints`). */
  snap?: DrawerSnapPoint
  /** Snap point to open at. Defaults to the first. */
  defaultSnap?: DrawerSnapPoint
  /** Called when the sheet comes to rest on a new snap point. */
  onSnapChange?: (snap: DrawerSnapPoint) => void
  /** Spoken names of the snap points, read by the handle (`aria-valuetext`). */
  snapLabels?: string[]
  /** Configuration: `bottom` sheet, `side` panel, or `stacked` side panel. */
  preset?: DrawerPreset
  /** Edge the sheet is attached to. Defaults to the preset's. */
  direction?: DrawerDirection
  /** Width of side drawers: 360, 420 or 560 px. */
  size?: DrawerSize
  /** Below 640 px a side drawer becomes a bottom sheet. Set `false` to keep it on the side. */
  responsive?: boolean
  /** Modal: overlay, focus trap, scroll lock. Non-modal leaves the page usable (no overlay). */
  modal?: boolean
  /** Escape, outside click and throw-to-close. `false` keeps it open until the app closes it. */
  dismissible?: boolean
  /** Drag by the handle and header. `false`: buttons, keys and props only. */
  draggable?: boolean
  /** A release projected below this fraction of the first snap point closes the drawer. */
  closeThreshold?: number
  /** Motion intensity (how much it moves): calm, lively or playful. Wins over `MotionKitProvider`. */
  temperament?: Temperament
  children?: ReactNode
}

function Root({
  open: openProp,
  defaultOpen = false,
  onOpenChange,
  snapPoints: snapPointsProp,
  snap: snapProp,
  defaultSnap,
  onSnapChange,
  snapLabels: snapLabelsProp,
  preset = "bottom",
  direction: directionProp,
  size = "md",
  responsive = true,
  modal = true,
  dismissible = true,
  draggable = true,
  closeThreshold = 0.25,
  temperament,
  children,
}: DrawerRootProps) {
  const m = useMotionKit(temperament)
  const parent = useContext(DrawerContext)
  const config = PRESETS[preset]
  const [internalOpen, setInternalOpen] = useState(defaultOpen)
  const open = openProp ?? internalOpen
  const [present, setPresent] = useState(open)
  if (open && !present) setPresent(true)

  const [stage, setStage] = useState<StageSize | null>(null)
  const requested = directionProp ?? config.direction
  const narrow =
    responsive &&
    (requested === "left" || requested === "right") &&
    stage !== null &&
    stage.width < RESPONSIVE_BELOW
  const direction: DrawerDirection = narrow ? "bottom" : requested
  const axis = direction === "bottom" || direction === "top" ? "y" : "x"

  const snapPoints = useMemo<readonly DrawerSnapPoint[]>(() => {
    if (narrow) return [RESPONSIVE_SNAP]
    if (snapPointsProp?.length) return snapPointsProp
    return config.snapPoints ?? [`${String(SIZES[size])}px` as DrawerSnapPoint]
  }, [narrow, snapPointsProp, config.snapPoints, size])
  const snapLabels = useMemo(() => {
    const given = snapLabelsProp ?? (snapPointsProp ? undefined : config.snapLabels)
    return snapPoints.map((point, i) =>
      snapPoints.length === 1 && !snapLabelsProp
        ? "Open"
        : (given?.[i] ?? defaultLabel(point, axis)),
    )
  }, [snapLabelsProp, snapPointsProp, config.snapLabels, snapPoints, axis])

  const indexOf = useCallback(
    (point: DrawerSnapPoint | undefined) => {
      const i = point === undefined ? -1 : snapPoints.findIndex((p) => String(p) === String(point))
      return i < 0 ? 0 : i
    },
    [snapPoints],
  )
  const [target, setTarget] = useState(() => indexOf(snapProp ?? defaultSnap))
  const [rest, setRest] = useState(-1)
  const [arrived, setArrived] = useState(false)
  const [held, setHeld] = useState(false)
  const [children_, setChildren] = useState(0)
  const [asked, setAsked] = useState(0)

  const geometry = useMemo(
    () => (stage ? geometryOf(stage, direction, snapPoints) : null),
    [stage, direction, snapPoints],
  )
  const safeTarget = Math.min(target, snapPoints.length - 1)
  const geo = useRef(geometry)
  const restRef = useRef(rest)
  const targetRef = useRef(safeTarget)
  const mRef = useRef(m)
  // The physics runs in callbacks and motion value listeners: they read the latest render.
  useLayoutEffect(() => {
    geo.current = geometry
    restRef.current = rest
    targetRef.current = safeTarget
    mRef.current = m
  })
  // Bumped when the geometry changes, so every drawn position is recomputed in that frame.
  const version = useMotionValue(0)
  useLayoutEffect(() => {
    version.set(version.get() + 1)
  }, [geometry, version])

  /* --- motion values ---------------------------------------------------------------------- */

  // `raw`: the spring's own value, px from the attached edge to the free edge.
  const raw = useMotionValue(-CLOSED_CLEARANCE)
  // The snap point a throw is heading up to, and how far the sheet may give way against it.
  const wall = useRef<{ at: number; cap: number } | null>(null)
  const squashOf = (value: number) => {
    const w = wall.current
    if (!w || value <= w.at || w.cap <= 0) return 0
    return w.cap * Math.tanh((value - w.at) / w.cap)
  }
  // `shown`: where the free edge is drawn. Past the wall, the overshoot becomes the squash.
  const shown = useTransform(raw, (value) => {
    const w = wall.current
    return w && value > w.at ? w.at - squashOf(value) : value
  })
  const bulge = useTransform([raw, version], ([value = 0]: number[]) => {
    const length = geo.current?.length ?? 0
    return length > 0 ? 1 + (squashOf(value) / length) * WALL_BULGE : 1
  })
  const x = useTransform([shown, version], ([e = 0]: number[]) => {
    const g = geo.current
    return g?.axis === "x" ? g.sign * (g.length - e) : 0
  })
  const y = useTransform([shown, version], ([e = 0]: number[]) => {
    const g = geo.current
    return g?.axis === "y" ? g.sign * (g.length - e) : 0
  })
  // Bottom sheets keep their footer on the screen edge at every snap point.
  const footerShift = useTransform([shown, version], ([e = 0]: number[]) => {
    const g = geo.current
    if (g?.direction !== "bottom") return 0
    return -(g.length - Math.max(e, g.extents[0] ?? 0))
  })
  const overlay = useMotionValue(0)
  const opacity = useMotionValue(1)
  // Handle pill scale along its length and across it (see `HANDLE_STRETCH`).
  const length = useMotionValue(1)
  const thickness = useMotionValue(1)

  const controls = useRef<AnimationPlaybackControls[]>([])
  const stopAll = () => {
    for (const c of controls.current) c.stop()
    controls.current = []
  }
  const phase = useRef<"closed" | "opening" | "open" | "closing">(open ? "open" : "closed")
  const closeVelocity = useRef(0)
  const dragging = useRef<{ start: number } | null>(null)
  const triggerRef = useRef<HTMLElement | null>(null)
  const contentRef = useRef<HTMLDivElement | null>(null)
  const opener = useRef<HTMLElement | null>(null)
  const [scheme, setScheme] = useState<string | undefined>(undefined)

  const cap = (g: Geometry) =>
    g.length * Math.min(MAX_SHEET_SQUASH, mRef.current.values.squash * SHEET_SQUASH)
  // The snap point the sheet was last thrown to (a new target throws only once).
  const aimed = useRef(-1)

  /** Throws the sheet to snap point `index` with `velocity` (px/s toward open). */
  const throwTo = useCallback(
    (index: number, velocity = 0) => {
      const g = geo.current
      const at = g?.extents[index]
      if (!g || at === undefined) return
      const motionKit = mRef.current
      stopAll()
      aimed.current = index
      const from = shown.get()
      wall.current = null
      raw.set(from)
      if (motionKit.reduced) {
        // Reduced motion: a glide in the fade time, no overshoot, no squash.
        controls.current = [animate(raw, at, motionKit.fade)]
      } else {
        wall.current = at > from ? { at, cap: cap(g) } : null
        controls.current = [animate(raw, at, { ...motionKit.spring, velocity })]
      }
      const c = controls.current[0]
      void c?.finished.then(() => {
        if (phase.current === "closing" || phase.current === "closed") return
        wall.current = null
        raw.set(at)
        phase.current = "open"
        setArrived(true)
        setRest(index)
      })
    },
    // Refs only: `cap` reads the current temperament through `mRef`.
    [raw, shown],
  )

  const setOpen = useCallback(
    (next: boolean) => {
      if (openProp === undefined) setInternalOpen(next)
      onOpenChange?.(next)
    },
    [openProp, onOpenChange],
  )

  // The snap prop moves the sheet like any other cause.
  const lastSnapProp = useRef(snapProp)
  useEffect(() => {
    if (snapProp === undefined || String(snapProp) === String(lastSnapProp.current)) return
    lastSnapProp.current = snapProp
    setTarget(indexOf(snapProp))
  }, [snapProp, indexOf])

  // Report a new resting snap point once.
  const reported = useRef(-1)
  useEffect(() => {
    if (rest < 0 || rest === reported.current) return
    reported.current = rest
    const point = snapPoints[rest]
    if (point !== undefined) onSnapChange?.(point)
    // Only a new rest reports.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rest])

  /* --- open and close ---------------------------------------------------------------------- */

  useLayoutEffect(() => {
    const g = geometry
    if (!g) return
    if (open && (phase.current === "closed" || phase.current === "closing")) {
      const from = phase.current
      phase.current = "opening"
      setArrived(false)
      setRest(-1)
      const index = from === "closed" ? indexOf(snapProp ?? defaultSnap) : targetRef.current
      setTarget(index)
      stopAll()
      if (m.reduced) {
        // Reduced motion: the sheet fades in already at its snap point.
        raw.set(g.extents[index] ?? 0)
        overlay.set(1)
        opacity.set(from === "closed" ? 0 : opacity.get())
        const fade = animate(opacity, 1, m.fade)
        controls.current = [fade]
        void fade.finished.then(() => {
          if (phase.current !== "opening") return
          phase.current = "open"
          setArrived(true)
          setRest(index)
        })
        setArrived(true)
        return
      }
      opacity.set(1)
      if (from === "closed") raw.set(-CLOSED_CLEARANCE)
      throwTo(index)
      return
    }
    if (!open && (phase.current === "open" || phase.current === "opening")) {
      phase.current = "closing"
      stopAll()
      wall.current = null
      const end = () => {
        if (phase.current !== "closing") return
        phase.current = "closed"
        raw.set(-CLOSED_CLEARANCE)
        setPresent(false)
        setRest(-1)
      }
      // The overlay leaves in the first 40% of the way back.
      const leave = animate(overlay, 0, {
        duration: m.reduced ? m.fade.duration : m.seconds(m.values.duration * 0.4),
        ease: "easeOut",
      })
      const out = m.reduced
        ? animate(opacity, 0, m.fade)
        : animate(raw, -CLOSED_CLEARANCE, {
            ...m.spring,
            velocity: closeVelocity.current,
          })
      if (!m.reduced) raw.set(shown.get())
      closeVelocity.current = 0
      controls.current = [leave, out]
      void out.finished.then(end)
    }
    // Phases follow `open` and the first measurement only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, geometry === null])

  // Defaults open: no entrance, the sheet is simply there.
  useLayoutEffect(() => {
    if (!geometry || phase.current !== "open" || rest >= 0) return
    raw.set(geometry.extents[safeTarget] ?? 0)
    overlay.set(1)
    setArrived(true)
    setRest(safeTarget)
    // Mount only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [geometry === null])

  // A new target (keys, snap prop) throws the sheet there.
  useEffect(() => {
    if (!open || phase.current === "closed" || phase.current === "closing") return
    if (dragging.current || !geo.current) return
    if (safeTarget === aimed.current) return
    throwTo(safeTarget)
    // Only a new target moves it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [safeTarget])

  // A resize keeps a resting sheet on its snap point.
  useEffect(() => {
    if (!geometry || phase.current !== "open" || dragging.current) return
    const at = geometry.extents[restRef.current] ?? geometry.extents[safeTarget]
    if (at === undefined || controls.current.some((c) => c.state === "running")) return
    raw.set(at)
    // Geometry only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [geometry])

  // The overlay follows the open fraction while the sheet is open or held.
  useEffect(
    () =>
      shown.on("change", (e) => {
        const g = geo.current
        if (!g || phase.current === "closing" || phase.current === "closed") return
        const first = g.extents[0] ?? 1
        if (!mRef.current.reduced) overlay.set(Math.min(1, Math.max(0, e / first)))
        // Content cascades the first time the sheet reaches its snap point.
        const at = g.extents[targetRef.current]
        if (phase.current === "opening" && at !== undefined && e >= at - ARRIVE_PX) {
          setArrived(true)
        }
      }),
    [shown, overlay],
  )

  /* --- drag -------------------------------------------------------------------------------- */

  const handlePose = useCallback(
    (pressed: boolean, speed = 0) => {
      const motionKit = mRef.current
      const squash = motionKit.values.squash
      const pull = Math.min(1, Math.abs(speed) / PULL_SPEED)
      const long = pressed ? 1 + squash * HANDLE_STRETCH : 1
      const across = pressed
        ? 1 - squash * HANDLE_STRETCH * HANDLE_THIN + squash * HANDLE_PULL * pull
        : 1
      animate(length, long, motionKit.springSmall)
      animate(thickness, across, motionKit.springSmall)
    },
    [length, thickness],
  )

  const grab = useCallback(() => {
    if (!draggable || phase.current === "closing" || phase.current === "closed") return
    // A grab mid-flight stops the spring where the sheet is drawn.
    stopAll()
    const at = shown.get()
    wall.current = null
    raw.set(at)
    dragging.current = { start: at }
  }, [draggable, raw, shown])

  const alongOpen = (point: { x: number; y: number }) => {
    const g = geo.current
    if (!g) return 0
    return -g.sign * (g.axis === "y" ? point.y : point.x)
  }

  const drag = useCallback(
    (info: PanInfo) => {
      const g = geo.current
      const d = dragging.current
      if (!g || !d) return
      const first = g.extents[0] ?? 0
      let e = d.start + alongOpen(info.offset)
      // Past the fully open edge: resistance, then a soft stop (see `RUBBER_MAX`).
      if (e > g.length) {
        e = g.length + RUBBER_MAX * (1 - Math.exp((-(e - g.length) * DRAG_RESISTANCE) / RUBBER_MAX))
      }
      // A drawer that cannot be dismissed resists below its first snap point the same way.
      if (!dismissible && e < first) {
        e = first - RUBBER_MAX * (1 - Math.exp((-(first - e) * DRAG_RESISTANCE) / RUBBER_MAX))
      }
      raw.set(Math.max(-CLOSED_CLEARANCE, e))
      handlePose(true, alongOpen(info.velocity))
      if (!held) setHeld(true)
    },
    [raw, dismissible, held, handlePose],
  )

  const requestClose = useCallback(
    (velocity = 0) => {
      if (!dismissible) return
      closeVelocity.current = velocity
      setOpen(false)
      setAsked((n) => n + 1)
    },
    [dismissible, setOpen],
  )

  const release = useCallback(
    (info: PanInfo | null) => {
      const g = geo.current
      const d = dragging.current
      dragging.current = null
      setHeld(false)
      handlePose(false)
      if (!g || !d || phase.current === "closing" || phase.current === "closed") return
      const velocity = info ? alongOpen(info.velocity) : 0
      const at = shown.get()
      const projected = at + velocity * PROJECTION
      const first = g.extents[0] ?? 0
      if (info && dismissible && projected < first * closeThreshold) {
        requestClose(velocity)
        return
      }
      let best = 0
      g.extents.forEach((extent, i) => {
        if (Math.abs(extent - projected) < Math.abs((g.extents[best] ?? 0) - projected)) best = i
      })
      if (best !== targetRef.current) setTarget(best)
      throwTo(best, velocity)
    },
    [dismissible, closeThreshold, requestClose, throwTo, shown, handlePose],
  )

  const press = useCallback(
    (pressed: boolean) => {
      if (!draggable) return
      setHeld(pressed)
      handlePose(pressed)
    },
    [draggable, handlePose],
  )

  // A refused close (controlled `open` kept true) sends the sheet back to its snap point.
  useEffect(() => {
    if (asked === 0 || !open || phase.current === "closing") return
    throwTo(targetRef.current)
    // Each ask once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asked])

  /* --- modality ---------------------------------------------------------------------------- */

  // Remember who opened it; focus goes back there the moment closing starts.
  useLayoutEffect(() => {
    if (!open) return
    const active = document.activeElement
    opener.current = active instanceof HTMLElement && active !== document.body ? active : null
    const origin = triggerRef.current ?? opener.current
    setScheme(
      origin && !document.documentElement.classList.contains("dark") && origin.closest(".dark")
        ? "dark"
        : undefined,
    )
  }, [open])
  const wasOpen = useRef(open)
  useEffect(() => {
    const closed = wasOpen.current && !open
    wasOpen.current = open
    if (!closed) return
    const active = document.activeElement
    const ours = !active || active === document.body || contentRef.current?.contains(active)
    if (ours) (triggerRef.current ?? opener.current)?.focus({ preventScroll: true })
  }, [open])

  // A child drawer opening inside this one pushes it back.
  useEffect(() => {
    if (!parent || !open) return
    parent.childOpened(true)
    return () => {
      parent.childOpened(false)
    }
  }, [parent, open])

  const value: DrawerContextValue = {
    open,
    present,
    modal,
    dismissible,
    draggable,
    geometry,
    direction,
    snapPoints,
    snapLabels,
    target: safeTarget,
    rest,
    arrived,
    held,
    pushed: config.stack && children_ > 0,
    stack: config.stack,
    motionKit: m,
    scheme,
    travel: { x, y },
    shown,
    bulge,
    overlay,
    opacity,
    footerShift,
    handle: { thickness, length },
    triggerRef,
    contentRef,
    setStage,
    setSnap: (index) => {
      if (index < 0) {
        requestClose()
        return
      }
      setTarget(Math.max(0, Math.min(index, snapPoints.length - 1)))
    },
    requestClose,
    grab,
    drag,
    release,
    press,
    childOpened: (childOpen) => {
      setChildren((count) => Math.max(0, count + (childOpen ? 1 : -1)))
    },
  }

  return (
    <DrawerContext value={value}>
      <DialogPrimitive.Root
        modal={false}
        open={open}
        onOpenChange={(next) => {
          if (next === open) return
          if (!next && !dismissible) return
          setOpen(next)
        }}
      >
        {/* A drawer nested in another one has its own portal. */}
        <PortalContext value={null}>{children}</PortalContext>
      </DialogPrimitive.Root>
    </DrawerContext>
  )
}

/* -------------------------------------------------------------------------------------------------
 * Trigger, Portal, Overlay
 * -----------------------------------------------------------------------------------------------*/

export type DrawerTriggerProps = ComponentProps<typeof DialogPrimitive.Trigger>

function Trigger({ ref, ...props }: DrawerTriggerProps) {
  const { triggerRef } = useDrawer("Trigger")
  return (
    <DialogPrimitive.Trigger
      data-slot="drawer-trigger"
      ref={composeRefs(ref, triggerRef as Ref<HTMLButtonElement>)}
      {...props}
    />
  )
}

export interface DrawerPortalProps {
  /**
   * Element the drawer renders into. Defaults to `MotionKitProvider`'s `portalContainer`, else
   * `document.body`. A container you pass scopes the drawer to it: give it `position: relative`
   * and `overflow: clip` (or `hidden`), and the sheet attaches to its edges instead of the viewport's.
   */
  container?: HTMLElement | null
  children?: ReactNode
}

/** Renders the drawer above the page (or inside `container`) and measures the space it has. */
function Portal({ container: containerProp, children }: DrawerPortalProps) {
  const { present, scheme, setStage } = useDrawer("Portal")
  const { portalContainer } = useMotionKitSettings()
  const scoped = containerProp !== undefined && containerProp !== null
  const container = containerProp ?? portalContainer ?? undefined
  // Radix mounts the portal one commit late: measure when the stage node arrives.
  const stageRef = useCallback(
    (stage: HTMLDivElement | null) => {
      if (!stage) return
      const measure = () => {
        setStage({ width: stage.clientWidth, height: stage.clientHeight })
      }
      measure()
      const observer = new ResizeObserver(measure)
      observer.observe(stage)
      return () => {
        observer.disconnect()
      }
    },
    [setStage],
  )

  if (!present) return null
  return (
    <DialogPrimitive.Portal forceMount container={container}>
      <PortalContext value={{ scoped }}>
        <div
          ref={stageRef}
          data-slot="drawer-stage"
          className={cn(
            // `clip`, not `hidden`: a squashed or bulging sheet must never make the stage scrollable.
            "pointer-events-none inset-0 z-50 overflow-clip",
            scoped ? "absolute" : "fixed",
            scheme,
          )}
        >
          {children}
        </div>
      </PortalContext>
    </DialogPrimitive.Portal>
  )
}

export interface DrawerOverlayProps {
  className?: string
}

/** Dims the page behind a modal drawer; its opacity follows how far the sheet is open. */
function Overlay({ className }: DrawerOverlayProps) {
  const { modal, open, overlay } = useDrawer("Overlay")
  if (!modal) return null
  return (
    <motion.div
      aria-hidden
      data-slot="drawer-overlay"
      data-state={open ? "open" : "closed"}
      className={cn(
        "absolute inset-0 bg-black/40 dark:bg-black/60",
        open ? "pointer-events-auto" : "pointer-events-none",
        className,
      )}
      style={{ opacity: overlay }}
    />
  )
}

/* -------------------------------------------------------------------------------------------------
 * Content
 * -----------------------------------------------------------------------------------------------*/

export interface DrawerContentProps extends Omit<
  ComponentProps<typeof DialogPrimitive.Content>,
  "asChild" | "forceMount"
> {
  /** The sheet element. */
  ref?: Ref<HTMLDivElement>
}

/**
 * The sheet. Rendered in a `Drawer.Portal` with a `Drawer.Overlay` unless you place it inside
 * your own `Drawer.Portal`.
 */
function Content(props: DrawerContentProps) {
  const portal = useContext(PortalContext)
  if (portal) return <Sheet {...props} />
  return (
    <Portal>
      <Overlay />
      <Sheet {...props} />
    </Portal>
  )
}

function Sheet({
  ref,
  className,
  style,
  children,
  onOpenAutoFocus,
  onCloseAutoFocus,
  onEscapeKeyDown,
  onPointerDownOutside,
  onInteractOutside,
  ...props
}: DrawerContentProps) {
  const ctx = useDrawer("Content")
  const { geometry: g, direction, motionKit: m, open, modal, dismissible, held, pushed } = ctx
  const corners = cornersOf(direction)
  const origin = originOf(direction)
  const ready = g !== null

  const box: CSSProperties = g
    ? g.axis === "y"
      ? {
          left: 0,
          right: 0,
          marginInline: "auto",
          width: g.cross,
          height: g.length,
          [direction]: 0,
        }
      : { top: 0, bottom: 0, width: g.length, [direction]: 0 }
    : { visibility: "hidden" }

  useScrollLock(open && modal)
  useEffect(() => {
    const content = ctx.contentRef.current
    if (!open || !modal || !content) return
    return hideOthers(content)
  }, [open, modal, ctx.contentRef])

  const sink = m.reduced ? 0 : HOLD_SINK
  const scale = (pushed ? 1 - STACK_SCALE : 1) * (held ? 1 - sink : 1)
  const sign = g?.sign ?? 1
  const push = pushed && !m.reduced ? -sign * STACK_OFFSET : 0

  return (
    <DialogPrimitive.Content
      {...slotted}
      forceMount
      aria-modal={(open && modal) || undefined}
      onOpenAutoFocus={(event) => {
        // The inner focus scope moves focus; Root returns it when closing starts.
        event.preventDefault()
      }}
      onCloseAutoFocus={(event) => {
        onCloseAutoFocus?.(event)
        event.preventDefault()
      }}
      onEscapeKeyDown={(event) => {
        onEscapeKeyDown?.(event)
        if (!dismissible) event.preventDefault()
      }}
      onPointerDownOutside={(event) => {
        onPointerDownOutside?.(event)
        if (!dismissible) event.preventDefault()
      }}
      onInteractOutside={(event) => {
        onInteractOutside?.(event)
        if (!dismissible) event.preventDefault()
      }}
      {...props}
    >
      <FocusScope
        {...slotted}
        trapped={open && modal}
        loop
        onMountAutoFocus={(event) => {
          // The sheet itself takes focus, so its title is read first; the app may opt out.
          onOpenAutoFocus?.(event)
          const prevented = event.defaultPrevented
          event.preventDefault()
          if (!prevented) ctx.contentRef.current?.focus({ preventScroll: true })
        }}
        onUnmountAutoFocus={(event) => {
          event.preventDefault()
        }}
      >
        <motion.div
          ref={composeRefs(ref, ctx.contentRef)}
          tabIndex={-1}
          data-slot="drawer-content"
          data-direction={direction}
          data-state={open ? "open" : "closed"}
          data-snap={ctx.rest >= 0 ? String(ctx.snapPoints[ctx.rest]) : undefined}
          data-held={held || undefined}
          data-pushed={pushed || undefined}
          className={cn(
            "absolute flex outline-none",
            open && ready ? "pointer-events-auto" : "pointer-events-none",
          )}
          style={{ ...box, x: ctx.travel.x, y: ctx.travel.y, opacity: ctx.opacity }}
        >
          <motion.div
            className="relative flex min-h-0 min-w-0 flex-1"
            style={origin}
            animate={{ scale, x: g?.axis === "x" ? push : 0, y: g?.axis === "y" ? push : 0 }}
            transition={held ? m.springSmall : m.spring}
          >
            {/* The sheet's shape: the only layer the squash deforms. */}
            <motion.div
              aria-hidden
              data-slot="drawer-surface"
              className="absolute bg-background [--drawer-highlight:rgb(255_255_255/0.7)] [--drawer-shadow:color-mix(in_oklch,var(--foreground)_35%,transparent)] dark:[--drawer-highlight:rgb(255_255_255/0.06)] dark:[--drawer-shadow:rgb(0_0_0/0.6)]"
              style={{
                ...bleedOf(direction),
                ...corners,
                boxShadow: shadowOf(direction),
                originX: 0.5,
                originY: 0.5,
                ...(g?.axis === "x" ? { scaleY: ctx.bulge } : { scaleX: ctx.bulge }),
              }}
            />
            <div
              className={cn(
                "relative flex min-h-0 min-w-0 flex-1 flex-col overflow-clip text-foreground",
                className,
              )}
              style={{ ...corners, ...style }}
            >
              {children}
              {/* A drawer behind an open child dims one step. */}
              <motion.div
                aria-hidden
                className="pointer-events-none absolute inset-0 bg-black/10 dark:bg-black/40"
                style={corners}
                initial={false}
                animate={{ opacity: pushed ? 1 : 0 }}
                transition={m.tween}
              />
            </div>
          </motion.div>
        </motion.div>
      </FocusScope>
    </DialogPrimitive.Content>
  )
}

/* -------------------------------------------------------------------------------------------------
 * Drag surfaces: handle and header
 * -----------------------------------------------------------------------------------------------*/

interface DragHandlers<E extends Element> {
  onPointerDown?: (event: ReactPointerEvent<E>) => void
  onPointerUp?: (event: ReactPointerEvent<E>) => void
  onPointerLeave?: (event: ReactPointerEvent<E>) => void
  onPointerCancel?: (event: ReactPointerEvent<E>) => void
  onKeyDown?: (event: KeyboardEvent<E>) => void
  onKeyUp?: (event: KeyboardEvent<E>) => void
  onBlur?: (event: FocusEvent<E>) => void
}

const INNER_CONTROLS = "button, a, input, select, textarea, [role=button], [role=slider]"

/** Pan and press handlers shared by the handle and the header; the customer's still fire. */
function useDragSurface<E extends HTMLElement>(handlers: DragHandlers<E>) {
  const ctx = useDrawer("Handle")
  const panned = useRef(false)
  // A press on a control inside the header (the close button) is that control's, not a grab.
  const grabbed = useRef(false)
  const letGo = () => {
    if (!grabbed.current || panned.current) return
    grabbed.current = false
    ctx.press(false)
    ctx.release(null)
  }
  const press = usePress<E>({
    disabled: !ctx.draggable,
    keys: [],
    ...handlers,
    onPointerDown: (event) => {
      handlers.onPointerDown?.(event)
      panned.current = false
      grabbed.current = false
      const control = (event.target as Element).closest(INNER_CONTROLS)
      if (!ctx.draggable || event.button !== 0 || (control && control !== event.currentTarget)) {
        return
      }
      grabbed.current = true
      ctx.grab()
      ctx.press(true)
    },
    onPointerUp: (event) => {
      handlers.onPointerUp?.(event)
      letGo()
    },
    onPointerCancel: (event) => {
      handlers.onPointerCancel?.(event)
      letGo()
    },
  })
  return {
    ...press.handlers,
    // Leaving the handle mid-drag is part of the drag: Motion's pan keeps listening.
    onPointerLeave: (event: ReactPointerEvent<E>) => {
      handlers.onPointerLeave?.(event)
    },
    onPanStart: () => {
      if (grabbed.current) panned.current = true
    },
    onPan: (_event: PointerEvent, info: PanInfo) => {
      if (panned.current) ctx.drag(info)
    },
    onPanEnd: (_event: PointerEvent, info: PanInfo) => {
      if (!panned.current) return
      grabbed.current = false
      panned.current = false
      ctx.release(info)
    },
  }
}

export interface DrawerHandleProps extends Omit<
  ComponentProps<"div">,
  "onDrag" | "onDragStart" | "onDragEnd" | "onAnimationStart"
> {
  /** Accessible name of the handle. */
  "aria-label"?: string
}

/** Keys that move the free edge toward open (+1) or closed (-1), per attached edge. */
const KEYS: Record<DrawerDirection, Record<string, 1 | -1>> = {
  bottom: { ArrowUp: 1, ArrowDown: -1 },
  top: { ArrowDown: 1, ArrowUp: -1 },
  right: { ArrowLeft: 1, ArrowRight: -1 },
  left: { ArrowRight: 1, ArrowLeft: -1 },
}

/**
 * The grip: a pill that stretches with the pull. Focusable, a slider over the snap points.
 */
function Handle({
  ref,
  className,
  "aria-label": label = "Resize sheet",
  onPointerDown,
  onPointerUp,
  onPointerLeave,
  onPointerCancel,
  onKeyDown,
  onKeyUp,
  onBlur,
  ...props
}: DrawerHandleProps) {
  const ctx = useDrawer("Handle")
  const surface = useDragSurface<HTMLDivElement>({
    onPointerDown,
    onPointerUp,
    onPointerLeave,
    onPointerCancel,
    onKeyUp,
    onBlur,
  })
  if (!ctx.draggable) return null
  const { direction, snapLabels, snapPoints, dismissible } = ctx
  const axis = direction === "bottom" || direction === "top" ? "y" : "x"
  const current = ctx.target

  const place: Record<DrawerDirection, string> = {
    bottom: "top-0 left-1/2 -translate-x-1/2 h-6 w-11",
    top: "bottom-0 left-1/2 -translate-x-1/2 h-6 w-11",
    right: "left-0 top-1/2 -translate-y-1/2 h-11 w-6",
    left: "right-0 top-1/2 -translate-y-1/2 h-11 w-6",
  }

  return (
    <motion.div
      ref={ref}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-orientation={axis === "y" ? "vertical" : "horizontal"}
      aria-valuemin={1}
      aria-valuemax={snapPoints.length}
      aria-valuenow={current + 1}
      aria-valuetext={snapLabels[current]}
      data-slot="drawer-handle"
      className={cn(
        "group absolute z-10 flex cursor-grab touch-none items-center justify-center rounded-[12px] outline-none select-none active:cursor-grabbing",
        "focus-visible:ring-[3px] focus-visible:ring-ring/50",
        place[direction],
        className,
      )}
      // Behind an open child drawer the grip fades: only the front sheet's handle is in reach.
      initial={false}
      animate={{ opacity: ctx.pushed ? 0 : 1 }}
      transition={ctx.motionKit.tween}
      {...surface}
      onKeyDown={(event: KeyboardEvent<HTMLDivElement>) => {
        onKeyDown?.(event)
        if (event.defaultPrevented) return
        const step = KEYS[direction][event.key]
        let next: number | null = null
        if (step !== undefined) next = current + step
        if (event.key === "Home") next = 0
        if (event.key === "End") next = snapPoints.length - 1
        if (next === null) return
        event.preventDefault()
        if (next < 0) {
          if (dismissible) ctx.requestClose()
          return
        }
        ctx.setSnap(Math.min(next, snapPoints.length - 1))
      }}
      {...props}
    >
      <motion.span
        aria-hidden
        data-slot="drawer-handle-pill"
        className={cn(
          "block rounded-full bg-muted-foreground/60 transition-colors group-hover:bg-muted-foreground/80 group-active:bg-muted-foreground",
          axis === "y" ? "h-[5px] w-10" : "h-10 w-[5px]",
        )}
        style={{
          transitionDuration: `${String(ctx.motionKit.seconds(durations.micro))}s`,
          ...(axis === "y"
            ? { scaleX: ctx.handle.length, scaleY: ctx.handle.thickness }
            : { scaleX: ctx.handle.thickness, scaleY: ctx.handle.length }),
        }}
      />
    </motion.div>
  )
}

export type DrawerHeaderProps = Omit<
  ComponentProps<"div">,
  "onDrag" | "onDragStart" | "onDragEnd" | "onAnimationStart"
>

/** Title, description and actions. The whole header is a drag area. */
function Header({
  className,
  onPointerDown,
  onPointerUp,
  onPointerLeave,
  onPointerCancel,
  onKeyDown,
  onKeyUp,
  onBlur,
  ...props
}: DrawerHeaderProps) {
  const ctx = useDrawer("Header")
  const surface = useDragSurface<HTMLDivElement>({
    onPointerDown,
    onPointerUp,
    onPointerLeave,
    onPointerCancel,
    onKeyDown,
    onKeyUp,
    onBlur,
  })
  const side = ctx.direction === "left" || ctx.direction === "right"
  return (
    <motion.div
      data-slot="drawer-header"
      className={cn(
        "flex shrink-0 items-start gap-3 px-6 pb-4",
        side ? "pt-6" : ctx.direction === "bottom" ? "pt-7" : "pt-5",
        ctx.draggable && "cursor-grab touch-none select-none active:cursor-grabbing",
        className,
      )}
      {...surface}
      {...props}
    />
  )
}

/* -------------------------------------------------------------------------------------------------
 * Text, body, footer, close
 * -----------------------------------------------------------------------------------------------*/

export type DrawerTitleProps = ComponentProps<typeof DialogPrimitive.Title>

function Title({ className, ...props }: DrawerTitleProps) {
  return (
    <DialogPrimitive.Title
      data-slot="drawer-title"
      className={cn("truncate text-base leading-6 font-semibold text-foreground", className)}
      {...props}
    />
  )
}

export type DrawerDescriptionProps = ComponentProps<typeof DialogPrimitive.Description>

function Description({ className, ...props }: DrawerDescriptionProps) {
  return (
    <DialogPrimitive.Description
      data-slot="drawer-description"
      className={cn("text-sm text-muted-foreground", className)}
      {...props}
    />
  )
}

export type DrawerBodyProps = ComponentProps<"div">

/**
 * The scroll container. Its children cascade in once the sheet reaches its snap point; a direct
 * child with `data-snap="0.9"` appears only while the sheet rests at that snap point.
 */
function Body({ className, children, ...props }: DrawerBodyProps) {
  const { motionKit: m, arrived, rest, snapPoints } = useDrawer("Body")
  const items = Children.toArray(children)
  const snapOf = (child: ReactNode) =>
    isValidElement<{ "data-snap"?: string | number }>(child) &&
    child.props["data-snap"] !== undefined
      ? snapPoints.findIndex((p) => String(p) === String(child.props["data-snap"]))
      : -1
  const parts = items.map((child, i) => {
    const snapAt = snapOf(child)
    // Cascade order counts only the parts that are always there.
    const index = items.slice(0, i).filter((c) => snapOf(c) < 0).length
    const key = isValidElement(child) && child.key !== null ? child.key : String(i)
    if (snapAt >= 0) {
      const shown = rest >= snapAt
      return (
        <AnimatePresence key={key} initial={false}>
          {shown ? <SnapPart key="part">{child}</SnapPart> : null}
        </AnimatePresence>
      )
    }
    const c = cascade(m, index, { after: 0 })
    return (
      <motion.div
        key={key}
        initial={c.initial}
        animate={arrived ? c.animate : c.initial}
        transition={c.transition}
      >
        {child}
      </motion.div>
    )
  })
  return (
    <div
      data-slot="drawer-body"
      className={cn(
        "flex min-h-0 flex-1 flex-col gap-4 overflow-x-hidden overflow-y-auto overscroll-contain px-6 pt-1 pb-6",
        className,
      )}
      {...props}
    >
      {parts}
    </div>
  )
}

/** A part shown only at a higher snap point: it rises in after the sheet rests there. */
function SnapPart({ children }: { children: ReactNode }) {
  const { motionKit: m } = useDrawer("Body")
  const c = cascade(m, 0, { after: 0 })
  return (
    <motion.div initial={c.initial} animate={c.animate} exit={c.exit} transition={c.transition}>
      {children}
    </motion.div>
  )
}

export type DrawerFooterProps = Omit<
  ComponentProps<"div">,
  "onDrag" | "onDragStart" | "onDragEnd" | "onAnimationStart"
>

/** Actions. On a bottom sheet it stays on the screen edge at every snap point. */
function Footer({ className, ...props }: DrawerFooterProps) {
  const { footerShift } = useDrawer("Footer")
  return (
    <motion.div
      data-slot="drawer-footer"
      className={cn(
        "relative z-[1] mt-auto flex shrink-0 flex-col-reverse gap-2 border-t bg-background px-6 py-4 sm:flex-row sm:justify-end",
        className,
      )}
      style={{ y: footerShift }}
      {...props}
    />
  )
}

export type DrawerCloseProps = ComponentProps<typeof DialogPrimitive.Close>

function CloseIcon() {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      className="size-4"
    >
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  )
}

/** Closes the drawer. Without children: a 32 px icon button. Hidden when not dismissible. */
function Close({ className, children, asChild, style, ...props }: DrawerCloseProps) {
  const { dismissible, motionKit } = useDrawer("Close")
  if (!dismissible) return null
  if (asChild)
    return (
      <DialogPrimitive.Close {...slotted} {...props}>
        {children}
      </DialogPrimitive.Close>
    )
  return (
    <DialogPrimitive.Close
      data-slot="drawer-close"
      aria-label={children ? undefined : "Close"}
      className={cn(
        "-mt-1 -mr-2 ml-auto inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-[8px] text-muted-foreground transition-colors outline-none hover:bg-accent hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50",
        className,
      )}
      style={{ transitionDuration: `${String(motionKit.seconds(durations.micro))}s`, ...style }}
      {...props}
    >
      {children ?? <CloseIcon />}
    </DialogPrimitive.Close>
  )
}

/**
 * Side and bottom sheets that follow the finger, spring to the nearest snap point and squash
 * against it when thrown past; the handle is a pill that stretches with the pull and the content
 * cascades in once the sheet arrives. Built on Radix Dialog.
 *
 * ```tsx
 * <Drawer.Root preset="bottom">
 *   <Drawer.Trigger>Filters</Drawer.Trigger>
 *   <Drawer.Content>
 *     <Drawer.Handle />
 *     <Drawer.Header>
 *       <Drawer.Title>Filters</Drawer.Title>
 *       <Drawer.Close />
 *     </Drawer.Header>
 *     <Drawer.Body>…</Drawer.Body>
 *     <Drawer.Footer>…</Drawer.Footer>
 *   </Drawer.Content>
 * </Drawer.Root>
 * ```
 */
export const Drawer = {
  Root,
  Trigger,
  Portal,
  Overlay,
  Content,
  Handle,
  Header,
  Title,
  Description,
  Body,
  Footer,
  Close,
}

export {
  Body as DrawerBody,
  Close as DrawerClose,
  Content as DrawerContent,
  Description as DrawerDescription,
  Footer as DrawerFooter,
  Handle as DrawerHandle,
  Header as DrawerHeader,
  Overlay as DrawerOverlay,
  Portal as DrawerPortal,
  Root as DrawerRoot,
  Title as DrawerTitle,
  Trigger as DrawerTrigger,
}
