"use client"

import { Slot, Slottable } from "@radix-ui/react-slot"
import { cva, type VariantProps } from "class-variance-authority"
import {
  animate,
  type AnimationPlaybackControls,
  motion,
  useMotionValue,
  useTransform,
} from "motion/react"
import { type ComponentProps, type CSSProperties, useCallback, useEffect, useRef } from "react"

import { useShouldAnimate } from "@/hooks/use-should-animate"
import { composeRefs } from "@/lib/compose-refs"
import { durations, easings, type Temperament } from "@/lib/motion"
import { useMotionKit } from "@/lib/motion-kit"
import { cn } from "@/lib/utils"

const shimmerButtonVariants = cva(
  "group/shimmer relative isolate inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 overflow-hidden font-medium whitespace-nowrap transition-[box-shadow,filter] duration-200 ease-out outline-none select-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        brand:
          "bg-brand text-brand-foreground shadow-[inset_0_1px_0_0_rgb(255_255_255/0.28),inset_0_-1px_0_0_rgb(0_0_0/0.12),0_1px_2px_0_rgb(0_0_0/0.16),0_6px_20px_-6px_color-mix(in_oklch,var(--brand)_65%,transparent)] [--shimmer:rgb(255_255_255/0.75)] hover:shadow-[inset_0_1px_0_0_rgb(255_255_255/0.32),inset_0_-1px_0_0_rgb(0_0_0/0.12),0_1px_2px_0_rgb(0_0_0/0.16),0_10px_32px_-6px_color-mix(in_oklch,var(--brand)_80%,transparent)] hover:brightness-[1.06] dark:[--shimmer:rgb(255_255_255/0.9)]",
        neutral:
          "bg-primary text-primary-foreground shadow-[inset_0_1px_0_0_rgb(255_255_255/0.14),0_1px_2px_0_rgb(0_0_0/0.16),0_6px_20px_-8px_rgb(0_0_0/0.35)] [--shimmer:color-mix(in_oklch,var(--primary-foreground)_45%,transparent)] hover:brightness-[1.08] dark:hover:brightness-[0.94]",
      },
      size: {
        sm: "h-8 rounded-md px-3.5 text-sm [&_svg]:size-3.5",
        md: "h-10 rounded-lg px-5 text-sm [&_svg]:size-4",
        lg: "h-12 rounded-xl px-7 text-base [&_svg]:size-5",
      },
    },
    defaultVariants: { variant: "brand", size: "md" },
  },
)

type Variants = VariantProps<typeof shimmerButtonVariants>

export interface ShimmerButtonProps extends ComponentProps<"button"> {
  /** Color treatment: the brand accent or the theme's primary color. */
  variant?: Variants["variant"]
  /** Height, padding and text size. */
  size?: Variants["size"]
  /** Render the child element (e.g. a link) instead of a `<button>`, keeping the styles. */
  asChild?: boolean
  /**
   * What sweeps the light: `hover` runs one sweep when the pointer enters,
   * keyboard focus arrives or a finger presses; `loop` also repeats it slowly
   * while the button is on screen.
   */
  trigger?: "hover" | "loop"
  /** Pause between sweeps with `trigger="loop"`, in seconds. */
  interval?: number
  /** Character of the press and sweep. Wins over `MotionKitProvider`. */
  temperament?: Temperament
  /** Override the shimmer color with any CSS color. */
  shimmerColor?: string
  /**
   * Cue the light from outside. Whenever this value changes after the first render, one
   * sweep runs across the button, so the person sees that this action now reflects what they
   * just changed (a plan, a quantity, a selection). With numbers the sweep follows the change:
   * a larger value sweeps forward, a smaller one sweeps back. Reduced motion lights the rim
   * for a moment instead. Disabled buttons stay still.
   */
  cue?: string | number | boolean
}

const isActivationKey = (key: string) => key === " " || key === "Enter"

type Direction = 1 | -1

const cueDirection = (previous: unknown, next: unknown): Direction =>
  typeof previous === "number" && typeof next === "number" && next < previous ? -1 : 1

/**
 * Call-to-action button with a band of light that sweeps across its surface
 * and catches the rim when you point at it, focus it or press it. Pressing
 * squashes it down; releasing springs it back. Change `cue` and the light
 * sweeps on its own, pointing the eye at the action your last change affects.
 * Reduced motion keeps a static glow on hover, focus and cue instead.
 */
export function ShimmerButton({
  asChild = false,
  variant = "brand",
  size = "md",
  trigger = "hover",
  interval = 2.4,
  temperament,
  shimmerColor,
  cue,
  disabled,
  className,
  style,
  children,
  onPointerEnter,
  onPointerDown,
  onPointerUp,
  onPointerLeave,
  onPointerCancel,
  onFocus,
  onKeyDown,
  onKeyUp,
  ref,
  ...props
}: ShimmerButtonProps) {
  const rootRef = useRef<HTMLButtonElement>(null)
  const { shouldAnimate } = useShouldAnimate(rootRef)
  const motionKit = useMotionKit(temperament)
  const { reduced, values } = motionKit
  const Comp = asChild ? Slot : "button"

  // Surface and rim read one progress value, so the light is a single source.
  const progress = useMotionValue(0)
  const surfaceX = useTransform(progress, [0, 1], ["-100%", "270%"])
  const rimX = useTransform(progress, [0, 1], ["-125%", "430%"])
  const sweepRef = useRef<AnimationPlaybackControls | null>(null)
  const pressRef = useRef<AnimationPlaybackControls | null>(null)
  const pressed = useRef(false)

  // A sweep reads best a little slower than the temperament's own beat.
  const sweepDuration = motionKit.seconds(durations.emphasis + values.duration)

  // One sweep, forward (left to right) or back. Callers decide whether it may interrupt.
  const runSweep = useCallback(
    (direction: Direction) => {
      sweepRef.current?.stop()
      progress.set(direction === 1 ? 0 : 1)
      sweepRef.current = animate(progress, direction === 1 ? 1 : 0, {
        duration: sweepDuration,
        ease: easings.inOutQuart,
        onComplete: () => {
          sweepRef.current = null
          progress.set(0)
        },
      })
    },
    [progress, sweepDuration],
  )

  // Pointer and focus never cut a sweep short.
  const sweep = () => {
    if (reduced || disabled || sweepRef.current) return
    runSweep(1)
  }

  // Cue: a change elsewhere sweeps the light once. The previous value lives in a ref so a
  // re-render with the same cue (or a temperament change) never sweeps.
  const lastCue = useRef(cue)
  useEffect(() => {
    const previous = lastCue.current
    lastCue.current = cue
    const node = rootRef.current
    if (Object.is(previous, cue) || disabled || !node) return
    const direction = cueDirection(previous, cue)
    // The rim stays lit for one sweep, so the cue also reads with reduced motion.
    node.dataset.cued = direction === 1 ? "forward" : "back"
    const timer = setTimeout(() => {
      delete node.dataset.cued
    }, sweepDuration * 1000)
    // A cue wins over a hover sweep still running: the newest cause gets the light. The loop
    // already sweeps on its own, so it is left alone.
    if (!reduced && trigger !== "loop") runSweep(direction)
    return () => {
      clearTimeout(timer)
      delete node.dataset.cued
    }
  }, [cue, disabled, reduced, trigger, sweepDuration, runSweep])

  useEffect(() => {
    if (trigger !== "loop" || !shouldAnimate || disabled) return
    sweepRef.current?.stop()
    progress.set(0)
    const controls = animate(progress, 1, {
      duration: sweepDuration,
      ease: easings.inOutQuart,
      repeat: Infinity,
      repeatDelay: motionKit.seconds(interval),
      delay: motionKit.seconds(durations.emphasis),
    })
    sweepRef.current = controls
    return () => {
      controls.stop()
      sweepRef.current = null
      progress.set(0)
    }
  }, [trigger, shouldAnimate, disabled, sweepDuration, interval, motionKit, progress])

  useEffect(
    () => () => {
      sweepRef.current?.stop()
      pressRef.current?.stop()
    },
    [],
  )

  // Charge: sink and squash while held. Action and settle: spring back on release.
  const charge = () => {
    const node = rootRef.current
    if (!node || reduced || pressed.current) return
    pressed.current = true
    const { anticipation, squash } = values
    pressRef.current?.stop()
    // The charge is quick and eased (the temperament's anticipation); the spring is
    // saved for the release.
    pressRef.current = animate(
      node,
      { scaleX: 1 + squash / 2, scaleY: 1 - squash },
      { duration: motionKit.seconds(anticipation), ease: "easeOut" },
    )
  }

  const release = () => {
    const node = rootRef.current
    if (!node || !pressed.current) return
    pressed.current = false
    pressRef.current?.stop()
    pressRef.current = animate(node, { scaleX: 1, scaleY: 1 }, motionKit.springSmall)
  }

  return (
    <Comp
      data-slot="shimmer-button"
      data-trigger={trigger}
      disabled={disabled}
      ref={composeRefs(rootRef, ref)}
      className={cn(shimmerButtonVariants({ variant, size }), className)}
      style={shimmerColor ? ({ "--shimmer": shimmerColor, ...style } as CSSProperties) : style}
      onPointerEnter={(event) => {
        if (event.pointerType === "mouse") sweep()
        onPointerEnter?.(event)
      }}
      onPointerDown={(event) => {
        if (event.pointerType !== "mouse") sweep()
        charge()
        onPointerDown?.(event)
      }}
      onPointerUp={(event) => {
        release()
        onPointerUp?.(event)
      }}
      onPointerLeave={(event) => {
        release()
        onPointerLeave?.(event)
      }}
      onPointerCancel={(event) => {
        release()
        onPointerCancel?.(event)
      }}
      onFocus={(event) => {
        if (event.currentTarget.matches(":focus-visible")) sweep()
        onFocus?.(event)
      }}
      onKeyDown={(event) => {
        if (isActivationKey(event.key) && !event.repeat) charge()
        onKeyDown?.(event)
      }}
      onKeyUp={(event) => {
        if (isActivationKey(event.key)) release()
        onKeyUp?.(event)
      }}
      {...props}
    >
      {reduced ? (
        // Reduced motion: no travel, the rim simply lights up on hover and focus.
        <span
          aria-hidden
          data-slot="shimmer-rim"
          className="pointer-events-none absolute inset-0 rounded-[inherit] border border-(--shimmer) opacity-0 transition-opacity duration-200 group-hover/shimmer:opacity-60 group-focus-visible/shimmer:opacity-60 group-data-cued/shimmer:opacity-80"
        />
      ) : (
        <>
          <span
            aria-hidden
            data-slot="shimmer"
            className="pointer-events-none absolute inset-0 -z-10 overflow-hidden rounded-[inherit]"
          >
            <motion.span
              className="absolute inset-y-0 left-0 w-3/5 bg-linear-to-r from-transparent via-(--shimmer) to-transparent opacity-60 dark:opacity-80"
              style={{ x: surfaceX, skewX: -20 }}
            />
          </span>
          <span
            aria-hidden
            data-slot="shimmer-rim"
            className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit] border border-transparent [mask-image:linear-gradient(#000,#000),linear-gradient(#000,#000)] [mask-composite:exclude] [mask-clip:padding-box,border-box]"
          >
            <motion.span
              className="absolute -inset-y-px left-0 w-2/5 bg-linear-to-r from-transparent via-(--shimmer) to-transparent"
              style={{ x: rimX, skewX: -20 }}
            />
          </span>
        </>
      )}
      <Slottable>{children}</Slottable>
    </Comp>
  )
}

export { shimmerButtonVariants }
