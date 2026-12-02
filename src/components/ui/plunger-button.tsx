"use client"

import {
  type ComponentProps,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react"

import type { MotionTokens, Temperament } from "@/lib/motion"
import { useMotionKit } from "@/lib/motion-kit"
import { resolveShape, type Shape } from "@/lib/shape"
import { cn } from "@/lib/utils"

/*
 * Plunger Button. A primary pill for a heavy action. Holding it compresses its right cap like a
 * pinball plunger (the label stays still and whole), carrying the ball nested in the cap; the
 * compression is the progress bar. At full charge the spring fires: the cap snaps back past rest
 * and rings, the ball flies in a low arc into the ring beside the pill, squashes on its far wall
 * and stays there as the status of the run. Releasing early cancels. One rAF loop, alive only
 * while something moves. The pill's right edge is its `right` offset, rewritten per frame
 * (declared exception, like gum-button's path: a scaled pill would bend its round ends).
 */

/* ------------------------------------------------------------------------------------------------
 * Geometry (px). Everything is measured from the cap's centre at rest, so nothing needs the
 * label's width, and the ring's room is reserved: no layout shift while charging or flying.
 * ----------------------------------------------------------------------------------------------*/

/* Pill height; its radius is half of it (real radius, shape language). */
const H = 44
const R = H / 2
/* The ball nested in the cap: 20 px, big enough to follow with the eye. */
const BALL = 20
/* Target ring: 32 px outside, 2 px rim, so the ball has 4 px of play to squash into. */
const RING = 32
const RIM = 2
/* Flat shadow offset of the pill (shape language: flat, solid, no blur). */
const SHADOW = 4
/* Room between the label and the fully compressed ball. */
const LABEL_GAP = 8
/* The label starts this far from the pill's left end. */
const PAD_LEFT = 20
/* The housing (dashed rest outline) fades in over the first px of compression. */
const HOUSING_FADE_PX = 6

/* ------------------------------------------------------------------------------------------------
 * Timing. Lively numbers from the concept; other temperaments scale by their duration (K).
 * ----------------------------------------------------------------------------------------------*/

/* The temperament duration the timings below were tuned at (lively). */
const BASE_DURATION = 0.4
/* Early release: the cap eases back in 210 ms (lively), soft, no bounce: nothing happened. */
const CANCEL = 0.21
/*
 * Fire: the cap snaps out in 90 ms, then rings on an underdamped spring, zeta 0.2, period 0.3 s:
 * successive extremes keep 53 % → 28 % of the first overshoot (the gum-button settle).
 */
const SNAP = 0.09
const ZETA = 0.2
const PERIOD = 0.3
/*
 * Ball flight: 0.38 s. Shorter than carry-button's 0.56 s because this is a shot, not a carry;
 * still ≥ 11 frames at 30 fps. A low 14 px arc so the path reads as a trajectory. 45 % linear in
 * the easing keeps speed at the wall, which makes the squash believable.
 */
const FLIGHT = 0.38
const ARC = 14
const FLIGHT_LINEAR = 0.45
/*
 * Impact: the squash peaks in 50 ms, holds until 200 ms, releases by 300 ms, so it stays over
 * 20 % for more than 6 frames at 30 fps. The roll back to the ring's centre ends 100 ms later.
 */
const SQ_RISE = 0.05
const SQ_HOLD = 0.2
const SQ_END = 0.3
const ROLL_TAIL = 0.1
/* The cap's ringing is left to finish this long after the snap before the shot is over. */
const RING_OUT = 0.6
/* The ring fills from the impact point in 240 ms. */
const FILL = 0.24
/* Reduced motion and the reset: the ball crossfades in this long (ms). */
const FADE_MS = 200
/*
 * Click path (screen readers, voice control, switch access: they send clicks, not holds). These
 * are safety times, not motion times, so they are not temperament-scaled. A click arms the
 * plunger for 4 s; a second click inside that window fires it. A second click sooner than 350 ms
 * is a double-click by accident and is ignored. A press longer than 250 ms was a hold: its click
 * is ignored (the hold already fired or cancelled on its own).
 */
const ARM_WINDOW_MS = 4000
const DOUBLE_CLICK_GUARD_MS = 350
const CLICK_MAX_MS = 250
/* A press's own click follows its release at once; later ones are new clicks. */
const CLICK_FOLLOW_MS = 1000
/* A click-confirmed shot compresses the cap in 240 ms (lively) before it fires: no hold to show. */
const QUICK_CHARGE = 0.24

/*
 * Per-temperament amounts. The table's `overshoot` (4.5 % lively) describes the UI spring; the
 * plunger needs its own visible numbers (4.5 % of 24 px is 1 px): the pill's overshoot as a share
 * of the compression, the ball's squash on the ring wall and the arc's height.
 */
const AMOUNTS: Record<Temperament, { overshoot: number; squash: number; arc: number }> = {
  calm: { overshoot: 0, squash: 0.1, arc: 0.5 },
  lively: { overshoot: 0.2, squash: 0.25, arc: 1 },
  playful: { overshoot: 0.32, squash: 0.32, arc: 1.3 },
}
/* The nested ball flattens 18 % at full charge: under ~12 % it is not seen at 20 px. */
const PRESS = 0.18
/* Volume: across the squash axis the ball bulges by 60 % of the squash (useBall's rule). */
const BULGE = 0.6

/*
 * Presets. The hold is a safety time, not a motion time: never temperament-scaled (still slowed by
 * the time scale). Under ~600 ms a hold reads as a slow click and fires by accident.
 */
const presets = {
  /** 900 ms hold, 24 px compression, 64 px shot: deploys, publishes. */
  plunger: { holdMs: 900, compress: 24, travel: 64 },
  /** 600 ms hold and a shorter 48 px shot: lighter actions in a dense table. */
  quick: { holdMs: 600, compress: 24, travel: 48 },
  /** 1.5 s hold, 32 px compression, 88 px shot: irreversible actions sent to many people. */
  heavy: { holdMs: 1500, compress: 32, travel: 88 },
} as const satisfies Record<string, { holdMs: number; compress: number; travel: number }>

export type PlungerButtonPreset = keyof typeof presets
export type PlungerButtonState = "idle" | "running" | "done" | "error"

/** What the polite live region says when the plunger arms (click path) and as the run goes. */
export interface PlungerButtonAnnouncements {
  /** After a first click: the next one fires. */
  armed?: string
  running?: string
  done?: string
  error?: string
}

const ANNOUNCEMENTS: Required<PlungerButtonAnnouncements> = {
  armed: "Activate again to confirm",
  running: "Running",
  done: "Done",
  error: "Failed. Hold or activate twice to retry.",
}

type Phase = "idle" | "holding" | "cancel" | "fire" | "shot"

const clamp01 = (v: number) => Math.min(1, Math.max(0, v))
const easeOutCubic = (t: number) => 1 - (1 - t) ** 3
const easeOutQuad = (t: number) => 1 - (1 - t) ** 2

const isThenable = (value: unknown): value is PromiseLike<unknown> =>
  typeof value === "object" && value !== null && "then" in value && typeof value.then === "function"

/* ------------------------------------------------------------------------------------------------
 * Types
 * ----------------------------------------------------------------------------------------------*/

export interface PlungerButtonProps extends Omit<ComponentProps<"div">, "children"> {
  /** The action's label; it never moves or deforms. */
  children: ReactNode
  /**
   * Runs when the charge is full and the ball fires. Return a promise to drive the status: the
   * ball waits in the ring while it runs, then shows a check (resolved) or a mark (rejected).
   */
  onCommit?: () => unknown
  /** Status (controlled). Setting it back to `idle` returns the ball to the cap. */
  state?: PlungerButtonState
  /** Called when the status changes. */
  onStateChange?: (state: PlungerButtonState) => void
  /** Configuration: `plunger` (900 ms), `quick` (600 ms), `heavy` (1.5 s, longer shot). Explicit props override it. */
  preset?: PlungerButtonPreset
  /** How long to hold before it fires, in ms. */
  holdMs?: number
  /** The shot: a built-in shape or any SVG path. */
  ball?: Shape
  /** Return to idle this many ms after the ball shows done, or `false` to stay done. */
  resetAfter?: number | false
  /** Accessible instruction read with the button. */
  hint?: string
  /** Accessible name of the hidden charge progress bar. */
  progressLabel?: string
  /** What the polite live region announces: armed (click path), running, done, error. */
  announcements?: PlungerButtonAnnouncements
  /** Disables the button. */
  disabled?: boolean
  /** Motion intensity (how much it moves): calm, lively or playful. Wins over `MotionKitProvider`. */
  temperament?: Temperament
}

/* ------------------------------------------------------------------------------------------------
 * PlungerButton
 * ----------------------------------------------------------------------------------------------*/

/**
 * A hold-to-confirm button. Holding compresses the pill's cap like a plunger; at full charge it
 * fires the ball into the ring beside it and `onCommit` runs. The ball stays in the ring as the
 * status (running, done, error). Releasing early cancels. Pointer, touch, Space and Enter; a click
 * arms it and a second click within a few seconds fires it (screen readers, voice control).
 */
export function PlungerButton({
  children,
  onCommit,
  state: stateProp,
  onStateChange,
  preset = "plunger",
  holdMs: holdMsProp,
  ball = "ball",
  resetAfter = false,
  hint = "Hold to confirm, or activate twice. Release early to cancel.",
  progressLabel = "Hold progress",
  announcements,
  disabled = false,
  temperament,
  className,
  ref,
  ...props
}: PlungerButtonProps) {
  const m = useMotionKit(temperament)
  const config = presets[preset]
  const holdMs = holdMsProp ?? config.holdMs
  const { compress, travel } = config
  /* Room after the pill for the shot and the ring (and the ring's shadow side). */
  const reserve = travel - R + RING / 2 + SHADOW
  /* The cap's centre, measured from the root's right edge. */
  const capFromRight = reserve + R

  const [internalState, setInternalState] = useState<PlungerButtonState>("idle")
  const status = stateProp ?? internalState
  const [phase, setPhaseState] = useState<Phase>(status === "idle" ? "idle" : "shot")

  const hintId = useId()
  const tokensRef = useRef<MotionTokens>(m)
  const configRef = useRef({ holdMs, compress, travel, onCommit, onStateChange, stateProp })
  useLayoutEffect(() => {
    tokensRef.current = m
    configRef.current = { holdMs, compress, travel, onCommit, onStateChange, stateProp }
  })

  const pillRef = useRef<HTMLSpanElement>(null)
  const housingRef = useRef<HTMLSpanElement>(null)
  const socketRef = useRef<HTMLSpanElement>(null)
  const barRef = useRef<HTMLSpanElement>(null)
  const progressRef = useRef<HTMLSpanElement>(null)
  const ballRef = useRef<HTMLSpanElement>(null)
  const fillRef = useRef<HTMLSpanElement>(null)
  const rimRef = useRef<HTMLSpanElement>(null)

  const phaseRef = useRef<Phase>(phase)
  const t0 = useRef(0)
  /* Cap offset when a cancel starts (the ease starts where the hold left it). */
  const from = useRef(0)
  /* Last drawn cap offset (a press during the soft return resumes from it). */
  const lastCap = useRef(0)
  const raf = useRef(0)
  const fadeTimer = useRef(0)
  /* What the commit came to while the ball was still in the air. */
  const outcome = useRef<PlungerButtonState | null>(null)
  /*
   * Click path: when the current press started, how long the last one lasted and when it
   * ended (its click follows at once), when the plunger armed, the disarm timer.
   */
  const pressAt = useRef<number | null>(null)
  const lastPress = useRef<{ at: number; ms: number } | null>(null)
  const armedAt = useRef<number | null>(null)
  const armTimer = useRef(0)
  const [armed, setArmed] = useState(false)
  /* The charge runs on its own, quickly, because a second click confirmed it. */
  const quick = useRef(false)

  const setPhase = useCallback((next: Phase) => {
    phaseRef.current = next
    t0.current = performance.now()
    setPhaseState(next)
  }, [])

  const setStatus = useCallback((next: PlungerButtonState) => {
    const c = configRef.current
    if (c.stateProp === undefined) setInternalState(next)
    c.onStateChange?.(next)
  }, [])

  const disarm = useCallback(() => {
    window.clearTimeout(armTimer.current)
    armedAt.current = null
    setArmed(false)
  }, [])

  /** Writes one pose: cap offset, ball offset and squash, ring fill, charge. */
  const pose = useCallback(
    (cap: number, bx: number, by: number, sx: number, sy: number, fill: number, charge: number) => {
      const reduced = tokensRef.current.reduced
      lastCap.current = cap
      if (pillRef.current) pillRef.current.style.right = `${String(-cap)}px`
      if (socketRef.current) socketRef.current.style.transform = `translateX(${String(cap)}px)`
      if (housingRef.current) {
        housingRef.current.style.opacity = String(clamp01(-cap / HOUSING_FADE_PX))
      }
      if (ballRef.current) {
        ballRef.current.style.transform = `translate(${bx.toFixed(2)}px, ${by.toFixed(2)}px) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`
      }
      if (fillRef.current) {
        // Reduced motion: the fill fades in place instead of growing from the impact.
        fillRef.current.style.transform = reduced ? "" : `scale(${fill.toFixed(4)})`
        fillRef.current.style.opacity = reduced ? String(fill) : "1"
      }
      if (rimRef.current) rimRef.current.style.opacity = String(fill)
      if (barRef.current) barRef.current.style.transform = `scaleX(${charge.toFixed(4)})`
      progressRef.current?.setAttribute("aria-valuenow", String(Math.round(charge * 100)))
    },
    [],
  )

  const restPose = useCallback(() => {
    pose(0, 0, 0, 1, 1, 0, 0)
  }, [pose])

  const landedPose = useCallback(() => {
    pose(0, configRef.current.travel, 0, 1, 1, 1, 0)
  }, [pose])

  /* The ball has landed: the status is whatever the commit came to, or running. */
  const land = useCallback(() => {
    landedPose()
    setPhase("shot")
    const result = outcome.current
    outcome.current = null
    if (result) setStatus(result)
  }, [landedPose, setPhase, setStatus])

  const commit = useCallback(() => {
    outcome.current = null
    setStatus("running")
    let result: unknown
    try {
      result = configRef.current.onCommit?.()
    } catch {
      outcome.current = "error"
      return
    }
    if (!isThenable(result)) {
      outcome.current = "done"
      return
    }
    result.then(
      () => {
        if (phaseRef.current === "fire") outcome.current = "done"
        else setStatus("done")
      },
      () => {
        if (phaseRef.current === "fire") outcome.current = "error"
        else setStatus("error")
      },
    )
  }, [setStatus])

  /* The loop reads the latest `frame` through a ref (a callback cannot name itself). */
  const frameRef = useRef<(now: number) => void>(() => undefined)
  const loop = useCallback((now: number) => {
    frameRef.current(now)
  }, [])

  const frame = useCallback(
    (now: number) => {
      const tk = tokensRef.current
      const c = configRef.current
      const s = (v: number) => tk.seconds(v)
      const K = tk.values.duration / BASE_DURATION
      const amt = AMOUNTS[tk.temperament]
      const t = (now - t0.current) / 1000
      const ph = phaseRef.current
      raf.current = 0

      if (ph === "holding") {
        const charge = clamp01(t / s(quick.current ? QUICK_CHARGE * K : c.holdMs / 1000))
        if (tk.reduced) {
          pose(0, 0, 0, 1, 1, 0, charge)
        } else {
          const cap = -c.compress * charge
          // The nested ball is pressed by the spring: a slight flatten along the push.
          const sq = PRESS * charge
          pose(cap, cap, 0, 1 - sq, 1 + sq * BULGE, 0, charge)
        }
        if (charge >= 1) {
          quick.current = false
          disarm()
          setPhase("fire")
          commit()
          if (tk.reduced) {
            // No compression, no flight: the ball fades out of the cap and in inside the ring.
            if (ballRef.current) ballRef.current.style.opacity = "0"
            fadeTimer.current = window.setTimeout(() => {
              land()
              if (ballRef.current) ballRef.current.style.opacity = "1"
            }, FADE_MS)
            return
          }
        }
        raf.current = requestAnimationFrame(loop)
        return
      }

      if (ph === "cancel") {
        const u = clamp01(t / s(CANCEL * K))
        const cap = from.current * (1 - easeOutCubic(u))
        const charge = cap / -c.compress
        const sq = PRESS * charge
        pose(cap, cap, 0, 1 - sq, 1 + sq * BULGE, 0, tk.reduced ? 0 : charge)
        if (u < 1) raf.current = requestAnimationFrame(loop)
        else setPhase("idle")
        return
      }

      if (ph === "fire") {
        /* Cap: snap from fully compressed to the overshoot, then ring around 0 on the spring. */
        const os = c.compress * amt.overshoot
        const snap = s(SNAP * K)
        let cap: number
        if (t < snap) {
          cap = -c.compress + (c.compress + os) * easeOutQuad(t / snap)
        } else {
          const tt = t - snap
          const wd = (2 * Math.PI) / s(PERIOD * K)
          const w0 = wd / Math.sqrt(1 - ZETA * ZETA)
          cap = os * Math.exp(-ZETA * w0 * tt) * Math.cos(wd * tt)
        }

        /* Ball: leaves the compressed cap fast and still has speed at the wall. */
        const flight = s(FLIGHT * K)
        const startX = -c.compress
        const wallX = c.travel + RING / 2 - RIM
        const contactX = wallX - BALL / 2
        let bx: number
        let by = 0
        let sx = 1
        let sy = 1
        let fill = 0
        if (t < flight) {
          const u = t / flight
          const e = (1 - FLIGHT_LINEAR) * easeOutQuad(u) + FLIGHT_LINEAR * u
          bx = startX + (contactX - startX) * e
          by = -ARC * amt.arc * 4 * u * (1 - u)
          // In flight the ball stretches a touch along its path (speed lines without lines).
          const st = tk.values.squash * 2 * Math.sin(Math.PI * u)
          sx = 1 + st
          sy = 1 - st * BULGE
        } else {
          const ti = t - flight
          const rise = s(SQ_RISE * K)
          const hold = s(SQ_HOLD * K)
          const end = s(SQ_END * K)
          const tail = s(ROLL_TAIL * K)
          let sq: number
          if (ti < rise) sq = amt.squash * Math.sin((Math.PI / 2) * (ti / rise))
          else if (ti < hold) sq = amt.squash
          else if (ti < end) sq = amt.squash * (1 - easeOutCubic((ti - hold) / (end - hold)))
          else sq = 0
          sx = 1 - sq
          sy = 1 + sq * BULGE
          // Right edge pinned to the wall while squashed, then the ball rolls back to centre.
          const pinned = wallX - (BALL / 2) * sx
          const back = ti < hold ? 0 : easeOutCubic(clamp01((ti - hold) / (end + tail - hold)))
          bx = pinned + (c.travel - pinned) * back
          fill = easeOutCubic(clamp01(ti / s(FILL * K)))
          if (ti > end + tail && t > snap + s(RING_OUT * K)) {
            land()
            return
          }
        }
        pose(cap, bx, by, sx, sy, fill, 0)
        raf.current = requestAnimationFrame(loop)
      }
    },
    [pose, setPhase, commit, land, loop, disarm],
  )

  useLayoutEffect(() => {
    frameRef.current = frame
  })

  const kick = useCallback(() => {
    if (raf.current === 0) raf.current = requestAnimationFrame(loop)
  }, [loop])

  /* First paint: the ball where the status says (in the cap, or already in the ring). */
  useLayoutEffect(() => {
    if (phaseRef.current === "shot") landedPose()
    else restPose()
  }, [landedPose, restPose])

  /** The ball goes back to the cap with a short crossfade, the ring empties. */
  const reset = useCallback(() => {
    cancelAnimationFrame(raf.current)
    raf.current = 0
    window.clearTimeout(fadeTimer.current)
    outcome.current = null
    setPhase("idle")
    const node = ballRef.current
    if (node) {
      node.style.transition = "none"
      node.style.opacity = "0"
    }
    restPose()
    if (node) {
      // Commit the hidden frame, then fade the ball in where it rests.
      node.getBoundingClientRect()
      node.style.transition = ""
      node.style.opacity = "1"
    }
  }, [restPose, setPhase])

  /* The status set from outside: back to idle returns the ball; a status shows it in the ring. */
  useEffect(() => {
    const ph = phaseRef.current
    if (status === "idle" && ph === "shot") {
      reset()
    } else if (status !== "idle" && (ph === "idle" || ph === "cancel")) {
      cancelAnimationFrame(raf.current)
      raf.current = 0
      setPhase("shot")
      landedPose()
    }
  }, [status, reset, landedPose, setPhase])

  /* Done is a resting status; with `resetAfter` the plunger re-arms by itself. */
  useEffect(() => {
    if (status !== "done" || phase !== "shot" || resetAfter === false) return
    const timer = window.setTimeout(() => {
      setStatus("idle")
    }, resetAfter)
    return () => {
      window.clearTimeout(timer)
    }
  }, [status, phase, resetAfter, setStatus])

  useEffect(
    () => () => {
      cancelAnimationFrame(raf.current)
      raf.current = 0
      window.clearTimeout(fadeTimer.current)
      window.clearTimeout(armTimer.current)
    },
    [],
  )

  const busy = phase === "fire" || (phase === "shot" && status !== "error")

  const press = () => {
    if (disabled || busy) return
    pressAt.current = performance.now()
    const ph = phaseRef.current
    if (ph === "shot") {
      // Error: holding again re-arms the plunger; the ball comes back to the cap first.
      reset()
      setStatus("idle")
    }
    if (ph === "cancel") {
      // A press during the soft return resumes the charge from where the cap is.
      setPhase("holding")
      const c = configRef.current
      t0.current -=
        (lastCap.current / -c.compress) * tokensRef.current.seconds(c.holdMs / 1000) * 1000
    } else {
      setPhase("holding")
    }
    kick()
  }

  const release = () => {
    if (pressAt.current !== null) {
      const now = performance.now()
      lastPress.current = { at: now, ms: now - pressAt.current }
      pressAt.current = null
    }
    if (phaseRef.current !== "holding" || quick.current) return
    const tk = tokensRef.current
    const c = configRef.current
    const charge = clamp01((performance.now() - t0.current) / tk.seconds(c.holdMs / 1000) / 1000)
    from.current = -c.compress * charge
    setPhase("cancel")
    kick()
  }

  /* The second click: the cap compresses quickly on its own, then fires as after a hold. */
  const confirmByClick = () => {
    if (phaseRef.current === "shot") {
      reset()
      setStatus("idle")
    }
    const tk = tokensRef.current
    const c = configRef.current
    const dur = tk.seconds(QUICK_CHARGE * (tk.values.duration / BASE_DURATION))
    // From the cancel's soft return, the quick charge resumes where the cap is.
    const start = phaseRef.current === "cancel" ? clamp01(lastCap.current / -c.compress) : 0
    quick.current = true
    setPhase("holding")
    t0.current -= start * dur * 1000
    kick()
  }

  const onClick = () => {
    const ph = phaseRef.current
    if (disabled || ph === "fire" || (ph === "shot" && status !== "error")) return
    const now = performance.now()
    const last = lastPress.current
    lastPress.current = null
    // The click that ends a hold (fired or cancelled) is not a click.
    if (last && now - last.at < CLICK_FOLLOW_MS && last.ms > CLICK_MAX_MS) return
    if (armedAt.current !== null) {
      if (now - armedAt.current < DOUBLE_CLICK_GUARD_MS) return
      disarm()
      confirmByClick()
      return
    }
    armedAt.current = now
    setArmed(true)
    window.clearTimeout(armTimer.current)
    armTimer.current = window.setTimeout(disarm, ARM_WINDOW_MS)
  }

  const onPointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return
    event.currentTarget.setPointerCapture(event.pointerId)
    press()
  }

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== " " && event.key !== "Enter") return
    event.preventDefault()
    if (!event.repeat) press()
  }

  const onKeyUp = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== " " && event.key !== "Enter") return
    event.preventDefault()
    release()
  }

  /* ----------------------------------------------------------------------------------------------
   * Render
   * --------------------------------------------------------------------------------------------*/
  const shape = resolveShape(ball)
  const ballBox = {
    right: capFromRight - BALL / 2,
    top: H / 2 - BALL / 2,
    width: BALL,
    height: BALL,
  }
  const said = { ...ANNOUNCEMENTS, ...announcements }
  const fadeStyle = { transitionDuration: `${String(m.seconds(FADE_MS / 1000))}s` }

  return (
    <div
      ref={ref}
      data-slot="plunger-button"
      data-state={status}
      data-phase={phase}
      data-armed={armed || undefined}
      data-preset={preset}
      data-temperament={m.temperament}
      className={cn(
        "group/plunger relative inline-flex w-fit shrink-0 align-middle select-none [-webkit-tap-highlight-color:transparent]",
        // Flat pieces: an ink rim and a solid shadow. In dark the shadow is a lifted plate (a
        // shadow darker than the night page is invisible).
        "[--pb-ink:var(--foreground)] [--pb-shadow:var(--foreground)] dark:[--pb-shadow:color-mix(in_oklab,var(--foreground)_28%,var(--background))]",
        disabled && "opacity-50",
        className,
      )}
      style={{ paddingRight: reserve, paddingBottom: SHADOW }}
      {...props}
    >
      <button
        type="button"
        disabled={disabled}
        aria-describedby={hintId}
        aria-disabled={busy || undefined}
        aria-busy={status === "running" || undefined}
        data-slot="plunger-button-trigger"
        className={cn(
          "relative flex cursor-pointer [touch-action:none] items-center rounded-full text-sm font-semibold whitespace-nowrap text-primary-foreground outline-none",
          "focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed aria-disabled:cursor-default",
        )}
        style={{
          height: H,
          paddingLeft: PAD_LEFT,
          paddingRight: R + BALL / 2 + compress + LABEL_GAP,
        }}
        onClick={onClick}
        onPointerDown={onPointerDown}
        onPointerUp={release}
        onPointerCancel={release}
        onLostPointerCapture={release}
        onKeyDown={onKeyDown}
        onKeyUp={onKeyUp}
        onBlur={release}
        onContextMenu={(event) => {
          event.preventDefault()
        }}
      >
        {/* Housing: the rest outline, visible only where the cap has retracted. */}
        <span
          ref={housingRef}
          aria-hidden
          className="pointer-events-none absolute inset-0 rounded-full border-2 border-dashed border-(--pb-ink)/40"
          style={{ opacity: 0 }}
        />
        {/* The pill: its right edge is the plunger's cap. */}
        <span
          ref={pillRef}
          aria-hidden
          data-slot="plunger-button-pill"
          className={cn(
            "pointer-events-none absolute inset-y-0 left-0 rounded-full border-2 border-(--pb-ink) bg-primary shadow-[4px_4px_0_0_var(--pb-shadow)]",
            "transition-[background-color] group-hover/plunger:bg-[color-mix(in_oklab,var(--primary)_92%,var(--foreground))]",
          )}
          style={{ right: 0 }}
        />
        {/* The empty socket the ball leaves behind (covered by the ball until it flies). */}
        <span
          ref={socketRef}
          aria-hidden
          className="pointer-events-none absolute"
          style={{ right: R - BALL / 2, top: H / 2 - BALL / 2, width: BALL, height: BALL }}
        >
          <svg viewBox="0 0 20 20" className="block size-full">
            <circle
              cx={10}
              cy={10}
              r={9}
              fill="none"
              stroke="var(--primary-foreground)"
              strokeOpacity={0.55}
              strokeWidth={2}
              strokeDasharray="3 3"
            />
          </svg>
        </span>
        <span className="relative">{children}</span>
        {/* Reduced motion: the charge is a thin bar under the label. */}
        {m.reduced ? (
          <span
            ref={barRef}
            aria-hidden
            className="pointer-events-none absolute h-0.5 origin-left rounded-full bg-primary-foreground"
            style={{
              left: PAD_LEFT,
              right: R + BALL / 2 + compress + LABEL_GAP,
              bottom: 10,
              transform: "scaleX(0)",
            }}
          />
        ) : null}
      </button>
      <span id={hintId} className="sr-only">
        {hint}
      </span>
      <span aria-live="polite" data-slot="plunger-button-status" className="sr-only">
        {armed && status === "idle" ? said.armed : status === "idle" ? "" : said[status]}
      </span>
      <span
        ref={progressRef}
        role="progressbar"
        aria-label={progressLabel}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={0}
        className="sr-only"
      />

      {/* Target ring: an empty ring at rest, filled from the impact point once the ball lands. */}
      <span
        aria-hidden
        data-slot="plunger-button-ring"
        className="pointer-events-none absolute rounded-full border-2 border-(--pb-ink)/25"
        style={{ right: SHADOW, top: H / 2 - RING / 2, width: RING, height: RING }}
      >
        <span
          ref={fillRef}
          className={cn(
            "absolute origin-right rounded-full transition-[background-color]",
            status === "error" ? "bg-destructive" : "bg-primary",
            m.reduced && "transition-opacity",
          )}
          style={{ inset: -RIM, transform: "scale(0)", ...fadeStyle }}
        />
        <span
          ref={rimRef}
          className={cn(
            "absolute rounded-full border-2 border-(--pb-ink)",
            m.reduced && "transition-opacity",
          )}
          style={{ inset: -RIM, opacity: 0, ...fadeStyle }}
        />
      </span>

      {/* The ball: nested in the cap at rest, then the run's status inside the ring. */}
      <span
        ref={ballRef}
        aria-hidden
        data-slot="plunger-button-ball"
        className="pointer-events-none absolute transition-opacity will-change-transform"
        style={{ ...ballBox, ...fadeStyle }}
      >
        <svg viewBox={shape.viewBox} className="absolute inset-0 size-full overflow-visible">
          <path
            d={shape.d}
            fill="var(--background)"
            stroke="var(--pb-ink)"
            strokeWidth={2}
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        <svg
          viewBox="0 0 20 20"
          className={cn(
            "absolute inset-0 size-full transition-opacity",
            status === "done" && phase === "shot" ? "opacity-100" : "opacity-0",
          )}
          style={fadeStyle}
        >
          <path
            d="M6 10.4l2.6 2.6L14 7.6"
            fill="none"
            stroke="var(--pb-ink)"
            strokeWidth={2.4}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <svg
          viewBox="0 0 20 20"
          className={cn(
            "absolute inset-0 size-full transition-opacity",
            status === "error" && phase === "shot" ? "opacity-100" : "opacity-0",
          )}
          style={fadeStyle}
        >
          <path
            d="M10 5.5v5.2M10 14.2v.1"
            fill="none"
            stroke="var(--pb-ink)"
            strokeWidth={2.4}
            strokeLinecap="round"
          />
        </svg>
      </span>
    </div>
  )
}
