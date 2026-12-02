"use client"

import * as RadioGroupPrimitive from "@radix-ui/react-radio-group"
import { animate, motion, useMotionValue } from "motion/react"
import {
  type ComponentProps,
  createContext,
  type FocusEvent,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  use,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react"

import { ballScale, useBall, type Wall } from "@/lib/ball"
import { usePress } from "@/lib/beats"
import { composeRefs } from "@/lib/compose-refs"
import { durations, type Temperament } from "@/lib/motion"
import { useMotionKit } from "@/lib/motion-kit"
import { measureAlong } from "@/lib/pill"
import { cn } from "@/lib/utils"

/** Ring and dot diameters per size, in pixels. */
const SIZES = {
  sm: { ring: 16, dot: 6, offset: "mt-0.5" },
  md: { ring: 18, dot: 8, offset: "mt-px" },
} as const

/*
 * A jump of more than two options is a long trip: it takes the main spring, which has
 * the weight for the distance; shorter trips take the small spring of thumbs and dots.
 */
const LONG_TRIP = 2

/*
 * Two rings whose centres differ by less than a pixel across the axis sit on the same
 * line: sub-pixel differences come from rounding, not from wrapping.
 */
const SAME_LINE_PX = 1

const ARROW_KEYS = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]
const SPACE = [" "] as const

type Orientation = "vertical" | "horizontal"
type Variant = "default" | "card"
type Arrival = "travel" | "jump" | "pop"

interface Stop {
  value: string
  x: number
  y: number
  disabled: boolean
}

interface Shown {
  /** The option the dot sits in (or travels to); undefined when nothing is selected. */
  value: string | undefined
  /** How it gets there: thrown along the rail, crossfaded, or popped in from nothing. */
  arrival: Arrival
  /** Options crossed by the last trip. */
  trip: number
}

interface RadioGroupContextValue {
  size: keyof typeof SIZES
  variant: Variant
  shown: string | undefined
  charged: string | null
  invalid: boolean
  disabled: boolean
  micro: number
  setPressed: (value: string, pressed: boolean) => void
}

const RadioGroupContext = createContext<RadioGroupContextValue | null>(null)

function useRadioGroupContext() {
  const context = use(RadioGroupContext)
  if (!context) throw new Error("RadioGroupItem must be used inside RadioGroup")
  return context
}

function sameStops(a: Stop[], b: Stop[]) {
  return (
    a.length === b.length &&
    a.every((stop, index) => {
      const other = b[index]
      if (!other) return false
      return (
        other.value === stop.value &&
        other.x === stop.x &&
        other.y === stop.y &&
        other.disabled === stop.disabled
      )
    })
  )
}

export interface RadioGroupProps extends Omit<
  ComponentProps<typeof RadioGroupPrimitive.Root>,
  "asChild" | "orientation"
> {
  /** Layout, and the axis the dot travels along. */
  orientation?: Orientation
  /** Ring and dot size. */
  size?: keyof typeof SIZES
  /** `default`: rings with labels. `card`: bordered option tiles with title and description. */
  variant?: Variant
  /** Motion intensity: `calm`, `lively` or `playful`. Wins over `MotionKitProvider`. */
  temperament?: Temperament
}

/**
 * Single choice among a few visible options, with one dot for the whole group. Pressing an
 * option lights its ring and stretches the dot toward it; on release the dot is thrown
 * through the gap, squashes into the ring it lands in and settles. Arrow keys make the
 * same trip. Built on Radix RadioGroup: roving focus, forms and `role="radio"` items.
 */
export function RadioGroup({
  orientation = "vertical",
  size = "md",
  variant = "default",
  temperament,
  value: valueProp,
  defaultValue,
  onValueChange,
  disabled = false,
  loop = true,
  dir,
  className,
  children,
  ref,
  onKeyDown,
  onKeyUp,
  onBlur,
  ...props
}: RadioGroupProps) {
  const motionKit = useMotionKit(temperament)
  const ariaInvalid = props["aria-invalid"]
  const [internal, setInternal] = useState(defaultValue)
  const current = valueProp ?? internal
  // Radix uses "" for "nothing selected"; here that is `undefined`.
  const value = current === "" ? undefined : current
  const axis = orientation === "vertical" ? "y" : "x"
  const geometry = SIZES[size]

  const rootRef = useRef<HTMLDivElement | null>(null)
  const composedRef = useMemo(() => composeRefs(ref, rootRef), [ref])

  // Ring centres, measured from layout offsets so a pressed or squashed part never moves them.
  const [stops, setStops] = useState<Stop[]>([])
  useLayoutEffect(() => {
    const root = rootRef.current
    if (!root) return
    const measure = () => {
      const rings = root.querySelectorAll<HTMLElement>("[data-slot=radio-group-ring]")
      const next = Array.from(rings)
        .filter((ring) => ring.closest("[data-slot=radio-group]") === root)
        .map((ring) => {
          const x = measureAlong(ring, root, "x")
          const y = measureAlong(ring, root, "y")
          return {
            value: ring.dataset.value ?? "",
            x: (x.start + x.end) / 2,
            y: (y.start + y.end) / 2,
            disabled: ring.dataset.disabled !== undefined,
          }
        })
      setStops((previous) => (sameStops(previous, next) ? previous : next))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(root)
    // Options added, removed or disabled change the rail too.
    const mutations = new MutationObserver(measure)
    mutations.observe(root, { childList: true, subtree: true, attributeFilter: ["data-disabled"] })
    return () => {
      observer.disconnect()
      mutations.disconnect()
    }
  }, [])

  const stopOf = (option: string | undefined) => stops.find((stop) => stop.value === option)
  const indexOf = (option: string | undefined) => stops.findIndex((stop) => stop.value === option)
  const along = (stop: Stop) => (axis === "x" ? stop.x : stop.y)
  const across = (stop: Stop) => (axis === "x" ? stop.y : stop.x)

  // Arrow keys charge on key down and throw on key up: until then the dot waits in `held`.
  const [held, setHeld] = useState<string | null>(null)
  const displayValue = held ?? value

  const [shown, setShown] = useState<Shown>({
    value: undefined,
    arrival: "travel",
    trip: 1,
  })
  // A crossfade in progress: the dot fades out of the old ring before it appears in the new one.
  const [pending, setPending] = useState<string | null>(null)
  const [lastDisplay, setLastDisplay] = useState<string | undefined>(undefined)
  if (displayValue !== lastDisplay) {
    setLastDisplay(displayValue)
    const from = stopOf(shown.value)
    const to = stopOf(displayValue)
    const trip = Math.max(1, Math.abs(indexOf(displayValue) - indexOf(shown.value)))
    if (displayValue === undefined) {
      setPending("")
    } else if (shown.value === undefined) {
      // The first selection pops in where it is chosen: it does not travel from nowhere.
      setShown({ value: displayValue, arrival: "pop", trip: 1 })
      setPending(null)
    } else if (
      motionKit.reduced ||
      (from && to && Math.abs(across(from) - across(to)) > SAME_LINE_PX)
    ) {
      // Reduced motion, and a wrapped group changing lines, crossfade: still one dot.
      setPending(displayValue)
    } else {
      setShown({ value: displayValue, arrival: "travel", trip })
      setPending(null)
    }
  }

  const first = stops[0]
  const railStart = first ? Math.min(...stops.map(along)) : 0
  const railEnd = first ? Math.max(...stops.map(along)) : 0
  const shownStop = stopOf(shown.value)
  const ball = useBall({
    target: shownStop ? along(shownStop) - railStart : 0,
    travel: railEnd - railStart,
    size: geometry.dot,
    motion: motionKit,
    transition: shown.trip > LONG_TRIP ? motionKit.spring : motionKit.springSmall,
    squashOn: "stop",
  })
  // The wall it lands against: the side of the ring the dot squashes on.
  const { raw, charge, release, position, wallAlong, wallAcross, wall: toward } = ball

  const presence = useMotionValue(0)
  const pop = useMotionValue(1)

  useEffect(() => {
    if (pending === null) return
    let cancelled = false
    const controls = animate(presence, 0, motionKit.fade)
    void controls.then(() => {
      if (cancelled) return
      setShown((previous) =>
        pending === ""
          ? { ...previous, value: undefined, arrival: "travel", trip: 1 }
          : { ...previous, value: pending, arrival: "jump", trip: 1 },
      )
      setPending(null)
    })
    return () => {
      cancelled = true
      controls.stop()
    }
  }, [pending, presence, motionKit.fade])

  const target = shownStop ? along(shownStop) - railStart : 0
  const lastShown = useRef(shown)
  useEffect(() => {
    const moved = lastShown.current !== shown
    lastShown.current = shown
    if (shown.value === undefined) return
    // Runs after `useBall` started its spring: a teleport or a re-measured rail stops it.
    if (!moved || shown.arrival !== "travel") raw.jump(target)
    if (moved && shown.arrival === "pop" && !motionKit.reduced) {
      presence.jump(1)
      pop.jump(0)
      animate(pop, 1, motionKit.springSmall)
    } else if (presence.get() < 1) {
      animate(presence, 1, motionKit.fade)
    }
  }, [shown, target, raw, presence, pop, motionKit.reduced, motionKit.springSmall, motionKit.fade])

  // Charge: pointer or Space down on an option, or an arrow key held toward the next one.
  const [pressed, setPressedValue] = useState<string | null>(null)
  const charged = pressed ?? (held !== null && value !== undefined && value !== held ? value : null)
  const chargedStop = stopOf(charged ?? undefined)
  const chargeToward: Wall | null =
    charged !== null && shownStop && chargedStop && charged !== shown.value
      ? along(chargedStop) >= along(shownStop)
        ? 1
        : 0
      : null
  useEffect(() => {
    if (chargeToward === null) release()
    else charge(chargeToward)
  }, [chargeToward, charge, release])

  const context = useMemo<RadioGroupContextValue>(
    () => ({
      size,
      variant,
      shown: shown.value,
      charged,
      invalid: Boolean(ariaInvalid) && ariaInvalid !== "false" && value === undefined,
      disabled,
      micro: motionKit.seconds(durations.micro),
      setPressed: (option, isPressed) => {
        setPressedValue((current) => (isPressed ? option : current === option ? null : current))
      },
    }),
    [size, variant, shown.value, charged, ariaInvalid, value, disabled, motionKit, setPressedValue],
  )

  const endHold = () => {
    setHeld(null)
  }
  const select = (next: string) => {
    if (valueProp === undefined) setInternal(next)
    onValueChange?.(next)
  }
  /*
   * Arrow keys select on key down. Radix moves focus on the next tick and only checks the
   * newly focused radio if the key is still down by then, so a quick tap could move focus
   * without selecting. The option is picked here, with the same rule Radix uses to move
   * focus (enabled options in order, both axes, mirrored in RTL, wrapping when `loop`).
   */
  const arrowTarget = (event: KeyboardEvent<HTMLDivElement>) => {
    const root = rootRef.current
    if (!root || !(event.target instanceof HTMLElement)) return undefined
    const items = Array.from(
      root.querySelectorAll<HTMLElement>("[data-slot=radio-group-item]:not([data-disabled])"),
    ).filter((item) => item.closest("[data-slot=radio-group]") === root)
    const index = items.indexOf(event.target)
    if (index === -1) return undefined
    const rtl = (dir ?? getComputedStyle(root).direction) === "rtl"
    const forward = event.key === "ArrowDown" || event.key === (rtl ? "ArrowLeft" : "ArrowRight")
    const nextIndex = index + (forward ? 1 : -1)
    const wrapped = loop ? (nextIndex + items.length) % items.length : nextIndex
    return items[wrapped]?.dataset.value
  }
  const dotMuted = disabled || Boolean(shownStop?.disabled)

  return (
    <RadioGroupContext value={context}>
      <RadioGroupPrimitive.Root
        ref={composedRef}
        data-slot="radio-group"
        data-variant={variant}
        // Not forwarded to Radix: its roving focus would then ignore the other arrow axis,
        // while the WAI-ARIA radio pattern moves with all four arrows in any layout.
        aria-orientation={orientation}
        value={value ?? ""}
        disabled={disabled}
        loop={loop}
        dir={dir}
        onValueChange={select}
        onKeyDown={(event: KeyboardEvent<HTMLDivElement>) => {
          if (ARROW_KEYS.includes(event.key) && !disabled) {
            // Holding the key steps one option per repeat without charging again.
            if (event.repeat) endHold()
            else if (value !== undefined) setHeld(value)
            const next = arrowTarget(event)
            if (next !== undefined && next !== value) select(next)
          }
          onKeyDown?.(event)
        }}
        onKeyUp={(event) => {
          endHold()
          onKeyUp?.(event)
        }}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) endHold()
          onBlur?.(event)
        }}
        className={cn(
          "relative isolate",
          orientation === "vertical"
            ? "grid gap-3"
            : variant === "card"
              ? "flex flex-wrap gap-3 *:min-w-40 *:flex-1"
              : "flex flex-wrap gap-x-6 gap-y-3",
          className,
        )}
        {...props}
      >
        {children}
        {/* The one dot of the group, drawn above every ring so it passes through the gaps. */}
        <motion.span
          aria-hidden
          data-slot="radio-group-dot"
          className="pointer-events-none absolute z-10"
          style={{
            width: geometry.dot,
            height: geometry.dot,
            left: (axis === "x" ? railStart : shownStop ? shownStop.x : 0) - geometry.dot / 2,
            top: (axis === "y" ? railStart : shownStop ? shownStop.y : 0) - geometry.dot / 2,
            [axis]: position,
            opacity: presence,
            scale: pop,
          }}
        >
          {/* Wall squash: flattens against the side of the ring it lands in. */}
          <motion.span
            className="absolute inset-0"
            style={
              axis === "x"
                ? { scaleX: wallAlong, scaleY: wallAcross, originX: toward }
                : { scaleY: wallAlong, scaleX: wallAcross, originY: toward }
            }
          >
            {/* Charge stretch: grows from the side it rests on, toward the pressed option. */}
            <motion.span
              className={cn(
                "absolute inset-0 rounded-full transition-colors",
                dotMuted
                  ? "bg-muted-foreground"
                  : "bg-primary shadow-[0_1px_3px_0_color-mix(in_oklch,var(--primary)_55%,transparent),0_0_0_0.5px_color-mix(in_oklch,var(--primary)_80%,black),inset_0_1px_0_0_rgb(255_255_255/0.4)]",
              )}
              style={axis === "x" ? { originX: ball.anchor } : { originY: ball.anchor }}
              initial={false}
              animate={ballScale(ball.chargePose, axis)}
              transition={motionKit.springSmall}
            />
          </motion.span>
        </motion.span>
      </RadioGroupPrimitive.Root>
    </RadioGroupContext>
  )
}

export interface RadioGroupItemProps extends Omit<
  ComponentProps<typeof RadioGroupPrimitive.Item>,
  "asChild" | "children"
> {
  /** `default`: the inline label. `card`: the tile's title (any content, e.g. name and price). */
  children?: ReactNode
  /** Secondary line under the label or title, announced as the option's description. */
  description?: ReactNode
}

/** One option of a `RadioGroup`: a ring with its label, or a card tile with a ring at its top-left. */
export function RadioGroupItem({
  value,
  disabled: disabledProp = false,
  children,
  description,
  className,
  id,
  onPointerDown,
  onPointerUp,
  onPointerLeave,
  onPointerCancel,
  onKeyDown,
  onKeyUp,
  onBlur,
  ...props
}: RadioGroupItemProps) {
  const group = useRadioGroupContext()
  const disabled = group.disabled || disabledProp
  const geometry = SIZES[group.size]
  const card = group.variant === "card"
  const lit = group.shown === value
  const charged = group.charged === value && !disabled
  const baseId = useId()
  const titleId = `${baseId}-title`
  const descriptionId = `${baseId}-description`

  /*
   * Press on the whole row (ring and label) or the whole card. A ring's row is its label:
   * the customer's handlers stay on the radio and still fire, the row sees them bubble. A
   * card is the radio itself: both run on it, the customer's first.
   */
  const press = usePress({ disabled, keys: SPACE })
  const ours = press.handlers
  const tileHandlers = {
    onPointerDown: (event: PointerEvent<HTMLButtonElement>) => {
      onPointerDown?.(event)
      ours.onPointerDown(event)
    },
    onPointerUp: (event: PointerEvent<HTMLButtonElement>) => {
      onPointerUp?.(event)
      ours.onPointerUp(event)
    },
    onPointerLeave: (event: PointerEvent<HTMLButtonElement>) => {
      onPointerLeave?.(event)
      ours.onPointerLeave(event)
    },
    onPointerCancel: (event: PointerEvent<HTMLButtonElement>) => {
      onPointerCancel?.(event)
      ours.onPointerCancel(event)
    },
    onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => {
      onKeyDown?.(event)
      ours.onKeyDown(event)
    },
    onKeyUp: (event: KeyboardEvent<HTMLButtonElement>) => {
      onKeyUp?.(event)
      ours.onKeyUp(event)
    },
    onBlur: (event: FocusEvent<HTMLButtonElement>) => {
      onBlur?.(event)
      ours.onBlur(event)
    },
  }
  const { setPressed } = group
  useEffect(() => {
    setPressed(value, press.pressed)
  }, [press.pressed, setPressed, value])

  const microStyle = { transitionDuration: `${String(group.micro)}s` }

  const ring = (
    <span
      className={cn("relative block shrink-0", card && children !== undefined && geometry.offset)}
      style={{ width: geometry.ring, height: geometry.ring }}
    >
      {/* Hover and touch halo: a soft state layer that grows out from behind the ring. */}
      {!card && !disabled ? (
        <span
          aria-hidden
          data-slot="radio-group-halo"
          className={cn(
            "pointer-events-none absolute -inset-[30%] rounded-full bg-foreground/8 transition-[transform,opacity] ease-out",
            charged
              ? "scale-100 opacity-100"
              : "scale-50 opacity-0 group-hover/radio-row:scale-100 group-hover/radio-row:opacity-100",
          )}
          style={microStyle}
        />
      ) : null}
      <span
        aria-hidden
        data-slot="radio-group-ring"
        data-value={value}
        data-disabled={disabled ? "" : undefined}
        className={cn(
          "absolute inset-0 rounded-full transition-[box-shadow,background-color] ease-out",
          "shadow-[0_0_0_var(--rim-w)_var(--rim),inset_0_1px_1px_0_rgb(0_0_0/0.08)] dark:shadow-[0_0_0_var(--rim-w)_var(--rim),inset_0_1px_1px_0_rgb(0_0_0/0.3)]",
          disabled ? "bg-muted" : "bg-background",
          // Rim: the pressed ring pre-charges, the ring holding the dot is lit, the rest rest.
          group.invalid && !disabled
            ? "[--rim-w:1px] [--rim:var(--destructive)]"
            : charged
              ? "[--rim-w:2px] [--rim:var(--primary)]"
              : lit && !disabled
                ? "[--rim-w:1.5px] [--rim:var(--primary)]"
                : disabled
                  ? "[--rim-w:1px] [--rim:color-mix(in_oklch,var(--muted-foreground)_45%,transparent)]"
                  : "[--rim-w:1px] [--rim:color-mix(in_oklch,var(--input),var(--foreground)_32%)] group-hover/radio-row:[--rim:color-mix(in_oklch,var(--input),var(--foreground)_55%)]",
        )}
        style={microStyle}
      />
    </span>
  )

  const text =
    children !== undefined || description !== undefined ? (
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        {children !== undefined ? (
          <span
            id={titleId}
            className={cn(
              "text-sm leading-5 font-medium",
              disabled ? "text-muted-foreground" : "text-foreground",
            )}
          >
            {children}
          </span>
        ) : null}
        {description !== undefined ? (
          <span id={descriptionId} className="text-xs leading-4 text-muted-foreground">
            {description}
          </span>
        ) : null}
      </span>
    ) : null

  const labelling = {
    "aria-labelledby": children !== undefined ? titleId : undefined,
    "aria-describedby": description !== undefined ? descriptionId : undefined,
  }

  if (card) {
    return (
      <RadioGroupPrimitive.Item
        data-slot="radio-group-item"
        data-value={value}
        data-lit={lit || undefined}
        data-charged={charged || undefined}
        value={value}
        disabled={disabledProp}
        id={id}
        className={cn(
          "group/radio-row relative isolate flex w-full items-start gap-3 rounded-xl p-4 text-left outline-none",
          "transition-[box-shadow,background-color] ease-out",
          "focus-visible:ring-[3px] focus-visible:ring-ring/50",
          lit && !disabled
            ? "bg-card shadow-[0_0_0_1.5px_var(--tile-rim),0_6px_16px_-8px_color-mix(in_oklch,var(--primary)_45%,transparent)] [--tile-rim:var(--primary)]"
            : "shadow-[0_0_0_1px_var(--tile-rim),0_1px_2px_0_rgb(0_0_0/0.05)]",
          disabled
            ? "cursor-not-allowed bg-muted/50 [--tile-rim:var(--border)]"
            : !lit &&
                (group.invalid
                  ? "bg-card [--tile-rim:var(--destructive)]"
                  : "cursor-pointer bg-card [--tile-rim:var(--border)] hover:bg-[color-mix(in_oklch,var(--card),var(--foreground)_2%)] hover:[--tile-rim:color-mix(in_oklch,var(--border),var(--foreground)_25%)]"),
          lit && !disabled && "cursor-pointer",
          className,
        )}
        style={microStyle}
        {...labelling}
        {...tileHandlers}
        {...props}
      >
        {ring}
        {text}
      </RadioGroupPrimitive.Item>
    )
  }

  return (
    // The whole row is the target: a click on the label or the description selects the option.
    <label
      data-slot="radio-group-row"
      className={cn(
        "group/radio-row relative flex min-h-6 items-start gap-3",
        disabled ? "cursor-not-allowed" : "cursor-pointer",
      )}
      {...press.handlers}
    >
      <RadioGroupPrimitive.Item
        data-slot="radio-group-item"
        data-value={value}
        data-lit={lit || undefined}
        data-charged={charged || undefined}
        value={value}
        disabled={disabledProp}
        id={id}
        className={cn(
          "relative shrink-0 rounded-full outline-none disabled:cursor-not-allowed",
          children !== undefined && geometry.offset,
          "focus-visible:ring-[3px] focus-visible:ring-ring/50",
          className,
        )}
        {...labelling}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerLeave={onPointerLeave}
        onPointerCancel={onPointerCancel}
        onKeyDown={onKeyDown}
        onKeyUp={onKeyUp}
        onBlur={onBlur}
        {...props}
      >
        {ring}
      </RadioGroupPrimitive.Item>
      {text}
    </label>
  )
}
