"use client"

import { useEffect, useRef, type CSSProperties, type ReactNode } from "react"
import { Mesh, Program, Renderer, Texture, Triangle } from "ogl"
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion"
import { colorToRgb } from "@/lib/fx-color"
import { useActive, useEffectPointer, useFrame, type EffectPath } from "@/lib/fx-runtime"
import { GLSL_NOISE } from "@/lib/fx-glsl"
import { resolveFx, type FxPreset } from "@/lib/fx-preset"
import { type Temperament } from "@/lib/motion"

const PRESETS: Record<NonNullable<CasementProps["preset"]>, FxPreset> = {
  straw: {
    colors: [
      "oklch(93% 0.04 100)",
      "oklch(45% 0.2 265)",
      "oklch(62% 0.21 30)",
      "oklch(36% 0.08 290)",
      "oklch(85% 0.12 160)",
      "oklch(82% 0.12 60)",
    ],
    intensity: 1,
  },
  terrazzo: {
    colors: [
      "oklch(91% 0.03 60)",
      "oklch(40% 0.14 150)",
      "oklch(60% 0.19 40)",
      "oklch(32% 0.07 240)",
      "oklch(84% 0.13 95)",
      "oklch(80% 0.12 20)",
    ],
    intensity: 0.85,
  },
  "night-shift": {
    colors: [
      "oklch(30% 0.05 260)",
      "oklch(84% 0.13 90)",
      "oklch(72% 0.17 35)",
      "oklch(90% 0.05 210)",
      "oklch(40% 0.16 280)",
      "oklch(45% 0.14 200)",
    ],
    intensity: 1.2,
  },
}

/**
 * Casement: the page is a cut in a wall. Behind it a painted mural the size of the whole screen,
 * pinned to the physical screen (window.screenX/Y), so moving the browser window across the desk
 * reads the rest of it. The mural lags with a spring and settles, so the frame swings the picture.
 * The pointer carries a second cut, a large oval through which the same mural is seen at dusk,
 * stretched by velocity; a press opens it to the whole window for a second.
 * Mark DOM children with `data-wall="top"` / `data-wall="bottom"`: the cut casts its shadow below
 * the top one and the mural is read between them.
 */
export interface WindowInfo {
  /** Window content origin in mural px. */
  x: number
  y: number
  /** Viewport size in CSS px. */
  w: number
  h: number
  /** Mural size in CSS px. */
  mw: number
  mh: number
}

export interface CasementProps {
  /** Playback speed: 1 is as designed. Wins over the temperament. */
  speed?: number
  /** Motion character: scales speed and strength of the effect. Wins over `MotionKitProvider`. */
  temperament?: Temperament
  /** Named combination of colors and intensity. */
  preset?: "straw" | "terrazzo" | "night-shift"
  /** Straw wall, ultramarine, tomato, dusk wall, mint and apricot. */
  colors?: string[]
  /** Painted lines of the mural, top to bottom (three lines). */
  lines?: [string, string, string]
  /** Small painted label on the dimension line. */
  label?: string
  /** 0..1, how much the mural swings and how far the oval stretches. */
  intensity?: number
  /**
   * Simulate the window being dragged across the desk, for screens where the window cannot
   * move. The real window position is ignored while on; touch screens rest on the headline.
   */
  simulate?: boolean
  /** Called every frame with where the window sits on the mural. */
  onWindow?: (info: WindowInfo) => void
  seed?: number
  className?: string
  style?: CSSProperties
  children?: ReactNode
}

const toLinear = (color: string): [number, number, number] => {
  const decode = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
  const [r, g, b] = colorToRgb(color)
  return [decode(r), decode(g), decode(b)]
}

// Touch: the hand walks the oval up and down the wall, always inside the frame.
const VERTICAL: EffectPath = (s) => [0.5, 0.5 + 0.3 * Math.sin(s * 0.7)]

const VERT = /* glsl */ `#version 300 es
in vec2 position;
void main(){ gl_Position = vec4(position, 0.0, 1.0); }
`

const FRAG = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uTex;
uniform vec2 uRes;
uniform float uDpr;
uniform vec2 uOff;
uniform vec2 uMural;
uniform vec2 uPtr;
uniform vec2 uAxis;
uniform float uStretch;
uniform vec2 uRad;
uniform float uOpen;
uniform float uGrow;
uniform float uTime;
uniform vec2 uCut;
uniform float uSeed;
uniform vec3 uStraw;
uniform vec3 uUltra;
uniform vec3 uTomato;
uniform vec3 uDusk;
uniform vec3 uMint;
uniform vec3 uApricot;
out vec4 fragColor;
${GLSL_NOISE}
float mk_h21(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec3 toSrgb(vec3 c){ c = max(c, 0.); return mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c)); }

void main(){
  vec2 css = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uDpr;
  vec2 mp = css + uOff;
  vec2 uv = mp / uMural;
  float inMural = step(0., uv.x) * step(uv.x, 1.) * step(0., uv.y) * step(uv.y, 1.);
  vec2 f = texture(uTex, clamp(uv, 0., 1.)).rg * inMural;

  // brushed edges: the soft letter field thresholded through two scales of noise
  float en = snoise(vec3(mp * .016, uSeed)) * .07 + snoise(vec3(mp * .07, uSeed + 4.)) * .035;
  float field = max(f.r, f.g) + en;
  float aa = fwidth(field) * .8 + .002;
  float paint = smoothstep(.5 - aa, .5 + aa, field);
  float paintSoft = smoothstep(.44, .6, field);
  // flat-brush ridges, mostly horizontal strokes, broken up along the stroke
  float ridge = snoise(vec3(mp.x * .0042, mp.y * .06, uSeed + 9.));
  ridge += .5 * snoise(vec3(mp.x * .011, mp.y * .14, uSeed + 13.));
  float body = smoothstep(.5, 1., field);
  float h = paintSoft * (.55 + .32 * (1. - body) + ridge * .16);
  // relief normal, in css px, y up
  vec2 g = vec2(dFdx(h), dFdy(h)) * uDpr * 5.;
  float gl = length(g);
  g *= min(1., 1.1 / max(gl, 1e-4)); // cap the edge slope: no black lip, no stair-steps
  vec3 N = normalize(vec3(-g, 1.));
  float tone = f.g / (f.r + f.g + 1e-4);
  tone = smoothstep(.35, .65, tone);

  // the pointer's cut: an oval stretched along its velocity
  vec2 d0 = css - uPtr;
  vec2 perpAxis = vec2(-uAxis.y, uAxis.x);
  float along = dot(d0, uAxis) / uStretch;
  float across = dot(d0, perpAxis) * sqrt(uStretch);
  vec2 q = (uAxis * along + perpAxis * across) / (uRad * uGrow);
  float e = length(q);
  float ae = fwidth(e) * .9 + 1e-4;
  float hole = 1. - smoothstep(1. - ae, 1. + ae, e);
  vec2 dir = d0 / max(length(d0), 1e-3);
  vec2 Ls = normalize(vec2(-.62, -.78)); // late-morning light from upper left (css y down)
  float shut = 1. - uOpen;

  float plaster = snoise(vec3(mp * .0024, uSeed + 2.)) * .55 + snoise(vec3(mp * .012, uSeed + 5.)) * .3;
  float fine = mk_h21(floor(mp * 1.3)) - .5;

  vec3 col = vec3(0.);
  if (hole < .999) {
    // day: straw wall, ultramarine and tomato, sun from the upper left
    vec3 L = normalize(vec3(-.5, .62, .6));
    float sun = .97 + .07 * (1. - uv.x * .8 - uv.y * .6);
    vec3 wall = uStraw * (sun + .045 * plaster + .025 * fine);
    vec3 pc = mix(uUltra, uTomato, tone) * (.93 + .07 * ridge);
    float sh = clamp(1. + 1.1 * (dot(N, L) - L.z), .72, 1.22);
    float spec = pow(max(dot(N, normalize(L + vec3(0., 0., 1.))), 0.), 70.) * .22;
    vec3 day = mix(wall, pc * sh + spec * mix(vec3(1.), uStraw, .55), paint);
    // the cut face of the wall around the oval, catching the light on the lower right
    float rimW = 5. / max(min(uRad.x, uRad.y) * uGrow, 1.);
    float rim = (smoothstep(1., 1. + ae, e) - smoothstep(1. + rimW, 1. + rimW + ae, e));
    day = mix(day, uStraw * 1.18, rim * max(dot(dir, -Ls), 0.) * .9 * shut);
    // and the thin dark lip on the shaded side
    day *= 1. - rim * max(dot(dir, Ls), 0.) * .45 * shut;
    col = day;
  }
  if (hole > .001) {
    // dusk: violet wall, mint and apricot, a low raking light from the right
    vec3 L2 = normalize(vec3(.78, -.12, .34));
    float glow = smoothstep(1.3, 0., length(uv - vec2(1.05, 1.0)));
    vec3 wall = uDusk * (.86 + .1 * plaster + .04 * fine) + uApricot * .07 * glow;
    vec3 pc = mix(uMint, uApricot, tone) * (.9 + .1 * ridge);
    float sh = clamp(1. + 1.5 * (dot(N, L2) - L2.z), .62, 1.35);
    float spec = pow(max(dot(N, normalize(L2 + vec3(0., 0., 1.))), 0.), 40.) * .3;
    vec3 dusk = mix(wall, pc * sh * (.8 + .25 * glow) + spec * uApricot, paint);
    // the wall's thickness shades the inside of the cut on the light side
    float inner = smoothstep(.72, 1., e) * max(dot(dir, Ls), 0.);
    dusk *= 1. - .5 * inner * shut;
    col = mix(col, dusk, hole);
  }

  // the window is a cut too: the lintel casts a shadow, the left jamb a thinner one
  float top = 1. - smoothstep(uCut.x, uCut.x + 56., css.y);
  float left = 1. - smoothstep(0., 26., css.x);
  float above = step(uCut.x - 1., css.y);
  col *= 1. - .3 * top * above - .14 * left;
  float sill = uRes.y / uDpr - uCut.y;
  col *= 1. - .1 * smoothstep(sill - 20., sill, css.y);

  vec3 outc = toSrgb(col);
  outc += (mk_h21(gl_FragCoord.xy + fract(uTime * 7.) * 97.) - .5) * .018;
  fragColor = vec4(outc, 1.);
}
`

const FONT = `"Avenir Next Condensed","Futura","Helvetica Neue","Arial Narrow",Impact,sans-serif`

/** Where the window rests on the mural: the readable headline lives here (mural css px). */
interface Home {
  x: number
  y: number
  w: number
  h: number
}

/**
 * Paints the mural's letter fields: red = first colour, green = second. The headline is laid out
 * to fit the home rectangle (the cut between lintel and sill when the window rests), as large as
 * the rectangle allows: three stacked rows on tall/narrow cuts, two rows on wide ones, whichever
 * gives the bigger letters. The rest of the wall (disc, plumb line, plinth) is read by moving.
 * Returns the first letter's centre in mural px.
 */
function paintMural(
  mw: number,
  mh: number,
  home: Home,
  lines: [string, string, string],
  label: string,
  stack: boolean,
) {
  // a tall mural on a phone stays inside the texture limit of small GPUs
  const s = Math.min(2048 / mw, 3072 / mh)
  const TW = Math.round(mw * s)
  const TH = Math.max(256, Math.round(mh * s))
  const c = document.createElement("canvas")
  c.width = TW
  c.height = TH
  const ctx = c.getContext("2d")
  const fallback = { x: home.x + home.w * 0.1, y: home.y + home.h * 0.3 }
  if (!ctx) return { canvas: c, anchor: fallback }
  ctx.fillStyle = "#000"
  ctx.fillRect(0, 0, TW, TH)
  ctx.globalCompositeOperation = "lighter"
  ctx.textBaseline = "alphabetic"
  const RED = "red"
  const GREEN = "lime"
  const hx = home.x * s
  const hy = home.y * s
  const hw = home.w * s
  const hh = home.h * s

  // measure at 100 texture px, everything below is linear in the base size F
  const m = lines.map((t) => {
    ctx.font = `800 100px ${FONT}`
    const r = ctx.measureText(t)
    return {
      w: r.width / 100,
      a: (r.actualBoundingBoxAscent || 72) / 100,
      d: (r.actualBoundingBoxDescent || 0) / 100,
    }
  }) as [{ w: number; a: number; d: number }, ...{ w: number; a: number; d: number }[]]
  const [m1, m2, m3] = [m[0], m[1]!, m[2]!]
  const R2 = 0.56 // the middle line, in the second colour, is smaller
  const GAP = 0.09
  const DIM = 0.36 // dimension line row above the headline
  // A: three rows
  const aH = DIM + m1.a + m1.d + GAP + R2 * (m2.a + m2.d) + GAP + m3.a + m3.d
  const aW = Math.max(m1.w, R2 * m2.w + 0.5, m3.w)
  const fA = Math.min(hh / aH, hw / aW)
  // B: line 1 and the small line 2 share the first row (shared baseline)
  const bAsc = Math.max(m1.a, R2 * m2.a)
  const bH = DIM + bAsc + Math.max(m1.d, R2 * m2.d) + GAP + m3.a + m3.d
  const bW = Math.max(m1.w + 0.22 + R2 * m2.w, m3.w)
  const fB = Math.min(hh / bH, hw / bW)
  const two = !stack && fB > fA * 1.04
  const F = two ? fB : fA
  const blockW = (two ? bW : aW) * F
  const blockH = (two ? bH : aH) * F
  const x0 = hx + (hw - blockW) / 2
  let y = hy + (hh - blockH) / 2
  // the field's softness follows the letter size (with a floor in css px), so the brushed edges
  // and the thin strokes read the same from a phone to a 4K screen
  ctx.filter = `blur(${Math.max(2.5 * s, Math.min(F * 0.02, 7 * s)).toFixed(2)}px)`

  // the painted dimension line, the 1:50 note
  const dimY = y + DIM * F * 0.4
  const lw = Math.max(9 * s, F * 0.05)
  const tick = F * 0.16
  const dimW = blockW * ((F * 0.3) / s >= 40 ? (two ? 0.42 : 0.5) : 0.72)
  ctx.fillStyle = GREEN
  ctx.fillRect(x0, dimY - lw / 2, dimW, lw)
  ctx.fillRect(x0 - lw / 2, dimY - tick / 2, lw, tick)
  ctx.fillRect(x0 + dimW - lw / 2, dimY - tick / 2, lw, tick)
  ctx.fillStyle = RED
  // the label keeps its counters open: no thinner than the field's softness allows
  // (below ~40 css px the painted figures fill in, so small screens keep only the line)
  if ((F * 0.3) / s >= 40) {
    ctx.font = `800 ${F * 0.3}px ${FONT}`
    ctx.textAlign = "left"
    ctx.fillText(label, x0 + dimW + F * 0.12, dimY + F * 0.108)
  }
  y += DIM * F

  ctx.textAlign = "left"
  ctx.fillStyle = RED
  ctx.font = `800 ${F}px ${FONT}`
  let base1: number
  if (two) {
    base1 = y + bAsc * F
    ctx.fillText(lines[0], x0, base1)
    ctx.fillStyle = GREEN
    ctx.font = `800 ${F * R2}px ${FONT}`
    ctx.textAlign = "right"
    ctx.fillText(lines[1], x0 + blockW, base1)
    y = base1 + Math.max(m1.d, R2 * m2.d) * F + GAP * F
  } else {
    base1 = y + m1.a * F
    ctx.fillText(lines[0], x0, base1)
    y = base1 + m1.d * F + GAP * F
    ctx.fillStyle = GREEN
    ctx.font = `800 ${F * R2}px ${FONT}`
    ctx.textAlign = "right"
    ctx.fillText(lines[1], x0 + blockW, y + R2 * m2.a * F)
    y += R2 * (m2.a + m2.d) * F + GAP * F
  }
  ctx.fillStyle = RED
  ctx.font = `800 ${F}px ${FONT}`
  ctx.textAlign = "left"
  ctx.fillText(lines[2], x0, y + m3.a * F)

  // the wall beyond the window, found by moving it: the sun disc, a plumb line, a plinth
  const u = Math.min(hw, hh)
  ctx.fillStyle = GREEN
  ctx.beginPath()
  ctx.arc(hx + hw + u * 0.52, hy + hh * 0.36, u * 0.26, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = RED
  const px = hx - u * 0.22
  ctx.fillRect(px - lw / 2, hy - u * 0.1, lw, hh + u * 0.2)
  ctx.fillRect(px - tick / 2, hy - u * 0.1 - lw / 2, tick, lw)
  ctx.fillRect(px - tick / 2, hy + hh + u * 0.1 - lw / 2, tick, lw)
  ctx.fillStyle = GREEN
  ctx.fillRect(hx - u * 0.1, hy + hh + u * 0.2, hw * 0.62, u * 0.07)

  const anchor = { x: (x0 + m1.w * F * 0.12) / s, y: (base1 - m1.a * F * 0.5) / s }
  return { canvas: c, anchor }
}

/**
 * Virtual window path for `simulate`, in units of the margin around home (-1..1): it rests on the
 * headline, drags out to the wall beyond, swings back. Pauses let the spring settle.
 */
const SIM_KEYS: [number, number, number][] = [
  [0, 0, 0],
  [1.2, 0, 0],
  [1.9, 0.7, -0.25],
  [2.8, 0.7, -0.25],
  [3.5, -0.6, 0.35],
  [4.4, -0.6, 0.35],
  [5.2, 0, 0],
  [7.4, 0, 0],
  [8.2, 0.45, 0.55],
  [9.2, 0.45, 0.55],
  [10.0, 0, 0],
  [12.4, 0, 0],
]
const SIM_PERIOD = 12.4
function simAt(t: number): [number, number] {
  const tt = t % SIM_PERIOD
  for (let i = 1; i < SIM_KEYS.length; i++) {
    const a = SIM_KEYS[i - 1]!
    const b = SIM_KEYS[i]!
    if (tt <= b[0]) {
      const u = (tt - a[0]) / Math.max(b[0] - a[0], 1e-3)
      const k = u < 0.5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2
      return [a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]
    }
  }
  return [SIM_KEYS[0]![1], SIM_KEYS[0]![2]]
}

interface GLState {
  renderer: Renderer
  program: Program
  mesh: Mesh
  mw: number
  mh: number
  anchor: { x: number; y: number }
  /** The window's resting offset on the mural (the headline is laid out for it). */
  homeOff: { x: number; y: number }
  cut: [number, number]
  drawStatic?: () => void
}

export function Casement({
  colors: colorsProp,
  lines = ["Bigger", "than the", "window."],
  label = "1 : 50",
  intensity: intensityProp,
  simulate = false,
  onWindow,
  seed = 3,
  className,
  style,
  children,
  temperament,
  preset = "straw",
  speed: speedProp,
}: CasementProps) {
  const fx = resolveFx(PRESETS, preset, temperament, { colors: colorsProp, speed: speedProp })
  const colors = fx.colors
  const intensity = intensityProp ?? 1 * fx.intensity
  const rootRef = useRef<HTMLDivElement>(null)
  const hostRef = useRef<HTMLDivElement>(null)
  const glRef = useRef<GLState | null>(null)
  const reduced = usePrefersReducedMotion()
  const active = useActive(rootRef)
  const pointer = useEffectPointer(rootRef, { path: VERTICAL, speed: fx.speed })
  const onWindowRef = useRef(onWindow)
  onWindowRef.current = onWindow
  const sim = useRef({ t: 0 })
  const st = useRef({
    off: { x: 0, y: 0 },
    offV: { x: 0, y: 0 },
    snapped: false,
    ptr: { x: 0, y: 0 },
    target: { x: -1, y: -1 },
    prev: { x: 0, y: 0 },
    vel: { x: 0, y: 0 },
    hasPtr: false,
    pressAt: -10,
    clock: 0,
    rest: null as { x: number; y: number } | null,
  })

  const reducedRef = useRef(reduced)
  reducedRef.current = reduced
  const colorKey = colors.join("|")
  const linesKey = lines.join("|")

  useEffect(() => {
    const host = hostRef.current
    const root = rootRef.current
    if (!host || !root) return
    let renderer: Renderer
    try {
      renderer = new Renderer({
        dpr: Math.min(window.devicePixelRatio || 1, 1.75),
        alpha: false,
        antialias: false,
        depth: false,
      })
    } catch {
      return
    }
    if (!renderer.isWebgl2) return
    const gl = renderer.gl
    const canvas = gl.canvas
    canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block"
    canvas.setAttribute("aria-hidden", "true")
    host.appendChild(canvas)

    const cols = colors.map(toLinear)
    const tex = new Texture(gl, {
      generateMipmaps: false,
      minFilter: gl.LINEAR,
      magFilter: gl.LINEAR,
      wrapS: gl.CLAMP_TO_EDGE,
      wrapT: gl.CLAMP_TO_EDGE,
      flipY: false,
    })
    const program = new Program(gl, {
      vertex: VERT,
      fragment: FRAG,
      uniforms: {
        uTex: { value: tex },
        uRes: { value: [1, 1] },
        uDpr: { value: 1 },
        uOff: { value: [0, 0] },
        uMural: { value: [1, 1] },
        uPtr: { value: [0, 0] },
        uAxis: { value: [1, 0] },
        uStretch: { value: 1 },
        uRad: { value: [200, 160] },
        uOpen: { value: 0 },
        uGrow: { value: 1 },
        uTime: { value: 0 },
        uCut: { value: [0, 0] },
        uSeed: { value: seed },
        uStraw: { value: cols[0] ?? [1, 1, 1] },
        uUltra: { value: cols[1] ?? [0, 0, 1] },
        uTomato: { value: cols[2] ?? [1, 0, 0] },
        uDusk: { value: cols[3] ?? [0.1, 0, 0.2] },
        uMint: { value: cols[4] ?? [0, 1, 0.5] },
        uApricot: { value: cols[5] ?? [1, 0.6, 0.3] },
      },
    })
    const mesh = new Mesh(gl, { geometry: new Triangle(gl), program })
    const state: GLState = {
      renderer,
      program,
      mesh,
      mw: 0,
      mh: 0,
      anchor: { x: 0, y: 0 },
      homeOff: { x: 0, y: 0 },
      cut: [0, 0],
    }
    glRef.current = state

    let muralKey = ""
    const size = () => {
      const vw = root.clientWidth
      const vh = root.clientHeight
      // a phone or a tall card: the headline stacks in three rows and the oval shrinks
      const tall = vw <= 760 && vw / vh < 0.9
      renderer.dpr = Math.min(window.devicePixelRatio || 1, 1.75)
      renderer.setSize(vw, vh)
      program.uniforms.uRes!.value = [gl.drawingBufferWidth, gl.drawingBufferHeight]
      program.uniforms.uDpr!.value = renderer.dpr
      // the cut between lintel and sill
      const rr = root.getBoundingClientRect()
      const topEl = root.querySelector<HTMLElement>('[data-wall="top"]')
      const botEl = root.querySelector<HTMLElement>('[data-wall="bottom"]')
      const t = topEl ? topEl.getBoundingClientRect().bottom - rr.top : 0
      const b = botEl ? rr.bottom - botEl.getBoundingClientRect().top : 0
      state.cut = [Math.max(0, t), Math.max(0, b)]
      program.uniforms.uCut!.value = state.cut
      // mural: the screen, but always clearly bigger than the window
      const sw = window.screen.width || vw
      const sh = window.screen.height || vh
      const mw = Math.round(Math.max(sw, vw * 1.6))
      const mh = Math.round(Math.max(sh, vh * 1.5))
      // home: where a maximised window's content sits (centred, under the browser chrome)
      const hox = (mw - vw) / 2
      const hoy = Math.min(mh - vh, (mh - sh) / 2 + Math.max(0, sh - vh))
      state.homeOff = { x: hox, y: hoy }
      // the headline's box inside the cut, with container-relative padding
      const cutH = Math.max(80, vh - state.cut[0] - state.cut[1])
      const padX = tall ? vw * 0.04 : Math.min(Math.max(16, vw * 0.045), 96)
      const padY = Math.min(Math.max(12, cutH * 0.07), 72)
      const home = {
        x: hox + padX,
        y: hoy + state.cut[0] + padY,
        w: vw - padX * 2,
        h: cutH - padY * 2,
      }
      const key = [mw, mh, home.x, home.y, home.w, home.h].map(Math.round).join("x")
      if (key !== muralKey) {
        muralKey = key
        const { canvas: mc, anchor } = paintMural(mw, mh, home, lines, label, tall)
        tex.image = mc
        tex.needsUpdate = true
        state.mw = mw
        state.mh = mh
        state.anchor = anchor
        program.uniforms.uMural!.value = [mw, mh]
      }
      const r = Math.min(vh * 0.3, vw * (tall ? 0.26 : 0.36))
      program.uniforms.uRad!.value = [r * 1.22, r]
      if (reducedRef.current) drawStatic()
    }
    const drawStatic = () => {
      const vw = root.clientWidth
      const vh = root.clientHeight
      // the resting view: the whole headline, the oval on its first letter
      const ox = state.homeOff.x
      const oy = state.homeOff.y
      const rad = program.uniforms.uRad!.value as number[]
      const px = Math.min(Math.max(state.anchor.x - ox, rad[0]! * 0.7), vw - rad[0]! * 0.7)
      const py = Math.min(Math.max(state.anchor.y - oy, rad[1]! * 0.7), vh - rad[1]! * 0.7)
      program.uniforms.uOff!.value = [ox, oy]
      program.uniforms.uPtr!.value = [px, py]
      program.uniforms.uStretch!.value = 1
      program.uniforms.uOpen!.value = 0
      renderer.render({ scene: mesh })
      onWindowRef.current?.({ x: ox, y: oy, w: vw, h: vh, mw: state.mw, mh: state.mh })
    }
    state.drawStatic = drawStatic
    const ro = new ResizeObserver(size)
    ro.observe(root)
    size()
    let cancelled = false
    void document.fonts?.ready.then(() => {
      if (cancelled) return
      muralKey = ""
      size()
    })
    return () => {
      cancelled = true
      ro.disconnect()
      glRef.current = null
      canvas.remove()
      gl.getExtension("WEBGL_lose_context")?.loseContext()
    }
  }, [colorKey, linesKey, label, seed])

  useEffect(() => {
    if (reduced) glRef.current?.drawStatic?.()
  }, [reduced])

  // press: the hand position comes from useEffectPointer; a tap (never the start of a scroll) opens
  useEffect(() => {
    const root = rootRef.current
    if (!root) return
    const s = st.current
    let touched = false
    const press = (e: Event) => {
      const t = e.target as Element | null
      if (t?.closest("a,button,input,textarea,select,label")) return
      s.pressAt = s.clock
    }
    const down = (e: PointerEvent) => {
      touched = e.pointerType === "touch"
      if (!touched) press(e)
    }
    const click = (e: MouseEvent) => {
      if (touched) press(e)
    }
    root.addEventListener("pointerdown", down)
    root.addEventListener("click", click)
    return () => {
      root.removeEventListener("pointerdown", down)
      root.removeEventListener("click", click)
    }
  }, [])

  useFrame(
    active && !reduced,
    (time, dt) => {
      const g = glRef.current
      const root = rootRef.current
      if (!g || !root || !g.mw) return
      const s = st.current
      s.clock = time
      const { program, renderer, mesh } = g
      const vw = root.clientWidth
      const vh = root.clientHeight
      const k = Math.max(0, Math.min(1.5, intensity))

      // where the window's content sits on the mural
      const input = pointer.current
      let tx: number
      let ty: number
      if (input.touch) {
        // a phone has no window to drag: the wall rests on the headline
        tx = g.homeOff.x
        ty = g.homeOff.y
      } else if (simulate) {
        sim.current.t += dt
        const [sx, sy] = simAt(sim.current.t)
        tx = Math.min(Math.max(g.homeOff.x + sx * (g.mw - vw) * 0.5, 0), g.mw - vw)
        ty = Math.min(Math.max(g.homeOff.y + sy * (g.mh - vh) * 0.5, 0), g.mh - vh)
      } else {
        const sw = window.screen.width || vw
        const sh = window.screen.height || vh
        const page = document.documentElement
        const cx = window.screenX + Math.max(0, (window.outerWidth - page.clientWidth) / 2)
        const cy = window.screenY + Math.max(0, window.outerHeight - page.clientHeight)
        if (vw >= page.clientWidth - 1 && vh >= page.clientHeight - 1) {
          // the effect fills the window: the mural is pinned to the physical screen
          tx = cx - (sw - g.mw) / 2
          ty = cy - (sh - g.mh) / 2
        } else {
          // in a card the root is not the window: it opens on the headline and moving reads the rest
          s.rest ??= { x: cx, y: cy }
          tx = Math.min(Math.max(g.homeOff.x + cx - s.rest.x, 0), g.mw - vw)
          ty = Math.min(Math.max(g.homeOff.y + cy - s.rest.y, 0), g.mh - vh)
        }
      }
      if (!s.snapped) {
        s.off.x = tx
        s.off.y = ty
        s.snapped = true
      }
      // the picture lags behind the frame, swings once and settles
      const stiff = 46
      const damp = 9.5 + (1 - k) * 6
      const steps = 3
      const h = dt / steps
      for (let i = 0; i < steps; i++) {
        s.offV.x += (stiff * (tx - s.off.x) - damp * s.offV.x) * h
        s.offV.y += (stiff * (ty - s.off.y) - damp * s.offV.y) * h
        s.off.x += s.offV.x * h
        s.off.y += s.offV.y * h
      }

      // pointer: follows at once, velocity smoothed for the stretch
      if (input.inside) {
        s.target.x = input.x * vw
        s.target.y = input.y * vh
      } else if (!s.hasPtr) {
        s.target.x = vw * 0.62
        s.target.y = vh * 0.42
      }
      if (!s.hasPtr) {
        s.hasPtr = input.inside
        s.ptr.x = s.target.x
        s.ptr.y = s.target.y
        s.prev.x = s.ptr.x
        s.prev.y = s.ptr.y
      }
      const kp = 1 - Math.exp(-32 * dt)
      s.ptr.x += (s.target.x - s.ptr.x) * kp
      s.ptr.y += (s.target.y - s.ptr.y) * kp
      const ix = (s.ptr.x - s.prev.x) / Math.max(dt, 1e-3)
      const iy = (s.ptr.y - s.prev.y) / Math.max(dt, 1e-3)
      s.prev.x = s.ptr.x
      s.prev.y = s.ptr.y
      const kv = 1 - Math.exp(-10 * dt)
      s.vel.x += (ix - s.vel.x) * kv
      s.vel.y += (iy - s.vel.y) * kv
      const sp = Math.hypot(s.vel.x, s.vel.y)
      const stretch = 1 + Math.min(sp / 1600, 0.75) * k
      const axis = sp > 1 ? [s.vel.x / sp, s.vel.y / sp] : [1, 0]

      // press: the oval opens to the whole window for a second
      const el = time - s.pressAt
      let open = 0
      if (el >= 0 && el < 1.55) {
        const ease = (u: number) => 1 - (1 - u) ** 3
        const inout = (u: number) => (u < 0.5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2)
        open = el < 0.38 ? ease(el / 0.38) : el < 1.0 ? 1 : 1 - inout((el - 1.0) / 0.55)
      }
      const rad = program.uniforms.uRad!.value as number[]
      const diag = Math.hypot(vw, vh) * 1.15
      const grow = 1 + open * (diag / Math.min(rad[0]!, rad[1]!))

      program.uniforms.uOff!.value = [s.off.x, s.off.y]
      program.uniforms.uPtr!.value = [s.ptr.x, s.ptr.y]
      program.uniforms.uAxis!.value = axis
      program.uniforms.uStretch!.value = 1 + (stretch - 1) * (1 - open)
      program.uniforms.uGrow!.value = grow
      program.uniforms.uOpen!.value = open
      program.uniforms.uTime!.value = time
      renderer.render({ scene: mesh })
      onWindowRef.current?.({ x: s.off.x, y: s.off.y, w: vw, h: vh, mw: g.mw, mh: g.mh })
    },
    fx.speed,
  )

  return (
    <div
      ref={rootRef}
      className={className ? `casement-root ${className}` : "casement-root"}
      style={{
        position: "relative",
        containerType: "size",
        overflow: "hidden",
        background: colors[0],
        ...style,
      }}
    >
      <style>{`:where(.casement-root){width:100%;height:100cqh}`}</style>
      <div ref={hostRef} aria-hidden="true" style={{ position: "absolute", inset: 0 }} />
      {children}
    </div>
  )
}
