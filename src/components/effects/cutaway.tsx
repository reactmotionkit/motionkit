"use client"

import { useEffect, useMemo, useRef, type CSSProperties, type ReactNode } from "react"
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion"
import { useActive, useEffectPointer, useFrame, cappedDpr, type EffectPath } from "@/lib/fx-runtime"
import { grainOver, paintDunes, paintPaper, parseOklch } from "@/components/effects/cutaway-paint"
import { resolveFx, type FxPreset } from "@/lib/fx-preset"
import { type Temperament } from "@/lib/motion"

const PRESETS: Record<NonNullable<CutawayProps["preset"]>, FxPreset> = {
  dusk: {
    colors: [
      "oklch(0.95 0.03 85)",
      "oklch(0.20 0.04 50)",
      "oklch(0.80 0.14 55)",
      "oklch(0.55 0.16 20)",
      "oklch(0.30 0.10 290)",
      "oklch(0.90 0.16 80)",
      "oklch(0.72 0.17 52)",
    ],
    intensity: 1,
  },
  atlantic: {
    colors: [
      "oklch(0.96 0.015 230)",
      "oklch(0.22 0.05 255)",
      "oklch(0.78 0.10 220)",
      "oklch(0.52 0.12 240)",
      "oklch(0.28 0.09 270)",
      "oklch(0.90 0.11 190)",
      "oklch(0.66 0.14 235)",
    ],
    intensity: 0.7,
  },
  mono: {
    colors: [
      "oklch(0.95 0.005 90)",
      "oklch(0.18 0.005 90)",
      "oklch(0.75 0.01 90)",
      "oklch(0.48 0.01 90)",
      "oklch(0.28 0.01 90)",
      "oklch(0.92 0.01 90)",
      "oklch(0.60 0.01 90)",
    ],
    intensity: 0.85,
  },
}

/** paper, ink, apricot (sky), rose (lit dunes), indigo (dune shadows), hot rim (crest light), edge. */
export const CUTAWAY_COLORS = [
  "oklch(0.95 0.03 85)",
  "oklch(0.20 0.04 50)",
  "oklch(0.80 0.14 55)",
  "oklch(0.55 0.16 20)",
  "oklch(0.30 0.10 290)",
  "oklch(0.90 0.16 80)",
  "oklch(0.72 0.17 52)",
]

export interface CutawayProps {
  /** Playback speed: 1 is as designed. Wins over the temperament. */
  speed?: number
  /** Motion character: scales speed and strength of the effect. Wins over `MotionKitProvider`. */
  temperament?: Temperament
  /** Named combination of colors and intensity. */
  preset?: "dusk" | "atlantic" | "mono"
  /** Seven CSS colors: paper, ink, sky, lit sand, shadow, rim light, cut edge. */
  colors?: string[]
  /** Changes the dune silhouettes and the grain. */
  seed?: number
  /** 0..1, how far the cut travels and how much it stretches. */
  intensity?: number
  /** Picture shown through the cut (cover crop). Painted dunes show while it loads or on error. */
  image?: string
  /** Focal point of `image` (0..1, 0..1) kept in view by the cover crop. */
  focus?: [number, number]
  className?: string
  style?: CSSProperties
  /**
   * Page content. Rendered twice (ink on paper, cream on the picture), so it must not depend
   * on ids. Use `currentColor` and `var(--cutaway-surface)` for colours.
   */
  children?: ReactNode
}

type Pt = [number, number, number] // x, y, tension (0 sharp corner .. 1 smooth)

// Four keyframes, 12 anchors each, clockwise from the top, in units of the shape scale.
const ARCH: Pt[] = [
  [0, -1.04, 1],
  [0.46, -0.94, 1],
  [0.76, -0.62, 1],
  [0.84, -0.12, 0.9],
  [0.85, 0.42, 0.7],
  [0.83, 0.96, 0.1],
  [0, 1.0, 0.5],
  [-0.83, 0.96, 0.1],
  [-0.85, 0.42, 0.7],
  [-0.84, -0.12, 0.9],
  [-0.76, -0.62, 1],
  [-0.46, -0.94, 1],
].map(([x, y, t]) => [x! - 0.13 * y!, y!, t!])
const LOZENGE: Pt[] = [
  [0, -0.64, 0.45],
  [0.4, -0.45, 0.9],
  [0.78, -0.22, 0.9],
  [1.12, 0, 0.4],
  [0.78, 0.22, 0.9],
  [0.4, 0.45, 0.9],
  [0, 0.64, 0.45],
  [-0.4, 0.45, 0.9],
  [-0.78, 0.22, 0.9],
  [-1.12, 0, 0.4],
  [-0.78, -0.22, 0.9],
  [-0.4, -0.45, 0.9],
].map(([x, y, t]) => [x! * 1.04, y! * 1.22, t! < 0.5 ? 0.12 : 0.75])
// tall torn slab: hard corners, a ripped top edge, a step in the right side
const SLAB: Pt[] = [
  [-0.04, -1.06, 0],
  [0.28, -0.92, 0],
  [0.5, -1.12, 0],
  [0.7, -0.72, 0.05],
  [0.6, -0.08, 0],
  [0.74, 0.56, 0],
  [0.66, 1.06, 0.05],
  [0.12, 0.98, 0],
  [-0.62, 1.1, 0],
  [-0.56, 0.36, 0],
  [-0.72, -0.28, 0.05],
  [-0.58, -0.98, 0],
]
const ROUND: Pt[] = Array.from({ length: 12 }, (_, k) => {
  const a = -Math.PI / 2 + (k * Math.PI) / 6
  const r = 0.98 * (1 + 0.04 * Math.sin(k * 2.7 + 1))
  return [r * Math.cos(a), r * Math.sin(a), 1] as Pt
})
const KEYS = [ARCH, SLAB, ROUND, LOZENGE]

const SEG = 5 // seconds per keyframe segment
const MORPH = 1.8 // of which changing shape: a decisive change, then a long hold
// in-out back: a small wind-up and overshoot so each change of shape reads as deliberate
const BACK = 0.9 * 1.525
const ease = (t: number) =>
  t < 0.5
    ? ((2 * t) ** 2 * ((BACK + 1) * 2 * t - BACK)) / 2
    : ((2 * t - 2) ** 2 * ((BACK + 1) * (t * 2 - 2) + BACK) + 2) / 2

/** Interpolated keyframe and travel parameter at time t. */
function timeline(t: number) {
  const c = ((t % (SEG * 4)) + SEG * 4) % (SEG * 4)
  const seg = Math.floor(c / SEG)
  const local = c - seg * SEG
  const hold = SEG - MORPH
  const p = local < hold ? 0 : ease((local - hold) / MORPH)
  // travel keeps drifting through the hold and slows into each stop
  const q = 0.5 - 0.5 * Math.cos((Math.PI * local) / SEG)
  return { from: seg, to: (seg + 1) % 4, p, travel: (seg + q) / 4 }
}

function shapeAt(from: number, to: number, p: number): Pt[] {
  const a = KEYS[from]!
  const b = KEYS[to]!
  return a.map((pa, i) => {
    const pb = b[i]!
    return [
      pa[0] + (pb[0] - pa[0]) * p,
      pa[1] + (pb[1] - pa[1]) * p,
      Math.max(0, pa[2] + (pb[2] - pa[2]) * p),
    ]
  })
}

interface Xf {
  cx: number
  cy: number
  scale: number
  rot: number
  dirX: number
  dirY: number
  stretch: number
}

/** Closed cubic Bézier through the anchors (Catmull-Rom handles scaled by tension). */
function toPath(shape: Pt[], xf: Xf, dx = 0, dy = 0): string {
  const cos = Math.cos(xf.rot)
  const sin = Math.sin(xf.rot)
  const k = xf.stretch
  const kp = 1 / Math.sqrt(k)
  const n = shape.length
  const pts = shape.map(([x0, y0]) => {
    let x = (x0 * cos - y0 * sin) * xf.scale
    let y = (x0 * sin + y0 * cos) * xf.scale
    const along = x * xf.dirX + y * xf.dirY
    const across = -x * xf.dirY + y * xf.dirX
    x = along * k * xf.dirX - across * kp * xf.dirY
    y = along * k * xf.dirY + across * kp * xf.dirX
    return [x + xf.cx + dx, y + xf.cy + dy] as const
  })
  const f = (v: number) => v.toFixed(1)
  let d = `M${f(pts[0]![0])} ${f(pts[0]![1])}`
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n]!
    const p1 = pts[i]!
    const p2 = pts[(i + 1) % n]!
    const p3 = pts[(i + 2) % n]!
    const t1 = shape[i]![2] / 6
    const t2 = shape[(i + 1) % n]![2] / 6
    d += `C${f(p1[0] + (p2[0] - p0[0]) * t1)} ${f(p1[1] + (p2[1] - p0[1]) * t1)} ${f(
      p2[0] - (p3[0] - p1[0]) * t2,
    )} ${f(p2[1] - (p3[1] - p1[1]) * t2)} ${f(p2[0])} ${f(p2[1])}`
  }
  return d + "Z"
}

const isTall = (w: number, h: number) => h > w * 1.2

// The review-video gesture, narrowed so the ghost hand keeps the cut away from the page edges.
const CUT_PATH: EffectPath = (s) => [
  0.5 + 0.18 * Math.sin(1.3 * s),
  0.5 + 0.2 * Math.sin(2.1 * s + 0.6),
]

/** Figure-eight travel; its four stops (one per keyframe) sit at the corners of the eight. */
function eight(p: number, w: number, h: number, amt: number) {
  const a = Math.PI * 2 * p - Math.PI / 4
  // portrait: centred and taller, so the cut stays inside the narrow page
  if (isTall(w, h))
    return { x: w * (0.5 + 0.06 * amt * Math.sin(a)), y: h * (0.52 + 0.12 * amt * Math.sin(2 * a)) }
  return {
    x: w * (0.42 + 0.22 * amt * Math.sin(a)),
    y: h * (0.5 + 0.1 * amt * Math.sin(2 * a)),
  }
}

/** Parallax margin: the picture is painted this much larger on every side. */
const PAR = 0.16

const shapeScale = (w: number, h: number) => Math.min(0.34 * h, 0.4 * w)

export function Cutaway({
  colors: colorsProp,
  seed = 7,
  intensity: intensityProp,
  image,
  focus = [0.62, 0.45],
  className,
  style,
  children,
  temperament,
  preset = "dusk",
  speed: speedProp,
}: CutawayProps) {
  const fx = resolveFx(PRESETS, preset, temperament, { colors: colorsProp, speed: speedProp })
  const colors = fx.colors
  const intensity = intensityProp ?? 1 * fx.intensity
  const rootRef = useRef<HTMLDivElement>(null)
  const paperRef = useRef<HTMLCanvasElement>(null)
  const picRef = useRef<HTMLCanvasElement>(null)
  const cutRef = useRef<HTMLDivElement>(null)
  const edgeRef = useRef<HTMLDivElement>(null)
  const shadeRef = useRef<HTMLDivElement>(null)
  const innerRef = useRef<HTMLDivElement>(null)
  const reduced = usePrefersReducedMotion()
  const active = useActive(rootRef)
  const pointer = useEffectPointer(rootRef, { path: CUT_PATH, speed: fx.speed })
  const amt = Math.min(1, Math.max(0, intensity))

  const pal = useMemo(() => {
    const c = (i: number) => colors[i] ?? CUTAWAY_COLORS[i]!
    return {
      paper: c(0),
      ink: c(1),
      apricot: c(2),
      rose: c(3),
      indigo: c(4),
      rim: c(5),
      edge: c(6),
    }
  }, [colors])

  // motion state, mutated per frame (no React renders)
  const st = useRef({
    w: 0,
    h: 0,
    cx: 0,
    cy: 0,
    vx: 0,
    vy: 0,
    stretch: 1,
    rot: 0,
    px: 0.5,
    py: 0.5,
    pin: 0,
    pinT: 0,
    init: false,
  })

  const draw = (t: number, dt: number, still: boolean) => {
    const s = st.current
    const cut = cutRef.current
    const edge = edgeRef.current
    const shade = shadeRef.current
    const inner = innerRef.current
    const pic = picRef.current
    if (!cut || !edge || !shade || !inner || !pic || s.w === 0) return
    const tl = still ? { from: 0, to: 1, p: 0, travel: 0 } : timeline(t)
    const home = eight(tl.travel, s.w, s.h, amt)
    if (still || !s.init) {
      s.cx = home.x
      s.cy = home.y
      s.init = true
    }
    let stretch = 1
    let dirX = 1
    let dirY = 0
    let rot = 0
    if (!still) {
      s.px = pointer.current.x
      s.py = pointer.current.y
      s.pinT = pointer.current.inside ? (pointer.current.source === "mouse" ? 1 : 0.7) : 0
      const f = dt * 60
      s.pin += (s.pinT - s.pin) * (1 - 0.94 ** f)
      let tx = home.x + (s.px * s.w - home.x) * s.pin
      // portrait: the cut is about 70% of the page wide, keep it from leaving the page
      if (isTall(s.w, s.h)) tx = Math.max(0.4 * s.w, Math.min(0.6 * s.w, tx))
      const ty = home.y + (s.py * s.h - home.y) * s.pin
      const ox = s.cx
      const oy = s.cy
      const k = 1 - (1 - 0.04) ** f
      s.cx += (tx - s.cx) * k
      s.cy += (ty - s.cy) * k
      const ivx = dt > 0 ? (s.cx - ox) / dt : 0
      const ivy = dt > 0 ? (s.cy - oy) / dt : 0
      const kv = 1 - (1 - 0.08) ** f
      s.vx += (ivx - s.vx) * kv
      s.vy += (ivy - s.vy) * kv
      const speed = Math.hypot(s.vx, s.vy)
      const ref = Math.max(240, 0.22 * s.w)
      // up to 1 : 1.22 (bolder than the concept's 1.15: the owner wants the mask pushed)
      const target = 1 + 0.22 * amt * Math.min(1, speed / ref)
      s.stretch += (target - s.stretch) * kv
      stretch = s.stretch
      if (speed > 1) {
        dirX = s.vx / speed
        dirY = s.vy / speed
      }
      const rt =
        ((6 * Math.PI) / 180) *
        amt *
        Math.max(-1, Math.min(1, 0.55 * Math.sin((t * Math.PI * 2) / 13) + (0.6 * s.vx) / ref))
      s.rot += (rt - s.rot) * kv
      rot = s.rot
    }
    const shape = shapeAt(tl.from, tl.to, tl.p)
    const xf: Xf = {
      cx: s.cx,
      cy: s.cy,
      scale: shapeScale(s.w, s.h),
      rot,
      dirX,
      dirY,
      stretch,
    }
    cut.style.clipPath = `path("${toPath(shape, xf)}")`
    edge.style.clipPath = `path("${toPath(shape, xf, 2, -0.5)}")`
    shade.style.clipPath = `path("${toPath(shape, xf, -2, 1.5)}")`
    // inner rim: the sliver of the cut not covered by itself shifted left/down = its lit edge
    const lw = Math.max(2.5, s.w / 480)
    inner.style.clipPath = `path(evenodd, "M-40 -40H${s.w + 40}V${s.h + 40}H-40Z${toPath(
      shape,
      xf,
      -lw,
      lw * 0.4,
    )}")`
    // parallax: the photo follows the cut part of the way, so the lit crests stay in the window
    const mx = PAR * s.w
    const my = PAR * s.h
    const dx = Math.max(-mx, Math.min(mx, (s.cx - 0.5 * s.w) * 0.62))
    const dy = Math.max(-my, Math.min(my, (s.cy - 0.46 * s.h) * 0.62))
    pic.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)`
  }

  const drawRef = useRef(draw)
  drawRef.current = draw

  // size, bitmaps, pointer
  useEffect(() => {
    const root = rootRef.current
    const paperCv = paperRef.current
    const picCv = picRef.current
    if (!root || !paperCv || !picCv) return
    let timer = 0
    let cancelled = false
    let img: HTMLImageElement | null = null
    const paint = () => {
      const w = root.clientWidth
      const h = root.clientHeight
      if (w === 0 || h === 0) return
      const s = st.current
      const resized = w !== s.w || h !== s.h
      s.w = w
      s.h = h
      if (!resized && paperCv.width > 0) return
      const dpr = cappedDpr(2)
      const paperLab = parseOklch(pal.paper)
      const rimLab = parseOklch(pal.rim)
      paintPaper(paperCv, w, h, dpr, paperLab, rimLab, seed)
      const pw = Math.round(w * (1 + 2 * PAR))
      const ph = Math.round(h * (1 + 2 * PAR))
      Object.assign(picCv.style, {
        left: `${-PAR * w}px`,
        top: `${-PAR * h}px`,
        width: `${pw}px`,
        height: `${ph}px`,
      })
      paintDunes(
        picCv,
        pw,
        ph,
        dpr,
        {
          apricot: parseOklch(pal.apricot),
          rose: parseOklch(pal.rose),
          indigo: parseOklch(pal.indigo),
          rim: rimLab,
        },
        seed,
      )
      if (img && img.complete && img.naturalWidth > 0) drawImage(img)
      drawRef.current(0, 0, true)
    }
    const drawImage = (im: HTMLImageElement) => {
      const ctx = picCv.getContext("2d")
      if (!ctx) return
      const W = picCv.width
      const H = picCv.height
      const k = Math.max(W / im.naturalWidth, H / im.naturalHeight)
      const iw = im.naturalWidth * k
      const ih = im.naturalHeight * k
      // cover crop that keeps the focal point at the same relative spot of the frame
      const ox = Math.min(0, Math.max(W - iw, W * 0.5 - iw * focus[0]))
      const oy = Math.min(0, Math.max(H - ih, H * 0.42 - ih * focus[1]))
      ctx.globalCompositeOperation = "source-over"
      ctx.drawImage(im, ox, oy, iw, ih)
      // legibility: a warm multiply, strongest over the bright sky where the cream type sits
      const g = ctx.createLinearGradient(0, 0, 0, H)
      const [, ta, tb] = parseOklch(pal.rose)
      const tc = Math.hypot(ta, tb)
      const th = (Math.atan2(tb, ta) * 180) / Math.PI
      const tint = (l: number, c: number, a: number) =>
        `oklch(${l} ${Math.min(c, tc)} ${th} / ${a})`
      g.addColorStop(0, tint(0.496, 0.108, 0.55))
      g.addColorStop(0.5, tint(0.562, 0.105, 0.35))
      g.addColorStop(1, tint(0.647, 0.088, 0.1))
      ctx.globalCompositeOperation = "multiply"
      ctx.fillStyle = g
      ctx.fillRect(0, 0, W, H)
      ctx.globalCompositeOperation = "source-over"
      grainOver(picCv, seed, 0.035)
    }
    paint()
    if (image) {
      img = new Image()
      img.crossOrigin = "anonymous"
      img.onload = () => {
        if (!cancelled && img) drawImage(img)
      }
      img.src = image
    }
    const ro = new ResizeObserver(() => {
      window.clearTimeout(timer)
      timer = window.setTimeout(paint, 120)
    })
    ro.observe(root)
    return () => {
      cancelled = true
      // new colors or seed must repaint the bitmaps even at the same size
      st.current.w = 0
      window.clearTimeout(timer)
      ro.disconnect()
      if (img) img.onload = null
    }
  }, [pal, seed, image, focus[0], focus[1]])

  // the reduced-motion still: keyframe 1 at its resting stop
  useEffect(() => {
    if (reduced) drawRef.current(0, 0, true)
  }, [reduced])

  // the picture layer repeats the children: drop ids there so they stay unique in the document
  useEffect(() => {
    cutRef.current?.querySelectorAll("[id]").forEach((el) => el.removeAttribute("id"))
  })

  useFrame(active && !reduced, (t, dt) => draw(t, dt, false), fx.speed)

  const fill: CSSProperties = { position: "absolute", inset: 0, width: "100%", height: "100%" }
  const vars = (text: string, surface: string) =>
    ({ color: text, "--cutaway-text": text, "--cutaway-surface": surface }) as CSSProperties

  return (
    <div
      ref={rootRef}
      className={className}
      style={{
        position: "relative",
        overflow: "hidden",
        isolation: "isolate",
        background: pal.paper,
        ...style,
      }}
    >
      <canvas ref={paperRef} aria-hidden style={fill} />
      <div style={{ position: "relative", height: "100%", ...vars(pal.ink, pal.paper) }}>
        {children}
      </div>
      <div
        ref={shadeRef}
        aria-hidden
        style={{ ...fill, background: pal.indigo, clipPath: "inset(50%)", pointerEvents: "none" }}
      />
      <div
        ref={edgeRef}
        aria-hidden
        style={{
          ...fill,
          background: pal.edge,
          clipPath: "inset(50%)",
          pointerEvents: "none",
        }}
      />
      <div
        ref={cutRef}
        aria-hidden
        inert
        style={{
          ...fill,
          clipPath: "inset(50%)",
          pointerEvents: "none",
          userSelect: "none",
          background: pal.apricot,
          willChange: "clip-path",
          textShadow: `0 1px 18px color-mix(in oklch, ${pal.indigo} 28%, transparent)`,
          ...vars(pal.paper, pal.ink),
        }}
      >
        <canvas
          ref={picRef}
          style={{ position: "absolute", left: 0, top: 0, willChange: "transform" }}
        />
        <div
          ref={innerRef}
          style={{ ...fill, background: pal.rim, clipPath: "inset(50%)", opacity: 0.95 }}
        />
        <div style={{ position: "relative", height: "100%" }}>{children}</div>
      </div>
    </div>
  )
}

export default Cutaway
