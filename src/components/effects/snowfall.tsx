"use client"

import { useEffect, useRef, type CSSProperties, type ReactNode, type RefObject } from "react"

import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion"
import { colorToOklab, colorToRgb, type Rgb } from "@/lib/fx-color"
import { resolveFx, type FxPreset } from "@/lib/fx-preset"
import { cappedDpr, useActive, useEffectPointer, useFrame } from "@/lib/fx-runtime"
import { type Temperament } from "@/lib/motion"

/** flake core, shade (keeps flakes readable on white), key light rim. */
export const SNOWFALL_COLORS = ["oklch(0.99 0.006 240)", "oklch(0.6 0.05 250)", "oklch(1 0.02 220)"]

interface SnowPreset extends FxPreset {
  /** Flakes per 100 000 px². */
  density: number
  /** Share of the flakes on the near, out-of-focus plane. */
  near: number
  /** Scale on every flake diameter. */
  size: number
  /** Fall speed multiplier. */
  fall: number
  /** Side wind in degrees. */
  drift: number
}

const PRESETS: Record<NonNullable<SnowfallProps["preset"]>, SnowPreset> = {
  flurry: {
    colors: SNOWFALL_COLORS,
    intensity: 0.7,
    density: 9,
    near: 0.02,
    size: 0.85,
    fall: 0.7,
    drift: 2,
  },
  steady: {
    colors: SNOWFALL_COLORS,
    intensity: 1,
    density: 22,
    near: 0.045,
    size: 1,
    fall: 1,
    drift: 8,
  },
  "close-up": {
    colors: ["oklch(0.99 0.008 230)", "oklch(0.56 0.07 245)", "oklch(1 0.03 210)"],
    intensity: 1.6,
    density: 8,
    near: 0.15,
    size: 1.15,
    fall: 0.85,
    drift: 5,
  },
}

export interface SnowfallProps {
  /** Off switch: when false nothing is drawn and the canvas is removed. */
  active?: boolean
  /** Named look: `flurry` sparse and slow, `steady` all three planes, `close-up` large near discs. */
  preset?: "flurry" | "steady" | "close-up"
  /** Motion character: scales fall speed and parallax. Wins over `MotionKitProvider`. */
  temperament?: Temperament
  /** Flakes per 100 000 px² (capped at 360 flakes per layer). Wins over the preset. */
  density?: number
  /** Playback speed: 1 is as designed. Wins over the temperament. */
  speed?: number
  /** Fixed side wind, in degrees from vertical (negative blows left). Wins over the preset. */
  drift?: number
  /** `under` sits behind the content; `over` passes in front, with near flakes kept faint. */
  layer?: "under" | "over"
  /** Elements the snow must not cross: flakes end on their top edge. */
  shelter?: RefObject<HTMLElement | null>[]
  /** Three CSS colors: flake core, shade, key light rim. */
  colors?: string[]
  /** Shape of the near, out-of-focus flakes. */
  shape?: "disc" | "hexagon"
  /** Changes where the flakes start. */
  seed?: number
  className?: string
  style?: CSSProperties
  /** Page content. Without children the layer fills its positioned parent and reads the pointer there. */
  children?: ReactNode
}

// far, middle and near plane. Sizes and speeds from the concept: sharp 1-2 px far flakes, 3-5 px
// middle, 18-34 px soft near bokeh (larger and fewer than the concept, so they read as out of focus). Nearer flakes fall faster, so the depth reads without blur.
const PLANES = [
  { d: [1, 2.2], v: [16, 26], sway: 5, alpha: 0.9, shift: 4 },
  { d: [3, 5.5], v: [34, 52], sway: 10, alpha: 1, shift: 10 },
  { d: [18, 34], v: [68, 104], sway: 18, alpha: 0.55, shift: 22 },
] as const
const MAX_FLAKES = 360 // caps the work at 4K: 360 sprites stay well under 1 ms a frame
const MELT_R = 110 // px: the reach of the warm hand (the concept's 90 px hole was not read in motion)
const MELT_S = 0.3 // s: a touched flake is gone in this time
const CLOSE_S = 2 // s: the hole closes after the hand leaves
const OVER_NEAR_ALPHA = 0.2 // near discs over content: sprite peak ~0.6 × 0.2 ≈ 12%
const TAU = Math.PI * 2
const SPRITE = 2.6 // sprite side in flake radii

interface Flake {
  x: number
  y: number
  p: 0 | 1 | 2
  d: number
  v: number
  ph: number
  m: number // melt 0..1, 1 = gone
  show: number // fade back in after the hole closes
}

function rng(seed: number) {
  let a = seed >>> 0 || 1
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Seeded flakes, spread with an R2 sequence so the still frame never clumps. */
function makeFlakes(
  w: number,
  h: number,
  density: number,
  near: number,
  size: number,
  seed: number,
) {
  const rand = rng(seed)
  const count = Math.min(MAX_FLAKES, Math.round((density * w * h) / 1e5))
  const nNear = count > 8 ? Math.max(1, Math.round(count * near)) : 0
  const nMid = Math.round((count - nNear) * 0.4)
  const flakes: Flake[] = []
  const add = (p: 0 | 1 | 2, n: number) => {
    const plane = PLANES[p]
    const o = rand()
    for (let i = 0; i < n; i++) {
      const k = rand()
      flakes.push({
        x: ((o + i * 0.7548776662) % 1) * w,
        y: ((o * 1.7 + i * 0.569840291) % 1) * h,
        p,
        d: (plane.d[0] + (plane.d[1] - plane.d[0]) * k) * size,
        v: plane.v[0] + (plane.v[1] - plane.v[0]) * k,
        ph: rand() * TAU,
        m: 0,
        show: 1,
      })
    }
  }
  add(0, count - nNear - nMid)
  add(1, nMid)
  add(2, nNear)
  return flakes
}

const rgba = ([r, g, b]: Rgb, a: number) =>
  `rgb(${Math.round(r * 255)} ${Math.round(g * 255)} ${Math.round(b * 255)} / ${a})`

/**
 * One sprite per plane, drawn once: the frame loop only copies bitmaps. On a light page the shade
 * carries the flake (a white core alone would vanish on white); on a dark page the core and the
 * key light do, and the shade only rounds the lower right.
 */
function makeSprite(
  p: 0 | 1 | 2,
  D: number,
  dpr: number,
  [core, shade, rim]: Rgb[],
  hex: boolean,
  light: boolean,
) {
  const c = document.createElement("canvas")
  const R = (D * dpr) / 2
  const S = Math.ceil(R * SPRITE) // the shade offset reaches 1.22 R
  c.width = c.height = S
  const g = c.getContext("2d")
  if (!g || !core || !shade || !rim) return c
  g.translate(S / 2, S / 2)
  const shape = (x: number, y: number, r: number) => {
    g.beginPath()
    if (hex && p === 2) {
      for (let i = 0; i < 6; i++) {
        const a = (i * TAU) / 6 + Math.PI / 6
        g.lineTo(x + r * Math.cos(a), y + r * Math.sin(a))
      }
      g.closePath()
    } else g.arc(x, y, r, 0, TAU)
  }
  const fill = (x: number, y: number, r: number, style: string | CanvasGradient) => {
    shape(x, y, r)
    g.fillStyle = style
    g.fill()
  }
  if (p === 0) {
    if (light) fill(0, 0.12 * R, R, rgba(shade, 0.75))
    fill(0, 0, light ? 0.6 * R : 0.85 * R, rgba(core, 1))
  } else if (p === 1) {
    fill(0.14 * R, 0.2 * R, R, rgba(shade, light ? 0.7 : 0.2))
    fill(0, 0, 0.9 * R, rgba(core, 1))
    const hi = g.createRadialGradient(-0.38 * R, -0.42 * R, 0, -0.38 * R, -0.42 * R, 0.62 * R)
    hi.addColorStop(0, rgba(rim, 0.95))
    hi.addColorStop(1, rgba(rim, 0))
    fill(0, 0, 0.9 * R, hi)
  } else {
    // out of focus, as a lens renders it: no edge at all, a bright core falling off softly,
    // nudged toward the key light (upper left). Dark: a faint cool tint from the rim colour.
    // Light: a soft shaded edge under a white core, so it reads on white without a button rim.
    const cx = -0.14 * R
    const cy = -0.16 * R
    if (light) {
      const under = g.createRadialGradient(0.06 * R, 0.1 * R, 0, 0.06 * R, 0.1 * R, R)
      under.addColorStop(0, rgba(shade, 0.1))
      under.addColorStop(0.62, rgba(shade, 0.2))
      under.addColorStop(1, rgba(shade, 0))
      fill(0.06 * R, 0.1 * R, R, under)
    }
    const tint = light ? core : rim
    const body = g.createRadialGradient(cx, cy, 0, 0, 0, R)
    body.addColorStop(0, rgba(tint, light ? 0.95 : 0.6))
    body.addColorStop(0.3, rgba(tint, light ? 0.6 : 0.34))
    body.addColorStop(0.65, rgba(tint, light ? 0.18 : 0.12))
    body.addColorStop(1, rgba(tint, 0))
    fill(0, 0, R, body)
  }
  return c
}

/** A light page has dark text: the flakes switch to their shaded drawing. */
function isLightPage(el: Element) {
  return colorToOklab(getComputedStyle(el).color)[0] < 0.6
}

const smooth = (x: number) => {
  const k = Math.min(1, Math.max(0, x))
  return k * k * (3 - 2 * k)
}

interface SnowCanvasProps {
  rootRef: RefObject<HTMLDivElement | null>
  hostIsRoot: boolean
  fx: { colors: string[]; intensity: number; speed: number }
  density: number
  near: number
  size: number
  fall: number
  drift: number
  over: boolean
  shelter: RefObject<HTMLElement | null>[]
  hex: boolean
  seed: number
}

function SnowCanvas({
  rootRef,
  hostIsRoot,
  fx,
  density,
  near,
  size,
  fall,
  drift,
  over,
  shelter,
  hex,
  seed,
}: SnowCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const hostRef = useRef<HTMLElement | null>(null)
  // declared before the pointer and viewport hooks so their effects find the host
  useEffect(() => {
    const root = rootRef.current
    hostRef.current = hostIsRoot ? root : (root?.parentElement ?? null)
  }, [rootRef, hostIsRoot])
  const reduced = usePrefersReducedMotion()
  const inView = useActive(hostRef)
  const pointer = useEffectPointer(hostRef, { speed: fx.speed })
  const st = useRef({
    w: 0,
    h: 0,
    dpr: 1,
    flakes: [] as Flake[],
    sprites: [] as HTMLCanvasElement[],
    pal: [] as Rgb[],
    light: false,
    sx: 0.5, // parallax pointer, slow (inertia)
    sy: 0.5,
    hx: -1e4, // hand position in px, fast
    hy: -1e4,
    hole: 0,
  })
  const colorKey = fx.colors.join("|")

  const draw = (t: number, dt: number) => {
    const s = st.current
    const cv = canvasRef.current
    const root = rootRef.current
    const ctx = cv?.getContext("2d")
    if (!cv || !root || !ctx || s.w === 0) return
    const { w, h } = s
    const box = root.getBoundingClientRect()
    const ptr = pointer.current
    const host = hostRef.current
    const on = ptr.inside && !reduced && dt > 0
    if (on && host) {
      const hb = host === root ? box : host.getBoundingClientRect()
      const px = hb.left - box.left + ptr.x * hb.width
      const py = hb.top - box.top + ptr.y * hb.height
      const k = 1 - Math.exp(-14 * dt)
      const jump = s.hole === 0
      s.hx = jump ? px : s.hx + (px - s.hx) * k
      s.hy = jump ? py : s.hy + (py - s.hy) * k
      s.hole = MELT_R
    } else s.hole = Math.max(0, s.hole - (MELT_R * dt) / CLOSE_S)
    const ease = 1 - Math.exp(-3 * dt) // parallax inertia: about a third of a second
    s.sx += ((on ? ptr.x : 0.5) - s.sx) * ease
    s.sy += ((on ? ptr.y : 0.5) - s.sy) * ease
    const par = Math.min(2, fx.intensity)
    const wind = Math.tan((drift * Math.PI) / 180)
    const spd = fall * fx.speed

    ctx.setTransform(s.dpr, 0, 0, s.dpr, 0, 0)
    ctx.clearRect(0, 0, w, h)
    for (const f of s.flakes) {
      const plane = PLANES[f.p]
      const ox = -(s.sx - 0.5) * 2 * plane.shift * par
      const oy = -(s.sy - 0.5) * 1.2 * plane.shift * par
      const x = f.x + Math.sin(t * 0.6 + f.ph) * plane.sway + ox
      const y = f.y + oy
      const dist = Math.hypot(x - s.hx, y - s.hy)
      // charge: flakes slow as they come within reach of the hand
      const slow = on && f.m === 0 ? 0.65 * smooth((MELT_R * 1.6 - dist) / (MELT_R * 0.6)) : 0
      f.y += f.v * dt * spd * (1 - slow)
      f.x += f.v * dt * spd * wind
      if (on && f.m === 0 && dist < MELT_R) f.m = 0.001
      if (f.m > 0 && f.m < 1) f.m = Math.min(1, f.m + dt / MELT_S)
      if (f.m >= 1 && dist > s.hole) {
        f.m = 0
        f.show = 0
      }
      f.show = Math.min(1, f.show + dt * 4)
      const pad = f.d + plane.sway + plane.shift * 2
      if (f.y > h + pad) {
        f.y = -pad
        f.x = Math.random() * w
        f.m = 0
        f.show = 1
      }
      if (f.x > w + pad) f.x -= w + 2 * pad
      else if (f.x < -pad) f.x += w + 2 * pad
      if (f.m >= 1) continue
      // action: the flake shrinks to a small drop and fades
      const melt = smooth(f.m)
      const d = f.d * (1 - 0.72 * melt)
      const a = (over && f.p === 2 ? OVER_NEAR_ALPHA : plane.alpha) * (1 - melt) * f.show
      if (a <= 0.01) continue
      const sprite = s.sprites[f.p]
      if (!sprite) continue
      const half = (d * SPRITE) / 4
      // middle flakes are drawn 25% taller: the streak of a long exposure, so they read as falling
      const tall = f.p === 1 ? half * 1.25 : half
      ctx.globalAlpha = a * (f.p === 0 && !s.light ? 0.6 : 1)
      ctx.drawImage(sprite, x - half, y - tall, half * 2, tall * 2)
    }
    ctx.globalAlpha = 1
    // shelter: flakes end on the top edge of each element with a 4 px fade
    if (shelter.length) {
      ctx.globalCompositeOperation = "destination-out"
      for (const ref of shelter) {
        const el = ref.current
        if (!el) continue
        const r = el.getBoundingClientRect()
        const left = r.left - box.left
        const top = r.top - box.top
        ctx.fillStyle = "#000"
        ctx.fillRect(left, top, r.width, r.height)
        const fade = ctx.createLinearGradient(0, top - 4, 0, top)
        fade.addColorStop(0, "rgb(0 0 0 / 0)")
        fade.addColorStop(1, "#000")
        ctx.fillStyle = fade
        ctx.fillRect(left, top - 4, r.width, 4)
      }
      ctx.globalCompositeOperation = "source-over"
    }
  }
  const drawRef = useRef(draw)
  drawRef.current = draw

  // size, flakes and sprites; the still frame for reduced motion
  useEffect(() => {
    const root = rootRef.current
    const cv = canvasRef.current
    if (!root || !cv) return
    let timer = 0
    const setup = () => {
      const w = root.clientWidth
      const h = root.clientHeight
      if (w === 0 || h === 0) return
      const s = st.current
      const dpr = cappedDpr(2)
      cv.width = Math.round(w * dpr)
      cv.height = Math.round(h * dpr)
      s.pal = [0, 1, 2].map((i) => colorToRgb(fx.colors[i] ?? SNOWFALL_COLORS[i]!))
      s.flakes = makeFlakes(w, h, density, near, size, seed)
      Object.assign(s, { w, h, dpr })
      sprites()
    }
    const sprites = () => {
      const s = st.current
      if (s.w === 0) return
      s.light = isLightPage(root)
      s.sprites = ([0, 1, 2] as const).map((p) =>
        makeSprite(p, PLANES[p].d[1] * size, s.dpr, s.pal, hex, s.light),
      )
      drawRef.current(0, 0)
    }
    setup()
    const ro = new ResizeObserver(() => {
      window.clearTimeout(timer)
      timer = window.setTimeout(setup, 120)
    })
    ro.observe(root)
    // a theme switch changes the text colour: redraw the sprites for the new page
    const mo = new MutationObserver(() => {
      if (isLightPage(root) !== st.current.light) sprites()
    })
    mo.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class", "style", "data-theme"],
    })
    return () => {
      window.clearTimeout(timer)
      ro.disconnect()
      mo.disconnect()
    }
  }, [rootRef, colorKey, density, near, size, hex, seed])

  useFrame(inView && !reduced, (t, dt) => drawRef.current(t, dt), 1)

  return (
    <canvas
      ref={canvasRef}
      aria-hidden
      data-snowfall=""
      style={{
        position: "absolute",
        inset: 0,
        width: "100%",
        height: "100%",
        pointerEvents: "none",
        zIndex: over ? 10 : -1,
      }}
    />
  )
}

/**
 * Snow photographed at night with a long lens: three depth planes (sharp far flakes, small
 * middle flakes, soft out-of-focus near discs) lit from the upper left. The hand is warm: flakes
 * near it slow, shrink to a drop and vanish; the hole closes when it leaves. Never takes clicks.
 */
export function Snowfall({
  active = true,
  preset = "steady",
  temperament,
  density: densityProp,
  speed,
  drift: driftProp,
  layer = "under",
  shelter = [],
  colors,
  shape = "disc",
  seed = 11,
  className,
  style,
  children,
}: SnowfallProps) {
  const rootRef = useRef<HTMLDivElement>(null)
  const base = PRESETS[preset]
  const fx = resolveFx(PRESETS, preset, temperament, { colors, speed })
  const hasChildren = children !== undefined && children !== null && children !== false
  return (
    <div
      ref={rootRef}
      className={className}
      style={{
        position: hasChildren ? "relative" : "absolute",
        ...(hasChildren ? {} : { inset: 0, pointerEvents: "none" as const }),
        isolation: "isolate",
        ...style,
      }}
    >
      {active ? (
        <SnowCanvas
          rootRef={rootRef}
          hostIsRoot={hasChildren}
          fx={fx}
          density={Math.min(40, Math.max(0, densityProp ?? base.density))}
          near={base.near}
          size={base.size}
          fall={base.fall}
          drift={driftProp ?? base.drift}
          over={layer === "over"}
          shelter={shelter}
          hex={shape === "hexagon"}
          seed={seed}
        />
      ) : null}
      {children}
    </div>
  )
}

export default Snowfall
