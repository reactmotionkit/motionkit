"use client"

import * as SwitchPrimitive from "@radix-ui/react-switch"
import { animate, AnimatePresence, motion, useMotionValue, useTransform } from "motion/react"
import { type ComponentProps, type ReactNode, useEffect, useState } from "react"

import { durations, type Temperament } from "@/lib/motion"
import { useMotionKit } from "@/lib/motion-kit"
import { cn } from "@/lib/utils"

/** A spread on purpose: the shadcn CLI rewrites a literal `asChild` for Base UI projects. */
const slotted = { asChild: true } as const

/** Track and thumb geometry per size, in pixels. */
const SIZES = {
  sm: { width: 36, height: 20, thumb: 16, icon: "[&_svg]:size-2.5" },
  md: { width: 44, height: 24, thumb: 20, icon: "[&_svg]:size-3" },
  lg: { width: 56, height: 30, thumb: 26, icon: "[&_svg]:size-3.5" },
} as const

/** Gap between the thumb and the track edge, in pixels. */
const INSET = 2

/*
 * The temperament's squash is a fraction of an element's size. A switch thumb
 * is tiny (16-26px), so the press stretch is that amount amplified: about 6%
 * calm, 20% lively and 44% playful of the thumb's width.
 */
const THUMB_STRETCH = 4

/*
 * Wall squash stops at a third of the thumb's width: past that a 16-26px circle
 * stops reading as a soft ball and starts reading as broken.
 */
const MAX_WALL_SQUASH = 0.35

/*
 * Volume is only partly kept while flattening (exact preservation would be
 * 1 + v): the full bulge looks like the thumb inflating, 0.6 of it reads as soft.
 */
const WALL_BULGE = 0.6

/*
 * Thumb icons roll in with the thumb: a quarter turn in the travel direction,
 * growing from 40% so they come out of the thumb rather than pop.
 */
const ICON_ENTER = { scale: 0.4, rotate: 90 }

export interface SwitchProps extends Omit<
  ComponentProps<typeof SwitchPrimitive.Root>,
  "asChild" | "children"
> {
  /** Track and thumb size. */
  size?: keyof typeof SIZES
  /** Icon shown inside the thumb while on (e.g. a check or a sun). */
  checkedIcon?: ReactNode
  /** Icon shown inside the thumb while off (e.g. a cross or a moon). */
  uncheckedIcon?: ReactNode
  /** Motion character: `calm`, `lively` or `playful`. Defaults to the provider's, else `lively`. */
  temperament?: Temperament
}

/**
 * Toggle switch with weight. Pressing charges the thumb (it stretches toward
 * where it will go), releasing throws it across on a spring, and instead of
 * overshooting the track it squashes against the far wall and settles with the
 * temperament's bounce. Built on Radix Switch: a real `role="switch"` button
 * that works with Space and Enter, forms and labels.
 */
export function Switch({
  size = "md",
  checkedIcon,
  uncheckedIcon,
  temperament,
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
}: SwitchProps) {
  const motionKit = useMotionKit(temperament)
  const [internal, setInternal] = useState(defaultChecked)
  const [pressed, setPressed] = useState(false)
  const checked = checkedProp ?? internal
  // The side the thumb rested on when pressed: it stretches away from it, toward where it goes.
  const [anchor, setAnchor] = useState<0 | 1>(checked ? 1 : 0)
  const geometry = SIZES[size]
  const travel = geometry.width - geometry.thumb - INSET * 2

  // Raw spring position. It may overshoot the track; the overshoot becomes wall squash.
  const position = useMotionValue(checked ? travel : 0)
  const x = useTransform(position, (v) => Math.min(Math.max(v, 0), travel))
  const impact = useTransform(position, (v) => {
    const overflow = v > travel ? v - travel : v < 0 ? -v : 0
    return Math.min(overflow / geometry.thumb, MAX_WALL_SQUASH)
  })
  const wallScaleX = useTransform(impact, (v) => 1 - v)
  // Flattening bulges it a little vertically, so the thumb reads as soft, not shrinking.
  const wallScaleY = useTransform(impact, (v) => 1 + v * WALL_BULGE)

  const { spring } = motionKit
  useEffect(() => {
    const controls = animate(position, checked ? travel : 0, spring)
    return () => {
      controls.stop()
    }
  }, [checked, travel, position, spring])

  const charge = () => {
    setAnchor(checked ? 1 : 0)
    setPressed(true)
  }
  const release = () => {
    setPressed(false)
  }

  const stretch = motionKit.values.squash * THUMB_STRETCH
  // Charge: wider toward the travel direction, a touch flatter. Release: back to round.
  const pressPose = pressed
    ? { scaleX: 1 + stretch, scaleY: 1 - motionKit.values.squash }
    : { scaleX: 1, scaleY: 1 }
  const icon = checked ? checkedIcon : uncheckedIcon

  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      data-pressed={pressed || undefined}
      data-temperament={motionKit.temperament}
      checked={checked}
      disabled={disabled}
      onCheckedChange={(next) => {
        if (checkedProp === undefined) setInternal(next)
        onCheckedChange?.(next)
      }}
      onPointerDown={(event) => {
        if (event.button === 0 && !disabled) charge()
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
      onKeyDown={(event) => {
        if ((event.key === " " || event.key === "Enter") && !event.repeat) charge()
        onKeyDown?.(event)
      }}
      onKeyUp={(event) => {
        release()
        onKeyUp?.(event)
      }}
      onBlur={(event) => {
        release()
        onBlur?.(event)
      }}
      className={cn(
        "group/switch peer relative inline-flex shrink-0 cursor-pointer items-center rounded-full outline-none",
        "bg-input shadow-[inset_0_1px_2px_0_rgb(0_0_0/0.14),inset_0_0_0_1px_rgb(0_0_0/0.04)] dark:shadow-[inset_0_1px_2px_0_rgb(0_0_0/0.4),inset_0_0_0_1px_rgb(255_255_255/0.06)]",
        "transition-[background-color,box-shadow,filter] ease-out",
        "data-[state=checked]:bg-primary data-[state=checked]:shadow-[inset_0_1px_2px_0_rgb(0_0_0/0.22),0_2px_10px_-2px_color-mix(in_oklch,var(--primary)_45%,transparent)]",
        // The small size keeps a 24px tall hit area (WCAG 2.5.8) without growing visually.
        size === "sm" && "after:absolute after:inset-x-0 after:-inset-y-0.5 after:content-['']",
        "focus-visible:ring-[3px] focus-visible:ring-ring/50",
        "disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
      style={{
        width: geometry.width,
        height: geometry.height,
        padding: INSET,
        transitionDuration: `${motionKit.seconds(durations.standard)}s`,
        ...style,
      }}
      {...props}
    >
      <SwitchPrimitive.Thumb {...slotted}>
        <motion.span
          data-slot="switch-thumb"
          className="pointer-events-none relative block"
          style={{ width: geometry.thumb, height: geometry.thumb, x }}
        >
          {/* Hover and focus halo: a soft state layer that grows out from behind the thumb. */}
          <span
            aria-hidden
            data-slot="switch-halo"
            className={cn(
              "absolute -inset-[30%] scale-50 rounded-full bg-foreground/10 opacity-0 transition-[transform,opacity] ease-out",
              "group-data-[state=checked]/switch:bg-primary/20 dark:bg-foreground/15",
              "group-hover/switch:scale-100 group-hover/switch:opacity-100",
              "group-focus-visible/switch:scale-100 group-focus-visible/switch:opacity-100",
              "group-disabled/switch:hidden",
            )}
            style={{ transitionDuration: `${motionKit.seconds(durations.micro)}s` }}
          />
          {/* Wall squash: flattens against the side it lands on. */}
          <motion.span
            aria-hidden
            className="absolute inset-0"
            style={{ scaleX: wallScaleX, scaleY: wallScaleY, originX: checked ? 1 : 0 }}
          >
            {/* Press stretch: grows from the side it rests on, toward where it will go. */}
            <motion.span
              className={cn(
                "absolute inset-0 rounded-full bg-background",
                "shadow-[0_1px_1px_0_rgb(0_0_0/0.08),0_2px_6px_-1px_rgb(0_0_0/0.22),inset_0_1px_0_0_rgb(255_255_255/0.9),inset_0_-1px_0_0_rgb(0_0_0/0.05)]",
                "dark:bg-foreground dark:shadow-[0_1px_1px_0_rgb(0_0_0/0.3),0_2px_8px_-1px_rgb(0_0_0/0.55),inset_0_1px_0_0_rgb(255_255_255/0.5)]",
                "dark:group-data-[state=checked]/switch:bg-background dark:group-data-[state=checked]/switch:shadow-[0_1px_1px_0_rgb(0_0_0/0.3),0_2px_8px_-1px_rgb(0_0_0/0.45),inset_0_1px_0_0_rgb(255_255_255/0.12)]",
              )}
              style={{ originX: anchor }}
              initial={false}
              animate={pressPose}
              transition={motionKit.springSmall}
            />
          </motion.span>
          <span
            aria-hidden
            className={cn(
              "absolute inset-0 flex items-center justify-center text-muted-foreground group-data-[state=checked]/switch:text-primary dark:text-muted dark:group-data-[state=checked]/switch:text-primary",
              geometry.icon,
            )}
          >
            <AnimatePresence initial={false} mode="popLayout">
              {icon ? (
                <motion.span
                  key={checked ? "on" : "off"}
                  className="flex"
                  initial={
                    motionKit.reduced
                      ? { opacity: 0 }
                      : {
                          opacity: 0,
                          scale: ICON_ENTER.scale,
                          rotate: checked ? -ICON_ENTER.rotate : ICON_ENTER.rotate,
                        }
                  }
                  animate={{ opacity: 1, scale: 1, rotate: 0 }}
                  exit={
                    motionKit.reduced ? { opacity: 0 } : { opacity: 0, scale: ICON_ENTER.scale }
                  }
                  transition={motionKit.springSmall}
                >
                  {icon}
                </motion.span>
              ) : null}
            </AnimatePresence>
          </span>
        </motion.span>
      </SwitchPrimitive.Thumb>
    </SwitchPrimitive.Root>
  )
}
