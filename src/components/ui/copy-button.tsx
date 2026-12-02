"use client"

import { cva, type VariantProps } from "class-variance-authority"
import { animate, type AnimationPlaybackControls, AnimatePresence, motion } from "motion/react"
import { type ComponentProps, type MouseEvent, useEffect, useRef, useState } from "react"

import { composeRefs } from "@/lib/compose-refs"
import { durations, easings, type Temperament } from "@/lib/motion"
import { useMotionKit } from "@/lib/motion-kit"
import { cn } from "@/lib/utils"

const copyButtonVariants = cva(
  "group/copy relative inline-flex shrink-0 cursor-pointer items-center justify-center font-medium whitespace-nowrap transition-[background-color,border-color,color,box-shadow] ease-out outline-none select-none [-webkit-tap-highlight-color:transparent] focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 data-[state=copied]:text-success data-[state=error]:text-destructive [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        outline: [
          "border bg-background text-muted-foreground hover:bg-accent hover:text-foreground",
          "shadow-[inset_0_1px_0_0_rgb(255_255_255/0.7),0_1px_0_0_rgb(0_0_0/0.06),0_2px_4px_-1px_rgb(0_0_0/0.08)]",
          "dark:shadow-[inset_0_1px_0_0_rgb(255_255_255/0.06),0_1px_0_0_rgb(0_0_0/0.4),0_2px_4px_-1px_rgb(0_0_0/0.3)]",
          // Pressed: it sits on its shadow, so the drop shadow goes flat.
          "data-[pressed]:shadow-[inset_0_1px_0_0_rgb(255_255_255/0.5)] dark:data-[pressed]:shadow-[inset_0_1px_0_0_rgb(255_255_255/0.04)]",
          "data-[state=copied]:border-[color-mix(in_oklch,var(--success)_45%,var(--border))] data-[state=copied]:bg-[color-mix(in_oklch,var(--success)_9%,var(--background))]",
          "data-[state=error]:border-[color-mix(in_oklch,var(--destructive)_45%,var(--border))] data-[state=error]:bg-[color-mix(in_oklch,var(--destructive)_7%,var(--background))]",
        ],
        ghost: [
          "text-muted-foreground hover:bg-accent hover:text-foreground",
          "data-[state=copied]:bg-[color-mix(in_oklch,var(--success)_12%,transparent)] data-[state=error]:bg-[color-mix(in_oklch,var(--destructive)_10%,transparent)]",
        ],
      },
      size: {
        sm: "h-7 gap-1.5 rounded-md text-xs [&_svg]:size-3.5",
        md: "h-8 gap-1.5 rounded-md text-sm [&_svg]:size-4",
        lg: "h-10 gap-2 rounded-lg text-sm [&_svg]:size-[1.125rem]",
      },
      iconOnly: {
        true: "aspect-square px-0",
        false: "",
      },
    },
    compoundVariants: [
      { iconOnly: false, size: "sm", className: "px-2.5" },
      { iconOnly: false, size: "md", className: "px-3" },
      { iconOnly: false, size: "lg", className: "px-4" },
    ],
    defaultVariants: { variant: "outline", size: "md", iconOnly: true },
  },
)

type Variants = VariantProps<typeof copyButtonVariants>
type Status = "idle" | "loading" | "copied" | "error"

export interface CopyButtonProps extends Omit<ComponentProps<"button">, "value" | "children"> {
  /**
   * The text written to the clipboard, or a function that returns it at click time (for a value
   * you fetch or sign on demand). A function that throws or rejects shows the error state.
   */
  value: string | (() => string | Promise<string>)
  /** Surface style. */
  variant?: Variants["variant"]
  /** Height, padding and icon size. */
  size?: Variants["size"]
  /** Show the label next to the icon. Icon-only buttons still use it as their accessible name. */
  showLabel?: boolean
  /** Label and accessible name of the button. */
  label?: string
  /** Text shown and announced after a successful copy. */
  copiedLabel?: string
  /** Text shown and announced when the clipboard refuses the copy. */
  errorLabel?: string
  /** Text shown while a function `value` is still resolving (after 150ms, so fast ones never flash). */
  loadingLabel?: string
  /**
   * Wipes the clipboard this many seconds after a copy, for secrets (API keys, recovery codes,
   * one-time passwords). A ring around the icon drains over the time left and the label counts
   * down. A later copy (from any button or a Ctrl+C on the page) cancels the wipe, so it never
   * erases something else. The wipe still happens if the button unmounts. Off by default.
   */
  clearAfter?: number
  /** Label while the clipboard wipe counts down, given the whole seconds left. */
  clearingLabel?: (seconds: number) => string
  /** Announced once the clipboard was wiped. */
  clearedLabel?: string
  /**
   * What the status region announces after a copy. Default: the copied label, the number of
   * characters and, with `clearAfter`, when the clipboard clears ("Copied, 32 characters, clears in
   * 30 seconds"), so a screen reader user knows what landed without hearing a secret.
   */
  announceCopied?: (info: { length: number; clearAfter?: number }) => string
  /** Time before the button returns to its idle state, in seconds. */
  resetAfter?: number
  /** Character of the press and the icon morph. Wins over `MotionKitProvider`. */
  temperament?: Temperament
  /** Called after the value was copied. */
  onCopied?: (value: string) => void
  /** Called when the clipboard is unavailable or refuses the write. */
  onCopyError?: (error: unknown) => void
}

/*
 * Brand press rule (docs/brand/movimento.md): the button sinks onto its flat
 * shadow in 90ms, then springs back. The sink is the shadow's 1px offset.
 */
const PRESS_SECONDS = 0.09
const SINK_PX = 1

/*
 * Icons are 14-18px: a fraction of that is invisible, so the charge squashes
 * the icon three times the temperament's amount (about 4.5% calm, 33% playful).
 */
const ICON_SQUASH = 3

/* The leaving icon shrinks to 40% while it fades: it reads as folding into the new one. */
const ICON_EXIT_SCALE = 0.4

/*
 * Icons swap with a twist of three times the temperament's tilt (9° calm, 21°
 * lively, 36° playful): the tilt is sized for cards, a 16px glyph needs more to show.
 */
const ICON_TURN = 3

/*
 * The success ring grows to 1 + squash × 5 of the button (1.08 calm, 1.25 lively, 1.55
 * playful): at 1 + squash the ring stays under the border and the copy goes unnoticed.
 */
const HALO_SPREAD = 5

/* Below this a function value resolves without a spinner: shorter would only flash. */
const LOADING_DELAY = durations.micro

/*
 * The countdown ring is a clock: it moves one real second per tick, never scaled by the
 * time scale or the temperament, linear so it reads as time passing.
 */
const TICK_SECONDS = 1

/* Cancels the clipboard wipe that is waiting, if any: one clipboard, one pending wipe. */
let cancelClear: (() => void) | undefined

/** Wipes the clipboard after `ms` unless the page copies something else first. */
function scheduleClear(ms: number, onEnd: (cleared: boolean) => void) {
  cancelClear?.()
  const off = () => {
    window.clearTimeout(timer)
    window.removeEventListener("focus", wipe)
    document.removeEventListener("copy", cancel)
    document.removeEventListener("cut", cancel)
    if (cancelClear === cancel) cancelClear = undefined
  }
  const cancel = () => {
    off()
    onEnd(false)
  }
  const wipe = () => {
    if (!("clipboard" in navigator)) {
      cancel()
      return
    }
    navigator.clipboard.writeText("").then(
      () => {
        off()
        onEnd(true)
      },
      // Browsers refuse writes from a page without focus: wipe as soon as it comes back.
      () => {
        window.addEventListener("focus", wipe, { once: true })
      },
    )
  }
  const timer = window.setTimeout(wipe, ms)
  document.addEventListener("copy", cancel)
  document.addEventListener("cut", cancel)
  cancelClear = cancel
}

const plural = (n: number, word: string) => `${String(n)} ${word}${n === 1 ? "" : "s"}`

/* Copies with a selected, off-screen textarea: the path without (or refused by) the Clipboard API. */
function copyWithTextarea(value: string) {
  const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
  const textarea = document.createElement("textarea")
  textarea.value = value
  textarea.setAttribute("readonly", "")
  textarea.setAttribute("aria-hidden", "true")
  textarea.style.position = "fixed"
  textarea.style.top = "0"
  textarea.style.left = "0"
  textarea.style.opacity = "0"
  document.body.append(textarea)
  textarea.select()
  try {
    // The legacy API is the only option without a usable Clipboard API.
    // eslint-disable-next-line @typescript-eslint/no-deprecated
    if (!document.execCommand("copy")) throw new Error("Copy command was rejected")
  } finally {
    textarea.remove()
    // Selecting moved focus to the textarea: give it back to the button.
    previous?.focus({ preventScroll: true })
  }
}

async function writeClipboard(value: string) {
  // The Clipboard API only exists in secure contexts (plain http on a LAN has none).
  if (!("clipboard" in navigator)) {
    copyWithTextarea(value)
    return
  }
  try {
    await navigator.clipboard.writeText(value)
  } catch (error) {
    // Refused (permissions policy in an iframe, unfocused document): try the legacy path once,
    // and report the original refusal if that fails too.
    try {
      copyWithTextarea(value)
    } catch {
      throw error
    }
  }
}

const isActivationKey = (key: string) => key === " " || key === "Enter"

/**
 * Copies a value to the clipboard. Pressing sinks the button onto its shadow
 * and squashes the icon; on success the copy icon folds away, a check draws
 * itself in with the temperament's spring, a ring leaves the button and the
 * result is announced politely (from a status region next to the button).
 * Failures show and announce an error. Returns to idle after `resetAfter`.
 * A function `value` shows a spinner while it resolves; `clearAfter` wipes the
 * clipboard later, with a countdown ring, for secrets.
 */
export function CopyButton({
  value,
  variant = "outline",
  size = "md",
  showLabel = false,
  label = "Copy",
  copiedLabel = "Copied",
  errorLabel = "Copy failed",
  loadingLabel = "Copying",
  clearAfter,
  clearingLabel = (seconds) => `Clears in ${String(seconds)}s`,
  clearedLabel = "Clipboard cleared",
  announceCopied,
  resetAfter = 2,
  temperament,
  onCopied,
  onCopyError,
  onClick,
  onPointerDown,
  onPointerUp,
  onPointerLeave,
  onPointerCancel,
  onKeyDown,
  onKeyUp,
  onBlur,
  className,
  style,
  type = "button",
  ref,
  ...props
}: CopyButtonProps) {
  const motionKit = useMotionKit(temperament)
  const { reduced, values } = motionKit
  const [status, setStatus] = useState<Status>("idle")
  // Bumped on every attempt so a repeated copy replays the check.
  const [attempt, setAttempt] = useState(0)
  const [pressed, setPressed] = useState(false)
  const [message, setMessage] = useState("")
  // When the pending clipboard wipe happens (epoch ms), and the whole seconds left until then.
  const [clearAt, setClearAt] = useState<number | null>(null)
  const [left, setLeft] = useState(0)
  const clearing = useRef(false)
  const busy = useRef(false)
  const rootRef = useRef<HTMLButtonElement>(null)
  const pressRef = useRef<AnimationPlaybackControls | null>(null)
  const timer = useRef<number | undefined>(undefined)

  useEffect(
    () => () => {
      window.clearTimeout(timer.current)
      pressRef.current?.stop()
    },
    [],
  )

  useEffect(() => {
    if (clearAt === null) return
    const tick = () => {
      setLeft(Math.max(0, Math.ceil((clearAt - Date.now()) / 1000)))
    }
    tick()
    const id = window.setInterval(tick, TICK_SECONDS * 1000)
    return () => {
      window.clearInterval(id)
    }
  }, [clearAt])

  // Charge: sink onto the shadow in 90ms. Release: the small spring brings it back up.
  const charge = () => {
    const node = rootRef.current
    if (!node || pressed) return
    setPressed(true)
    if (reduced) return
    pressRef.current?.stop()
    pressRef.current = animate(
      node,
      { y: SINK_PX, scale: 1 - values.squash / 2 },
      { duration: motionKit.seconds(PRESS_SECONDS), ease: "easeOut" },
    )
  }
  const release = () => {
    const node = rootRef.current
    if (!node || !pressed) return
    setPressed(false)
    if (reduced) return
    pressRef.current?.stop()
    pressRef.current = animate(node, { y: 0, scale: 1 }, motionKit.springSmall)
  }

  const handleClick = async (event: MouseEvent<HTMLButtonElement>) => {
    onClick?.(event)
    if (event.defaultPrevented || busy.current) return
    busy.current = true
    window.clearTimeout(timer.current)
    const loading =
      typeof value === "function"
        ? window.setTimeout(() => {
            setStatus("loading")
          }, LOADING_DELAY * 1000)
        : undefined
    let next: Status
    let said: string
    try {
      const resolved = typeof value === "function" ? await value() : value
      // The clipboard is about to hold something else: a pending wipe would erase it.
      cancelClear?.()
      await writeClipboard(resolved)
      next = "copied"
      const wipeIn = clearAfter && clearAfter > 0 ? clearAfter : undefined
      said = announceCopied
        ? announceCopied({ length: resolved.length, clearAfter: wipeIn })
        : `${copiedLabel}, ${plural(resolved.length, "character")}${wipeIn ? `, clears in ${plural(wipeIn, "second")}` : ""}`
      if (wipeIn) {
        clearing.current = true
        setClearAt(Date.now() + wipeIn * 1000)
        scheduleClear(wipeIn * 1000, (cleared) => {
          clearing.current = false
          setClearAt(null)
          if (cleared) setMessage(clearedLabel)
        })
      }
      onCopied?.(resolved)
    } catch (error) {
      next = "error"
      said = errorLabel
      onCopyError?.(error)
    } finally {
      window.clearTimeout(loading)
      busy.current = false
    }
    setStatus(next)
    setMessage(said)
    setAttempt((n) => n + 1)
    timer.current = window.setTimeout(() => {
      setStatus("idle")
      // The wipe announces itself later; a plain copy leaves the region empty.
      if (!clearing.current) setMessage("")
    }, resetAfter * 1000)
  }

  // Back to idle while the wipe is pending: the copy icon returns with the countdown ring.
  const shown = status === "idle" && clearAt !== null ? "clearing" : status
  const text =
    shown === "copied"
      ? copiedLabel
      : shown === "error"
        ? errorLabel
        : shown === "loading"
          ? loadingLabel
          : shown === "clearing"
            ? clearingLabel(left)
            : label
  const icon = shown === "clearing" ? "idle" : shown
  const sizers = [label, copiedLabel, errorLabel]
  if (typeof value === "function") sizers.push(loadingLabel)
  if (clearAfter) sizers.push(clearingLabel(Math.ceil(clearAfter)))
  // An error never bounces (forms with errors use the calm spring); success gets the temperament.
  const enter = status === "error" ? motionKit.springCalm : motionKit.springSmall
  const leave = { duration: motionKit.seconds(durations.micro), ease: easings.outQuart }
  const iconSquash = values.squash * ICON_SQUASH

  return (
    <>
      <button
        data-slot="copy-button"
        data-state={shown}
        aria-busy={shown === "loading" || undefined}
        data-pressed={pressed || undefined}
        ref={composeRefs(rootRef, ref)}
        type={type}
        // The name stays the action; the outcome is announced by the status region next to it.
        aria-label={label}
        className={cn(copyButtonVariants({ variant, size, iconOnly: !showLabel }), className)}
        style={{ transitionDuration: `${motionKit.seconds(PRESS_SECONDS)}s`, ...style }}
        onClick={(event) => {
          void handleClick(event)
        }}
        onPointerDown={(event) => {
          if (event.button === 0) charge()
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
          if (isActivationKey(event.key) && !event.repeat) charge()
          onKeyDown?.(event)
        }}
        onKeyUp={(event) => {
          if (isActivationKey(event.key)) release()
          onKeyUp?.(event)
        }}
        onBlur={(event) => {
          release()
          onBlur?.(event)
        }}
        {...props}
      >
        {/* Charge on the icon itself: wider and shorter while held, back with the spring. */}
        <motion.span
          aria-hidden
          className="relative grid place-items-center *:col-start-1 *:row-start-1"
          initial={false}
          animate={
            pressed && !reduced
              ? { scaleX: 1 + iconSquash, scaleY: 1 - iconSquash }
              : { scaleX: 1, scaleY: 1 }
          }
          transition={
            pressed
              ? { duration: motionKit.seconds(values.anticipation), ease: "easeOut" }
              : motionKit.springSmall
          }
        >
          <AnimatePresence initial={false}>
            <motion.svg
              key={icon === "idle" || icon === "loading" ? icon : `${icon}-${String(attempt)}`}
              data-slot="copy-button-icon"
              data-icon={icon}
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.6}
              strokeLinecap="round"
              strokeLinejoin="round"
              initial={
                reduced
                  ? { opacity: 0 }
                  : { opacity: 0, scale: ICON_EXIT_SCALE, rotate: -values.tilt * ICON_TURN }
              }
              animate={{ opacity: 1, scale: 1, rotate: 0, transition: enter }}
              exit={
                reduced
                  ? { opacity: 0, transition: motionKit.fade }
                  : {
                      opacity: 0,
                      scale: ICON_EXIT_SCALE,
                      rotate: values.tilt * ICON_TURN,
                      transition: leave,
                    }
              }
            >
              {icon === "idle" && (
                <>
                  <rect x="5.25" y="5.25" width="8" height="8" rx="2" />
                  <path d="M10.75 2.75h-6a2 2 0 0 0-2 2v6" />
                </>
              )}
              {icon === "loading" && (
                <>
                  <circle cx="8" cy="8" r="5.75" opacity={0.25} />
                  <path
                    d="M8 2.25A5.75 5.75 0 0 1 13.75 8"
                    // A spinner only while a value resolves; reduced motion keeps the arc still.
                    className={cn(
                      !reduced && "origin-center animate-spin [transform-box:view-box]",
                    )}
                  />
                </>
              )}
              {icon === "copied" && (
                <motion.path
                  d="M3.25 8.5 6.5 11.75 12.75 4.5"
                  strokeWidth={1.9}
                  initial={reduced ? false : { pathLength: 0 }}
                  animate={{ pathLength: 1 }}
                  transition={motionKit.tween}
                />
              )}
              {icon === "error" && (
                <>
                  <circle cx="8" cy="8" r="5.75" />
                  <path d="M8 5v3.4M8 10.9v.1" strokeWidth={1.9} />
                </>
              )}
            </motion.svg>
          </AnimatePresence>
          {/* Countdown to the clipboard wipe: a ring that drains one second per tick. */}
          {clearAt !== null && clearAfter ? (
            <svg
              aria-hidden
              data-slot="copy-button-countdown"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.5}
              className="absolute -inset-1 size-[calc(100%+0.5rem)]! -rotate-90 text-success"
            >
              <circle cx="12" cy="12" r="11" opacity={0.2} />
              <motion.circle
                cx="12"
                cy="12"
                r="11"
                strokeLinecap="round"
                initial={{ pathLength: 1 }}
                // Each tick glides to the next second; reduced motion jumps once per second.
                animate={{ pathLength: Math.max(0, reduced ? left : left - 1) / clearAfter }}
                transition={reduced ? { duration: 0 } : { duration: TICK_SECONDS, ease: "linear" }}
              />
            </svg>
          ) : null}
        </motion.span>
        {showLabel && (
          // Every label is laid out invisibly so the button keeps one width in every state.
          <span aria-hidden className="grid *:col-start-1 *:row-start-1">
            {sizers.map((l, i) => (
              <span key={i} className="invisible">
                {l}
              </span>
            ))}
            <AnimatePresence initial={false} mode="popLayout">
              <motion.span
                // Keyed by state, not text: the countdown ticks in place instead of rolling.
                key={shown}
                className="justify-self-center tabular-nums"
                initial={reduced ? { opacity: 0 } : { opacity: 0, y: "0.6em" }}
                animate={{ opacity: 1, y: "0em", transition: enter }}
                exit={
                  reduced
                    ? { opacity: 0, transition: motionKit.fade }
                    : { opacity: 0, y: "-0.6em", transition: leave }
                }
              >
                {text}
              </motion.span>
            </AnimatePresence>
          </span>
        )}
        {/* Success halo: one ring that leaves the button and fades, the settle beat of the copy. */}
        <AnimatePresence>
          {status === "copied" && !reduced ? (
            <motion.span
              key={attempt}
              aria-hidden
              data-slot="copy-button-halo"
              className="pointer-events-none absolute inset-0 rounded-[inherit] ring-2 ring-success/60"
              initial={{ opacity: 1, scale: 1 }}
              animate={{ opacity: 0, scale: 1 + values.squash * HALO_SPREAD }}
              exit={{ opacity: 0 }}
              transition={{ duration: motionKit.seconds(values.settle), ease: easings.outQuart }}
            />
          ) : null}
        </AnimatePresence>
      </button>
      {/* A sibling, not a child: a status region inside a button named by aria-label is skipped by some screen readers. */}
      <span role="status" data-slot="copy-button-status" className="sr-only">
        {message}
        {/* A repeated copy changes the text by one invisible space, so it is announced again. */}
        {message && attempt % 2 === 0 ? "\u00a0" : ""}
      </span>
    </>
  )
}

export { copyButtonVariants }
