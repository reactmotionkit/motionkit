"use client"

import {
  animate,
  AnimatePresence,
  LayoutGroup,
  motion,
  useMotionValue,
  useTransform,
} from "motion/react"
import {
  type ComponentProps,
  type ReactNode,
  useEffect,
  useEffectEvent,
  useId,
  useRef,
  useState,
} from "react"

import { useShouldAnimate } from "@/hooks/use-should-animate"
import {
  type Hop,
  hopDuration,
  hopHeight,
  hopImpact,
  hopOf,
  MAX_WALL_SQUASH,
  WALL_BULGE,
} from "@/lib/ball"
import { composeRefs } from "@/lib/compose-refs"
import type { MotionTokens, Temperament } from "@/lib/motion"
import { useMotionKit } from "@/lib/motion-kit"
import { cn } from "@/lib/utils"

/* -------------------------------------------------------------------------------------------------
 * Time
 * -----------------------------------------------------------------------------------------------*/

export type CountdownUnit = "days" | "hours" | "minutes" | "seconds"

/** An absolute instant: a `Date`, epoch milliseconds, or an ISO string with an offset. */
export type CountdownInstant = Date | number | string

const ORDER: readonly CountdownUnit[] = ["days", "hours", "minutes", "seconds"]
const UNIT_SECONDS: Record<CountdownUnit, number> = {
  days: 86_400,
  hours: 3_600,
  minutes: 60,
  seconds: 1,
}

/*
 * Below this the gap between the server's `now` and the device clock is transport time (the page
 * travelling to the browser), not a wrong clock: correcting it would add the latency to every tick.
 */
const SKEW_TOLERANCE_MS = 5_000
/* setTimeout overflows past 2^31 - 1 ms (about 24.8 days) and fires at once. */
const MAX_TIMEOUT_MS = 2_147_483_647
/* A few ms past the second boundary, so a tick never lands a hair before it and repeats. */
const TICK_SLACK_MS = 8
/* Seconds left that are spoken in the last hour: 10, 5 and 1 minute. */
const MINUTE_MARKS = [600, 300, 60] as const

function toMs(instant: CountdownInstant) {
  if (instant instanceof Date) return instant.getTime()
  if (typeof instant === "number") return instant
  return new Date(instant).getTime()
}

export interface CountdownPart {
  unit: CountdownUnit
  value: number
}

/**
 * Splits whole seconds into the chosen units, largest first. The largest unit absorbs the rest
 * (`hours` alone counts past 24); the smallest is floored.
 */
export function splitSeconds(total: number, units: readonly CountdownUnit[]): CountdownPart[] {
  const chosen = ORDER.filter((unit) => units.includes(unit))
  let rest = Math.max(0, total)
  return chosen.map((unit) => {
    const value = Math.floor(rest / UNIT_SECONDS[unit])
    rest -= value * UNIT_SECONDS[unit]
    return { unit, value }
  })
}

/**
 * The spoken threshold crossed going from `prev` to `next` seconds left, if any: each day, each
 * hour of the last day, 10, 5 and 1 minute. When a hidden tab skipped several, the latest one.
 */
export function crossedThreshold(prev: number, next: number): CountdownPart | null {
  if (next >= prev || next <= 0) return null
  const marks: number[] = MINUTE_MARKS.filter((mark) => mark >= next && mark < prev)
  const hour = Math.ceil(next / 3_600) * 3_600
  if (hour < 86_400 && hour < prev) marks.push(hour)
  const day = Math.ceil(next / 86_400) * 86_400
  if (day < prev) marks.push(day)
  // The smallest mark crossed is the most recent one.
  const mark = Math.min(...marks)
  if (!Number.isFinite(mark)) return null
  const unit: CountdownUnit =
    mark % 86_400 === 0 ? "days" : mark % 3_600 === 0 ? "hours" : "minutes"
  return { unit, value: mark / UNIT_SECONDS[unit] }
}

/* -------------------------------------------------------------------------------------------------
 * Labels
 * -----------------------------------------------------------------------------------------------*/

export interface CountdownLabels {
  /** Caption under the days tile. */
  days: string
  /** Caption under the hours tile. */
  hours: string
  /** Caption under the minutes tile. */
  minutes: string
  /** Caption under the seconds tile. */
  seconds: string
  /** Suffix of the days in the `inline` variant ("3d 04:12:09"). */
  daysShort: string
  /** Accessible name of the timer. */
  timer: string
  /** Sentence for an amount of time left: spoken at thresholds, and the timer's readable text. */
  remaining: (parts: readonly CountdownPart[]) => string
  /** Spoken when the time runs out. */
  complete: string
}

const UNIT_WORDS: Record<CountdownUnit, readonly [string, string]> = {
  days: ["day", "days"],
  hours: ["hour", "hours"],
  minutes: ["minute", "minutes"],
  seconds: ["second", "seconds"],
}

const defaultLabels: CountdownLabels = {
  days: "Days",
  hours: "Hours",
  minutes: "Minutes",
  seconds: "Seconds",
  daysShort: "d",
  timer: "Time left",
  remaining: (parts) => {
    const spoken = parts
      .filter((part) => part.value > 0)
      .map(({ unit, value }) => `${value} ${UNIT_WORDS[unit][value === 1 ? 0 : 1]}`)
    return spoken.length > 0 ? `${spoken.join(", ")} left` : "Less than a minute left"
  },
  complete: "Time is up",
}

/* -------------------------------------------------------------------------------------------------
 * Look
 * -----------------------------------------------------------------------------------------------*/

export type CountdownSize = "sm" | "md" | "lg"

const sizes: Record<
  CountdownSize,
  { root: string; caption: string; pill: string; radius: number }
> = {
  sm: {
    root: "text-xl",
    caption: "text-[10px] min-[400px]:text-[11px]",
    pill: "text-sm",
    radius: 7,
  },
  md: {
    root: "text-xl min-[400px]:text-3xl",
    caption: "text-[10px] min-[400px]:text-xs",
    pill: "text-base",
    radius: 10,
  },
  lg: {
    root: "text-2xl min-[400px]:text-4xl sm:text-5xl",
    caption: "text-[10px] min-[400px]:text-xs sm:text-sm",
    pill: "text-lg",
    radius: 14,
  },
}

/*
 * The tile is a slab lit from above: a 1px highlight on its top edge, a floor a shade darker than
 * its face (the digits land on it) and a shadow tinted by the foreground, tight then soft.
 */
const TILE =
  "relative overflow-hidden border bg-linear-to-b from-background to-muted px-[0.16em] py-[0.18em] leading-none shadow-[inset_0_1px_0_0_rgb(255_255_255/0.7),0_1px_2px_0_rgb(0_0_0/0.06),0_10px_18px_-12px_color-mix(in_oklab,var(--foreground)_45%,transparent)] dark:shadow-[inset_0_1px_0_0_rgb(255_255_255/0.08),0_1px_2px_0_rgb(0_0_0/0.4),0_12px_20px_-12px_rgb(0_0_0/0.8)]"

/* The kit's ball: primary, lit from the upper left, with a darker rim underneath. */
const BALL =
  "block size-[0.16em] origin-bottom rounded-full bg-[radial-gradient(circle_at_35%_30%,color-mix(in_oklab,var(--primary),white_45%),var(--primary)_62%)] shadow-[inset_0_-1px_0_0_rgb(0_0_0/0.18)]"

/*
 * Where a new digit starts, in digit heights above its resting place: just above the tile's
 * clipped top, so it reads as dropped in, not slid.
 */
const DROP_FROM = -1
/* The digit is fully visible once it has fallen 60% of the way (1 / 0.6 of the drop). */
const FADE_IN_RATE = 1 / 0.6
/*
 * The digit's overshoot past the floor becomes a squash. The spring overshoots a few percent of
 * the drop; 2.5x makes that read on a 30px glyph, capped by the ball's wall law.
 */
const FLOOR_SQUASH_GAIN = 2.5
/* The charge beat: the outgoing digit sinks 2px before the new one drops (MOTION.md). */
const SINK_PX = 2
/* Shortest charge, s: below 60 ms (calm) the sink would not be seen before the fade. */
const MIN_CHARGE = 0.06
/* The knock: the tile the ball lands on dips by this much and springs back. */
const KNOCK_PX = 3
/* Hop keyframes sampled per hop: enough for a smooth parabola and its landing lobes. */
const HOP_SAMPLES = 24
/* The ball's apex above where it lands, in ball widths: a hop, clear of a caption above the tiles. */
const HOP_LIFT = 1.25
/* Pending digits, before the first reading on the client. */
const DASH = "–"

/* -------------------------------------------------------------------------------------------------
 * Digit
 * -----------------------------------------------------------------------------------------------*/

function Digit({ char, enter, motion: m }: { char: string; enter: boolean; motion: MotionTokens }) {
  // Captured once: a digit is born dropping or resting, and a new digit is a new key.
  const [drop] = useState(enter && !m.reduced)
  const [fadeIn] = useState(enter && m.reduced)
  const raw = useMotionValue(drop ? DROP_FROM : 0)
  const fade = useMotionValue(fadeIn ? 0 : 1)
  const delay = m.seconds(Math.max(m.values.anticipation, MIN_CHARGE))
  const spring = m.springSmall
  const fadeTransition = m.fade

  useEffect(() => {
    // Reduced: a 120 ms fade. Otherwise action: drops in once the outgoing digit has sunk
    // (charge); settle: the overshoot squashes on the floor.
    const controls = fadeIn
      ? animate(fade, 1, fadeTransition)
      : drop
        ? animate(raw, 0, { ...spring, delay })
        : undefined
    return () => {
      controls?.stop()
    }
  }, [drop, fadeIn, raw, fade, spring, delay, fadeTransition])

  const y = useTransform(raw, (v) => `${Math.min(v, 0) * 100}%`)
  const opacity = useTransform(() =>
    Math.min(fade.get(), Math.max(0, Math.min(1, 1 + raw.get() * FADE_IN_RATE))),
  )
  const scaleY = useTransform(
    raw,
    (v) => 1 - Math.min(Math.max(v, 0) * FLOOR_SQUASH_GAIN, MAX_WALL_SQUASH),
  )
  const scaleX = useTransform(scaleY, (s) => 1 + (1 - s) * WALL_BULGE)

  return (
    <motion.span
      data-digit
      className="absolute inset-0 flex items-end justify-center"
      exit={
        char === DASH
          ? { opacity: 0, transition: { duration: 0 } }
          : m.reduced
            ? { opacity: 0, transition: m.fade }
            : {
                y: SINK_PX,
                opacity: 0,
                transition: {
                  y: { duration: delay },
                  opacity: { duration: delay, delay },
                },
              }
      }
    >
      <motion.span className="block origin-bottom" style={{ y, opacity, scaleX, scaleY }}>
        {char}
      </motion.span>
    </motion.span>
  )
}

function Slot({ char, motion: m }: { char: string; motion: MotionTokens }) {
  // "Adjust state while rendering": a slot remembers whether its digit changed since mount, so
  // the first paint (and the dashes giving way to the first reading) never animates.
  const [last, setLast] = useState(char)
  const [moved, setMoved] = useState(false)
  if (char !== last) {
    setLast(char)
    if (last !== DASH) setMoved(true)
  }
  return (
    <span className="relative inline-block w-[1ch] text-center">
      <span className="invisible">0</span>
      <AnimatePresence initial={false}>
        <Digit key={char} char={char} enter={moved} motion={m} />
      </AnimatePresence>
    </span>
  )
}

function digitsOf(value: number | null, width: number) {
  if (value === null) return Array.from({ length: width }, () => DASH)
  return String(value).padStart(width, "0").split("")
}

/* -------------------------------------------------------------------------------------------------
 * Countdown
 * -----------------------------------------------------------------------------------------------*/

export interface CountdownProps extends Omit<ComponentProps<"span">, "children"> {
  /** The instant it counts down to: a `Date`, epoch ms, or an ISO string with an offset. */
  target: CountdownInstant
  /**
   * The server's clock when the page was rendered (per request, never cached). With it the server
   * and the first client render show the same digits, and a device clock that is off by more than
   * a few seconds is corrected. Without it the first render shows dashes until the first tick.
   */
  now?: CountdownInstant
  /** Units to show, any subset. The largest absorbs the rest (`hours` alone counts past 24). */
  units?: readonly CountdownUnit[]
  /** Captions and spoken sentences, for localisation. */
  labels?: Partial<CountdownLabels>
  /** `tiles`: a tile per unit with a caption. `inline`: digits in the run of a sentence. */
  variant?: "tiles" | "inline"
  /** Size of the tiles. `inline` takes the surrounding font size instead. */
  size?: CountdownSize
  /** Leading units that run out fold into their neighbour, down to the last one. */
  shed?: boolean
  /** What the last tile becomes when the time is up. Defaults to `labels.complete`. */
  completeContent?: ReactNode
  /** Called once when the time runs out (also when the target has already passed on mount). */
  onComplete?: () => void
  /** Called at the spoken thresholds: each day, each hour of the last day, 10, 5 and 1 minute. */
  onThreshold?: (unit: CountdownUnit, value: number) => void
  /** Motion intensity (how much it moves): calm, lively or playful. Wins over `MotionKitProvider`. */
  temperament?: Temperament
}

/**
 * Time left to an absolute instant. Only the digit that changes moves: it drops in and squashes on
 * the tile floor. When a unit rolls over, the colon's ball hops onto the tile on its left and
 * knocks it: the borrow. Spent leading units fold away; at zero the last tile becomes a pill.
 */
export function Countdown({
  target,
  now,
  units = ORDER,
  labels: labelsProp,
  variant = "tiles",
  size = "md",
  shed = true,
  completeContent,
  onComplete,
  onThreshold,
  temperament,
  className,
  ref,
  ...props
}: CountdownProps) {
  const m = useMotionKit(temperament)
  const labels = { ...defaultLabels, ...labelsProp }
  const look = sizes[size]
  const tiles = variant === "tiles"
  const id = useId()

  const targetMs = toMs(target)
  const nowMs = now === undefined ? null : toMs(now)
  // Whole seconds left, rounded up so 0 lands exactly on the target. `null`: not read yet.
  const [left, setLeft] = useState<number | null>(() =>
    nowMs === null ? null : Math.max(0, Math.ceil((targetMs - nowMs) / 1000)),
  )
  const [announcement, setAnnouncement] = useState("")

  const rootRef = useRef<HTMLSpanElement>(null)
  const { inView, pageVisible, shouldAnimate } = useShouldAnimate(rootRef)
  const running = inView && pageVisible
  // Skew of the device clock, measured once per server reading (`now`).
  const offset = useRef<{ now: number | null; skew: number } | null>(null)

  // Ticks on second boundaries while on screen in a visible tab; otherwise one timer to the end,
  // so the end still arrives. Each tick reads the clock: time is recomputed, never decremented.
  useEffect(() => {
    if (offset.current?.now !== nowMs) {
      const measured = nowMs === null ? 0 : nowMs - Date.now()
      offset.current = {
        now: nowMs,
        skew: Math.abs(measured) > SKEW_TOLERANCE_MS ? measured : 0,
      }
    }
    const skew = offset.current.skew
    let timer: ReturnType<typeof setTimeout> | undefined
    const tick = () => {
      const remaining = targetMs - (Date.now() + skew)
      setLeft(Number.isFinite(remaining) ? Math.max(0, Math.ceil(remaining / 1000)) : 0)
      if (!(remaining > 0)) return
      const next = running ? (remaining % 1000 || 1000) + TICK_SLACK_MS : remaining
      timer = setTimeout(tick, Math.min(next, MAX_TIMEOUT_MS))
    }
    tick()
    return () => {
      clearTimeout(timer)
    }
  }, [targetMs, nowMs, running])

  const parts = splitSeconds(left ?? 0, units)
  const complete = left === 0
  let visible = parts
  if (shed && left !== null) {
    const first = parts.findIndex((part) => part.value > 0)
    visible = parts.slice(first === -1 ? Math.max(0, parts.length - 1) : first)
  }
  const lastMinute = left !== null && left > 0 && left < 60

  /* Thresholds, completion and the borrow hop: once per reading. */
  const previous = useRef<number | null>(left)
  const faces = useRef(new Map<CountdownUnit, HTMLElement>())
  const balls = useRef(new Map<CountdownUnit, HTMLElement>())
  const completed = useRef(false)

  const onReading = useEffectEvent((next: number) => {
    const prev = previous.current
    previous.current = next
    if (next === 0) {
      if (completed.current) return
      completed.current = true
      if (prev !== null && prev > 0) setAnnouncement(labels.complete)
      onComplete?.()
      return
    }
    if (prev === null) return
    const mark = crossedThreshold(prev, next)
    if (mark) {
      setAnnouncement(labels.remaining([mark]))
      onThreshold?.(mark.unit, mark.value)
    }
    if (!shouldAnimate || next !== prev - 1) return
    // A unit that went up borrowed from the one on its left: that colon's ball carries it.
    const before = splitSeconds(prev, units)
    splitSeconds(next, units).forEach((part, index, all) => {
      const lender = all[index - 1]
      const was = before[index]
      if (!lender || !was || part.value <= was.value || (shed && lender.value === 0)) return
      hop(balls.current.get(lender.unit), faces.current.get(lender.unit), m)
    })
  })

  useEffect(() => {
    if (left !== null) onReading(left)
  }, [left])

  const spokenNow =
    left === null
      ? ""
      : complete
        ? labels.complete
        : labels.remaining(splitSeconds(Math.floor(left / 60) * 60, units))
  const dateTime = Number.isFinite(targetMs) ? new Date(targetMs).toISOString() : undefined
  const surface = m.springCalm

  return (
    <span
      ref={composeRefs(rootRef, ref)}
      role="timer"
      aria-label={labels.timer}
      data-slot="countdown"
      data-variant={variant}
      data-complete={complete || undefined}
      className={cn(
        "relative max-w-full font-medium tabular-nums",
        tiles ? cn("inline-flex items-start", look.root) : "inline-flex items-baseline",
        className,
      )}
      {...props}
    >
      <time dateTime={dateTime} className="sr-only">
        {spokenNow}
      </time>
      <span aria-live="polite" className="sr-only">
        {announcement}
      </span>
      <LayoutGroup id={id}>
        <span
          aria-hidden
          className={cn(
            "relative inline-flex",
            tiles ? "items-start" : "items-baseline",
            lastMinute && "font-semibold text-primary",
          )}
        >
          <AnimatePresence mode="popLayout" initial={false}>
            {complete ? (
              <motion.span
                key="complete"
                layoutId={`${id}-tail`}
                transition={surface}
                style={{ borderRadius: 999 }}
                className={cn(
                  "inline-flex items-center justify-center bg-primary font-semibold text-primary-foreground shadow-[inset_0_1px_0_0_rgb(255_255_255/0.25),0_8px_18px_-10px_var(--primary)]",
                  tiles ? "h-[1.36em] px-[0.6em]" : "px-[0.5em] py-[0.05em]",
                )}
              >
                <motion.span
                  className={cn("whitespace-nowrap", tiles ? look.pill : "text-[0.85em]")}
                  initial={{ opacity: 0 }}
                  animate={{
                    opacity: 1,
                    transition: { ...m.fade, delay: m.seconds(m.values.duration / 2) },
                  }}
                >
                  {completeContent ?? labels.complete}
                </motion.span>
              </motion.span>
            ) : (
              visible.map((part, index) => {
                const tail = index === visible.length - 1
                const width = index === 0 ? Math.max(2, String(part.value).length) : 2
                const digits = digitsOf(left === null ? null : part.value, width)
                const daysInline = !tiles && part.unit === "days"
                return (
                  <motion.span
                    key={part.unit}
                    layout={m.reduced ? false : "position"}
                    transition={surface}
                    // A spent unit folds toward its neighbour, from its right edge.
                    exit={
                      m.reduced
                        ? { opacity: 0, transition: m.fade }
                        : { opacity: 0, scaleX: 0, transition: surface }
                    }
                    className={cn(
                      "inline-flex origin-right",
                      tiles ? "items-start" : "items-baseline",
                    )}
                  >
                    <span
                      className={cn("inline-flex flex-col items-center", tiles && "gap-[0.2em]")}
                    >
                      <motion.span
                        ref={(node: HTMLElement | null) => {
                          if (node) faces.current.set(part.unit, node)
                          else faces.current.delete(part.unit)
                        }}
                        layoutId={tail ? `${id}-tail` : undefined}
                        transition={surface}
                        style={tiles ? { borderRadius: look.radius } : undefined}
                        className={cn(
                          "inline-flex",
                          tiles
                            ? cn(TILE, lastMinute ? "text-primary" : "text-foreground")
                            : "overflow-hidden py-[0.08em] leading-none",
                        )}
                      >
                        {digits.map((char, at) => (
                          <Slot key={digits.length - at} char={char} motion={m} />
                        ))}
                        {daysInline && <span className="ml-[0.05em]">{labels.daysShort}</span>}
                      </motion.span>
                      {tiles && (
                        <span
                          className={cn(
                            // Narrow screens: mixed case and no tracking, so a caption is never wider than its tile.
                            "font-normal text-muted-foreground min-[400px]:tracking-wide min-[400px]:uppercase",
                            look.caption,
                          )}
                        >
                          {labels[part.unit]}
                        </span>
                      )}
                    </span>
                    {!tail &&
                      (daysInline ? (
                        <span className="inline-block w-[0.35em]" />
                      ) : (
                        <span
                          data-colon
                          className={cn(
                            "pointer-events-none relative flex flex-col items-center justify-center gap-[0.14em]",
                            tiles ? "h-[1.36em] w-[0.5em]" : "h-[0.8em] w-[0.4em] self-center",
                          )}
                        >
                          <span
                            ref={(node) => {
                              if (node) balls.current.set(part.unit, node)
                              else balls.current.delete(part.unit)
                            }}
                            className={cn(BALL, "relative z-10")}
                          />
                          <span className={BALL} />
                        </span>
                      ))}
                  </motion.span>
                )
              })
            )}
          </AnimatePresence>
        </span>
      </LayoutGroup>
    </span>
  )
}

/**
 * The borrow: the colon's top ball hops onto the top edge of the tile on its left, knocks it (the
 * tile dips and springs back) and hops home. Two hops of the kit's ball sampled into one keyframed
 * animation, so the landing squash follows the ball's wall law; no squash at calm.
 */
function hop(ball: HTMLElement | undefined, face: HTMLElement | undefined, m: MotionTokens) {
  if (!ball || !face || m.reduced) return
  const b = ball.getBoundingClientRect()
  const f = face.getBoundingClientRect()
  if (b.width === 0) return
  const dx = f.left + f.width / 2 - (b.left + b.width / 2)
  // Lift that puts the ball's bottom on the tile's top edge.
  const land = b.bottom - f.top
  const out = hopOf(m, { size: b.width, apex: land + b.width * HOP_LIFT, rest: land })
  const back = hopOf(m, { size: b.width, apex: land + b.width * HOP_LIFT, rest: 0 })
  const go = hopDuration(out)
  const total = go + hopDuration(back)
  const frames = {
    x: [] as number[],
    y: [] as number[],
    scaleX: [] as number[],
    scaleY: [] as number[],
  }
  const times: number[] = []
  const sample = (h: Hop, from: number, start: number, x0: number, x1: number) => {
    const length = hopDuration(h)
    for (let i = 0; i <= HOP_SAMPLES; i++) {
      const t = (i / HOP_SAMPLES) * length
      const height = hopHeight(h, from, t)
      const impact = hopImpact(height, h.rest, b.width)
      frames.x.push(x0 + (x1 - x0) * Math.min(1, t / h.air))
      frames.y.push(-Math.max(height, h.rest))
      frames.scaleY.push(1 - impact)
      frames.scaleX.push(1 + impact * WALL_BULGE)
      times.push(Math.min(1, (start + t) / total))
    }
  }
  sample(out, 0, 0, 0, dx)
  sample(back, land, go, dx, 0)
  animate(ball, frames, { duration: total, times, ease: "linear" })
  // The knock lands with the ball: the tile dips and comes back.
  animate(
    face,
    { y: [0, KNOCK_PX, 0] },
    {
      duration: m.seconds(m.values.duration),
      delay: out.air,
      times: [0, 0.25, 1],
      ease: "easeOut",
    },
  )
}
