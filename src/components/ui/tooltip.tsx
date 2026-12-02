"use client"

import * as TooltipPrimitive from "@radix-ui/react-tooltip"
import {
  animate,
  motion,
  type MotionValue,
  type Transition,
  useMotionValue,
  useTransform,
} from "motion/react"
import {
  type ComponentProps,
  createContext,
  type ReactNode,
  type Ref,
  type RefObject,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react"
import { createPortal } from "react-dom"

import { composeRefs } from "@/lib/compose-refs"
import { morphTransition } from "@/lib/morph"
import { durations, instant, type MotionTokens, type Temperament } from "@/lib/motion"
import { useMotionKit, useMotionKitSettings } from "@/lib/motion-kit"
import { usePill } from "@/lib/pill"
import { cn } from "@/lib/utils"

/*
 * Tooltip: pinched out of the trigger's edge (docs/plan/specs/tooltip.md).
 *
 * Radix owns the behaviour: timing (delay, skip delay), Escape, pointer-down and
 * hoverable-content dismissal, positioning with collisions, `role="tooltip"` and
 * `aria-describedby`. Its content element is laid out at the tooltip's final box but drawn
 * transparent: it is the measured target and the hoverable area. What people see is drawn
 * by a stage (one per tooltip, or one per `Tooltip.Group`): a 6 px ball at the arrow point
 * (charge), whose edges are thrown apart into the capsule (action, `usePill` on both axes
 * with the morph's no-bounce spring), on an offset layer that overshoots away from the
 * trigger and settles (settle). The label never scales: it sits at its final place and the
 * capsule uncovers it. Inside a group the same stage travels to the next trigger as a pill.
 */

/** Diameter of the ball (the pinch and the arrow): the smallest ball of the shape language. */
const BALL = 6

/** Corner radius per look: a real half height for the capsules, a tile for the rich card. */
const RADIUS = { sm: 12, md: 14, rich: 10 } as const

/** With `align="start" | "end"` the arrow point sits this far from the trigger's corner (spec). */
const ALIGN_INSET = 12

/*
 * Long-press on touch (Radix Tooltip ignores touch pointers): 500 ms is the platform's
 * long-press time; a finger that moves more than 8 px is scrolling, not pressing.
 */
const LONG_PRESS_MS = 500
const LONG_PRESS_SLOP = 8

/*
 * Inside a group, how long a closed tooltip waits before it contracts: a pointer sweeping a
 * toolbar crosses the 4 px gap between two buttons in one or two frames, and the next
 * trigger's open (Radix skip delay) then finds the capsule still whole and makes it travel.
 */
const HANDOFF_MS = 80

/** Leaving: the capsule contracts into the ball in the first 40% of the duration (spec). */
const CLOSE_SHARE = 0.4

/*
 * The label rides at the capsule's centre and shows only while the capsule is wider and
 * taller than its text: it fades over the last padding's worth of width (12 px, 8 px at `sm`)
 * and height (8 px), so a glyph is never seen cut by an edge that is still growing.
 */
const LABEL_ROOM = { sm: { x: 8, y: 6 }, md: { x: 12, y: 8 }, rich: { x: 12, y: 8 } } as const

/*
 * Travel: the label that leaves fades in half the micro time, the one that arrives starts
 * when it is gone, so two labels never overlap at the capsule's centre.
 */
const HANDOVER = 0.5

type Side = "top" | "right" | "bottom" | "left"
type Variant = "simple" | "rich"
type Size = "sm" | "md"

/** Box classes shared by the measured (transparent) content and the drawn label. */
function boxClasses(variant: Variant, size: Size) {
  if (variant === "rich") return "flex max-w-64 flex-col gap-0.5 px-3 py-2 text-xs text-left"
  return size === "sm"
    ? "flex h-6 max-w-60 items-center px-2 text-[11px] font-medium leading-none whitespace-nowrap"
    : "flex h-7 max-w-60 items-center px-3 text-xs font-medium leading-none whitespace-nowrap"
}

function radiusOf(variant: Variant, size: Size) {
  return variant === "rich" ? RADIUS.rich : RADIUS[size]
}

function isEmpty(children: ReactNode): boolean {
  if (children === null || children === undefined || typeof children === "boolean") return true
  if (typeof children === "string") return children.trim() === ""
  if (Array.isArray(children)) return children.every((child: ReactNode) => isEmpty(child))
  return false
}

const isDev = process.env.NODE_ENV !== "production"

/* ------------------------------------------------------------------------------------------ */
/* Stage store: who is shown right now (one per tooltip, or one per group).                    */

interface Snapshot {
  key: string
  node: HTMLElement
  trigger: HTMLElement | null
  children: ReactNode
  variant: Variant
  size: Size
  arrow: boolean
  className?: string
  temperament?: Temperament
}

interface StageStore {
  get: () => Snapshot | null
  subscribe: (listener: () => void) => () => void
  show: (snapshot: Snapshot) => void
  hide: (key: string) => void
}

function createStageStore(): StageStore {
  let active: Snapshot | null = null
  const listeners = new Set<() => void>()
  const emit = () => {
    for (const listener of listeners) listener()
  }
  return {
    get: () => active,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    show: (snapshot) => {
      active = snapshot
      emit()
    },
    hide: (key) => {
      if (active?.key !== key) return
      active = null
      emit()
    },
  }
}

const getServerSnapshot = () => null

/* ------------------------------------------------------------------------------------------ */
/* Contexts                                                                                     */

interface ProviderContextValue {
  temperament?: Temperament
}

const ProviderContext = createContext<ProviderContextValue | null>(null)

interface GroupContextValue {
  store: StageStore
}

const GroupContext = createContext<GroupContextValue | null>(null)

interface RootContextValue {
  key: string
  store: StageStore
  trigger: RefObject<HTMLElement | null>
  temperament?: Temperament
  setOpen: (open: boolean) => void
  setTrigger: (node: HTMLElement | null) => void
  setEmpty: (empty: boolean) => void
}

const RootContext = createContext<RootContextValue | null>(null)

function useRootContext(part: string) {
  const context = useContext(RootContext)
  if (!context) throw new Error(`<${part}> must be inside <Tooltip>.`)
  return context
}

/* ------------------------------------------------------------------------------------------ */
/* Provider                                                                                     */

export interface TooltipProviderProps extends ComponentProps<typeof TooltipPrimitive.Provider> {
  /** Motion intensity of every tooltip inside: calm, lively or playful. A tooltip's own prop wins. */
  temperament?: Temperament
}

/** Wrap the app once (as in shadcn): shared delay and skip delay, so a sweep opens at once. */
export function TooltipProvider({
  delayDuration = 300,
  skipDelayDuration = 300,
  temperament,
  ...props
}: TooltipProviderProps) {
  const value = useMemo(() => ({ temperament }), [temperament])
  return (
    <ProviderContext value={value}>
      <TooltipPrimitive.Provider
        delayDuration={delayDuration}
        skipDelayDuration={skipDelayDuration}
        {...props}
      />
    </ProviderContext>
  )
}

/* ------------------------------------------------------------------------------------------ */
/* Root                                                                                         */

export interface TooltipProps {
  /** Controlled open state. */
  open?: boolean
  /** Initial open state when uncontrolled. */
  defaultOpen?: boolean
  /** Called on every change, controlled or not. */
  onOpenChange?: (open: boolean) => void
  /** Hover time before opening, in ms. Defaults to the provider's (300). */
  delayDuration?: number
  /** Close as soon as the pointer leaves the trigger (the tooltip is then not hoverable). */
  disableHoverableContent?: boolean
  /** Never opens. */
  disabled?: boolean
  /** Motion intensity (how much it moves): calm, lively or playful. Wins over the providers. */
  temperament?: Temperament
  children?: ReactNode
}

/** One tooltip: a `Tooltip.Trigger` and its `Tooltip.Content`. */
export function TooltipRoot({
  open: openProp,
  defaultOpen = false,
  onOpenChange,
  delayDuration,
  disableHoverableContent,
  disabled = false,
  temperament,
  children,
}: TooltipProps) {
  const provider = useContext(ProviderContext)
  const group = useContext(GroupContext)
  const key = useId()
  const [inner, setInner] = useState(defaultOpen)
  const [empty, setEmpty] = useState(false)
  const [ownStore] = useState(createStageStore)
  const trigger = useRef<HTMLElement | null>(null)
  const open = openProp ?? inner
  const controlled = openProp !== undefined
  const store = group?.store ?? ownStore
  const resolved = temperament ?? provider?.temperament

  const setOpen = useCallback(
    (next: boolean) => {
      if (next && disabled) return
      if (!controlled) setInner(next)
      onOpenChange?.(next)
    },
    [controlled, disabled, onOpenChange],
  )

  const setTrigger = useCallback((node: HTMLElement | null) => {
    trigger.current = node
  }, [])

  const context = useMemo(
    () => ({ key, store, trigger, temperament: resolved, setOpen, setTrigger, setEmpty }),
    [key, store, resolved, setOpen, setTrigger],
  )

  const tree = (
    <RootContext value={context}>
      <TooltipPrimitive.Root
        open={open && !disabled && !empty}
        onOpenChange={setOpen}
        delayDuration={delayDuration}
        disableHoverableContent={disableHoverableContent}
      >
        {children}
      </TooltipPrimitive.Root>
      {group ? null : <TooltipStage store={ownStore} temperament={resolved} grouped={false} />}
    </RootContext>
  )
  // Works without a provider too: a tooltip on its own brings Radix's.
  return provider ? tree : <TooltipPrimitive.Provider>{tree}</TooltipPrimitive.Provider>
}

/* ------------------------------------------------------------------------------------------ */
/* Trigger                                                                                      */

export interface TooltipTriggerProps extends ComponentProps<typeof TooltipPrimitive.Trigger> {
  /** Render the child (an icon button, a link) as the trigger. Default `true`. */
  asChild?: boolean
}

/**
 * The element the tooltip describes. Hover and keyboard focus open it (Radix); on touch a
 * long-press (500 ms, cancelled by a move of more than 8 px) opens it until the next tap,
 * while a normal tap still activates the trigger. Your handlers are composed, never replaced.
 */
export function TooltipTrigger({
  asChild = true,
  ref,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onPointerCancel,
  onPointerLeave,
  onClickCapture,
  onContextMenu,
  className,
  ...props
}: TooltipTriggerProps) {
  const root = useRootContext("Tooltip.Trigger")
  const press = useRef<{ x: number; y: number; timer: number } | null>(null)
  const pinned = useRef(false)
  const unpin = useRef<(() => void) | null>(null)

  const cancelPress = () => {
    if (press.current) window.clearTimeout(press.current.timer)
    press.current = null
  }

  useEffect(
    () => () => {
      if (press.current) window.clearTimeout(press.current.timer)
      unpin.current?.()
    },
    [],
  )

  useEffect(() => {
    if (!isDev) return
    const element = root.trigger.current
    if (!element) return
    const named =
      element.getAttribute("aria-label") ??
      element.getAttribute("aria-labelledby") ??
      element.getAttribute("title") ??
      element.textContent.trim()
    if (!named)
      console.warn(
        "Tooltip.Trigger: the trigger has no accessible name. A tooltip describes, it does not name: give icon buttons an aria-label.",
      )
  }, [root.trigger])

  const composedRef = useMemo(
    () => composeRefs<HTMLButtonElement>(ref, root.setTrigger),
    [ref, root.setTrigger],
  )

  return (
    <TooltipPrimitive.Trigger
      {...{ asChild }}
      ref={composedRef}
      data-slot="tooltip-trigger"
      // No iOS callout over the tooltip a long-press opens.
      className={cn("[-webkit-touch-callout:none]", className)}
      {...props}
      onPointerDown={(event) => {
        onPointerDown?.(event)
        // A new press: a long-press that ended without a click no longer swallows this one.
        pinned.current = false
        if (event.pointerType !== "touch" || event.defaultPrevented) return
        cancelPress()
        const timer = window.setTimeout(() => {
          press.current = null
          unpin.current?.()
          pinned.current = true
          root.setOpen(true)
          // Kept until the next tap anywhere (this trigger included).
          const close = () => {
            unpin.current = null
            // Already closed (Escape, scroll): no second onOpenChange(false).
            if (root.trigger.current?.dataset.state !== "closed") root.setOpen(false)
          }
          document.addEventListener("pointerdown", close, { once: true, capture: true })
          unpin.current = () => {
            document.removeEventListener("pointerdown", close, { capture: true })
          }
        }, LONG_PRESS_MS)
        press.current = { x: event.clientX, y: event.clientY, timer }
      }}
      onPointerMove={(event) => {
        onPointerMove?.(event)
        const start = press.current
        if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > LONG_PRESS_SLOP)
          cancelPress()
      }}
      onPointerUp={(event) => {
        onPointerUp?.(event)
        cancelPress()
      }}
      onPointerCancel={(event) => {
        onPointerCancel?.(event)
        cancelPress()
      }}
      onPointerLeave={(event) => {
        onPointerLeave?.(event)
        // A lifted finger leaves the trigger: not a hover ending, the long-press tooltip stays
        // (Radix would close it with `disableHoverableContent`).
        if (event.pointerType === "touch") event.preventDefault()
      }}
      onContextMenu={(event) => {
        onContextMenu?.(event)
        // The platform's long-press menu would cover the tooltip the press just opened.
        if (pinned.current || press.current) event.preventDefault()
      }}
      onClickCapture={(event) => {
        onClickCapture?.(event)
        // The click that ends a long-press is not an activation.
        if (!pinned.current) return
        pinned.current = false
        event.preventDefault()
        event.stopPropagation()
      }}
    />
  )
}

/* ------------------------------------------------------------------------------------------ */
/* Content                                                                                      */

export interface TooltipContentProps extends Omit<
  ComponentProps<typeof TooltipPrimitive.Content>,
  "asChild"
> {
  /** Side of the trigger the tooltip opens on. Flips when there is no room. */
  side?: Side
  /** Gap to the trigger in px, where the settle lands. */
  sideOffset?: number
  /** Show the ball as the arrow. Without it the ball still pinches out and is absorbed. */
  arrow?: boolean
  /** A capsule with one label, or a title and one line on a 10 px tile. */
  variant?: Variant
  /** Height, radius and padding: `sm` (24 px, dense tables) or `md` (28 px). */
  size?: Size
  /** Render the content even when closed (screenshots, docs). */
  forceMount?: true
  /** The tooltip's box: the positioned, hoverable Radix content element. */
  ref?: Ref<HTMLDivElement>
}

/**
 * What the tooltip says. Rendered in a portal, positioned by Radix 6 px off the trigger, and
 * drawn by the stage as a capsule pinched out of a ball at the arrow point.
 */
export function TooltipContent({
  side = "top",
  sideOffset = 6,
  align = "center",
  collisionPadding = 8,
  arrow = true,
  variant = "simple",
  size = "md",
  forceMount,
  className,
  children,
  ref,
  ...props
}: TooltipContentProps) {
  const root = useRootContext("Tooltip.Content")
  const { portalContainer } = useMotionKitSettings()
  const [node, setNode] = useState<HTMLDivElement | null>(null)
  const empty = isEmpty(children)
  const { setEmpty, store, key, trigger, temperament } = root

  useLayoutEffect(() => {
    setEmpty(empty)
    if (empty && isDev) console.warn("Tooltip.Content: empty content, the tooltip will not open.")
  }, [empty, setEmpty])

  // Every render: the stage draws the latest label and look.
  useLayoutEffect(() => {
    if (!node) return
    store.show({
      key,
      node,
      trigger: trigger.current,
      children,
      variant,
      size,
      arrow,
      className,
      temperament,
    })
  })
  useLayoutEffect(() => {
    if (!node) return
    return () => {
      store.hide(key)
    }
  }, [node, store, key])

  const composedRef = useMemo(() => composeRefs<HTMLDivElement>(ref, setNode), [ref])

  if (empty) return null
  return (
    <TooltipPrimitive.Portal container={portalContainer ?? undefined} forceMount={forceMount}>
      <TooltipPrimitive.Content
        ref={composedRef}
        data-slot="tooltip-content"
        side={side}
        sideOffset={sideOffset}
        align={align}
        collisionPadding={collisionPadding}
        forceMount={forceMount}
        // Transparent: the measured box and the hoverable area. The stage draws it.
        className={cn(boxClasses(variant, size), "z-50 opacity-0", className)}
        {...props}
      >
        {variant === "simple" ? <span className="truncate">{children}</span> : children}
      </TooltipPrimitive.Content>
    </TooltipPrimitive.Portal>
  )
}

/** First line of `variant="rich"`. */
export function TooltipTitle({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="tooltip-title"
      className={cn("text-xs leading-4 font-semibold", className)}
      {...props}
    />
  )
}

/** Second line of `variant="rich"`, at 80% of the label colour (AA in both themes). */
export function TooltipDescription({ className, ...props }: ComponentProps<"p">) {
  return (
    <p
      data-slot="tooltip-description"
      className={cn("text-xs leading-4 text-background/80", className)}
      {...props}
    />
  )
}

/* ------------------------------------------------------------------------------------------ */
/* Group                                                                                        */

export interface TooltipGroupProps extends ComponentProps<"div"> {
  /** Axis of the toolbar or rail the tooltip travels along. */
  orientation?: "horizontal" | "vertical"
  /** Motion intensity of the group's tooltip. */
  temperament?: Temperament
}

/**
 * Wraps a toolbar or a rail: its tooltips share one capsule, so moving to the next trigger
 * within the skip delay makes the tooltip travel as a pill instead of closing and reopening.
 */
export function TooltipGroup({
  orientation = "horizontal",
  temperament,
  className,
  ...props
}: TooltipGroupProps) {
  const provider = useContext(ProviderContext)
  const [store] = useState(createStageStore)
  const value = useMemo(() => ({ store }), [store])
  return (
    <GroupContext value={value}>
      <div
        data-slot="tooltip-group"
        data-orientation={orientation}
        className={cn(className)}
        {...props}
      />
      <TooltipStage store={store} temperament={temperament ?? provider?.temperament} grouped />
    </GroupContext>
  )
}

/* ------------------------------------------------------------------------------------------ */
/* Stage: draws the shown tooltip.                                                              */

interface Box {
  left: number
  top: number
  width: number
  height: number
}

interface Placement {
  box: Box
  /** The arrow point: the ball's centre, on the capsule's edge facing the trigger. */
  point: { x: number; y: number }
  /** Unit vector away from the trigger. */
  normal: { x: number; y: number }
  /** Distance the far edge travels from the trigger's edge: the gap plus the thickness. */
  reach: number
}

interface Edges {
  x0: number
  x1: number
  y0: number
  y1: number
}

function measure(snapshot: Snapshot): Placement | null {
  const { node, trigger, variant, size } = snapshot
  if (!node.isConnected) return null
  // Radix parks the content off screen until floating-ui has placed it.
  if (node.parentElement?.style.transform.includes("-200%")) return null
  const rect = node.getBoundingClientRect()
  if (rect.width === 0 || rect.height === 0) return null
  const side = (node.dataset.side ?? "top") as Side
  const align = node.dataset.align ?? "center"
  const anchor = (trigger ?? node).getBoundingClientRect()
  const radius = Math.min(radiusOf(variant, size), rect.height / 2, rect.width / 2)
  const vertical = side === "top" || side === "bottom"
  const [tStart, tEnd, bStart, bEnd] = vertical
    ? [anchor.left, anchor.right, rect.left, rect.right]
    : [anchor.top, anchor.bottom, rect.top, rect.bottom]
  const inset = Math.min(ALIGN_INSET, (tEnd - tStart) / 2)
  const wanted =
    align === "start" ? tStart + inset : align === "end" ? tEnd - inset : (tStart + tEnd) / 2
  // The ball meets the capsule on its straight edge, never on a rounded end.
  const along = Math.min(Math.max(wanted, bStart + radius), bEnd - radius)
  const edge = { top: rect.bottom, bottom: rect.top, left: rect.right, right: rect.left }[side]
  const gap = {
    top: anchor.top - rect.bottom,
    bottom: rect.top - anchor.bottom,
    left: anchor.left - rect.right,
    right: rect.left - anchor.right,
  }[side]
  return {
    box: { left: rect.left, top: rect.top, width: rect.width, height: rect.height },
    point: vertical ? { x: along, y: edge } : { x: edge, y: along },
    normal: {
      top: { x: 0, y: -1 },
      bottom: { x: 0, y: 1 },
      left: { x: -1, y: 0 },
      right: { x: 1, y: 0 },
    }[side],
    reach: Math.max(0, gap) + (vertical ? rect.height : rect.width),
  }
}

function full({ box }: Placement): Edges {
  return { x0: box.left, x1: box.left + box.width, y0: box.top, y1: box.top + box.height }
}

function pointEdges({ point }: Placement): Edges {
  const half = BALL / 2
  return { x0: point.x - half, x1: point.x + half, y0: point.y - half, y1: point.y + half }
}

const near = (a: number, b: number) => Math.abs(a - b) < 0.5

interface LabelEntry {
  key: string
  box: Box
  children: ReactNode
  variant: Variant
  size: Size
  /** How it arrived: in a pinch (shows as the capsule grows) or on travel (hands over). */
  arrival: "pinch" | "travel"
}

type Phase = "closed" | "open" | "closing"

interface Target {
  edges: Edges
  transition: Transition
}

function TooltipStage({
  store,
  temperament,
  grouped,
}: {
  store: StageStore
  temperament?: Temperament
  grouped: boolean
}) {
  const active = useSyncExternalStore(store.subscribe, store.get, getServerSnapshot)
  const m = useMotionKit(active?.temperament ?? temperament)
  const motionRef = useRef(m)
  const { portalContainer } = useMotionKitSettings()
  const [phase, setPhase] = useState<Phase>("closed")
  const phaseRef = useRef<Phase>("closed")
  const [target, setTarget] = useState<Target>({
    edges: { x0: 0, x1: 0, y0: 0, y1: 0 },
    transition: instant,
  })
  const [labels, setLabels] = useState<LabelEntry[]>([])
  const [look, setLook] = useState<Snapshot | null>(null)

  // The capsule's four edges: one stretching pill per axis.
  const xPill = usePill({
    start: target.edges.x0,
    end: target.edges.x1,
    motion: m,
    transition: target.transition,
  })
  const yPill = usePill({
    start: target.edges.y0,
    end: target.edges.y1,
    motion: m,
    transition: target.transition,
  })
  const { start: x0, end: x1 } = xPill
  const { start: y0, end: y1 } = yPill
  const ballX = useMotionValue(0)
  const ballY = useMotionValue(0)
  // Charge (the ball growing) and pop (shrinking away) scale the whole drawing at the point.
  const charge = useMotionValue(1)
  const originX = useMotionValue("0px")
  const originY = useMotionValue("0px")
  // Reduced motion: the finished drawing fades in and out.
  const fade = useMotionValue(1)
  // Settle: a spring from 0 to 1 whose overshoot past 1 carries the drawing away from the trigger.
  const settle = useMotionValue(1)
  const normal = useRef({ x: 0, y: -1, reach: 0 })
  const offsetX = useTransform(
    settle,
    (v) => Math.max(0, v - 1) * normal.current.reach * normal.current.x,
  )
  const offsetY = useTransform(
    settle,
    (v) => Math.max(0, v - 1) * normal.current.reach * normal.current.y,
  )

  /*
   * Repositions that are not a travel (scroll, collision flip, viewport resize) move this
   * frame at once: the shape inside (edges, ball, pinch) keeps animating untouched, and the
   * drawing never lags behind the Radix box it stands for.
   */
  const shiftX = useMotionValue(0)
  const shiftY = useMotionValue(0)
  const origin = useRef({ x: 0, y: 0 })
  const placement = useRef<Placement | null>(null)
  const shownKey = useRef<string | null>(null)
  const pending = useRef<"pinch" | "travel" | null>(null)
  const generation = useRef(0)
  const closeTimer = useRef(0)

  useLayoutEffect(() => {
    motionRef.current = m
  }, [m])

  const go = useCallback((next: Phase) => {
    phaseRef.current = next
    setPhase(next)
  }, [])

  const setOrigin = useCallback(
    (x: number, y: number) => {
      origin.current = { x, y }
      originX.jump(`${String(x)}px`)
      originY.jump(`${String(y)}px`)
    },
    [originX, originY],
  )

  // Folds the frame's shift back into the drawing, so targets can be set in page coordinates.
  const rebase = useCallback(() => {
    const dx = shiftX.get()
    const dy = shiftY.get()
    if (dx === 0 && dy === 0) return
    for (const value of [x0, x1, ballX]) value.jump(value.get() + dx)
    for (const value of [y0, y1, ballY]) value.jump(value.get() + dy)
    setOrigin(origin.current.x + dx, origin.current.y + dy)
    shiftX.jump(0)
    shiftY.jump(0)
  }, [x0, x1, y0, y1, ballX, ballY, shiftX, shiftY, setOrigin])

  const place = useCallback(
    (next: Placement, snapshot: Snapshot) => {
      const motionKit = motionRef.current
      const mode = pending.current
      pending.current = null
      const previous = placement.current
      const previousKey = shownKey.current
      placement.current = next
      shownKey.current = snapshot.key
      setLook(snapshot)
      setLabels((list) => {
        const existing = list.find((item) => item.key === snapshot.key)
        const entry: LabelEntry = {
          key: snapshot.key,
          box: next.box,
          children: snapshot.children,
          variant: snapshot.variant,
          size: snapshot.size,
          arrival: existing?.arrival ?? (mode === "travel" ? "travel" : "pinch"),
        }
        return [...list.filter((item) => item.key !== snapshot.key), entry]
      })
      const ball = { x: next.point.x - BALL / 2, y: next.point.y - BALL / 2 }
      if (mode === "pinch") {
        shiftX.jump(0)
        shiftY.jump(0)
        const point = pointEdges(next)
        x0.jump(point.x0)
        x1.jump(point.x1)
        y0.jump(point.y0)
        y1.jump(point.y1)
        ballX.jump(ball.x)
        ballY.jump(ball.y)
        setOrigin(next.point.x, next.point.y)
        normal.current = { ...next.normal, reach: next.reach }
        if (motionKit.reduced) {
          setTarget({ edges: full(next), transition: { ...instant } })
          charge.jump(1)
          settle.jump(1)
          fade.jump(0)
          animate(fade, 1, motionKit.fade)
        } else {
          // Charge: the ball appears; action after the charge's length; settle on the offset.
          const delay = motionKit.seconds(motionKit.values.anticipation)
          setTarget({ edges: full(next), transition: { ...morphTransition(motionKit), delay } })
          fade.jump(1)
          charge.jump(0)
          animate(charge, 1, motionKit.springSmall)
          settle.jump(0)
          animate(settle, 1, { ...motionKit.springSmall, delay })
        }
        go("open")
        return
      }
      if (mode === "travel") {
        rebase()
        const same = previous !== null && snapshot.key === previousKey
        setTarget({
          edges: full(next),
          transition: same ? morphTransition(motionKit) : { ...motionKit.spring },
        })
        animate(ballX, ball.x, motionKit.spring)
        animate(ballY, ball.y, motionKit.spring)
        if (charge.get() < 1) animate(charge, 1, motionKit.springSmall)
        if (fade.get() < 1) animate(fade, 1, motionKit.fade)
        go("open")
        return
      }
      if (!previous) return
      const { box } = previous
      // Same tooltip, same size, new place (scroll, flip, resize): the frame follows at once.
      if (near(box.width, next.box.width) && near(box.height, next.box.height)) {
        shiftX.jump(shiftX.get() + next.box.left - box.left)
        shiftY.jump(shiftY.get() + next.box.top - box.top)
        return
      }
      // New size (the label changed): snap, a spring here would chase a moving box.
      rebase()
      setTarget({ edges: full(next), transition: { ...instant } })
      ballX.jump(ball.x)
      ballY.jump(ball.y)
    },
    [x0, x1, y0, y1, ballX, ballY, charge, settle, fade, go, shiftX, shiftY, rebase, setOrigin],
  )

  const close = useCallback(() => {
    const motionKit = motionRef.current
    const at = placement.current
    const token = ++generation.current
    const finish = () => {
      if (generation.current !== token) return
      placement.current = null
      shownKey.current = null
      setLabels([])
      go("closed")
    }
    go("closing")
    rebase()
    if (!at || motionKit.reduced) {
      void animate(fade, 0, motionKit.fade).then(finish)
      return
    }
    // Contract into the ball in the first 40%, then the ball pops.
    const share = motionKit.seconds(motionKit.values.duration * CLOSE_SHARE)
    setTarget({
      edges: pointEdges(at),
      transition: { type: "spring", visualDuration: share, bounce: 0 },
    })
    closeTimer.current = window.setTimeout(() => {
      if (generation.current !== token) return
      setOrigin(ballX.get() + BALL / 2, ballY.get() + BALL / 2)
      void animate(charge, 0, {
        duration: motionKit.seconds(durations.micro),
        ease: "easeIn",
      }).then(finish)
    }, share * 1000)
  }, [ballX, ballY, charge, fade, go, rebase, setOrigin])

  useLayoutEffect(() => {
    if (!active) {
      if (phaseRef.current !== "open") return
      const token = ++generation.current
      closeTimer.current = window.setTimeout(
        () => {
          if (generation.current === token) close()
        },
        grouped ? HANDOFF_MS : 0,
      )
      return () => {
        window.clearTimeout(closeTimer.current)
      }
    }
    generation.current++
    window.clearTimeout(closeTimer.current)
    // Travel only from a whole capsule: one already contracting pinches out afresh, so no
    // frame of the way is a flattened bar.
    pending.current = phaseRef.current === "open" ? "travel" : "pinch"
    const snapshot = active
    const run = () => {
      const next = measure(snapshot)
      if (next) place(next, store.get() ?? snapshot)
    }
    run()
    const mutations = new MutationObserver(run)
    if (snapshot.node.parentElement)
      mutations.observe(snapshot.node.parentElement, {
        attributes: true,
        attributeFilter: ["style"],
      })
    const resize = new ResizeObserver(run)
    resize.observe(snapshot.node)
    return () => {
      mutations.disconnect()
      resize.disconnect()
    }
    // A new tooltip (or a new content node) restarts the measuring; label updates do not.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active?.key, active?.node])

  // The latest label of the shown tooltip (its children can change while open).
  useLayoutEffect(() => {
    if (!active || phaseRef.current === "closed") return
    setLabels((list) =>
      list.map((item) =>
        item.key === active.key && item.children !== active.children
          ? { ...item, children: active.children }
          : item,
      ),
    )
  }, [active])

  useEffect(
    () => () => {
      window.clearTimeout(closeTimer.current)
    },
    [],
  )

  if (phase === "closed" || !look || typeof document === "undefined") return null
  const radius = radiusOf(look.variant, look.size)
  return createPortal(
    <div
      data-slot="tooltip"
      data-state={phase}
      aria-hidden
      className="pointer-events-none fixed top-0 left-0 z-50"
    >
      <motion.div
        data-slot="tooltip-frame"
        className="absolute top-0 left-0"
        style={{ x: shiftX, y: shiftY }}
      >
        <motion.div
          data-slot="tooltip-offset"
          className="absolute top-0 left-0"
          style={{ x: offsetX, y: offsetY, scale: charge, originX, originY, opacity: fade }}
        >
          <motion.div
            data-slot="tooltip-capsule"
            className={cn(
              "absolute top-0 left-0 overflow-hidden bg-foreground text-background",
              // Rim, one soft shadow tinted with the fill, inner top highlight (brighter in dark,
              // where the capsule is light).
              "shadow-[0_0_0_1px_color-mix(in_oklch,var(--foreground)_80%,var(--background)),0_6px_16px_-6px_color-mix(in_oklch,var(--foreground)_40%,transparent),inset_0_1px_0_rgb(255_255_255/0.14)]",
              "dark:shadow-[0_0_0_1px_color-mix(in_oklch,var(--foreground)_80%,var(--background)),0_6px_16px_-6px_color-mix(in_oklch,var(--foreground)_40%,transparent),inset_0_1px_0_rgb(255_255_255/0.5)]",
              look.className,
            )}
            style={{
              x: xPill.position,
              y: yPill.position,
              width: xPill.size,
              height: yPill.size,
              borderRadius: radius,
            }}
          >
            {labels.map((entry) => (
              <StageLabel
                key={`${entry.key}:${String(entry.box.width)}:${String(entry.box.height)}`}
                entry={entry}
                active={entry.key === active?.key}
                x0={xPill.start}
                x1={xPill.end}
                y0={yPill.start}
                y1={yPill.end}
                motionKit={m}
              />
            ))}
          </motion.div>
          {look.arrow ? (
            <motion.div
              data-slot="tooltip-ball"
              className="absolute top-0 left-0 size-1.5 rounded-full bg-foreground"
              style={{ x: ballX, y: ballY }}
            />
          ) : null}
        </motion.div>
      </motion.div>
    </div>,
    portalContainer ?? document.body,
  )
}

/** How much of the label shows for the capsule's current size (1 = all of it). */
function room(width: number, height: number, label: Box, allowance: { x: number; y: number }) {
  const cutX = Math.max(0, (label.width - width) / 2) / allowance.x
  const cutY = Math.max(0, (label.height - height) / 2) / allowance.y
  return Math.min(1, Math.max(0, 1 - Math.max(cutX, cutY)))
}

/**
 * One label, at the capsule's centre: it moves with the capsule and never scales. It shows
 * once the capsule has room for it, and hands over to the next label on travel.
 */
function StageLabel({
  entry,
  active,
  x0,
  x1,
  y0,
  y1,
  motionKit,
}: {
  entry: LabelEntry
  active: boolean
  x0: MotionValue<number>
  x1: MotionValue<number>
  y0: MotionValue<number>
  y1: MotionValue<number>
  motionKit: MotionTokens
}) {
  const { box } = entry
  const presence = useMotionValue(entry.arrival === "travel" ? 0 : 1)
  useEffect(() => {
    const step = motionKit.seconds(durations.micro)
    const controls = animate(
      presence,
      active ? 1 : 0,
      motionKit.reduced
        ? motionKit.fade
        : active
          ? { duration: step, delay: step * HANDOVER }
          : { duration: step * HANDOVER },
    )
    return () => {
      controls.stop()
    }
  }, [active, presence, motionKit])
  const allowance = entry.variant === "rich" ? LABEL_ROOM.rich : LABEL_ROOM[entry.size]
  const x = useTransform([x0, x1], (values) => {
    const [a = 0, b = 0] = values as number[]
    return (b - a - box.width) / 2
  })
  const y = useTransform([y0, y1], (values) => {
    const [a = 0, b = 0] = values as number[]
    return (b - a - box.height) / 2
  })
  const opacity = useTransform([presence, x0, x1, y0, y1], (values) => {
    const [p = 0, a = 0, b = 0, c = 0, d = 0] = values as number[]
    return p * room(b - a, d - c, box, allowance)
  })
  return (
    <motion.div
      data-slot="tooltip-label"
      className={cn("absolute top-0 left-0", boxClasses(entry.variant, entry.size))}
      style={{ x, y, width: box.width, height: box.height, opacity }}
    >
      {entry.variant === "simple" ? (
        <span className="truncate">{entry.children}</span>
      ) : (
        entry.children
      )}
    </motion.div>
  )
}

/* ------------------------------------------------------------------------------------------ */

/**
 * The tooltip namespace: `Tooltip.Provider`, `Tooltip.Root` (also `<Tooltip>` itself),
 * `Tooltip.Trigger`, `Tooltip.Content`, `Tooltip.Title`, `Tooltip.Description`, `Tooltip.Group`.
 */
export const Tooltip = Object.assign(TooltipRoot, {
  Root: TooltipRoot,
  Provider: TooltipProvider,
  Trigger: TooltipTrigger,
  Content: TooltipContent,
  Title: TooltipTitle,
  Description: TooltipDescription,
  Group: TooltipGroup,
})
