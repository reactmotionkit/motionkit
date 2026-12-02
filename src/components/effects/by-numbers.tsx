"use client"

import { useEffect, useRef, type CSSProperties, type ReactNode } from "react"
import { Mesh, Program, Renderer, Texture, Triangle } from "ogl"
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion"
import { useActive, useEffectPointer, useFrame, type EffectPath } from "@/lib/fx-runtime"
import { colorToRgb } from "@/lib/fx-color"
import { KIT, type Kit } from "@/components/effects/by-numbers-kit"
import { resolveFx, type FxPreset } from "@/lib/fx-preset"
import { type Temperament } from "@/lib/motion"

const PRESETS: Record<NonNullable<ByNumbersProps["preset"]>, FxPreset> = {
  linen: {
    colors: ["oklch(0.95 0.02 85)", "oklch(0.45 0.03 250)"],
    intensity: 1,
  },
  newsprint: {
    colors: ["oklch(0.9 0.015 90)", "oklch(0.32 0.02 260)"],
    intensity: 0.85,
  },
  blueprint: {
    colors: ["oklch(0.93 0.03 230)", "oklch(0.4 0.09 255)"],
    intensity: 1.2,
  },
}

/**
 * By-numbers: the photograph as a paint-by-numbers canvas, and the hand as the brush.
 * Two plates derived offline from one photo and aligned by construction: the region map
 * (one id per numbered area, with its colour number) and the printed kit (slate outlines and
 * small numbers). The canvas is a cream linen weave. Hover = paint: the area under the hand
 * floods from the hand as a wet wash of its numbered acrylic, flat, with bristle marks along
 * the stroke and canvas tooth, and stops at the outline; the number goes under the paint.
 * Click: the kit finishes itself in number order; click again lifts the paint.
 * Reduced motion: the figure and the train painted, the sky and the sea still numbered.
 */
export interface KitProgress {
  /** areas painted / total areas */
  painted: number
  total: number
  /** colour numbers (0-based) whose areas are all painted */
  done: boolean[]
  /** colour number (0-based) on the brush, -1 none */
  brush: number
}

export interface ByNumbersProps {
  /** Strength of the effect: 1 is as designed, 0 is off. Wins over the preset. */
  intensity?: number
  /** Playback speed: 1 is as designed. Wins over the temperament. */
  speed?: number
  /** Motion character: scales speed and strength of the effect. Wins over `MotionKitProvider`. */
  temperament?: Temperament
  /** Named combination of colors and intensity. */
  preset?: "linen" | "newsprint" | "blueprint"
  /** Areas, palette and plate size derived from the photograph (defaults to the demo kit). */
  kit?: Kit
  /** Region id map URL (PNG, R/G id, B colour number). */
  regions: string
  /** Printed kit URL (PNG, R outline, G numbers), 2x the region map. */
  lines: string
  /** The photograph, only for a whisper of form inside the flat paint. */
  photo: string
  /** Canvas and printed ink. */
  colors?: string[]
  /** Points (plate px) painted by the intro brush, in groups; the reduced still paints them all. */
  intro?: [number, number][][]
  /** Horizontal focus of the cover crop, 0..1 of the plate. */
  focusX?: number
  /** Horizontal focus of the crop in tall containers. */
  focusTall?: number
  /** Tall containers: shares of the height kept as bare canvas above and below the plate, for copy. */
  tallInset?: [number, number]
  onProgress?: (p: KitProgress) => void
  className?: string
  style?: CSSProperties
  children?: ReactNode
}

const TALL = 1.15 // height / width from which the plate leaves room for `tallInset`
// Touch: the automatic brush paints this long (s), then the kit finishes and the paint lifts.
const GHOST_PAINT = 14
const GHOST_HOLD = 6
const FILL = 0.38 // s for a wash to reach the outline
const DRY = 1.1 // s for the wet edge to dry
const FINISH_STEP = 0.12 // s between colour numbers when the kit finishes itself

const VERT = /* glsl */ `
attribute vec2 position;
void main(){ gl_Position = vec4(position, 0., 1.); }
`

const FRAG = /* glsl */ `
precision highp float;
uniform sampler2D uId;
uniform sampler2D uLines;
uniform sampler2D uPhoto;
uniform sampler2D uState;
uniform vec2 uRes;      // device px
uniform float uDpr;
uniform vec2 uPlate;    // plate px (2048 x 1024)
uniform vec3 uCover;    // offset x, offset y (css px), scale (css px per plate px)
uniform float uN;       // state texture width
uniform vec3 uCanvas;
uniform vec3 uInk;

float hash2(vec2 p){ p=fract(p*vec2(.1031,.1030)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x); }
float vn2(vec2 p){ vec2 i=floor(p); vec2 f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash2(i),hash2(i+vec2(1,0)),f.x),mix(hash2(i+vec2(0,1)),hash2(i+vec2(1,1)),f.x),f.y); }

// cotton duck: an over-under weave with uneven threads and the odd slub
float linen(vec2 p){
  float per = 3.1;
  vec2 c = p / per;
  vec2 cell = floor(c);
  vec2 f = fract(c) - .5;
  float over = mod(cell.x + cell.y, 2.);
  float wx = 1. - 4. * f.y * f.y;               // a warp thread, round across its width
  float wy = 1. - 4. * f.x * f.x;               // a weft thread
  float th = mix(wy, wx, over);
  float irr = vn2(vec2(p.x / 1.7, p.y / 23.)) * .5 + vn2(vec2(p.x / 21., p.y / 1.7)) * .5;
  float slub = smoothstep(.78, .95, vn2(vec2(p.x / 2.2, p.y / 60.) + 3.)) * .5;
  return .9 + .07 * th + .045 * (irr - .5) + .04 * slub + (hash2(p * 1.3) - .5) * .025;
}

float lum(vec3 c){ return dot(c, vec3(.3, .59, .11)); }

void main(){
  vec2 p = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uDpr;   // css px
  vec2 q = (p - uCover.xy) / uCover.z;                               // plate px
  vec2 uv = q / uPlate;

  float weave = linen(p);
  vec3 col = uCanvas * weave;
  if (uv.y < 0. || uv.y > 1.) { gl_FragColor = vec4(col, 1.); return; }  // bare canvas around the plate

  vec4 idt = texture2D(uId, uv);
  float id = floor(idt.r * 255. + .5) + 256. * floor(idt.g * 255. + .5);
  vec4 s0 = texture2D(uState, vec2((id + .5) / uN, .25));
  vec4 s1 = texture2D(uState, vec2((id + .5) / uN, .75));
  vec2 o = s0.xy;
  float r = s0.z;
  float wet = s0.w;

  float cov = 0.;
  float d = 0.;
  if (r > .5) {
    // the wash is not a circle: its front wanders, and fine hairs lead it
    d = length(q - o) + (vn2(q / 26.) - .5) * 46. + (vn2(q / 7.) - .5) * 10. + (vn2(q / 2.) - .5) * 3.;
    cov = smoothstep(r, r - 2.2, d);
  }
  vec4 L = texture2D(uLines, uv);
  float line = L.r;
  float num = L.g;

  if (cov > 0.) {
    vec3 pal = s1.rgb;
    float a = s1.a;
    vec2 dir = vec2(cos(a), sin(a));
    vec2 bq = vec2(dot(q, vec2(-dir.y, dir.x)), dot(q, dir));    // across, along the stroke
    // bristles: fine across the stroke, long along it, in two loads of paint
    float br = vn2(vec2(bq.x / 1.9, bq.y / 34.)) * .5 + vn2(vec2(bq.x / 4.6, bq.y / 80.)) * .5;
    float br2 = vn2(vec2((bq.x + 1.1) / 1.9, bq.y / 34.)) * .5 + vn2(vec2((bq.x + 1.1) / 4.6, bq.y / 80.)) * .5;
    float ridge = (br2 - br) * 2.2;                                   // light from the top left
    // a whisper of the photograph's form inside the flat acrylic
    vec3 ph = texture2D(uPhoto, uv).rgb;
    vec3 phb = texture2D(uPhoto, uv, 4.).rgb;
    float form = clamp(lum(ph) - lum(phb), -.12, .12);
    vec3 paint = pal * (.96 + .06 * br + .5 * form);
    paint += vec3(.036) * ridge * (.6 + .4 * lum(pal));
    // the canvas tooth shows through one coat of acrylic
    paint *= mix(1., weave / .93, .55);
    // wet: a darker pooled front, a glossier body, drying from the edge in
    float front = smoothstep(r - 16., r - 1.5, d);
    paint *= 1. - .2 * front * wet;
    paint += vec3(.045) * wet * smoothstep(.55, .9, br) ;
    col = mix(col, paint, cov);
  }
  // printed kit: slate outlines (paint laps a little over them), numbers vanish under paint,
  // except a ghost through the palest colours, as in the real thing
  float ghost = cov * smoothstep(.75, .95, lum(texture2D(uState, vec2((id + .5) / uN, .75)).rgb)) * .14;
  float ink = max(line * (1. - .58 * cov), num * ((1. - cov) * .92 + ghost));
  col = mix(col, uInk * (.92 + .1 * weave), ink * .9);
  gl_FragColor = vec4(col, 1.);
}
`

type Region = {
  k: number
  cx: number
  cy: number
  x0: number
  y0: number
  x1: number
  y1: number
  // live
  ox: number
  oy: number
  r: number
  rMax: number
  start: number // s, fill start (Infinity = never)
  lift: number // s, lift start (Infinity = none)
  liftFrom: number
  angle: number
  wet: number
}

const easeOut = (x: number) => 1 - (1 - Math.min(1, Math.max(0, x))) ** 3

export function ByNumbers({
  kit = KIT,
  regions: regionsUrl,
  lines: linesUrl,
  photo,
  colors: colorsProp,
  intro = [],
  focusX = 0.5,
  focusTall = 0.64,
  tallInset = [0, 0],
  onProgress,
  className,
  style,
  children,
  temperament,
  preset = "linen",
  intensity: intensityProp,
  speed: speedProp,
}: ByNumbersProps) {
  const fx = resolveFx(PRESETS, preset, temperament, {
    colors: colorsProp,
    intensity: intensityProp,
    speed: speedProp,
  })
  const colors = fx.colors
  const rootRef = useRef<HTMLDivElement>(null)
  const brushRef = useRef<HTMLDivElement>(null)
  const active = useActive(rootRef)
  const reduced = usePrefersReducedMotion()
  const activeRef = useRef(active)
  const kickRef = useRef<() => void>(() => {})
  const progRef = useRef(onProgress)
  const liveRef = useRef({ speed: fx.speed, intensity: fx.intensity })
  const layoutRef = useRef({ top: 0, room: 1 })
  const colorKey = colors.join("|")
  // Touch: the automatic brush wanders over the figure, inside the plate whatever the crop.
  const brushPath: EffectPath = (s) => {
    const { top, room } = layoutRef.current
    return [0.5 + 0.38 * Math.sin(s * 0.9), top + room * (0.5 + 0.42 * Math.sin(s * 1.37 + 0.6))]
  }
  const pointerRef = useEffectPointer(rootRef, { path: brushPath, speed: fx.speed })
  const wasInside = useRef(false)
  useEffect(() => {
    activeRef.current = active
    progRef.current = onProgress
    liveRef.current = { speed: fx.speed, intensity: fx.intensity }
  })
  // The frame loop sleeps when nothing moves: every input source wakes it from here.
  useFrame(
    active,
    () => {
      const inside = pointerRef.current.inside
      if (inside || wasInside.current) kickRef.current()
      wasInside.current = inside
    },
    fx.speed,
  )

  useEffect(() => {
    kickRef.current()
  }, [active])

  useEffect(() => {
    const root = rootRef.current
    const brushEl = brushRef.current
    if (!root || !brushEl) return
    const canvas = document.createElement("canvas")
    canvas.setAttribute("aria-hidden", "true")
    canvas.style.cssText =
      "position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none"
    root.prepend(canvas)
    let renderer: Renderer | null = null
    try {
      renderer = new Renderer({
        canvas,
        dpr: Math.min(window.devicePixelRatio || 1, 2),
        alpha: false,
        antialias: false,
      })
    } catch {
      renderer = null
    }
    const gl = renderer?.gl
    if (!renderer || !gl || !renderer.isWebgl2) {
      canvas.remove()
      return
    }
    const gl2 = gl as WebGL2RenderingContext

    // ---- state (declared before the first resize/kick) ----
    let raf = 0
    let disposed = false
    let cssW = 1
    let cssH = 1
    let dpr = 1
    const cover = { x: 0, y: 0, s: 1 }
    let ids: Uint16Array | null = null
    let ready = 0
    let dirty = true
    let t = 0
    let last = performance.now()
    const PW = kit.w
    const PH = kit.h
    const regs: Region[] = kit.regions.map((r) => {
      const [k = 0, cx = 0, cy = 0, x0 = 0, y0 = 0, x1 = 0, y1 = 0] = r ?? []
      return {
        k,
        cx,
        cy,
        x0,
        y0,
        x1,
        y1,
        ox: cx,
        oy: cy,
        r: 0,
        rMax: 0,
        start: Infinity,
        lift: Infinity,
        liftFrom: 0,
        angle: 0,
        wet: 0,
      }
    })
    const N = regs.length
    const TW = Math.max(1, N)
    const stateArr = new Float32Array(TW * 2 * 4)
    // hand and brush (css px)
    const hand = { x: 0, y: 0, inside: false, moved: false, vx: 1, vy: 0 }
    const brush = { x: 0, y: 0, k: -1, still: 0, shown: false, sag: 0 }
    let lastRegion = -1
    let introOn = !reduced && intro.length > 0
    let introT = -0.35
    type Way = { x: number; y: number; at: number; group: number }
    const ways: Way[] = []
    {
      // intro brush path: through each group's points, 0.12 s per point, 0.18 s between groups
      let at = 0.4
      intro.forEach((g, gi) => {
        g.forEach(([x, y]) => {
          ways.push({ x, y, at, group: gi })
          at += gi === 0 ? 0.075 : 0.068
        })
        at += 0.22
      })
    }
    let wayI = 0
    let finishAt = Infinity
    let lastSent = ""
    let ghostT = 0
    let ghostFinished = false

    const lab = colors.map((c) => colorToRgb(c))
    const program = new Program(gl, {
      vertex: VERT,
      fragment: FRAG,
      uniforms: {
        uId: { value: null },
        uLines: { value: null },
        uPhoto: { value: null },
        uState: { value: null },
        uRes: { value: [1, 1] },
        uDpr: { value: 1 },
        uPlate: { value: [PW, PH] },
        uCover: { value: [0, 0, 1] },
        uN: { value: TW },
        uCanvas: { value: lab[0] ?? [0.95, 0.93, 0.87] },
        uInk: { value: lab[1] ?? [0.3, 0.33, 0.38] },
      },
    })
    const mesh = new Mesh(gl, { geometry: new Triangle(gl), program })
    const stateTex = new Texture(gl, {
      image: stateArr,
      width: TW,
      height: 2,
      type: gl.FLOAT,
      format: gl.RGBA,
      internalFormat: gl2.RGBA32F,
      generateMipmaps: false,
      minFilter: gl.NEAREST,
      magFilter: gl.NEAREST,
      flipY: false,
    })
    program.uniforms.uState!.value = stateTex

    const pal = kit.palette

    const toPlate = (x: number, y: number) =>
      [(x - cover.x) / cover.s, (y - cover.y) / cover.s] as const
    const toCss = (x: number, y: number) => [x * cover.s + cover.x, y * cover.s + cover.y] as const
    const regionAt = (px: number, py: number) => {
      if (!ids) return -1
      const x = Math.floor(px)
      const y = Math.floor(py)
      if (x < 0 || y < 0 || x >= PW || y >= PH) return -1
      return ids[y * PW + x] ?? -1
    }
    const painted = (g: Region) => g.start <= t && g.lift === Infinity
    const paint = (i: number, ox: number, oy: number, angle: number, when = t) => {
      const g = regs[i]
      if (!g || painted(g) || (g.start > t && g.start < Infinity && g.lift === Infinity)) return
      g.ox = ox
      g.oy = oy
      g.angle = angle
      g.start = when
      g.lift = Infinity
      // the wash must reach the farthest corner of the area, plus the wobble of its front
      const dx = Math.max(Math.abs(ox - g.x0), Math.abs(ox - g.x1))
      const dy = Math.max(Math.abs(oy - g.y0), Math.abs(oy - g.y1))
      g.rMax = Math.hypot(dx, dy) + 40
      dirty = true
    }
    const lift = (i: number, when: number) => {
      const g = regs[i]
      if (!g || g.start === Infinity || g.lift !== Infinity) return
      g.lift = when
      dirty = true
    }

    const resize = () => {
      const r = root.getBoundingClientRect()
      cssW = Math.max(1, r.width)
      cssH = Math.max(1, r.height)
      dpr = Math.min(window.devicePixelRatio || 1, 2)
      renderer.dpr = dpr
      renderer.setSize(cssW, cssH)
      // tall containers: bare canvas above and below keeps the copy and the palette off the figure
      const tall = cssH / cssW > TALL
      const top = tall ? cssH * tallInset[0] : 0
      const room = cssH - top - (tall ? cssH * tallInset[1] : 0)
      const s = Math.max(cssW / PW, room / PH)
      cover.s = s
      const spare = PW * s - cssW
      cover.x = -spare * (tall ? focusTall : focusX)
      cover.y = top + (room - PH * s) / 2
      layoutRef.current = { top: top / cssH, room: room / cssH }
      dirty = true
      kick()
    }

    const send = () => {
      let n = 0
      const all = new Array<boolean>(pal.length).fill(true)
      for (const g of regs) {
        if (painted(g) && t - g.start > FILL * 0.6) n++
        else all[g.k] = false
      }
      const key = `${n}|${brush.k}|${all.join("")}`
      if (key === lastSent) return
      lastSent = key
      progRef.current?.({ painted: n, total: N, done: all, brush: brush.k })
    }

    const updateBrushEl = () => {
      if (reduced) {
        brushEl.style.opacity = "0"
        return
      }
      const c = brush.k >= 0 ? pal[brush.k] : null
      brushEl.style.opacity = brush.shown ? "1" : "0"
      brushEl.style.transform = `translate3d(${brush.x}px,${brush.y}px,0)`
      if (c)
        brushEl.style.setProperty("--paint", `rgb(${c.map((v) => Math.round(v * 255)).join(",")})`)
      brushEl.style.setProperty("--sag", brush.sag.toFixed(3))
      const lbl = brushEl.querySelector("b")
      const txt = brush.k >= 0 ? String(brush.k + 1) : ""
      if (lbl && lbl.textContent !== txt) lbl.textContent = txt
      brushEl.dataset.dark =
        c && (c[0] ?? 0) * 0.3 + (c[1] ?? 0) * 0.59 + (c[2] ?? 0) * 0.11 < 0.5 ? "1" : "0"
    }

    const step = (dt: number) => {
      t += dt
      // the automatic brush: paints a while, lets the kit finish itself, lifts the paint, starts over
      if (pointerRef.current.source === "ghost" && !introOn) {
        ghostT += dt
        if (ghostT > GHOST_PAINT && !ghostFinished) {
          ghostFinished = true
          finishAt = t
        }
        if (ghostT > GHOST_PAINT + GHOST_HOLD) {
          regs.forEach((g, i) => lift(i, t + (pal.length - 1 - g.k) * 0.045))
          lastRegion = -2
          ghostT = 0
          ghostFinished = false
        }
      } else if (pointerRef.current.source !== "ghost") {
        ghostT = 0
        ghostFinished = false
      }
      // ---- intro: the kit's own brush paints the coat, the stripe, then the train ----
      if (introOn) {
        introT += dt
        if (hand.moved && introT > 0.4 && wayI >= ways.length) introOn = false
        while (wayI < ways.length && ways[wayI]!.at <= introT) {
          const w = ways[wayI]!
          const i = regionAt(w.x, w.y)
          const prev = ways[wayI - 1]
          const ang = prev ? Math.atan2(w.y - prev.y, w.x - prev.x) : -1.2
          if (i >= 0) paint(i, w.x, w.y, ang)
          wayI++
        }
        // brush follows the waypoints (eased between them)
        const nxt = ways[Math.min(wayI, ways.length - 1)]
        if (nxt) {
          const [tx, ty] = toCss(nxt.x, nxt.y)
          if (!brush.shown) {
            brush.x = tx - 160
            brush.y = ty + 120
            brush.shown = introT > 0.05
          }
          const k = 1 - Math.exp(-dt * 16)
          brush.x += (tx - brush.x) * k
          brush.y += (ty - brush.y) * k
          const i = regionAt(...toPlate(brush.x, brush.y))
          if (i >= 0) brush.k = regs[i]!.k
        }
        if (wayI >= ways.length && introT > (ways[ways.length - 1]?.at ?? 0) + 0.5) introOn = false
      } else if (hand.inside && hand.moved) {
        // ---- hover = paint, with a brush that trails the hand by ~60 ms ----
        const k = 1 - Math.exp(-dt / 0.06)
        if (!brush.shown) {
          brush.x = hand.x
          brush.y = hand.y
        }
        brush.shown = true
        brush.x += (hand.x - brush.x) * k
        brush.y += (hand.y - brush.y) * k
        const [px, py] = toPlate(hand.x, hand.y)
        const i = regionAt(px, py)
        if (i >= 0) {
          brush.k = regs[i]!.k
          if (i !== lastRegion) paint(i, px, py, Math.atan2(hand.vy, hand.vx))
        }
        lastRegion = i
      } else if (!hand.inside && !introOn && hand.moved) {
        brush.shown = false
      }
      // the drop of wet paint: grows and sags while the brush is still
      const mv = Math.hypot(hand.vx, hand.vy)
      const settle = introOn ? (wayI >= ways.length ? 1 : 0) : mv < 0.4 ? 1 : 0
      brush.still = settle ? brush.still + dt : 0
      const sagT = Math.min(1, Math.max(0, (brush.still - 0.25) / 1.1))
      brush.sag += (sagT - brush.sag) * (1 - Math.exp(-dt * (sagT > brush.sag ? 3 : 14)))
      hand.vx *= Math.exp(-dt * 10)
      hand.vy *= Math.exp(-dt * 10)

      // ---- the kit finishing itself, number by number ----
      if (finishAt !== Infinity) {
        for (let n = 0; n < pal.length; n++) {
          if (t < finishAt + n * FINISH_STEP) break
          regs.forEach((g, i) => {
            if (g.k === n && g.start === Infinity)
              paint(i, g.cx, g.cy, -0.5 + ((i * 1.7) % 1), finishAt + n * FINISH_STEP)
          })
        }
        if (t > finishAt + pal.length * FINISH_STEP) finishAt = Infinity
      }

      // ---- write the live state of every area ----
      let anim = false
      for (let i = 0; i < N; i++) {
        const g = regs[i]!
        let r = 0
        let wet = 0
        if (g.start <= t) {
          // stronger paint floods faster; a floor keeps a very low intensity from stalling the wash
          const f = reduced
            ? 1
            : easeOut(((t - g.start) * Math.max(0.25, liveRef.current.intensity)) / FILL)
          r = g.rMax * f
          wet = reduced ? 0 : Math.max(0, 1 - Math.max(0, t - g.start - FILL * 0.5) / DRY)
          if (g.lift !== Infinity && g.lift <= t) {
            const l = reduced ? 1 : Math.min(1, (t - g.lift) / 0.5)
            r *= 1 - easeOut(l)
            wet = Math.max(wet, 0.8 * (1 - l))
            if (l >= 1) {
              g.start = Infinity
              g.lift = Infinity
              r = 0
            }
          }
          if (wet > 0 || f < 1 || g.lift !== Infinity) anim = true
        } else if (g.start !== Infinity) anim = true
        const c = pal[g.k] ?? [1, 0, 1]
        const o = i * 4
        stateArr[o] = g.ox
        stateArr[o + 1] = g.oy
        stateArr[o + 2] = r
        stateArr[o + 3] = wet
        const o2 = (TW + i) * 4
        stateArr[o2] = c[0] ?? 0
        stateArr[o2 + 1] = c[1] ?? 0
        stateArr[o2 + 2] = c[2] ?? 0
        stateArr[o2 + 3] = g.angle
      }
      if (anim || dirty) {
        stateTex.image = stateArr
        stateTex.needsUpdate = true
        dirty = true
      }
      const chasing =
        Math.hypot(hand.x - brush.x, hand.y - brush.y) > 0.5 && hand.inside && hand.moved
      return (
        anim ||
        introOn ||
        finishAt !== Infinity ||
        Math.abs(sagT - brush.sag) > 0.002 ||
        (brush.shown && brush.still < 1.6) ||
        chasing
      )
    }

    const frame = (now: number) => {
      raf = 0
      if (disposed) return
      const dt = Math.min((now - last) / 1000, 0.05)
      last = now
      readPointer()
      const more = ready === 3 ? step(dt * liveRef.current.speed) : false
      updateBrushEl()
      if (ready === 3 && dirty) {
        const u = program.uniforms
        u.uRes!.value = [cssW * dpr, cssH * dpr]
        u.uDpr!.value = dpr
        u.uCover!.value = [cover.x, cover.y, cover.s]
        renderer.render({ scene: mesh })
        dirty = false
        send()
      }
      if ((more || ready !== 3) && activeRef.current) raf = requestAnimationFrame(frame)
    }
    function kick() {
      if (disposed || raf || !activeRef.current) return
      last = performance.now()
      raf = requestAnimationFrame(frame)
    }
    kickRef.current = kick

    // ---- textures ----
    const load = (src: string) =>
      new Promise<HTMLImageElement>((res, rej) => {
        const im = new Image()
        im.decoding = "async"
        im.onload = () => res(im)
        im.onerror = rej
        im.src = src
      })
    load(regionsUrl)
      .then((im) => {
        if (disposed) return
        const c = document.createElement("canvas")
        c.width = PW
        c.height = PH
        const cx = c.getContext("2d", { willReadFrequently: true, colorSpace: "srgb" })
        if (!cx) return
        cx.drawImage(im, 0, 0, PW, PH)
        const data = cx.getImageData(0, 0, PW, PH).data
        const id = new Uint16Array(PW * PH)
        for (let j = 0, p = 0; j < id.length; j++, p += 4) id[j] = data[p]! + 256 * data[p + 1]!
        ids = id
        program.uniforms.uId!.value = new Texture(gl, {
          image: new Uint8Array(data.buffer.slice(0)),
          width: PW,
          height: PH,
          generateMipmaps: false,
          minFilter: gl.NEAREST,
          magFilter: gl.NEAREST,
          flipY: false,
        })
        // reduced motion: the intro's areas are simply painted
        if (reduced) {
          intro.flat().forEach(([x, y], n) => {
            const i = regionAt(x, y)
            if (i >= 0) paint(i, x, y, -1 + n * 0.37, -1)
          })
        }
        ready |= 1
        dirty = true
        kick()
      })
      .catch(() => {})
    let pending = 2
    const tex = (src: string, key: "uLines" | "uPhoto") =>
      load(src)
        .then((im) => {
          if (disposed) return
          program.uniforms[key]!.value = new Texture(gl, {
            image: im,
            generateMipmaps: true,
            minFilter: gl.LINEAR_MIPMAP_LINEAR,
            flipY: false,
          })
          if (--pending === 0) ready |= 2
          dirty = true
          kick()
        })
        .catch(() => {})
    void tex(linesUrl, "uLines")
    void tex(photo, "uPhoto")

    // ---- input ----
    const readPointer = () => {
      const input = pointerRef.current
      if (!input.inside) {
        hand.inside = false
        return
      }
      const x = input.x * cssW
      const y = input.y * cssH
      if (hand.inside) {
        const dx = x - hand.x
        const dy = y - hand.y
        if (Math.hypot(dx, dy) > 0.5) {
          hand.vx = hand.vx * 0.6 + dx * 0.4
          hand.vy = hand.vy * 0.6 + dy * 0.4
        }
      }
      if (hand.inside && (x !== hand.x || y !== hand.y)) hand.moved = true
      hand.x = x
      hand.y = y
      hand.inside = true
    }
    const onClick = (e: MouseEvent) => {
      if ((e.target as Element | null)?.closest("a,button,input,label")) return
      hand.moved = true
      introOn = false
      const all = regs.every((g) => g.start !== Infinity && g.lift === Infinity)
      if (all) {
        // lift every area, last colour first
        regs.forEach((g, i) => lift(i, t + (pal.length - 1 - g.k) * 0.045))
        lastRegion = -2
      } else {
        finishAt = t
      }
      kick()
    }
    root.addEventListener("click", onClick)
    const ro = new ResizeObserver(resize)
    ro.observe(root)
    resize()

    return () => {
      disposed = true
      if (raf) cancelAnimationFrame(raf)
      raf = 0
      kickRef.current = () => {}
      ro.disconnect()
      root.removeEventListener("click", onClick)
      gl.getExtension("WEBGL_lose_context")?.loseContext()
      canvas.remove()
    }
  }, [
    kit,
    regionsUrl,
    linesUrl,
    photo,
    colorKey,
    reduced,
    focusX,
    focusTall,
    tallInset[0],
    tallInset[1],
  ])

  return (
    <div
      ref={rootRef}
      className={className}
      style={{
        position: "relative",
        width: "100%",
        height: "100cqh",
        overflow: "hidden",
        cursor: "none",
        containerType: "size",
        ...({ "--bn-canvas": colors[0], "--bn-ink": colors[1] ?? colors[0] } as CSSProperties),
        ...style,
      }}
    >
      <style>{BRUSH_CSS}</style>
      {children}
      <div ref={brushRef} className="bn-brush" aria-hidden="true">
        <span className="bn-drop" />
        <span className="bn-dab">
          <b />
        </span>
      </div>
    </div>
  )
}

// The brush seen from above: a 40 px round of the paint it carries, a wet highlight, the
// colour number it is loaded with, and a drop that gathers and sags under it when the hand rests.
const BRUSH_CSS = `
.bn-brush{position:absolute;left:0;top:0;width:0;height:0;z-index:20;pointer-events:none;opacity:0;transition:opacity .25s;--paint:#c60;--sag:0}
.bn-dab{position:absolute;left:-22px;top:-22px;width:44px;height:44px;border-radius:52% 48% 46% 54% / 50% 54% 46% 50%;background:var(--paint);
  box-shadow:inset -2px -3px 5px rgb(0 0 0 / .16),inset 2px 2px 3px rgb(255 255 255 / .22),0 5px 12px -5px rgb(0 0 0 / .4),0 0 0 2px var(--bn-canvas),0 0 0 3.5px color-mix(in oklab,var(--bn-ink) 40%,transparent);
  display:grid;place-items:center;transition:background-color .18s}
.bn-dab::after{content:"";position:absolute;left:10px;top:8px;width:9px;height:3px;border-radius:50%;background:rgb(255 255 255 / .32);transform:rotate(-28deg)}
.bn-dab b{font:600 11px/1 "Avenir Next","Helvetica Neue",Arial,sans-serif;letter-spacing:.02em;color:color-mix(in oklab,var(--bn-ink) 85%,black);font-variant-numeric:tabular-nums}
.bn-brush[data-dark="1"] .bn-dab b{color:var(--bn-canvas)}
.bn-drop{position:absolute;left:-6px;top:6px;width:12px;height:14px;border-radius:50% 50% 50% 50% / 38% 38% 62% 62%;background:var(--paint);
  box-shadow:inset -2px -3px 4px rgb(0 0 0 / .2),inset 2px 2px 3px rgb(255 255 255 / .35);
  transform:translateY(calc(var(--sag) * 22px)) scale(calc(.2 + var(--sag) * .8),calc(.2 + var(--sag) * 1.05));transform-origin:50% 0}
`
