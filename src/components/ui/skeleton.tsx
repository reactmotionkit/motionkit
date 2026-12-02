"use client"

import { AnimatePresence, motion, PresenceContext, useIsPresent } from "motion/react"
import {
  Children,
  cloneElement,
  type ComponentProps,
  createContext,
  type CSSProperties,
  isValidElement,
  type ReactNode,
  type RefObject,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react"

import { useShouldAnimate } from "@/hooks/use-should-animate"
import { cascade, reflow } from "@/lib/beats"
import { composeRefs } from "@/lib/compose-refs"
import { durations, easings, type MotionTokens, type Temperament } from "@/lib/motion"
import { useMotionKit, useMotionKitSettings } from "@/lib/motion-kit"
import { cn } from "@/lib/utils"

/* -------------------------------------------------------------------------------------------------
 * Named numbers
 * -----------------------------------------------------------------------------------------------*/

/*
 * One sweep of light every 2.2 s: slow enough to stay in the background of a page that waits.
 * The band crosses the field at an even speed in the first 85% of the cycle and rests for the
 * last 15%: an eased crossing spends most of its time outside the placeholders and is rarely
 * seen at all.
 */
const SWEEP_CYCLE = 2.2
/* The band is 40% of the field it crosses, kept between 128 and 352 px so it reads as one light. */
const BAND_SHARE = 0.4
const BAND_MIN = 128
const BAND_MAX = 352
/*
 * A refetch shorter than this keeps the old content on screen: a fast response never
 * flashes placeholders. A first load shows them at once (the space is empty anyway).
 */
const MIN_VISIBLE = 0.3
/*
 * The put-down: each slot lands with a sink of `squash × PUT_DOWN` (1% at lively, 2% at
 * playful) and springs back, the beat of something set on a table. Skipped at calm, where
 * 1.5% × 0.2 would be invisible.
 */
const PUT_DOWN = 0.2
/* Unmatched placeholders leave in the first 40% of the morph, as every one-side part does. */
const EXIT_SHARE = 0.4
/*
 * The hand-over, one timeline per slot in fractions of the temperament's duration. The pill
 * stretches to the width of the text it stands for (0 to 55%), dissolves there (55% to 75%),
 * and only then the text fades in (75% to 100%): no frame shows a line on top of a pill.
 */
const STRETCH = 0.55
const DISSOLVE = 0.2
/*
 * A number that arrives counts up from 0 for 1.6 morph durations from the moment it starts to
 * fade in (0.64 s at lively): long enough for the eye to catch the digits landing, short enough
 * to be over before the next row of the cascade has settled.
 */
const ROLL = 1.6

/* Glyph height of each text size: the pill sits centered in the line box it reserves. */
const TEXT = {
  xs: { line: 16, pill: 8 },
  sm: { line: 20, pill: 10 },
  base: { line: 24, pill: 12 },
} as const
export type SkeletonTextSize = keyof typeof TEXT

const AVATAR = { sm: 24, md: 32, lg: 40 } as const
export type SkeletonAvatarSize = keyof typeof AVATAR

/* Widths of consecutive text lines: full, nearly full, and a short last line. */
const LINE_PATTERN = ["100%", "92%", "60%"] as const
/* Pill widths of table cells, column by column, so rows do not read as a grid of equal bars. */
const CELL_PATTERN = ["70%", "55%", "45%", "60%", "40%"] as const

/*
 * Placeholder look: `muted-foreground` laid over whatever surface the block sits on (an alpha
 * mix, so it follows the page, a card or a muted panel in any theme), a 1px ink rim at 6% and
 * an inner top highlight. The share is the smallest that keeps the shape at 3:1 against its
 * surface (WCAG 1.4.11, the placeholders carry the layout) with margin, also under the light
 * sweep: 82% in light themes (4.1:1 on the background, 3.8:1 on `muted`), 62% in dark ones
 * (3.5:1, 3.4:1), measured on the default shadcn-like tokens. No outer shadow: placeholders sit in the page, they do not float.
 */
const LOOK =
  "bg-[color-mix(in_srgb,var(--muted-foreground)_82%,transparent)] dark:bg-[color-mix(in_srgb,var(--muted-foreground)_62%,transparent)] [--skeleton-rim:color-mix(in_oklch,var(--foreground)_6%,transparent)] [--skeleton-highlight:rgb(255_255_255/0.3)] dark:[--skeleton-highlight:rgb(255_255_255/0.06)]"
const RIM_CLASS = "shadow-[0_0_0_1px_var(--skeleton-rim),inset_0_1px_0_0_var(--skeleton-highlight)]"

/*
 * The sweep crosses the whole field (the outermost `Skeleton.Root`, else the viewport):
 * each band is offset by its block's left edge in the field (`--skeleton-x`) and every
 * animation is pinned to the document's time origin, so one band of light crosses all
 * the placeholders together. Before hydration the OS reduced-motion setting hides it.
 */
const CSS = `@keyframes mk-skeleton-sweep{0%{transform:translateX(calc(-1*var(--skeleton-band,12rem) - var(--skeleton-x,0px)))}85%,100%{transform:translateX(calc(var(--skeleton-travel,100vw) - var(--skeleton-x,0px)))}}
@media (prefers-reduced-motion:reduce){[data-skeleton-motion=user][data-slot=skeleton-shine]{display:none}}`

const px = (value: number | string) => (typeof value === "number" ? `${String(value)}px` : value)

const subscribeNothing = () => () => undefined
const isClient = () => true
const isServer = () => false

/* -------------------------------------------------------------------------------------------------
 * Root context
 * -----------------------------------------------------------------------------------------------*/

export interface SkeletonColumn {
  /** Track width: px number or any CSS grid track (`"1fr"`, `"minmax(6rem,1fr)"`). */
  width: number | string
  /** `end` for numbers: the pill and the value sit on the right edge. */
  align?: "start" | "end"
  /** Column header text; the header shows a short pill when omitted. */
  header?: ReactNode
}

interface RootValue {
  /** Placeholders are showing (loading has lasted `MIN_VISIBLE`, or was there at mount). */
  shown: boolean
  sweep: boolean
  motion: MotionTokens
  field: RefObject<HTMLDivElement | null>
  columns?: SkeletonColumn[]
  roll: boolean
}

const RootContext = createContext<RootValue | null>(null)

/* What a slot tells the content it is handing over to: whether and when numbers roll. */
interface SlotValue {
  roll: boolean
  delay: number
  duration: number
}

const SlotContext = createContext<SlotValue | null>(null)

/* The outermost root around a block: the one field a sweep crosses. */
function outermostField(node: Element) {
  let field = node.parentElement?.closest("[data-skeleton-field]") ?? null
  let next = field?.parentElement?.closest("[data-skeleton-field]") ?? null
  while (next) {
    field = next
    next = field.parentElement?.closest("[data-skeleton-field]") ?? null
  }
  return field
}

/* The cascade units of a root in reading order: every `Skeleton.Item`, and slots outside one. */
function cascadeUnits(field: Element) {
  const units: Element[] = []
  for (const slot of field.querySelectorAll("[data-skeleton-slot]")) {
    const item = slot.closest("[data-skeleton-item]")
    const unit = item && field.contains(item) ? item : slot
    if (!units.includes(unit)) units.push(unit)
  }
  return units
}

/* -------------------------------------------------------------------------------------------------
 * Shine: the shared sweep
 * -----------------------------------------------------------------------------------------------*/

/*
 * The band's light. Light themes: white at 12% lifts the dense fill by a clear step (1.24:1
 * against the fill) while the block stays at 3:1 or more on its surface at the band's centre
 * (3.3:1 on the background, 3.1:1 on `muted`): lightening lowers contrast in light themes.
 * Dark themes: the brand at 26%, a tinted light of about the same step on the dark fill (the
 * brand's dark value is lighter than the fill, so the band still lifts and adds contrast): the
 * waiting page carries the product's colour instead of a grey shimmer.
 * The band only crosses placeholders: it is removed before the content fades in, so it
 * never sits over real text.
 */
const BAND_LIGHT =
  "bg-linear-to-r from-transparent via-white/[0.12] to-transparent dark:via-[color-mix(in_oklch,var(--brand)_26%,transparent)]"

function Shine({ temperament }: { temperament?: Temperament }) {
  const root = useContext(RootContext)
  const m = useMotionKit(temperament ?? root?.motion.temperament)
  const { reducedMotion: policy } = useMotionKitSettings()
  // The still frame over the block is what is watched: the band itself spends most of the
  // cycle outside the block, clipped, and would read as off screen and pause for good.
  const frameRef = useRef<HTMLSpanElement>(null)
  const bandRef = useRef<HTMLSpanElement>(null)
  const { inView, pageVisible } = useShouldAnimate(frameRef)
  // Server HTML keeps moving (it may be a loading.tsx fallback); pausing starts once mounted.
  const mounted = useSyncExternalStore(subscribeNothing, isClient, isServer)
  const running = !mounted || (inView && pageVisible)
  const cycle = m.seconds(SWEEP_CYCLE)
  const off = m.reduced || root?.sweep === false

  useLayoutEffect(() => {
    const frame = frameRef.current
    const band = bandRef.current
    const block = frame?.parentElement
    if (!frame || !band || !block) return
    const field = outermostField(block)
    const place = () => {
      const box = block.getBoundingClientRect()
      const area = field?.getBoundingClientRect()
      const width = area?.width ?? window.innerWidth
      const size = Math.min(BAND_MAX, Math.max(BAND_MIN, width * BAND_SHARE))
      frame.style.setProperty(
        "--skeleton-x",
        `${String(Math.round(box.left - (area?.left ?? 0)))}px`,
      )
      frame.style.setProperty("--skeleton-travel", `${String(Math.round(width))}px`)
      frame.style.setProperty("--skeleton-band", `${String(Math.round(size))}px`)
    }
    place()
    if (typeof band.getAnimations === "function") {
      for (const animation of band.getAnimations()) {
        // Time origin of the document: every band on the page is in the same phase.
        if (running) animation.startTime = 0
        else animation.pause()
      }
    }
    const observer = new ResizeObserver(place)
    observer.observe(block)
    if (field) observer.observe(field)
    return () => {
      observer.disconnect()
    }
  }, [running, cycle, off])

  if (off) return null
  return (
    <>
      <style href="mk-skeleton" precedence="default">
        {CSS}
      </style>
      <span
        ref={frameRef}
        aria-hidden
        data-slot="skeleton-shine"
        data-skeleton-motion={policy}
        className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]"
      >
        <span
          ref={bandRef}
          className={cn("absolute inset-y-0 left-0 w-(--skeleton-band,12rem)", BAND_LIGHT)}
          style={{
            animationName: "mk-skeleton-sweep",
            animationDuration: `${String(cycle)}s`,
            animationTimingFunction: "linear",
            animationIterationCount: "infinite",
          }}
        />
      </span>
    </>
  )
}

/* -------------------------------------------------------------------------------------------------
 * Skeleton: one placeholder block (shadcn-compatible)
 * -----------------------------------------------------------------------------------------------*/

const BLOCK = {
  tile: "rounded-[12px]",
  pill: "h-2.5 w-full rounded-full",
  ball: "aspect-square shrink-0 rounded-full",
} as const

/**
 * `tile` (rounded rectangle), `pill` (a text line) or `ball` (an avatar or icon; size it
 * with `size-*`). `line` is the earlier name of `pill`, kept for existing call sites.
 */
export type SkeletonShape = keyof typeof BLOCK | "line"

export interface SkeletonProps extends ComponentProps<"div"> {
  /** Shape of the block. Size it with classes. */
  shape?: SkeletonShape
  /** Motion intensity of the sweep's time scale only; wins over `MotionKitProvider`. */
  temperament?: Temperament
}

/**
 * A single placeholder block in the theme's own tones, crossed by the page's shared sweep.
 * Hidden from assistive tech. For placeholders that become their content, use
 * `Skeleton.Root` with `Skeleton.Slot` (or a preset).
 */
function SkeletonBlock({
  shape = "tile",
  temperament,
  className,
  children,
  ...props
}: SkeletonProps) {
  const kind = shape === "line" ? "pill" : shape
  return (
    <div
      aria-hidden
      data-slot="skeleton"
      data-shape={kind}
      className={cn(
        "pointer-events-none relative isolate overflow-hidden",
        LOOK,
        RIM_CLASS,
        BLOCK[kind],
        className,
      )}
      {...props}
    >
      <Shine temperament={temperament} />
      {children}
    </div>
  )
}

/* -------------------------------------------------------------------------------------------------
 * Root
 * -----------------------------------------------------------------------------------------------*/

export type SkeletonPreset = "list" | "card" | "table"

export interface SkeletonRootProps extends ComponentProps<"div"> {
  /** While `true` the placeholders show; when it turns `false` each slot morphs into its content. */
  loading: boolean
  /**
   * Generates the placeholders of a layout: `list` (avatar + two lines + amount per row),
   * `card` (media, title, lines, footer) or `table` (rows aligned to `columns`). The
   * children must then be `Skeleton.ListItem`, `Skeleton.CardItem` or `Skeleton.TableRow`
   * elements: row `i` of the content morphs out of placeholder row `i`.
   */
  preset?: SkeletonPreset
  /** Rows of `list` (default 5) or cards of `card` (default 3). */
  count?: number
  /** Rows of `table`. */
  rows?: number
  /** Column layout of `table` (and of every `Skeleton.TableRow` inside). */
  columns?: SkeletonColumn[]
  /** The shared band of light. Turn it off on pages with several loading regions. */
  sweep?: boolean
  /** Announced once while loading. */
  label?: string
  /** Announced once when loaded; silent when omitted. */
  doneLabel?: string
  /** Fires once the last slot has landed (move focus, start a second load). */
  onSettled?: () => void
  /**
   * Shown when loading ends with no rows (preset) or no children. A string gets the built-in
   * look and is announced; any other node renders as is. The placeholders leave and their space
   * closes onto it.
   */
  empty?: ReactNode
  /**
   * A failed load: while set (and not loading) the content is replaced by it. A string gets the
   * built-in alert, with a Retry button when `onRetry` is set.
   */
  error?: ReactNode
  /** Called by the built-in Retry button; set `loading` again there. Focus moves to the root. */
  onRetry?: () => void
  /** Label of the built-in Retry button. */
  retryLabel?: string
  /** Numbers in `Skeleton.Count` (and preset amounts) count up from 0 as they arrive. */
  roll?: boolean
  /** Motion intensity only: morph speed, cascade step, put-down. Wins over `MotionKitProvider`. */
  temperament?: Temperament
}

/* `false`, `null`, `undefined` and "" mean "no such outcome". */
const isSet = (node: ReactNode) => node != null && node !== false && node !== ""

const RETRY =
  "inline-flex h-8 shrink-0 items-center rounded-[8px] bg-background px-3 text-sm font-medium text-foreground shadow-[0_0_0_1px_var(--border),0_1px_2px_0_rgb(0_0_0/0.05)] transition-colors hover:bg-accent active:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"

/* The built-in empty look: the three shapes drawn hollow, the placeholders that found nothing. */
function EmptyNote({ children }: { children: ReactNode }) {
  const ink =
    "shadow-[inset_0_0_0_1.5px_color-mix(in_oklch,var(--muted-foreground)_45%,transparent)]"
  return (
    <div className="flex flex-col items-center gap-3 px-4 py-8 text-center">
      <span aria-hidden className="flex items-center gap-1.5">
        <span className={cn("size-3.5 rounded-full", ink)} />
        <span className={cn("h-2.5 w-9 rounded-full", ink)} />
        <span className={cn("size-3.5 rounded-[4px]", ink)} />
      </span>
      <p className="text-sm text-muted-foreground">{children}</p>
    </div>
  )
}

/**
 * The field the sweep crosses and the order of the cascade. Every `Skeleton.Slot` inside
 * shows its placeholder while `loading`, then becomes its content, one reading-order step
 * after the other.
 */
export function SkeletonRoot({
  loading,
  preset,
  count,
  rows = 8,
  columns,
  sweep = true,
  label = "Loading",
  doneLabel,
  onSettled,
  empty,
  error,
  onRetry,
  retryLabel = "Retry",
  roll = true,
  temperament,
  className,
  children,
  ref,
  ...props
}: SkeletonRootProps) {
  const m = useMotionKit(temperament)
  const field = useRef<HTMLDivElement>(null)

  // `late`: loading has lasted MIN_VISIBLE (or was already on at mount).
  const [late, setLate] = useState(loading)
  if (!loading && late) setLate(false)
  useEffect(() => {
    if (!loading || late) return
    const timer = window.setTimeout(() => {
      setLate(true)
    }, MIN_VISIBLE * 1000)
    return () => {
      window.clearTimeout(timer)
    }
  }, [loading, late])
  const shown = loading && late

  const [previous, setPrevious] = useState(shown)
  const [resolved, setResolved] = useState(false)
  if (previous !== shown) {
    setPrevious(shown)
    setResolved(!shown)
  }

  const settled = useRef(onSettled)
  useEffect(() => {
    settled.current = onSettled
  })
  useEffect(() => {
    if (!resolved) return
    const node = field.current
    const units = node ? cascadeUnits(node).length : 1
    const last = m.staggerDelay(Math.max(0, units - 1))
    const end = last + m.seconds(m.values.settle) + m.seconds(m.values.anticipation)
    const timer = window.setTimeout(() => settled.current?.(), end * 1000)
    return () => {
      window.clearTimeout(timer)
    }
  }, [resolved, m])

  const value = useMemo<RootValue>(
    () => ({ shown, sweep, motion: m, field, columns, roll }),
    [shown, sweep, m, columns, roll],
  )
  const failed = !loading && isSet(error)
  const blank = !loading && !failed && isSet(empty) && Children.count(children) === 0
  const outcome = failed ? "error" : blank ? "empty" : null
  let body: ReactNode = failed ? null : children
  if (preset) {
    const total = preset === "table" ? rows : (count ?? (preset === "card" ? 3 : 5))
    const Generated =
      preset === "list" ? SkeletonListItem : preset === "card" ? SkeletonCardItem : SkeletonTableRow
    // Re-keyed by position: content row `i` reconciles with placeholder row `i`, so its
    // slots stay mounted and morph instead of remounting.
    const items = shown
      ? Array.from({ length: total }, (_, i) => <Generated key={i} index={i} />)
      : Children.toArray(failed ? null : children).map((child, i) =>
          isValidElement<{ index?: number }>(child)
            ? cloneElement(child, { key: i, index: i })
            : child,
        )
    const list = <AnimatePresence initial={false}>{items}</AnimatePresence>
    body =
      preset === "list" ? (
        <div role="list" data-slot="skeleton-list" className="@container flex flex-col">
          {list}
        </div>
      ) : preset === "card" ? (
        <div
          role="list"
          data-slot="skeleton-cards"
          className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,15rem),1fr))] gap-4"
        >
          {list}
        </div>
      ) : (
        <SkeletonTableFrame columns={columns}>{list}</SkeletonTableFrame>
      )
  }

  const spoken = blank && typeof empty === "string" ? empty : doneLabel
  const announcement = shown ? label : resolved && spoken ? spoken : ""

  return (
    <RootContext value={value}>
      <div
        ref={composeRefs(field, ref)}
        data-slot="skeleton-root"
        data-skeleton-field=""
        data-preset={preset}
        data-state={shown ? "loading" : "loaded"}
        aria-busy={loading}
        // The Retry button leaves with the alert: focus waits on the region for the new rows.
        tabIndex={onRetry ? -1 : undefined}
        className={cn("relative outline-none", className)}
        {...props}
      >
        {body}
        {/* The answer takes the space the leaving rows give back, on the calm spring. */}
        <AnimatePresence initial={false}>
          {outcome && (
            <motion.div
              key={outcome}
              data-slot="skeleton-outcome"
              data-outcome={outcome}
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={reflow(m, { calm: true })}
              className="overflow-hidden"
            >
              {outcome === "empty" ? (
                typeof empty === "string" ? (
                  <EmptyNote>{empty}</EmptyNote>
                ) : (
                  empty
                )
              ) : typeof error === "string" ? (
                <div className="p-2">
                  <div
                    role="alert"
                    className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[12px] bg-[color-mix(in_oklch,var(--destructive)_7%,transparent)] py-2.5 ps-4 pe-2.5 shadow-[inset_0_0_0_1px_color-mix(in_oklch,var(--destructive)_28%,transparent)]"
                  >
                    <span
                      aria-hidden
                      className="size-2 shrink-0 rounded-full bg-destructive shadow-[0_0_0_3px_color-mix(in_oklch,var(--destructive)_18%,transparent)]"
                    />
                    <p className="min-w-0 flex-1 text-sm text-foreground">{error}</p>
                    {onRetry && (
                      <button
                        type="button"
                        data-action="retry"
                        onClick={() => {
                          field.current?.focus({ preventScroll: true })
                          onRetry()
                        }}
                        className={RETRY}
                      >
                        {retryLabel}
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                error
              )}
            </motion.div>
          )}
        </AnimatePresence>
        <span role="status" aria-live="polite" className="sr-only">
          {announcement}
        </span>
      </div>
    </RootContext>
  )
}

/* -------------------------------------------------------------------------------------------------
 * Item: one cascade unit
 * -----------------------------------------------------------------------------------------------*/

export type SkeletonItemProps = ComponentProps<"div">

/** Groups slots that land together (a row, a card); the cascade steps item by item. */
export function SkeletonItem({ className, ...props }: SkeletonItemProps) {
  return (
    <div data-slot="skeleton-item" data-skeleton-item="" className={cn(className)} {...props} />
  )
}

/* -------------------------------------------------------------------------------------------------
 * Slot: the placeholder that becomes its content
 * -----------------------------------------------------------------------------------------------*/

type Kind =
  | { kind: "ball"; diameter: number }
  | { kind: "pill"; text: SkeletonTextSize; width: number | string }
  | { kind: "tile"; width?: number | string; height?: number | string; aspectRatio?: number }
  | { kind: "text"; text: SkeletonTextSize; widths: readonly string[] }

interface SlotBaseProps extends Omit<ComponentProps<"div">, "children"> {
  /** Wins over the root's `loading`; a slot outside a root is loading unless set to `false`. */
  loading?: boolean
  /** Real radius in px for the morph. Defaults to the shape's own (half a ball or pill). */
  radius?: number
  /** `end`: the placeholder and the content sit on the right edge (numbers). */
  align?: "start" | "end"
  /** A custom placeholder instead of the shape. */
  fallback?: ReactNode
  /** The real element. Rendered once loading is over. */
  children?: ReactNode
  /** Motion intensity only; defaults to the root's. */
  temperament?: Temperament
}

/* The box a placeholder flies to: the content's own, in the slot's coordinates. */
interface Landing {
  /** Distance from the slot's start edge, or from its end edge for `align="end"`. */
  inset: number
  top: number
  width: number
  height: number
}

function useSlotState(loadingProp: boolean | undefined, temperament?: Temperament) {
  const root = useContext(RootContext)
  const m = useMotionKit(temperament ?? root?.motion.temperament)
  const pace = root?.motion ?? m
  const wanted = loadingProp ?? root?.shown ?? true
  // A slot inside a leaving row (an empty result, an error) keeps the look it had: its row
  // fades out as one piece instead of handing over to nothing.
  const present = useIsPresent()
  const [kept, setKept] = useState(wanted)
  if (present && kept !== wanted) setKept(wanted)
  const target = present ? wanted : kept
  const node = useRef<HTMLDivElement>(null)
  // Placeholders come back at once; content arrives one cascade step after the other.
  const [arrived, setArrived] = useState(!target)
  // The hand-over is running: the placeholder is still mounted, on its way out.
  const [handing, setHanding] = useState(false)
  const [landing, setLanding] = useState(false)
  const [pressed, setPressed] = useState(false)
  if (target && arrived) {
    setArrived(false)
    setHanding(false)
    setLanding(false)
    setPressed(false)
  }

  useEffect(() => {
    if (target || arrived) return
    const field = root?.field.current
    const own = node.current
    const units = field && own ? cascadeUnits(field) : []
    const item = own?.closest("[data-skeleton-item]")
    const unit = item && field?.contains(item) ? item : own
    const index = Math.max(0, unit ? units.indexOf(unit) : 0)
    const timer = window.setTimeout(
      () => {
        setArrived(true)
        setHanding(true)
        setLanding(true)
      },
      pace.staggerDelay(index) * 1000,
    )
    return () => {
      window.clearTimeout(timer)
    }
  }, [target, arrived, root, pace])

  // The placeholder leaves the DOM once it has dissolved, at every temperament.
  const fade = m.seconds(durations.fade)
  const gone = m.reduced ? fade : m.seconds(m.values.duration * (STRETCH + DISSOLVE))
  useEffect(() => {
    if (!handing) return
    const timer = window.setTimeout(() => {
      setHanding(false)
    }, gone * 1000)
    return () => {
      window.clearTimeout(timer)
    }
  }, [handing, gone])

  // The put-down: once the content is in, sink a hair and spring back.
  const putDown = m.temperament !== "calm" && !m.reduced
  useEffect(() => {
    if (!landing) return
    if (!putDown) {
      const done = window.setTimeout(() => {
        setLanding(false)
      }, 0)
      return () => {
        window.clearTimeout(done)
      }
    }
    const land = m.seconds(m.values.duration) * 1000
    const sink = window.setTimeout(() => {
      setPressed(true)
    }, land)
    const lift = window.setTimeout(
      () => {
        setPressed(false)
        setLanding(false)
      },
      land + m.seconds(m.values.anticipation) * 1000,
    )
    return () => {
      window.clearTimeout(sink)
      window.clearTimeout(lift)
    }
  }, [landing, putDown, m])

  return { m, node, arrived, handing, pressed }
}

function SlotBody({
  shape,
  loading,
  radius,
  align = "start",
  fallback,
  children,
  temperament,
  className,
  style,
  ref,
  ...props
}: SlotBaseProps & { shape: Kind }) {
  const { m, node, arrived, handing, pressed } = useSlotState(loading, temperament)
  const end = align === "end"
  const contentRef = useRef<HTMLDivElement>(null)

  let r = radius ?? 12
  let box: CSSProperties = {}
  let minHeight: number | undefined
  let glyph: number | undefined
  if (shape.kind === "ball") {
    r = radius ?? shape.diameter / 2
    box = { width: shape.diameter, height: shape.diameter }
  } else if (shape.kind === "pill") {
    const t = TEXT[shape.text]
    r = radius ?? t.pill / 2
    box = { width: px(shape.width), height: t.pill }
    minHeight = t.line
    glyph = t.pill
  } else if (shape.kind === "tile") {
    box = {
      width: shape.width === undefined ? "100%" : px(shape.width),
      height: shape.height === undefined ? undefined : px(shape.height),
      aspectRatio: shape.aspectRatio,
    }
  } else {
    r = radius ?? 0
  }

  /*
   * A shape flies to the box of what it stands for: the ball to the avatar, the tile to the
   * image, the pill to the width of its text at glyph height (it stretches, it never grows
   * into a slab). A paragraph or a custom placeholder dissolves in place.
   */
  const flies = fallback === undefined && shape.kind !== "text" && !m.reduced
  const [flight, setFlight] = useState<Landing | null>(null)
  if (!handing && flight) setFlight(null)
  useLayoutEffect(() => {
    const content = contentRef.current
    if (!handing || !flies || flight || !content) return
    const height = glyph ?? content.offsetHeight
    // Measured from the edge the content is aligned to: a slot that shrinks to its content
    // once the placeholder leaves the flow keeps that edge where it was.
    const parent = content.offsetParent instanceof HTMLElement ? content.offsetParent : null
    const right = (parent?.clientWidth ?? 0) - content.offsetLeft - content.offsetWidth
    setFlight({
      inset: end ? right : content.offsetLeft,
      top: content.offsetTop + (content.offsetHeight - height) / 2,
      width: content.offsetWidth,
      height,
    })
  }, [handing, flies, flight, glyph, end])

  const D = m.seconds(m.values.duration)
  const fade = m.seconds(durations.fade)
  // One timeline: stretch, dissolve, then the content. Reduced motion: out, then in.
  const stretch = { duration: D * STRETCH, ease: easings.outQuart }
  const dissolve = m.reduced
    ? { duration: fade, ease: "easeOut" as const }
    : { duration: D * DISSOLVE, delay: D * STRETCH, ease: "easeIn" as const }
  const reveal = m.reduced
    ? { duration: fade, delay: fade, ease: "easeOut" as const }
    : {
        duration: D * (1 - STRETCH - DISSOLVE),
        delay: D * (STRETCH + DISSOLVE),
        ease: easings.outQuart,
      }

  const showPlaceholder = !arrived || handing
  const rollValue = useMemo<SlotValue>(
    () => ({
      roll: handing && !m.reduced,
      delay: D * (STRETCH + DISSOLVE),
      duration: D * ROLL,
    }),
    [handing, m.reduced, D],
  )
  const leaving = { opacity: handing ? 0 : 1 }
  const shared = {
    "aria-hidden": true,
    "data-slot": "skeleton-placeholder",
    initial: false as const,
    animate: leaving,
    transition: { opacity: dissolve },
  }

  let look: ReactNode = null
  if (!showPlaceholder) {
    look = null
  } else if (fallback !== undefined) {
    look = (
      <motion.div
        {...shared}
        data-shape="custom"
        className="pointer-events-none [grid-area:1/1]"
        style={{ borderRadius: r }}
      >
        {fallback}
      </motion.div>
    )
  } else if (shape.kind === "text") {
    const t = TEXT[shape.text]
    look = (
      <motion.div
        {...shared}
        data-shape="text"
        className="pointer-events-none flex w-full flex-col [grid-area:1/1]"
      >
        {shape.widths.map((width, i) => (
          <span key={i} className="flex items-center" style={{ height: t.line }}>
            <span
              className={cn("relative isolate overflow-hidden", LOOK, RIM_CLASS, end && "ms-auto")}
              style={{ width, height: t.pill, borderRadius: t.pill / 2 }}
            >
              {!handing && <Shine temperament={temperament} />}
            </span>
          </span>
        ))}
      </motion.div>
    )
  } else {
    look = (
      <motion.div
        {...shared}
        data-shape={shape.kind}
        layout
        // Only the hand-over is a flight: a resize while loading just reflows.
        layoutDependency={flight}
        transition={{ layout: stretch, opacity: dissolve }}
        className={cn(
          "pointer-events-none relative isolate self-center overflow-hidden [grid-area:1/1]",
          LOOK,
          RIM_CLASS,
          end && "justify-self-end",
        )}
        style={
          flight
            ? {
                position: "absolute",
                left: end ? undefined : flight.inset,
                right: end ? flight.inset : undefined,
                top: flight.top,
                width: flight.width,
                height: flight.height,
                borderRadius: r,
              }
            : { ...box, borderRadius: r }
        }
      >
        {!handing && <Shine temperament={temperament} />}
      </motion.div>
    )
  }

  return (
    <div
      ref={composeRefs(node, ref)}
      data-slot="skeleton-slot"
      data-skeleton-slot=""
      data-shape={shape.kind}
      data-state={arrived ? "loaded" : "loading"}
      className={cn("min-w-0", shape.kind === "ball" && "shrink-0", className)}
      style={style}
      {...props}
    >
      <motion.div
        className="relative grid items-center"
        // The put-down presses toward the line the element rests on, from its own edge.
        style={{ minHeight, originX: shape.kind === "ball" ? 0.5 : end ? 1 : 0, originY: 1 }}
        initial={false}
        animate={{ scale: pressed ? 1 - m.values.squash * PUT_DOWN : 1 }}
        transition={
          pressed
            ? { duration: m.seconds(m.values.anticipation), ease: easings.outQuart }
            : m.springSmall
        }
      >
        {/*
          Out of the row's presence scope: a preset row was present when the root's list first
          rendered, and that "no entrance" would otherwise reach content arriving later. It also
          leaves at once on a refetch, the frame the placeholder comes back.
        */}
        <PresenceContext value={null}>
          {arrived && (
            <motion.div
              key="content"
              ref={contentRef}
              data-slot="skeleton-content"
              className={cn(
                "min-w-0 [grid-area:1/1]",
                shape.kind === "pill" || shape.kind === "ball"
                  ? cn("w-fit max-w-full", end ? "justify-self-end text-end" : "justify-self-start")
                  : cn("w-full", end && "text-end"),
              )}
              initial={handing ? { opacity: 0 } : false}
              animate={{ opacity: 1 }}
              transition={reveal}
            >
              <SlotContext value={rollValue}>{children}</SlotContext>
            </motion.div>
          )}
        </PresenceContext>
        {look}
      </motion.div>
    </div>
  )
}

export interface SkeletonSlotProps extends SlotBaseProps {
  /** Placeholder shape: `ball` (avatar, icon), `pill` (one text line) or `tile` (media, card). */
  shape?: "ball" | "pill" | "tile"
  /** Text size of a `pill`: its height is the glyph height, centered in the line box. */
  size?: SkeletonTextSize
  /** Width of a `pill` or `tile` placeholder (px or CSS length); the ball's diameter for `ball`. */
  width?: number | string
  /** Height of a `tile` placeholder (px or CSS length). */
  height?: number | string
  /** Aspect ratio of a `tile` placeholder, e.g. `16 / 9`. */
  aspectRatio?: number
}

/**
 * Wraps a real element: while loading it shows a placeholder of the element's shape at its
 * place, then the placeholder morphs into it (the ball becomes the avatar, the pill becomes
 * the line of text, the tile becomes the image) and lands with a small put-down.
 */
export function SkeletonSlot({
  shape = "pill",
  size = "sm",
  width,
  height,
  aspectRatio,
  ...props
}: SkeletonSlotProps) {
  const kind: Kind =
    shape === "ball"
      ? { kind: "ball", diameter: typeof width === "number" ? width : AVATAR.md }
      : shape === "pill"
        ? { kind: "pill", text: size, width: width ?? "100%" }
        : { kind: "tile", width, height, aspectRatio }
  return <SlotBody shape={kind} {...props} />
}

export interface SkeletonTextProps extends SlotBaseProps {
  /** Number of lines; the last one is shorter, like the end of a paragraph. */
  lines?: number
  /** Text size: sets the line box and the pill height. */
  size?: SkeletonTextSize
  /** Width of each line, e.g. `["100%", "80%"]`; defaults to the paragraph pattern. */
  widths?: string[]
}

/** A paragraph of pills that becomes the paragraph: one surface, the lines fade as the text arrives. */
export function SkeletonText({ lines = 3, size = "sm", widths, ...props }: SkeletonTextProps) {
  const pattern =
    widths ??
    Array.from({ length: lines }, (_, i) =>
      i === lines - 1 && lines > 1 ? LINE_PATTERN[2] : (LINE_PATTERN[i % 2] ?? LINE_PATTERN[0]),
    )
  return <SlotBody shape={{ kind: "text", text: size, widths: pattern }} {...props} />
}

export interface SkeletonAvatarProps extends SlotBaseProps {
  /** `sm` 24, `md` 32, `lg` 40 px. */
  size?: SkeletonAvatarSize
}

/** A ball that becomes the avatar (same box, radius kept). */
export function SkeletonAvatar({ size = "md", ...props }: SkeletonAvatarProps) {
  return <SlotBody shape={{ kind: "ball", diameter: AVATAR[size] }} {...props} />
}

export interface SkeletonMediaProps extends SlotBaseProps {
  /** Width over height of the tile. */
  aspectRatio?: number
}

/** A tile that becomes the image or chart, at its aspect ratio. */
export function SkeletonMedia({ aspectRatio = 16 / 9, radius = 12, ...props }: SkeletonMediaProps) {
  return <SlotBody shape={{ kind: "tile", aspectRatio }} radius={radius} {...props} />
}

/* -------------------------------------------------------------------------------------------------
 * Count: a number that rolls up as it arrives
 * -----------------------------------------------------------------------------------------------*/

const NUMBER = /\d(?:[\d.,\u00a0\u202f ]*\d)?/
const isDigit = (c: string | undefined) => c !== undefined && c >= "0" && c <= "9"

/*
 * `text` with its first number at `p` (0 to 1) of its value, in the same format: "€1,240.00" at
 * 0.5 is "€620.00", at 0 "€0.00". The last separator is the decimal one when 1 or 2 digits follow.
 */
function rollFrame(text: string, p: number) {
  const match = NUMBER.exec(text)
  if (!match) return text
  const span = match[0]
  const digits = span.replace(/\D/g, "")
  if (digits.length > 15) return text
  const value = String(Math.round(Number(digits) * p)).padStart(digits.length, "0")
  let d = 0
  const chars = Array.from(span, (c) => (isDigit(c) ? (value[d++] ?? c) : c))
  let sep = -1
  for (let i = span.length - 1; i >= 0; i--) {
    if (!isDigit(span[i])) {
      sep = i
      break
    }
  }
  const point = sep >= 0 && span.length - 1 - sep <= 2 ? sep : span.length
  let cut = 0
  while (cut < point - 1 && (chars[cut] === "0" || !isDigit(chars[cut]))) cut++
  return (
    text.slice(0, match.index) + chars.slice(cut).join("") + text.slice(match.index + span.length)
  )
}

export interface SkeletonCountProps extends Omit<ComponentProps<"span">, "children"> {
  /** The formatted value, e.g. `"€1,240.00"` or `42`. */
  children: string | number
}

/**
 * A formatted number inside a slot: when the slot hands over, its digits count up from 0 to the
 * value in the value's own format, in a box already as wide as the final text (no shift).
 * Static when it renders without a hand-over, with reduced motion, or with `roll={false}`.
 */
export function SkeletonCount({ children, className, ...props }: SkeletonCountProps) {
  const text = String(children)
  const root = useContext(RootContext)
  const slot = useContext(SlotContext)
  // Decided once, at mount: only content that arrives through a hand-over rolls.
  const [timing] = useState(() =>
    slot?.roll && root?.roll !== false && rollFrame(text, 0) !== text ? slot : null,
  )
  const [rolling, setRolling] = useState(timing !== null)
  const live = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    if (!rolling || !timing) return
    const start = performance.now() + timing.delay * 1000
    const total = timing.duration * 1000
    let raf = 0
    const tick = (now: number) => {
      const p = Math.min(1, Math.max(0, (now - start) / total))
      // easings.outQuart as a function: fast at first, the last digits settle slowly.
      if (live.current) live.current.textContent = rollFrame(text, 1 - (1 - p) ** 4)
      if (p < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    const end = window.setTimeout(
      () => {
        setRolling(false)
      },
      (timing.delay + timing.duration) * 1000,
    )
    return () => {
      cancelAnimationFrame(raf)
      window.clearTimeout(end)
    }
  }, [rolling, timing, text])

  return (
    <span
      data-slot="skeleton-count"
      data-state={rolling ? "rolling" : "idle"}
      className={cn("inline-grid tabular-nums", className)}
      {...props}
    >
      {/* The real value reserves the width and stays readable by assistive tech. */}
      <span className={cn("[grid-area:1/1]", rolling && "opacity-0")}>{text}</span>
      {rolling && (
        <span ref={live} aria-hidden className="justify-self-end [grid-area:1/1]">
          {rollFrame(text, 0)}
        </span>
      )}
    </span>
  )
}

/* Plain values roll; elements render as given. */
const counted = (node: ReactNode) =>
  typeof node === "string" || typeof node === "number" ? (
    <SkeletonCount>{node}</SkeletonCount>
  ) : (
    node
  )

/* -------------------------------------------------------------------------------------------------
 * Preset rows
 * -----------------------------------------------------------------------------------------------*/

interface PresetRowProps {
  /** Position in the root, set by the root (cascade of rows that arrive without a placeholder). */
  index?: number
}

/* Rows of a preset: rise in when new, fade and collapse when no content takes their place. */
function useRowMotion(index: number, collapse: boolean) {
  const root = useContext(RootContext)
  const own = useMotionKit()
  const m = root?.motion ?? own
  const present = useIsPresent()
  const enter = cascade(m, index, { after: 0 })
  const leave = m.seconds(m.values.duration * EXIT_SHARE)
  return {
    shown: root?.shown ?? false,
    motion: {
      initial: enter.initial,
      animate: { ...enter.animate, ...(collapse ? { height: "auto" } : {}) },
      exit: {
        opacity: 0,
        ...(collapse ? { height: 0 } : {}),
        transition: {
          opacity: m.reduced ? m.fade : { duration: leave, ease: "easeIn" as const },
          height: reflow(m, { calm: true }),
        },
      },
      transition: enter.transition,
      style: { overflow: present ? undefined : ("hidden" as const) },
    },
  }
}

export interface SkeletonListItemProps
  extends PresetRowProps, Omit<ComponentProps<"div">, "title" | "children" | keyof PresetRowProps> {
  /** The avatar: an element, or initials drawn in the suite's avatar ball. */
  avatar?: ReactNode
  /** First line, e.g. the order. */
  title?: ReactNode
  /** Second line, e.g. the status and time. */
  meta?: ReactNode
  /** Right-aligned value, e.g. the amount (tabular figures). */
  trailing?: ReactNode
}

/** One row of the `list` preset: a ball and two pills, plus a short right-aligned pill. */
export function SkeletonListItem({
  index = 0,
  avatar,
  title,
  meta,
  trailing,
  className,
  ref,
  ...props
}: SkeletonListItemProps) {
  const row = useRowMotion(index, true)
  return (
    <motion.div
      ref={ref}
      role="listitem"
      aria-hidden={row.shown || undefined}
      data-slot="skeleton-list-item"
      data-skeleton-item=""
      className={cn(
        "grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 py-3 shadow-[inset_0_-1px_0_var(--border)] last:shadow-none",
        className,
      )}
      {...row.motion}
      {...(props as Record<string, unknown>)}
    >
      <SkeletonAvatar className="row-span-2 @max-[22rem]:row-span-3">
        {typeof avatar === "string" ? (
          <span className="flex size-8 items-center justify-center rounded-[16px] bg-[color-mix(in_oklch,var(--muted-foreground)_16%,var(--card))] text-xs font-medium text-foreground">
            {avatar}
          </span>
        ) : (
          avatar
        )}
      </SkeletonAvatar>
      <SkeletonSlot width="60%" className="col-start-2">
        <span className="block truncate text-sm leading-5 font-medium text-foreground">
          {title}
        </span>
      </SkeletonSlot>
      <SkeletonSlot
        width="4.5rem"
        align="end"
        className="col-start-3 row-start-1 @max-[22rem]:col-start-2 @max-[22rem]:row-start-3 @max-[22rem]:[&_[data-slot=skeleton-content]]:justify-self-start @max-[22rem]:[&_[data-slot=skeleton-placeholder]]:justify-self-start"
      >
        <span className="block text-sm leading-5 font-medium text-foreground tabular-nums">
          {counted(trailing)}
        </span>
      </SkeletonSlot>
      <SkeletonSlot width="35%" size="xs" className="col-start-2 row-start-2">
        <span className="block truncate text-xs leading-4 text-muted-foreground">{meta}</span>
      </SkeletonSlot>
    </motion.div>
  )
}

export interface SkeletonCardItemProps
  extends PresetRowProps, Omit<ComponentProps<"div">, "title" | "children" | keyof PresetRowProps> {
  /** The 16:9 media: an image or a cover. */
  media?: ReactNode
  /** Card title. */
  title?: ReactNode
  /** Two lines of description. */
  description?: ReactNode
  /** A small avatar or icon in the footer (24 px). */
  footer?: ReactNode
  /** The footer's text, e.g. the owner or the date. */
  footerLabel?: ReactNode
}

/** One card of the `card` preset: a media tile, a title, two lines and a footer. */
export function SkeletonCardItem({
  index = 0,
  media,
  title,
  description,
  footer,
  footerLabel,
  className,
  ref,
  ...props
}: SkeletonCardItemProps) {
  const row = useRowMotion(index, false)
  return (
    <motion.div
      ref={ref}
      role="listitem"
      aria-hidden={row.shown || undefined}
      data-slot="skeleton-card-item"
      data-skeleton-item=""
      className={cn(
        "flex flex-col gap-3 rounded-[16px] bg-card p-2 pb-3 text-card-foreground shadow-[0_0_0_1px_var(--border),0_1px_2px_0_rgb(0_0_0/0.05)]",
        className,
      )}
      {...row.motion}
      {...(props as Record<string, unknown>)}
    >
      <SkeletonMedia radius={8}>{media}</SkeletonMedia>
      <div className="flex flex-col gap-1 px-2">
        <SkeletonSlot width="70%">
          <span className="block truncate text-sm leading-5 font-medium">{title}</span>
        </SkeletonSlot>
        <SkeletonText lines={2} size="xs">
          <p className="line-clamp-2 text-xs leading-4 text-muted-foreground">{description}</p>
        </SkeletonText>
      </div>
      <div className="flex items-center gap-2 px-2">
        <SkeletonAvatar size="sm">{footer}</SkeletonAvatar>
        <SkeletonSlot width="40%" size="xs" className="flex-1">
          <span className="block truncate text-xs leading-4 text-muted-foreground">
            {footerLabel}
          </span>
        </SkeletonSlot>
      </div>
    </motion.div>
  )
}

const DEFAULT_COLUMNS: SkeletonColumn[] = [
  { width: "minmax(0,1.2fr)" },
  { width: "minmax(0,1fr)" },
  { width: "minmax(0,1fr)" },
  { width: "minmax(0,1fr)", align: "end" },
]

function tracks(columns: SkeletonColumn[]) {
  return columns.map((column) => px(column.width)).join(" ")
}

function SkeletonTableFrame({
  columns = DEFAULT_COLUMNS,
  children,
}: {
  columns?: SkeletonColumn[]
  children: ReactNode
}) {
  return (
    <div role="table" data-slot="skeleton-table" className="flex flex-col text-sm">
      <div role="rowgroup">
        <div
          role="row"
          className="grid items-center gap-x-4 px-3 py-2.5 shadow-[inset_0_-1px_0_var(--border)]"
          style={{ gridTemplateColumns: tracks(columns) }}
        >
          {columns.map((column, i) => (
            <div
              key={i}
              role="columnheader"
              className={cn(
                "min-w-0 truncate text-xs leading-4 font-medium text-muted-foreground",
                column.align === "end" && "text-end",
              )}
            >
              {column.header ?? (
                <SkeletonBlock
                  shape="pill"
                  className={cn("h-2 w-12", column.align === "end" && "ms-auto")}
                />
              )}
            </div>
          ))}
        </div>
      </div>
      <div role="rowgroup">{children}</div>
    </div>
  )
}

export interface SkeletonTableRowProps
  extends PresetRowProps, Omit<ComponentProps<"div">, "children" | keyof PresetRowProps> {
  /** One node per column, in the root's `columns` order. */
  cells?: ReactNode[]
}

/** One row of the `table` preset: a pill per cell, aligned to the column, morphing into the value. */
export function SkeletonTableRow({
  index = 0,
  cells,
  className,
  ref,
  ...props
}: SkeletonTableRowProps) {
  const root = useContext(RootContext)
  const columns = root?.columns ?? DEFAULT_COLUMNS
  const row = useRowMotion(index, true)
  return (
    <motion.div
      ref={ref}
      role="row"
      aria-hidden={row.shown || undefined}
      data-slot="skeleton-table-row"
      data-skeleton-item=""
      className={cn(
        "grid items-center gap-x-4 px-3 py-2.5 shadow-[inset_0_-1px_0_var(--border)] last:shadow-none",
        className,
      )}
      style={{ gridTemplateColumns: tracks(columns), ...row.motion.style }}
      initial={row.motion.initial}
      animate={row.motion.animate}
      exit={row.motion.exit}
      transition={row.motion.transition}
      {...(props as Record<string, unknown>)}
    >
      {columns.map((column, i) => (
        <div key={i} role="cell" className="min-w-0">
          <SkeletonSlot width={CELL_PATTERN[i % CELL_PATTERN.length] ?? "60%"} align={column.align}>
            <span
              className={cn(
                "block truncate leading-5",
                column.align === "end" && "text-end tabular-nums",
              )}
            >
              {column.align === "end" ? counted(cells?.[i]) : cells?.[i]}
            </span>
          </SkeletonSlot>
        </div>
      ))}
    </motion.div>
  )
}

/* -------------------------------------------------------------------------------------------------
 * Namespace
 * -----------------------------------------------------------------------------------------------*/

/**
 * Loading placeholders made of the three shapes (a ball for an avatar, pills for text, a
 * tile for media) that become the content at its place. `<Skeleton className="h-4 w-32" />`
 * renders one block; `Skeleton.Root`, `Skeleton.Slot` and the presets do the hand-over.
 */
export const Skeleton = Object.assign(SkeletonBlock, {
  Root: SkeletonRoot,
  Slot: SkeletonSlot,
  Item: SkeletonItem,
  Text: SkeletonText,
  Avatar: SkeletonAvatar,
  Media: SkeletonMedia,
  ListItem: SkeletonListItem,
  CardItem: SkeletonCardItem,
  TableRow: SkeletonTableRow,
  Count: SkeletonCount,
})
