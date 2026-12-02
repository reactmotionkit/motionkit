"use client"

import { useCallback, useLayoutEffect, useMemo, useRef, type CSSProperties } from "react"

import { NumberTicker } from "@/components/ui/number-ticker"
import { ShimmerButton } from "@/components/ui/shimmer-button"
import { StatusBadge } from "@/components/ui/status-badge"
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion"
import { colorToOklab, colorToRgb, oklabToRgb, rgbToHex, type Oklab } from "@/lib/fx-color"
import { useActive, useEffectPointer, useFrame, type EffectPath } from "@/lib/fx-runtime"
import type { Temperament } from "@/lib/motion"
import { useMotionKit } from "@/lib/motion-kit"
import { cn } from "@/lib/utils"

/**
 * Blue Peter: the closing call to action as the signal flag a ship hoists when she is about to
 * sail. The section is the flag, flat and full width: the light rectangle is the copy panel, the
 * field around it is the margin (one fifth of the height, as on the real flag). The left edge is
 * the hoist, a canvas tape with a rope and two brass rings carrying the eyebrow sideways. The
 * pointer is the wind: its speed sets the strength, and soft folds travel from hoist to fly,
 * growing toward the free edge, dying over about 2 s once the hand stops. Folds are shading only
 * (lightness within +-0.04): nothing moves under the type. Any two-colour flag works.
 */
export type BluePeterVariant = "frame" | "halves" | "swallowtail"

export interface BluePeterLink {
  label: string
  href: string
}

export interface BluePeterColors {
  /** The flag's field, around the panel. Darkened if needed to keep AA with `panel` on it. */
  field?: string
  /** The panel, the hoist tape, and the text set on the field. Lightened to keep AA with `ink`. */
  panel?: string
  /** The hoist rope. */
  rope?: string
  /** The rings on the hoist. */
  brass?: string
  /** The primary action. Darkened if needed to keep AA with its `panel` label. */
  signal?: string
  /** Every text on the panel. */
  ink?: string
}

/** Every text of the section. Missing keys fall back to `BLUE_PETER_DEFAULT_CONTENT`. */
export interface BluePeterContent {
  /** Set sideways on the hoist tape (across the top on phones). */
  eyebrow?: string
  /** The `h2`: `lead`, then `emphasis` in italic, then `tail`. */
  headline: { lead: string; emphasis?: string; tail?: string }
  lede?: string
  /** The one primary action. Pass `onAction` to the section to make it a button instead. */
  action: BluePeterLink
  /** A quiet text link beside it. */
  link?: BluePeterLink
  /** Small line under the actions. */
  reassurance?: string
  /** Optional small count, e.g. 3 "berths left"; it counts down from `from` when seen. */
  count?: { value: number; from?: number; label: string }
}

export const BLUE_PETER_DEFAULT_CONTENT: BluePeterContent = {
  eyebrow: "Skonnert Idun · Svendborg → Bergen",
  headline: { lead: "We sail on the", emphasis: "fourteenth", tail: "." },
  lede: "Twelve berths, nine taken. No experience asked: you will stand watches, steer and haul.",
  action: { label: "Sign on as crew", href: "#sign-on" },
  link: { label: "Read the passage plan", href: "#passage" },
  reassurance: "€1,480, oilskins included. Deposit back in full until 1 May.",
  count: { value: 3, from: 12, label: "berths left" },
}

export const BLUE_PETER_COLORS: Required<BluePeterColors> = {
  field: "oklch(0.42 0.16 262)",
  panel: "oklch(0.96 0.02 95)",
  rope: "oklch(0.78 0.07 80)",
  brass: "oklch(0.76 0.12 85)",
  signal: "oklch(0.60 0.22 30)",
  ink: "oklch(0.22 0.05 265)",
}

export interface BluePeterProps {
  /** frame: field around a centre panel / halves: field and panel side by side, the seam is the
   * column divider / swallowtail: the frame with its fly edge cut in a V. */
  variant?: BluePeterVariant
  /** Texts and links; each key replaces the default copy. */
  content?: Partial<BluePeterContent>
  colors?: BluePeterColors
  /** Makes the primary action a `<button>` that runs this on click (instead of a link). */
  onAction?: () => void
  /** Headline. */
  displayFont?: string
  /** The headline's italic word (defaults to `displayFont`). */
  emphasisFont?: string
  bodyFont?: string
  /** Eyebrow, count and reassurance. */
  monoFont?: string
  /** Motion intensity: how hard a gust folds the cloth. */
  temperament?: Temperament
  className?: string
  style?: CSSProperties
}

// Wind. Pointer speed (section widths per second) at which the wind is full; attack rate (1/s);
// decay time constant (s): 0.5 s leaves under 2% of a gust after 2 s. Folds travel at a base
// rate plus a share of the wind (cycles per second). Gain per temperament on the fold depth.
const FULL_WIND = 1.6
const ATTACK = 5
const DECAY = 0.5
const TRAVEL = [0.45, 0.9] as const
const GAIN: Record<Temperament, number> = { calm: 0.7, lively: 1, playful: 1.25 }
// Shading budget: alpha of white (lit side) and black (shaded side) at full fold, about +-0.06
// lightness on the default flag (the rest folds use about half). The AA clamps leave room for it;
// the only text on the field is the display headline of `halves`.
const LIT = 0.13
const SHADED = 0.16
// The flag at rest: three soft folds near the fly (fractions from hoist to fly).
const REST_FOLDS = [0.7, 0.82, 0.93]
// Touch ghost: one light gust every 8 s, hoist to fly in 1.4 s, then back on the next one.
const GUST_PERIOD = 8
const GUST_SPAN = 1.4
// Below this container width the flag stands portrait, hoist across the top (matches @3xl).
const PORTRAIT = 768
const BANDS = 40

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))

function luminance(rgb: readonly number[]) {
  const lin = rgb.map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * (lin[0] ?? 0) + 0.7152 * (lin[1] ?? 0) + 0.0722 * (lin[2] ?? 0)
}

const ratio = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)

/** Moves a colour's lightness (`dir` +1 lighter, -1 darker) until `other` on it reaches `target`. */
function ensure(color: string, other: string, target: number, dir: 1 | -1): string {
  const lab: Oklab = colorToOklab(color)
  const o = luminance(colorToRgb(other))
  let L = lab[0]
  while (L > 0.02 && L < 0.99 && ratio(luminance(oklabToRgb([L, lab[1], lab[2]])), o) < target)
    L += dir * 0.01
  return rgbToHex(oklabToRgb([L, lab[1], lab[2]]))
}

/** The rest folds as a CSS gradient: a lit then a shaded edge around each fold line. */
function restGradient(angle: string) {
  const stops = REST_FOLDS.map((p, i) => {
    const a = (0.35 + 0.15 * i) * LIT
    const q = (n: number) => `${(n * 100).toFixed(1)}%`
    return `transparent ${q(p - 0.055)}, rgb(255 255 255 / ${a.toFixed(3)}) ${q(p - 0.015)}, rgb(0 0 0 / ${(a * 1.1).toFixed(3)}) ${q(p + 0.02)}, transparent ${q(p + 0.05)}`
  })
  return `linear-gradient(${angle}, ${stops.join(", ")})`
}

/** Fold slope at `u` (0 hoist, 1 fly): two travelling waves, deeper toward the free edge. */
function fold(u: number, phase: number) {
  const env = u ** 1.3
  const a = Math.sin(2 * Math.PI * (2.1 * u - phase))
  const b = Math.sin(2 * Math.PI * (3.6 * u - 1.55 * phase) + 1.3)
  return (env * (a + 0.55 * b)) / 1.55
}

/** A Blue Peter in small: the field with its panel, for the action. */
function Pennant({ field, panel }: { field: string; panel: string }) {
  return (
    <svg viewBox="0 0 18 13" className="h-[13px] w-[18px] shrink-0" aria-hidden>
      <rect width="18" height="13" fill={field} />
      <rect x="6" y="4.33" width="6" height="4.33" fill={panel} />
      <rect width="1.6" height="13" fill={panel} opacity="0.55" />
    </svg>
  )
}

/**
 * A closing call to action: headline, one sentence, one primary action, a quiet link, a
 * reassurance line and an optional small count, set on a signal flag that ripples in the wind of
 * the pointer.
 */
export function BluePeter({
  variant = "frame",
  content: contentProp,
  colors: colorsProp,
  onAction,
  displayFont = '"Libre Caslon Display", Georgia, serif',
  emphasisFont,
  bodyFont = "ui-sans-serif, system-ui, sans-serif",
  monoFont = '"IBM Plex Mono", ui-monospace, monospace',
  temperament,
  className,
  style,
}: BluePeterProps) {
  const content = { ...BLUE_PETER_DEFAULT_CONTENT, ...contentProp }
  const c = { ...BLUE_PETER_COLORS, ...colorsProp }
  const m = useMotionKit(temperament)
  const reduced = usePrefersReducedMotion()
  const rootRef = useRef<HTMLElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const portrait = useRef(false)

  // AA by construction, shading included: panel vs ink, field vs panel text, signal vs its label.
  const paint = useMemo(() => {
    const panel = ensure(c.panel, c.ink, 6.2, 1)
    return {
      panel,
      field: ensure(c.field, panel, 5.6, -1),
      signal: ensure(c.signal, panel, 4.6, -1),
    }
  }, [c.panel, c.ink, c.field, c.signal])

  useLayoutEffect(() => {
    const root = rootRef.current
    if (!root) return
    const read = () => {
      portrait.current = root.getBoundingClientRect().width < PORTRAIT
    }
    read()
    if (typeof ResizeObserver === "undefined") return
    const ro = new ResizeObserver(read)
    ro.observe(root)
    return () => {
      ro.disconnect()
    }
  }, [])

  // Touch ghost: one gust hoist to fly every 8 s (the next one back), still in between.
  const gust = useCallback<EffectPath>((s) => {
    const n = Math.floor(s / GUST_PERIOD)
    const t = clamp((s - n * GUST_PERIOD) / GUST_SPAN, 0, 1)
    const e = t * t * (3 - 2 * t)
    const x = n % 2 === 0 ? 0.1 + 0.8 * e : 0.9 - 0.8 * e
    return portrait.current ? [0.5, x] : [x, 0.55]
  }, [])
  const pointer = useEffectPointer(rootRef, { path: gust, speed: m.timeScale })
  const active = useActive(rootRef)
  const wind = useRef({ e: 0, phase: 0, lx: 0, ly: 0, had: false, drawn: false })
  const gain = GAIN[m.temperament]

  useFrame(active && !reduced, (_t, rawDt) => {
    const canvas = canvasRef.current
    const root = rootRef.current
    const ctx = canvas?.getContext("2d")
    if (!canvas || !root || !ctx) return
    const dt = Math.min(rawDt, 0.1) * m.timeScale
    const w = wind.current
    const p = pointer.current
    let target = 0
    if (p.inside) {
      const box = root.getBoundingClientRect()
      if (w.had && dt > 0) {
        const v = Math.hypot((p.x - w.lx) * box.width, (p.y - w.ly) * box.height) / box.width / dt
        target = clamp(v / FULL_WIND, 0, 1)
      }
      w.lx = p.x
      w.ly = p.y
      w.had = true
    } else w.had = false
    w.e =
      target > w.e
        ? w.e + (target - w.e) * (1 - Math.exp(-ATTACK * dt))
        : w.e * Math.exp(-dt / DECAY)
    w.phase = (w.phase + dt * (TRAVEL[0] + TRAVEL[1] * w.e)) % 1000
    if (w.e < 0.004) {
      if (w.drawn) ctx.clearRect(0, 0, canvas.width, canvas.height)
      w.drawn = false
      return
    }
    // The canvas is a few dozen pixels, stretched: the bands are 1D, a gradient is all it needs.
    const tall = portrait.current
    const W = tall ? 48 : 128
    const H = tall ? 128 : 48
    if (canvas.width !== W) canvas.width = W
    if (canvas.height !== H) canvas.height = H
    const g = tall
      ? ctx.createLinearGradient(0, 0, W * 0.3, H)
      : ctx.createLinearGradient(0, 0, W, H * 0.3)
    const amp = Math.min(1, w.e * gain)
    for (let i = 0; i <= BANDS; i++) {
      const u = i / BANDS
      const f = clamp(fold(u, w.phase) * amp, -1, 1)
      // a little crisper than a sine: cloth folds have a lit ridge and a narrower valley
      const s = Math.sign(f) * Math.abs(f) ** 0.75
      g.addColorStop(
        u,
        s > 0
          ? `rgba(255,255,255,${(s * LIT).toFixed(4)})`
          : `rgba(0,0,0,${(-s * SHADED).toFixed(4)})`,
      )
    }
    ctx.clearRect(0, 0, W, H)
    ctx.fillStyle = g
    ctx.fillRect(0, 0, W, H)
    w.drawn = true
  })

  const halves = variant === "halves"
  const swallow = variant === "swallowtail"
  const vars = {
    "--bp-field": paint.field,
    "--bp-panel": paint.panel,
    "--bp-ink": c.ink,
    "--bp-rope": c.rope,
    "--bp-brass": c.brass,
    "--brand": paint.signal,
    "--brand-foreground": paint.panel,
    "--success": paint.signal,
    "--bp-rest-x": restGradient("97deg"),
    "--bp-rest-y": restGradient("185deg"),
    fontFamily: bodyFont,
    ...style,
  } as CSSProperties

  const { headline } = content
  const title = (
    <h2
      className={cn(
        "font-normal tracking-[-0.01em] text-balance",
        halves
          ? "text-[clamp(48px,14cqw,72px)] @3xl:text-[clamp(64px,7.4cqw,120px)]"
          : "text-[clamp(40px,11cqw,56px)] @3xl:text-[clamp(48px,5cqw,80px)]",
      )}
      // line height inline: a later font-size class would drop a leading class in cn()
      style={{ fontFamily: displayFont, lineHeight: 1.04 }}
    >
      {headline.lead}
      {headline.emphasis && (
        <>
          {" "}
          <em className="italic" style={{ fontFamily: emphasisFont ?? displayFont }}>
            {headline.emphasis}
          </em>
        </>
      )}
      {headline.tail}
    </h2>
  )
  const lede = content.lede && (
    <p className="max-w-[40ch] text-base leading-relaxed @3xl:text-lg">{content.lede}</p>
  )
  const action = (
    <ShimmerButton
      size="lg"
      temperament={temperament}
      // spread, not an attribute: the shadcn CLI rewrites a JSX asChild for Base UI projects
      {...{ asChild: !onAction }}
      onClick={onAction}
      className="w-full rounded-[3px] font-semibold @md:w-auto"
    >
      {onAction ? (
        <>
          <Pennant field={paint.field} panel={paint.panel} />
          {content.action.label}
        </>
      ) : (
        <a href={content.action.href}>
          <Pennant field={paint.field} panel={paint.panel} />
          {content.action.label}
        </a>
      )}
    </ShimmerButton>
  )
  const ask = (
    <div className="flex flex-col gap-5">
      {content.count && (
        <StatusBadge
          tone="live"
          size="md"
          temperament={temperament}
          className="self-start text-(--bp-ink)"
          style={{ fontFamily: monoFont }}
        >
          <NumberTicker
            value={content.count.value}
            from={content.count.from ?? content.count.value}
            bar={false}
            temperament={temperament}
            className="tabular-nums"
          />{" "}
          {content.count.label}
        </StatusBadge>
      )}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        {action}
        {content.link && (
          <a
            href={content.link.href}
            className="inline-flex min-h-11 items-center gap-1.5 text-[15px] underline decoration-(--bp-ink)/35 decoration-1 underline-offset-[5px] outline-none hover:decoration-(--bp-ink) focus-visible:ring-2 focus-visible:ring-(--bp-ink)/40"
          >
            {content.link.label}
            <span aria-hidden>→</span>
          </a>
        )}
      </div>
      {content.reassurance && (
        <p className="text-xs leading-relaxed tracking-[0.02em]" style={{ fontFamily: monoFont }}>
          {content.reassurance}
        </p>
      )}
    </div>
  )

  return (
    <section
      ref={rootRef}
      data-slot="blue-peter"
      data-variant={variant}
      className={cn("@container [container-type:inline-size] relative isolate w-full", className)}
      style={vars}
    >
      {/* The flag. Its own proportions are the padding: the field is 1/5 of the height (1/8 on
          phones), so the panel is not a card on a background, it is the flag's white. */}
      <div
        className={cn(
          "relative flex flex-col bg-(--bp-field) text-(--bp-ink) [--bp-h:clamp(520px,150cqw,820px)] @3xl:flex-row @3xl:[--bp-h:clamp(540px,44cqw,760px)]",
          "min-h-(--bp-h)",
          swallow &&
            "[clip-path:polygon(0_0,100%_0,100%_100%,50%_calc(100%_-_var(--bp-h)/12),0_100%)] @3xl:[clip-path:polygon(0_0,100%_0,calc(100%_-_var(--bp-h)/6)_50%,100%_100%,0_100%)]",
        )}
      >
        {/* Hoist: canvas tape, a rope sewn in, two brass rings; the eyebrow runs along it. */}
        <div
          aria-hidden={!content.eyebrow}
          className="relative z-30 flex h-12 shrink-0 items-center border-b border-dashed border-(--bp-ink)/25 bg-(--bp-panel) pl-6 @3xl:h-auto @3xl:w-14 @3xl:justify-center @3xl:border-r @3xl:border-b-0 @3xl:pl-0"
        >
          <span
            aria-hidden
            className="absolute inset-x-0 top-1.5 h-[7px] bg-[repeating-linear-gradient(-60deg,var(--bp-rope)_0_3px,color-mix(in_oklab,var(--bp-rope),black_28%)_3px_5px)] @3xl:inset-x-auto @3xl:inset-y-0 @3xl:top-0 @3xl:left-2 @3xl:h-auto @3xl:w-[7px] @3xl:bg-[repeating-linear-gradient(30deg,var(--bp-rope)_0_3px,color-mix(in_oklab,var(--bp-rope),black_28%)_3px_5px)]"
          />
          {[0.2, 0.8].map((at) => (
            <span
              key={at}
              aria-hidden
              className="absolute top-0 left-(--at) size-[19px] -translate-x-1/2 rounded-full border-[3.5px] border-(--bp-brass) shadow-[inset_1px_1px_0_rgb(255_255_255/0.5),1px_1.5px_0_rgb(0_0_0/0.25)] @3xl:top-(--at) @3xl:left-[11.5px] @3xl:-translate-y-1/2"
              style={{ "--at": `${String(at * 100)}%` } as CSSProperties}
            />
          ))}
          {content.eyebrow && (
            <span
              className="relative mt-2 truncate text-[9.5px] tracking-[0.08em] uppercase @sm:text-[10.5px] @sm:tracking-[0.14em] @3xl:mt-0 @3xl:ml-2 @3xl:rotate-180 @3xl:[writing-mode:vertical-rl]"
              style={{ fontFamily: monoFont }}
            >
              {content.eyebrow}
            </span>
          )}
        </div>

        <div
          className={cn(
            "relative flex flex-1",
            halves
              ? "flex-col @3xl:flex-row"
              : "px-[clamp(18px,6cqw,40px)] py-[clamp(36px,10cqw,64px)] @3xl:p-[calc(var(--bp-h)/5)] @3xl:pl-[calc(var(--bp-h)/5_-_56px)]",
            swallow &&
              "pb-[calc(clamp(36px,10cqw,64px)_+_var(--bp-h)/12)] @3xl:pr-[calc(var(--bp-h)/5_+_var(--bp-h)/6)]",
          )}
        >
          {halves ? (
            <>
              <div className="relative z-20 flex flex-1 flex-col justify-end p-[calc(var(--bp-h)/12)] pt-[calc(var(--bp-h)/8)] text-(--bp-panel) @3xl:basis-1/2 @3xl:p-[clamp(32px,5cqw,80px)]">
                {title}
              </div>
              <div className="relative flex flex-1 flex-col justify-end gap-6 bg-(--bp-panel) p-[calc(var(--bp-h)/12)] pb-[calc(var(--bp-h)/8)] @3xl:basis-1/2 @3xl:p-[clamp(32px,5cqw,80px)]">
                <div className="relative z-20 flex flex-col gap-8">
                  {lede}
                  {ask}
                </div>
              </div>
            </>
          ) : (
            <div className="relative flex flex-1 flex-col justify-center gap-8 bg-(--bp-panel) p-[clamp(24px,6cqw,40px)] @3xl:p-[clamp(32px,3.6cqw,64px)] @5xl:flex-row @5xl:items-end @5xl:justify-between @5xl:gap-[clamp(32px,5cqw,96px)]">
              <div className="relative z-20 flex flex-col gap-5 @5xl:max-w-[60%]">
                {title}
                {lede}
              </div>
              <div className="relative z-20 @5xl:max-w-[22rem] @5xl:shrink-0">{ask}</div>
            </div>
          )}
        </div>

        {/* Folds: the rest folds near the fly in CSS (the reduced-motion still), the wind above. */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 z-10 [background-image:var(--bp-rest-y)] @3xl:[background-image:var(--bp-rest-x)]"
        />
        <canvas
          ref={canvasRef}
          aria-hidden
          width={1}
          height={1}
          className="pointer-events-none absolute inset-0 z-10 size-full"
        />
      </div>
    </section>
  )
}
