"use client"

import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react"
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion"
import { useActive, useEffectPointer, useFrame, type EffectPath } from "@/lib/fx-runtime"
import { resolveFx, type FxPreset } from "@/lib/fx-preset"
import { type Temperament } from "@/lib/motion"

const PRESETS: Record<NonNullable<ThinAirProps["preset"]>, FxPreset> = {
  lemon: {
    colors: ["oklch(93% 0.17 100)", "oklch(20% 0.05 280)"],
    intensity: 1,
  },
  paper: {
    colors: ["oklch(96% 0.01 90)", "oklch(22% 0.02 260)"],
    intensity: 0.8,
  },
  dusk: {
    colors: ["oklch(28% 0.06 290)", "oklch(95% 0.03 95)"],
    intensity: 1.25,
  },
}

/**
 * Thin Air: a headline in a variable grotesk whose letters are hairlines of ink until the hand
 * comes near. Under the hand they swell to Black (wght 100 -> 900) and, as they gain body, they
 * open onto a photograph: weight is the aperture. Each letter sits at a fixed centre computed
 * from its Black advance, so nothing ever reflows. `full` sends every letter to Black (a file was
 * dropped); `src` is the picture shown inside the letters.
 *
 * One SVG: a print-shadow `<text>`, an ink `<text>` and, per letter, a photo `<text>` filled
 * with a screen-space pattern of the image and clipped by a rising "fill line": as a letter gains
 * body the picture pours into it from the baseline (spring, so it overshoots a hair and settles),
 * and the fill line tilts against the hand's speed like liquid in a glass. `font-variation-settings`
 * and the clip polygons are written per frame. No canvas, no shader.
 */
export interface ThinAirProps {
  /** Strength of the effect: 1 is as designed, 0 is off. Wins over the preset. */
  intensity?: number
  /** Playback speed: 1 is as designed. Wins over the temperament. */
  speed?: number
  /** Motion character: scales speed and strength of the effect. Wins over `MotionKitProvider`. */
  temperament?: Temperament
  /** Named combination of colors and intensity. */
  preset?: "lemon" | "paper" | "dusk"
  /** Lines of the headline (keep them short: they are set very large). */
  lines?: string[]
  /** The photograph inside the heavy letters. */
  src: string
  /** Where the picture's horizon is, as a fraction of its height (placed just above line 1). */
  horizon?: number
  /** [sheet, ink] as CSS colors. */
  colors?: string[]
  /** CSS font-family of a variable font with a `wght` axis covering 100..900. */
  fontFamily?: string
  /** Every letter at Black (e.g. after a drop). */
  full?: boolean
  /** 0..1 extra weight added to every letter (e.g. while a file is dragged over the page). */
  lift?: number
  /** Where the hand is assumed to be before it arrives (fraction of the width). */
  restX?: number
  /** Vertical centre of the type block (fraction of the height). */
  centerY?: number
  className?: string
  style?: CSSProperties
  children?: ReactNode
}

// Touch: the automatic hand walks along the line and back.
const SWEEP: EffectPath = (s) => [0.5 + 0.42 * Math.sin(s * 0.55), 0.5]
const W_MIN = 100
const W_MAX = 900
/** Black tracking, em (the centres are spaced by the Black advance plus this). */
const TRACK = -0.035
/** Line distance and cap height, em (Geist). */
const LEAD = 0.9
const CAP = 0.71

type Glyph = { ch: string; line: number; x: number }
type Layout = {
  w: number
  h: number
  fs: number
  baselines: number[]
  glyphs: Glyph[]
  img: { x: number; y: number; w: number; h: number }
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

export function ThinAir({
  lines = ["Nothing", "here yet."],
  src,
  horizon = 0.333,
  colors: colorsProp,
  fontFamily = '"Geist", "Helvetica Neue", Arial, sans-serif',
  full = false,
  lift = 0,
  restX = 0.34,
  centerY = 0.47,
  className,
  style,
  children,
  temperament,
  preset = "lemon",
  intensity: intensityProp,
  speed: speedProp,
}: ThinAirProps) {
  const fx = resolveFx(PRESETS, preset, temperament, {
    colors: colorsProp,
    intensity: intensityProp,
    speed: speedProp,
  })
  const colors = fx.colors
  const root = useRef<HTMLDivElement>(null)
  const patId = `thin-air-${useId().replace(/:/g, "")}`
  const active = useActive(root)
  const pointer = useEffectPointer(root, { path: SWEEP, speed: fx.speed })
  const reduced = usePrefersReducedMotion()
  const [layout, setLayout] = useState<Layout | null>(null)
  const [aspect, setAspect] = useState(1.5)
  const inkRefs = useRef<(SVGTSpanElement | null)[]>([])
  const picRefs = useRef<(SVGTSpanElement | null)[]>([])
  const shRefs = useRef<(SVGTSpanElement | null)[]>([])
  const clipRefs = useRef<(SVGPolygonElement | null)[]>([])
  const imgRef = useRef<SVGImageElement>(null)

  // state the loop reads (declared before anything can kick it)
  const weights = useRef<number[]>([])
  const levels = useRef<{ v: number; dv: number }[]>([])
  const hand = useRef({ x: -0.15, tx: restX, seen: false, vel: 0, pressed: false, spread: 1 })
  const slosh = useRef({ a: 0, da: 0 })
  const clock = useRef({ t: 0, fullAt: -1, wasFull: false })
  const props = useRef({ full, lift, reduced })
  useEffect(() => {
    props.current = { full, lift, reduced }
  })

  const sheet = colors[0] ?? "transparent"
  const ink = colors[1] ?? "currentColor"
  const key = lines.join("\n")

  // picture aspect, so it can be cover-placed around the type
  useEffect(() => {
    const im = new Image()
    im.onload = () => im.naturalWidth && setAspect(im.naturalWidth / im.naturalHeight)
    im.src = src
  }, [src])

  // measure Black advances once the font is in, and on resize
  useEffect(() => {
    const el = root.current
    if (!el) return
    let alive = true
    const ctx = document.createElement("canvas").getContext("2d")
    const measure = () => {
      if (!alive || !ctx) return
      const w = el.clientWidth
      const h = el.clientHeight
      if (!w || !h) return
      ctx.font = `900 100px ${fontFamily}`
      const adv = (c: string) => (c === " " ? 0.24 : ctx.measureText(c).width / 100 + TRACK)
      const rows = key.split("\n")
      const widths = rows.map((r) => Array.from(r).reduce((s, c) => s + adv(c), 0))
      const widest = Math.max(...widths, 1)
      const gutter = Math.max(16, Math.min(w * 0.05, 80))
      const fs = Math.min(
        (w - gutter * 2) / widest,
        (h * 0.6) / (CAP + LEAD * (rows.length - 1) + 0.2),
      )
      const cy = h * centerY
      const blockH = (CAP + LEAD * (rows.length - 1)) * fs
      const first = cy - blockH / 2 + CAP * fs
      const baselines = rows.map((_, i) => first + i * LEAD * fs)
      const glyphs: Glyph[] = []
      rows.forEach((r, line) => {
        let x = gutter - 0.02 * fs
        for (const c of r) {
          const a = adv(c) * fs
          if (c !== " ") glyphs.push({ ch: c, line, x: x + a / 2 })
          x += a
        }
      })
      // the photograph: a little wider than the type, horizon through the middle of line 1
      const iw = w * 1.1
      const ih = Math.max(iw / aspect, (blockH + fs) * 1.25)
      const iwFinal = Math.max(iw, ih * aspect)
      const target = first - CAP * fs * 0.46
      const img = { x: (w - iwFinal) / 2, y: target - horizon * ih, w: iwFinal, h: ih }
      if (weights.current.length !== glyphs.length) {
        weights.current = glyphs.map(() => W_MIN)
        levels.current = glyphs.map(() => ({ v: 0, dv: 0 }))
      }
      setLayout({ w, h, fs, baselines, glyphs, img })
    }
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    const fonts = document.fonts as FontFaceSet | undefined
    if (!fonts) measure()
    else
      void Promise.all([
        fonts.load(`900 100px ${fontFamily}`),
        fonts.load(`100 100px ${fontFamily}`),
      ])
        .catch(() => undefined)
        .then(() => fonts.ready)
        .then(measure)
    return () => {
      alive = false
      ro.disconnect()
    }
  }, [key, fontFamily, centerY, aspect, horizon])

  // press anywhere that is not a control: the swell widens (charge), release lets it narrow
  useEffect(() => {
    const el = root.current
    if (!el) return
    const down = (e: PointerEvent) => {
      const t = e.target as Element | null
      if (!t?.closest?.("button,a,input,label")) hand.current.pressed = true
    }
    const up = () => {
      hand.current.pressed = false
    }
    el.addEventListener("pointerdown", down, { passive: true })
    window.addEventListener("pointerup", up, { passive: true })
    window.addEventListener("pointercancel", up, { passive: true })
    return () => {
      el.removeEventListener("pointerdown", down)
      window.removeEventListener("pointerup", up)
      window.removeEventListener("pointercancel", up)
    }
  }, [])

  const draw = (dt: number) => {
    const L = layout
    if (!L) return
    const { full: f, lift: l, reduced: rm } = props.current
    const hd = hand.current
    const input = pointer.current
    // the hand's x only; it stays where it was last seen
    if (input.inside) {
      hd.tx = Math.min(1, Math.max(0, input.x))
      hd.seen = true
    }
    const ck = clock.current
    ck.t += dt
    if (f !== ck.wasFull) {
      ck.wasFull = f
      ck.fullAt = ck.t
    }
    // before the hand arrives, a resting hand drifts in from the left once (the entrance)
    const kHand = rm ? 1 : 1 - Math.exp(-9 * dt)
    const prevX = hd.x
    hd.x += (hd.tx - hd.x) * (hd.seen ? kHand : rm ? 1 : 1 - Math.exp(-2.2 * dt))
    const v = dt > 0 ? (hd.x - prevX) / dt : 0
    hd.vel += (v - hd.vel) * (rm ? 1 : 1 - Math.exp(-14 * dt))
    hd.spread += ((hd.pressed ? 1.75 : 1) - hd.spread) * (rm ? 1 : 1 - Math.exp(-7 * dt))
    // liquid: the fill line tilts against the hand's speed, then sloshes back (damped spring)
    const sl = slosh.current
    const tiltTarget = rm ? 0 : Math.max(-0.5, Math.min(0.5, -hd.vel * 0.8))
    if (rm) {
      sl.a = 0
      sl.da = 0
    } else {
      sl.da += ((tiltTarget - sl.a) * 70 - sl.da * 5.5) * dt
      sl.a += sl.da * dt
    }
    const kW = rm ? 1 : 1 - Math.exp(-6.3 * dt) // 0.1 per frame at 60 fps
    const sigma = L.fs * 0.6 * hd.spread * fx.intensity
    const px = hd.x * L.w
    const ws = weights.current
    const lv = levels.current
    const n = L.glyphs.length
    const top = L.fs * 0.8
    const bot = L.fs * 0.24
    const half = L.fs * 0.62
    L.glyphs.forEach((g, i) => {
      const dx = g.x - px
      const near = Math.exp(-(dx * dx) / (2 * sigma * sigma))
      // a drop fills the letters one after the other, left to right (and drains the same way)
      const order = g.line * 0.5 + i / Math.max(1, n - 1)
      const waveOn = ck.fullAt >= 0 && ck.t - ck.fullAt > (rm ? 0 : order * 0.55)
      const isFull = f ? waveOn : ck.fullAt >= 0 && !waveOn
      const t = isFull ? 1 : Math.min(1, near + l * (1 - near))
      const target = W_MIN + (W_MAX - W_MIN) * t
      const cur = ws[i] ?? W_MIN
      const next = Math.abs(target - cur) < 0.4 ? target : cur + (target - cur) * kW
      ws[i] = next
      const wn = (next - W_MIN) / (W_MAX - W_MIN)
      // the picture pours in behind the weight: a spring that overshoots a hair and settles
      const lvl = lv[i] ?? { v: 0, dv: 0 }
      lv[i] = lvl
      const goal = smooth(0.28, 0.82, wn) * 1.08
      if (rm) {
        lvl.v = goal
        lvl.dv = 0
      } else {
        lvl.dv += ((goal - lvl.v) * 90 - lvl.dv * 11) * dt
        lvl.v += lvl.dv * dt
      }
      const fvs = `"wght" ${next.toFixed(1)}`
      const a = inkRefs.current[i]
      const b = picRefs.current[i]
      const c = shRefs.current[i]
      if (a) a.style.fontVariationSettings = fvs
      if (b) b.style.fontVariationSettings = fvs
      if (c) {
        c.style.fontVariationSettings = fvs
        c.style.fillOpacity = (smooth(0.15, 1, wn) * 0.2).toFixed(3)
      }
      const poly = clipRefs.current[i]
      if (poly) {
        const base = L.baselines[g.line] ?? 0
        const y0 = base + bot
        const y = y0 - Math.max(0, lvl.v) * (top + bot)
        // the line tilts more while the letter is half full (a full glass does not show it)
        const tilt = sl.a * half * (1 - smooth(0.85, 1.05, lvl.v)) * 0.9
        const xl = g.x - half
        const xr = g.x + half
        poly.setAttribute(
          "points",
          `${xl.toFixed(1)},${(y + tilt).toFixed(1)} ${xr.toFixed(1)},${(y - tilt).toFixed(1)} ${xr.toFixed(1)},${(y0 + 4).toFixed(1)} ${xl.toFixed(1)},${(y0 + 4).toFixed(1)}`,
        )
      }
    })
    // the picture leans a little against the hand, so the field moves inside the letters
    const im = imgRef.current
    if (im) im.setAttribute("x", (L.img.x + (0.5 - hd.x) * L.w * 0.035).toFixed(1))
  }

  useFrame(active && layout !== null, (_t, dt) => draw(dt * fx.speed), fx.speed)
  // write the current frame after every render (React resets nothing, but a fresh layout has new
  // tspans); with reduced motion jump straight to the target, otherwise the loop eases from here
  useEffect(() => {
    if (layout) draw(reduced ? 1 : 0)
  })

  const L = layout
  return (
    <div
      ref={root}
      className={className}
      style={{
        position: "relative",
        overflow: "hidden",
        containerType: "size",
        ...(className ? {} : { width: "100%", height: "100cqh" }),
        background: sheet,
        color: ink,
        ...style,
      }}
    >
      {L && (
        <svg
          aria-hidden="true"
          width={L.w}
          height={L.h}
          viewBox={`0 0 ${L.w} ${L.h}`}
          style={{ position: "absolute", inset: 0, display: "block", pointerEvents: "none" }}
        >
          <defs>
            <pattern id={patId} patternUnits="userSpaceOnUse" x="0" y="0" width={L.w} height={L.h}>
              <image
                ref={imgRef}
                href={src}
                x={L.img.x}
                y={L.img.y}
                width={L.img.w}
                height={L.img.h}
                preserveAspectRatio="xMidYMid slice"
              />
            </pattern>
          </defs>
          {/* print shadow: heavy letters lift off the sheet a little; hairlines lie flat */}
          <text
            fontFamily={fontFamily}
            fontSize={L.fs}
            textAnchor="middle"
            fill={ink}
            transform={`translate(${(L.fs * 0.03).toFixed(1)} ${(L.fs * 0.034).toFixed(1)})`}
            style={{ fontKerning: "none", fontSynthesis: "none" }}
          >
            {L.glyphs.map((g, i) => (
              <tspan
                key={i}
                ref={(n) => {
                  shRefs.current[i] = n
                }}
                x={g.x}
                y={L.baselines[g.line]}
                style={{
                  fontVariationSettings: `"wght" ${weights.current[i] ?? W_MIN}`,
                  fillOpacity: 0,
                }}
              >
                {g.ch}
              </tspan>
            ))}
          </text>
          <text
            fontFamily={fontFamily}
            fontSize={L.fs}
            textAnchor="middle"
            fill={ink}
            style={{ fontKerning: "none", fontSynthesis: "none" }}
          >
            {L.glyphs.map((g, i) => (
              <tspan
                key={i}
                ref={(n) => {
                  inkRefs.current[i] = n
                }}
                x={g.x}
                y={L.baselines[g.line]}
                style={{ fontVariationSettings: `"wght" ${weights.current[i] ?? W_MIN}` }}
              >
                {g.ch}
              </tspan>
            ))}
          </text>
          {/* the picture, one letter at a time, each clipped by its own fill line */}
          {L.glyphs.map((g, i) => (
            <g key={i}>
              <clipPath id={`${patId}-c${i}`}>
                <polygon
                  ref={(n) => {
                    clipRefs.current[i] = n
                  }}
                  points="0,0 0,0 0,0"
                />
              </clipPath>
              <text
                fontFamily={fontFamily}
                fontSize={L.fs}
                textAnchor="middle"
                fill={`url(#${patId})`}
                clipPath={`url(#${patId}-c${i})`}
                style={{ fontKerning: "none", fontSynthesis: "none" }}
              >
                <tspan
                  ref={(n) => {
                    picRefs.current[i] = n
                  }}
                  x={g.x}
                  y={L.baselines[g.line]}
                  style={{ fontVariationSettings: `"wght" ${weights.current[i] ?? W_MIN}` }}
                >
                  {g.ch}
                </tspan>
              </text>
            </g>
          ))}
        </svg>
      )}
      {children}
    </div>
  )
}
