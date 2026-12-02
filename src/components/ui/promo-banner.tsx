"use client"

import { AnimatePresence, motion, type Transition, type Variants } from "motion/react"
import {
  type ComponentProps,
  type CSSProperties,
  type ReactNode,
  type Ref,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react"

import { usePress } from "@/lib/beats"
import { composeRefs } from "@/lib/compose-refs"
import { useShouldAnimate } from "@/hooks/use-should-animate"
import { instant, type Temperament, temperaments } from "@/lib/motion"
import { useMotionKit, useMotionKitSettings } from "@/lib/motion-kit"
import { cn } from "@/lib/utils"

/* -------------------------------------------------------------------------------------------------
 * Constants
 * -----------------------------------------------------------------------------------------------*/

/* The flap hangs from the page's top edge: folded up (edge-on) it is invisible. */
const FOLDED = -90

/* Perspective of the hinge, in px: deep enough that the swing reads as a board, not a squash. */
const PERSPECTIVE = 900

/* Charge of the dismiss: the flap dips this far (spec: 2 px at every temperament). */
const DIP = 2

/*
 * The close ball squashes 3x the temperament's amount: a 28 px circle at calm (1.5%) would
 * otherwise not move a pixel, and no beat may vanish (ADR 0021).
 */
const CLOSE_SQUASH = 3

/* Default period of the optional message cycle, in ms (spec: slow, 7 s). */
const CYCLE_MS = 7000

/* Perforation of the sale edge: half-balls of this radius, one every `PERF_STEP` px. */
const PERF_RADIUS = 4
const PERF_STEP = 14

/*
 * The entrance ships as CSS keyframes in a hoisted <style> (React dedupes it by `href`), so a
 * server-rendered banner swings down at first paint, before hydration, and is never blank while
 * scripts load. Duration and curve (the temperament's spring as CSS `linear()`) come in as custom
 * properties. Only transform and opacity animate; `backwards` fill so Motion owns the rest state.
 */
const ENTRANCE_CSS = `@keyframes mk-promo-swing{from{transform:rotateX(${String(FOLDED)}deg)}}
@keyframes mk-promo-fade{from{opacity:0}}
@keyframes mk-promo-drop{from{transform:scale(0)}}
@keyframes mk-promo-tile{from{transform:translateY(-6px);opacity:0}}
[data-slot=promo-banner-flap]{animation:mk-promo-swing var(--mk-promo-time) var(--mk-promo-ease) backwards}
[data-slot=promo-banner-dot]{animation:mk-promo-drop var(--mk-promo-small) var(--mk-promo-ease) var(--mk-promo-delay) backwards}
[data-slot=promo-banner-figure]{animation:mk-promo-tile var(--mk-promo-small) var(--mk-promo-ease) var(--mk-promo-delay) backwards}
@media (prefers-reduced-motion:reduce){[data-promo-motion=user] [data-slot=promo-banner-flap]{animation:mk-promo-fade var(--mk-promo-fade) ease-out backwards}[data-promo-motion=user] :is([data-slot=promo-banner-dot],[data-slot=promo-banner-figure]){animation:none}}
[data-promo-motion=always] [data-slot=promo-banner-flap]{animation:mk-promo-fade var(--mk-promo-fade) ease-out backwards}
[data-promo-motion=always] :is([data-slot=promo-banner-dot],[data-slot=promo-banner-figure]){animation:none}`

const FOCUSABLE =
  'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])'

/* -------------------------------------------------------------------------------------------------
 * Helpers
 * -----------------------------------------------------------------------------------------------*/

/* The first focusable element after `node` in document order, outside it. */
function nextFocusable(node: Element) {
  for (const element of document.querySelectorAll<HTMLElement>(FOCUSABLE)) {
    if (node.contains(element)) continue
    if (node.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING) return element
  }
  return null
}

function Icon({ d, className }: { d: string; className?: string }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn("size-4", className)}
    >
      <path d={d} />
    </svg>
  )
}

/* -------------------------------------------------------------------------------------------------
 * PromoBanner
 * -----------------------------------------------------------------------------------------------*/

export interface PromoBannerLabels {
  /** Name of the button that shows the previous message. */
  previous: string
  /** Name of the button that shows the next message. */
  next: string
  /** Name of the button that stops the cycle. */
  pause: string
  /** Name of the button that restarts the cycle. */
  play: string
}

const defaultLabels: PromoBannerLabels = {
  previous: "Previous message",
  next: "Next message",
  pause: "Pause messages",
  play: "Play messages",
}

export interface PromoBannerProps extends Omit<
  ComponentProps<"section">,
  "id" | "children" | "onAnimationStart" | "onDrag" | "onDragStart" | "onDragEnd" | "ref"
> {
  /**
   * Identity of this message (a campaign, a notice). Passed to `onDismiss` so the app can
   * remember it; a new `id` reopens an uncontrolled banner.
   */
  id: string
  /** Controlled visibility. Pass `false` when the app remembers a dismissal. */
  open?: boolean
  /** Uncontrolled initial visibility. */
  defaultOpen?: boolean
  /** Called when the banner opens or closes. */
  onOpenChange?: (open: boolean) => void
  /** Called with `id` when the person dismisses it: write the cookie or preference here. */
  onDismiss?: (id: string) => void
  /** `announcement`: a plain strip with a status dot. `sale`: a perforated edge and a figure tile. */
  variant?: "announcement" | "sale"
  /** Several messages, rolled with arrows (and `cycle`). `children` is the single-message form. */
  messages?: readonly ReactNode[]
  /** The message, when there is only one. */
  children?: ReactNode
  /** Sale figure in a tile on the left ("−30%"). */
  figure?: ReactNode
  /** Slot for a countdown, e.g. `<Countdown variant="inline" />`. */
  countdown?: ReactNode
  /** A real link, e.g. `<PromoBannerAction href="...">`. Drops below the message on phones. */
  action?: ReactNode
  /** Shows the close button. */
  dismissible?: boolean
  /** Accessible name of the close button. */
  dismissLabel?: string
  /** Accessible name of the region. Defaults to "Announcement" or "Sale". */
  label?: string
  /** Names of the arrows and the pause button, for localisation. */
  labels?: Partial<PromoBannerLabels>
  /**
   * Rolls to the next message on its own: `true` every 7 s, or a period in ms. Runs only on
   * screen, in a visible tab and without reduced motion; stops on hover, focus and pause.
   */
  cycle?: boolean | number
  /** Keeps the banner at the top of the viewport while the page scrolls. */
  sticky?: boolean
  /**
   * CSS variable set on `<html>` with the banner's height (`0px` once closed), so a sticky
   * header can sit below it: `top: var(--promo-banner-height, 0px)`. `false` publishes nothing.
   */
  heightVariable?: string | false
  /** Motion intensity (how much it moves): calm, lively or playful. Wins over `MotionKitProvider`. */
  temperament?: Temperament
  /** The region (`<section>`). */
  ref?: Ref<HTMLElement>
}

/**
 * The bar at the top of the page for an announcement or a sale: a flap hinged on the top
 * edge that swings down once and swings up and away when dismissed. It stores nothing: the
 * app remembers the dismissal with `id`, `onDismiss` and a controlled `open`.
 */
export function PromoBanner({
  id,
  open: openProp,
  defaultOpen = true,
  onOpenChange,
  onDismiss,
  variant = "announcement",
  messages: messagesProp,
  children,
  figure,
  countdown,
  action,
  dismissible = true,
  dismissLabel = "Dismiss",
  label,
  labels: labelsProp,
  cycle = false,
  sticky = false,
  heightVariable = "--promo-banner-height",
  temperament,
  className,
  style,
  ref,
  ...props
}: PromoBannerProps) {
  const m = useMotionKit(temperament)
  const { reducedMotion } = useMotionKitSettings()
  const labels = { ...defaultLabels, ...labelsProp }
  const sale = variant === "sale"

  const [inner, setInner] = useState(defaultOpen)
  const open = openProp ?? inner

  // A new campaign shows again (uncontrolled). Adjusting state during render, React's pattern.
  const [seenId, setSeenId] = useState(id)
  if (seenId !== id) {
    setSeenId(id)
    setInner(true)
  }

  // The first render reserves the space (no shift); once closed, a later open makes room.
  const [reserved, setReserved] = useState(open)
  if (!open && reserved) setReserved(false)

  const regionRef = useRef<HTMLElement | null>(null)
  const [dipped, setDipped] = useState(false)

  const dismiss = useCallback(() => {
    const region = regionRef.current
    if (region?.contains(document.activeElement)) {
      nextFocusable(region)?.focus({ preventScroll: true })
    }
    setInner(false)
    onOpenChange?.(false)
    onDismiss?.(id)
  }, [id, onDismiss, onOpenChange])

  // Publish the height while the region exists (it follows the dismiss), 0px once it is gone.
  const measure = useCallback(
    (node: HTMLElement | null) => {
      if (!node || !heightVariable) return
      const root = document.documentElement
      const write = () => {
        root.style.setProperty(heightVariable, `${String(node.offsetHeight)}px`)
      }
      write()
      const observer = new ResizeObserver(write)
      observer.observe(node)
      return () => {
        observer.disconnect()
        root.style.setProperty(heightVariable, "0px")
      }
    },
    [heightVariable],
  )
  const regionRefs = useMemo(() => composeRefs(ref, regionRef, measure), [ref, measure])

  const messages = messagesProp ?? (children === undefined ? [] : [children])
  const flap: Transition = m.reduced ? m.fade : m.spring
  // The same values the Motion springs use: real settle time, small parts at 70% (`springSmall`).
  const entrance = {
    "--mk-promo-time": `${String(m.seconds(m.values.settle))}s`,
    "--mk-promo-small": `${String(m.seconds(m.values.settle * 0.7))}s`,
    "--mk-promo-delay": `${String(m.seconds(m.values.duration * 0.5))}s`,
    "--mk-promo-fade": `${String(m.fade.duration ?? 0)}s`,
    "--mk-promo-ease": temperaments[m.temperament].cssEasing,
  } as CSSProperties

  return (
    <AnimatePresence>
      {open && (
        <motion.section
          key="promo-banner"
          ref={regionRefs}
          aria-label={label ?? (sale ? "Sale" : "Announcement")}
          data-slot="promo-banner"
          data-variant={variant}
          data-campaign={id}
          data-promo-motion={m.reduced && reducedMotion !== "user" ? "always" : reducedMotion}
          className={cn(
            "relative z-40 w-full text-foreground",
            sticky && "sticky top-0",
            className,
          )}
          style={{ perspective: PERSPECTIVE, perspectiveOrigin: "50% 0%", ...entrance, ...style }}
          // The page makes room on the calm spring (never bounces), a stagger behind the flap.
          initial={reserved ? false : { height: 0 }}
          animate={{ height: "auto" }}
          exit={{
            height: 0,
            transition: m.reduced ? instant : { ...m.springCalm, delay: m.values.stagger },
          }}
          transition={m.reduced ? instant : m.springCalm}
          {...props}
        >
          <style href="mk-promo-banner" precedence="default">
            {ENTRANCE_CSS}
          </style>
          <motion.div
            data-slot="promo-banner-flap"
            className="relative origin-top"
            // The entrance is the CSS keyframe above; Motion runs the dip and the exit.
            initial={false}
            animate={{ rotateX: 0, opacity: 1, y: dipped ? DIP : 0 }}
            exit={m.reduced ? { opacity: 0 } : { rotateX: FOLDED, y: 0 }}
            transition={{ ...flap, y: m.springSmall }}
            style={{
              // Tinted shadow on the page below; a filter follows the perforated edge of the mask.
              filter:
                "drop-shadow(0 6px 8px color-mix(in oklab, var(--foreground) 14%, transparent))",
            }}
          >
            <Strip sale={sale}>
              <div className="mx-auto flex w-full max-w-screen-xl items-start gap-3 py-2.5 pr-12 pl-4 sm:items-center sm:pr-14 sm:pl-6">
                {sale && figure !== undefined ? (
                  <span
                    data-slot="promo-banner-figure"
                    className="inline-flex shrink-0 items-center rounded-md bg-primary px-2 py-0.5 text-sm leading-6 font-semibold text-primary-foreground tabular-nums shadow-[inset_0_1px_0_color-mix(in_oklab,var(--primary-foreground)_30%,transparent),0_1px_2px_color-mix(in_oklab,var(--primary)_40%,transparent)]"
                  >
                    {figure}
                  </span>
                ) : (
                  <span
                    aria-hidden
                    data-slot="promo-banner-dot"
                    className="pointer-events-none mt-2 size-2 shrink-0 rounded-full bg-primary shadow-[0_0_0_3px_color-mix(in_oklab,var(--primary)_22%,transparent)] sm:mt-0"
                  />
                )}
                <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-1.5">
                  <Messages
                    messages={messages}
                    cycle={cycle}
                    labels={labels}
                    temperament={temperament}
                  />
                  {countdown !== undefined && (
                    <div className="max-w-full min-w-0 text-sm font-medium tabular-nums">
                      {countdown}
                    </div>
                  )}
                  {action}
                </div>
              </div>
              {dismissible && (
                <CloseBall
                  label={dismissLabel}
                  temperament={temperament}
                  onCharge={setDipped}
                  onClick={dismiss}
                />
              )}
            </Strip>
          </motion.div>
        </motion.section>
      )}
    </AnimatePresence>
  )
}

/* The flap's surface: muted, a lighter 2 px lower edge (its thickness), perforated for a sale. */
function Strip({ sale, children }: { sale: boolean; children: ReactNode }) {
  const perforation = `radial-gradient(circle ${String(PERF_RADIUS)}px at 50% 100%, transparent ${String(PERF_RADIUS - 0.5)}px, #000 ${String(PERF_RADIUS)}px)`
  const mask: CSSProperties = sale
    ? {
        maskImage: perforation,
        WebkitMaskImage: perforation,
        maskSize: `${String(PERF_STEP)}px 100%`,
        WebkitMaskSize: `${String(PERF_STEP)}px 100%`,
        maskRepeat: "repeat-x",
        WebkitMaskRepeat: "repeat-x",
        maskPosition: "center",
        WebkitMaskPosition: "center",
      }
    : {}
  return (
    <div
      data-slot="promo-banner-strip"
      className={cn(
        "relative bg-[color-mix(in_oklab,var(--muted),var(--foreground)_5%)] shadow-[inset_0_-2px_0_color-mix(in_oklab,var(--muted),var(--foreground)_16%),inset_0_1px_0_color-mix(in_oklab,var(--background)_45%,transparent)]",
        sale && "pb-1",
      )}
      style={mask}
    >
      {children}
    </div>
  )
}

/* -------------------------------------------------------------------------------------------------
 * Messages: a vertical roll, by hand or on a slow cycle
 * -----------------------------------------------------------------------------------------------*/

const roll: Variants = {
  enter: (direction: number) => ({ y: `${String(direction * 100)}%`, opacity: 0 }),
  center: { y: "0%", opacity: 1 },
  exit: (direction: number) => ({ y: `${String(-direction * 100)}%`, opacity: 0 }),
}

function Messages({
  messages,
  cycle,
  labels,
  temperament,
}: {
  messages: readonly ReactNode[]
  cycle: boolean | number
  labels: PromoBannerLabels
  temperament?: Temperament
}) {
  const m = useMotionKit(temperament)
  const count = messages.length
  const [{ index, direction }, setRoll] = useState({ index: 0, direction: 1 })
  const [paused, setPaused] = useState(false)
  const [held, setHeld] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const { shouldAnimate } = useShouldAnimate(rootRef)

  const period = cycle === true ? CYCLE_MS : typeof cycle === "number" ? cycle : 0
  const cycling = period > 0 && count > 1
  const running = cycling && !paused && !held && shouldAnimate

  const go = useCallback(
    (step: 1 | -1) => {
      setRoll((current) => ({ index: (current.index + step + count) % count, direction: step }))
    },
    [count],
  )

  useEffect(() => {
    if (!running) return
    const timer = setInterval(() => {
      go(1)
    }, period)
    return () => {
      clearInterval(timer)
    }
  }, [running, period, go])

  if (count === 0) return null
  const current = Math.min(index, count - 1)
  // Reduced motion: the messages swap with a fade, no travel.
  const travel = m.reduced ? 0 : direction

  return (
    // `contents`: the message takes its own row on phones and the arrows wrap with the action.
    <div
      data-slot="promo-banner-messages"
      data-cycling={running ? "" : undefined}
      className="contents"
      onPointerEnter={() => {
        setHeld(true)
      }}
      onPointerLeave={() => {
        setHeld(false)
      }}
      onFocus={() => {
        setHeld(true)
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setHeld(false)
      }}
    >
      <div
        ref={rootRef}
        className="grid min-w-0 basis-full overflow-hidden text-sm leading-6 text-pretty sm:basis-auto"
        aria-live={cycling && !paused ? "off" : "polite"}
      >
        {/* Every message sits in the same cell, hidden, so the tallest one reserves the height. */}
        {count > 1 &&
          messages.map((message, i) => (
            <div
              // Messages are positional: their order is their identity.
              key={`sizer-${String(i)}`}
              aria-hidden
              inert
              className="invisible [grid-area:1/1]"
            >
              {message}
            </div>
          ))}
        <AnimatePresence initial={false} custom={travel}>
          <motion.div
            key={current}
            custom={travel}
            variants={roll}
            initial="enter"
            animate="center"
            exit="exit"
            transition={m.reduced ? m.fade : m.springSmall}
            className="[grid-area:1/1]"
          >
            {messages[current]}
          </motion.div>
        </AnimatePresence>
      </div>
      {count > 1 && (
        <div className="-mx-1.5 -my-1 flex shrink-0 items-center">
          <SmallBall
            label={labels.previous}
            onClick={() => {
              go(-1)
            }}
            d="M4 10l4-4 4 4"
          />
          <SmallBall
            label={labels.next}
            onClick={() => {
              go(1)
            }}
            d="M4 6l4 4 4-4"
          />
          {cycling && (
            <SmallBall
              label={paused ? labels.play : labels.pause}
              pressed={paused}
              onClick={() => {
                setPaused((value) => !value)
              }}
              d={paused ? "M5.5 4v8l6.5-4z" : "M6 4v8M10 4v8"}
            />
          )}
        </div>
      )}
    </div>
  )
}

const ballClass =
  "inline-flex shrink-0 items-center justify-center rounded-full text-foreground/80 transition-colors"

function SmallBall({
  label,
  onClick,
  d,
  pressed,
}: {
  label: string
  onClick: () => void
  d: string
  pressed?: boolean
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(
        ballClass,
        "size-8 outline-none hover:bg-foreground/10 hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50",
      )}
    >
      <Icon d={d} />
    </button>
  )
}

/* The close ball: a 44 px target around a 28 px ball that squashes while held (the charge). */
function CloseBall({
  label,
  temperament,
  onCharge,
  onClick,
}: {
  label: string
  temperament?: Temperament
  onCharge: (charged: boolean) => void
  onClick: () => void
}) {
  const m = useMotionKit(temperament)
  const { pressed, handlers } = usePress<HTMLButtonElement>()
  useEffect(() => {
    onCharge(pressed)
  }, [pressed, onCharge])
  const amount = m.values.squash * CLOSE_SQUASH
  return (
    <button
      type="button"
      aria-label={label}
      data-slot="promo-banner-close"
      onClick={onClick}
      {...handlers}
      className="group absolute top-0.5 right-1 inline-flex size-11 items-center justify-center rounded-full outline-none sm:top-1/2 sm:right-2 sm:-translate-y-1/2"
    >
      <motion.span
        className={cn(
          ballClass,
          "size-7 group-hover:bg-foreground/10 group-hover:text-foreground group-focus-visible:ring-[3px] group-focus-visible:ring-ring/50",
        )}
        animate={pressed ? { scaleX: 1 + amount, scaleY: 1 - amount } : { scaleX: 1, scaleY: 1 }}
        transition={m.springSmall}
      >
        <Icon d="M4.5 4.5l7 7M11.5 4.5l-7 7" />
      </motion.span>
    </button>
  )
}

/* -------------------------------------------------------------------------------------------------
 * PromoBannerAction
 * -----------------------------------------------------------------------------------------------*/

export type PromoBannerActionProps = ComponentProps<"a">

/** The banner's link: underlined, with an arrow that steps forward on hover. */
export function PromoBannerAction({ className, children, ...props }: PromoBannerActionProps) {
  return (
    <a
      className={cn(
        "group/action inline-flex items-center gap-1 rounded-sm text-sm leading-6 font-semibold whitespace-nowrap underline decoration-foreground/30 underline-offset-4 outline-none hover:decoration-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50",
        className,
      )}
      {...props}
    >
      {children}
      <Icon
        d="M3 8h9M8.5 4.5L12 8l-3.5 3.5"
        className="size-3.5 transition-transform group-hover/action:translate-x-0.5"
      />
    </a>
  )
}
