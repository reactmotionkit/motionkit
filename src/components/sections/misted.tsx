"use client"

import type * as OglModule from "ogl"
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from "react"

import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion"
import { colorToRgb } from "@/lib/fx-color"
import { GLSL_GRAIN, GLSL_NOISE, GLSL_OKLAB } from "@/lib/fx-glsl"
import {
  cappedDpr,
  createSmoothedPointer,
  useActive,
  useEffectPointer,
  useFrame,
  type EffectPointer,
} from "@/lib/fx-runtime"
import { useLazyGraphics } from "@/lib/section-runtime"
import { cn } from "@/lib/utils"

/**
 * Misted: testimonials written with a fingertip on a steamed-over window. The city behind the glass
 * is only a pale mist; each letter is a clear stroke through which the towers show sharp and dark.
 * The hand is a palm: it wipes a clear path that trails it with weight and mists back from its
 * edges, leaving droplet beads at the rim and a few runs. "Water on the stones" rolls steam up from
 * the sill, closing every letter, and the next guest's line is written left to right.
 */

/** `pane`: one window. `triptych`: three panes divided by cedar mullions, three guests at once.
 * `porthole`: a round window for one short line, for sidebars. */
export type MistedVariant = "pane" | "triptych" | "porthole"

export interface MistedTestimonial {
  /** What the guest wrote on the glass. Keep it under ~24 words: it is written with a finger. */
  quote: string
  /** Guest's name, printed on the locker tag. */
  name: string
  /** Locker number on the tag, e.g. "214". */
  locker?: string
  /** One line of context under the name, e.g. "Tuesdays since 2023". */
  detail?: string
}

/** Every text of the section. Missing keys fall back to `MISTED_DEFAULT_CONTENT`. */
export interface MistedContent {
  /** The notes on the glass, one per guest. Keep each under ~24 words: it is written with a finger. */
  testimonials: MistedTestimonial[]
  /** Section heading, set small on the sill. */
  title: ReactNode
  /** Brand burnt into the sill, e.g. "Onsu 31F"; `null` hides it. */
  brand: ReactNode
  /** Next button (the ladle). */
  next: string
  /** Small line under the next label; `""` hides it. */
  nextHint: string
  /** Previous button. */
  previous: string
  /** Position line, given the 1-based numbers on the glass and the total. */
  position: (shown: number[], total: number) => string
  /** Prefix of the locker number on the tag. */
  locker: string
  /** Accessible name of the window. */
  window: string
}

export interface MistedColors {
  /** Lit windows; tints the warm patches in the mist. */
  amber: string
  /** Frame and sill wood. */
  cedar: string
  /** Deep tone of the city seen through the letters. */
  cobalt: string
  /** Colour of the condensation. */
  mist: string
  /** Text on the sill. */
  ink: string
  /** Mercury of the thermometer. */
  mercury: string
}

export interface MistedProps {
  variant?: MistedVariant
  /** Texts and testimonials; each key replaces the default copy. */
  content?: Partial<MistedContent>
  colors?: Partial<MistedColors>
  /**
   * The view behind the window (URL). Any photograph works (the mist and the letters keep their
   * contrast); dusk cities with lit windows work best. Without it, a dusk gradient in `cobalt` and
   * `amber` stands behind the glass.
   */
  image?: string
  /** Part of the image used: `bottom` crops the foreground (0..1 of the height), `x`/`y` place the crop. */
  imageFrame?: { bottom?: number; x?: number; y?: number }
  /** Temperature on the thermometer; each ladle adds 2 °C, which fade back. */
  temperature?: number
  /** Starting guest (0-based). */
  defaultIndex?: number
  onIndexChange?: (index: number) => void
  className?: string
  style?: CSSProperties
}

export const MISTED_DEFAULT_TESTIMONIALS: MistedTestimonial[] = [
  {
    quote: "I came for the view. I stay for the ten minutes when you can't see it.",
    name: "Jiwoo H.",
    locker: "214",
    detail: "Tuesdays since 2023",
  },
  {
    quote:
      "My phone is in a locker thirty-one floors above my inbox. Nothing else in Seoul does that for eighteen thousand won.",
    name: "Daniel O.",
    locker: "087",
    detail: "Lunch hour, from the office on Yeonmu-jang",
  },
  {
    quote: "Third round, cold plunge, barley tea. I slept nine hours.",
    name: "Mirae P.",
    locker: "151",
    detail: "After night shifts at the hospital",
  },
  {
    quote:
      "Mr. Seo pours the first ladle at 86 and the second at 90. You could set a watch by him.",
    name: "Lena V.",
    locker: "118",
    detail: "Two winters, visiting from Leipzig",
  },
  {
    quote:
      "Snow falling past the 31st floor while I sat on the top bench. My grandmother in Tampere would approve.",
    name: "Aino L.",
    locker: "266",
    detail: "Sundays, the 7 am benches",
  },
]

export const MISTED_DEFAULT_CONTENT: MistedContent = {
  testimonials: MISTED_DEFAULT_TESTIMONIALS,
  title: "Written on the window by our regulars",
  brand: "Onsu 31F",
  next: "Water on the stones",
  nextHint: "next guest",
  previous: "The guest before",
  position: (shown, total) =>
    shown.length === 1
      ? `guest ${shown[0]} of ${total}`
      : `guests ${shown.slice(0, -1).join(", ")} and ${shown[shown.length - 1]} of ${total}`,
  locker: "No.",
  window: "Notes written on the window",
}

export const MISTED_DEFAULT_COLORS: MistedColors = {
  amber: "oklch(0.80 0.14 70)",
  cedar: "oklch(0.66 0.08 60)",
  cobalt: "oklch(0.36 0.10 255)",
  mist: "oklch(0.92 0.015 230)",
  ink: "oklch(0.22 0.03 255)",
  mercury: "oklch(0.58 0.17 35)",
}

// ---------------------------------------------------------------------------------------------
// Timing (the concept's numbers: steam 900 ms, writing 1.4 s, mist back ~5 s)

const ROLL_S = 0.9
const WRITE_S = 1.4
const FADE_S = 0.2
const MIST_BACK_PER_S = 0.12
const WIPE_SCALE = 0.5
const MAX_DRIPS = 6
const MAX_RUNS = 8

// ---------------------------------------------------------------------------------------------
// Shaders

const VERT = /* glsl */ `
attribute vec2 position;
attribute vec2 uv;
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = vec4(position, 0., 1.); }
`

// Wipe buffer: 1 = clear glass. Decays uniformly; the brush is soft, so the edges close first.
const WIPE_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D uPrev;
uniform vec2 uSize;
uniform vec2 uA;
uniform vec2 uB;
uniform float uR;
uniform float uOn;
uniform float uDecay;
uniform float uSeed;
uniform float uRoll;
uniform vec4 uRuns[${MAX_RUNS}];
varying vec2 vUv;
float hsh(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float seg(vec2 p, vec2 a, vec2 b){
  vec2 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-4), 0., 1.);
  return length(pa - ba * h);
}
void main(){
  vec2 px = vUv * uSize;
  float v = texture2D(uPrev, vUv).r;
  // stochastic rounding keeps an 8-bit buffer decaying smoothly
  v -= uDecay + (hsh(px + uSeed) - .5) / 255.;
  vec2 k = vec2(1., 1.3); // a palm is wider than it is tall
  float d = seg(px * k, uA * k, uB * k);
  v = max(v, smoothstep(uR, uR * .3, d) * uOn);
  for (int i = 0; i < ${MAX_RUNS}; i++) {
    vec4 r = uRuns[i];
    if (r.w > 0.) v = max(v, smoothstep(r.w, 0., seg(px, r.xy, vec2(r.x, r.z))));
  }
  float yb = vUv.y;
  float shut = 1. - smoothstep(uRoll - .2, uRoll, yb);
  v *= 1. - shut * .3;
  gl_FragColor = vec4(clamp(v, 0., 1.), 0., 0., 1.);
}
`

const FINAL_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D uPhoto;
uniform sampler2D uBlur;
uniform sampler2D uOld;
uniform sampler2D uNew;
uniform sampler2D uWipe;
uniform vec2 uRes;
uniform float uDpr;
uniform vec4 uFit;
uniform float uProg;
uniform float uProgOld;
uniform float uOldK;
uniform float uNewK;
uniform float uRoll;
uniform float uTime;
uniform vec4 uDripNew[${MAX_DRIPS}];
uniform vec4 uDripOld[${MAX_DRIPS}];
uniform vec4 uHeads[${MAX_RUNS}];
uniform vec4 uRects[3];
uniform vec3 uMistC;
uniform vec3 uAmberC;
uniform vec3 uCobaltC;
varying vec2 vUv;
${GLSL_NOISE}
${GLSL_OKLAB}
${GLSL_GRAIN}
vec3 toLab(vec3 c){ return mk_linToOklab(mk_toLin(c)); }
vec3 fromLab(vec3 c){ return mk_toSrgb(mk_oklabToLin(c)); }
vec2 h22(vec2 p){ p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3))); return fract(sin(p) * 43758.5453); }
float h21(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 15731.7); }
// nearest droplet: x = distance, y = cell hash, zw = vector to its centre (cell units)
vec4 vor(vec2 p){
  vec2 i = floor(p), f = fract(p);
  float md = 9.; vec2 mo = vec2(0.); float mh = 0.;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(float(x), float(y));
    vec2 r = g + .15 + .7 * h22(i + g) - f;
    float d = dot(r, r);
    if (d < md) { md = d; mo = r; mh = h21(i + g); }
  }
  return vec4(sqrt(md), mh, mo);
}
vec2 imgUv(vec2 px){ return uFit.zw + vec2(px.x, uRes.y - px.y) * uFit.xy; }
vec3 sharpLab(vec2 px){ return toLab(texture2D(uPhoto, imgUv(px)).rgb); }
// the city through a wet clear stroke: never lighter than L 0.36, so every letter is dark on pale
vec3 throughLetter(vec3 s){
  vec3 c = s;
  c.x = min(s.x * .8, .36);
  vec3 cob = toLab(uCobaltC);
  c.yz = mix(s.yz, cob.yz, .3 * (1. - smoothstep(.12, .32, s.x)));
  return c;
}
float drip(vec2 px, vec4 d){
  // d: x, top (gl px), length, width
  if (d.z <= 0.) return 0.;
  float dy = d.y - px.y;
  float xw = d.x + sin(dy * .07 + d.x) * 1.1;
  float w = d.w * (1. - .4 * clamp(dy / max(d.z, 1.), 0., 1.));
  float body = (dy > -1. && dy < d.z) ? smoothstep(w, w - 1.3, abs(px.x - xw)) : 0.;
  vec2 head = vec2(d.x + sin(d.z * .07 + d.x) * 1.1, d.y - d.z);
  float hr = d.w * 1.7;
  float bead = smoothstep(hr, hr - 1.3, length((px - head) * vec2(1., .85)));
  return max(body, bead);
}
void main(){
  vec2 px = gl_FragCoord.xy / uDpr;
  vec2 tuv = vec2(px.x / uRes.x, 1. - px.y / uRes.y);
  vec3 sL = sharpLab(px);
  vec3 bL = toLab(texture2D(uBlur, imgUv(px)).rgb);
  float yb = px.y / uRes.y;

  // condensation: the blurred city lifted to L >= 0.86, chroma halved, tinted by the mist colour
  float n = fbm(vec3(px * .0035, 1.7));
  vec3 mistLab = toLab(uMistC);
  vec3 amberLab = toLab(uAmberC);
  vec3 m;
  // the towers stay as soft shapes; L >= 0.70 keeps every letter (L <= 0.36) above 4:1
  m.x = max(.70, mix(bL.x, .935, .52) + .012 * n + .02 * (1. - yb));
  vec2 ab = bL.yz * .72;
  float warm = smoothstep(.02, .07, bL.y + bL.z * .6);
  ab = mix(ab, mistLab.yz, .3);
  ab = mix(ab, amberLab.yz * .45, warm * .5);
  m.yz = ab;
  // fine droplets of the fog itself
  vec4 fd = vor(px / 2.6);
  m.x += .016 * (smoothstep(.5, .12, fd.x) - .35);

  // steam rolling up from the sill
  float front = uRoll * 1.35 - .1;
  float yN = yb + (n - .0) * .06;
  float shut = 1. - smoothstep(front - .2, front, yN);
  float crest = smoothstep(front - .22, front - .05, yN) * (1. - smoothstep(front - .05, front + .02, yN));
  m.x += .025 * crest * step(.001, uRoll) * step(uRoll, .999);

  // palm path: clear glass, beads at its rim
  float w = texture2D(uWipe, vUv).r;
  float wn = snoise(vec3(px * .045, 3.1)) * .5 + .5;
  float wv = w + (wn - .5) * .2;
  float clearW = smoothstep(.36, .6, wv);
  float rimW = smoothstep(.16, .34, wv) * (1. - smoothstep(.40, .56, wv));
  vec3 wc = sL;
  float floorK = 0.;
  for (int i = 0; i < 3; i++) {
    vec4 r = uRects[i];
    vec2 q = max(max(r.xy - px, px - r.zw), 0.);
    floorK = max(floorK, (1. - smoothstep(0., 56., length(q))) * step(.5, r.z - r.x));
  }
  // the pane has a history at rest: two old palm arcs and a few runs, half misted over, never
  // under the writing
  float asp = uRes.x / uRes.y;
  vec2 gh = vec2(px.x / uRes.y, 1. - yb);
  float en = snoise(vec3(px * .03, 7.3)) * .012;
  float arcA = abs(length(gh - vec2(.88 * asp, -.1)) - .5) + en;
  float arcB = abs(length(gh - vec2(.74 * asp, 1.36)) - .55) + en;
  float oldW = max(1. - smoothstep(.03, .055, arcA), 1. - smoothstep(.022, .044, arcB));
  float oldRim = (smoothstep(.022, .04, arcA) * (1. - smoothstep(.055, .08, arcA))) +
    (smoothstep(.016, .03, arcB) * (1. - smoothstep(.044, .064, arcB)));
  float oldRun = 0.;
  vec4 oldHead = vec4(0.);
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float rx = (.64 + .095 * fi + .02 * sin(fi * 3.1)) * uRes.x;
    float ry0 = (.12 + .2 * fract(fi * .618)) * uRes.y;
    float rl = (.1 + .1 * fract(fi * .377 + .2)) * uRes.y;
    float dy = (uRes.y - px.y) - ry0;
    float xw = rx + sin(dy * .06 + fi) * 1.2;
    float body = step(0., dy) * step(dy, rl) * smoothstep(1.8, .6, abs(px.x - xw));
    oldRun = max(oldRun, body);
    vec2 hp = vec2(rx + sin(rl * .06 + fi) * 1.2, uRes.y - ry0 - rl);
    float hd = length((px - hp) * vec2(1., .85));
    if (hd < 4.) oldHead = vec4(hp, 3.4, 1.);
  }
  float oldK = max(oldW, oldRun) * (1. - floorK);
  m = mix(m, vec3(max(mix(sL.x, m.x, .35), .70), mix(sL.yz, m.yz, .3)), oldK * .62);
  oldRim *= 1. - floorK;
  // near the writing a thin film stays, so letters keep their contrast inside a wipe
  wc.x = max(wc.x, .62 * floorK);
  wc = mix(wc, m, .06);

  // letters
  vec4 tN = texture2D(uNew, tuv);
  vec4 tO = texture2D(uOld, tuv);
  float oN = tN.g / max(tN.r, .004);
  float oO = tO.g / max(tO.r, .004);
  float wrN = clamp((uProg - oN) * 36., 0., 1.);
  float wrO = clamp((uProgOld - oO) * 36., 0., 1.);
  float visO = uOldK * (1. - shut);
  float mN = smoothstep(.32, .7, tN.r) * wrN * uNewK;
  float mO = smoothstep(.32, .7, tO.r) * wrO * visO;
  float rimL = max(
    smoothstep(.06, .2, tN.r) * (1. - smoothstep(.3, .5, tN.r)) * wrN * uNewK,
    smoothstep(.06, .2, tO.r) * (1. - smoothstep(.3, .5, tO.r)) * wrO * visO);

  float dr = 0.;
  for (int i = 0; i < ${MAX_DRIPS}; i++) {
    dr = max(dr, drip(px, uDripNew[i]) * uNewK);
    dr = max(dr, drip(px, uDripOld[i]) * visO);
  }
  float letter = max(mN, mO);

  vec3 col = m;
  col = mix(col, wc, clearW);

  // beads: at the rim of a wipe and along the edge of a stroke, small lenses with a dark rim
  // beads: mostly the colour of the fog, a hint of the city inverted in them, a darker lower rim
  float band = max(max(rimW, rimL * .35), oldRim * .3);
  vec4 bc = vor(px / 6.);
  float rad = .13 + .22 * fract(bc.y * 13.7);
  float has = step(fract(bc.y * 7.31) + .002, band * .95) * step(.01, band);
  float bead = smoothstep(rad, rad - .08, bc.x) * has;
  vec2 cen = px + bc.zw * 6.;
  vec3 lens = mix(col, sharpLab(cen + bc.zw * 6. * 1.6), .35);
  lens.x *= mix(1., .86, smoothstep(rad * .4, rad, bc.x) * smoothstep(-.2, .5, -bc.w / max(rad, .01)));
  col = mix(col, lens, bead);

  // larger beads resting on the fog, heavier toward the sill, sparse near the writing
  vec4 bb = vor(px / 15.);
  float dens = (.05 + .16 * smoothstep(.75, .0, yb) + .06 * (n * .5 + .5)) * (1. - floorK * .85);
  float rad2 = .08 + .13 * fract(bb.y * 9.3);
  float bead2 = smoothstep(rad2, rad2 - .04, bb.x) * step(fract(bb.y * 5.1) + .002, dens);
  vec3 lens2 = mix(col, sharpLab(px + bb.zw * 15. * 2.4), .4);
  lens2.x *= mix(1., .84, smoothstep(rad2 * .4, rad2, bb.x) * smoothstep(-.2, .5, -bb.w / max(rad2, .01)));
  col = mix(col, lens2, bead2);
  if (oldHead.w > 0.) {
    float d = length((px - oldHead.xy) * vec2(1., .85));
    vec3 c = mix(col, sharpLab(oldHead.xy - (px - oldHead.xy) * 1.5), .4);
    c.x *= mix(1., .82, smoothstep(oldHead.z * .4, oldHead.z, d));
    col = mix(col, c, smoothstep(oldHead.z, oldHead.z - 1.2, d) * (1. - floorK));
  }

  // run heads from the palm path
  for (int i = 0; i < ${MAX_RUNS}; i++) {
    vec4 h = uHeads[i];
    if (h.w > 0.) {
      float d = length((px - h.xy) * vec2(1., .85));
      float a = smoothstep(h.z, h.z - 1.2, d) * h.w;
      vec3 c = mix(col, sharpLab(h.xy - (px - h.xy) * 1.5), .45);
      c.x *= mix(1., .8, smoothstep(h.z * .4, h.z, d));
      col = mix(col, c, a);
    }
  }

  col = mix(col, throughLetter(sL), letter);
  // runs below the strokes: clear glass, a step lighter than the writing
  vec3 runC = throughLetter(sL);
  runC.x = mix(runC.x, col.x, .3);
  col = mix(col, runC, dr * (1. - letter));
  vec3 rgb = fromLab(col) + grain(gl_FragCoord.xy, 3., .012);
  gl_FragColor = vec4(rgb, 1.);
}
`

// ---------------------------------------------------------------------------------------------
// Rasterising the quote: R = stroke coverage, G = writing order * coverage (so G/R survives the blur)

interface Drip {
  x: number
  y: number
  len: number
  w: number
  ord: number
  age: number
}
interface Raster {
  drips: Drip[]
  rects: number[]
}

function rasterize(glass: HTMLElement, canvas: HTMLCanvasElement, maxDrips: number): Raster {
  const g = glass.getBoundingClientRect()
  const W = Math.max(2, Math.round(g.width))
  const H = Math.max(2, Math.round(g.height))
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext("2d", { willReadFrequently: true })
  const drips: Drip[] = []
  const rects: number[] = []
  if (!ctx) return { drips, rects }
  ctx.fillStyle = "#000"
  ctx.fillRect(0, 0, W, H)
  const quotes = glass.querySelectorAll<HTMLElement>("[data-misted-quote]")
  type Box = {
    x: number
    top: number
    base: number
    w: number
    o0: number
    o1: number
    size: number
  }
  const boxes: Box[] = []
  quotes.forEach((q) => {
    const words = [...q.querySelectorAll<HTMLElement>("[data-misted-word]")]
    if (!words.length) return
    const cs = getComputedStyle(words[0]!)
    const size = parseFloat(cs.fontSize) || 40
    const font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`
    ctx.font = font
    const rs = words.map((el) => el.getBoundingClientRect())
    const total = rs.reduce((s, r) => s + r.width, 0) || 1
    let acc = 0
    let x0 = Infinity
    let y0 = Infinity
    let x1 = -Infinity
    let y1 = -Infinity
    // fingertip: fattened strokes, softened edge
    if ((ctx as { filter?: string }).filter !== undefined)
      ctx.filter = `blur(${Math.max(0.8, size * 0.012).toFixed(2)}px)`
    ctx.lineJoin = "round"
    ctx.lineCap = "round"
    // a fingertip: one even, round stroke about a finger wide
    ctx.lineWidth = size * 0.03
    words.forEach((el, i) => {
      const r = rs[i]!
      const text = el.textContent ?? ""
      const mt = ctx.measureText(text)
      const ascent = mt.fontBoundingBoxAscent || size * 0.8
      const x = r.left - g.left
      const top = r.top - g.top
      const base = top + ascent
      const o0 = acc / total
      acc += r.width
      const o1 = acc / total
      const grad = ctx.createLinearGradient(x, 0, x + Math.max(1, r.width), 0)
      grad.addColorStop(0, `rgb(255,${Math.round(o0 * 250)},0)`)
      grad.addColorStop(1, `rgb(255,${Math.round(o1 * 250)},0)`)
      ctx.fillStyle = grad
      ctx.strokeStyle = grad
      ctx.font = font
      ctx.textBaseline = "alphabetic"
      ctx.fillText(text, x, base)
      ctx.strokeText(text, x, base)
      boxes.push({ x, top, base, w: r.width, o0, o1, size })
      x0 = Math.min(x0, x)
      y0 = Math.min(y0, top)
      x1 = Math.max(x1, x + r.width)
      y1 = Math.max(y1, top + r.height)
    })
    if ((ctx as { filter?: string }).filter !== undefined) ctx.filter = "none"
    // rect in GL px (bottom-up)
    rects.push(x0, H - y1, x1, H - y0)
  })
  // drips hang from the lowest ink of the heaviest strokes (descenders and commas first)
  if (boxes.length && maxDrips > 0) {
    const data = ctx.getImageData(0, 0, W, H).data
    type Cand = { x: number; y: number; depth: number; ord: number; size: number }
    const cands: Cand[] = []
    for (const b of boxes) {
      const yEnd = Math.min(H - 1, Math.round(b.base + b.size * 0.45))
      for (let x = Math.round(b.x + 3); x < b.x + b.w - 3; x += 3) {
        for (let y = yEnd; y > b.top; y--) {
          if (data[(y * W + x) * 4]! > 215) {
            const ord = b.o0 + ((x - b.x) / Math.max(1, b.w)) * (b.o1 - b.o0)
            // only descenders (g, y, p, commas): a run starts below the baseline, in empty glass
            if (y - b.base > b.size * 0.14)
              cands.push({ x, y, depth: y - b.base, ord, size: b.size })
            break
          }
        }
      }
    }
    let seed = 7
    const rnd = () => {
      seed = (seed * 16807) % 2147483647
      return seed / 2147483647
    }
    cands.sort((a, b) => b.depth + rnd() * 6 - (a.depth + rnd() * 6))
    for (const c of cands) {
      if (drips.length >= maxDrips) break
      if (drips.some((d) => Math.abs(d.x - c.x) < c.size * 1.6)) continue
      const k = c.size / 66
      let len = (40 + rnd() * 80) * Math.max(0.6, k)
      // a run stops short of the next stroke below, so it never reads as a letter
      for (let y = Math.round(c.y + 4); y < Math.min(H - 1, c.y + len + 20); y++) {
        let ink = false
        for (let dx = -10; dx <= 10 && !ink; dx += 2) {
          const xx = Math.min(W - 1, Math.max(0, c.x + dx))
          if (data[(y * W + xx) * 4]! > 12) ink = true
        }
        if (ink) {
          len = y - c.y - 20
          break
        }
      }
      // and never inside another word's box
      for (const b of boxes) {
        if (c.x > b.x - 8 && c.x < b.x + b.w + 8 && b.top > c.y + 2 && b.top < c.y + len + 12)
          len = Math.min(len, b.top - c.y - 12)
      }
      if (len < 30) continue
      drips.push({
        x: c.x,
        y: H - (c.y + 1),
        len,
        w: Math.max(1.4, c.size * 0.028),
        ord: c.ord,
        age: 0,
      })
    }
  }
  return { drips, rects }
}

// ---------------------------------------------------------------------------------------------
// Engine

type Ogl = typeof OglModule

interface EngineOptions {
  image: string | undefined
  frame: { bottom: number; x: number; y: number }
  colors: MistedColors
  maxDrips: number
}

interface Engine {
  change: (reduced: boolean) => void
  frame: (t: number, dt: number, pointer: EffectPointer, ghostOn: number) => void
  still: () => void
  setOptions: (o: EngineOptions) => void
  dispose: () => void
}

interface Run {
  x: number
  y: number
  py: number
  v: number
  age: number
  r: number
}

/** Behind the glass when no image is given: a dusk sky from `cobalt` down to a glow of `amber`. */
function duskCanvas(colors: MistedColors): HTMLCanvasElement {
  const c = document.createElement("canvas")
  c.width = 384
  c.height = 256
  const g = c.getContext("2d")
  if (!g) return c
  const hex = (k: "cobalt" | "amber") =>
    `rgb(${colorToRgb(colors[k])
      .map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255))
      .join(",")})`
  const grad = g.createLinearGradient(0, 0, 0, c.height)
  grad.addColorStop(0, hex("cobalt"))
  grad.addColorStop(0.62, hex("cobalt"))
  grad.addColorStop(1, hex("amber"))
  g.fillStyle = grad
  g.fillRect(0, 0, c.width, c.height)
  return c
}

function createEngine(
  glass: HTMLElement,
  ogl: Ogl,
  opts: EngineOptions,
  onReady: () => void,
): Engine {
  const { Mesh, Program, Renderer, RenderTarget, Texture, Triangle } = ogl
  let o = opts
  const renderer = new Renderer({ dpr: 1, alpha: false, antialias: false, depth: false })
  const gl = renderer.gl
  const canvas = gl.canvas
  canvas.setAttribute("aria-hidden", "true")
  canvas.style.cssText =
    "position:absolute;inset:0;width:100%;height:100%;display:block;z-index:0;pointer-events:none;opacity:0;transition:opacity .5s"
  glass.prepend(canvas)

  const texOpts = {
    generateMipmaps: false,
    flipY: false,
    minFilter: gl.LINEAR,
    magFilter: gl.LINEAR,
    wrapS: gl.CLAMP_TO_EDGE,
    wrapT: gl.CLAMP_TO_EDGE,
  }
  const blank = document.createElement("canvas")
  blank.width = blank.height = 2
  const tPhoto = new Texture(gl, { ...texOpts, image: blank })
  const tBlur = new Texture(gl, { ...texOpts, image: blank })
  const cA = document.createElement("canvas")
  const cB = document.createElement("canvas")
  cA.width = cA.height = cB.width = cB.height = 2
  let tNew = new Texture(gl, { ...texOpts, image: cA })
  let tOld = new Texture(gl, { ...texOpts, image: cB })
  let cNew = cA
  let cOld = cB

  const tri = new Triangle(gl)
  const rtOpts = {
    width: 8,
    height: 8,
    depth: false,
    minFilter: gl.LINEAR,
    magFilter: gl.LINEAR,
  }
  let rtA = new RenderTarget(gl, rtOpts)
  let rtB = new RenderTarget(gl, rtOpts)

  const runsU = new Array<number>(MAX_RUNS * 4).fill(0)
  const headsU = new Array<number>(MAX_RUNS * 4).fill(0)
  const wipeU = {
    uPrev: { value: rtA.texture },
    uSize: { value: [8, 8] },
    uA: { value: [0, 0] },
    uB: { value: [0, 0] },
    uR: { value: 40 },
    uOn: { value: 0 },
    uDecay: { value: 0 },
    uSeed: { value: 0 },
    uRoll: { value: 0 },
    uRuns: { value: runsU },
  }
  const wipeProg = new Program(gl, {
    vertex: VERT,
    fragment: WIPE_FRAG,
    uniforms: wipeU,
    depthTest: false,
    depthWrite: false,
    cullFace: false,
  })
  const wipeMesh = new Mesh(gl, { geometry: tri, program: wipeProg })

  const dripNewU = new Array<number>(MAX_DRIPS * 4).fill(0)
  const dripOldU = new Array<number>(MAX_DRIPS * 4).fill(0)
  const rectsU = new Array<number>(12).fill(0)
  const u = {
    uPhoto: { value: tPhoto },
    uBlur: { value: tBlur },
    uOld: { value: tOld },
    uNew: { value: tNew },
    uWipe: { value: rtB.texture },
    uRes: { value: [1, 1] },
    uDpr: { value: 1 },
    uFit: { value: [1, 1, 0, 0] },
    uProg: { value: 0 },
    uProgOld: { value: 0 },
    uOldK: { value: 0 },
    uNewK: { value: 1 },
    uRoll: { value: 0 },
    uTime: { value: 0 },
    uDripNew: { value: dripNewU },
    uDripOld: { value: dripOldU },
    uHeads: { value: headsU },
    uRects: { value: rectsU },
    uMistC: { value: [1, 1, 1] },
    uAmberC: { value: [1, 1, 1] },
    uCobaltC: { value: [0, 0, 0] },
  }
  const finalProg = new Program(gl, {
    vertex: VERT,
    fragment: FINAL_FRAG,
    uniforms: u,
    depthTest: false,
    depthWrite: false,
    cullFace: false,
  })
  const finalMesh = new Mesh(gl, { geometry: tri, program: finalProg })

  let W = 1
  let H = 1
  let imgW = 1536
  let imgH = 1024
  let loaded = false
  let wroteOnce = false
  let pendingChange: boolean | null = null
  let dripsNew: Drip[] = []
  let dripsOld: Drip[] = []
  // phases
  let phase: "idle" | "roll" | "write" | "fade" = "idle"
  let phaseT = 0
  let lastStamp = -1e9
  let clock = 0
  const runs: Run[] = []
  const palm = createSmoothedPointer(5)
  let palmWasIn = false
  let travelled = 0
  let seedN = 1
  const rnd = () => {
    seedN = (seedN * 16807) % 2147483647
    return seedN / 2147483647
  }

  const applyColors = () => {
    u.uMistC.value = colorToRgb(o.colors.mist)
    u.uAmberC.value = colorToRgb(o.colors.amber)
    u.uCobaltC.value = colorToRgb(o.colors.cobalt)
  }
  applyColors()

  const fit = () => {
    const rw = imgW
    const rh = imgH * o.frame.bottom
    const scale = Math.max(W / rw, H / rh)
    const ox = (rw - W / scale) * o.frame.x
    const oy = (rh - H / scale) * o.frame.y
    u.uFit.value = [1 / (scale * imgW), 1 / (scale * imgH), ox / imgW, oy / imgH]
  }

  const writeDrips = (list: Drip[], target: number[], full: boolean) => {
    target.fill(0)
    list.slice(0, MAX_DRIPS).forEach((d, i) => {
      const len = full ? d.len : d.len * (1 - Math.exp(-Math.max(0, d.age) / 0.7))
      target[i * 4] = d.x
      target[i * 4 + 1] = d.y
      target[i * 4 + 2] = len
      target[i * 4 + 3] = d.w
    })
  }

  const swapTextures = () => {
    ;[tNew, tOld] = [tOld, tNew]
    ;[cNew, cOld] = [cOld, cNew]
    u.uNew.value = tNew
    u.uOld.value = tOld
  }

  const raster = () => {
    const r = rasterize(glass, cNew, o.maxDrips)
    tNew.image = cNew
    tNew.needsUpdate = true
    rectsU.fill(0)
    r.rects.slice(0, 12).forEach((v, i) => (rectsU[i] = v))
    return r.drips
  }

  const render = () => {
    renderer.render({ scene: finalMesh })
  }

  const clearWipe = () => {
    const make = () =>
      new RenderTarget(gl, {
        ...rtOpts,
        width: Math.max(2, Math.round(W * WIPE_SCALE)),
        height: Math.max(2, Math.round(H * WIPE_SCALE)),
      })
    for (const rt of [rtA, rtB]) {
      gl.deleteFramebuffer(rt.buffer)
      for (const tex of rt.textures) gl.deleteTexture(tex.texture)
    }
    rtA = make()
    rtB = make()
    wipeU.uSize.value = [rtA.width, rtA.height]
    u.uWipe.value = rtB.texture
  }

  const resize = () => {
    const r = glass.getBoundingClientRect()
    const nw = Math.max(2, Math.round(r.width))
    const nh = Math.max(2, Math.round(r.height))
    if (nw === W && nh === H) return false
    W = nw
    H = nh
    const dpr = Math.min(cappedDpr(2), 1.5)
    renderer.dpr = dpr
    renderer.setSize(W, H)
    u.uRes.value = [W, H]
    u.uDpr.value = dpr
    fit()
    clearWipe()
    return true
  }
  resize()

  const doChange = (reduced: boolean) => {
    if (!wroteOnce) {
      wroteOnce = true
      dripsNew = raster()
      u.uOldK.value = 0
      if (reduced) {
        u.uProg.value = 1.2
        dripsNew.slice(0, 4).forEach((d) => (d.age = 99))
        dripsNew = dripsNew.slice(0, 4)
        writeDrips(dripsNew, dripNewU, true)
        phase = "idle"
      } else {
        u.uProg.value = 0
        writeDrips(dripsNew, dripNewU, false)
        phase = "write"
        phaseT = 0
      }
      return
    }
    // what is on the glass now becomes the old layer, exactly as far as it was written
    u.uProgOld.value = u.uProg.value
    swapTextures()
    dripsOld = dripsNew
    writeDrips(dripsOld, dripOldU, false)
    dripsNew = raster()
    writeDrips(dripsNew, dripNewU, false)
    if (reduced) {
      dripsNew = dripsNew.slice(0, 4)
      dripsNew.forEach((d) => (d.age = 99))
      writeDrips(dripsNew, dripNewU, true)
      u.uProg.value = 1.2
      u.uRoll.value = 0
      u.uOldK.value = 1
      u.uNewK.value = 0
      phase = "fade"
      phaseT = 0
      fadeLoop()
      return
    }
    u.uProg.value = 0
    u.uOldK.value = 1
    u.uNewK.value = 1
    u.uRoll.value = 0
    phase = "roll"
    phaseT = 0
  }

  // reduced motion: a 200 ms cross-fade on its own rAF, no steam and no writing
  let fadeRaf = 0
  const fadeLoop = () => {
    cancelAnimationFrame(fadeRaf)
    const t0 = performance.now()
    const tick = (now: number) => {
      const k = Math.min(1, (now - t0) / 1000 / FADE_S)
      u.uOldK.value = 1 - k
      u.uNewK.value = k
      render()
      if (k < 1) fadeRaf = requestAnimationFrame(tick)
      else {
        fadeRaf = 0
        phase = "idle"
      }
    }
    fadeRaf = requestAnimationFrame(tick)
  }

  const img = new Image()
  img.crossOrigin = "anonymous"
  img.decoding = "async"
  const takeSource = (src: HTMLImageElement | HTMLCanvasElement) => {
    imgW = (src instanceof HTMLImageElement ? src.naturalWidth : src.width) || imgW
    imgH = (src instanceof HTMLImageElement ? src.naturalHeight : src.height) || imgH
    tPhoto.image = src
    tPhoto.needsUpdate = true
    // the mist reads a heavily blurred copy, built once
    const bw = 220
    const bh = Math.round((bw * imgH) / imgW)
    const bc = document.createElement("canvas")
    bc.width = bw
    bc.height = bh
    const bx = bc.getContext("2d")
    if (bx) {
      if ((bx as { filter?: string }).filter !== undefined) {
        bx.filter = "blur(4px)"
        bx.drawImage(src, -12, -12, bw + 24, bh + 24)
      } else {
        const sc = document.createElement("canvas")
        sc.width = 28
        sc.height = Math.round((28 * imgH) / imgW)
        sc.getContext("2d")?.drawImage(src, 0, 0, sc.width, sc.height)
        bx.drawImage(sc, 0, 0, bw, bh)
      }
    }
    tBlur.image = bc
    tBlur.needsUpdate = true
    fit()
    loaded = true
    const fonts = document.fonts
    const go = () => {
      if (disposed) return
      if (pendingChange !== null) {
        const r = pendingChange
        pendingChange = null
        doChange(r)
      }
      render()
      canvas.style.opacity = "1"
      onReady()
    }
    // the hand-written face must be in before the quote is rasterised
    const word = glass.querySelector<HTMLElement>("[data-misted-word]")
    const cs = word ? getComputedStyle(word) : null
    const want = cs ? `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}` : ""
    // the stylesheet may not be parsed yet: poll until the face reports in (max ~3 s)
    let tries = 0
    const wait = () => {
      if (disposed) return
      if (!fonts || !want || tries++ > 30) return go()
      fonts
        .load(want)
        .then(() => (fonts.check(want) && fonts.status === "loaded" ? go() : setTimeout(wait, 100)))
        .catch(() => setTimeout(wait, 100))
    }
    wait()
  }
  img.onload = () => takeSource(img)
  // a missing or broken image leaves the dusk gradient behind the glass
  img.onerror = () => takeSource(duskCanvas(o.colors))
  const load = () => {
    if (o.image) img.src = o.image
    else takeSource(duskCanvas(o.colors))
  }

  let disposed = false
  load()
  const relayout = () => {
    if (!loaded || !wroteOnce) return
    // re-lay the writing at the new size; whatever was in progress completes at once
    dripsNew = raster()
    dripsNew.forEach((d) => (d.age = 99))
    u.uProg.value = 1.2
    u.uOldK.value = 0
    u.uNewK.value = 1
    phase = "idle"
    writeDrips(dripsNew, dripNewU, true)
    render()
  }
  const ro = new ResizeObserver(() => {
    if (resize()) relayout()
  })
  ro.observe(glass)
  const onFonts = () => relayout()
  document.fonts?.addEventListener("loadingdone", onFonts)

  return {
    change(reduced) {
      if (!loaded) {
        pendingChange = reduced
        return
      }
      doChange(reduced)
      render()
    },
    frame(_t, dt, pointer, ghostOn) {
      if (!loaded) return
      clock += dt
      u.uTime.value = clock
      let busy = false
      if (phase === "roll") {
        phaseT += dt
        u.uRoll.value = Math.min(1, phaseT / ROLL_S)
        if (phaseT >= ROLL_S) {
          phase = "write"
          phaseT = 0
        }
        busy = true
      } else if (phase === "write") {
        phaseT += dt
        u.uProg.value = Math.min(1.2, (phaseT / WRITE_S) * 1.03)
        if (u.uRoll.value >= 1 && u.uProgOld.value > 0) u.uProgOld.value = 0
        if (phaseT >= WRITE_S + 0.2) phase = "idle"
        busy = true
      }
      // drips run once the stroke above them is written
      let dripsLive = false
      for (const d of dripsNew) {
        if (u.uProg.value > d.ord + 0.04) d.age += dt
        if (d.age < 4) dripsLive = true
      }
      writeDrips(dripsNew, dripNewU, false)

      // palm: eased toward the hand with weight; it only wipes while it moves
      const inside = pointer.inside
      const sx = pointer.x * W
      const sy = pointer.y * H
      if (inside && !palmWasIn) {
        palm.value.x = sx
        palm.value.y = sy
      }
      palmWasIn = inside
      palm.target.x = sx
      palm.target.y = sy
      const px0 = palm.value.x
      const py0 = palm.value.y
      palm.step(dt)
      const moved = Math.hypot(palm.value.x - px0, palm.value.y - py0)
      const speed = moved / Math.max(dt, 1e-3)
      const speedK = Math.min(1, Math.max(0, (speed - 12) / 90))
      const on =
        inside && phase !== "roll" ? speedK * (pointer.source === "ghost" ? ghostOn : 1) : 0
      const R = Math.min(140, Math.max(64, Math.min(W, H) * 0.15))
      if (on > 0.02) {
        lastStamp = clock
        travelled += moved * on
        if (travelled > 240 && runs.length < MAX_RUNS) {
          travelled = 0
          const rx = palm.value.x + (rnd() - 0.5) * R * 0.9
          const ry = palm.value.y + R * 0.5
          runs.push({ x: rx, y: ry, py: ry, v: 70 + rnd() * 90, age: 0, r: 3.2 + rnd() * 1.4 })
        }
      }
      // runs: fast at first, then they stall
      for (let i = runs.length - 1; i >= 0; i--) {
        const r = runs[i]!
        r.age += dt
        r.py = r.y
        r.v *= Math.exp(-dt * 1.2)
        r.y += r.v * dt
        if (r.age > 6 || r.y > H) runs.splice(i, 1)
      }
      runsU.fill(0)
      headsU.fill(0)
      runs.forEach((r, i) => {
        const moving = r.v > 8
        runsU[i * 4] = r.x * WIPE_SCALE
        runsU[i * 4 + 1] = (H - r.py) * WIPE_SCALE
        runsU[i * 4 + 2] = (H - r.y) * WIPE_SCALE
        runsU[i * 4 + 3] = moving ? r.r * WIPE_SCALE : 0
        headsU[i * 4] = r.x
        headsU[i * 4 + 1] = H - r.y
        headsU[i * 4 + 2] = r.r * 1.35
        headsU[i * 4 + 3] = Math.max(0, Math.min(1, (6 - r.age) / 2.5))
      })

      const wipeLive = clock - lastStamp < 8 || runs.length > 0
      if (!busy && !dripsLive && !wipeLive) return

      // wipe pass (ping-pong)
      wipeU.uPrev.value = rtA.texture
      wipeU.uA.value = [px0 * WIPE_SCALE, (H - py0) * WIPE_SCALE]
      wipeU.uB.value = [palm.value.x * WIPE_SCALE, (H - palm.value.y) * WIPE_SCALE]
      wipeU.uR.value = R * WIPE_SCALE
      wipeU.uOn.value = on
      wipeU.uDecay.value = MIST_BACK_PER_S * dt
      wipeU.uSeed.value = (clock * 37.1) % 100
      wipeU.uRoll.value = phase === "roll" ? u.uRoll.value * 1.35 - 0.1 : -1
      renderer.render({ scene: wipeMesh, target: rtB })
      u.uWipe.value = rtB.texture
      render()
      ;[rtA, rtB] = [rtB, rtA]
    },
    still() {
      if (!loaded) return
      render()
    },
    setOptions(next) {
      const imgChanged = next.image !== o.image
      o = next
      applyColors()
      fit()
      if (imgChanged) load()
      else if (!o.image) takeSource(duskCanvas(o.colors))
      if (loaded) render()
    },
    dispose() {
      disposed = true
      cancelAnimationFrame(fadeRaf)
      fadeRaf = 0
      ro.disconnect()
      document.fonts?.removeEventListener("loadingdone", onFonts)
      img.onload = null
      img.onerror = null
      tri.remove()
      wipeProg.remove()
      finalProg.remove()
      for (const rt of [rtA, rtB]) {
        gl.deleteFramebuffer(rt.buffer)
        for (const tex of rt.textures) gl.deleteTexture(tex.texture)
      }
      for (const t of [tPhoto, tBlur, tNew, tOld]) gl.deleteTexture(t.texture)
      gl.getExtension("WEBGL_lose_context")?.loseContext()
      canvas.remove()
    },
  }
}

// ---------------------------------------------------------------------------------------------
// Component

const CSS = `
.misted{position:relative;display:flex;flex-direction:column;box-sizing:border-box;color:var(--mi-ink);
  font-family:var(--misted-sans,"Gothic A1",ui-sans-serif,system-ui,sans-serif);outline:none;width:100%;
  --mi-shade:color-mix(in oklch,var(--mi-cedar) 22%,black);
  --mi-grain:repeating-linear-gradient(90deg,oklch(0 0 0 / .07) 0 1px,transparent 1px 7px,oklch(1 0 0 / .05) 7px 8px,transparent 8px 13px);
  --mi-wood:var(--mi-grain),linear-gradient(180deg,color-mix(in oklch,var(--mi-cedar) 92%,white),var(--mi-cedar) 40%,color-mix(in oklch,var(--mi-cedar) 86%,black));
  background:var(--mi-wood);padding:20px;border-radius:4px;
  box-shadow:0 30px 60px -30px color-mix(in oklch,var(--mi-shade) 55%,transparent),inset 0 1px 0 oklch(1 0 0 / .25)}
.misted:focus-visible{box-shadow:0 0 0 3px var(--mi-amber),0 30px 60px -30px color-mix(in oklch,var(--mi-shade) 55%,transparent)}
.misted *,.misted *::before,.misted *::after{box-sizing:border-box}
/* end grain at the four corners of the frame */
.misted-corner{position:absolute;width:20px;height:20px;pointer-events:none;
  background:repeating-radial-gradient(circle at 30% 70%,color-mix(in oklch,var(--mi-cedar) 70%,black) 0 1px,
    color-mix(in oklch,var(--mi-cedar) 96%,white) 1px 3px);opacity:.9}
.misted-corner[data-c="tl"]{left:0;top:0;border-top-left-radius:4px}
.misted-corner[data-c="tr"]{right:0;top:0;border-top-right-radius:4px}
.misted-corner[data-c="bl"]{left:0;bottom:0;border-bottom-left-radius:4px}
.misted-corner[data-c="br"]{right:0;bottom:0;border-bottom-right-radius:4px}
.misted-glass{position:relative;flex:1 1 auto;min-height:0;overflow:hidden;isolation:isolate;
  background:var(--mi-mist);border-radius:2px}
.misted-glass:focus-visible{outline:3px solid var(--mi-amber);outline-offset:-3px}
.misted-glass::after{content:"";position:absolute;inset:0;z-index:3;pointer-events:none;border-radius:inherit;
  box-shadow:inset 0 0 0 1px color-mix(in oklch,var(--mi-shade) 55%,transparent),inset 0 10px 18px -12px color-mix(in oklch,var(--mi-shade) 60%,transparent),
    inset 0 -2px 0 oklch(1 0 0 / .18)}
.misted-fallback{position:absolute;inset:-24px;z-index:0;background-size:cover;background-position:50% 30%;
  background-image:linear-gradient(180deg,var(--mi-cobalt) 60%,var(--mi-amber));
  filter:blur(18px) saturate(.7);opacity:.55}
.misted-fallback-wash{position:absolute;inset:0;z-index:0;background:color-mix(in oklch,var(--mi-mist) 72%,transparent)}
.misted--gl .misted-fallback,.misted--gl .misted-fallback-wash{display:none}
.misted-panes{position:absolute;inset:0;z-index:1;display:grid;gap:20px}
.misted-pane{position:relative;margin:0;min-width:0;display:flex;align-items:center}
.misted-quote{margin:0;font-family:var(--misted-hand,"Caveat",cursive);font-weight:600;letter-spacing:.01em;
  color:var(--mi-ink);line-height:1.08;text-wrap:pretty}
.misted--gl .misted-quote{color:transparent}
.misted-quote ::selection{background:color-mix(in oklch,var(--mi-cobalt) 25%,transparent);color:var(--mi-ink)}
.misted--pane .misted-pane{padding:0 8% 6% clamp(24px,7%,120px)}
.misted--pane .misted-quote{font-size:clamp(34px,6.4vw,100px);max-width:min(10.5em,64%);line-height:1.02}
.misted--triptych .misted-panes{grid-template-columns:repeat(var(--mi-count),1fr)}
.misted--triptych .misted-pane{padding:0 9% 8%}
.misted--triptych .misted-quote{font-size:clamp(32px,3.3vw,54px);line-height:1.04}
.misted--porthole .misted-glass{flex:none;aspect-ratio:1;border-radius:50%}
.misted--porthole .misted-pane{align-items:center;justify-content:center;padding:14%;text-align:center}
.misted--porthole .misted-quote{font-size:clamp(30px,9cqi,42px);line-height:1.02}
.misted--porthole .misted-glass{container-type:inline-size}
.misted-mullion{position:absolute;top:0;bottom:0;width:20px;z-index:2;background:var(--mi-wood);
  box-shadow:-3px 0 6px -2px color-mix(in oklch,var(--mi-shade) 45%,transparent),3px 0 6px -2px color-mix(in oklch,var(--mi-shade) 45%,transparent)}
.misted-sr{position:absolute;width:1px;height:1px;margin:-1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}

/* the sill */
.misted-sill{position:relative;display:grid;align-items:center;gap:14px 28px;padding:18px 4px 0;
  grid-template-columns:auto minmax(0,auto) 1fr auto;grid-template-areas:"brand tags . controls"}
.misted-sill::before{content:"";position:absolute;left:-20px;right:-20px;top:8px;height:1px;
  background:color-mix(in oklch,var(--mi-shade) 35%,transparent);box-shadow:0 1px 0 oklch(1 0 0 / .2)}
.misted-brand{grid-area:brand;display:flex;flex-direction:column;gap:5px;min-width:0}
.misted-brand b{font-family:var(--misted-sans,"Gothic A1",sans-serif);font-weight:800;font-size:22px;letter-spacing:.02em;
  color:color-mix(in oklch,var(--mi-cedar) 30%,var(--mi-shade));
  text-shadow:0 0 1px color-mix(in oklch,var(--mi-shade) 70%,transparent),0 0 5px color-mix(in oklch,var(--mi-shade) 45%,transparent),0 0 12px color-mix(in oklch,var(--mi-shade) 25%,transparent),0 1px 0 oklch(1 0 0 / .2)}
.misted-brand h2{margin:0;font-size:12px;font-weight:600;letter-spacing:.04em;line-height:1.35;max-width:22ch;color:var(--mi-ink)}
.misted-tags{grid-area:tags;display:grid;gap:20px;grid-template-columns:repeat(var(--mi-count),minmax(0,max-content));min-width:0}
.misted-tag{position:relative;display:flex;align-items:center;min-width:0;transform:rotate(-2.5deg);
  transition:opacity .3s,transform .45s cubic-bezier(.2,.8,.2,1)}
.misted-tag[data-swap="out"]{opacity:0;transform:rotate(-2.5deg) translateY(6px)}
.misted-band{flex:none;width:64px;height:40px;margin-right:-12px;color:var(--mi-cobalt);transform:rotate(-6deg);
  filter:drop-shadow(0 3px 2px color-mix(in oklch,var(--mi-shade) 45%,transparent))}
.misted-tagbody{position:relative;display:grid;grid-template-columns:auto 1fr;column-gap:12px;align-items:center;
  padding:8px 14px 8px 18px;border-radius:5px 12px 12px 5px;min-width:0;
  background:var(--mi-grain),linear-gradient(180deg,color-mix(in oklch,var(--mi-cedar) 62%,white),color-mix(in oklch,var(--mi-cedar) 78%,white));
  box-shadow:0 1px 0 oklch(1 0 0 / .4) inset,0 6px 10px -6px color-mix(in oklch,var(--mi-shade) 60%,transparent),0 1px 2px color-mix(in oklch,var(--mi-shade) 30%,transparent)}
.misted-tagbody::before{content:"";position:absolute;left:6px;top:50%;width:7px;height:7px;margin-top:-3.5px;border-radius:50%;
  background:color-mix(in oklch,var(--mi-cedar) 40%,black);box-shadow:inset 0 1px 1px oklch(0 0 0 / .5)}
.misted-no{grid-row:span 2;font-family:var(--misted-mono,"Red Hat Mono",ui-monospace,monospace);font-weight:600;font-size:22px;
  letter-spacing:-.02em;font-variant-numeric:tabular-nums;color:var(--mi-ink)}
.misted-no small{display:block;font-size:9px;letter-spacing:.14em;font-weight:500;text-transform:uppercase;margin-bottom:-2px}
.misted-name{font-weight:700;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.misted-detail{font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.misted-controls{grid-area:controls;display:flex;align-items:center;gap:26px;justify-content:flex-end}
.misted-prev{appearance:none;border:0;background:none;padding:10px 2px;min-height:44px;cursor:pointer;font:inherit;font-size:13px;font-weight:700;
  letter-spacing:.06em;text-transform:uppercase;color:color-mix(in oklch,var(--mi-cedar) 25%,var(--mi-shade));
  text-shadow:0 1px 0 oklch(1 0 0 / .22);display:inline-flex;align-items:center;gap:8px;border-radius:4px}
.misted-prev:hover span{text-decoration:underline;text-underline-offset:4px}
.misted-thermo{display:flex;align-items:center;gap:10px;font-family:var(--misted-mono,"Red Hat Mono",ui-monospace,monospace);
  font-size:13px;font-variant-numeric:tabular-nums;white-space:nowrap}
.misted-thermo i{position:relative;display:block;width:8px;height:30px;border-radius:4px;background:color-mix(in oklch,var(--mi-mist) 50%,white);
  box-shadow:inset 0 0 0 1px color-mix(in oklch,var(--mi-shade) 50%,transparent)}
.misted-thermo i::before{content:"";position:absolute;left:2px;right:2px;bottom:2px;height:var(--mi-fill);border-radius:2px;
  background:var(--mi-mercury);transition:height .9s cubic-bezier(.2,.8,.2,1)}
.misted-thermo b{font-weight:600}
/* next: a cedar sign hung by the stove, the words burnt in with the ladle beside them */
.misted-next{appearance:none;border:0;cursor:pointer;font:inherit;position:relative;display:inline-flex;align-items:center;gap:12px;
  padding:10px 20px 10px 30px;text-align:left;transform:rotate(1.2deg);transform-origin:50% 0;
  clip-path:polygon(12px 0,100% 0,100% 100%,12px 100%,0 calc(100% - 12px),0 12px);
  background:var(--mi-grain),linear-gradient(180deg,color-mix(in oklch,var(--mi-cedar) 70%,white),color-mix(in oklch,var(--mi-cedar) 88%,white) 60%,color-mix(in oklch,var(--mi-cedar) 92%,black));
  color:color-mix(in oklch,var(--mi-cedar) 22%,var(--mi-shade));
  filter:drop-shadow(0 6px 6px color-mix(in oklch,var(--mi-shade) 45%,transparent));transition:transform .5s cubic-bezier(.3,1.4,.4,1)}
.misted-next::before{content:"";position:absolute;left:12px;top:50%;width:8px;height:8px;margin-top:-4px;border-radius:50%;
  background:color-mix(in oklch,var(--mi-cedar) 35%,black);box-shadow:inset 0 1px 1px oklch(0 0 0 / .6)}
.misted-next:hover{transform:rotate(-1deg)}
.misted-next[data-tip="1"]{transform:rotate(-5deg);transition-duration:.15s}
.misted-ladle{flex:none;width:26px;height:26px;transform:rotate(-18deg);transform-origin:70% 70%;
  filter:drop-shadow(0 0 1.5px color-mix(in oklch,var(--mi-shade) 50%,transparent))}
.misted-next span{display:flex;flex-direction:column;line-height:1.15}
.misted-next b{font-size:15px;font-weight:800;letter-spacing:.01em;
  text-shadow:0 0 1px color-mix(in oklch,var(--mi-shade) 60%,transparent),0 0 4px color-mix(in oklch,var(--mi-shade) 35%,transparent),0 1px 0 oklch(1 0 0 / .25)}
.misted-next small{font-family:var(--misted-mono,"Red Hat Mono",monospace);font-size:11px;font-weight:600;letter-spacing:.06em;text-transform:uppercase}
.misted-prev:focus-visible,.misted-next:focus-visible{outline:2px solid var(--mi-amber);outline-offset:3px}

.misted--triptych .misted-sill{grid-template-columns:auto 1fr;grid-template-areas:"tags tags" "brand controls"}
.misted--triptych .misted-tags{grid-template-columns:repeat(var(--mi-count),minmax(0,1fr));padding:0 4%}
.misted--porthole{max-width:440px}
.misted--porthole .misted-sill{grid-template-columns:1fr;grid-template-areas:"tags" "controls" "brand";justify-items:center;text-align:center}
.misted--porthole .misted-controls{gap:16px;flex-wrap:wrap;justify-content:center}
.misted--porthole .misted-brand{align-items:center}
.misted--porthole .misted-thermo{order:-1;width:100%;justify-content:center}

@media (max-width:760px){
  .misted{padding:12px}
  .misted-sill::before{left:-12px;right:-12px}
  .misted-corner{width:12px;height:12px}
  .misted--pane .misted-glass,.misted--triptych .misted-glass{flex:none;aspect-ratio:4/5}
  .misted--pane .misted-pane,.misted--triptych .misted-pane{padding:0 22px 12%}
  .misted--pane .misted-quote,.misted--triptych .misted-quote{font-size:36px;max-width:none}
  .misted-sill,.misted--triptych .misted-sill{grid-template-columns:1fr auto;grid-template-areas:"brand brand" "tags tags" "controls controls";gap:16px;padding-top:16px}
  .misted-controls{justify-content:space-between;flex-wrap:wrap;gap:14px 16px}
  .misted-thermo{order:-1;width:100%}
  .misted-tags{grid-template-columns:minmax(0,1fr)}
}
@media (prefers-reduced-motion:reduce){
  .misted-tag,.misted-next,.misted-thermo i::before{transition:none}
}
`

function Ladle() {
  return (
    <svg className="misted-ladle" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M14.5 13.5 21 4" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
      <path
        d="M3.5 13.2h11.6a5.8 5.8 0 0 1-11.6 0Z"
        fill="currentColor"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
    </svg>
  )
}

/** The locker key's coiled wristband, seen from above. */
function Coil() {
  return (
    <svg className="misted-band" viewBox="0 0 64 40" fill="none" aria-hidden="true">
      {[0, 1, 2, 3, 4].map((i) => (
        <ellipse
          key={i}
          cx={12 + i * 9}
          cy={20}
          rx={8.5}
          ry={15}
          stroke="currentColor"
          strokeWidth={3.6}
        />
      ))}
      {[0, 1, 2, 3, 4].map((i) => (
        <path
          key={i}
          d={`M${6 + i * 9} 9 q4 -4 9 -1`}
          stroke="white"
          strokeOpacity={0.35}
          strokeWidth={1.2}
          strokeLinecap="round"
        />
      ))}
    </svg>
  )
}

function Words({ text }: { text: string }) {
  const words = text.split(/\s+/).filter(Boolean)
  return (
    <>
      {words.map((w, i) => (
        <span key={i}>
          <span data-misted-word="">{w}</span>
          {i < words.length - 1 ? " " : ""}
        </span>
      ))}
    </>
  )
}

export function Misted({
  variant = "pane",
  content: contentProp,
  colors: colorsProp,
  image,
  imageFrame,
  temperature = 86,
  defaultIndex = 0,
  onIndexChange,
  className,
  style,
}: MistedProps) {
  const labels = { ...MISTED_DEFAULT_CONTENT, ...contentProp }
  const testimonials = labels.testimonials
  // colours are compared by value
  const colorsKey = JSON.stringify(colorsProp ?? {})
  const colors = useMemo(
    () => ({ ...MISTED_DEFAULT_COLORS, ...(JSON.parse(colorsKey) as Partial<MistedColors>) }),
    [colorsKey],
  )
  const total = testimonials.length
  const ref = useRef<HTMLElement>(null)
  const glassRef = useRef<HTMLDivElement>(null)
  const titleId = useId()
  const reduced = usePrefersReducedMotion()
  const [index, setIndex] = useState(() =>
    Math.min(Math.max(0, defaultIndex), Math.max(0, total - 1)),
  )
  const [wide, setWide] = useState(true)
  const [heat, setHeat] = useState(0)
  const [tip, setTip] = useState(false)
  const [gl, setGl] = useState(false)
  const [swap, setSwap] = useState(false)

  const count = variant === "triptych" && wide ? Math.min(3, total) : 1
  const shown = useMemo(
    () => Array.from({ length: count }, (_, k) => (index + k) % Math.max(1, total)),
    [count, index, total],
  )

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setWide((e?.contentRect.width ?? 1000) > 760))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // the thermometer climbs two degrees per ladle and falls back
  useEffect(() => {
    if (heat <= 0) return
    const id = window.setTimeout(() => setHeat((h) => Math.max(0, h - 1)), 4500)
    return () => window.clearTimeout(id)
  }, [heat])

  // ---- engine
  const engineRef = useRef<Engine | null>(null)
  const frame = {
    bottom: imageFrame?.bottom ?? 0.8,
    x: imageFrame?.x ?? 0.5,
    y: imageFrame?.y ?? 0.5,
  }
  const maxDrips = variant === "porthole" ? 2 : variant === "triptych" ? 6 : 5
  const optsRef = useRef<EngineOptions>({ image, frame, colors, maxDrips })
  optsRef.current = { image, frame, colors, maxDrips }
  const reducedRef = useRef(reduced)
  reducedRef.current = reduced

  const ghostOn = useRef(0)
  const pointer = useEffectPointer(glassRef, {
    mobile: "ghost",
    // one slow arc wiped every 10 s; between arcs the hand is lifted
    path: (s) => {
      const c = s % 10
      const k = Math.min(1, c / 2.8)
      ghostOn.current = c < 2.8 ? Math.sin(Math.PI * k) ** 0.5 : 0
      return [0.16 + 0.68 * k, 0.9 - 0.14 * Math.sin(Math.PI * k)] as const
    },
  })
  const active = useActive(ref)
  // ogl loads the first time the section nears the viewport; until then the CSS mist stands in
  const { module: ogl } = useLazyGraphics(ref, () => import("ogl"))

  useEffect(() => {
    const glass = glassRef.current
    if (!glass || !ogl) return
    let engine: Engine
    try {
      engine = createEngine(glass, ogl, optsRef.current, () => setGl(true))
    } catch {
      return
    }
    engineRef.current = engine
    engine.change(reducedRef.current)
    return () => {
      engine.dispose()
      engineRef.current = null
      setGl(false)
    }
  }, [ogl])

  useEffect(() => {
    engineRef.current?.setOptions(optsRef.current)
  }, [image, colors, frame.bottom, frame.x, frame.y, maxDrips])

  const shownKey = shown.join(",")
  const firstKey = useRef(shownKey)
  useEffect(() => {
    if (shownKey === firstKey.current) return
    firstKey.current = shownKey
    engineRef.current?.change(reducedRef.current)
  }, [shownKey])

  useEffect(() => {
    if (gl && reduced) engineRef.current?.still()
  }, [gl, reduced])

  useFrame(gl && active && !reduced, (t, dt) =>
    engineRef.current?.frame(t, dt, pointer.current, ghostOn.current),
  )

  // ---- navigation
  const go = (d: number) => {
    if (!total) return
    const next = (((index + d * count) % total) + total) % total
    setSwap(true)
    window.setTimeout(() => setSwap(false), reduced ? 0 : 320)
    setIndex(next)
    onIndexChange?.(next)
  }
  const ladle = () => {
    setTip(true)
    window.setTimeout(() => setTip(false), 260)
    setHeat((h) => Math.min(4, h + 1))
    go(1)
  }
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "ArrowRight") {
      e.preventDefault()
      e.stopPropagation()
      ladle()
    } else if (e.key === "ArrowLeft") {
      e.preventDefault()
      e.stopPropagation()
      go(-1)
    }
  }

  const temp = temperature + heat * 2
  const fill = Math.min(100, Math.max(10, ((temp - 60) / 40) * 100))
  const position = labels.position(
    shown.map((i) => i + 1),
    total,
  )

  const vars = {
    "--mi-amber": colors.amber,
    "--mi-cedar": colors.cedar,
    "--mi-cobalt": colors.cobalt,
    "--mi-mist": colors.mist,
    "--mi-ink": colors.ink,
    "--mi-mercury": colors.mercury,
    "--mi-count": count,
    "--mi-fill": `${fill.toFixed(0)}%`,
    ...style,
  } as CSSProperties

  return (
    // Arrow keys anywhere in the carousel move between guests.
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <section
      ref={ref}
      className={cn("misted", `misted--${variant}`, gl && "misted--gl", className)}
      style={vars}
      aria-roledescription="carousel"
      aria-labelledby={titleId}
      onKeyDown={onKey}
    >
      <style>{CSS}</style>
      {(["tl", "tr", "bl", "br"] as const).map((c) => (
        <span key={c} className="misted-corner" data-c={c} aria-hidden="true" />
      ))}
      <div
        ref={glassRef}
        className="misted-glass"
        role="group"
        aria-label={labels.window}
        aria-roledescription="slide"
        // The glass is focusable so the arrow keys work without a button focused.
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
        tabIndex={0}
      >
        <div
          className="misted-fallback"
          style={image ? { backgroundImage: `url(${image})` } : undefined}
          aria-hidden="true"
        />
        <div className="misted-fallback-wash" aria-hidden="true" />
        <div className="misted-panes" aria-live="polite" aria-atomic="true">
          {shown.map((i) => {
            const t = testimonials[i]
            if (!t) return null
            return (
              <figure key={`${i}`} className="misted-pane">
                <blockquote className="misted-quote" data-misted-quote="">
                  <Words text={t.quote} />
                </blockquote>
                <figcaption className="misted-sr">
                  {t.name}
                  {t.locker ? `, ${labels.locker} ${t.locker}` : ""}
                  {t.detail ? `, ${t.detail}` : ""}
                </figcaption>
              </figure>
            )
          })}
          <p className="misted-sr">{position}</p>
        </div>
        {count === 3 && (
          <>
            <span
              className="misted-mullion"
              style={{ left: "calc((100% - 40px) / 3)" }}
              aria-hidden="true"
            />
            <span
              className="misted-mullion"
              style={{ left: "calc((100% - 40px) * 2 / 3 + 20px)" }}
              aria-hidden="true"
            />
          </>
        )}
      </div>

      <div className="misted-sill">
        <div className="misted-brand">
          {labels.brand ? <b aria-hidden="true">{labels.brand}</b> : null}
          <h2 id={titleId}>{labels.title}</h2>
        </div>
        <div className="misted-tags" aria-hidden="true">
          {shown.map((i) => {
            const t = testimonials[i]
            if (!t) return null
            return (
              <div key={i} className="misted-tag" data-swap={swap ? "out" : "in"}>
                <Coil />
                <span className="misted-tagbody">
                  {t.locker ? (
                    <span className="misted-no">
                      <small>{labels.locker}</small>
                      {t.locker}
                    </span>
                  ) : null}
                  <span className="misted-name">{t.name}</span>
                  {t.detail ? <span className="misted-detail">{t.detail}</span> : null}
                </span>
              </div>
            )
          })}
        </div>
        <div className="misted-controls">
          <button type="button" className="misted-prev" onClick={() => go(-1)}>
            <span aria-hidden="true">←</span>
            <span>{labels.previous}</span>
          </button>
          <p className="misted-thermo" aria-hidden="true" style={{ margin: 0 }}>
            <i />
            <span>
              <b>{temp} °C</b> · {position}
            </span>
          </p>
          <button type="button" className="misted-next" onClick={ladle} data-tip={tip ? "1" : "0"}>
            <Ladle />
            <span>
              <b>{labels.next}</b>
              {labels.nextHint ? <small>{labels.nextHint}</small> : null}
            </span>
          </button>
        </div>
      </div>
    </section>
  )
}
