"use client"

import { Slot } from "@radix-ui/react-slot"
import { animate, AnimatePresence, motion, useMotionValue, useTransform } from "motion/react"
import {
  cloneElement,
  type ComponentProps,
  type FocusEvent,
  type KeyboardEvent,
  type PointerEvent,
  isValidElement,
  type ReactElement,
  type ReactNode,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react"

import { useShouldAnimate } from "@/hooks/use-should-animate"
import { useBall } from "@/lib/ball"
import { durations, instant, type Temperament } from "@/lib/motion"
import { useMotionKit } from "@/lib/motion-kit"
import { cn } from "@/lib/utils"

export type StatusBadgeTone = "neutral" | "info" | "success" | "warning" | "destructive" | "live"

/*
 * Each tone sets one colour variable; tint, rim, dot and halo are mixed from it. A tone change
 * swaps the variable in one move at the dot's squash (never a CSS colour transition: red to
 * green through oklab passes olive). `--sb-tint` is the background strength (errors sit a
 * touch lighter), `--sb-rim` the outline strength. `info` reads its own `--info` (shipped in
 * the item's cssVars) so it never takes the theme's primary, which may be red or green; the
 * fallback is the same value for themes without it.
 */
const tones: Record<StatusBadgeTone, string> = {
  neutral: "[--sb-tone:var(--muted-foreground)] [--sb-tint:12%]",
  info: "[--sb-tone:var(--info,oklch(0.55_0.16_252))] [--sb-tint:12%] dark:[--sb-tone:var(--info,oklch(0.72_0.13_252))]",
  success: "[--sb-tone:var(--success)] [--sb-tint:12%]",
  warning: "[--sb-tone:var(--warning)] [--sb-tint:12%]",
  destructive: "[--sb-tone:var(--destructive)] [--sb-tint:10%]",
  live: "[--sb-tone:var(--success)] [--sb-tint:12%]",
}

const sizes = {
  // `ring`: room for the reduced-motion still ring (3 px past the dot): its left inset matches
  // the pill's top inset and it keeps 5 px to the label.
  // The 11 px label's x-height sits half a pixel above the dot's centre: nudge it down to centre.
  sm: {
    pill: "h-5 text-[11px]",
    alone: "size-5",
    label: "translate-y-[0.5px]",
    ring: "-ml-0.5 mr-0.5",
  },
  md: { pill: "h-[22px] text-xs", alone: "size-5", label: "", ring: "-ml-px mr-0.5" },
} as const

/* The dot is the smallest Ball the shape language allows (8 px); an icon marker is 12 px. */
const DOT_SIZE = 8
const ICON_SIZE = 12

/*
 * One slow breath of a live dot, in seconds: slower than any interaction so it reads as
 * "running" in the corner of the eye and never as a call to act.
 */
const LIVE_BREATH = 2.4
/* The live dot swells by a quarter; its halo spreads to 2.2x the dot while fading out. */
const BREATH_SCALE = 1.25
const HALO_SPREAD = 2.2
/*
 * The halo is the tone at 45% (the spec's 25% disappeared on the 12% tint in the browser).
 * The breath starts it at 60% and keeps 70% of that (HALO_HOLD) halfway through the spread,
 * so it is still visible once it clears the dot, then fades to nothing.
 */
const HALO_START = 0.6
const HALO_HOLD = 0.7

/*
 * The kick presses the dot into the wall by `squash x KICK_REACH` of its width: 0.6 px calm
 * (a short press), 2 px lively (a 25% squash, 6 px wide) and 4.4 px playful (capped at 35% by
 * the ball). Below 5x the lively squash stays under 2 px and reads as a colour change only.
 * It reaches the wall in the first 20% of the temperament's duration and stays pressed until
 * 55% (about 140 ms at lively, so the squash is seen), then leaves the wall.
 */
const KICK_REACH = 5
const KICK_IN = 0.2
const KICK_HOLD = 0.55

/*
 * The labels roll (the Roll vocabulary of the shape language, for words): the old one travels
 * one line up while the new one arrives from one line below, over half the temperament's
 * duration, centred on the tone swap. They cross at half opacity a full line apart, so their
 * glyphs never sit on top of each other, and the new label is past 50% at the swap.
 */
const LABEL_ROLL = 0.5
/* A label under 20% opacity no longer reads; the width may only cut what is below it. */
const LABEL_VISIBLE = 0.2
/* Soft edges of the label box: a line leaving dissolves instead of being sliced. */
const SOFT_EDGE = "3px"
/* While the box is narrower than a label (mid-reflow), its trailing edge fades over 6 px. */
const REFLOW_EDGE = "6px"

/*
 * The ripple: on a tone change, a soft ring in the OLD tone leaves the dot and crosses the pill
 * while the new tint takes over, so the eye follows the change from the marker to the label. It
 * is a 256 px ring scaled up from the dot's size (transform only), over 1.5x the change's
 * duration so it is still crossing the label when the kick has settled.
 */
const RIPPLE_SIZE = 256
const RIPPLE_TIME = 1.5
/* The ring's centre: the marker's centre (8 px padding + 4 px), the pill's padding without one. */
const RIPPLE_AT = 12

const units: [Intl.RelativeTimeFormatUnit, number][] = [
  ["second", 60],
  ["minute", 60],
  ["hour", 24],
  ["day", Infinity],
]
/* "2 minutes ago", "yesterday": the largest unit that keeps the number under its next step. */
function ago(since: Date | number, now: number) {
  let value = (new Date(since).getTime() - now) / 1000
  for (const [unit, next] of units) {
    if (Math.abs(value) < next) {
      return new Intl.RelativeTimeFormat(undefined, { numeric: "auto" }).format(
        Math.round(value),
        unit,
      )
    }
    value /= next
  }
  return ""
}

/* The detail card rises 2 px from 96%: a short settle on the badge, not an entrance. */
const CARD_CLOSED = { opacity: 0, scale: 0.96, y: 2 }

/*
 * Variants of a rolling label. `custom` carries the timing of the change in progress, so a
 * label that is leaving follows the new change's timeline, not the one it arrived with.
 */
interface RollTiming {
  reduced: boolean
  delay: number
  duration: number
  fade: number
}
const labelRoll = {
  enter: (t: RollTiming) => (t.reduced ? { opacity: 0.5, y: 0 } : { opacity: 0, y: "100%" }),
  rest: (t: RollTiming) => ({
    opacity: 1,
    y: 0,
    transition: t.reduced
      ? { duration: t.fade, ease: "easeOut" as const }
      : { duration: t.duration, delay: t.delay, ease: "linear" as const },
  }),
  leave: (t: RollTiming) =>
    t.reduced
      ? { opacity: 0, transition: { duration: 0 } }
      : {
          opacity: 0,
          y: "-100%",
          transition: { duration: t.duration, delay: t.delay, ease: "linear" as const },
        },
}

export interface StatusBadgeProps extends Omit<ComponentProps<"span">, "children"> {
  /** The label ("Paid", "Pending"). With `asChild`, the interactive child whose content is the label. */
  children: ReactNode
  /** Colour and dot. `live` breathes slowly while on screen. */
  tone?: StatusBadgeTone
  /**
   * Change key: a different value plays the change. Defaults to the tone plus the label text.
   * Pass it when the label is translated or not plain text.
   */
  status?: string
  /** Height and type size. */
  size?: "sm" | "md"
  /** What sits before the label. */
  marker?: "dot" | "icon" | "none"
  /** Icon for `marker="icon"` (12 px). */
  icon?: ReactNode
  /** Live breath on the dot. Defaults to true for `live`, false otherwise. */
  pulse?: boolean
  /** Shows the dot alone in a 20 px circle; the label stays for screen readers. */
  labelHidden?: boolean
  /** Dense tables: the calm kick and label roll whatever the temperament. */
  dense?: boolean
  /** Position in a bulk change: the change waits `staggerDelay(index)`, capped at 0.6 s. */
  index?: number
  /** Announces each change in a polite live region ("Status: Paid"). Off by default. */
  announce?: boolean
  /**
   * Why the status is what it is ("502 from the payment provider"). Shown in a small card on
   * hover, focus and tap, and linked with `aria-describedby`. Makes a plain badge focusable.
   */
  detail?: ReactNode
  /** When the status started. Shown in the detail card as a relative time, current at each opening. */
  since?: Date | number
  /** Renders through the child (a button or a link) to make the badge interactive. */
  asChild?: boolean
  /** Motion intensity (how much it moves): calm, lively or playful. Wins over `MotionKitProvider`. */
  temperament?: Temperament
}

interface Shown {
  key: string
  tone: StatusBadgeTone
  label: ReactNode
}

function textOf(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node)
  if (Array.isArray(node)) return node.map(textOf).join("")
  if (isValidElement<{ children?: ReactNode }>(node)) return textOf(node.props.children)
  return ""
}

/**
 * Status chip for tables and headers. When the status changes, the dot charges toward the
 * label, is kicked into the badge's left wall and squashes there, the label crossfades and the
 * pill reflows to its new width. Live statuses breathe slowly, only while on screen.
 */
export function StatusBadge({
  children,
  tone = "neutral",
  status,
  size = "md",
  marker = "dot",
  icon,
  pulse,
  labelHidden = false,
  dense = false,
  index,
  announce = false,
  detail,
  since,
  asChild = false,
  temperament,
  className,
  style,
  ref,
  onPointerEnter,
  onPointerLeave,
  onFocus,
  onBlur,
  onKeyDown,
  ...props
}: StatusBadgeProps) {
  const motionKit = useMotionKit(temperament)
  // A dense table never kicks harder than calm, whatever the page's temperament.
  const kickMotion = useMotionKit(dense ? "calm" : temperament)

  const child = asChild && isValidElement<{ children?: ReactNode }>(children) ? children : null
  const label = child ? child.props.children : children
  const key = status ?? `${tone}:${textOf(label)}`

  // What is on screen: it lags the props only while a bulk change waits for its turn.
  const [shown, setShown] = useState<Shown>({ key, tone, label })
  const staggered = index !== undefined && index > 0
  let current = shown
  if (key !== shown.key && !staggered) {
    current = { key, tone, label }
    setShown(current)
  } else if (key === shown.key) {
    current = { key, tone, label }
  }
  const latest = useRef<Shown>({ key, tone, label })
  useLayoutEffect(() => {
    latest.current = { key, tone, label }
  })
  useEffect(() => {
    if (key === shown.key || !staggered) return
    const timer = setTimeout(
      () => {
        setShown(latest.current)
      },
      motionKit.staggerDelay(index) * 1000,
    )
    return () => {
      clearTimeout(timer)
    }
  }, [key, shown.key, staggered, index, motionKit])

  const markerSize = marker === "icon" ? ICON_SIZE : DOT_SIZE
  const ball = useBall({
    target: 0,
    travel: 0,
    size: markerSize,
    motion: kickMotion,
    squashOn: "stop",
  })
  const { charge, release, raw } = ball

  // The change: charge toward the label, then the kick into the left wall. Errors never bounce.
  const spoken = textOf(current.label) || current.key
  // The live region speaks only after a change, never on mount.
  const [announced, setAnnounced] = useState({ key: current.key, text: "" })
  if (announced.key !== current.key) setAnnounced({ key: current.key, text: `Status: ${spoken}` })
  // The painted tone swaps in one move: at the squash peak when the dot kicks, halfway through
  // the label roll when it does not (errors, no marker), at once with reduced motion.
  const kicks = !motionKit.reduced && current.tone !== "destructive" && marker !== "none"
  const anticipation = kickMotion.seconds(kickMotion.values.anticipation)
  const changeTime = kickMotion.seconds(kickMotion.values.duration)
  const rollTime = changeTime * LABEL_ROLL
  const swapAt = kicks ? anticipation + changeTime * KICK_IN : rollTime / 2
  const timing: RollTiming = {
    reduced: motionKit.reduced,
    delay: Math.max(0, swapAt - rollTime / 2),
    duration: rollTime,
    fade: motionKit.seconds(durations.fade),
  }
  const [paint, setPaint] = useState({ key: current.key, tone: current.tone })
  if (paint.key === current.key ? paint.tone !== current.tone : motionKit.reduced) {
    setPaint({ key: current.key, tone: current.tone })
  }
  // Read in the effect without making it a dependency: the swap mid-kick must not restart it.
  const painted = useRef(paint)
  useLayoutEffect(() => {
    painted.current = paint
  })
  const [ripple, setRipple] = useState<{ key: string; tone: StatusBadgeTone } | null>(null)
  useEffect(() => {
    if (painted.current.key === current.key || motionKit.reduced) return
    const next = { key: current.key, tone: current.tone }
    const from = painted.current.tone
    const reach = kickMotion.values.squash * KICK_REACH * markerSize
    let kick: ReturnType<typeof animate> | undefined
    const swap = setTimeout(() => {
      setPaint(next)
      if (from !== next.tone) setRipple({ key: next.key, tone: from })
    }, swapAt * 1000)
    let charged: ReturnType<typeof setTimeout> | undefined
    if (kicks) {
      charge(1)
      charged = setTimeout(() => {
        release()
        kick = animate(raw, [0, -reach, -reach, 0], {
          duration: changeTime,
          times: [0, KICK_IN, KICK_HOLD, 1],
          ease: ["easeOut", "linear", "easeOut"],
        })
      }, anticipation * 1000)
    }
    return () => {
      clearTimeout(swap)
      if (charged) clearTimeout(charged)
      kick?.stop()
      raw.set(0)
      setPaint(next)
    }
  }, [
    current.key,
    current.tone,
    kicks,
    motionKit.reduced,
    swapAt,
    anticipation,
    changeTime,
    markerSize,
    kickMotion,
    charge,
    release,
    raw,
  ])

  // Width reflow: the label box springs to the entering label's width.
  const width = useMotionValue<number | string>("auto")
  const labelRef = useRef<HTMLSpanElement | null>(null)
  const widthTarget = useRef<number | null>(null)
  // The widest label in the box during a change: until the box reaches it, the edge fades.
  const widest = useRef(0)
  const reflowMask = useTransform(width, (value) => {
    const vertical = `linear-gradient(to bottom, transparent, #000 ${SOFT_EDGE}, #000 calc(100% - ${SOFT_EDGE}), transparent)`
    const cut = typeof value === "number" && value < widest.current - 0.5
    return cut
      ? `${vertical}, linear-gradient(to right, #000 calc(100% - ${REFLOW_EDGE}), transparent)`
      : vertical
  })
  /*
   * The width works around the roll so no label is ever sliced: growing, the pill is at the
   * new width by the time the new label reaches 20% (a quick ease-out from the change);
   * shrinking, it waits until the old label is under 20%, then settles on the calm spring
   * (never a bounce: a pill that springs narrower than its label would cut it). With reduced
   * motion the width changes with the label, at once.
   */
  const growTime = timing.delay + timing.duration * LABEL_VISIBLE
  const shrinkAt = timing.delay + timing.duration * (1 - LABEL_VISIBLE)
  const reflowGrow = useMemo(
    () => (motionKit.reduced ? instant : { duration: growTime, ease: "easeOut" as const }),
    [motionKit.reduced, growTime],
  )
  const reflowShrink = useMemo(
    () => (motionKit.reduced ? instant : { ...motionKit.springCalm, delay: shrinkAt }),
    [motionKit.reduced, motionKit.springCalm, shrinkAt],
  )
  useLayoutEffect(() => {
    const node = labelRef.current
    if (!node) return
    const next = node.offsetWidth
    if (widthTarget.current === null) {
      widest.current = next
      width.set(next)
    } else if (next !== widthTarget.current) {
      widest.current = Math.max(next, widthTarget.current)
      animate(width, next, {
        ...(next > widthTarget.current ? reflowGrow : reflowShrink),
        onComplete: () => {
          widest.current = next
          width.set(next)
        },
      })
    }
    widthTarget.current = next
  }, [current.key, width, reflowGrow, reflowShrink])
  useEffect(() => {
    const node = labelRef.current
    if (!node || typeof ResizeObserver === "undefined") return
    // Late web fonts change the label's width: follow it without animating.
    const observer = new ResizeObserver(() => {
      const next = node.offsetWidth
      if (next === widthTarget.current || width.isAnimating()) return
      widthTarget.current = next
      widest.current = next
      width.set(next)
    })
    observer.observe(node)
    return () => {
      observer.disconnect()
    }
  }, [current.key, width])

  // Live breath: only on screen, in a visible tab, without reduced motion.
  const dotRef = useRef<HTMLSpanElement | null>(null)
  const breathing = (pulse ?? paint.tone === "live") && marker !== "none"
  const { shouldAnimate } = useShouldAnimate(dotRef)
  const breathe = breathing && shouldAnimate
  const breathDuration = motionKit.seconds(LIVE_BREATH)

  // Reduced motion: a still ring around the live dot; the marker makes room for it so the ring
  // keeps the pill's top inset on its left and 4 px or more to the label.
  const stillRing = breathing && motionKit.reduced

  const interactive = child !== null

  // The detail card: open on hover, focus and tap (focus), closed on leave, blur and Escape. The
  // clock is read each time it opens (never in render), so the relative time is always current.
  const detailId = useId()
  const described = detail !== undefined || since !== undefined
  const [open, setOpen] = useState(false)
  const [now, setNow] = useState<number | null>(null)
  const show = (value: boolean) => {
    if (value) setNow(Date.now())
    setOpen(value)
  }
  // Kept inside the viewport with an 8 px gutter: a badge at a row's end must not push it off.
  const cardRef = useRef<HTMLSpanElement | null>(null)
  const [shift, setShift] = useState(0)
  useLayoutEffect(() => {
    const node = cardRef.current
    if (!open || !node) return
    const box = node.getBoundingClientRect()
    const room = document.documentElement.clientWidth - 8
    // The box already carries the last shift: take it out, then keep it inside the gutter.
    setShift((last) => {
      const left = box.left - last
      const right = box.right - last
      return left < 8 ? 8 - left : right > room ? room - right : 0
    })
  }, [open])

  const rippleNode = ripple && (
    <span
      aria-hidden
      className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]"
    >
      <motion.span
        key={ripple.key}
        className={cn(
          "absolute top-1/2 rounded-full bg-[radial-gradient(circle,transparent_45%,color-mix(in_oklab,var(--sb-tone)_45%,transparent)_62%,transparent_70%)]",
          tones[ripple.tone],
        )}
        style={{
          width: RIPPLE_SIZE,
          height: RIPPLE_SIZE,
          left: labelHidden ? "50%" : marker === "none" ? 8 : RIPPLE_AT,
          marginLeft: -RIPPLE_SIZE / 2,
          marginTop: -RIPPLE_SIZE / 2,
        }}
        initial={{ scale: DOT_SIZE / RIPPLE_SIZE, opacity: 1 }}
        animate={{ scale: 1, opacity: 0 }}
        transition={{ duration: changeTime * RIPPLE_TIME, ease: "easeOut" }}
        onAnimationComplete={() => {
          setRipple(null)
        }}
      />
    </span>
  )

  const sinceText = since !== undefined && now !== null ? ago(since, now) : ""
  const detailNode = described && (
    // aria-hidden keeps the card out of a button's name; the description is a hidden twin.
    <motion.span
      aria-hidden
      data-slot="status-badge-detail"
      className={cn(
        "absolute bottom-full left-1/2 z-50 -translate-x-1/2 pb-1.5 text-left font-normal whitespace-normal",
        !open && "pointer-events-none",
      )}
      style={{ x: shift, originY: 1 }}
      initial={false}
      animate={open ? { opacity: 1, scale: 1, y: 0 } : CARD_CLOSED}
      transition={motionKit.reduced ? motionKit.fade : motionKit.springSmall}
    >
      <span
        ref={cardRef}
        className="block w-max max-w-64 rounded-xl border bg-popover px-2.5 py-1.5 text-xs text-popover-foreground shadow-[0_8px_24px_-8px_color-mix(in_oklab,var(--sb-tone)_40%,rgb(0_0_0/0.3))]"
      >
        <span className="flex items-center gap-1.5 font-medium">
          <span className="size-1.5 shrink-0 rounded-full bg-[var(--sb-tone)]" />
          <span>
            {spoken}
            {sinceText && <span className="font-normal text-muted-foreground"> · {sinceText}</span>}
          </span>
        </span>
        {detail !== undefined && (
          <span className="mt-0.5 block text-muted-foreground">{detail}</span>
        )}
      </span>
    </motion.span>
  )

  const markerNode =
    marker === "none" ? null : (
      <span
        ref={dotRef}
        aria-hidden
        data-slot="status-badge-marker"
        className={cn(
          "relative inline-flex shrink-0 items-center justify-center",
          stillRing && sizes[size].ring,
        )}
        style={{ width: markerSize, height: markerSize }}
      >
        {breathing && !motionKit.reduced && (
          <motion.span
            className="absolute inset-0 rounded-full bg-[color-mix(in_oklab,var(--sb-tone)_45%,transparent)]"
            initial={false}
            animate={
              breathe
                ? { scale: [1, HALO_SPREAD], opacity: [HALO_START, HALO_START * HALO_HOLD, 0] }
                : { scale: 1, opacity: 0 }
            }
            transition={
              breathe
                ? { duration: breathDuration, repeat: Infinity, ease: "easeOut" }
                : motionKit.fade
            }
          />
        )}
        {stillRing && (
          // Still halo for reduced motion: a 2 px ring 1 px off the dot, the tone darkened
          // toward the foreground so it holds 3:1 on the tint and "live" never reads as "success".
          <span className="absolute -inset-[3px] rounded-full border-2 border-[color-mix(in_oklab,var(--sb-tone)_75%,var(--foreground))]" />
        )}
        <motion.span
          className="absolute inset-0"
          initial={false}
          animate={breathe ? { scale: [1, BREATH_SCALE, 1] } : { scale: 1 }}
          transition={
            breathe
              ? { duration: breathDuration, repeat: Infinity, ease: "easeInOut" }
              : motionKit.fade
          }
        >
          {/* Wall squash: flattens against the badge's left wall on a status change. */}
          <motion.span
            className="absolute inset-0"
            style={{ scaleX: ball.wallAlong, scaleY: ball.wallAcross, originX: 0 }}
          >
            {/* Charge stretch: leans toward the label before the kick. */}
            <motion.span
              className={cn(
                "absolute inset-0 flex items-center justify-center rounded-full",
                marker === "dot"
                  ? "bg-[var(--sb-tone)] shadow-[0_0_0_1px_color-mix(in_oklab,var(--sb-tone)_60%,var(--foreground))]"
                  : "text-[color-mix(in_oklab,var(--sb-tone)_75%,var(--foreground))] [&_svg]:size-3",
              )}
              style={{ originX: ball.anchor }}
              initial={false}
              animate={{ scaleX: ball.chargePose.along, scaleY: ball.chargePose.across }}
              transition={kickMotion.springSmall}
            >
              {marker === "icon" ? icon : null}
            </motion.span>
          </motion.span>
        </motion.span>
      </span>
    )

  const labelNode = labelHidden ? (
    <span className="sr-only">{current.label}</span>
  ) : (
    <motion.span
      data-slot="status-badge-label"
      className={cn("relative inline-flex h-full items-center overflow-hidden", sizes[size].label)}
      style={{ width, maskImage: reflowMask, WebkitMaskImage: reflowMask }}
    >
      <AnimatePresence mode="popLayout" initial={false} custom={timing}>
        <motion.span
          key={current.key}
          ref={labelRef}
          className="inline-block whitespace-nowrap"
          custom={timing}
          variants={labelRoll}
          initial="enter"
          animate="rest"
          exit="leave"
        >
          {current.label}
        </motion.span>
      </AnimatePresence>
    </motion.span>
  )

  const content = (
    <>
      {rippleNode}
      {markerNode}
      {labelNode}
      {detailNode}
    </>
  )

  const rootProps = {
    ref,
    "data-slot": "status-badge",
    "data-tone": current.tone,
    "data-paint": paint.tone,
    className: cn(
      "relative inline-flex shrink-0 items-center gap-1.5 rounded-full align-middle font-medium text-foreground",
      "bg-[color-mix(in_oklab,var(--sb-tone)_var(--sb-tint),transparent)] [--sb-rim:25%]",
      "shadow-[0_0_0_1px_color-mix(in_oklab,var(--sb-tone)_var(--sb-rim),transparent),inset_0_1px_0_0_rgb(255_255_255/0.5)] dark:shadow-[0_0_0_1px_color-mix(in_oklab,var(--sb-tone)_var(--sb-rim),transparent),inset_0_1px_0_0_rgb(255_255_255/0.06)]",
      "transition-[translate]",
      tones[paint.tone],
      labelHidden ? cn(sizes[size].alone, "justify-center") : cn(sizes[size].pill, "px-2"),
      interactive &&
        // Hover and press deepen the tint; the pill sinks a pixel while pressed. The pseudo
        // element keeps a 24 px hit area on the 20-22 px pill.
        "cursor-pointer outline-none select-none before:absolute before:inset-x-0 before:top-1/2 before:h-6 before:-translate-y-1/2 before:content-[''] hover:[--sb-rim:40%] hover:[--sb-tint:18%] focus-visible:ring-[3px] focus-visible:ring-ring/50 active:translate-y-px active:[--sb-rim:40%] active:[--sb-tint:18%]",
      described &&
        !interactive &&
        "outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
      className,
    ),
    style,
    ...(described && {
      "aria-describedby": detailId,
      tabIndex: interactive ? undefined : 0,
    }),
    onPointerEnter: (event: PointerEvent<HTMLSpanElement>) => {
      onPointerEnter?.(event)
      if (described && event.pointerType !== "touch") show(true)
    },
    onPointerLeave: (event: PointerEvent<HTMLSpanElement>) => {
      onPointerLeave?.(event)
      if (event.pointerType !== "touch") setOpen(false)
    },
    onFocus: (event: FocusEvent<HTMLSpanElement>) => {
      onFocus?.(event)
      if (described) show(true)
    },
    onBlur: (event: FocusEvent<HTMLSpanElement>) => {
      onBlur?.(event)
      setOpen(false)
    },
    onKeyDown: (event: KeyboardEvent<HTMLSpanElement>) => {
      onKeyDown?.(event)
      if (event.key === "Escape" && open) setOpen(false)
    },
    ...props,
  }

  return (
    <>
      {child ? (
        <Slot {...rootProps}>
          {cloneElement(child as ReactElement<{ children?: ReactNode }>, undefined, content)}
        </Slot>
      ) : (
        <span {...rootProps}>{content}</span>
      )}
      {described && (
        <span id={detailId} hidden>
          {sinceText && `${sinceText}. `}
          {detail}
        </span>
      )}
      {announce && (
        <span role="status" className="sr-only">
          {announced.text}
        </span>
      )}
    </>
  )
}
