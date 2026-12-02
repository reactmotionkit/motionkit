"use client"

import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
  type RefObject,
} from "react"

import { composeRefs } from "@/lib/compose-refs"
import { colorToOklab } from "@/lib/fx-color"
import { useEffectPointer } from "@/lib/fx-runtime"
import type { Temperament } from "@/lib/motion"
import { useMotionKit } from "@/lib/motion-kit"
import { cn } from "@/lib/utils"

/*
 * Physical constants of the key. They are the binding numbers of the Deep Press spec, so they
 * live here rather than in the temperament table: temperament only scales speed and shudder.
 */
/** Share of the travel where the key stays latched after the snap. */
const LATCH = 0.85
/** Over-travel of the snap, in px. */
const SNAP_PX = 1
/** Two 60 Hz frames: the over-travel is gone by then at any refresh rate. */
const SNAP_MS = 32
/** Highest point above rest the key reaches after a release from full depth, in px. */
const REBOUND_PX = 2
/** Hold progress under which a release counts as a tap and earns the hint. */
const HINT_BELOW = 0.15
/** Finger slop: a touch that moves further is a scroll or a change of mind. */
const SLOP_PX = 8
/** Linear share of the travel curve, so the key still moves when it meets the bottom. */
const GLIDE = 0.15
/** Exponent that puts 60% of the travel in the first 35% of the time with GLIDE = 0.15. */
const HARDEN = 2.3983
/** Longest step integrated at once, so a stalled frame cannot complete the hold by itself. */
const MAX_DT = 64
/** Residual motion under this many px is invisible: the key is put at rest exactly. */
const REST_PX = 0.04
/** Face darkening at the bottom of the travel: enough to read as less light, never a recolor. */
const SHADE = 0.16
/** Shudder: three quick shakes, about 14 Hz, the rattle of a key that was barely touched. */
const SHUDDER_CYCLES = 3
const SHUDDER_MS = 216
/** How long the hint stays readable. */
const HINT_MS = 1800
/** Reduced motion replaces every movement with this short fade. */
const REDUCED_FADE_MS = 160

const POINTER = 1
const KEY = 2

const clamp01 = (value: number) => Math.min(1, Math.max(0, value))

/**
 * Time to depth, both 0..1. Light at first, then stiffer and stiffer: 60% of the travel is done
 * at 35% of the time. `lag` delays the start, `glide` is the linear share left at the end.
 */
export function _travel(t: number, lag = 0, glide = GLIDE): number {
  const u = clamp01(t) ** (1 + lag)
  return glide * u + (1 - glide) * (1 - (1 - u) ** HARDEN)
}

/** Peak above rest, in px, of the rebound after a release at `depth` (0..1). */
export function _rebound(depth: number): number {
  return REBOUND_PX * clamp01(depth)
}

export type DeepPressPhase = "idle" | "holding" | "snap" | "latched" | "rebound" | "shudder"
export type DeepPressEvent =
  "press" | "release" | "cancel" | "bottom" | "settled" | "latch" | "reset"

/** The whole machine. `progress` is the hold progress (0..1) at the moment of a release. */
export function _reduce(
  phase: DeepPressPhase,
  event: DeepPressEvent,
  progress = 0,
): DeepPressPhase {
  switch (event) {
    case "press":
      return phase === "snap" || phase === "latched" ? phase : "holding"
    case "release":
      if (phase !== "holding") return phase
      return progress < HINT_BELOW ? "shudder" : "rebound"
    case "cancel":
      return phase === "holding" ? "rebound" : phase
    case "bottom":
      return phase === "holding" ? "snap" : phase
    case "settled":
      if (phase === "snap") return "latched"
      return phase === "rebound" || phase === "shudder" ? "idle" : phase
    case "latch":
      return phase === "snap" ? phase : "latched"
    case "reset":
      return phase === "snap" || phase === "latched" ? "rebound" : phase
  }
}

export interface DeepPressPreset {
  /** Default hold time in ms. */
  holdMs: number
  /** Corner radius of face and wall. */
  radius: string
  /** Multiplier of the horizontal padding. */
  pad: number
  /** Minimum width of the face. */
  minWidth: string
  /** Wall left visible at the bottom of the travel, in px. */
  lip: number
  /** Delay of the start of the travel curve. */
  lag: number
  /** Linear share of the travel curve: lower means a heavier end. */
  glide: number
  /** Multiplier of the rebound period. */
  weight: number
  /** Multiplier of the settle time after the snap. */
  snap: number
  /** Shadow offset at rest, in px. */
  drop: number
  /** Shadow strength, 0..1. */
  shadow: number
  /** Strength of the rim light on the face edge, 0..1. */
  rim: number
}

export const deepPressPresets = {
  keycap: {
    holdMs: 900,
    radius: "0.625rem",
    pad: 1,
    minWidth: "0",
    lip: 3,
    lag: 0,
    glide: GLIDE,
    weight: 1,
    snap: 1,
    drop: 5,
    shadow: 0.3,
    rim: 0.3,
  },
  pedal: {
    holdMs: 900,
    radius: "1.125rem",
    pad: 1.9,
    minWidth: "11rem",
    lip: 2,
    lag: 0.25,
    glide: 0.08,
    weight: 1.3,
    snap: 1.35,
    drop: 12,
    shadow: 0.44,
    rim: 0.14,
  },
  arcade: {
    holdMs: 900,
    radius: "9999px",
    pad: 1.35,
    minWidth: "0",
    lip: 6,
    lag: 0,
    glide: 0.18,
    weight: 0.8,
    snap: 0.6,
    drop: 7,
    shadow: 0.34,
    rim: 0.4,
  },
} satisfies Record<string, DeepPressPreset>

const sizes = {
  sm: { travel: 8, pad: 14, face: "min-h-11 text-sm" },
  md: { travel: 10, pad: 18, face: "min-h-12 text-sm" },
  lg: { travel: 12, pad: 24, face: "min-h-14 text-base" },
}

interface Config {
  face: HTMLElement | null
  shadow: HTMLElement | null
  shade: HTMLElement | null
  ring: HTMLElement | null
  travel: number
  holdMs: number
  /** Half period of the rebound, in ms. */
  half: number
  settleMs: number
  shudderMs: number
  shakePx: number
  lag: number
  glide: number
  drop: number
  reduced: boolean
  onBottom: () => void
  onEarly: (hint: boolean) => void
  onLatched: () => void
  onReset: () => void
}

interface Sim {
  phase: DeepPressPhase
  /** Share of the travel, 0 at rest and 1 at the bottom; briefly outside both ends. */
  depth: number
  /** Depth when the current phase began. */
  from: number
  /** Hold time accumulated, in ms. */
  held: number
  /** Time since the current phase began, in ms. */
  t: number
  shake: number
  raf: number
  last: number
  /** Which input owns the hold, so a key release cannot end a pointer hold. */
  by: number
  ox: number
  oy: number
  cfg: Config
}

type SimRef = RefObject<Sim | null>

const moving = (phase: DeepPressPhase) => phase !== "idle" && phase !== "latched"

/** Every visual part derives from the one depth value, in the same frame. */
function paint(sim: Sim) {
  const { face, shadow, shade, ring, travel, drop, reduced } = sim.cfg
  const depth = reduced ? 0 : sim.depth
  const c = clamp01(depth)
  if (face) {
    const x = reduced ? 0 : sim.shake
    face.style.transform = `translate3d(${x.toFixed(2)}px,${(depth * travel).toFixed(2)}px,0)`
  }
  if (shade) shade.style.opacity = (c * SHADE).toFixed(3)
  if (shadow) {
    shadow.style.transform = `translate3d(0,${(drop * (1 - c)).toFixed(2)}px,0) scale(${(1 - 0.06 * c).toFixed(3)})`
    shadow.style.opacity = (0.65 + 0.35 * c).toFixed(3)
  }
  if (ring) {
    const fill = reduced && sim.phase === "holding" ? clamp01(sim.depth) * 360 : 0
    ring.style.setProperty("--dp-fill", `${fill.toFixed(1)}deg`)
  }
}

function configure(ref: SimRef, cfg: Config) {
  const sim = (ref.current ??= {
    phase: "idle",
    depth: 0,
    from: 0,
    held: 0,
    t: 0,
    shake: 0,
    raf: 0,
    last: 0,
    by: 0,
    ox: 0,
    oy: 0,
    cfg,
  })
  sim.cfg = cfg
  paint(sim)
}

/** Inverse of the travel curve, so a press during a rebound resumes from where the key is. */
function untravel(depth: number, lag: number, glide: number) {
  let lo = 0
  let hi = 1
  for (let i = 0; i < 16; i++) {
    const mid = (lo + hi) / 2
    if (_travel(mid, lag, glide) < depth) lo = mid
    else hi = mid
  }
  return lo
}

function run(ref: SimRef) {
  const sim = ref.current
  if (!sim || sim.raf || !moving(sim.phase)) return
  sim.last = performance.now()
  const frame = (now: number) => {
    tick(ref, now)
    sim.raf = moving(sim.phase) ? requestAnimationFrame(frame) : 0
  }
  sim.raf = requestAnimationFrame(frame)
}

function halt(ref: SimRef) {
  const sim = ref.current
  if (!sim) return
  cancelAnimationFrame(sim.raf)
  sim.raf = 0
}

function send(ref: SimRef, event: DeepPressEvent) {
  const sim = ref.current
  if (!sim) return
  const cfg = sim.cfg
  const prev = sim.phase
  const next = _reduce(prev, event, sim.held / cfg.holdMs)
  if (next === prev) return
  sim.phase = next
  sim.t = 0
  sim.shake = 0
  sim.from = sim.depth
  if (next === "holding") sim.held = untravel(sim.depth, cfg.lag, cfg.glide) * cfg.holdMs
  // The over-travel is painted in the very frame the bottom is reached: that is the click.
  else if (next === "snap") sim.depth = 1 + SNAP_PX / cfg.travel
  else if (next === "latched") sim.depth = LATCH
  else if (next === "idle") sim.depth = 0
  paint(sim)
  if (next === "snap") cfg.onBottom()
  else if (prev === "holding") cfg.onEarly(next === "shudder")
  else if (prev === "snap" && next === "latched") cfg.onLatched()
  run(ref)
}

function tick(ref: SimRef, now: number) {
  const sim = ref.current
  if (!sim) return
  const cfg = sim.cfg
  const dt = Math.min(Math.max(now - sim.last, 0), MAX_DT)
  sim.last = now
  sim.t += dt
  if (sim.phase === "holding") {
    sim.held += dt
    const p = sim.held / cfg.holdMs
    if (p >= 1) return send(ref, "bottom")
    sim.depth = _travel(p, cfg.lag, cfg.glide)
  } else if (sim.phase === "snap") {
    const u = (sim.t - SNAP_MS) / cfg.settleMs
    if (u >= 1) return send(ref, "settled")
    // Dry by construction: a linear return from the over-travel, then an ease-out with no
    // overshoot down to the latch. No spring is involved.
    sim.depth =
      u < 0
        ? 1 + (SNAP_PX / cfg.travel) * (1 - sim.t / SNAP_MS)
        : 1 - (1 - LATCH) * (1 - (1 - u) ** 3)
  } else if (sim.phase === "rebound" || sim.phase === "shudder") {
    // Exact underdamped oscillator released from `from` with no velocity. Its damping is
    // chosen so the first peak above rest is REBOUND_PX per unit of depth: the rebound is
    // proportional to the depth reached, and exact at any frame rate.
    const a = (Math.PI * sim.t) / cfg.half
    const k = Math.log(cfg.travel / REBOUND_PX) / Math.PI
    const amp = (_rebound(sim.from) / REBOUND_PX) * Math.exp(-k * a)
    const s = sim.phase === "shudder" ? Math.max(0, 1 - sim.t / cfg.shudderMs) : 0
    if (amp * cfg.travel < REST_PX && s === 0) return send(ref, "settled")
    sim.depth = amp * (Math.cos(a) + k * Math.sin(a))
    sim.shake =
      cfg.shakePx * s * s * Math.sin((2 * Math.PI * SHUDDER_CYCLES * sim.t) / cfg.shudderMs)
  }
  paint(sim)
}

function begin(ref: SimRef, by: number, x = 0, y = 0) {
  const sim = ref.current
  if (!sim || sim.phase === "holding") return
  sim.by = by
  sim.ox = x
  sim.oy = y
  send(ref, "press")
}

function end(ref: SimRef, event: "release" | "cancel", by?: number) {
  const sim = ref.current
  if (!sim || (by !== undefined && sim.by !== by)) return
  send(ref, event)
}

/**
 * Default wall: the resolved face color, darker, or lighter when the face is too dark for a
 * darker shade to read. Until it is known the wall is the face color under a brightness filter.
 */
function tintWall(wall: HTMLElement | null, face: HTMLElement | null, explicit: boolean) {
  if (!wall || !face) return
  let tint = ""
  if (!explicit) {
    try {
      const [l, a, b] = colorToOklab(getComputedStyle(face).backgroundColor)
      if (Number.isFinite(l + a + b)) {
        tint = `oklab(${(l < 0.4 ? l + 0.18 : l * 0.72).toFixed(4)} ${a.toFixed(4)} ${b.toFixed(4)})`
      }
    } catch {
      tint = ""
    }
  }
  wall.style.setProperty("--dp-wall", tint)
  wall.style.filter = tint ? "none" : ""
}

export interface DeepPressProps extends Omit<ComponentProps<"button">, "color" | "children"> {
  /** Idle label. */
  children: ReactNode
  /** Label that scrolls in once confirmed. */
  confirmLabel?: ReactNode
  /** Shown under the key after a tap that was too short. */
  hint?: ReactNode
  /** Fires once per press, at the snap. */
  onConfirm?: () => void
  /** Time to hold to reach the bottom, in ms. Default 900. */
  holdMs?: number
  /** Time the key stays latched, in ms. `null` keeps it down until `confirmed` goes false. */
  resetMs?: number | null
  /** Controlled latch: true keeps the key down, false lets it rise. */
  confirmed?: boolean
  defaultConfirmed?: boolean
  onConfirmedChange?: (confirmed: boolean) => void
  /** Travel 8 / 10 / 12 px. The face is at least 44 px tall on every size. */
  size?: "sm" | "md" | "lg"
  /** Physical configuration of the key. Explicit props win. */
  preset?: keyof typeof deepPressPresets
  /** Face color, any CSS color. */
  color?: string
  /** Wall color. Defaults to a shade derived from the face. */
  wallColor?: string
  /** Face color once confirmed. */
  confirmColor?: string
  /** Idle label color. */
  textColor?: string
  /** Confirm label color. Defaults to `textColor`. */
  confirmTextColor?: string
  /** Texts for the polite live region. */
  announce?: { confirmed?: string; cancelled?: string }
  temperament?: Temperament
}

export function DeepPress({
  children,
  confirmLabel = "Confirmed",
  hint = "Hold to confirm",
  onConfirm,
  holdMs,
  resetMs = 1800,
  confirmed,
  defaultConfirmed = false,
  onConfirmedChange,
  size = "md",
  preset = "keycap",
  color = "var(--primary)",
  wallColor,
  confirmColor = "#16a34a",
  textColor = "var(--primary-foreground)",
  confirmTextColor,
  announce,
  temperament,
  ref,
  className,
  style,
  disabled,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onPointerCancel,
  onKeyDown,
  onKeyUp,
  onBlur,
  onContextMenu,
  ...props
}: DeepPressProps) {
  const m = useMotionKit(temperament)
  const p = deepPressPresets[preset]
  const s = sizes[size]
  const rootRef = useRef<HTMLButtonElement>(null)
  const faceRef = useRef<HTMLSpanElement>(null)
  const wallRef = useRef<HTMLSpanElement>(null)
  const shadowRef = useRef<HTMLSpanElement>(null)
  const shadeRef = useRef<HTMLSpanElement>(null)
  const ringRef = useRef<HTMLSpanElement>(null)
  const simRef = useRef<Sim | null>(null)
  const pointer = useEffectPointer(rootRef, { mobile: "touch" })
  const setRoot = useMemo(() => composeRefs(ref, rootRef), [ref])
  const describedBy = useId()

  const [inner, setInner] = useState(defaultConfirmed)
  const [hinting, setHinting] = useState(false)
  const [message, setMessage] = useState("")
  const latched = confirmed ?? inner

  // Durations stretch as the time scale drops: 0.25 is slow motion, four times as long.
  const scale = m.timeScale > 0 ? 1 / m.timeScale : 1
  const beat = m.values.duration * 1000 * scale
  const wall = s.travel + p.lip
  const fadeMs = m.reduced ? REDUCED_FADE_MS : beat * 0.3
  const labelMs = m.reduced ? REDUCED_FADE_MS : beat * 0.6

  useLayoutEffect(() => {
    configure(simRef, {
      face: faceRef.current,
      shadow: shadowRef.current,
      shade: shadeRef.current,
      ring: ringRef.current,
      travel: s.travel,
      holdMs: Math.max(1, holdMs ?? p.holdMs) * scale,
      half: beat * 0.36 * p.weight,
      settleMs: Math.max(1, beat * 0.25 * p.snap),
      shudderMs: SHUDDER_MS * scale,
      shakePx: 1 + 2 * m.values.bounce,
      lag: p.lag,
      glide: p.glide,
      drop: p.drop,
      reduced: m.reduced,
      onBottom: () => {
        if (confirmed === undefined) setInner(true)
        onConfirmedChange?.(true)
        onConfirm?.()
        setMessage(announce?.confirmed ?? "Confirmed")
        if ("vibrate" in navigator) navigator.vibrate(10)
      },
      onEarly: (withHint) => {
        setMessage(announce?.cancelled ?? "")
        if (withHint) setHinting(true)
      },
      // A controlled parent that never latches must not leave the key stuck down.
      onLatched: () => {
        if (confirmed === false) send(simRef, "reset")
      },
      onReset: () => {
        if (confirmed === undefined) setInner(false)
        onConfirmedChange?.(false)
      },
    })
    if (disabled) send(simRef, "cancel")
  })

  useLayoutEffect(() => {
    send(simRef, latched ? "latch" : "reset")
  }, [latched])

  useLayoutEffect(() => {
    tintWall(wallRef.current, faceRef.current, wallColor !== undefined)
  }, [color, wallColor])

  useEffect(() => {
    if (!latched || resetMs == null) return
    const id = setTimeout(() => simRef.current?.cfg.onReset(), resetMs)
    return () => clearTimeout(id)
  }, [latched, resetMs])

  useEffect(() => {
    if (!hinting) return
    const id = setTimeout(() => setHinting(false), HINT_MS)
    return () => clearTimeout(id)
  }, [hinting])

  useEffect(() => () => halt(simRef), [])

  function start(by: number, x?: number, y?: number) {
    setHinting(false)
    setMessage("")
    begin(simRef, by, x, y)
  }

  function handlePointerDown(event: PointerEvent<HTMLButtonElement>) {
    onPointerDown?.(event)
    if (event.defaultPrevented || disabled || event.button !== 0 || !event.isPrimary) return
    try {
      event.currentTarget.setPointerCapture(event.pointerId)
    } catch {
      // The pointer may already be gone; the hold then ends through pointerup or blur.
    }
    start(POINTER, event.clientX, event.clientY)
  }

  function handlePointerMove(event: PointerEvent<HTMLButtonElement>) {
    onPointerMove?.(event)
    const sim = simRef.current
    if (!sim || sim.phase !== "holding" || sim.by !== POINTER) return
    let away: boolean
    if (event.pointerType === "mouse" && !pointer.current.touch) {
      // A mouse drifts while it is held: only leaving the key counts as letting go.
      const r = event.currentTarget.getBoundingClientRect()
      const { clientX: x, clientY: y } = event
      away = x < r.left || x > r.right || y < r.top || y > r.bottom
    } else {
      away = Math.hypot(event.clientX - sim.ox, event.clientY - sim.oy) > SLOP_PX
    }
    if (away) send(simRef, "cancel")
  }

  function handlePointerUp(event: PointerEvent<HTMLButtonElement>) {
    onPointerUp?.(event)
    end(simRef, "release", POINTER)
  }

  function handlePointerCancel(event: PointerEvent<HTMLButtonElement>) {
    onPointerCancel?.(event)
    end(simRef, "cancel", POINTER)
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    onKeyDown?.(event)
    if (event.defaultPrevented || disabled) return
    if (event.key === "Escape") {
      // While a hold is running, Escape belongs to the key and must not also close a dialog.
      if (simRef.current?.phase === "holding") event.stopPropagation()
      return end(simRef, "cancel")
    }
    if (event.key !== " " && event.key !== "Enter") return
    // Enter clicks on keydown: a held key must not click.
    event.preventDefault()
    if (!event.repeat) start(KEY)
  }

  function handleKeyUp(event: KeyboardEvent<HTMLButtonElement>) {
    onKeyUp?.(event)
    if (event.key !== " " && event.key !== "Enter") return
    // Space clicks on keyup.
    event.preventDefault()
    end(simRef, "release", KEY)
  }

  function handleBlur(event: FocusEvent<HTMLButtonElement>) {
    onBlur?.(event)
    end(simRef, "cancel")
  }

  function handleContextMenu(event: MouseEvent<HTMLButtonElement>) {
    onContextMenu?.(event)
    // A long press is the interaction itself here, not a request for the menu.
    if (pointer.current.touch || simRef.current?.phase === "holding") event.preventDefault()
  }

  const wallFill = wallColor ?? `var(--dp-wall, ${color})`
  const label =
    "col-start-1 row-start-1 transition-[transform,opacity] ease-out motion-reduce:transition-opacity"
  const shift = (hidden: boolean, to: string) => ({
    transform: hidden && !m.reduced ? `translateY(${to})` : undefined,
    opacity: hidden ? 0 : 1,
    transitionDuration: `${labelMs}ms`,
  })

  return (
    <span className={cn("relative inline-flex", className)}>
      <button
        type="button"
        data-slot="deep-press"
        aria-describedby={describedBy}
        data-state={latched ? "confirmed" : "idle"}
        {...props}
        ref={setRoot}
        disabled={disabled}
        className="relative inline-grid w-full cursor-pointer touch-pan-y touch-pinch-zoom border-0 bg-transparent p-0 font-medium outline-none select-none [-webkit-tap-highlight-color:transparent] [-webkit-touch-callout:none] focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50"
        style={{ paddingBottom: wall, borderRadius: p.radius, ...style }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onKeyDown={handleKeyDown}
        onKeyUp={handleKeyUp}
        onBlur={handleBlur}
        onContextMenu={handleContextMenu}
      >
        <span
          ref={shadowRef}
          aria-hidden
          className="pointer-events-none absolute inset-x-[5%] bottom-0 h-1/2 origin-bottom blur-[6px]"
          style={{
            borderRadius: p.radius,
            background: `rgba(0,0,0,${p.shadow})`,
            transform: `translate3d(0,${p.drop.toFixed(2)}px,0) scale(1.000)`,
          }}
        />
        {/* The wall never moves or resizes: the face slides down over it and hides it. */}
        <span
          ref={wallRef}
          aria-hidden
          className={cn(
            "pointer-events-none absolute inset-0",
            wallColor === undefined && "brightness-[0.72]",
          )}
        >
          <span
            className="absolute inset-x-0 bottom-0"
            style={{
              top: wall,
              borderRadius: p.radius,
              background: wallFill,
              boxShadow: "inset 0 -2px 0 rgba(0,0,0,0.2)",
            }}
          />
          {/* Joins the widest points of face and base, so a full pill still has straight sides. */}
          <span
            className="absolute inset-x-0"
            style={{ top: `calc(50% - ${wall / 2}px)`, height: wall, background: wallFill }}
          />
        </span>
        <span
          ref={faceRef}
          className={cn(
            "relative grid place-items-center overflow-hidden py-2 leading-5 whitespace-nowrap will-change-transform",
            s.face,
          )}
          style={{
            background: color,
            borderRadius: p.radius,
            paddingInline: s.pad * p.pad,
            minWidth: p.minWidth,
          }}
        >
          <span
            aria-hidden
            className="absolute inset-0 transition-opacity ease-out"
            style={{
              background: confirmColor,
              opacity: latched ? 1 : 0,
              transitionDuration: `${fadeMs}ms`,
            }}
          />
          <span ref={shadeRef} aria-hidden className="absolute inset-0 bg-black opacity-0" />
          <span
            aria-hidden
            className="absolute inset-0"
            style={{
              borderRadius: p.radius,
              boxShadow: `inset 0 1px 0 rgba(255,255,255,${p.rim}), inset 0 -1px 0 rgba(0,0,0,0.18)`,
            }}
          />
          {m.reduced ? (
            <span
              ref={ringRef}
              aria-hidden
              className="absolute inset-0 p-[3px]"
              style={{
                borderRadius: p.radius,
                background: `conic-gradient(${textColor} var(--dp-fill, 0deg), transparent 0)`,
                WebkitMask: "linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)",
                WebkitMaskComposite: "xor",
                maskComposite: "exclude",
              }}
            />
          ) : null}
          <span className="relative grid place-items-center">
            <span
              aria-hidden={latched || undefined}
              className={label}
              style={{ color: textColor, ...shift(latched, "-150%") }}
            >
              {children}
            </span>
            <span
              aria-hidden={!latched || undefined}
              className={label}
              style={{ color: confirmTextColor ?? textColor, ...shift(!latched, "150%") }}
            >
              {confirmLabel}
            </span>
          </span>
        </span>
      </button>
      {/* Reserved under the key and out of flow, so showing it moves nothing. */}
      <span
        aria-hidden
        className="pointer-events-none absolute top-full left-1/2 mt-5 -translate-x-1/2 text-xs whitespace-nowrap text-muted-foreground transition-opacity ease-out"
        style={{ opacity: hinting ? 1 : 0, transitionDuration: `${labelMs}ms` }}
      >
        {hint}
      </span>
      <span id={describedBy} className="sr-only">
        Press and hold to confirm
      </span>
      <span role="status" aria-live="polite" className="sr-only">
        {message}
      </span>
    </span>
  )
}
