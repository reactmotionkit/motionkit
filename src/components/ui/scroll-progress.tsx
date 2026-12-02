"use client"

import {
  motion,
  useMotionValue,
  useMotionValueEvent,
  useScroll,
  useSpring,
  useTransform,
} from "motion/react"
import { type ComponentProps, type RefObject, useEffect, useState } from "react"

import { scaleSpring, springParams, type Temperament } from "@/lib/motion"
import { useMotionKit } from "@/lib/motion-kit"
import { cn } from "@/lib/utils"

/*
 * The tip lights up over the first 1.5% of the way and dims over the last 1.5%:
 * at rest at the top there is nothing to see, and at the end the bar is simply
 * full instead of carrying a hot spot at the right edge.
 */
const TIP_FADE = 0.015

/*
 * Spring rest threshold in progress units: 0.05% of the bar is a fraction of a
 * pixel even on a 4K screen, so the spring stops as soon as it stops showing.
 */
const REST_DELTA = 0.0005

/* A section counts as reached a hair before the tip touches its tick, so a jump lands on it. */
const REACH_SLACK = 0.002

/* Ticks in the outer fifth of the bar open their label toward the middle, never off the edge. */
const LABEL_EDGE = 0.2

const tones = {
  primary: {
    bar: "from-primary/25 via-primary/70 to-primary",
    bloom: "bg-primary/40 dark:bg-primary/55",
    core: "to-[color-mix(in_oklch,var(--primary)_40%,white)]",
    tick: "border-primary bg-primary shadow-[0_0_0_3px_color-mix(in_oklch,var(--primary)_18%,transparent)]",
  },
  brand: {
    bar: "from-brand/25 via-brand/70 to-brand",
    bloom: "bg-brand/40 dark:bg-brand/55",
    core: "to-[color-mix(in_oklch,var(--brand)_40%,white)]",
    tick: "border-brand bg-brand shadow-[0_0_0_3px_color-mix(in_oklch,var(--brand)_22%,transparent)]",
  },
} as const

interface Mark {
  label: string
  /** Progress (0 to 1) at which the heading reaches the top of the view. */
  at: number
  /** Scroll position that brings the heading to the top of the view. */
  top: number
  element: HTMLElement
}

export interface ScrollProgressProps extends Omit<ComponentProps<"div">, "children" | "color"> {
  /**
   * Scroll area to follow. Defaults to the page, with the bar fixed to the
   * viewport. With a container the bar is `absolute`: put it in a `relative`
   * wrapper around the scroll area (not inside the area itself).
   */
  container?: RefObject<HTMLElement | null>
  /**
   * Element whose reading the bar measures (an article inside a longer page):
   * empty when its top reaches the top of the view, full when its end reaches
   * the bottom. Defaults to the whole scroll range.
   */
  target?: RefObject<HTMLElement | null>
  /** Edge the bar sits on. Ticks and the readout hang inward from it. */
  position?: "top" | "bottom"
  /** Soft glow at the leading edge of the bar. */
  glow?: boolean
  /**
   * Color of the bar: your theme's `primary`, or the MotionKit `brand` accent
   * (its token ships with the component).
   */
  color?: "primary" | "brand"
  /**
   * CSS selector of the headings to mark on the bar (`"h2"`, `"[data-section]"`),
   * looked up inside `target`, else the `container`, else the page. Each one
   * becomes a small diamond tick that lights up once read; press it (or Tab to
   * it) to jump to that heading.
   */
  sections?: string
  /** Accessible name of the section ticks' navigation. */
  sectionsLabel?: string
  /**
   * A small readout at the end of the bar: the reading time left
   * (`"3 min left"`, from the words still ahead) or a percentage.
   */
  readout?: "time" | "percent" | false
  /** Reading speed used by the `"time"` readout. */
  wordsPerMinute?: number
  /**
   * How closely the bar trails the scroll: tight with `calm`, softer with
   * `playful`. It never overshoots the real position. Wins over `MotionKitProvider`.
   */
  temperament?: Temperament
}

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max)
}

function timeLeft(progress: number, words: number, wordsPerMinute: number) {
  if (progress >= 1 - TIP_FADE) return "Done"
  const minutes = (words * (1 - progress)) / Math.max(wordsPerMinute, 1)
  return minutes < 1 ? "< 1 min left" : `${String(Math.ceil(minutes))} min left`
}

/**
 * Thin bar that fills as the page (or a scroll area) is read. It eases after
 * the scroll position on the temperament's speed without bouncing, so wheel
 * steps become one glide, and a soft glowing tip marks where you are. Optional
 * section ticks (from your headings) light up as they are read and jump to
 * their heading when pressed, and a readout tells the reading time left.
 * Moves with `transform` only.
 */
export function ScrollProgress({
  container,
  target,
  position = "top",
  glow = true,
  color = "primary",
  sections,
  sectionsLabel = "Sections",
  readout = false,
  wordsPerMinute = 230,
  temperament,
  className,
  ...props
}: ScrollProgressProps) {
  const m = useMotionKit(temperament)
  const tone = tones[color]
  const { scrollYProgress } = useScroll(
    target ? { container, target, offset: ["start start", "end end"] } : { container },
  )
  // The temperament's speed, but critically damped: a progress bar never runs ahead of the page.
  const eased = useSpring(scrollYProgress, {
    ...scaleSpring(springParams(m.values.duration, 0), m.timeScale),
    restDelta: REST_DELTA,
  })
  // Reduced motion: the bar is the scroll position itself, nothing glides.
  const progress = m.reduced ? scrollYProgress : eased
  const x = useTransform(progress, (v) => `${String((clamp(v, 0, 1) - 1) * 100)}%`)
  const tip = useTransform(progress, [0, TIP_FADE, 1 - TIP_FADE, 1], [0, 1, 1, 0])

  const [marks, setMarks] = useState<Mark[]>([])
  const [reached, setReached] = useState(0)
  const [words, setWords] = useState(0)
  const wordCount = useMotionValue(0)
  const readoutText = useTransform([progress, wordCount], ([p = 0, w = 0]: number[]) =>
    readout === "percent"
      ? `${String(Math.round(clamp(p, 0, 1) * 100))}%`
      : timeLeft(clamp(p, 0, 1), w, wordsPerMinute),
  )

  // Measure headings and words after layout, and again whenever the content resizes.
  useEffect(() => {
    if (!sections && readout !== "time") return
    const measure = () => {
      const scroller = container?.current ?? null
      const article = target?.current ?? null
      const scope = article ?? scroller ?? document.body
      const viewport = scroller ? scroller.clientHeight : window.innerHeight
      const scrollMax = Math.max(
        (scroller ? scroller.scrollHeight : document.documentElement.scrollHeight) - viewport,
        0,
      )
      const origin = scroller
        ? scroller.getBoundingClientRect().top - scroller.scrollTop
        : -window.scrollY
      const topOf = (el: Element) => el.getBoundingClientRect().top - origin
      const start = article ? topOf(article) : 0
      const range = article ? article.getBoundingClientRect().height - viewport : scrollMax

      if (readout === "time") {
        const count = scope.textContent.trim().split(/\s+/).filter(Boolean).length
        wordCount.set(count)
        setWords(count)
      }
      if (sections) {
        const next = Array.from(scope.querySelectorAll<HTMLElement>(sections)).map((element) => {
          const margin = parseFloat(getComputedStyle(element).scrollMarginTop) || 0
          const top = clamp(topOf(element) - margin, 0, scrollMax)
          const at = range > 0 ? clamp((top - start) / range, 0, 1) : 0
          return { label: element.textContent.trim(), at, top, element }
        })
        setMarks(next)
        // Settle the reached count on the current position without waiting for a scroll.
        setReached(next.filter((mark) => progress.get() >= mark.at - REACH_SLACK).length)
      }
    }
    measure()
    const scroller = container?.current
    const observer = new ResizeObserver(measure)
    const watched = scroller ? [scroller, ...Array.from(scroller.children)] : [document.body]
    for (const node of watched) observer.observe(node)
    window.addEventListener("resize", measure)
    return () => {
      observer.disconnect()
      window.removeEventListener("resize", measure)
    }
  }, [container, target, sections, readout, wordCount, progress])

  const countReached = (value: number) =>
    marks.filter((mark) => value >= mark.at - REACH_SLACK).length
  useMotionValueEvent(progress, "change", (value) => {
    setReached(countReached(value))
  })

  const jump = (mark: Mark) => {
    const behavior = m.reduced ? "auto" : "smooth"
    const scroller = container?.current
    if (scroller) scroller.scrollTo({ top: mark.top, behavior })
    else window.scrollTo({ top: mark.top, behavior })
    // Focus follows the view, so a screen reader or the next Tab continues from the heading.
    if (!mark.element.hasAttribute("tabindex")) mark.element.setAttribute("tabindex", "-1")
    mark.element.focus({ preventScroll: true })
  }

  const interactive = Boolean(sections) || Boolean(readout)
  const atTop = position === "top"

  return (
    <div
      aria-hidden={interactive ? undefined : true}
      data-slot="scroll-progress"
      data-temperament={m.temperament}
      data-position={position}
      data-color={color}
      className={cn(
        "pointer-events-none inset-x-0 z-50 h-0.75 overflow-x-clip",
        container ? "absolute" : "fixed",
        atTop ? "top-0" : "bottom-0",
        className,
      )}
      {...props}
    >
      <motion.div
        aria-hidden
        data-slot="scroll-progress-bar"
        className={cn("absolute inset-0 rounded-r-full bg-linear-to-r", tone.bar)}
        style={{ x }}
      >
        {glow ? (
          <motion.div
            data-slot="scroll-progress-tip"
            className="absolute inset-y-0 right-0 w-24"
            style={{ opacity: tip }}
          >
            {/* A wide soft bloom under the tip, then a hot core on the bar itself. */}
            <div
              className={cn(
                "absolute right-0 h-3 w-full rounded-full blur-md",
                tone.bloom,
                atTop ? "top-0" : "bottom-0",
              )}
            />
            <div
              className={cn(
                "absolute inset-y-0 right-0 w-10 rounded-r-full bg-linear-to-r from-transparent",
                tone.core,
              )}
            />
          </motion.div>
        ) : null}
      </motion.div>

      {/* Under the ticks: a tick near the end stays pressable over the readout. */}
      {readout && (readout === "percent" || words > 0) ? (
        <motion.span
          data-slot="scroll-progress-readout"
          className={cn(
            "absolute right-2 rounded-full border bg-card/90 px-2 py-0.5 text-[11px] leading-4 font-medium whitespace-nowrap text-muted-foreground tabular-nums shadow-[0_4px_12px_-6px_rgb(0_0_0/0.25)] backdrop-blur-sm dark:shadow-[0_4px_12px_-6px_rgb(0_0_0/0.6),inset_0_1px_0_0_rgb(255_255_255/0.06)]",
            atTop ? "top-4" : "bottom-4",
          )}
        >
          {readoutText}
        </motion.span>
      ) : null}

      {sections && marks.length > 0 ? (
        <nav
          aria-label={sectionsLabel}
          data-slot="scroll-progress-sections"
          className={cn("absolute inset-x-0 h-0", atTop ? "top-0" : "bottom-0")}
        >
          <ul className="contents">
            {marks.map((mark, index) => {
              const done = index < reached
              const align =
                mark.at < LABEL_EDGE ? "left" : mark.at > 1 - LABEL_EDGE ? "right" : "center"
              return (
                <li key={`${String(index)}-${mark.label}`} className="contents">
                  <button
                    type="button"
                    data-slot="scroll-progress-tick"
                    data-reached={done || undefined}
                    aria-label={`Jump to ${mark.label}`}
                    aria-current={index === reached - 1 ? "location" : undefined}
                    onClick={() => {
                      jump(mark)
                    }}
                    className={cn(
                      "group/tick pointer-events-auto absolute flex size-6 -translate-x-1/2 justify-center outline-none",
                      atTop ? "top-0 items-start" : "bottom-0 items-end",
                    )}
                    style={{
                      left: `clamp(0.5rem, ${String(mark.at * 100)}%, calc(100% - 0.5rem))`,
                    }}
                  >
                    {/* The diamond hangs inward from the edge, so the viewport never cuts it. */}
                    <motion.span
                      aria-hidden
                      className={cn(
                        "my-0.5 block size-2 rotate-45 rounded-[2px] border transition-[scale,background-color,border-color] group-hover/tick:scale-125 group-focus-visible/tick:ring-2 group-focus-visible/tick:ring-ring group-focus-visible/tick:ring-offset-1 group-focus-visible/tick:ring-offset-background motion-reduce:transition-none",
                        done ? tone.tick : "border-foreground/40 bg-background",
                      )}
                      initial={false}
                      animate={{ scale: done ? 1 : 0.8 }}
                      transition={m.springSmall}
                    />
                    <span
                      aria-hidden
                      className={cn(
                        "absolute w-max max-w-48 rounded-lg border bg-popover px-2 py-1 text-left text-xs font-medium text-popover-foreground opacity-0 shadow-[0_8px_24px_-12px_rgb(0_0_0/0.35)] transition-opacity group-hover/tick:opacity-100 group-focus-visible/tick:opacity-100 motion-reduce:transition-none",
                        atTop ? "top-5" : "bottom-5",
                        align === "left" && "left-0",
                        align === "right" && "right-0",
                        align === "center" && "left-1/2 -translate-x-1/2",
                      )}
                    >
                      {mark.label}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        </nav>
      ) : null}
    </div>
  )
}
