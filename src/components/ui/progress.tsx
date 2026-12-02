"use client"

import * as ProgressPrimitive from "@radix-ui/react-progress"
import {
  motion,
  type MotionValue,
  type Transition,
  useInView,
  useMotionValue,
  useMotionValueEvent,
  useTransform,
} from "motion/react"
import {
  type ComponentProps,
  type CSSProperties,
  type ReactNode,
  type RefObject,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react"

import { useShouldAnimate } from "@/hooks/use-should-animate"
import { durations, type Temperament } from "@/lib/motion"
import { useMotionKit } from "@/lib/motion-kit"
import { usePill } from "@/lib/pill"
import { cn } from "@/lib/utils"

type MotionKit = ReturnType<typeof useMotionKit>

export type ProgressVariant = "bar" | "meter" | "ring"
export type ProgressSize = "sm" | "md"
export type ProgressTone = "default" | "success" | "warning" | "destructive" | "neutral"

/*
 * One indeterminate trip, end to end, in seconds: slow enough to read as waiting, not as
 * an alarm. The pill's spring is longer than the trip (1.3x, trailing edge 1.35x more), so
 * it turns back while still moving: it never parks at a wall. It aims 6% past each wall
 * (clamped to the track) so it still touches the wall before turning. No bounce: the
 * stretch comes from the trailing edge, and a bounce at the wall would read as a stall.
 */
const INDETERMINATE_TRIP = 1.8
const TRIP_SPRING_SHARE = 1.3
const TRIP_OVERRUN = 0.06

/* Share of the track the indeterminate pill covers (bar) or of the circle (ring). */
const INDETERMINATE_LENGTH = 0.3
const RING_INDETERMINATE_LENGTH = 0.25

/*
 * Wall squash at 100%: the ball's formula (overflow / ball diameter, capped at a third,
 * the kept volume bulging across by 0.6 of it). The fill stays a whole pill inside the
 * track's outline; the overshoot of its end past the wall squashes the ball that rounds
 * out of the tip there, against the wall.
 */
const MAX_WALL_SQUASH = 0.35
const WALL_BULGE = 0.6

/* Off meter segments wait at 30% of their width, so lighting one reads as growing from the left. */
const OFF_SEGMENT_SCALE = 0.3

/* Below half a pixel (bar) or 0.2% of the circle (ring) the fill is not drawn: no dot at 0. */
const MIN_FILL_PX = 0.5
const MIN_ARC = 0.002

/* The fill counts as landed on the wall within half a percent of the track. */
const LANDED = 0.995

/* The check starts tracing at 35% of the ball's spring, as secondary parts do (beats). */
const TRACE_SHARE = 0.35

const geometry = {
  sm: { track: 6, ball: 16, ring: 40, stroke: 4 },
  md: { track: 10, ball: 20, ring: 64, stroke: 6 },
} as const

const toneColor: Record<ProgressTone, string> = {
  default: "var(--primary)",
  success: "var(--success)",
  warning: "var(--warning)",
  destructive: "var(--destructive)",
  neutral: "var(--muted-foreground)",
}

/* Light yellow on a light track needs a rim to reach 3:1 as a non-text indicator. */
const WARNING_RIM = "color-mix(in oklch, var(--warning) 60%, var(--foreground))"

const TRACK_CLASS =
  "bg-muted shadow-[inset_0_1px_2px_0_rgb(0_0_0/0.14),inset_0_0_0_1px_rgb(0_0_0/0.04)] dark:bg-foreground/12 dark:shadow-[inset_0_1px_2px_0_rgb(0_0_0/0.4),inset_0_0_0_1px_rgb(255_255_255/0.08)]"
const FILL_CLASS =
  "bg-(--progress-tone) shadow-[0_1px_6px_-1px_color-mix(in_oklch,var(--progress-tone)_40%,transparent),inset_0_1px_0_0_rgb(255_255_255/0.28),inset_0_0_0_1px_var(--progress-rim)] transition-[background-color,box-shadow] ease-out"

function toneStyle(tone: ProgressTone, m: MotionKit): CSSProperties {
  return {
    "--progress-tone": toneColor[tone],
    "--progress-rim": tone === "warning" ? WARNING_RIM : "transparent",
    transitionDuration: `${String(m.seconds(durations.standard))}s`,
  } as CSSProperties
}

/** Crossfade in two halves: the old text leaves, then the new one arrives (never overlapping). */
function swap(shown: boolean, m: MotionKit): CSSProperties {
  const half = m.seconds(durations.standard) / 2
  return {
    opacity: shown ? 1 : 0,
    transition: `opacity ${String(half)}s ease-out ${String(shown ? half : 0)}s`,
  }
}

function percent(value: number, max: number) {
  return `${String(Math.round((value / max) * 100))}%`
}

export interface ProgressProps extends Omit<
  ComponentProps<typeof ProgressPrimitive.Root>,
  "value" | "max" | "children"
> {
  /** Current value; `null` is indeterminate (a pill travels the track). */
  value?: number | null
  /** Maximum value. */
  max?: number
  /** Shape: a bar, a segmented capacity meter or a ring. */
  variant?: ProgressVariant
  /** Track height (6 or 10 px) and ring diameter (40 or 64 px). */
  size?: ProgressSize
  /** Fill color. `neutral` reads as paused, `destructive` as failed. */
  tone?: ProgressTone
  /** Visible label; becomes the accessible name. */
  label?: ReactNode
  /** Show the value text. Defaults to `true` when there is a label. */
  showValue?: boolean
  /** Visible value text. Defaults to a percentage ("64%"). */
  formatValue?: (value: number, max: number) => ReactNode
  /** Value text once complete. */
  completeLabel?: ReactNode
  /** Show the ball with a check at 100% (`bar`, `ring`). */
  showComplete?: boolean
  /** Fires once each time `value` reaches `max`. */
  onComplete?: () => void
  /** Number of segments (`meter`). */
  segments?: number
  /** Fraction of `max` from which the `meter` turns `warning`. */
  warningAt?: number
  /** Fraction of `max` from which the `meter` turns `destructive`. */
  dangerAt?: number
  /** Announce 25% steps and completion in a polite live region. */
  announce?: boolean
  /** Motion intensity (how much it moves): calm, lively or playful. Wins over `MotionKitProvider`. */
  temperament?: Temperament
}

/**
 * Progress bar, segmented meter and ring on Radix Progress. The fill is a pill whose tip
 * leads on the temperament's spring; at 100% the tip squashes on the wall and a ball with
 * a traced check lands at the end. Indeterminate is a pill that stretches and contracts as
 * it travels, paused off screen and in hidden tabs.
 */
export function Progress({
  value = null,
  max = 100,
  variant = "bar",
  size = "md",
  tone = "default",
  label,
  showValue,
  formatValue = percent,
  completeLabel = "Done",
  showComplete = true,
  onComplete,
  segments = 10,
  warningAt = 0.8,
  dangerAt = 0.95,
  announce = false,
  getValueLabel,
  temperament,
  className,
  ref,
  ...props
}: ProgressProps) {
  const m = useMotionKit(temperament)
  const labelId = useId()
  const rootRef = useRef<HTMLDivElement>(null)
  // First draw on viewport entry (once): until then the fill rests at 0.
  const inView = useInView(rootRef, { once: true })

  const safeMax = max > 0 ? max : 100
  const indeterminate = value === null || !Number.isFinite(value)
  const clamped = indeterminate ? 0 : Math.min(Math.max(value, 0), safeMax)
  const fraction = clamped / safeMax
  const complete = !indeterminate && clamped >= safeMax
  // The row always reserves the ball's height, whatever the tone, so nothing shifts.
  const withBall = showComplete && variant !== "meter"
  const valueVisible = showValue ?? label != null

  // The bar and ring report when the fill reaches the wall; the meter has no ball.
  const [landed, setLanded] = useState(false)
  if (!complete && landed) setLanded(false)
  // The meter has no completion mark: at `max` it keeps showing its value.
  const shownComplete = complete && variant !== "meter" && (landed || !withBall)

  const fired = useRef(false)
  useEffect(() => {
    if (!complete) {
      fired.current = false
      return
    }
    if (fired.current) return
    fired.current = true
    onComplete?.()
  }, [complete, onComplete])

  const ariaLabel = props["aria-label"]
  const ariaLabelledBy = props["aria-labelledby"]
  useEffect(() => {
    if (process.env.NODE_ENV === "production") return
    if (label == null && !ariaLabel && !ariaLabelledBy) {
      console.warn("Progress: pass `label` or `aria-label` so the progress bar has a name.")
    }
  }, [label, ariaLabel, ariaLabelledBy])

  const valueText = (
    <span className="inline-grid shrink-0 text-[13px] text-muted-foreground tabular-nums">
      <span
        className="col-start-1 row-start-1 flex items-center justify-end gap-1.5"
        style={swap(!shownComplete, m)}
        aria-hidden={shownComplete || undefined}
      >
        {tone === "destructive" ? (
          <span aria-hidden className="size-2 shrink-0 rounded-full bg-destructive" />
        ) : null}
        {indeterminate ? null : formatValue(clamped, safeMax)}
      </span>
      <span
        className="col-start-1 row-start-1 text-right"
        style={swap(shownComplete, m)}
        aria-hidden={!shownComplete || undefined}
      >
        {completeLabel}
      </span>
    </span>
  )

  const labelNode =
    label == null ? null : (
      <span id={labelId} className="min-w-0 truncate text-[13px] text-foreground">
        {label}
      </span>
    )

  const target = inView ? fraction : 0
  const shared = { m, size, tone, indeterminate, target, complete }

  return (
    <div
      data-slot="progress"
      data-variant={variant}
      className={cn(
        variant === "ring" ? "inline-flex items-center gap-3" : "flex w-full flex-col gap-2",
        className,
      )}
    >
      {variant !== "ring" && (labelNode || valueVisible) ? (
        <div className="flex min-h-5 items-center justify-between gap-3">
          {labelNode ?? <span />}
          {valueVisible ? valueText : null}
        </div>
      ) : null}
      <ProgressPrimitive.Root
        ref={(node: HTMLDivElement | null) => {
          rootRef.current = node
          if (typeof ref === "function") ref(node)
          else if (ref) ref.current = node
        }}
        value={indeterminate ? null : clamped}
        max={safeMax}
        getValueLabel={getValueLabel ?? ((v, mx) => percent(v, mx))}
        aria-labelledby={label == null ? undefined : labelId}
        className={cn("relative", variant === "ring" ? "shrink-0" : "w-full")}
        {...props}
      >
        {variant === "bar" ? (
          <BarTrack {...shared} withBall={withBall} landed={landed} onLanded={setLanded} />
        ) : variant === "meter" ? (
          <MeterTrack
            {...shared}
            segments={Math.max(1, Math.round(segments))}
            warningAt={warningAt}
            dangerAt={dangerAt}
          />
        ) : (
          <RingTrack
            {...shared}
            withBall={withBall}
            landed={landed}
            onLanded={setLanded}
            centre={
              indeterminate ? null : (
                <span className="inline-grid">
                  <span className="col-start-1 row-start-1" style={swap(!shownComplete, m)}>
                    {formatValue(clamped, safeMax)}
                  </span>
                  <span className="col-start-1 row-start-1" style={swap(shownComplete, m)}>
                    {completeLabel}
                  </span>
                </span>
              )
            }
          />
        )}
      </ProgressPrimitive.Root>
      {variant === "ring" && labelNode ? (
        <div className="flex min-w-0 flex-col gap-0.5">{labelNode}</div>
      ) : null}
      {announce ? (
        <Announcer
          label={label}
          fraction={fraction}
          indeterminate={indeterminate}
          complete={complete && variant !== "meter"}
          completeLabel={completeLabel}
          failed={tone === "destructive"}
        />
      ) : null}
    </div>
  )
}

/* -------------------------------------------------------------------------------------------------
 * Shared pieces
 * -----------------------------------------------------------------------------------------------*/

interface TrackProps {
  m: MotionKit
  size: ProgressSize
  tone: ProgressTone
  indeterminate: boolean
  target: number
  complete: boolean
}

/**
 * Charge beat: on a value change the tip lights for the anticipation's length before the
 * fill moves. Returns the target the fill should chase and whether the tip is lit.
 */
function useCharged(target: number, m: MotionKit) {
  const [chased, setChased] = useState(target)
  // The first draw and reduced motion move at once: there is nothing to charge from.
  if (target !== chased && (m.reduced || chased === 0)) setChased(target)
  const lit = chased !== target && !m.reduced
  useEffect(() => {
    if (target === chased) return
    const timer = setTimeout(
      () => {
        setChased(target)
      },
      m.seconds(m.values.anticipation) * 1000,
    )
    return () => {
      clearTimeout(timer)
    }
  }, [target, chased, m])
  return { chased, lit }
}

/** Alternating legs of the indeterminate loop, paused off screen, in hidden tabs, reduced. */
function useLeg(active: boolean, ref: RefObject<Element | null>, m: MotionKit) {
  const { shouldAnimate } = useShouldAnimate(ref)
  const [leg, setLeg] = useState(0)
  const running = active && shouldAnimate && !m.reduced
  useEffect(() => {
    if (!running) return
    const next = () => {
      setLeg((current) => current + 1)
    }
    // The first trip leaves at once, then one trip per INDETERMINATE_TRIP.
    const first = setTimeout(next, 0)
    const timer = setInterval(next, m.seconds(INDETERMINATE_TRIP) * 1000)
    return () => {
      clearTimeout(first)
      clearInterval(timer)
    }
  }, [running, m])
  const tripSpring = useMemo<Transition>(
    () => ({
      type: "spring",
      visualDuration: m.seconds(INDETERMINATE_TRIP * TRIP_SPRING_SHARE),
      bounce: 0,
    }),
    [m],
  )
  return { leg, tripSpring }
}

function CompleteBall({
  m,
  diameter,
  show,
  origin,
  style,
  squash,
}: {
  m: MotionKit
  diameter: number
  show: boolean
  origin: string
  style?: CSSProperties
  /** Wall squash (0 to `MAX_WALL_SQUASH`), from the fill's overshoot past the wall. */
  squash?: MotionValue<number>
}) {
  const traceDelay = m.reduced ? 0 : m.seconds(m.values.duration * TRACE_SHARE)
  const none = useMotionValue(0)
  const impact = squash ?? none
  const along = useTransform(impact, (v) => 1 - v)
  const across = useTransform(impact, (v) => 1 + v * WALL_BULGE)
  return (
    <motion.span
      aria-hidden
      className="pointer-events-none absolute"
      style={{
        width: diameter,
        height: diameter,
        transformOrigin: origin,
        scaleX: along,
        scaleY: across,
        ...style,
      }}
    >
      <motion.span
        data-slot="progress-complete"
        data-state={show ? "visible" : "hidden"}
        className="absolute inset-0 flex items-center justify-center rounded-full bg-success shadow-[0_0_0_1px_color-mix(in_oklch,var(--success)_75%,var(--foreground)),0_2px_8px_-2px_color-mix(in_oklch,var(--success)_60%,transparent),inset_0_1px_0_0_rgb(255_255_255/0.35)]"
        style={{ transformOrigin: origin }}
        initial={false}
        animate={
          m.reduced
            ? { opacity: show ? 1 : 0, scale: 1 }
            : { opacity: show ? 1 : 0, scale: show ? 1 : 0.4 }
        }
        transition={m.reduced ? m.fade : m.springSmall}
      >
        <svg viewBox="0 0 16 16" fill="none" className="size-[70%] text-white dark:text-background">
          <motion.path
            d="M4.5 8.4 L7 10.8 L11.6 5.6"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            initial={false}
            animate={{ pathLength: show ? 1 : 0 }}
            transition={
              m.reduced
                ? { duration: 0 }
                : show
                  ? { ...m.tween, delay: traceDelay }
                  : { duration: m.seconds(durations.micro) }
            }
          />
        </svg>
      </motion.span>
    </motion.span>
  )
}

/**
 * Reports when the fill reaches the wall: the ball rounds out of the tip there, squashed by
 * whatever overshoot is left.
 */
function useLanding(
  end: MotionValue<number>,
  complete: boolean,
  target: number,
  onLanded: (landed: boolean) => void,
) {
  const [reached, setReached] = useState(false)
  if (reached && !(complete && target >= 1)) setReached(false)
  useMotionValueEvent(end, "change", (e) => {
    if (complete && target >= 1 && e >= LANDED && !reached) setReached(true)
  })
  const atWall = complete && target >= 1 && (reached || end.get() >= LANDED)
  useEffect(() => {
    if (atWall) onLanded(true)
  }, [atWall, onLanded])
}

/* -------------------------------------------------------------------------------------------------
 * Bar
 * -----------------------------------------------------------------------------------------------*/

function BarTrack({
  m,
  size,
  tone,
  indeterminate,
  target,
  complete,
  withBall,
  landed,
  onLanded,
}: TrackProps & { withBall: boolean; landed: boolean; onLanded: (landed: boolean) => void }) {
  const g = geometry[size]
  const trackRef = useRef<HTMLDivElement>(null)
  const width = useMotionValue(0)
  useEffect(() => {
    const node = trackRef.current
    if (!node) return
    width.set(node.offsetWidth)
    const observer = new ResizeObserver(() => {
      width.set(node.offsetWidth)
    })
    observer.observe(node)
    return () => {
      observer.disconnect()
    }
  }, [width])

  const { chased, lit } = useCharged(target, m)
  const { leg, tripSpring } = useLeg(indeterminate, trackRef, m)

  const still = indeterminate && m.reduced
  const [start, end] = indeterminate
    ? still
      ? [0.5 - INDETERMINATE_LENGTH / 2, 0.5 + INDETERMINATE_LENGTH / 2]
      : leg % 2 === 0
        ? [-TRIP_OVERRUN, INDETERMINATE_LENGTH - TRIP_OVERRUN]
        : [1 - INDETERMINATE_LENGTH + TRIP_OVERRUN, 1 + TRIP_OVERRUN]
    : [0, chased]
  const pill = usePill({
    start,
    end,
    motion: m,
    transition: indeterminate && !m.reduced ? tripSpring : undefined,
  })
  useLanding(pill.end, complete, chased, onLanded)

  const x = useTransform([pill.start, width], ([s, w]) => Math.max(0, s as number) * (w as number))
  const fillWidth = useTransform(
    [pill.start, pill.end, width],
    ([s, e, w]) => Math.max(0, Math.min(e as number, 1) - Math.max(0, s as number)) * (w as number),
  )
  const impact = useTransform([pill.end, width], ([e, w]) => {
    const overflow = Math.max(0, (e as number) - 1) * (w as number)
    return Math.min(overflow / g.ball, MAX_WALL_SQUASH)
  })
  const visible = useTransform(fillWidth, (w) => (w > MIN_FILL_PX ? 1 : 0))

  return (
    <div
      className="relative flex items-center"
      style={{ height: withBall ? g.ball : g.track, ...toneStyle(tone, m) }}
    >
      <div
        ref={trackRef}
        data-slot="progress-track"
        className={cn("relative w-full rounded-full", TRACK_CLASS)}
        style={{ height: g.track }}
      >
        <motion.div
          aria-hidden
          data-slot="progress-fill"
          /*
           * The edges are clamped to the track, so the pill never leaves its outline. It moves
           * by `x` but sizes by `width`, not `scaleX`: scaling would stretch the round ends into
           * ovals; one width per frame on a single absolutely positioned element is cheap.
           */
          className={cn("absolute inset-y-0 left-0 rounded-full", FILL_CLASS)}
          style={{
            x,
            width: fillWidth,
            opacity: visible,
            ...(still
              ? {
                  backgroundImage:
                    "linear-gradient(90deg, color-mix(in oklch, var(--progress-tone) 45%, transparent), var(--progress-tone) 50%, color-mix(in oklch, var(--progress-tone) 45%, transparent))",
                  backgroundColor: "transparent",
                }
              : null),
          }}
        >
          {/* Charge: the tip lights for the anticipation before the fill moves (2 px in, so the 1 px line sits inside the round tip). */}
          <span
            className="absolute inset-y-[2px] right-[2px] w-px rounded-full bg-primary-foreground/50 transition-opacity"
            style={{ opacity: lit ? 1 : 0, transitionDuration: "0s" }}
          />
        </motion.div>
      </div>
      {withBall ? (
        <CompleteBall
          m={m}
          diameter={g.ball}
          show={complete && landed && tone !== "destructive"}
          origin="right center"
          style={{ right: 0, top: 0 }}
          squash={impact}
        />
      ) : null}
    </div>
  )
}

/* -------------------------------------------------------------------------------------------------
 * Meter
 * -----------------------------------------------------------------------------------------------*/

function MeterTrack({
  m,
  size,
  tone,
  indeterminate,
  target,
  segments,
  warningAt,
  dangerAt,
}: TrackProps & { segments: number; warningAt: number; dangerAt: number }) {
  const g = geometry[size]
  // The last segment lights only when full: a meter at 48 of 50 must not read as full.
  const lit =
    indeterminate || target <= 0
      ? 0
      : target >= 1
        ? segments
        : Math.min(segments - 1, Math.max(1, Math.floor(target * segments)))
  // Where the last change started from: the cascade runs from there toward `lit`.
  const [trip, setTrip] = useState({ lit, from: 0 })
  if (trip.lit !== lit) setTrip({ lit, from: trip.lit })
  const from = trip.lit !== lit ? trip.lit : trip.from

  const level: ProgressTone =
    tone !== "default"
      ? tone
      : target >= dangerAt
        ? "destructive"
        : target >= warningAt
          ? "warning"
          : "default"

  return (
    <div className="flex w-full gap-0.5" style={{ height: g.track, ...toneStyle(level, m) }}>
      {Array.from({ length: segments }, (_, i) => {
        const on = i < lit
        // Segments light in a cascade toward the value; turning off runs from the top down.
        const order = on ? i - from : from - 1 - i
        const delay = m.staggerDelay(Math.max(0, order))
        // The tint runs from the top lit segment down.
        const tintDelay = m.staggerDelay(Math.max(0, lit - 1 - i))
        return (
          <span
            key={i}
            data-slot="progress-segment"
            data-state={on ? "on" : "off"}
            className={cn("relative h-full flex-1 overflow-hidden rounded-full", TRACK_CLASS)}
          >
            <motion.span
              aria-hidden
              data-slot="progress-segment-fill"
              className={cn("absolute inset-0 origin-left rounded-full", FILL_CLASS)}
              style={{ transitionDelay: `${String(tintDelay)}s` }}
              initial={false}
              animate={
                m.reduced
                  ? { opacity: on ? 1 : 0, scaleX: 1 }
                  : { opacity: on ? 1 : 0, scaleX: on ? 1 : OFF_SEGMENT_SCALE }
              }
              transition={m.reduced ? m.fade : { ...m.tween, delay }}
            />
          </span>
        )
      })}
    </div>
  )
}

/* -------------------------------------------------------------------------------------------------
 * Ring
 * -----------------------------------------------------------------------------------------------*/

function RingTrack({
  m,
  size,
  tone,
  indeterminate,
  target,
  complete,
  withBall,
  landed,
  onLanded,
  centre,
}: TrackProps & {
  withBall: boolean
  landed: boolean
  onLanded: (landed: boolean) => void
  centre: ReactNode
}) {
  const g = geometry[size]
  const ringRef = useRef<HTMLDivElement>(null)
  const { chased } = useCharged(target, m)
  const { leg, tripSpring } = useLeg(indeterminate, ringRef, m)
  // Indeterminate: a quarter arc travels around, half a turn per trip, always forward.
  const [start, end] = indeterminate
    ? m.reduced
      ? [0, RING_INDETERMINATE_LENGTH]
      : [leg * 0.5, leg * 0.5 + RING_INDETERMINATE_LENGTH]
    : // Back to a value: the arc restarts from the next top (whole turns), never rewinds.
      [Math.ceil(leg * 0.5), Math.ceil(leg * 0.5) + chased]
  const pill = usePill({
    start,
    end,
    motion: m,
    transition: indeterminate && !m.reduced ? tripSpring : undefined,
  })
  // The ring lands when its arc, not its rotation, closes the circle.
  const arc = useTransform([pill.start, pill.end], ([a, b]) => (b as number) - (a as number))
  useLanding(arc, complete, chased, onLanded)

  const radius = (g.ring - g.stroke) / 2
  const pathLength = useTransform([pill.start, pill.end], ([s, e]) =>
    Math.min(1, Math.max(0, (e as number) - Math.max(0, s as number))),
  )
  const rotate = useTransform(pill.start, (s) => Math.max(0, s) * 360 - 90)
  const visible = useTransform(pathLength, (p) => (p > MIN_ARC ? 1 : 0))

  return (
    <div
      ref={ringRef}
      className="relative"
      style={{ width: g.ring, height: g.ring, ...toneStyle(tone, m) }}
    >
      <svg
        aria-hidden
        viewBox={`0 0 ${String(g.ring)} ${String(g.ring)}`}
        className="size-full overflow-visible"
      >
        <circle
          cx={g.ring / 2}
          cy={g.ring / 2}
          r={radius}
          fill="none"
          strokeWidth={g.stroke}
          className="stroke-muted dark:stroke-foreground/12"
        />
        <motion.circle
          data-slot="progress-fill"
          cx={g.ring / 2}
          cy={g.ring / 2}
          r={radius}
          fill="none"
          strokeWidth={g.stroke}
          strokeLinecap="round"
          className="stroke-(--progress-tone) drop-shadow-[0_1px_3px_color-mix(in_oklch,var(--progress-tone)_45%,transparent)] transition-[stroke] ease-out"
          style={{
            pathLength,
            opacity: visible,
            rotate,
            originX: "50%",
            originY: "50%",
            transformBox: "fill-box",
          }}
        />
      </svg>
      <span
        className={cn(
          "absolute inset-0 flex items-center justify-center font-medium text-foreground tabular-nums",
          size === "sm" ? "text-[10px]" : "text-[13px]",
        )}
      >
        {centre}
      </span>
      {withBall ? (
        <CompleteBall
          m={m}
          diameter={g.ball}
          show={complete && landed && tone !== "destructive"}
          origin="center"
          style={{ left: (g.ring - g.ball) / 2, top: (g.stroke - g.ball) / 2 }}
        />
      ) : null}
    </div>
  )
}

/* -------------------------------------------------------------------------------------------------
 * Announcements
 * -----------------------------------------------------------------------------------------------*/

function Announcer({
  label,
  fraction,
  indeterminate,
  complete,
  completeLabel,
  failed,
}: {
  label: ReactNode
  fraction: number
  indeterminate: boolean
  complete: boolean
  completeLabel: ReactNode
  failed: boolean
}) {
  const step = indeterminate ? -1 : Math.floor(fraction * 4)
  const name = typeof label === "string" ? `${label} ` : ""
  const done = typeof completeLabel === "string" ? completeLabel : "complete"
  // Only quarter steps and completion change the message, never every value.
  const [message, setMessage] = useState("")
  // A failure is announced once, with where it stopped; then the message holds.
  const next = failed
    ? `${name}failed at ${String(Math.round(fraction * 100))}%`
    : step <= 0
      ? message
      : complete
        ? `${name}${done}`
        : `${name}${String(step * 25)}%`
  if (next !== message) setMessage(next)
  return (
    <span role="status" aria-live="polite" className="sr-only">
      {message}
    </span>
  )
}
