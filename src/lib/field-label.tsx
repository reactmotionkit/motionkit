"use client"

import { motion as m, useMotionValueEvent, useTransform } from "motion/react"
import { type ReactNode, type Ref, useImperativeHandle, useRef } from "react"

import { useBall } from "@/lib/ball"
import { SMALL_SQUASH, stretch } from "@/lib/beats"
import { durations, type MotionTokens } from "@/lib/motion"
import { cn } from "@/lib/utils"

/**
 * The floating label of the field family (text-field, textarea): a pill with the travelling
 * ball's physics (docs/plan/SHAPE-LANGUAGE.md). Pressed, it stretches up toward the rim; on
 * release (or keyboard focus) it is thrown onto the field's top edge, and the spring's
 * overshoot becomes a squash against the rim instead of travel. Focused, its fill tints
 * toward `ring`, so it reads as a capsule on the lit rim, not as a hole in it.
 */

/*
 * Share of `ring` in the focused pill's fill, over `background`: enough to read as a capsule
 * on a lit rim in both themes, little enough that a grey `--ring` still looks neutral. The
 * tint never carries text contrast: the text stays `foreground`.
 */
const LABEL_TINT = 14

/* Horizontal padding of the pill: the label shifts left by it so its text lines up. */
export const PILL_PAD = 4

/* The lifted label is 85% of the field's text: 13 px text gives the 11 px pill of `sm`. */
export const LABEL_SCALE = 0.85

/*
 * The charge stretch is the press's small-shape amount (2x the squash), not the ball's 4x:
 * the pill carries a word and is wider than tall, so 4x would read as the label jumping.
 */
const LABEL_STRETCH = SMALL_SQUASH

export interface FloatingLabelHandle {
  /** Presses the pill against the rim without travel (focus on an already lifted label). */
  kick: () => void
}

export interface FloatingLabelProps {
  /** Id of the control: the label is a real `<label htmlFor>`. */
  htmlFor: string
  children: ReactNode
  /** The field's resolved motion (`useMotionKit(temperament)`). */
  motion: MotionTokens
  /** On the rim: focused, filled, or with a leading adornment. */
  lifted: boolean
  /** Pointer held on an unfocused field: the pill charges, the throw waits for release. */
  held: boolean
  /** Tints the pill toward `ring`. */
  focused: boolean
  /** Tint and text turn `destructive`. */
  invalid: boolean
  /** Muted fill, no charge, no kick. */
  disabled: boolean
  /** Px from the label's resting centre to the field's top edge. */
  travel: number
  /** Pill height in px (the field's line height); radius is half of it. */
  line: number
  /** Scale of the lifted pill. */
  scale?: number
  /** Left offset of the pill in px (the field's padding minus `PILL_PAD`). */
  left: number
  /** CSS max width of the pill (the text truncates). */
  maxWidth: string
  /** Type scale class of the field. */
  textClassName?: string
  /** Imperative handle: `kick()`. */
  kickRef?: Ref<FloatingLabelHandle>
  /** Fires when the pill passes half way to the rim (true) or back (false): the placeholder's cue. */
  onAway?: (away: boolean) => void
}

/**
 * Floating label pill of a field. Absolutely positioned: render it inside the field's
 * `relative` surface; its resting centre is `travel` px below the surface's top edge.
 */
export function FloatingLabel({
  htmlFor,
  children,
  motion,
  lifted,
  held,
  focused,
  invalid,
  disabled,
  travel,
  line,
  scale = LABEL_SCALE,
  left,
  maxWidth,
  textClassName,
  kickRef,
  onAway,
}: FloatingLabelProps) {
  const charging = held && !disabled
  const ball = useBall({
    target: lifted && !charging ? travel : 0,
    travel,
    size: line,
    motion,
    squashOn: "walls",
  })
  const y = useTransform(ball.position, (v) => -v)

  const away = useRef(lifted)
  useMotionValueEvent(ball.position, "change", (v) => {
    const next = v > travel / 2
    if (next === away.current) return
    away.current = next
    onAway?.(next)
  })

  const { kick } = ball
  useImperativeHandle(
    kickRef,
    () => ({
      kick: () => {
        // `useBall` already does nothing under reduced motion.
        if (lifted && !disabled) kick(1)
      },
    }),
    [kick, lifted, disabled],
  )

  const tint = invalid ? "var(--destructive)" : "var(--ring)"
  const micro = `${String(motion.seconds(durations.micro))}s`

  return (
    <label
      htmlFor={htmlFor}
      data-slot="field-label"
      data-lifted={lifted || undefined}
      data-held={charging || undefined}
      data-focused={focused || undefined}
      className={cn("pointer-events-none absolute z-10 flex", textClassName)}
      style={{ left, top: travel - line / 2, height: line, maxWidth }}
    >
      <m.span
        data-slot="field-label-mover"
        className="relative block max-w-full min-w-0"
        style={{
          y,
          height: line,
          lineHeight: `${String(line)}px`,
          paddingInline: PILL_PAD,
          originX: 0,
          originY: 0.5,
        }}
        initial={false}
        animate={{ scale: lifted ? scale : 1 }}
        transition={motion.springSmall}
      >
        {/* The overshoot squash: on the rim the rim line crosses the pill's centre (origin
            50%); back inside it lands on the invisible floor (origin bottom). */}
        <m.span
          aria-hidden
          data-slot="field-label-wall"
          className="absolute inset-0"
          style={{
            scaleX: ball.wallAcross,
            scaleY: ball.wallAlong,
            originY: ball.wall === 1 ? 0.5 : 1,
          }}
        >
          <m.span
            data-slot="field-label-body"
            className="absolute inset-0"
            style={{ originY: 1 }}
            initial={false}
            animate={stretch(motion, charging, "y", LABEL_STRETCH)}
            transition={motion.springSmall}
          >
            {/* At rest the pill only cuts the rim: its lower half is the field's own surface
                and its upper half is clear, so whatever sits around the field (a card, a
                sheet) shows through and it never reads as a capsule of another colour. */}
            <span
              aria-hidden
              data-slot="field-label-cut"
              className={cn(
                "absolute inset-0 rounded-full",
                disabled
                  ? "bg-[linear-gradient(to_bottom,transparent_calc(50%-1px),var(--muted)_calc(50%-1px))]"
                  : "bg-[linear-gradient(to_bottom,transparent_calc(50%-1px),var(--background)_calc(50%-1px))]",
              )}
            />
            {/* Focused: a real capsule, tinted toward `ring` over the surface. */}
            <span
              aria-hidden
              data-slot="field-label-tint"
              className={cn(
                "absolute inset-0 rounded-full transition-opacity ease-out",
                focused && !disabled ? "opacity-100" : "opacity-0",
              )}
              style={{
                transitionDuration: micro,
                backgroundColor: `color-mix(in srgb, ${tint} ${String(LABEL_TINT)}%, var(--background))`,
              }}
            />
          </m.span>
        </m.span>
        {/* The text sits on its own layer: the charge and the squash never scale it. */}
        <span
          data-slot="field-label-text"
          className={cn(
            "relative block truncate transition-colors ease-out",
            invalid
              ? "text-destructive"
              : disabled
                ? "text-muted-foreground"
                : lifted
                  ? "text-foreground"
                  : "text-muted-foreground",
          )}
          style={{ transitionDuration: micro }}
        >
          {children}
        </span>
      </m.span>
    </label>
  )
}
