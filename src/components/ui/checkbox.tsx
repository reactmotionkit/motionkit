"use client"

import * as CheckboxPrimitive from "@radix-ui/react-checkbox"
import {
  AnimatePresence,
  animate,
  motion,
  type Transition,
  useMotionValue,
  useTransform,
} from "motion/react"
import {
  type ComponentProps,
  type PointerEvent,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
} from "react"

import { cascade, usePress, SMALL_SQUASH } from "@/lib/beats"
import { durations, type Temperament } from "@/lib/motion"
import { useMotionKit } from "@/lib/motion-kit"
import { cn } from "@/lib/utils"

/** A spread on purpose: the shadcn CLI rewrites a literal `asChild` for Base UI projects. */
const slotted = { asChild: true } as const

export type CheckboxCheckedState = boolean | "indeterminate"

/** Box geometry per size, in pixels: side, resting corner radius, tick stroke. */
const SIZES = {
  sm: { side: 16, radius: 3, stroke: 1.75, hit: "after:-inset-1" },
  md: { side: 18, radius: 4, stroke: 2, hit: "after:-inset-[3px]" },
} as const

/** The tick is drawn on an 18-unit grid and scaled to the box. */
const TICK_GRID = 18
const TICK_PATH = "M4.75 9.25 7.75 12.25 13.25 6"

/*
 * A circle of this diameter, centred on the box, just covers its corners (the box's
 * diagonal). Grown from an off-centre press point it scales past 1 to still reach the
 * farthest corner.
 */
const SQRT2 = Math.SQRT2

/*
 * How far the corners round toward a circle (share of the trip from the resting radius
 * to half the side) at the peak of the fill, which is halfway. A linear map of the
 * squash leaves lively at a 6 px corner on an 18 px box, too close to the 4 px rest to
 * read; lively needs about 70% of the trip to read as the box turning round. Calm keeps
 * the hint (15%), reduced motion squares (no shape change at all).
 */
const ROUNDING: Record<Temperament, number> = { calm: 0.15, lively: 0.7, playful: 1 }

/*
 * The disc's radius follows the fill's progress raised to this power: it stays a
 * readable disc in the pressed corner for the first third of the spring, then sweeps
 * the box. Linear, it covered the box before the eye found where it started.
 */
const GROWTH_CURVE = 1.5

/*
 * The settle overshoot of the box lasts two fill-lengths and peaks halfway, as the
 * fill completes: the box swells once the circle has reached the corners, not before.
 */
const SETTLE_LENGTH = 2
const SETTLE_PEAK = 0.5

/*
 * A path drawn below 2% of its length is only its round caps, a dot: the tick stays
 * hidden until it is clearly drawing.
 */
const DOT_THRESHOLD = 0.02

/*
 * Trace and pill start once the fill is under way, at 40% of it, and leave in the first
 * 40% of the way back (the same share as the cascade's exit in lib/beats).
 */
const TRACE_SHARE = 0.4

/* The indeterminate pill is 60% of the box wide: short enough to read as "some". */
const PILL_WIDTH = 0.6

/*
 * With a `ratio`, the pill runs from 28% of the box (one row of many) to 72% (all but
 * one): the ends stay clear of a dot and of the full stretch that means "all".
 */
const PILL_MIN = 0.28
const PILL_MAX = 0.72

/*
 * Refuse kick: how far the box swings sideways, in pixels. The temperament's squash is
 * a fraction of an 18 px box (0.3 px calm), too small to read as "no"; a kick needs a
 * couple of pixels at every temperament, so the amount is set per temperament here.
 * Each swing back is this share of the previous one (a damped shake: no, no, no).
 */
const KICK_PX: Record<Temperament, number> = { calm: 1.5, lively: 2.5, playful: 3.5 }
const KICK_DAMPING = 0.55

/*
 * Children checked by a "select all" parent follow one stagger step apart; past twelve
 * rows (a table page) the rest arrive with the twelfth so the eye is never kept waiting.
 */
const CASCADE_CAP = 12

/** Perceived duration of a Motion spring transition, or `fallback` (reduced motion's fade). */
function perceived(transition: Transition, fallback: number) {
  return "visualDuration" in transition && typeof transition.visualDuration === "number"
    ? transition.visualDuration
    : fallback
}

const clamp01 = (value: number) => Math.min(Math.max(value, 0), 1)

export interface CheckboxProps extends Omit<
  ComponentProps<typeof CheckboxPrimitive.Root>,
  "asChild" | "children" | "checked" | "defaultChecked" | "onCheckedChange"
> {
  /** Controlled state: `true`, `false` or `"indeterminate"`. */
  checked?: CheckboxCheckedState
  /** Uncontrolled initial state. */
  defaultChecked?: CheckboxCheckedState
  /** Fires on toggle, after the internal state update. */
  onCheckedChange?: (checked: CheckboxCheckedState) => void
  /** Box size: `sm` for tables and dense lists, `md` for forms and settings. */
  size?: keyof typeof SIZES
  /**
   * Position in a "select all" group. A check caused by the parent waits one stagger
   * step per index (capped at 12); the checkbox's own press never waits.
   */
  cascadeIndex?: number
  /**
   * Draw the tick once on mount when the box starts checked (an entrance trace, one
   * `cascadeIndex` step apart). The state is correct from the first frame; only the
   * stroke replays.
   */
  appear?: boolean
  /**
   * Error look: the rim and halo turn `destructive` and `aria-invalid` is set. Turning it
   * on kicks the box sideways once (the refuse beat). Defaults to the `aria-invalid` prop.
   */
  invalid?: boolean
  /**
   * Change it (a submit attempt count, say) to replay the refuse kick while `invalid`.
   */
  refuseKey?: number | string
  /**
   * Share of the group that is selected, 0 to 1. While indeterminate, the pill's length
   * follows it: a "select all" header shows how much of the list is ticked.
   */
  ratio?: number
  /** Motion intensity (how much it moves): calm, lively or playful. Wins over `MotionKitProvider`. */
  temperament?: Temperament
}

/** Pill length (share of the box) for a ratio, or the default "some" length. */
function pillLength(ratio: number | undefined) {
  return ratio === undefined ? PILL_WIDTH : PILL_MIN + (PILL_MAX - PILL_MIN) * clamp01(ratio)
}

/**
 * Checkbox whose fill is a shape change. Pressing sinks the box under the finger;
 * checking grows a `primary` circle from the press point while the corners round toward
 * a circle and square back, the tick draws itself and the box settles with a small
 * overshoot. Indeterminate is a short pill that stretches into the fill when checked.
 * Built on Radix Checkbox: a real `role="checkbox"` button with labels and forms.
 */
export function Checkbox({
  size = "md",
  temperament,
  cascadeIndex,
  appear = false,
  invalid: invalidProp,
  refuseKey,
  ratio,
  "aria-invalid": ariaInvalid,
  checked: checkedProp,
  defaultChecked = false,
  onCheckedChange,
  disabled,
  className,
  style,
  onPointerDown,
  onPointerUp,
  onPointerLeave,
  onPointerCancel,
  onKeyDown,
  onKeyUp,
  onBlur,
  ...props
}: CheckboxProps) {
  const m = useMotionKit(temperament)
  const [internal, setInternal] = useState<CheckboxCheckedState>(defaultChecked)
  const checked = checkedProp ?? internal
  const geometry = SIZES[size]
  const { side } = geometry
  const filled = checked !== false
  const ticked = checked === true
  const indeterminate = checked === "indeterminate"
  const invalid = invalidProp ?? (ariaInvalid === true || ariaInvalid === "true")
  // The pill element is PILL_MAX of the box wide; its scale sets the visible length.
  const pillTarget = pillLength(ratio) / PILL_MAX

  // True when the last change came from this box (press, Space, label): it never waits.
  const selfCaused = useRef(false)

  // Press point as a fraction of the box (0.5 = centre, the keyboard's origin).
  const originX = useMotionValue(0.5)
  const originY = useMotionValue(0.5)

  // One timeline: the fill's progress drives the circle, the corners and the glow.
  const fill = useMotionValue(filled ? 1 : 0)
  const cover = useMotionValue(1)
  const fillX = useMotionValue(0)
  const fillY = useMotionValue(0)
  const fillOpacity = useMotionValue(1)
  const fillScale = useTransform(
    [fill, cover],
    ([p = 0, c = 1]: number[]) => Math.sign(p) * Math.abs(p) ** GROWTH_CURVE * c,
  )
  const roundAmount = m.reduced ? 0 : ROUNDING[m.temperament] * (side / 2 - geometry.radius)
  const radius = useTransform(
    fill,
    (p) => geometry.radius + roundAmount * Math.sin(Math.PI * clamp01(p)),
  )
  const glowOpacity = useTransform(
    [fill, fillOpacity],
    ([p = 0, o = 1]: number[]) => clamp01(p) * o,
  )

  const scale = useMotionValue(1)
  const [drawOnMount] = useState(() => appear && ticked)
  const tick = useMotionValue(ticked && !drawOnMount ? 1 : 0)
  const tickFade = useMotionValue(1)
  // Both values are explicit inputs, so a fade alone (reduced motion) updates the tick.
  const tickOpacity = useTransform([tick, tickFade], ([drawn = 0, faded = 1]: number[]) =>
    drawn > DOT_THRESHOLD ? faded : 0,
  )
  const pillScale = useMotionValue(indeterminate ? pillTarget : 0)
  const pillOpacity = useMotionValue(indeterminate ? 1 : 0)

  const press = usePress<HTMLButtonElement>({
    disabled,
    keys: [" "],
    onPointerDown: (event) => {
      if (event.button === 0 && !disabled) setOrigin(event)
      onPointerDown?.(event)
    },
    onPointerUp,
    onPointerLeave: (event) => {
      centreOrigin()
      onPointerLeave?.(event)
    },
    onPointerCancel: (event) => {
      centreOrigin()
      onPointerCancel?.(event)
    },
    onKeyDown: (event) => {
      if (event.key === " ") centreOrigin()
      onKeyDown?.(event)
    },
    onKeyUp,
    onBlur,
  })
  const { pressed } = press

  function setOrigin(event: PointerEvent<HTMLButtonElement>) {
    const rect = event.currentTarget.getBoundingClientRect()
    if (rect.width === 0 || rect.height === 0) return
    originX.set(clamp01((event.clientX - rect.left) / rect.width))
    originY.set(clamp01((event.clientY - rect.top) / rect.height))
  }

  function centreOrigin() {
    originX.set(0.5)
    originY.set(0.5)
  }

  // Charge: the box sinks toward the press point; release springs it back.
  const sinkTo = 1 - m.values.squash * SMALL_SQUASH
  useEffect(() => {
    const controls = animate(scale, pressed ? sinkTo : 1, m.springSmall)
    return () => {
      controls.stop()
    }
  }, [pressed, sinkTo, scale, m.springSmall])

  // Refuse: when the box turns invalid (or `refuseKey` changes while it is), it swings
  // sideways and back, squashed on the first swing. Reduced motion keeps only the rim.
  const kickX = useMotionValue(0)
  const kickSquash = useMotionValue(1)
  const refused = useRef({ invalid, key: refuseKey })
  useEffect(() => {
    const before = refused.current
    refused.current = { invalid, key: refuseKey }
    if (!invalid || m.reduced || (before.invalid && before.key === refuseKey)) return
    const a = KICK_PX[m.temperament]
    const d = KICK_DAMPING
    const timing = { duration: m.seconds(m.values.duration), ease: "easeOut" as const }
    const squashed = 1 - m.values.squash * SMALL_SQUASH
    const runs = [
      animate(kickX, [0, -a, a * d, -a * d * d, 0], timing),
      animate(kickSquash, [1, squashed, 1, 1, 1], timing),
    ]
    return () => {
      for (const run of runs) run.stop()
    }
  }, [invalid, refuseKey, m, kickX, kickSquash])

  // Entrance trace: the tick of a box that starts checked draws itself once.
  const reducedOnMount = m.reduced
  const tweenOnMount = m.tween
  const appearDelay = m.staggerDelay(Math.min(cascadeIndex ?? 0, CASCADE_CAP))
  useEffect(() => {
    if (!drawOnMount) return
    if (reducedOnMount) {
      tick.set(1)
      return
    }
    const run = animate(tick, 1, { ...tweenOnMount, delay: appearDelay })
    return () => {
      run.stop()
    }
    // Runs once on mount by design: later changes go through the effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Action and settle, all parts on one schedule from the same delay. A new change
  // retargets every motion value from where it is; the runs stop only on unmount.
  const previous = useRef(checked)
  const previousPill = useRef(pillTarget)
  const runs = useRef<{ stop: () => void }[]>([])
  useEffect(
    () => () => {
      for (const run of runs.current) run.stop()
    },
    [],
  )
  useEffect(() => {
    const from = previous.current
    previous.current = checked
    const pillFrom = previousPill.current
    previousPill.current = pillTarget
    if (from === checked) {
      // Same state, new ratio: the pill grows or shrinks to the new share.
      if (indeterminate && pillFrom !== pillTarget) {
        if (m.reduced) pillScale.set(pillTarget)
        else runs.current.push(animate(pillScale, pillTarget, m.springSmall))
      }
      return
    }
    const own = selfCaused.current
    selfCaused.current = false

    const wasFilled = from !== false
    const delay =
      !own && filled && !wasFilled && cascadeIndex !== undefined
        ? m.staggerDelay(Math.min(cascadeIndex, CASCADE_CAP))
        : 0
    const fillTime = perceived(m.spring, m.seconds(durations.fade))
    const exitTime = perceived(m.springSmall, m.seconds(durations.fade))
    const traceDelay = delay + fillTime * TRACE_SHARE
    const exit = { duration: exitTime * TRACE_SHARE, ease: "easeIn" as const }
    const next: { stop: () => void }[] = []
    runs.current = next

    if (m.reduced) {
      // Crossfade at full size, square corners, the tick whole.
      if (!wasFilled) fillOpacity.set(0)
      if (from !== true) tickFade.set(0)
      fill.set(1)
      cover.set(1)
      fillX.set(0)
      fillY.set(0)
      tick.set(1)
      pillScale.set(pillTarget)
      next.push(
        animate(fillOpacity, filled ? 1 : 0, m.fade),
        animate(tickFade, ticked ? 1 : 0, m.fade),
        animate(pillOpacity, indeterminate ? 1 : 0, m.fade),
      )
    } else {
      fillOpacity.set(1)
      tickFade.set(1)
      if (filled && !wasFilled) {
        // Grow from the press point: the circle's scale reaches the farthest corner.
        const px = originX.get() * side
        const py = originY.get() * side
        const far = Math.hypot(Math.max(px, side - px), Math.max(py, side - py))
        fill.set(0)
        fillX.set(px - side / 2)
        fillY.set(py - side / 2)
        cover.set(far / (side / SQRT2))
        // The disc crosses the whole diagonal from the press point: on the small spring it
        // covers the box in under 0.1 s and the growth never reads, so it rides the main
        // spring (a box-length move, like a thumb's travel), still interruptible.
        next.push(animate(fill, 1, { ...m.spring, delay }))
        // Settle: a small overshoot of the whole box (none where the spring has no bounce),
        // peaking as the fill completes and resting one fill-length later.
        const over = m.values.bounce > 0 ? m.values.squash : 0
        next.push(
          animate(scale, [scale.get(), 1 + over, 1], {
            duration: fillTime * SETTLE_LENGTH,
            times: [0, SETTLE_PEAK, 1],
            ease: "easeOut",
            delay,
          }),
        )
      } else if (!filled && wasFilled) {
        // Shrink to the centre.
        next.push(
          animate(fill, 0, m.springSmall),
          animate(fillX, 0, m.springSmall),
          animate(fillY, 0, m.springSmall),
          animate(cover, 1, m.springSmall),
        )
      }

      if (ticked) {
        // From indeterminate the pill clears in the first 40%; the tick starts after it.
        next.push(animate(tick, 1, { ...m.tween, delay: traceDelay }))
      } else {
        next.push(animate(tick, 0, exit))
      }

      if (indeterminate) {
        pillOpacity.set(1)
        next.push(
          animate(pillScale, pillTarget, { ...m.tween, delay: wasFilled ? delay : traceDelay }),
        )
      } else if (from === "indeterminate" && ticked) {
        // The pill stretches into the full fill and is gone before the tick starts.
        next.push(
          animate(pillScale, 1 / PILL_MAX, { ...exit, ease: "easeOut" }),
          animate(pillOpacity, 0, exit),
        )
      } else {
        next.push(animate(pillScale, 0, exit))
      }
    }
  }, [
    checked,
    filled,
    ticked,
    indeterminate,
    pillTarget,
    cascadeIndex,
    side,
    m,
    fill,
    cover,
    fillX,
    fillY,
    fillOpacity,
    scale,
    tick,
    tickFade,
    pillScale,
    pillOpacity,
    originX,
    originY,
  ])

  return (
    <CheckboxPrimitive.Root
      data-slot="checkbox"
      data-size={size}
      data-pressed={pressed || undefined}
      data-temperament={m.temperament}
      aria-invalid={invalid || undefined}
      checked={checked}
      disabled={disabled}
      onCheckedChange={(next) => {
        selfCaused.current = true
        if (checkedProp === undefined) setInternal(next)
        onCheckedChange?.(next)
      }}
      {...press.handlers}
      className={cn(
        "group/checkbox relative inline-flex shrink-0 cursor-pointer outline-none",
        size === "sm" ? "rounded-[3px]" : "rounded-[4px]",
        // A 24px hit area (WCAG 2.5.8) without growing the box.
        "after:absolute after:content-['']",
        geometry.hit,
        "transition-[box-shadow] ease-out focus-visible:ring-[3px] focus-visible:ring-ring/50",
        "disabled:cursor-not-allowed",
        // Rim colour: input pulled toward foreground for 3:1 at rest, further on hover.
        "[--checkbox-rim-width:1px] [--checkbox-rim:color-mix(in_oklch,var(--input),var(--foreground)_40%)]",
        "hover:[--checkbox-rim:color-mix(in_oklch,var(--input),var(--foreground)_62%)]",
        "aria-invalid:[--checkbox-rim:var(--destructive)]",
        "disabled:[--checkbox-rim:var(--border)]",
        className,
      )}
      style={{
        width: side,
        height: side,
        transitionDuration: `${String(m.seconds(durations.micro))}s`,
        ...style,
      }}
      {...props}
    >
      {/* Hover, focus and touch halo: grows from behind the box to 1.6x its size. */}
      <span
        aria-hidden
        data-slot="checkbox-halo"
        className={cn(
          "pointer-events-none absolute -inset-[30%] scale-50 rounded-full bg-foreground/8 opacity-0 transition-[transform,opacity,background-color] ease-out",
          "group-data-[state=checked]/checkbox:bg-primary/15 group-data-[state=indeterminate]/checkbox:bg-primary/15",
          "group-aria-invalid/checkbox:bg-destructive/15",
          "group-hover/checkbox:scale-100 group-hover/checkbox:opacity-100",
          "group-focus-visible/checkbox:scale-100 group-focus-visible/checkbox:opacity-100",
          "group-data-pressed/checkbox:scale-100 group-data-pressed/checkbox:opacity-100",
          // Table rows marked `data-checkbox-row` show the halo while the row is hovered.
          "[[data-checkbox-row]:hover_&]:scale-100 [[data-checkbox-row]:hover_&]:opacity-100",
          "group-disabled/checkbox:hidden",
        )}
        style={{ transitionDuration: `${String(m.seconds(durations.micro))}s` }}
      />
      {/* Charge and settle: the whole box scales from the press point. */}
      <motion.span
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{ scale, originX, originY, x: kickX, scaleX: kickSquash }}
      >
        {/* Tinted shadow under the checked box, following the fill. */}
        <motion.span
          className="absolute inset-0 shadow-[0_2px_6px_-1px_color-mix(in_oklch,var(--primary)_35%,transparent)] group-disabled/checkbox:hidden"
          style={{ borderRadius: radius, opacity: glowOpacity }}
        />
        <CheckboxPrimitive.Indicator forceMount {...slotted}>
          <motion.span
            data-slot="checkbox-box"
            className={cn(
              "absolute inset-0 isolate overflow-hidden bg-background",
              "shadow-[inset_0_0_0_var(--checkbox-rim-width)_var(--checkbox-rim),inset_0_1px_1px_rgb(0_0_0/0.08)] dark:shadow-[inset_0_0_0_var(--checkbox-rim-width)_var(--checkbox-rim),inset_0_1px_1px_rgb(0_0_0/0.3)]",
              "transition-[box-shadow,background-color] ease-out",
              "group-disabled/checkbox:bg-muted",
            )}
            style={{
              borderRadius: radius,
              transitionDuration: `${String(m.seconds(durations.micro))}s`,
            }}
          >
            {/* The fill: a circle grown from the press point until it covers the box. */}
            <motion.span
              data-slot="checkbox-fill"
              className="absolute top-1/2 left-1/2 rounded-full bg-primary group-disabled/checkbox:bg-muted-foreground"
              style={{
                width: side * SQRT2,
                height: side * SQRT2,
                marginLeft: (-side * SQRT2) / 2,
                marginTop: (-side * SQRT2) / 2,
                x: fillX,
                y: fillY,
                scale: fillScale,
                opacity: fillOpacity,
              }}
            />
            {/* Top highlight and bottom shade on the fill: the checked box has a lit face. */}
            <motion.span
              aria-hidden
              className="absolute inset-0 rounded-[inherit] shadow-[inset_0_1px_0_rgb(255_255_255/0.22),inset_0_-1px_0_rgb(0_0_0/0.1)] group-disabled/checkbox:hidden dark:shadow-[inset_0_1px_0_rgb(255_255_255/0.4),inset_0_-1px_0_rgb(0_0_0/0.08)]"
              style={{ opacity: glowOpacity }}
            />
            {/* Indeterminate: a short capsule, 2px tall with real 1px radii. */}
            <motion.span
              data-slot="checkbox-pill"
              className="absolute top-1/2 left-1/2 h-0.5 rounded-[1px] bg-primary-foreground group-disabled/checkbox:bg-background"
              style={{
                width: side * PILL_MAX,
                marginLeft: (-side * PILL_MAX) / 2,
                marginTop: -1,
                scaleX: pillScale,
                opacity: pillOpacity,
              }}
            />
            <svg
              viewBox={`0 0 ${String(TICK_GRID)} ${String(TICK_GRID)}`}
              fill="none"
              className="absolute inset-0 size-full text-primary-foreground group-disabled/checkbox:text-background"
            >
              <motion.path
                d={TICK_PATH}
                stroke="currentColor"
                strokeWidth={(geometry.stroke * TICK_GRID) / side}
                strokeLinecap="round"
                strokeLinejoin="round"
                style={{ pathLength: tick, opacity: tickOpacity }}
              />
            </svg>
          </motion.span>
        </CheckboxPrimitive.Indicator>
      </motion.span>
    </CheckboxPrimitive.Root>
  )
}

export interface CheckboxFieldProps extends Omit<CheckboxProps, "className"> {
  /** The visible label: names the checkbox. */
  label: ReactNode
  /** Help text under the label, linked with `aria-describedby`. */
  description?: ReactNode
  /**
   * Error message under the label. When set the box is `invalid` (destructive rim, refuse
   * kick) and the message is linked with `aria-describedby`.
   */
  error?: ReactNode
  /** Classes for the row. */
  className?: string
  /** Classes for the checkbox itself. */
  checkboxClassName?: string
}

/**
 * A checkbox with its label, description and error in one row. The whole row is the hit
 * target (at least 44 px tall for touch) and shows the box's halo on hover; the error
 * rises under the label without a bounce.
 */
export function CheckboxField({
  label,
  description,
  error,
  id: idProp,
  className,
  checkboxClassName,
  invalid,
  temperament,
  disabled,
  "aria-describedby": describedByProp,
  ...props
}: CheckboxFieldProps) {
  const m = useMotionKit(temperament)
  const autoId = useId()
  const id = idProp ?? autoId
  const hasError = error !== undefined && error !== null && error !== false
  const describedBy =
    [
      describedByProp,
      description ? `${id}-description` : undefined,
      hasError ? `${id}-error` : undefined,
    ]
      .filter(Boolean)
      .join(" ") || undefined
  const rise = cascade(m, 0, { after: 0 })

  return (
    <div
      data-slot="checkbox-field"
      data-checkbox-row
      data-disabled={disabled ? true : undefined}
      data-invalid={hasError || invalid === true ? true : undefined}
      className={cn(
        "relative flex min-h-11 items-start gap-3 rounded-xl px-3 py-2.5 transition-colors ease-out",
        "hover:bg-muted/60 data-disabled:hover:bg-transparent",
        className,
      )}
      style={{ transitionDuration: `${String(m.seconds(durations.micro))}s` }}
    >
      {/* The box sits on the first line of the label (20 px) and above the row's hit area. */}
      <span className="relative z-10 flex h-5 shrink-0 items-center">
        <Checkbox
          id={id}
          temperament={temperament}
          disabled={disabled}
          invalid={invalid ?? (hasError || undefined)}
          aria-describedby={describedBy}
          className={checkboxClassName}
          {...props}
        />
      </span>
      <div className="min-w-0 flex-1">
        <label
          htmlFor={id}
          className={cn(
            "block cursor-pointer text-sm leading-5 font-medium text-foreground",
            // Stretched over the row: a press anywhere on it toggles the box.
            "after:absolute after:inset-0 after:rounded-[inherit] after:content-['']",
            disabled && "cursor-not-allowed text-muted-foreground",
          )}
        >
          {label}
        </label>
        {description ? (
          <p id={`${id}-description`} className="mt-0.5 text-xs leading-5 text-muted-foreground">
            {description}
          </p>
        ) : null}
        <div aria-live="polite">
          <AnimatePresence initial={false}>
            {hasError ? (
              <motion.p
                key="error"
                id={`${id}-error`}
                initial={rise.initial}
                animate={rise.animate}
                exit={rise.exit}
                // Errors never bounce: the cascade's timing on the calm spring.
                transition={m.reduced ? rise.transition : m.springCalm}
                className="pointer-events-none mt-1 flex items-start gap-1.5 text-xs leading-5 text-destructive"
              >
                <svg
                  viewBox="0 0 16 16"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  aria-hidden
                  className="mt-0.5 size-4 shrink-0"
                >
                  <circle cx="8" cy="8" r="6.25" />
                  <path d="M8 5v3.5M8 11h.01" />
                </svg>
                <span className="min-w-0">{error}</span>
              </motion.p>
            ) : null}
          </AnimatePresence>
        </div>
      </div>
    </div>
  )
}
