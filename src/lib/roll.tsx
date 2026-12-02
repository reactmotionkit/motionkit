"use client"

import { animate, motion, type MotionValue, useMotionValue, useTransform } from "motion/react"
import { type ComponentProps, useEffect, useMemo, useRef, useState } from "react"

import { useMotionKit } from "@/lib/motion-kit"
import type { MotionTokens, Temperament } from "@/lib/motion"
import { cn } from "@/lib/utils"

/**
 * Roll: digits travel vertically like a ball between stops (docs/plan/SHAPE-LANGUAGE.md).
 * Each digit is a soft-edged cell holding a ring of 0-9; when the value changes, only the
 * changed digits roll, upward when the value grows and downward when it shrinks, on the
 * temperament's spring (or the calm spring in tables). The changed digits roll in lockstep, one
 * line at the same pace, so every frame shows them at one height (a digit with a shorter way
 * waits on its stop for the others) and all nod together at the end. Figures are tabular and the width
 * is reserved for `reserveFor`, so the layout never shifts. Glyphs are only translated,
 * never scaled. The formatted value is exposed once to assistive tech; the rolling cells
 * are `aria-hidden`. With reduced motion the changed digits swap with a short crossfade.
 */

const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9] as const

/*
 * A digit of the ring is drawn at its distance from the current position, wrapped into
 * [-5, 5) lines: the column behaves as an endless odometer strip, so 9 -> 0 going up
 * continues upward instead of rewinding through 8..1.
 */
function wrapped(distance: number) {
  return ((((distance + 5) % 10) + 10) % 10) - 5
}

/**
 * Where a digit's strip should travel to show `digit`, starting from the strip's current
 * (possibly fractional, mid-roll) position: forward (`direction` 1) or backward (-1), never
 * more than one turn. Exported for tests and for components that drive their own strips.
 */
export function rollTarget(current: number, digit: number, direction: 1 | -1) {
  const ahead = (((digit - current) % 10) + 10) % 10
  return direction > 0 ? current + ahead : current - ((10 - ahead) % 10)
}

/*
 * The window of a cell. Digits are drawn on a strip one STEP apart and seen through a window
 * centred on the line, WINDOW above and below the centre, whose outer FADE dissolves into
 * transparent. Digit ink (baseline to cap height) sits about 0.37em around the centre of the
 * line box, so a digit at rest is wholly inside the solid part, and its neighbours on the strip
 * (one STEP away) are wholly outside the window: no peeking at rest, whatever the line height.
 * STEP is twice the window, so at every instant of a roll the leaving and the arriving digit
 * share the window, each sliced by its edge like an odometer: at mid-roll the bottom half of
 * one and the top half of the other. The cell is never empty, and a glyph off its baseline is
 * always cut by the window, never shown whole. The window stays within the line box for normal
 * line heights, so no glyph ever reaches the text above or below the number.
 */
const WINDOW = 0.55
const FADE = 0.1
const STEP = WINDOW * 2
const MASK = `linear-gradient(to bottom, transparent calc(50% - ${WINDOW}em), #000 calc(50% - ${WINDOW - FADE}em), #000 calc(50% + ${WINDOW - FADE}em), transparent calc(50% + ${WINDOW}em))`

/*
 * The `clean` window (opt-in): no mask slices a glyph, so no sliver of a digit ever hangs at
 * the cell's edge. The strip is shorter (CLEAN_STEP per line instead of STEP) and each digit
 * fades by its distance from the centre, `1 - (d / CLEAN_FADE)^2`: wholly gone by
 * CLEAN_FADE lines (0.6em off centre). At half opacity its ink (0.37em around its centre)
 * reaches about 0.8em, so only a near-transparent glyph ever passes the line box of normal
 * line heights. At mid-roll both digits show
 * at about 56%, 0.8em apart, so their ink never overlaps: the cell is never empty, never
 * doubled, and nothing is cut.
 */
const CLEAN_STEP = 0.8
const CLEAN_FADE = 0.75

function cleanOpacity(distance: number) {
  const share = Math.min(1, Math.abs(distance) / CLEAN_FADE)
  return 1 - share * share
}

/*
 * Once the strip has reached its stop, the spring's overshoot and settle are worth an eighth
 * of a step: the digit nods past its stop, its neighbour stays out of the window.
 */
const OVERSHOOT_LINES = 0.12

interface DigitProps {
  digit: number
  /** +1 when the whole value grew, -1 when it shrank. */
  direction: 1 | -1
  /** Mounted after the first paint: fade in on its own digit (never a leading 0). */
  rollIn: boolean
  /**
   * Lines travelled by the longest-rolling digit of this change. Each digit covers lines at
   * that shared pace and waits on its stop, so the moving digits always share one height.
   * Default: its own travel (each digit spans the whole spring).
   */
  span?: number
  motion: MotionTokens
  calm: boolean
  /** The unmasked, distance-faded window (see CLEAN_STEP). */
  clean: boolean
}

function RollDigit({ digit, direction, rollIn, span, motion: tokens, calm, clean }: DigitProps) {
  const position = useMotionValue(digit)
  const opacity = useMotionValue(rollIn ? 0 : 1)
  const shown = useRef(digit)

  // A cell added by a longer value (999 -> 1,000) fades in on its digit while the others roll.
  useEffect(() => {
    if (opacity.get() === 1) return
    const fade = animate(opacity, 1, tokens.reduced ? tokens.fade : tokens.tween)
    return () => {
      fade.stop()
    }
  }, [opacity, tokens])

  useEffect(() => {
    if (shown.current === digit) return
    shown.current = digit
    if (tokens.reduced) {
      position.jump(digit)
      opacity.jump(0)
      const fade = animate(opacity, 1, tokens.fade)
      return () => {
        fade.stop()
      }
    }
    // Retarget from wherever the strip is now (interruptible), travelling in the value's direction.
    const start = position.get()
    const target = rollTarget(start, digit, direction)
    const travel = target - start
    const sign = Math.sign(travel)
    const own = Math.abs(travel)
    const lines = Math.max(span ?? own, own)
    let arrived = false
    /*
     * The spring drives progress 0 -> 1. On the way there it spans the whole travel; once
     * it has reached the stop, its overshoot and settle are scaled to OVERSHOOT_LINES, so a
     * digit that rolled through eight others peeks as much as one that moved by one.
     */
    const control = animate(0, 1, {
      ...(calm ? tokens.springCalm : tokens.spring),
      onUpdate: (progress) => {
        if (progress >= 1) arrived = true
        position.set(
          arrived
            ? target + (progress - 1) * sign * OVERSHOOT_LINES
            : start + sign * Math.min(own, lines * progress),
        )
      },
    })
    return () => {
      control.stop()
    }
    // `span` is read when the digit changes; a new span alone starts nothing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [digit, direction, tokens, calm, position, opacity])

  return (
    <motion.span
      data-slot="roll-digit"
      className="inline-block"
      style={
        clean
          ? { opacity }
          : {
              opacity,
              // Only this cell's own digits, inside its window, ever show in it.
              maskImage: MASK,
              WebkitMaskImage: MASK,
            }
      }
    >
      <span className="relative block">
        <span className="invisible">{digit}</span>
        {DIGITS.map((d) =>
          clean ? (
            <CleanRingDigit key={d} digit={d} position={position} />
          ) : (
            <RingDigit key={d} digit={d} position={position} />
          ),
        )}
      </span>
    </motion.span>
  )
}

function RingDigit({ digit, position }: { digit: number; position: MotionValue<number> }) {
  const y = useTransform(position, (p) => `${wrapped(digit - p) * STEP}em`)
  // Digits more than one step away can never reach the window: skip painting them.
  const visibility = useTransform(position, (p) =>
    Math.abs(wrapped(digit - p)) < 1 ? "visible" : "hidden",
  )
  return (
    <motion.span className="absolute inset-x-0 top-0 text-center" style={{ y, visibility }}>
      {digit}
    </motion.span>
  )
}

function CleanRingDigit({ digit, position }: { digit: number; position: MotionValue<number> }) {
  const y = useTransform(position, (p) => `${wrapped(digit - p) * CLEAN_STEP}em`)
  const opacity = useTransform(position, (p) => cleanOpacity(wrapped(digit - p)))
  const visibility = useTransform(position, (p) =>
    Math.abs(wrapped(digit - p)) < CLEAN_FADE ? "visible" : "hidden",
  )
  return (
    <motion.span
      className="absolute inset-x-0 top-0 text-center"
      style={{ y, opacity, visibility }}
    >
      {digit}
    </motion.span>
  )
}

export interface RollProps extends Omit<ComponentProps<"span">, "children"> {
  /** The number to show. Changing it rolls the changed digits from the ones on screen. */
  value: number
  /** `Intl.NumberFormat` options: currency, percent, compact notation, fraction digits. */
  format?: Intl.NumberFormatOptions
  /** Locale of the formatter. Fixed by default so server and client render the same text. */
  locale?: string
  /** Widest value expected; its formatted width is reserved so updates never shift the layout. Default: `value`. */
  reserveFor?: number
  /** Where the digits sit inside the reserved width. Default `end` (numbers align right). */
  align?: "start" | "end"
  /** Dense or serious contexts (tables, totals, payments): roll on the calm spring, no bounce. */
  calm?: boolean
  /**
   * Opt-in. No mask: a leaving digit fades out before it reaches the cell's edge instead of
   * being sliced by it, so no sliver of a digit shows mid-roll (totals, counts in small
   * type). Default `false`: the odometer window.
   */
  clean?: boolean
  /** Motion intensity only. Wins over `MotionKitProvider`. */
  temperament?: Temperament
}

/** Splits a formatted number into cells keyed from the right, so units stay units as digits are added. */
function cells(text: string) {
  const chars = Array.from(text)
  return chars.map((char, index) => {
    const fromRight = chars.length - 1 - index
    const digit = char >= "0" && char <= "9" ? Number(char) : null
    return { key: digit === null ? `c${fromRight}${char}` : `d${fromRight}`, char, digit }
  })
}

/**
 * A number whose digits roll. Use it wherever a number changes in front of the person:
 * KPI values, page numbers, counts, character counters.
 *
 * @example <Roll value={48210} format={{ style: "currency", currency: "EUR" }} reserveFor={99999} />
 */
export function Roll({
  value,
  format,
  locale = "en-US",
  reserveFor,
  align = "end",
  calm = false,
  clean = false,
  temperament,
  className,
  ref,
  ...props
}: RollProps) {
  const tokens = useMotionKit(temperament)
  const formatter = useMemo(() => new Intl.NumberFormat(locale, format), [locale, format])
  const text = formatter.format(value)
  const reserved = reserveFor === undefined ? text : formatter.format(reserveFor)

  // Derived from the previous value during render: which way the value went, and whether
  // it has changed since mount (digits added after the first paint fade in on their own digit).
  const [seen, setSeen] = useState({ value, from: value, direction: 1 as 1 | -1, changed: false })
  if (seen.value !== value) {
    setSeen({ value, from: seen.value, direction: value >= seen.value ? 1 : -1, changed: true })
  }

  // The longest roll of this change, in lines: the pace every changed digit shares.
  const span = useMemo(() => {
    const before = new Map(cells(formatter.format(seen.from)).map((c) => [c.key, c.digit]))
    let longest = 0
    for (const cell of cells(text)) {
      const was = before.get(cell.key)
      if (cell.digit === null || was === null || was === undefined) continue
      const ahead = (cell.digit - was + 10) % 10
      longest = Math.max(longest, seen.direction > 0 ? ahead : (10 - ahead) % 10)
    }
    return longest
  }, [formatter, seen.from, seen.direction, text])

  return (
    <span
      ref={ref}
      className={cn("inline-grid items-baseline whitespace-nowrap tabular-nums", className)}
      {...props}
    >
      <span data-slot="roll-value" className="sr-only">
        {text}
      </span>
      <span
        aria-hidden
        className={cn(
          "col-start-1 row-start-1 flex items-baseline",
          align === "end" ? "justify-self-end" : "justify-self-start",
        )}
      >
        {cells(text).map((cell) =>
          cell.digit === null ? (
            <motion.span
              key={cell.key}
              className="inline-block"
              initial={seen.changed ? { opacity: 0 } : false}
              animate={{ opacity: 1 }}
              transition={tokens.reduced ? tokens.fade : tokens.tween}
            >
              {cell.char}
            </motion.span>
          ) : (
            <RollDigit
              key={cell.key}
              digit={cell.digit}
              direction={seen.direction}
              rollIn={seen.changed}
              span={span}
              motion={tokens}
              calm={calm}
              clean={clean}
            />
          ),
        )}
      </span>
      {/* After the digits, so the grid takes its baseline from them; only its width counts. */}
      <span aria-hidden className="invisible col-start-1 row-start-1">
        {reserved}
      </span>
    </span>
  )
}
