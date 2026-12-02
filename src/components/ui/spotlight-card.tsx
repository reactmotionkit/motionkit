"use client"

import { Slot } from "@radix-ui/react-slot"
import { animate, motion, type MotionValue, useMotionValue } from "motion/react"
import {
  Children,
  cloneElement,
  createContext,
  type HTMLAttributes,
  isValidElement,
  type FocusEvent,
  type PointerEvent,
  type ReactElement,
  type ReactNode,
  type Ref,
  type RefObject,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from "react"

import { useShouldAnimate } from "@/hooks/use-should-animate"
import { sink, usePress } from "@/lib/beats"
import { composeRefs } from "@/lib/compose-refs"
import { durations, easings, type MotionTokens, type Temperament, temperaments } from "@/lib/motion"
import { useMotionKit } from "@/lib/motion-kit"
import { cn } from "@/lib/utils"

/** Resting radius of every corner, in px (a tile). */
const REST = 12
/** How far the corner nearest the pointer rounds past REST at full amount (12 -> 48 px). */
const CORNER_MAX = 36
/** How far the opposite corner squares below REST at full amount (12 -> 4 px, still not hard). */
const OPPOSITE_DROP = 8
/** Pressed and focused pose: all four corners at least this round, in px. */
const HELD = 24
/** Shadow layer shift away from the pointer at full amount, in px. */
const SHADOW_SHIFT = 8
/** Shadow strength kept while pressed: the card sits closer to the page. */
const PRESSED_SHADOW = 0.55
/**
 * Small parts (icon tile, press pose) would almost vanish at calm with the raw amount (1/7):
 * this boost lets lively reach the full pose and keeps a visible quarter at calm.
 */
const SMALL_BOOST = 2.2
/**
 * The corner morph and shadow shift with the raw amount read as "nothing happened" at lively
 * (0.45: 21 px with the pointer in a card's top-left third). This boost puts lively at 0.82 of the
 * playful pose (about 30 px there, 41 px on the corner) and calm at a quarter (about 20 px on the
 * corner), so the default is clearly visible and calm stays small.
 */
const SHAPE_BOOST = 1.8
/** A card stops looking at the pointer this many card widths away (0.5 at one width). */
const REACH = 2
/**
 * A neighbour's share of the pose: a card next to the pointer rounds its facing corner less than
 * the hovered card does, even a few px from the gap. Blended by the hover spring, so crossing an
 * edge hands the pose over without a jump.
 */
const NEIGHBOUR = 0.6
/**
 * The once-only entrance sweep lasts this many temperament durations: long enough to read card by
 * card, short enough that it has settled (sweep plus the relax spring) within 1.5 s at playful, so
 * the cards rest in the same pose a moment after entry at every temperament (charge included).
 */
const SWEEP_MULTIPLIER = 1.5
/**
 * Charge of the sweep, in temperament durations: the virtual pointer rests on the first card's
 * corner while that corner rounds, then travels. The first card reads before the others move.
 */
const SWEEP_CHARGE = 0.5
/** Viewing distance for `tilt`, in px: a card-sized surface turns without a fisheye look. */
const PERSPECTIVE = 800
/** Below this the field counts as at rest: a new pointer starts where it enters. */
const AT_REST = 0.02
/** Inner glow strength at full hover, as a share of the ring color (stays behind text at AA). */
const GLOW = 12
/**
 * The rim light: a pointer-centred ring-colored spot clipped to a 1 px border by a mask. Its
 * strength (`--sc-e`) reaches the neighbours too, so the pointer lights the edges facing it.
 */
const RIM_LIGHT =
  "radial-gradient(180px circle at var(--sc-x) var(--sc-y),color-mix(in srgb,var(--ring) var(--sc-e),transparent),transparent)"
/** The inner glow under the content, painted as the surface's background image. */
const INNER_GLOW =
  "radial-gradient(320px circle at var(--sc-x) var(--sc-y),color-mix(in srgb,var(--ring) var(--sc-g),transparent),transparent)"
/** Steady rim of a `pending` (pulsing) or `active` card, under the pointer light. */
const RIM_STATUS = {
  pending: "linear-gradient(color-mix(in srgb,var(--ring) 70%,transparent) 0 0),",
  active: "linear-gradient(color-mix(in srgb,var(--ring) 55%,transparent) 0 0),",
  idle: "",
} as const

const layouts = {
  /** Icon tile, title, description, actions: feature grids, integrations. */
  feature: { interactive: false, classes: "flex-col", body: "gap-1.5", icon: "mb-4" },
  /** Plan name, price and lines; the whole card is the choice. */
  plan: { interactive: true, classes: "flex-col", body: "gap-2", icon: "mb-4" },
  /** One row: icon tile, name and status, a control at the end. */
  connector: {
    interactive: false,
    classes: "flex-row items-center gap-4",
    body: "gap-1",
    icon: "",
  },
} as const

const sizes = {
  md: { pad: "p-5", icon: "size-10", radius: 10, title: "text-base" },
  lg: { pad: "p-7", icon: "size-12", radius: 12, title: "text-lg" },
} as const

export type SpotlightCardLayout = keyof typeof layouts
export type SpotlightCardSize = keyof typeof sizes

interface Rect {
  left: number
  top: number
  right: number
  bottom: number
  width: number
}

/** One eased pointer shared by every card under it (a group, or a lone card). */
interface Field {
  x: MotionValue<number>
  y: MotionValue<number>
  engage: MotionValue<number>
  active: RefObject<boolean>
  rects: Map<Element, Rect>
  motion: RefObject<MotionTokens>
  /** On screen, tab visible, motion allowed: loops may run. */
  live: boolean
  handlers: {
    onPointerMove: (event: PointerEvent<HTMLElement>) => void
    onPointerDown: (event: PointerEvent<HTMLElement>) => void
    onPointerLeave: () => void
    onPointerCancel: () => void
    onFocus: (event: FocusEvent<HTMLElement>) => void
    onBlur: (event: FocusEvent<HTMLElement>) => void
  }
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, n))

function isFocusVisible(el: Element) {
  try {
    return el.matches(":focus-visible")
  } catch {
    return true
  }
}

function useField(
  m: MotionTokens,
  rootRef: RefObject<HTMLElement | null>,
  entrance: "viewport" | "none",
  enabled: boolean,
): Field {
  const x = useMotionValue(0)
  const y = useMotionValue(0)
  const engage = useMotionValue(0)
  const active = useRef(false)
  const dirty = useRef(true)
  const swept = useRef(false)
  const sweeping = useRef<{ stop: () => void }[]>([])
  const motionRef = useRef(m)
  useEffect(() => {
    motionRef.current = m
  })
  const [rects] = useState(() => new Map<Element, Rect>())
  const { shouldAnimate, inView } = useShouldAnimate(rootRef, { margin: "-60px" })

  // Rects are read on entry, focus, the sweep and after a resize or scroll; never per frame.
  const measure = () => {
    const root = rootRef.current
    if (!root || !dirty.current) return
    dirty.current = false
    rects.clear()
    const cards = root.matches("[data-slot=spotlight-card]")
      ? [root]
      : root.querySelectorAll("[data-slot=spotlight-card]")
    for (const el of cards) {
      const r = el.getBoundingClientRect()
      rects.set(el, { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width })
    }
  }

  const stopSweep = () => {
    for (const c of sweeping.current) c.stop()
    sweeping.current = []
  }

  const point = (px: number, py: number) => {
    stopSweep()
    measure()
    const t = motionRef.current
    if (!active.current && engage.get() < AT_REST) {
      x.jump(px)
      y.jump(py)
    } else {
      animate(x, px, t.springCalm)
      animate(y, py, t.springCalm)
    }
    if (!active.current) {
      active.current = true
      animate(engage, 1, t.springSmall)
    }
  }

  const leave = () => {
    stopSweep()
    if (!active.current) return
    active.current = false
    animate(engage, 0, motionRef.current.springSmall)
  }

  useEffect(() => {
    const root = rootRef.current
    if (!enabled || !root) return
    const mark = () => {
      dirty.current = true
    }
    const observer = new ResizeObserver(mark)
    observer.observe(root)
    window.addEventListener("scroll", mark, { passive: true, capture: true })
    return () => {
      observer.disconnect()
      window.removeEventListener("scroll", mark, { capture: true })
    }
  }, [enabled, rootRef])

  useEffect(
    () => () => {
      for (const c of sweeping.current) c.stop()
    },
    [],
  )

  // Off screen the field rests.
  useEffect(() => {
    if (!inView && active.current) {
      for (const c of sweeping.current) c.stop()
      sweeping.current = []
      active.current = false
      engage.set(0)
    }
  }, [inView, engage])

  // The once-only sweep: a virtual pointer crosses from the first card's top-left corner to the
  // last card's bottom-right corner, then leaves.
  useEffect(() => {
    if (!enabled || entrance !== "viewport" || !shouldAnimate || swept.current) return
    swept.current = true
    dirty.current = true
    measure()
    const list = [...rects.values()]
    const first = list[0]
    const last = list.at(-1)
    if (!first || !last || active.current) return
    x.jump(first.left)
    y.jump(first.top)
    active.current = true
    animate(engage, 1, m.springSmall)
    const along = {
      duration: m.seconds(m.values.duration * SWEEP_MULTIPLIER),
      delay: m.seconds(m.values.duration * SWEEP_CHARGE),
      ease: easings.inOutQuart,
    }
    const toX = animate(x, last.right, along)
    sweeping.current = [toX, animate(y, last.bottom, along)]
    void toX.then(() => {
      if (sweeping.current.length) {
        sweeping.current = []
        active.current = false
        animate(engage, 0, motionRef.current.springSmall)
      }
    })
  })

  return {
    x,
    y,
    engage,
    active,
    rects,
    motion: motionRef,
    live: shouldAnimate,
    handlers: {
      onPointerMove: (event) => {
        point(event.clientX, event.clientY)
      },
      onPointerDown: (event) => {
        point(event.clientX, event.clientY)
      },
      onPointerLeave: leave,
      onPointerCancel: leave,
      onFocus: (event) => {
        if (!isFocusVisible(event.target)) return
        dirty.current = true
        const r = event.target.getBoundingClientRect()
        point(r.left + r.width / 2, r.top + r.height / 2)
      },
      onBlur: (event) => {
        if (!rootRef.current?.contains(event.relatedTarget)) leave()
      },
    },
  }
}

const GroupContext = createContext<{ field: Field; temperament?: Temperament } | null>(null)
const CardContext = createContext<{
  titleId: string
  inline: boolean
  stacked: boolean
  size: SpotlightCardSize
}>({ titleId: "", inline: false, stacked: true, size: "md" })

const MotionSlot = motion.create(Slot)

export interface SpotlightCardProps extends Omit<
  HTMLAttributes<HTMLElement>,
  "onDrag" | "onDragStart" | "onDragEnd" | "onAnimationStart"
> {
  /** Motion intensity (how much it moves): calm, lively or playful. Wins over `MotionKitProvider`. */
  temperament?: Temperament
  /** Layout: `feature` (icon, title, text, actions), `plan` (a choice) or `connector` (one row). */
  layout?: SpotlightCardLayout
  /** Padding, icon tile and title size. */
  size?: SpotlightCardSize
  /** The card itself is a button (or a link with `asChild`): press and focus poses. `plan` defaults to true. */
  interactive?: boolean
  /** Render the interactive card as its single child (a link), keeping the card's layout inside. */
  asChild?: boolean
  /** Turn toward the pointer up to the temperament's tilt. Off by default; never in large groups. */
  tilt?: boolean
  /** The once-only corner sweep on first viewport entry (a lone card; groups sweep for their cards). */
  entrance?: "viewport" | "none"
  /** Icon tile content: the tile rounds into a ball while the card is held or hovered. */
  icon?: ReactNode
  /** Muted, inert card. */
  disabled?: boolean
  /**
   * What the card stands for: `pending` pulses its rim while work runs (`aria-busy`), `active`
   * (connected, selected, on) keeps the rim lit and settles the icon tile into a ball.
   */
  status?: "idle" | "pending" | "active"
  /** Ref to the card element (the button or link when interactive). */
  ref?: Ref<HTMLElement>
}

/**
 * A card that answers the pointer with its shape: the corner nearest the pointer rounds, the
 * opposite one squares, a press rounds all four and sinks the card. Inside a
 * `SpotlightCardGroup` every card turns its corners toward the pointer.
 */
export function SpotlightCard({
  temperament,
  layout = "feature",
  size = "md",
  interactive: interactiveProp,
  asChild = false,
  tilt = false,
  entrance = "viewport",
  icon,
  disabled = false,
  status = "idle",
  className,
  style,
  children,
  ref,
  onPointerDown,
  onPointerUp,
  onPointerLeave,
  onPointerCancel,
  onKeyDown,
  onKeyUp,
  onFocus,
  onBlur,
  ...props
}: SpotlightCardProps) {
  const group = useContext(GroupContext)
  const m = useMotionKit(temperament ?? group?.temperament)
  const wrapRef = useRef<HTMLDivElement>(null)
  const own = useField(m, wrapRef, entrance, !group)
  const field = group?.field ?? own
  const config = layouts[layout]
  const dims = sizes[size]
  const interactive = (interactiveProp ?? config.interactive) || asChild
  const titleId = useId()

  const [focused, setFocused] = useState(false)
  const press = usePress({
    disabled: disabled || !interactive,
    keys: asChild ? ["Enter"] : undefined,
    onPointerDown,
    onPointerUp,
    onPointerLeave,
    onPointerCancel,
    onKeyDown,
    onKeyUp,
    onBlur: (event) => {
      setFocused(false)
      onBlur?.(event)
    },
  })

  // Corners, clockwise from top-left; they also drive the shadow layer (same shape).
  const tl = useMotionValue(REST)
  const tr = useMotionValue(REST)
  const br = useMotionValue(REST)
  const bl = useMotionValue(REST)
  const iconRadius = useMotionValue(dims.radius as number)
  const shadowX = useMotionValue(0)
  const shadowY = useMotionValue(0)
  const shadowOpacity = useMotionValue(1)
  const rotateX = useMotionValue(0)
  const rotateY = useMotionValue(0)
  const hover = useMotionValue(0)
  const hold = useMotionValue(0)
  const on = useMotionValue(0)
  const lightX = useMotionValue("0px")
  const lightY = useMotionValue("0px")
  const edge = useMotionValue("0%")
  const glow = useMotionValue("0%")
  const inside = useRef(false)
  const mRef = useRef(m)
  useEffect(() => {
    mRef.current = m
  })

  const held = interactive && !disabled && (press.pressed || focused)
  useEffect(() => {
    animate(hold, held ? 1 : 0, m.springSmall)
  }, [held, hold, m])
  const active = status === "active" && !disabled
  useEffect(() => {
    animate(on, active ? 1 : 0, m.springSmall)
  }, [active, on, m])

  useEffect(() => {
    const update = () => {
      const t = mRef.current
      const el = wrapRef.current
      const r = el && field.rects.get(el)
      // Amount: 1 at playful, less at calm, 0 when reduced (squash is 0).
      const k = t.values.squash / temperaments.playful.squash
      const small = Math.min(1, k * SMALL_BOOST)
      const h = hold.get()
      const hv = hover.get()
      // The tile settles into a ball while hovered, held or active (the last even without a rect).
      iconRadius.set(dims.radius * (1 + Math.max(small * Math.max(hv, h), on.get())))
      if (!r || disabled) return
      const px = field.x.get()
      const py = field.y.get()
      const u = clamp01((px - r.left) / r.width)
      const v = clamp01((py - r.top) / (r.bottom - r.top))
      const d = Math.hypot(
        Math.max(r.left - px, 0, px - r.right),
        Math.max(r.top - py, 0, py - r.bottom),
      )
      const isInside = field.active.current && d === 0
      if (isInside !== inside.current) {
        inside.current = isInside
        animate(hover, isInside ? 1 : 0, t.springSmall)
      }
      const shape = Math.min(1, k * SHAPE_BOOST)
      // A bouncy relax would dip the engage below 0 and invert the pose: rest is the floor.
      const engage = Math.max(0, field.engage.get())
      const share = NEIGHBOUR + (1 - NEIGHBOUR) * hover.get()
      const a = engage * clamp01(1 - d / (REACH * r.width)) * shape * share
      // Bilinear weight of each corner: 1 on the corner, 1/2 on the middle of its two edges.
      const w = [(1 - u) * (1 - v), u * (1 - v), u * v, (1 - u) * v]
      const heldRadius = REST + (HELD - REST) * small
      ;[tl, tr, br, bl].forEach((corner, i) => {
        const pose = REST + a * (CORNER_MAX * (w[i] ?? 0) - OPPOSITE_DROP * (w[(i + 2) % 4] ?? 0))
        corner.set(Math.max(0, pose + h * (Math.max(pose, heldRadius) - pose)))
      })
      const lean = hv * (1 - h)
      shadowX.set((0.5 - u) * 2 * SHADOW_SHIFT * shape * lean)
      shadowY.set((0.5 - v) * 2 * SHADOW_SHIFT * shape * lean)
      shadowOpacity.set(1 - (1 - PRESSED_SHADOW) * h)
      // Light is not movement: it follows the pointer at every temperament, reduced included.
      lightX.set(`${String(px - r.left)}px`)
      lightY.set(`${String(py - r.top)}px`)
      edge.set(`${String(100 * engage * clamp01(1 - d / r.width))}%`)
      glow.set(`${String(GLOW * engage * hv)}%`)
      if (tilt) {
        rotateX.set((0.5 - v) * 2 * t.values.tilt * lean)
        rotateY.set((u - 0.5) * 2 * t.values.tilt * lean)
      }
    }
    const offs = [field.x, field.y, field.engage, hover, hold, on].map((mv) =>
      mv.on("change", update),
    )
    update()
    return () => {
      for (const off of offs) off()
    }
  }, [
    field,
    disabled,
    tilt,
    dims.radius,
    tl,
    tr,
    br,
    bl,
    hover,
    hold,
    on,
    lightX,
    lightY,
    edge,
    glow,
    iconRadius,
    shadowX,
    shadowY,
    shadowOpacity,
    rotateX,
    rotateY,
  ])

  const radii = {
    borderTopLeftRadius: tl,
    borderTopRightRadius: tr,
    borderBottomRightRadius: br,
    borderBottomLeftRadius: bl,
  }

  // Footers go last (or at the end of the row); everything else is the body.
  const content = (nodes: ReactNode) => {
    const body: ReactNode[] = []
    const footer: ReactNode[] = []
    Children.forEach(nodes, (child) => {
      ;(isValidElement(child) && child.type === SpotlightCardFooter ? footer : body).push(child)
    })
    const Part = interactive ? "span" : "div"
    return (
      <>
        {icon !== undefined && (
          <motion.span
            aria-hidden="true"
            data-slot="spotlight-card-icon"
            className={cn(
              "flex shrink-0 items-center justify-center text-foreground transition-[background-color,box-shadow] [&_svg]:size-5",
              active
                ? "bg-[color-mix(in_srgb,var(--ring)_18%,var(--card))] shadow-[0_0_0_1px_color-mix(in_srgb,var(--ring)_50%,transparent)]"
                : "bg-muted shadow-[0_0_0_1px_var(--border)]",
              dims.icon,
              config.icon,
            )}
            style={{ borderRadius: iconRadius }}
          >
            {icon}
          </motion.span>
        )}
        <Part className={cn("flex min-w-0 flex-1 flex-col", config.body)}>{body}</Part>
        {footer}
        {!disabled && (
          <span
            aria-hidden="true"
            data-slot="spotlight-card-rim"
            className={cn(
              "pointer-events-none absolute inset-0 rounded-[inherit] p-px [mask:linear-gradient(#000_0_0)_content-box_exclude,linear-gradient(#000_0_0)]",
              status === "pending" && field.live && "animate-pulse",
            )}
            style={{ background: RIM_STATUS[status] + RIM_LIGHT }}
          />
        )}
      </>
    )
  }

  const shared = {
    // One ref for whichever element the surface is (div, button or the child link).
    ref: ref as Ref<HTMLButtonElement & HTMLDivElement>,
    "data-slot": "spotlight-card-surface",
    "data-pressed": press.pressed ? "" : undefined,
    "data-status": status,
    "aria-busy": status === "pending" || undefined,
    "aria-labelledby": interactive ? titleId : undefined,
    className: cn(
      "relative flex h-full w-full min-w-0 text-left text-card-foreground outline-none",
      "shadow-[0_0_0_1px_var(--sc-rim),0_1px_2px_0_rgb(0_0_0/0.05),inset_0_1px_0_0_rgb(255_255_255/0.6)]",
      "dark:shadow-[0_0_0_1px_var(--sc-rim),0_1px_2px_0_rgb(0_0_0/0.3),inset_0_1px_0_0_rgb(255_255_255/0.06)]",
      "transition-[box-shadow,background-color] ease-out focus-visible:ring-[3px] focus-visible:ring-ring/50",
      disabled
        ? "cursor-not-allowed bg-muted text-muted-foreground [--sc-rim:transparent]"
        : "bg-card [--sc-rim:var(--border)] group-hover/sc:[--sc-rim:color-mix(in_srgb,var(--border),var(--ring)_45%)] data-pressed:bg-accent",
      interactive && !disabled && "cursor-pointer",
      config.classes,
      dims.pad,
      className,
    ),
    style: {
      ...style,
      ...radii,
      "--sc-x": lightX,
      "--sc-y": lightY,
      "--sc-e": edge,
      "--sc-g": glow,
      backgroundImage: disabled ? undefined : INNER_GLOW,
      rotateX,
      rotateY,
      transformPerspective: tilt ? PERSPECTIVE : undefined,
      transitionDuration: `${String(m.seconds(durations.micro))}s`,
    },
    ...props,
    ...(interactive ? press.handlers : {}),
    onFocus: (event: FocusEvent<HTMLElement>) => {
      if (event.target === event.currentTarget) setFocused(isFocusVisible(event.currentTarget))
      onFocus?.(event)
    },
    onBlur: interactive
      ? press.handlers.onBlur
      : (event: FocusEvent<HTMLElement>) => {
          onBlur?.(event)
        },
  }

  let surface: ReactNode
  if (asChild && isValidElement(children)) {
    const child = children as ReactElement<{ children?: ReactNode }>
    surface = (
      <MotionSlot {...shared} aria-disabled={disabled || undefined}>
        {cloneElement(child, undefined, content(child.props.children))}
      </MotionSlot>
    )
  } else if (interactive) {
    surface = (
      <motion.button type="button" disabled={disabled} {...shared}>
        {content(children)}
      </motion.button>
    )
  } else {
    surface = <motion.div {...shared}>{content(children)}</motion.div>
  }

  return (
    <CardContext.Provider
      value={{ titleId, inline: interactive, stacked: layout !== "connector", size }}
    >
      <motion.div
        ref={wrapRef}
        data-slot="spotlight-card"
        data-disabled={disabled ? "" : undefined}
        className="group/sc relative isolate min-w-0"
        animate={sink(m, press.pressed && !disabled)}
        transition={m.springSmall}
        {...(group ? {} : own.handlers)}
      >
        {!disabled && (
          <motion.div
            aria-hidden="true"
            data-slot="spotlight-card-shadow"
            className={cn(
              "pointer-events-none absolute inset-0 -z-10",
              "shadow-[0_12px_32px_-16px_color-mix(in_srgb,var(--primary)_16%,transparent)] dark:shadow-[0_12px_32px_-12px_rgb(0_0_0/0.55)]",
              // Deeper shadow on hover: an opacity fade, so reduced motion still answers.
              "after:absolute after:inset-0 after:rounded-[inherit] after:opacity-0 after:transition-opacity after:duration-[inherit]",
              "after:shadow-[0_18px_36px_-14px_color-mix(in_srgb,var(--primary)_24%,transparent)] group-hover/sc:after:opacity-100 dark:after:shadow-[0_18px_36px_-12px_rgb(0_0_0/0.7)]",
            )}
            style={{
              ...radii,
              x: shadowX,
              y: shadowY,
              opacity: shadowOpacity,
              transitionDuration: `${String(m.seconds(durations.micro))}s`,
            }}
          />
        )}
        {surface}
      </motion.div>
    </CardContext.Provider>
  )
}

/** The card's name (its accessible name when the card is interactive). */
function SpotlightCardTitle({ className, ...props }: HTMLAttributes<HTMLElement>) {
  const { titleId, inline, size } = useContext(CardContext)
  const Tag = inline ? "span" : "h3"
  return (
    <Tag
      id={titleId}
      data-slot="spotlight-card-title"
      className={cn(
        "block font-semibold tracking-tight text-foreground",
        sizes[size].title,
        className,
      )}
      {...props}
    />
  )
}

/** Supporting text in `muted-foreground`. */
function SpotlightCardDescription({ className, ...props }: HTMLAttributes<HTMLElement>) {
  const { inline } = useContext(CardContext)
  const Tag = inline ? "span" : "p"
  return (
    <Tag
      data-slot="spotlight-card-description"
      className={cn("block text-sm leading-relaxed text-muted-foreground", className)}
      {...props}
    />
  )
}

/** Actions or a control: last in a column, at the end of a `connector` row. */
function SpotlightCardFooter({ className, ...props }: HTMLAttributes<HTMLElement>) {
  const { inline, stacked } = useContext(CardContext)
  const Tag = inline ? "span" : "div"
  return (
    <Tag
      data-slot="spotlight-card-footer"
      className={cn("flex shrink-0 items-center gap-2", stacked && "mt-auto pt-5", className)}
      {...props}
    />
  )
}

SpotlightCard.Title = SpotlightCardTitle
SpotlightCard.Description = SpotlightCardDescription
SpotlightCard.Footer = SpotlightCardFooter

export interface SpotlightCardGroupProps extends HTMLAttributes<HTMLDivElement> {
  /** Grid columns from 640 px up; one column below. */
  columns?: 1 | 2 | 3
  /** Motion intensity for every card (a card's own prop wins). */
  temperament?: Temperament
  /** The once-only sweep across the cards on first viewport entry. */
  entrance?: "viewport" | "none"
  ref?: Ref<HTMLDivElement>
}

const columnClasses = { 1: "", 2: "sm:grid-cols-2", 3: "sm:grid-cols-3" } as const

/** A grid of cards sharing one eased pointer: every card turns its corners toward it. */
export function SpotlightCardGroup({
  columns = 3,
  temperament,
  entrance = "viewport",
  className,
  ref,
  onPointerMove,
  onPointerDown,
  onPointerLeave,
  onPointerCancel,
  onFocus,
  onBlur,
  ...props
}: SpotlightCardGroupProps) {
  const m = useMotionKit(temperament)
  const rootRef = useRef<HTMLDivElement>(null)
  const field = useField(m, rootRef, entrance, true)
  const { handlers } = field
  return (
    <GroupContext.Provider value={{ field, temperament }}>
      <div
        ref={composeRefs(rootRef, ref)}
        data-slot="spotlight-card-group"
        className={cn("grid grid-cols-1 gap-4", columnClasses[columns], className)}
        onPointerMove={(event) => {
          handlers.onPointerMove(event)
          onPointerMove?.(event)
        }}
        onPointerDown={(event) => {
          handlers.onPointerDown(event)
          onPointerDown?.(event)
        }}
        onPointerLeave={(event) => {
          handlers.onPointerLeave()
          onPointerLeave?.(event)
        }}
        onPointerCancel={(event) => {
          handlers.onPointerCancel()
          onPointerCancel?.(event)
        }}
        onFocus={(event) => {
          handlers.onFocus(event)
          onFocus?.(event)
        }}
        onBlur={(event) => {
          handlers.onBlur(event)
          onBlur?.(event)
        }}
        {...props}
      />
    </GroupContext.Provider>
  )
}
