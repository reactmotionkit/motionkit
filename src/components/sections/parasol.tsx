"use client"

import {
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type Ref,
} from "react"

import { StatusBadge } from "@/components/ui/status-badge"
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion"
import { colorToOklab, colorToRgb, oklabToRgb, rgbToHex, type Oklab } from "@/lib/fx-color"
import { useActive, useEffectPointer, useFrame, type EffectPath } from "@/lib/fx-runtime"
import type { Temperament } from "@/lib/motion"
import { useMotionKit } from "@/lib/motion-kit"
import { cn } from "@/lib/utils"

/**
 * Parasol: a hero seen from straight above at two in the afternoon. Warm paving, one large café
 * parasol cropped by the edge, and its shadow: the same canopy, offset toward the copy. The
 * shadow's rim is the copy's boundary (it passes through the primary action, measured from the
 * DOM), so the headline starts in sun and ends in shade. The hand holds the pole: the canopy tilts
 * toward the pointer on a heavy spring and the shadow follows on a slower one; the gap between
 * the two is the depth. All text is one ink; sun and shade paving are clamped to keep AA with it.
 */
export type ParasolVariant = "striped" | "plain" | "scalloped"

export interface ParasolLink {
  label: string
  href: string
}

export interface ParasolColors {
  /** Main canvas of the canopy (and the primary action). */
  canopy?: string
  /** Second canvas of the striped gores. */
  stripe?: string
  /** Paving in the sun. Its lightness is raised to keep AA with `ink`. */
  paving?: string
  /** Tint of the shadow, mixed into the paving and clamped to keep AA with `ink`. */
  shade?: string
  /** The pole's tip: the one accent dot. */
  pole?: string
  /** Every text and line. */
  ink?: string
}

/** Every text of the section. Missing keys fall back to `PARASOL_DEFAULT_CONTENT`. */
export interface ParasolContent {
  brand: string
  brandHref: string
  /** Up to three links beside the brand. */
  nav: ParasolLink[]
  /** Accessible name of the navigation. */
  navLabel: string
  /** Live badge before the eyebrow, e.g. "Open now". Empty hides it. */
  status?: string
  /** Small mono line above the headline. */
  eyebrow?: string
  /** The `h1`: `lead`, then `emphasis` in italic, then `tail`. */
  headline: { lead: string; emphasis?: string; tail?: string }
  lede?: string
  /** The one primary action: it stands on the shadow's rim. */
  action: ParasolLink
  /** A quiet text link beside it. */
  link?: ParasolLink
  /** Small line under the actions. */
  reassurance?: string
}

export const PARASOL_DEFAULT_CONTENT: ParasolContent = {
  brand: "Kiosco Azahar",
  brandHref: "/",
  nav: [
    { label: "Board", href: "#board" },
    { label: "Visit", href: "#visit" },
    { label: "Since 1964", href: "#story" },
  ],
  navLabel: "Main",
  status: "Open now",
  eyebrow: "Plaza del Patriarca, Valencia",
  headline: { lead: "Shade, and something", emphasis: "cold", tail: "." },
  lede: "Horchata pressed from Alboraya tiger nuts every morning at six, and fartons still warm at eight.",
  action: { label: "See today's board", href: "#board" },
  link: { label: "Find the kiosk", href: "#visit" },
  reassurance: "Open 8 to 21, closed when it rains.",
}

export interface ParasolProps {
  /** striped: two-colour gores / plain: one canvas with seam lines / scalloped: a scalloped valance. */
  variant?: ParasolVariant
  /** Texts and links; each key replaces the default copy. */
  content?: Partial<ParasolContent>
  /** Number of gores (ribs) of the canopy. */
  gores?: 8 | 12
  /** Side the parasol stands on; the copy takes the other one. */
  side?: "left" | "right"
  colors?: ParasolColors
  /** Headline and brand. */
  displayFont?: string
  bodyFont?: string
  /** Nav, eyebrow and small lines. */
  monoFont?: string
  /** Motion intensity: calm never overshoots, playful swings a little more. */
  temperament?: Temperament
  className?: string
  style?: CSSProperties
}

export const PARASOL_COLORS: Required<ParasolColors> = {
  canopy: "oklch(0.90 0.15 100)",
  stripe: "oklch(0.97 0.02 95)",
  paving: "oklch(0.84 0.07 45)",
  shade: "oklch(0.50 0.09 350)",
  pole: "oklch(0.62 0.21 30)",
  ink: "oklch(0.24 0.04 300)",
}

// Heavy pole in the hand: an underdamped spring that rights itself in about 2 s with one small
// overshoot; the shadow follows the canopy on a slower, better damped one. Damping per temperament
// (calm never overshoots). Angular frequencies in rad/s.
const CANOPY_W = 5.2
const SHADOW_W = 3.4
const DAMPING: Record<Temperament, [canopy: number, shadow: number]> = {
  calm: [0.95, 1],
  lively: [0.5, 0.75],
  playful: [0.38, 0.62],
}
// How far the tilt reads, at full tilt: canopy slide and flattening, shadow slide and flattening
// (radii), turn of both (degrees). The shadow slides further: that difference is the depth.
const CANOPY_SLIDE = 0.05
const CANOPY_FLAT = 0.04
const SHADOW_SLIDE = 0.15
const SHADOW_FLAT = 0.06
const TURN = 5
// Shadow offset, in radii: its rim passes where the headline's emphasis begins (so the last word
// sits in shade), within these bounds; past them it would stop reading as this canopy's shadow.
const OFFSET_MIN = 0.3
const OFFSET_MAX = 1.2
// Touch ghost: one slow tilt toward the copy every 9 s, lasting 3.6 s.
const GHOST_PERIOD = 9
const GHOST_SPAN = 3.6
// Lightness floors of the paving (sun, shade) before the AA check raises them further.
const SUN_FLOOR = 0.8
const SHADE_FLOOR = 0.62
const DESKTOP = 1024

type Geo = {
  w: number
  h: number
  /** Canopy centre and radius. */
  cx: number
  cy: number
  r: number
  /** Shadow centre at rest. */
  sx: number
  sy: number
  /** Where the copy sits from the canopy, unit vector (the ghost leans that way). */
  ux: number
  uy: number
}

type Spring = { x: number; y: number; vx: number; vy: number }

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
const hex = (lab: Oklab) => rgbToHex(oklabToRgb(lab))

function luminance(rgb: readonly number[]) {
  const lin = rgb.map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * (lin[0] ?? 0) + 0.7152 * (lin[1] ?? 0) + 0.0722 * (lin[2] ?? 0)
}

/** Raises a colour's lightness until dark `ink` on it passes 5.4:1 (AA with room for the grain). */
function clampForInk(lab: Oklab, floor: number, ink: string): Oklab {
  const inkLum = luminance(colorToRgb(ink))
  let L = Math.max(lab[0], floor)
  while (L < 0.99 && (luminance(oklabToRgb([L, lab[1], lab[2]])) + 0.05) / (inkLum + 0.05) < 5.4)
    L += 0.01
  return [L, lab[1], lab[2]]
}

function step(s: Spring, tx: number, ty: number, w: number, zeta: number, dt: number) {
  // semi-implicit damped spring, stable at 20 fps
  s.vx += (w * w * (tx - s.x) - 2 * zeta * w * s.vx) * dt
  s.vy += (w * w * (ty - s.y) - 2 * zeta * w * s.vy) * dt
  s.x += s.vx * dt
  s.y += s.vy * dt
}

/** Transform of a disc tilted along (x, y), |(x, y)| <= 1: slide, flatten on that axis, turn. */
function tilt(x: number, y: number, r: number, slide: number, flat: number) {
  const a = Math.min(1, Math.hypot(x, y))
  const deg = (Math.atan2(y, x) * 180) / Math.PI
  return `translate(${(x * slide * r).toFixed(2)}px,${(y * slide * r).toFixed(2)}px) rotate(${deg.toFixed(2)}deg) scale(${(1 - flat * a).toFixed(4)},1) rotate(${(-deg + TURN * x).toFixed(2)}deg)`
}

/** Corners of the canopy (unit radius), the first one straight up. */
function corners(n: number) {
  return Array.from({ length: n }, (_, k) => {
    const a = -Math.PI / 2 + (2 * Math.PI * k) / n
    return [Math.cos(a), Math.sin(a)] as const
  })
}

/** Hem between two rib tips: canvas sags in a little, a valance bulges out. */
function hem(n: number, k: number, scalloped: boolean) {
  const c = corners(n)
  const p = c[k % n] ?? [0, 0]
  const q = c[(k + 1) % n] ?? [0, 0]
  const pull = scalloped ? 1.2 : 0.965
  const mx = ((p[0] + q[0]) / 2) * pull
  const my = ((p[1] + q[1]) / 2) * pull
  return { p, q, ctrl: [mx, my] as const }
}

const f = (v: number) => v.toFixed(4)

function outline(n: number, scalloped: boolean) {
  let d = ""
  for (let k = 0; k < n; k++) {
    const { p, q, ctrl } = hem(n, k, scalloped)
    d += `${k === 0 ? `M${f(p[0])} ${f(p[1])}` : ""}Q${f(ctrl[0])} ${f(ctrl[1])} ${f(q[0])} ${f(q[1])}`
  }
  return `${d}Z`
}

function gore(n: number, k: number, scalloped: boolean) {
  const { p, q, ctrl } = hem(n, k, scalloped)
  return `M0 0L${f(p[0])} ${f(p[1])}Q${f(ctrl[0])} ${f(ctrl[1])} ${f(q[0])} ${f(q[1])}Z`
}

/** The canopy seen from above, unit radius, drawn in a -1.1..1.1 box. */
function Canopy({
  n,
  variant,
  fills,
  rib,
  pole,
  shadeId,
  gradRef,
  shadeRef,
}: {
  n: number
  variant: ParasolVariant
  fills: string[]
  rib: string
  pole?: string
  shadeId?: string
  gradRef?: Ref<SVGLinearGradientElement>
  shadeRef?: Ref<SVGPathElement>
}) {
  const scalloped = variant === "scalloped"
  const edge = outline(n, scalloped)
  return (
    <svg viewBox="-1.1 -1.1 2.2 2.2" className="block size-full overflow-visible" aria-hidden>
      {fills.map((fill, k) => (
        <path key={k} d={gore(n, k, scalloped)} fill={fill} />
      ))}
      {pole && (
        <>
          {shadeId && (
            <>
              <defs>
                <linearGradient ref={gradRef} id={shadeId} x1="0" y1="0.5" x2="1" y2="0.5">
                  <stop offset="0" stopColor="white" stopOpacity="0.28" />
                  <stop offset="0.5" stopColor="white" stopOpacity="0" />
                  <stop offset="0.5" stopColor="black" stopOpacity="0" />
                  <stop offset="1" stopColor="black" stopOpacity="0.3" />
                </linearGradient>
              </defs>
              <path ref={shadeRef} d={edge} fill={`url(#${shadeId})`} opacity={0} />
            </>
          )}
          {corners(n).map(([x, y], k) => (
            <line
              key={k}
              x1={0}
              y1={0}
              x2={x}
              y2={y}
              stroke={rib}
              strokeWidth={variant === "plain" ? 0.009 : 0.005}
              strokeLinecap="round"
            />
          ))}
          <path d={edge} fill="none" stroke={rib} strokeWidth={0.012} strokeLinejoin="round" />
          <circle r={0.1} fill={fills[0]} stroke={rib} strokeWidth={0.008} />
          <circle r={0.042} fill={pole} />
          <circle cx={0.012} cy={-0.014} r={0.014} fill="white" opacity={0.45} />
        </>
      )}
    </svg>
  )
}

/**
 * A hero for anyone: brand and three links, headline, one sentence, one primary action, one quiet
 * link and a reassurance line, beside a café parasol seen from above whose shadow falls on the copy.
 */
export function Parasol({
  variant = "striped",
  content: contentProp,
  gores = 8,
  side = "right",
  colors: colorsProp,
  displayFont = '"Instrument Serif", Georgia, serif',
  bodyFont = "ui-sans-serif, system-ui, sans-serif",
  monoFont = '"Geist Mono", ui-monospace, monospace',
  temperament,
  className,
  style,
}: ParasolProps) {
  const content = { ...PARASOL_DEFAULT_CONTENT, ...contentProp }
  const c = { ...PARASOL_COLORS, ...colorsProp }
  const m = useMotionKit(temperament)
  const reduced = usePrefersReducedMotion()
  const rootRef = useRef<HTMLElement>(null)
  const copyRef = useRef<HTMLDivElement>(null)
  const actionRef = useRef<HTMLAnchorElement>(null)
  const markRef = useRef<HTMLSpanElement>(null)
  const canopyRef = useRef<HTMLDivElement>(null)
  const shadowRef = useRef<HTMLDivElement>(null)
  const gradRef = useRef<SVGLinearGradientElement>(null)
  const shadeRef = useRef<SVGPathElement>(null)
  const [geo, setGeo] = useState<Geo | null>(null)
  const geoRef = useRef<Geo | null>(null)
  const shadeId = `parasol-shade-${variant}-${String(gores)}`

  // Paint: sun and shade paving clamped against the ink; gores lit from the side the sun is on.
  const paint = useMemo(() => {
    const paving = colorToOklab(c.paving)
    const tint = colorToOklab(c.shade)
    const sun = clampForInk(paving, SUN_FLOOR, c.ink)
    const mix: Oklab = [
      paving[0] * 0.45 + tint[0] * 0.55,
      paving[1] * 0.45 + tint[1] * 0.55,
      paving[2] * 0.45 + tint[2] * 0.55,
    ]
    const shade = clampForInk(mix, SHADE_FLOOR, c.ink)
    const canopy = colorToOklab(c.canopy)
    const stripe = colorToOklab(c.stripe)
    return {
      sun: hex(sun),
      shade: hex(shade),
      canopy,
      stripe,
      rib: hex([canopy[0] - 0.2, canopy[1] * 0.8, canopy[2] * 0.8]),
    }
  }, [c.paving, c.shade, c.ink, c.canopy, c.stripe])

  // Sun from the side opposite the shadow (upper right by default): gores facing it are lighter.
  const sunAngle = geo ? Math.atan2(-geo.uy, -geo.ux) : -Math.PI / 4
  const fills = useMemo(() => {
    const out: string[] = []
    for (let k = 0; k < gores; k++) {
      const base = variant === "striped" && k % 2 === 1 ? paint.stripe : paint.canopy
      const mid = -Math.PI / 2 + (2 * Math.PI * (k + 0.5)) / gores
      const lift = 0.035 * Math.cos(mid - sunAngle)
      out.push(hex([clamp(base[0] + lift, 0, 1), base[1], base[2]]))
    }
    return out
  }, [gores, variant, paint, sunAngle])
  const iconFills = useMemo(
    () =>
      Array.from({ length: 8 }, (_, k) =>
        hex(variant === "striped" && k % 2 === 1 ? paint.stripe : paint.canopy),
      ),
    [variant, paint],
  )
  const shadowFills = useMemo(
    () => Array.from({ length: gores }, () => paint.shade),
    [gores, paint.shade],
  )

  const measure = useCallback(() => {
    const root = rootRef.current
    const copy = copyRef.current
    const action = actionRef.current
    if (!root || !copy || !action) return
    const box = root.getBoundingClientRect()
    const w = box.width || 1280
    const h = box.height || 760
    const right = side === "right"
    const desktop = w >= DESKTOP
    let r: number
    let cx: number
    let cy: number
    if (desktop) {
      r = 0.4 * h
      const cb = copy.getBoundingClientRect()
      const gap = 0.12 * r
      cx = right
        ? Math.max(0.68 * w, cb.right - box.left + r + gap)
        : Math.min(0.32 * w, cb.left - box.left - r - gap)
      cy = 0.5 * h
    } else {
      r = Math.min(0.56 * w, 300)
      cx = right ? 0.66 * w : 0.34 * w
      cy = 0.3 * r
    }
    // The rim's mark: where the headline's last words begin, else the action's centre.
    const mark = markRef.current?.getBoundingClientRect()
    const ab = mark?.width ? mark : action.getBoundingClientRect()
    const atStart = Boolean(mark?.width) && right
    const bx = ab.width
      ? ab.left - box.left + (atStart ? 0 : mark?.width ? ab.width : ab.width / 2)
      : (right ? 0.15 : 0.85) * w
    const by = ab.height ? ab.top - box.top + ab.height / 2 : 0.5 * h
    const dist = Math.hypot(bx - cx, by - cy) || 1
    const ux = (bx - cx) / dist
    const uy = (by - cy) / dist
    const d = clamp(dist - r, OFFSET_MIN * r, OFFSET_MAX * r)
    const next = { w, h, cx, cy, r, sx: cx + ux * d, sy: cy + uy * d, ux, uy }
    geoRef.current = next
    setGeo((g) =>
      g &&
      Math.abs(g.w - w) < 0.5 &&
      Math.abs(g.h - h) < 0.5 &&
      Math.abs(g.sx - next.sx) < 0.5 &&
      Math.abs(g.sy - next.sy) < 0.5
        ? g
        : next,
    )
  }, [side])

  useLayoutEffect(() => {
    measure()
    const root = rootRef.current
    if (!root || typeof ResizeObserver === "undefined") return
    const ro = new ResizeObserver(measure)
    ro.observe(root)
    if (copyRef.current) ro.observe(copyRef.current)
    // web fonts change the copy's height, and with it where the action stands
    void document.fonts?.ready.then(measure)
    return () => {
      ro.disconnect()
    }
  }, [measure])

  // Touch ghost: rests on the pole, leans toward the copy once every 9 s, then rights itself.
  const ghost = useCallback<EffectPath>((s) => {
    const g = geoRef.current
    if (!g) return [0.5, 0.5]
    const t = (s % GHOST_PERIOD) / GHOST_SPAN
    const k = t < 1 ? Math.sin(Math.PI * t) ** 2 : 0
    const reach = 0.9 * g.r * k
    return [(g.cx + g.ux * reach) / g.w, (g.cy + g.uy * reach) / g.h]
  }, [])
  const pointer = useEffectPointer(rootRef, { path: ghost, speed: m.timeScale })
  const active = useActive(rootRef)
  const springs = useRef({
    canopy: { x: 0, y: 0, vx: 0, vy: 0 },
    shadow: { x: 0, y: 0, vx: 0, vy: 0 },
  })
  const [zc, zs] = DAMPING[m.temperament]

  useFrame(active && !reduced, (_t, rawDt) => {
    const g = geoRef.current
    if (!g) return
    const dt = rawDt * m.timeScale
    const p = pointer.current
    let tx = 0
    let ty = 0
    if (p.inside) {
      const vx = (p.x * g.w - g.cx) / g.r
      const vy = (p.y * g.h - g.cy) / g.r
      const len = Math.hypot(vx, vy)
      const a = Math.min(1, len / 1.4)
      if (len > 1e-3) {
        tx = (vx / len) * a
        ty = (vy / len) * a
      }
    }
    const { canopy, shadow } = springs.current
    step(canopy, tx, ty, CANOPY_W, zc, dt)
    step(shadow, canopy.x, canopy.y, SHADOW_W, zs, dt)
    if (canopyRef.current)
      canopyRef.current.style.transform = tilt(canopy.x, canopy.y, g.r, CANOPY_SLIDE, CANOPY_FLAT)
    if (shadowRef.current)
      shadowRef.current.style.transform = tilt(shadow.x, shadow.y, g.r, SHADOW_SLIDE, SHADOW_FLAT)
    const a = Math.min(1, Math.hypot(canopy.x, canopy.y))
    gradRef.current?.setAttribute(
      "gradientTransform",
      `rotate(${((Math.atan2(canopy.y, canopy.x) * 180) / Math.PI).toFixed(2)} 0.5 0.5)`,
    )
    shadeRef.current?.setAttribute("opacity", a.toFixed(3))
  })

  const disc = (g: Geo, x: number, y: number): CSSProperties => ({
    left: x - 1.1 * g.r,
    top: y - 1.1 * g.r,
    width: 2.2 * g.r,
    height: 2.2 * g.r,
  })
  const right = side === "right"
  const ink = c.ink
  const vars = {
    "--ps-ink": ink,
    "--ps-sun": paint.sun,
    "--ps-shade": paint.shade,
    "--ps-canopy": c.canopy,
    "--success": ink,
    color: ink,
    backgroundColor: paint.sun,
    fontFamily: bodyFont,
    ...style,
  } as CSSProperties

  // Paving: slab joints and a fine grain, multiplied over sun and shade alike.
  const grain =
    "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 0.25 0 0 0 0 0.15 0 0 0 0 0.2 0 0 0 0.16 0'/%3E%3C/filter%3E%3Crect width='160' height='160' filter='url(%23n)'/%3E%3C/svg%3E\")"
  const joints =
    "repeating-linear-gradient(0deg, rgb(0 0 0 / 0.045) 0 1px, transparent 1px 136px), repeating-linear-gradient(90deg, rgb(0 0 0 / 0.045) 0 1px, transparent 1px 136px)"

  const { headline } = content
  return (
    <section
      ref={rootRef}
      data-slot="parasol"
      data-variant={variant}
      className={cn(
        "@container [container-type:inline-size] relative isolate w-full overflow-hidden",
        className,
      )}
      style={vars}
    >
      {/* Art: shadow on the paving, texture, then the canopy above everything but the copy. */}
      <div aria-hidden className="pointer-events-none absolute inset-0">
        {geo && (
          <div
            ref={shadowRef}
            className="absolute will-change-transform"
            style={{ ...disc(geo, geo.sx, geo.sy), transform: tilt(0, 0, geo.r, 0, 0) }}
          >
            <Canopy n={gores} variant={variant} fills={shadowFills} rib={paint.shade} />
          </div>
        )}
        <div
          className="absolute inset-0 mix-blend-multiply"
          style={{ backgroundImage: `${grain}, ${joints}`, backgroundPosition: "0 0, 24px 40px" }}
        />
        {geo && (
          <div
            ref={canopyRef}
            className="absolute z-10 will-change-transform"
            style={{
              ...disc(geo, geo.cx, geo.cy),
              filter: `drop-shadow(0 0 ${(0.012 * geo.r).toFixed(1)}px color-mix(in oklab, ${paint.shade} 60%, transparent))`,
            }}
          >
            <Canopy
              n={gores}
              variant={variant}
              fills={fills}
              rib={paint.rib}
              pole={c.pole}
              shadeId={shadeId}
              gradRef={gradRef}
              shadeRef={shadeRef}
            />
          </div>
        )}
      </div>

      <div
        className={cn(
          "relative z-20 flex min-h-[640px] flex-col px-5 pt-5 pb-14",
          "@5xl:h-[clamp(640px,88svh,860px)] @5xl:px-[clamp(32px,5cqw,72px)] @5xl:pt-8 @5xl:pb-10",
          !right && "@5xl:items-end",
        )}
      >
        <nav
          aria-label={content.navLabel}
          className="flex w-fit max-w-full flex-wrap items-center rounded-full border border-(--ps-ink)/15 bg-(--ps-sun) py-0.5 pr-1 pl-3.5 @md:gap-x-1 @md:pr-1.5 @md:pl-4"
        >
          <a
            href={content.brandHref}
            className="mr-1 flex min-h-11 items-center text-lg leading-none whitespace-nowrap outline-none focus-visible:underline @md:mr-2 @md:text-xl"
            style={{ fontFamily: displayFont }}
          >
            {content.brand}
          </a>
          {content.nav.slice(0, 3).map((l) => (
            <a
              key={l.href + l.label}
              href={l.href}
              className="flex min-h-11 items-center rounded-full px-2 text-[10.5px] tracking-[0.06em] whitespace-nowrap uppercase underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-(--ps-ink)/40 @md:px-2.5 @md:text-[11px] @md:tracking-[0.08em]"
              style={{ fontFamily: monoFont }}
            >
              {l.label}
            </a>
          ))}
        </nav>

        {/* Mobile: room for the canopy, which hangs from the top edge. */}
        <div aria-hidden className="h-[calc(min(56cqw,300px)*1.3_-_36px)] shrink-0 @5xl:hidden" />

        <div
          ref={copyRef}
          className="flex max-w-xl flex-1 flex-col justify-center pt-6 @5xl:w-5/12 @5xl:max-w-none @5xl:pt-0"
        >
          {(content.status || content.eyebrow) && (
            <div
              className="mb-5 flex flex-wrap items-center gap-x-3 gap-y-2 text-[11px] tracking-[0.08em] uppercase"
              style={{ fontFamily: monoFont }}
            >
              {content.status && (
                <StatusBadge
                  tone="live"
                  size="sm"
                  temperament={temperament}
                  className="text-(--ps-ink) normal-case"
                >
                  {content.status}
                </StatusBadge>
              )}
              {content.eyebrow && <span>{content.eyebrow}</span>}
            </div>
          )}
          <h1
            className="text-[clamp(44px,12cqw,60px)] leading-[0.98] font-normal tracking-[-0.015em] text-balance @5xl:text-[clamp(56px,5.6cqw,92px)]"
            style={{ fontFamily: displayFont }}
          >
            {headline.lead}
            {headline.emphasis && (
              <>
                {" "}
                <em ref={markRef} className="italic">
                  {headline.emphasis}
                </em>
              </>
            )}
            {headline.tail}
          </h1>
          {content.lede && (
            <p className="mt-5 max-w-[34ch] text-base leading-relaxed @5xl:text-lg">
              {content.lede}
            </p>
          )}
          <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-4">
            <a
              ref={actionRef}
              href={content.action.href}
              className={cn(
                "group/ps inline-flex min-h-12 items-center gap-2.5 rounded-full border-[1.5px] border-(--ps-ink) bg-(--ps-canopy) py-2 pr-6 pl-2.5 text-[15px] font-semibold outline-none",
                "shadow-[-4px_4px_0_0_var(--ps-ink)] focus-visible:ring-[3px] focus-visible:ring-(--ps-ink)/40",
                // press feedback: the piece lowers onto its own hard shadow
                "motion-safe:transition-[translate,box-shadow] motion-safe:duration-150 motion-safe:hover:translate-x-px motion-safe:hover:-translate-y-px motion-safe:hover:shadow-[-6px_6px_0_0_var(--ps-ink)] motion-safe:active:-translate-x-[3px] motion-safe:active:translate-y-[3px] motion-safe:active:shadow-[-1px_1px_0_0_var(--ps-ink)]",
              )}
            >
              <span
                aria-hidden
                className="size-7 shrink-0 transition-transform duration-300 motion-safe:group-hover/ps:rotate-[22.5deg]"
              >
                <Canopy n={8} variant={variant} fills={iconFills} rib={paint.rib} pole={c.pole} />
              </span>
              {content.action.label}
            </a>
            {content.link && (
              <a
                href={content.link.href}
                className="inline-flex min-h-11 items-center gap-1.5 text-[15px] underline decoration-(--ps-ink)/35 decoration-1 underline-offset-[5px] outline-none hover:decoration-(--ps-ink) focus-visible:ring-2 focus-visible:ring-(--ps-ink)/40"
              >
                {content.link.label}
                <span aria-hidden>→</span>
              </a>
            )}
          </div>
          {content.reassurance && (
            <p className="mt-5 text-xs tracking-[0.02em]" style={{ fontFamily: monoFont }}>
              {content.reassurance}
            </p>
          )}
        </div>
      </div>
    </section>
  )
}
