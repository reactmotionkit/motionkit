"use client"

import { animate } from "motion/react"
import {
  type ComponentProps,
  type CSSProperties,
  type FocusEvent,
  Fragment,
  useEffect,
  useRef,
  useState,
} from "react"

import { useShouldAnimate } from "@/hooks/use-should-animate"
import { composeRefs } from "@/lib/compose-refs"
import { durations, easings, type Temperament } from "@/lib/motion"
import { useMotionKit } from "@/lib/motion-kit"
import { cn } from "@/lib/utils"

type Direction = "left" | "right" | "up" | "down"

export interface MarqueeProps extends ComponentProps<"div"> {
  /** Which way the content travels. */
  direction?: Direction
  /** Travel speed in pixels per second. */
  speed?: number
  /** Ease to a stop while the pointer is over the marquee or focus is inside it. */
  pauseOnHover?: boolean
  /**
   * Hold the strip, for a still frame or a pause button you render. A change eases the strip to a
   * stop or back up to speed, like hover does.
   */
  paused?: boolean
  /** Fade the content out at both edges (a mask, so it blends into any surface in both themes). */
  fade?: boolean
  /** Space between items, as any CSS length. */
  gap?: string
  /**
   * How it stops and restarts on hover: a smooth glide with `calm`, a small
   * rock back before resting with `playful`. Wins over `MotionKitProvider`.
   */
  temperament?: Temperament
}

// Width of the edge fade: 12% of the strip, never more than 6rem (96px). Shared by the mask and
// by the focus glide, which keeps a focused item clear of the faded edges.
const FADE_RATIO = 0.12
const FADE_MAX = 96
const FADE_STOP = "min(12%,6rem)"

const FOCUSABLE = "a[href],button,input,select,textarea,summary,[tabindex],[contenteditable]"

/**
 * Infinitely scrolling row or column of content, for live tickers, activity feeds or tags. Runs
 * on the compositor, eases to a stop on hover and focus, glides a keyboard-focused item clear of
 * the faded edges, pauses off-screen and in hidden tabs, follows the global time scale, and
 * becomes a static, manually scrollable list for reduced motion. Items stay clickable in every
 * copy; only the first copy is in the tab order and the accessibility tree.
 */
export function Marquee({
  direction = "left",
  speed = 40,
  pauseOnHover = true,
  paused = false,
  fade = true,
  gap = "2rem",
  temperament,
  className,
  style,
  children,
  ref,
  ...props
}: MarqueeProps) {
  const rootRef = useRef<HTMLDivElement>(null)
  const trackRef = useRef<HTMLDivElement>(null)
  const animationRef = useRef<Animation | null>(null)
  const [hovered, setHovered] = useState(false)
  const [copySize, setCopySize] = useState(0)
  const { shouldAnimate, reducedMotion } = useShouldAnimate(rootRef)
  const motionKit = useMotionKit(temperament)

  const vertical = direction === "up" || direction === "down"
  const reverse = direction === "right" || direction === "down"

  // Repeat the content until one copy fills the container, then measure that
  // copy so the speed stays constant at any size.
  const repeatRef = useRef(1)
  const [repeat, setRepeat] = useState(1)

  useEffect(() => {
    const root = rootRef.current
    const copy = trackRef.current?.firstElementChild
    if (!root || !copy || reducedMotion) return
    const measure = () => {
      const size = (rect: DOMRect) => (vertical ? rect.height : rect.width)
      const unit = size(copy.getBoundingClientRect()) / repeatRef.current
      if (unit === 0) return
      const next = Math.max(1, Math.ceil(size(root.getBoundingClientRect()) / unit))
      repeatRef.current = next
      setRepeat(next)
      setCopySize(unit * next)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(root)
    observer.observe(copy)
    return () => {
      observer.disconnect()
    }
  }, [vertical, reducedMotion])

  // (Re)create the loop when its geometry changes, keeping the current progress.
  useEffect(() => {
    const track = trackRef.current
    if (!track || reducedMotion || copySize === 0 || typeof track.animate !== "function") return

    const axis = vertical ? "Y" : "X"
    const keyframes = [
      { transform: `translate${axis}(0)` },
      { transform: `translate${axis}(-50%)` },
    ]
    const previous = animationRef.current
    const progress =
      previous?.effect && previous.currentTime !== null
        ? Number(previous.currentTime) / Number(previous.effect.getTiming().duration)
        : 0
    previous?.cancel()

    const duration = (copySize / Math.max(speed, 1)) * 1000
    const animation = track.animate(reverse ? [...keyframes].reverse() : keyframes, {
      duration,
      iterations: Infinity,
      easing: "linear",
    })
    animation.currentTime = (progress % 1) * duration
    animation.pause()
    animationRef.current = animation

    return () => {
      animation.cancel()
      if (animationRef.current === animation) animationRef.current = null
    }
  }, [copySize, speed, vertical, reverse, reducedMotion])

  // Play only while visible; ease the playback rate down to zero on hover, focus or `paused`.
  const stopped = paused || (pauseOnHover && hovered)
  useEffect(() => {
    const animation = animationRef.current
    if (!animation) return
    if (!shouldAnimate) {
      animation.pause()
      return
    }
    const target = stopped ? 0 : motionKit.timeScale
    // Already still (a `paused` first frame): stay put instead of starting to stop.
    if (target === 0 && animation.playState !== "running") return
    animation.play()
    // The global time scale slows the loop itself; the stop glides the rate to zero with an
    // ease-out curve: a rate that overshoots would run the strip backwards.
    const controls = animate(animation.playbackRate, target, {
      duration: motionKit.seconds(durations.emphasis),
      ease: easings.outExpo,
      onUpdate: (rate) => {
        animation.updatePlaybackRate(rate)
      },
      onComplete: () => {
        if (target === 0) animation.pause()
      },
    })
    return () => {
      controls.stop()
    }
  }, [shouldAnimate, stopped, copySize, motionKit])

  // Copies only fill the loop: keep their buttons and links clickable but out of the tab order.
  useEffect(() => {
    for (const node of trackRef.current?.querySelectorAll(
      `[data-marquee-copy] :is(${FOCUSABLE})`,
    ) ?? []) {
      node.setAttribute("tabindex", "-1")
    }
  })

  // Glide a focused item clear of the faded edges, along the loop, so it is fully readable.
  const glideRef = useRef<{ stop: () => void } | null>(null)
  const glideIntoView = (event: FocusEvent<HTMLDivElement>) => {
    const root = rootRef.current
    const animation = animationRef.current
    const timing = animation?.effect?.getTiming()
    if (!root || !animation || !timing || event.target === root || copySize === 0) return
    const box = root.getBoundingClientRect()
    const item = event.target.getBoundingClientRect()
    const length = vertical ? box.height : box.width
    const inset = fade ? Math.min(length * FADE_RATIO, FADE_MAX) : 0
    // Measure as if unscrolled: the browser may already have scrolled the strip to the item.
    const start = vertical
      ? item.top - box.top + root.scrollTop
      : item.left - box.left + root.scrollLeft
    root.scrollLeft = 0
    root.scrollTop = 0
    const end = start + (vertical ? item.height : item.width)
    const shift = start < inset ? start - inset : end > length - inset ? end - (length - inset) : 0
    if (shift === 0) return
    const duration = Number(timing.duration)
    const from = Number(animation.currentTime ?? 0)
    const to = from + (shift / copySize) * duration * (reverse ? -1 : 1)
    glideRef.current?.stop()
    glideRef.current = animate(from, to, {
      ...motionKit.spring,
      onUpdate: (time) => {
        animation.currentTime = ((time % duration) + duration) % duration
      },
    })
  }
  useEffect(
    () => () => {
      glideRef.current?.stop()
    },
    [],
  )

  // A mask, not a gradient overlay: the edges fade into whatever surface sits behind, in both themes.
  const mask = `linear-gradient(to ${vertical ? "bottom" : "right"},transparent,#000 ${FADE_STOP},#000 calc(100% - ${FADE_STOP}),transparent)`

  const copyClass = cn(
    "flex shrink-0 gap-(--marquee-gap)",
    // Columns stretch items to a shared width; rows center them on the cross axis.
    vertical
      ? "flex-col items-stretch pb-(--marquee-gap)"
      : "flex-row items-center pr-(--marquee-gap)",
  )

  return (
    <div
      data-slot="marquee"
      data-direction={direction}
      data-state={reducedMotion ? "static" : shouldAnimate && !stopped ? "running" : "paused"}
      ref={composeRefs(rootRef, ref)}
      onPointerEnter={() => {
        setHovered(true)
      }}
      onPointerLeave={() => {
        setHovered(false)
      }}
      onFocus={(event) => {
        setHovered(true)
        if (!reducedMotion) glideIntoView(event)
      }}
      // Focusing a clipped item makes the browser scroll the strip; the loop owns the position.
      onScroll={(event) => {
        if (reducedMotion) return
        event.currentTarget.scrollLeft = 0
        event.currentTarget.scrollTop = 0
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setHovered(false)
      }}
      className={cn(
        "relative flex",
        vertical ? "flex-col" : "flex-row",
        reducedMotion ? (vertical ? "overflow-y-auto" : "overflow-x-auto") : "overflow-hidden",
        className,
      )}
      style={
        {
          "--marquee-gap": gap,
          ...(fade && { maskImage: mask, WebkitMaskImage: mask }),
          ...style,
        } as CSSProperties
      }
      // Scrollable regions must be keyboard-reachable (WCAG 2.1.1, axe scrollable-region-focusable).
      // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
      tabIndex={reducedMotion ? 0 : undefined}
      {...props}
    >
      <div
        ref={trackRef}
        className={cn(
          "flex shrink-0",
          vertical ? "flex-col" : "flex-row",
          shouldAnimate && "will-change-transform",
        )}
      >
        {reducedMotion ? (
          <div className={copyClass}>{children}</div>
        ) : (
          <>
            <div className={copyClass}>
              {children}
              {Array.from({ length: repeat - 1 }, (_, i) => (
                // Repeats only fill space; assistive tech reads the content once.
                <div key={i} aria-hidden data-marquee-copy className="contents">
                  {children}
                </div>
              ))}
            </div>
            <div aria-hidden data-marquee-copy className={copyClass}>
              {Array.from({ length: repeat }, (_, i) => (
                <Fragment key={i}>{children}</Fragment>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  )
}
