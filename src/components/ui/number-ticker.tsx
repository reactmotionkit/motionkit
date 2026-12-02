"use client"

import {
  animate,
  motion,
  type MotionValue,
  useInView,
  useMotionValue,
  useTransform,
} from "motion/react"
import { type ComponentProps, useCallback, useEffect, useMemo, useRef, useState } from "react"

import { composeRefs } from "@/lib/compose-refs"
import { durations, easings, type Temperament } from "@/lib/motion"
import { useMotionKit } from "@/lib/motion-kit"
import { cn } from "@/lib/utils"

/*
 * Number ticker: an odometer. Every digit is a fixed, tabular slot whose column of 0-9 rolls
 * on the temperament spring (charge: it pulls back a little; action: it spins, low digits
 * first; settle: the spring's own bounce past the digit). A 2 px brand bar under the number
 * fills on the same timeline and squashes against its end when the count lands. Digits are
 * only translated, never scaled, and every slot exists from the first frame, so nothing
 * around the number moves.
 *
 * Later changes point at what moved: the bar gives up its full fill and draws itself under the
 * digits that changed only (so 48,210 -> 48,350 underlines "350"), growing from the units on the
 * roll's own timeline, while those digits take the trend tone. After a short hold both let go.
 */

/** Count length when `duration` is not set: long enough to see low digits spin, short for a dashboard. */
const DEFAULT_COUNT_SECONDS = 1.8

/* The count starts once the number is 10% inside the viewport, so people see it land. */
const IN_VIEW_MARGIN = "0px 0px -10% 0px"

/*
 * Extra full turns a column may make on a big change (units spin, thousands just roll).
 * One keeps the strip short: a blank, the start loop, a loop for wrapping past 9, the spin.
 */
const MAX_SPINS = 1
const LOOPS = MAX_SPINS + 2
/* Blank cell (no digit there yet), LOOPS x 0-9, and a trailing 0 so a 9 rolling on stays whole. */
const CELLS = [" ", ...Array.from({ length: LOOPS * 10 + 1 }, (_, i) => String(i % 10))]

/*
 * Charge: the column pulls back by `squash` x this many digit heights before the throw
 * (lively 0.15 of a digit); at the raw squash (5%) the dip would be under a pixel.
 */
const CHARGE_CELLS = 3

/*
 * Landing: the 2 px bar thickens by `squash` x this and shortens by `squash` against its end
 * (lively: twice as thick, 5% shorter), clamped so playful never turns it into a block.
 */
const BAR_SQUASH = 20
const MAX_BAR_THICKEN = 2.5

/* Soft top and bottom edge of each slot, outside the line box so a digit at rest is never dimmed. */
const SLOT_EDGE = "0.1em"
/*
 * How long a change stays marked once it lands: long enough to read which digits moved,
 * short enough that a live number every couple of seconds is calm between ticks.
 */
const CHANGE_HOLD_SECONDS = 0.6

const SLOT_MASK = `linear-gradient(to bottom, transparent, #000 ${SLOT_EDGE}, #000 calc(100% - ${SLOT_EDGE}), transparent)`

export interface NumberTickerProps extends Omit<ComponentProps<"span">, "children"> {
  /** The number to count to. Changing it later rolls from the number on screen. */
  value: number
  /** The number to count from. */
  from?: number
  /** Count duration in seconds (how long the digits roll). */
  duration?: number
  /** Delay before counting starts once visible, in seconds. */
  delay?: number
  /** BCP 47 locale used to format the number. Fixed by default so server and client agree. */
  locale?: string
  /**
   * `Intl.NumberFormat` options, e.g. `{ style: "currency", currency: "EUR" }`.
   * Without fraction digit options, the count uses as many decimals as `value`
   * and `from`, so intermediate frames never show extra digits.
   */
  format?: Intl.NumberFormatOptions
  /**
   * Keep the slots of `from` after the count, so a number counting down keeps the width it
   * started with. Turn off to shrink to the final value once it lands. Slots are always
   * reserved while counting, so text around the number never shifts mid-count.
   */
  reserveWidth?: boolean
  /** The brand bar under the number that fills with the count. Turn off for numbers inside a sentence. */
  bar?: boolean
  /**
   * Tone of a change after the first count: `true` marks a rise success and a fall destructive,
   * `"inverse"` the opposite (latency, open tickets), `false` keeps the brand color for both.
   */
  trend?: boolean | "inverse"
  /**
   * Announce each new value politely to screen readers once it lands (`aria-live="polite"`).
   * Each roll is one announcement, so a live number never floods the reader mid-count.
   */
  announce?: boolean
  /** Motion intensity: how far digits pull back, bounce and stagger, how hard the bar squashes. Wins over `MotionKitProvider`. */
  temperament?: Temperament
}

/** A digit 0-9, or `null` for an empty slot (a digit the other end of the count does not have). */
type Cell = number | null

/** Tone of a marked change: a good move, a bad one, or neutral (brand). */
type Tone = "good" | "bad" | "brand"

interface Column {
  index: MotionValue<number>
  node: HTMLElement | null
}

/** The digit a strip position shows, `null` for the blank. */
function cellAt(index: number): Cell {
  const i = Math.round(index)
  return i < 1 ? null : (i - 1) % 10
}

interface Sections {
  prefix: string
  int: string[]
  frac: string[]
  suffix: string
}

type Slot =
  | { kind: "digit"; key: string; target: Cell; start: Cell; place: number; rank: number }
  | { kind: "glyph"; key: string; char: string; visible: boolean }

function decimalsOf(n: number) {
  if (!Number.isFinite(n)) return 0
  const [, fraction = ""] = String(n).split(".")
  return Math.min(fraction.length, 20)
}

/** Splits a formatted number into sign/currency, integer, fraction and unit, whatever the locale. */
function sectionsOf(formatter: Intl.NumberFormat, n: number): Sections {
  const out: Sections = { prefix: "", int: [], frac: [], suffix: "" }
  let stage = 0
  for (const part of formatter.formatToParts(n)) {
    const int = part.type === "integer" || part.type === "group"
    const frac = part.type === "decimal" || part.type === "fraction"
    if (int && stage <= 1) {
      stage = 1
      out.int.push(...Array.from(part.value))
    } else if (frac && stage <= 2) {
      stage = 2
      out.frac.push(...Array.from(part.value))
    } else if (stage === 0) {
      out.prefix += part.value
    } else {
      stage = 3
      out.suffix += part.value
    }
  }
  return out
}

function cellOf(char: string | undefined): Cell | "glyph" {
  if (char === undefined) return null
  return /^[0-9]$/.test(char) ? Number(char) : "glyph"
}

/** Strip index of a cell in the first loop (0 is the blank). */
function indexOf(cell: Cell) {
  return cell === null ? 0 : 1 + cell
}

/** The same glyph in the loop a roll starts from: the bottom loop going up, the top one going down. */
function rebase(index: number, up: boolean) {
  if (index < 1) return index
  const offset = (((index - 1) % 10) + 10) % 10
  return 1 + offset + (up ? 0 : 10 * (LOOPS - 1))
}

/** Where a column lands: the next copy of the digit in the direction of the count, plus spins. */
function landingOf(from: number, cell: Cell, up: boolean, spins: number) {
  if (cell === null) return 0
  if (from < 1) return 1 + cell
  let to = indexOf(cell) + (up ? 0 : 10 * (LOOPS - 1))
  if (up) {
    while (to < from - 0.001) to += 10
    to += 10 * spins
  } else {
    while (to > from + 0.001) to -= 10
    to -= 10 * spins
  }
  return Math.min(Math.max(to, 0), CELLS.length - 1)
}

/**
 * An odometer for a number: when it scrolls into view each digit rolls from `from` to `value`,
 * low digits first, and a brand bar fills underneath, then squashes as the count lands. Later
 * changes roll from the number on screen and the bar marks the digits that moved, in the trend
 * tone. Screen readers always get the final value; reduced
 * motion shows it at once.
 */
export function NumberTicker({
  value,
  from = 0,
  duration = DEFAULT_COUNT_SECONDS,
  delay = 0,
  locale = "en-US",
  format,
  reserveWidth = true,
  bar = true,
  trend = false,
  announce = false,
  temperament,
  className,
  ref,
  ...props
}: NumberTickerProps) {
  const rootRef = useRef<HTMLSpanElement>(null)
  const valueRef = useRef<HTMLSpanElement>(null)
  const inView = useInView(rootRef, { once: true, margin: IN_VIEW_MARGIN })
  const motionKit = useMotionKit(temperament)
  const { reduced } = motionKit

  // Every number whose slots are on screen: what the count left from, then each new target.
  const [trail, setTrail] = useState<number[]>(() =>
    Object.is(from, value) ? [value] : [from, value],
  )
  if (!Object.is(trail[trail.length - 1], value)) setTrail([...trail, value])

  // Columns register their roll position; the count drives them all from one effect.
  const columns = useRef(new Map<string, Column>())
  const register = useCallback((key: string, column: Column) => {
    columns.current.set(key, column)
    return () => {
      if (columns.current.get(key) === column) columns.current.delete(key)
    }
  }, [])
  const markRef = useRef<HTMLSpanElement>(null)
  const progress = useMotionValue(0)
  const fillOpacity = useMotionValue(1)
  const markLength = useMotionValue(0)
  const markOpacity = useMotionValue(0)
  // The hold that releases the last marked change; it outlives the count's effect on purpose.
  const release = useRef<{ stop: () => void } | undefined>(undefined)
  const [spoken, setSpoken] = useState(value)
  const barLength = useMotionValue(1)
  const barThickness = useMotionValue(1)
  // The value the last count aimed at, the one it landed on, and its direction.
  const aimed = useRef(from)
  const landed = useRef<number | undefined>(undefined)
  const rising = useRef(value >= from)

  // Keyed by value, not identity, so inline `format` objects don't restart the count.
  const formatKey = JSON.stringify(format ?? {})
  const formatter = useMemo(() => {
    const options = JSON.parse(formatKey) as Intl.NumberFormatOptions
    const explicit =
      options.minimumFractionDigits !== undefined ||
      options.maximumFractionDigits !== undefined ||
      options.maximumSignificantDigits !== undefined ||
      options.notation !== undefined
    if (!explicit) {
      // Pin the decimals to what the end state needs, within the style's own range
      // (currency keeps its cents, percent its whole numbers).
      const range = new Intl.NumberFormat(locale, options).resolvedOptions()
      const min = range.minimumFractionDigits ?? 0
      const max = range.maximumFractionDigits ?? 3
      const digits = Math.min(Math.max(decimalsOf(value), decimalsOf(from), min), max)
      options.minimumFractionDigits = digits
      options.maximumFractionDigits = digits
    }
    return new Intl.NumberFormat(locale, options)
  }, [locale, formatKey, value, from])

  const started = inView || reduced
  const plan = useMemo(() => {
    const kept = reserveWidth && !trail.some((n) => Object.is(n, from)) ? [from, ...trail] : trail
    const all = kept.map((n) => sectionsOf(formatter, n))
    const target = sectionsOf(formatter, value)
    const start = sectionsOf(formatter, trail[0] ?? value)
    const shown = started ? target : start
    const slots: Slot[] = []
    // Integer digits align on the right, fraction digits on the decimal separator.
    const intLength = Math.max(...all.map((s) => s.int.length))
    const fracLength = Math.max(...all.map((s) => s.frac.length))
    const at = (s: Sections, side: "int" | "frac", i: number) =>
      side === "int" ? s.int[s.int.length - 1 - i] : s.frac[i]
    const add = (side: "int" | "frac", i: number, place: number) => {
      const key = `${side}${i}`
      const cells = all.map((s) => cellOf(at(s, side, i)))
      const end = cellOf(at(target, side, i))
      const begin = cellOf(at(start, side, i))
      if (cells.every((c) => c !== "glyph") && end !== "glyph" && begin !== "glyph") {
        slots.push({ kind: "digit", key, target: end, start: begin, place, rank: 0 })
        return
      }
      const char = at(target, side, i) ?? all.map((s) => at(s, side, i)).find(Boolean) ?? ""
      slots.push({ kind: "glyph", key, char, visible: at(shown, side, i) !== undefined })
    }
    for (let i = intLength - 1; i >= 0; i--) add("int", i, 10 ** i)
    for (let i = 0; i < fracLength; i++) add("frac", i, 10 ** -i)
    // Stagger right to left: the lowest digit moves first, as on a meter.
    let rank = 0
    for (let i = slots.length - 1; i >= 0; i--) {
      const slot = slots[i]
      if (slot?.kind === "digit") slot.rank = rank++
    }
    return { slots, prefix: shown.prefix, suffix: shown.suffix, lastRank: Math.max(rank - 1, 0) }
  }, [formatter, trail, value, from, reserveWidth, started])

  useEffect(() => () => release.current?.stop(), [])

  useEffect(() => {
    const digits = plan.slots.filter((slot) => slot.kind === "digit")
    const settle = () => {
      const next = reserveWidth && !Object.is(from, value) ? [from, value] : [value]
      setTrail((current) => (current.join("|") === next.join("|") ? current : next))
      setSpoken(value)
    }
    const nodes = digits.map((slot) => columns.current.get(slot.key)?.node ?? null)
    const unmark = () => {
      for (const node of nodes) if (node) delete node.dataset.tone
    }
    /* Tints the moved digits and lays the mark from the first of them to the last digit. */
    const mark = (moved: Set<string>, up: boolean) => {
      release.current?.stop()
      release.current = undefined
      unmark()
      const changed = digits.flatMap((slot, i) => (moved.has(slot.key) ? [nodes[i]] : []))
      const first = changed[0]
      const last = nodes[nodes.length - 1]
      if (!first || !last) {
        markOpacity.jump(0)
        fillOpacity.jump(1)
        return false
      }
      const good = trend === "inverse" ? !up : up
      const tone: Tone = trend === false ? "brand" : good ? "good" : "bad"
      for (const node of changed) if (node) node.dataset.tone = tone
      const line = markRef.current
      if (line) {
        line.dataset.tone = tone
        line.style.left = `${first.offsetLeft}px`
        line.style.width = `${last.offsetLeft + last.offsetWidth - first.offsetLeft}px`
      }
      return true
    }
    /* After the hold the digits lose their tone, the mark fades and the full fill returns. */
    const letGo = (fade: typeof motionKit.tween) => {
      let held = true
      const hold = animate(0, 1, { duration: motionKit.seconds(CHANGE_HOLD_SECONDS) })
      const after: { stop: () => void }[] = []
      void hold.then(() => {
        if (!held) return
        unmark()
        after.push(animate(markOpacity, 0, fade), animate(fillOpacity, 1, fade))
      })
      release.current = {
        stop: () => {
          held = false
          hold.stop()
          for (const animation of after) animation.stop()
        },
      }
    }

    if (reduced) {
      const changed = landed.current !== undefined && !Object.is(landed.current, value)
      const moved = new Set<string>()
      for (const slot of digits) {
        const index = columns.current.get(slot.key)?.index
        if (index && cellAt(index.get()) !== slot.target) moved.add(slot.key)
        index?.jump(indexOf(slot.target))
      }
      progress.jump(1)
      // Static version of the change mark: it appears at once, holds, then fades.
      if (changed && mark(moved, value > (landed.current ?? value))) {
        markLength.jump(1)
        markOpacity.jump(1)
        fillOpacity.jump(0)
        letGo(motionKit.fade)
      }
      landed.current = value
      aimed.current = value
      let live = true
      void Promise.resolve().then(() => {
        if (live) settle()
      })
      const node = valueRef.current
      const fade = changed && node ? animate(node, { opacity: [0, 1] }, motionKit.fade) : undefined
      return () => {
        live = false
        fade?.stop()
      }
    }
    if (!inView) return
    if (Object.is(landed.current, value) && progress.get() >= 1) return

    const start = aimed.current
    aimed.current = value
    const up = Object.is(start, value) ? rising.current : value > start
    rising.current = up
    const change = Math.abs(value - start)
    const entering = progress.get() < 1
    const lead = motionKit.seconds(delay)
    const charge = motionKit.seconds(motionKit.values.anticipation)
    const pull = motionKit.values.squash * CHARGE_CELLS * (up ? -1 : 1)
    // The roll lasts `duration` (a prop, scaled by the time scale); bounce comes from the temperament.
    const roll = {
      type: "spring",
      visualDuration: motionKit.seconds(duration),
      bounce: motionKit.values.bounce,
    } as const
    const running: { stop: () => void }[] = []
    let live = true
    const moved = new Set<string>()

    for (const slot of digits) {
      const index = columns.current.get(slot.key)?.index
      if (!index) continue
      // Moved = shows another digit than it will land on (a spring still settling does not count).
      if (cellAt(index.get()) !== slot.target) moved.add(slot.key)
      const begin = rebase(index.get(), up)
      index.jump(begin)
      const spins = Math.min(MAX_SPINS, Math.floor(change / (slot.place * 10)))
      const to = landingOf(begin, slot.target, up, spins)
      if (Math.abs(to - begin) < 0.001) continue
      const stagger = motionKit.staggerDelay(slot.rank)
      const charging = animate(index, begin + pull, {
        duration: charge,
        delay: lead,
        ease: easings.outQuart,
      })
      running.push(charging)
      void charging.then(() => {
        if (live) running.push(animate(index, to, { ...roll, delay: stagger }))
      })
    }

    // One timeline: the bar fills from the throw until the last (highest) digit lands.
    const total = motionKit.seconds(duration) + motionKit.staggerDelay(plan.lastRank)
    const timing = { duration: total, delay: lead + charge }
    // A change (not the entrance) draws the mark under the moved digits on the same clock.
    const marking = !entering && mark(moved, up)
    if (marking) {
      markLength.jump(0)
      markOpacity.jump(1)
      running.push(animate(fillOpacity, 0, motionKit.tween))
    }
    const clock = entering
      ? animate(progress, 1, { ...timing, ease: easings.outExpo })
      : animate(markLength, marking ? 1 : markLength.get(), { ...timing, ease: easings.outExpo })
    running.push(clock)
    void clock.then(() => {
      if (!live) return
      landed.current = value
      settle()
      if (marking) letGo(motionKit.tween)
      // Settle: the bar squashes against its end, then springs back.
      const squash = motionKit.values.squash
      if (squash === 0) return
      const thicken = Math.min(1 + squash * BAR_SQUASH, MAX_BAR_THICKEN)
      const hit = { duration: motionKit.seconds(durations.micro), ease: easings.outQuart }
      void animate(barThickness, thicken, hit).then(() => {
        animate(barThickness, 1, motionKit.springSmall)
      })
      void animate(barLength, 1 - squash, hit).then(() => {
        animate(barLength, 1, motionKit.springSmall)
      })
    })

    return () => {
      live = false
      for (const animation of running) animation.stop()
    }
  }, [
    inView,
    reduced,
    value,
    from,
    plan,
    duration,
    delay,
    reserveWidth,
    motionKit,
    trend,
    progress,
    barLength,
    barThickness,
    fillOpacity,
    markLength,
    markOpacity,
  ])

  return (
    <span
      ref={composeRefs(rootRef, ref)}
      data-slot="number-ticker"
      className={cn("relative inline-block whitespace-nowrap tabular-nums", className)}
      {...props}
    >
      <span ref={valueRef} aria-hidden data-slot="number-ticker-value" className="select-none">
        {plan.prefix}
        {plan.slots.map((slot) =>
          slot.kind === "digit" ? (
            <DigitColumn key={slot.key} id={slot.key} start={slot.start} register={register} />
          ) : (
            <motion.span
              key={slot.key}
              initial={false}
              animate={{ opacity: slot.visible ? 1 : 0 }}
              transition={motionKit.tween}
            >
              {slot.char}
            </motion.span>
          ),
        )}
        {plan.suffix}
      </span>
      {bar && (
        // Track and fill: a 2 px rounded bar, the fill scaled from the left, the squash at the right end.
        <motion.span
          aria-hidden
          data-slot="number-ticker-bar"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-0.5 origin-right rounded-[1px] bg-brand-muted"
          style={{ scaleX: barLength, scaleY: barThickness }}
        >
          <motion.span
            data-slot="number-ticker-fill"
            className="block h-full origin-left rounded-[1px] bg-brand"
            style={{ scaleX: progress, opacity: fillOpacity }}
          />
          {/* The change mark: placed under the moved digits, grown from the units end. */}
          <motion.span
            ref={markRef}
            data-slot="number-ticker-mark"
            className="absolute inset-y-0 left-0 w-0 origin-right rounded-[1px] bg-brand data-[tone=bad]:bg-destructive data-[tone=good]:bg-success"
            style={{ scaleX: markLength, opacity: markOpacity }}
          />
        </motion.span>
      )}
      <span
        className="sr-only"
        aria-live={announce ? "polite" : undefined}
        aria-atomic={announce ? true : undefined}
      >
        {formatter.format(announce ? spoken : value)}
      </span>
    </span>
  )
}

interface DigitColumnProps {
  id: string
  /** The digit shown before the first roll. */
  start: Cell
  register: (key: string, column: Column) => () => void
}

/** One tabular slot: an invisible 0 holds the width, a strip of digits rolls behind a soft mask. */
function DigitColumn({ id, start, register }: DigitColumnProps) {
  const index = useMotionValue(indexOf(start))
  const y = useTransform(index, (i) => `${(-i / CELLS.length) * 100}%`)
  const nodeRef = useRef<HTMLSpanElement>(null)
  useEffect(() => register(id, { index, node: nodeRef.current }), [register, id, index])
  return (
    <span
      ref={nodeRef}
      data-slot="number-ticker-digit"
      className="relative -my-[0.1em] inline-block py-[0.1em] transition-colors data-[tone=bad]:text-destructive data-[tone=brand]:text-brand data-[tone=good]:text-success"
      style={{ maskImage: SLOT_MASK, WebkitMaskImage: SLOT_MASK }}
    >
      <span className="invisible">0</span>
      <motion.span
        className="absolute inset-x-0 top-[0.1em] flex flex-col items-center"
        style={{ y }}
      >
        {CELLS.map((cell, i) => (
          <span key={i}>{cell}</span>
        ))}
      </motion.span>
    </span>
  )
}
