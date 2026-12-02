"use client"

import * as RadioGroup from "@radix-ui/react-radio-group"
import { Mesh, Program, Renderer, Texture, Triangle } from "ogl"
import {
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type ReactNode,
} from "react"

import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion"
import { colorToOklab, colorToRgb, oklabToRgb, type Oklab } from "@/lib/fx-color"
import { GLSL_GRAIN, GLSL_OKLAB } from "@/lib/fx-glsl"
import { cappedDpr, useActive, useEffectPointer, useFrame } from "@/lib/fx-runtime"
import { useLazyGraphics } from "@/lib/section-runtime"
import { cn } from "@/lib/utils"

/**
 * Category Three: the product page of one pair of sunglasses. The section is the open sea at noon
 * as the bare eye gets it (washed out, high key); the pair is held up in front of it and only
 * inside the two lenses is the sea seen properly: the real photograph, shifted by the chosen tint
 * and darkened to that lens's transmission. The pair follows the hand late, with a spring and a
 * slight roll; the horizon stays level inside the lenses. Frame and temples are drawn acetate with
 * a soft shadow; no reflection, highlight or glare. The pair never crosses the copy column.
 */

/** `held`: the pair follows the hand. `resting`: it lies still, folded, on the horizon.
 * `strip`: a band of sea with three lens blanks, one per tint, that are the lens picker. */
export type CategoryThreeVariant = "held" | "resting" | "strip"
export type CategoryThreeShape = "round" | "panto" | "square"

export interface CategoryThreeLens {
  id: string
  /** Display name ("Vert minéral"). */
  name: string
  /** Lower-case short name used in sentences ("grey-green"). */
  short: string
  /** Material line ("mineral glass"). */
  material: string
  /** Visible light transmission, 0..1 (category 3 is 0.08..0.18). */
  transmission: number
  /** Lens tint (any CSS colour). */
  color: string
  /** Two sentences under the name, for this lens. */
  lede: ReactNode
}

export interface CategoryThreeSelection {
  lens: string
  shape: CategoryThreeShape
  bridge: number
}

export interface CategoryThreeProduct {
  name: string
  /** Line after the name, italic emphasis allowed. */
  line: ReactNode
  eyebrow?: ReactNode
  /** Short engraved name on the price tag. */
  mark?: string
}

export interface CategoryThreeOptions {
  lenses: CategoryThreeLens[]
  shapes?: CategoryThreeShape[]
  /** Bridge sizes in mm. */
  bridges: number[]
  /** One combination out of stock; `until` is when the next batch is ground. */
  soldOut?: CategoryThreeSelection & { until: string }
}

/** Every text and option of the section. Missing keys fall back to `CATEGORY_THREE_DEFAULT_CONTENT`. */
export interface CategoryThreeContent {
  product: CategoryThreeProduct
  /** Lenses, frame shapes, bridge sizes and the one combination out of stock. */
  options: CategoryThreeOptions
  /** Price per lens id, in whole currency units. */
  prices: Record<string, number>
  lens: string
  shape: string
  bridge: string
  bridgeUnit: string
  shapes: Record<CategoryThreeShape, string>
  add: string
  inBag: (count: number) => string
  unavailable: string
  soldNote: (s: { shape: string; lens: string; bridge: number; until: string }) => string
  takeOther: (bridge: number) => string
  notify: string
  email: string
  emailPlaceholder: string
  emailInvalid: string
  notified: (email: string, until: string) => string
  added: (description: string, count: number) => string
  reassurance: ReactNode
  priceLabel: string
}

export interface CategoryThreeColors {
  /** Sky and page (the washed-out sky is exactly this). */
  sky: string
  /** The sea as the bare eye gets it at noon. */
  glare: string
  ink: string
  /** Frame acetate. */
  acetate: string
  /** Hard case of the add-to-bag button. */
  case: string
  /** Lining edge of the case and its label. */
  lining: string
  /** Hairline on the pupil rule. */
  rule: string
  /** Pencilled workshop note. */
  pencil: string
  /** Card of the cutting template and the price tag. */
  card: string
  /** Tint of the frame's shadow. */
  shadow: string
}

export interface CategoryThreeProps {
  variant?: CategoryThreeVariant
  /** Texts, lenses, sizes and prices; each key replaces the default copy. */
  content?: Partial<CategoryThreeContent>
  currency?: string
  locale?: string
  colors?: Partial<CategoryThreeColors>
  /** Photograph of a flat sea: sky on top, a straight horizon (default 2048x1360 sea-level-noon). */
  image: string
  /** Horizon of the photograph, as a fraction of its height. */
  imageHorizon?: number
  /** Width / height of the photograph. */
  imageAspect?: number
  defaultSelection?: Partial<CategoryThreeSelection>
  onAdd?: (selection: CategoryThreeSelection, count: number) => void
  onBagChange?: (count: number) => void
  className?: string
  style?: CSSProperties
}

export const CATEGORY_THREE_COLORS: CategoryThreeColors = {
  sky: "oklch(0.97 0.03 90)",
  glare: "oklch(0.88 0.04 245)",
  ink: "oklch(0.22 0.03 262)",
  acetate: "oklch(0.74 0.12 78)",
  case: "oklch(0.38 0.15 262)",
  lining: "oklch(0.95 0.03 88)",
  rule: "oklch(0.55 0.2 28)",
  pencil: "oklch(0.36 0.01 260)",
  card: "oklch(0.95 0.025 85)",
  shadow: "oklch(0.32 0.09 258)",
}

const LENSES: CategoryThreeLens[] = [
  {
    id: "vert",
    name: "Vert minéral",
    short: "grey-green",
    material: "mineral glass",
    transmission: 0.15,
    color: "oklch(0.45 0.05 165)",
    lede: "Mineral glass, grey-green. Lets 15% of the light through and keeps the colours where they were.",
  },
  {
    id: "ambre",
    name: "Ambre minéral",
    short: "amber",
    material: "mineral glass",
    transmission: 0.12,
    color: "oklch(0.62 0.13 65)",
    lede: "Mineral glass, amber. Lets 12% through and lifts the contrast on water: swell, wakes, the edge of a reef.",
  },
  {
    id: "fume",
    name: "Gris fumé",
    short: "smoke grey",
    material: "polyamide",
    transmission: 0.1,
    color: "oklch(0.36 0.012 250)",
    lede: "Polyamide, smoke grey. Lets 10% through, weighs four grams less and costs less to replace on a boat.",
  },
]

export const CATEGORY_THREE_DEFAULT_CONTENT: CategoryThreeContent = {
  product: {
    name: "Vallon",
    mark: "Cat.3 UV400",
    eyebrow: "Plein Midi · Mineral lenses ground in Marseille",
    line: (
      <>
        <em>For the hour</em> when the sea is too bright to look at.
      </>
    ),
  },
  options: {
    lenses: LENSES,
    bridges: [19, 21],
    soldOut: { lens: "ambre", shape: "square", bridge: 21, until: "4 December" },
  },
  prices: { vert: 240, ambre: 260, fume: 195 },
  lens: "Lens",
  shape: "Frame",
  bridge: "Bridge",
  bridgeUnit: "mm",
  shapes: { round: "Round", panto: "Panto", square: "Square" },
  add: "Add to bag",
  inBag: (n) => `In the bag · ${n}`,
  unavailable: "Not in this batch",
  soldNote: ({ shape, lens, bridge, until }) =>
    `${shape}, ${lens}, ${bridge}: next batch ${until}.`,
  takeOther: (b) => `Take the ${b}, in stock`,
  notify: "Write to me",
  email: "Email for the next batch",
  emailPlaceholder: "you@example.com",
  emailInvalid: "That address needs an @ and a domain.",
  notified: (email, until) =>
    `We will write to ${email} when the batch is ground, around ${until}.`,
  added: (d, n) => `Added: ${d}. ${n} in the bag.`,
  reassurance: "Category 3, UV400. Made to order in nine days; send them back within thirty.",
  priceLabel: "Price",
}

// ---------------------------------------------------------------------------------------------
// Geometry of the pair (pair-local px, origin on the bridge, y down). One lens unit = r.

interface ShapeParams {
  a: number
  bt: number
  bb: number
  nt: number
  nb: number
}
const SHAPES: Record<CategoryThreeShape, ShapeParams> = {
  round: { a: 1, bt: 1, bb: 1, nt: 2, nb: 2 },
  panto: { a: 1.05, bt: 0.84, bb: 1, nt: 3.4, nb: 2.15 },
  square: { a: 1.14, bt: 0.84, bb: 0.86, nt: 4.8, nb: 4.8 },
}
const RIM = 0.15
const RIM_TOP = 0.22
const RIM_BOT = 0.13
const GAP = 0.3
const PITCH = 0.1 // rad: the pair is seen a little from above
const REST_YAW = -0.32 // rad: and a little from the right, so the near temple shows
const ARM = 5.4
const CAMERA = 16
const STRING = 0.42
const TAG_W = 0.84
const TAG_H = 0.56
// Extent of the pair around the bridge, in r (temples, tag): for keeping it off the copy.
const EXTENT = { left: 2.85, right: 4.1, top: 1.45, bottom: 1.55 }
// Motion: about 0.5 s to settle with a small overshoot; roll up to 4 degrees with speed.
const SPRING_W = 11.5
const SPRING_Z = 0.6
const ROLL_MAX = (4 * Math.PI) / 180
const ROLL_PER_SPEED = ROLL_MAX / 900 // px/s for the full roll
const YAW_MAX = 0.16
const SHAPE_SECONDS = 0.45
const TINT_SECONDS = 0.3
const STRIP_X = { wide: [0.3, 0.5, 0.7], narrow: [0.2, 0.5, 0.8] }

const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x))
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)
const mixShape = (p: ShapeParams, q: ShapeParams, t: number): ShapeParams => ({
  a: lerp(p.a, q.a, t),
  bt: lerp(p.bt, q.bt, t),
  bb: lerp(p.bb, q.bb, t),
  nt: lerp(p.nt, q.nt, t),
  nb: lerp(p.nb, q.nb, t),
})
/** Half-width of a superellipse half at height y (0 outside it). */
const xAt = (y: number, a: number, b: number, n: number) =>
  Math.abs(y) >= b ? 0 : a * (1 - (Math.abs(y) / b) ** n) ** (1 / n)

function superPath(
  cx: number,
  cy: number,
  a: number,
  bt: number,
  bb: number,
  nt: number,
  nb: number,
  rot = 0,
  ox = 0,
  oy = 0,
  steps = 72,
) {
  const c = Math.cos(rot)
  const s = Math.sin(rot)
  let d = ""
  for (let i = 0; i < steps; i++) {
    const t = (i / steps) * Math.PI * 2
    const ct = Math.cos(t)
    const st = Math.sin(t)
    const up = st < 0
    const n = up ? nt : nb
    const b = up ? bt : bb
    const x = cx + a * Math.sign(ct) * Math.abs(ct) ** (2 / n)
    const y = cy + b * Math.sign(st) * Math.abs(st) ** (2 / n)
    const X = ox + x * c - y * s
    const Y = oy + x * s + y * c
    d += `${i ? "L" : "M"}${X.toFixed(1)} ${Y.toFixed(1)}`
  }
  return d + "Z"
}

interface PairGeometry {
  /** Lens centre offset from the bridge (already foreshortened). */
  cx: number
  /** Horizontal foreshortening of the front (cos yaw). */
  fx: number
  rims: string
  lenses: string
  bridge: string
  ends: string
  rivets: [number, number][]
  /** The near temple, visible beside the frame. */
  arms: string
  /** The far temple, seen through its lens (or both, folded). */
  far: string
  tie: [number, number]
}

/**
 * The pair seen a little from the right and above (rest yaw), as a held pair is: the near temple
 * runs back beside the frame, the far one is seen through its lens. `yaw` adds to the rest angle.
 */
function pairGeometry(sh: ShapeParams, r: number, yaw: number, folded: boolean): PairGeometry {
  const ya = REST_YAW + yaw
  const fx = Math.cos(ya)
  const a = sh.a * r
  const bt = sh.bt * r
  const bb = sh.bb * r
  const rim = RIM * r
  const cx0 = a + rim + (GAP * r) / 2
  const cx = cx0 * fx
  const outer = (x: number) =>
    superPath(x, 0, (a + rim) * fx, bt + RIM_TOP * r, bb + RIM_BOT * r, sh.nt, sh.nb)
  const inner = (x: number) => superPath(x, 0, a * fx, bt, bb, sh.nt, sh.nb)
  const rims = outer(-cx) + inner(-cx) + outer(cx) + inner(cx)
  const lenses = inner(-cx) + inner(cx)
  // Keyhole bridge, ends buried in the rim band.
  const yb = -0.42 * bt
  const h = 0.15 * r
  const xi = cx0 - xAt(yb, a, bt, sh.nt)
  const xo = cx0 - xAt(yb, a + rim, bt + RIM_TOP * r, sh.nt)
  const gx = ((xi + xo) / 2) * fx
  const y0 = yb - h / 2
  const y1 = yb + h / 2
  const bridge = `M${-gx} ${y0}Q0 ${y0 - 0.1 * r} ${gx} ${y0}L${gx} ${y1}Q0 ${y1 - 0.28 * r} ${-gx} ${y1}Z`
  // End pieces and hinges.
  const ye = -0.5 * bt
  const xOut = cx0 + xAt(ye, a + rim, bt + RIM_TOP * r, sh.nt)
  const xIn = cx0 + xAt(ye, a, bt, sh.nt)
  const x0 = (xIn + xOut) / 2
  const x1 = xOut + 0.2 * r
  const eh = 0.12 * r
  const end = (s: number) => {
    const p = (x: number) => (s * x * fx).toFixed(1)
    return `M${p(x0)} ${ye - eh}L${p(x1 - 0.05 * r)} ${ye - eh}Q${p(x1)} ${ye - eh} ${p(x1)} ${ye - eh + 0.05 * r}L${p(x1)} ${ye + eh - 0.05 * r}Q${p(x1)} ${ye + eh} ${p(x1 - 0.05 * r)} ${ye + eh}L${p(x0)} ${ye + eh}Z`
  }
  const ends = end(-1) + end(1)
  const rivets: [number, number][] = [
    [(xOut - 0.03 * r) * fx, ye],
    [(xOut + 0.09 * r) * fx, ye],
    [-(xOut - 0.03 * r) * fx, ye],
    [-(xOut + 0.09 * r) * fx, ye],
  ]
  const hx = x1 - 0.05 * r
  const cy = Math.cos(ya)
  const sy = Math.sin(ya)
  const cp = Math.cos(PITCH)
  const sp = Math.sin(PITCH)
  const project = (X: number, Y: number, Z: number): [number, number] => {
    const X1 = X * cy + Z * sy
    const Z1 = -X * sy + Z * cy
    const Y2 = Y * cp + Z1 * sp
    const Z2 = -Y * sp + Z1 * cp
    const k = (CAMERA * r) / (CAMERA * r - Z2)
    return [X1 * k, Y2 * k]
  }
  const arm = (s: number) => {
    let d = ""
    for (let i = 0; i <= 18; i++) {
      const u = i / 18
      const X = s * (hx + 0.45 * r * u)
      const Y = ye + (u > 0.74 ? ((u - 0.74) / 0.26) ** 1.6 * 0.95 * r : 0)
      const [px, py] = project(X, Y, -ARM * r * u)
      d += `${i ? "L" : "M"}${px.toFixed(1)} ${py.toFixed(1)}`
    }
    return d
  }
  let arms = ""
  let far = ""
  if (!folded) {
    arms = arm(1)
    far = arm(-1)
  } else {
    // Folded: both temples lie behind the lenses, seen through them.
    const fy = 0.3 * bb
    far = `M${hx * fx} ${ye + 0.1 * r}L${(hx - 0.25 * r) * fx} ${fy}L${-0.35 * r} ${fy}M${-hx * fx} ${ye + 0.1 * r}L${(-hx + 0.25 * r) * fx} ${fy + 0.13 * r}L${0.35 * r} ${fy + 0.13 * r}`
  }
  const tie = folded
    ? ([(x1 - 0.06 * r) * fx, ye + eh] as [number, number])
    : project(hx + 0.45 * r * 0.3, ye, -ARM * r * 0.3)
  return { cx, fx, rims, lenses, bridge, ends, rivets, arms, far, tie }
}

// ---------------------------------------------------------------------------------------------
// Engine: one pass on the photograph.

const VERT = /* glsl */ `
attribute vec2 position;
void main(){gl_Position=vec4(position,0.,1.);}
`
const FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tImg;
uniform vec2 uRes;
uniform float uDpr;
uniform vec2 uImgO;
uniform vec2 uImgS;
uniform vec3 uSky;
uniform vec3 uGlare;
uniform vec2 uC[3];
uniform vec3 uTint[3]; // OKLab
uniform float uExp[3];
uniform float uN;
uniform float uRot;
uniform float uR;
uniform vec4 uShape;
uniform float uNb;
uniform float uReady;
${GLSL_OKLAB}
${GLSL_GRAIN}
float lensF(vec2 q){
  bool up=q.y<0.;
  float b=up?uShape.y:uShape.z;
  float n=up?uShape.w:uNb;
  return pow(abs(q.x)/uShape.x,n)+pow(abs(q.y)/b,n);
}
void main(){
  vec2 p=vec2(gl_FragCoord.x,uRes.y*uDpr-gl_FragCoord.y)/uDpr;
  vec2 uv=(p-uImgO)/uImgS;
  if(uv.y>1.){float k=mod(uv.y-1.,.8);uv.y=1.-(k<.4?k:.8-k);}
  uv=clamp(uv,0.,1.);
  vec3 src=texture2D(tImg,uv).rgb;
  vec3 lin=mk_toLin(src);
  vec3 lab=mk_linToOklab(lin);
  // The bare eye at noon: sky flat, sea pushed to high key with its ripples kept faintly.
  float skyK=smoothstep(.6,.86,lab.x);
  vec3 sea=vec3(.835+.075*smoothstep(.2,.62,lab.x),uGlare.yz+(lab.yz-vec2(-.02,-.14))*.22);
  vec3 washed=mix(sea,uSky,skyK);
  washed=mix(uSky,washed,uReady);
  vec3 col=mk_toSrgb(mk_oklabToLin(washed));
  float c=cos(uRot);float s=sin(uRot);
  for(int i=0;i<3;i++){
    if(float(i)>=uN)break;
    vec2 d=p-uC[i];
    vec2 q=vec2(c*d.x+s*d.y,-s*d.x+c*d.y)/uR;
    float m=1.-smoothstep(.97,1.,lensF(q));
    if(m>0.){
      // Through the lens: the scene darkened to the lens's transmission and pulled toward its tint
      // (OKLab), at its own exposure: deep sea, a level horizon, no highlight.
      vec3 tl=vec3(pow(lab.x,.85)*uExp[i],lab.yz*.85+uTint[i].yz*.45);
      vec3 seen=mk_toSrgb(mk_oklabToLin(tl));
      col=mix(col,seen,m*uReady);
    }
  }
  col+=grain(gl_FragCoord.xy,1.,.022);
  gl_FragColor=vec4(col,1.);
}
`

interface EngineFrame {
  w: number
  h: number
  imgO: [number, number]
  imgS: [number, number]
  centres: number[]
  tints: number[]
  exps: number[]
  n: number
  rot: number
  r: number
  shape: ShapeParams
}
interface Engine {
  draw(f: EngineFrame): void
  dispose(): void
}

function createEngine(
  host: HTMLElement,
  image: string,
  sky: Oklab,
  glare: Oklab,
  onReady: () => void,
): Engine | null {
  let renderer: Renderer
  try {
    renderer = new Renderer({ dpr: cappedDpr(1.75), alpha: false, antialias: false, depth: false })
  } catch {
    return null
  }
  const gl = renderer.gl
  if (!gl) return null
  const canvas = gl.canvas
  canvas.setAttribute("aria-hidden", "true")
  canvas.className = "c3-canvas"
  host.prepend(canvas)
  const tri = new Triangle(gl)
  const tex = new Texture(gl, {
    generateMipmaps: false,
    minFilter: gl.LINEAR,
    magFilter: gl.LINEAR,
    wrapS: gl.CLAMP_TO_EDGE,
    wrapT: gl.CLAMP_TO_EDGE,
    flipY: false,
  })
  const u = {
    tImg: { value: tex },
    uRes: { value: [1, 1] },
    uDpr: { value: renderer.dpr },
    uImgO: { value: [0, 0] },
    uImgS: { value: [1, 1] },
    uSky: { value: [...sky] },
    uGlare: { value: [...glare] },
    uC: { value: [0, 0, 0, 0, 0, 0] },
    uTint: { value: [0, 0, 0, 0, 0, 0, 0, 0, 0] },
    uExp: { value: [1, 1, 1] },
    uN: { value: 0 },
    uRot: { value: 0 },
    uR: { value: 1 },
    uShape: { value: [1, 1, 1, 2] },
    uNb: { value: 2 },
    uReady: { value: 0 },
  }
  const program = new Program(gl, {
    vertex: VERT,
    fragment: FRAG,
    uniforms: u,
    depthTest: false,
    depthWrite: false,
  })
  const mesh = new Mesh(gl, { geometry: tri, program })
  let disposed = false
  const img = new Image()
  img.decoding = "async"
  img.onload = () => {
    if (disposed) return
    tex.image = img
    u.uReady.value = 1
    onReady()
  }
  img.src = image
  let size = [0, 0]
  return {
    draw(f) {
      if (disposed) return
      if (size[0] !== f.w || size[1] !== f.h) {
        renderer.setSize(f.w, f.h)
        canvas.style.width = "100%"
        canvas.style.height = "100%"
        size = [f.w, f.h]
      }
      u.uRes.value = [f.w, f.h]
      u.uImgO.value = f.imgO
      u.uImgS.value = f.imgS
      u.uC.value = f.centres
      u.uTint.value = f.tints
      u.uExp.value = f.exps
      u.uN.value = f.n
      u.uRot.value = f.rot
      u.uR.value = f.r
      u.uShape.value = [f.shape.a, f.shape.bt, f.shape.bb, f.shape.nt]
      u.uNb.value = f.shape.nb
      renderer.render({ scene: mesh })
    },
    dispose() {
      disposed = true
      img.onload = null
      tri.remove()
      program.remove()
      gl.deleteTexture(tex.texture)
      gl.getExtension("WEBGL_lose_context")?.loseContext()
      canvas.remove()
    },
  }
}

// ---------------------------------------------------------------------------------------------
// Component

const CSS = `
.c3{position:relative;width:100%;isolation:isolate;overflow:clip;background:var(--c3-sky);color:var(--c3-ink);
  font-family:var(--c3-sans,ui-sans-serif,system-ui,sans-serif);-webkit-font-smoothing:antialiased;
  --c3-pad:clamp(20px,5vw,72px);min-height:min(860px,calc(100dvh - 64px))}
.c3-art{position:absolute;inset:0;z-index:0}
.c3-canvas{position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none}
.c3-fallback{position:absolute;inset:0;background-repeat:no-repeat;pointer-events:none}
.c3-fallback.is-washed{filter:contrast(.4) brightness(1.5) saturate(.45)}
.c3-fallback-tint{position:absolute;inset:0;mix-blend-mode:multiply;transition:background-color .3s}
.c3-pair,.c3-shade{position:absolute;left:0;top:0;width:0;height:0;overflow:visible;pointer-events:none;will-change:transform}
.c3-shade{filter:blur(var(--c3-blur,5px));opacity:.24}
.c3-copy{position:relative;z-index:1;display:flex;flex-direction:column;gap:22px;
  width:min(560px,44vw);padding:clamp(28px,4.4vh,48px) 0 40px var(--c3-pad)}
.c3-eyebrow{font-family:var(--c3-mono,ui-monospace,monospace);font-size:11px;letter-spacing:.16em;text-transform:uppercase}
.c3-title{margin:0;font-family:var(--c3-serif,Georgia,serif);font-weight:400;line-height:.98;letter-spacing:-.01em}
.c3-name{display:block;font-size:clamp(56px,6.4vw,92px)}
.c3-line{display:block;margin-top:10px;font-size:clamp(25px,2.25vw,33px);line-height:1.12;max-width:20ch}
.c3-line em,.c3-name em{font-style:italic}
.c3-lede{margin:0;font-size:15.5px;line-height:1.55;max-width:44ch;min-height:3.1em}
.c3-group{display:flex;flex-direction:column;gap:10px}
.c3-legend{display:flex;gap:10px;align-items:baseline;font-family:var(--c3-mono,monospace);font-size:11px;letter-spacing:.14em;text-transform:uppercase}
.c3-legend b{font-weight:500;letter-spacing:.04em;text-transform:none;font-family:var(--c3-sans,sans-serif);font-size:13.5px}
.c3-blanks{display:flex;gap:clamp(10px,1.6vw,22px)}
.c3-blank{all:unset;box-sizing:border-box;cursor:pointer;display:grid;grid-template-columns:52px auto;align-items:center;gap:10px;
  padding:4px 10px 4px 4px;border-radius:30px;min-height:56px}
.c3-blank:focus-visible,.c3-cut:focus-visible,.c3-mm:focus-visible,.c3-strip-lens:focus-visible{outline:1.5px dashed var(--c3-ink);outline-offset:3px}
.c3-blank svg{display:block;overflow:visible}
.c3-blank .jaw{transform-origin:26px 26px;transform:scale(1.25);opacity:0;transition:transform .32s cubic-bezier(.3,1.4,.5,1),opacity .2s}
.c3-blank[data-state=checked] .jaw{transform:scale(1);opacity:1}
.c3-blank-text{display:flex;flex-direction:column;gap:2px;line-height:1.2;white-space:nowrap}
.c3-blank-name{font-size:14px;font-weight:500}
.c3-blank-t{font-family:var(--c3-mono,monospace);font-size:11px;letter-spacing:.04em}
.c3-cut svg{display:block;overflow:visible}
.c3-fit{display:flex;flex-wrap:wrap;align-items:center;gap:8px 30px}
.c3-fit-group{display:flex;align-items:center;gap:12px}
.c3-fit-items{display:flex;gap:2px}
.c3-fit-now{margin:0;flex-basis:100%;font-size:13px;margin-top:-4px}
.c3-fit-unit{font-family:var(--c3-mono,monospace);font-size:11px;margin-left:-4px}
.c3-cut{all:unset;box-sizing:border-box;cursor:pointer;display:grid;place-items:center;width:58px;height:44px;border-radius:22px;position:relative}
.c3-cut .hole{fill:var(--c3-acetate);stroke:color-mix(in oklch,var(--c3-acetate) 62%,black);stroke-width:.8;opacity:.38;transition:opacity .22s}
.c3-cut[data-state=checked] .hole{opacity:1}
.c3-cut::after,.c3-mm::after{content:"";position:absolute;left:50%;bottom:3px;width:4px;height:4px;margin-left:-2px;border-radius:50%;
  background:var(--c3-ink);transform:scale(0);transition:transform .3s cubic-bezier(.3,1.5,.5,1)}
.c3-cut[data-state=checked]::after,.c3-mm[data-state=checked]::after{transform:scale(1)}
.c3-mm{all:unset;box-sizing:border-box;cursor:pointer;position:relative;display:grid;place-items:center;width:44px;height:44px;
  font-family:var(--c3-serif,Georgia,serif);font-size:24px;line-height:1;color:color-mix(in oklch,var(--c3-ink) 68%,var(--c3-sky));transition:color .2s}
.c3-mm[data-state=checked]{color:var(--c3-ink)}
    repeating-linear-gradient(90deg,var(--c3-ink) 0 1px,transparent 1px 5px);
  background-size:100% 11px,100% 5px;background-repeat:no-repeat;background-position:0 0,0 0}
.c3-buy{display:flex;flex-wrap:wrap;align-items:center;gap:14px 24px;margin-top:4px}
.c3-price{font-family:var(--c3-serif,Georgia,serif);font-size:44px;line-height:1;font-variant-numeric:lining-nums;margin-right:6px}
.c3-case{all:unset;box-sizing:border-box;position:relative;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:12px;
  min-width:232px;height:58px;padding:0 30px;border-radius:29px;background:var(--c3-case);color:var(--c3-lining);
  font-size:15.5px;font-weight:600;letter-spacing:.01em;
  box-shadow:0 1px 0 color-mix(in oklch,var(--c3-case) 60%,black),0 10px 22px -12px color-mix(in oklch,var(--c3-shadow) 80%,transparent);
  transition:transform .14s,box-shadow .14s}
.c3-case::before{content:"";position:absolute;inset:6px;border-radius:23px;border:1.5px dashed color-mix(in oklch,var(--c3-lining) 70%,transparent);transition:inset .14s}
.c3-case::after{content:"";position:absolute;left:50%;bottom:-4px;width:24px;height:8px;margin-left:-12px;border-radius:2px 2px 3px 3px;
  background:oklch(0.74 0.1 82);box-shadow:inset 0 -1.5px 0 oklch(0.52 0.08 70),0 1px 1px color-mix(in oklch,var(--c3-shadow) 50%,transparent);transition:transform .14s}
.c3-case:hover::before{inset:5px}
.c3-case:active{transform:translateY(1px)}
.c3-case:active::before{inset:4px}
.c3-case:active::after{transform:translateY(-2px)}
.c3-case:focus-visible{outline:2px solid var(--c3-ink);outline-offset:3px}
.c3-case:disabled{cursor:default;background:transparent;color:var(--c3-ink);box-shadow:none;border:1.5px dashed color-mix(in oklch,var(--c3-ink) 55%,transparent)}
.c3-case:disabled::before,.c3-case:disabled::after{display:none}
.c3-case-label{position:relative}
.c3-small{margin:0;font-size:13px;line-height:1.45}
.c3-pencil{margin:0;font-family:var(--c3-serif,Georgia,serif);font-style:italic;font-size:19px;color:var(--c3-pencil)}
.c3-link{all:unset;cursor:pointer;font-size:13.5px;text-decoration:underline;text-underline-offset:3px;font-weight:500}
.c3-link:focus-visible{outline:1.5px dashed var(--c3-ink);outline-offset:3px}
.c3-notify{display:flex;flex-wrap:wrap;gap:8px 16px;align-items:flex-end}
.c3-notify label{display:flex;flex-direction:column;gap:4px;font-family:var(--c3-mono,monospace);font-size:10.5px;letter-spacing:.1em;text-transform:uppercase}
.c3-notify input{all:unset;box-sizing:border-box;width:min(250px,70vw);height:40px;font-family:var(--c3-sans,sans-serif);font-size:16px;letter-spacing:0;text-transform:none;
  border-bottom:1.5px solid var(--c3-ink)}
.c3-notify input:focus-visible{border-bottom-width:2.5px}
.c3-notify input[aria-invalid=true]{border-bottom-color:var(--c3-rule)}
.c3-stage{display:none}
.c3-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.c3-band-labels{position:absolute;inset:0;z-index:1}
.c3-strip-lens{all:unset;box-sizing:border-box;position:absolute;cursor:pointer;border-radius:50%}
.c3-strip-cap{position:absolute;transform:translateX(-50%);text-align:center;font-size:13px;font-weight:500;white-space:nowrap;pointer-events:none}
.c3-strip-cap small{display:block;font-family:var(--c3-mono,monospace);font-size:10.5px;font-weight:400;margin-top:2px}
.c3[data-variant=strip]{display:flex;flex-direction:column;min-height:0}
.c3[data-variant=strip] .c3-art{position:relative;inset:auto;height:230px;flex:none}
.c3[data-variant=strip] .c3-copy{width:auto;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);column-gap:clamp(32px,6vw,96px);
  align-items:start;padding:40px var(--c3-pad) 48px}
.c3[data-variant=strip] .c3-col{display:flex;flex-direction:column;gap:22px}
.c3-col{display:contents}
@media (max-width:860px){
  .c3{display:flex;flex-direction:column;min-height:0}
  .c3[data-variant=strip] .c3-art{height:210px}
  .c3-stage{display:block;height:max(340px,50vh);margin:-28px -20px 0}
  .c3[data-variant=strip] .c3-stage{display:none}
  .c3-copy,.c3[data-variant=strip] .c3-copy{display:flex;width:auto;padding:28px 20px 40px}
  .c3[data-variant=strip] .c3-col{display:contents}
  .c3-blanks{display:grid;grid-template-columns:repeat(3,1fr);gap:6px}
  .c3-blank{grid-template-columns:1fr;justify-items:center;text-align:center;padding:4px 0;border-radius:12px}
  .c3-blank-text{align-items:center}
  .c3-case{min-width:0;flex:1}
}
`

interface Tween<T> {
  from: T
  to: T
  t0: number
  dur: number
}

function useStableRef<T>(value: T) {
  const ref = useRef(value)
  useEffect(() => {
    ref.current = value
  })
  return ref
}

export function CategoryThree({
  variant = "held",
  content,
  currency = "EUR",
  locale = "en-GB",
  colors: colorsProp,
  image,
  imageHorizon = 0.4912,
  imageAspect = 2048 / 1360,
  defaultSelection,
  onAdd,
  onBagChange,
  className,
  style,
}: CategoryThreeProps) {
  const labels = { ...CATEGORY_THREE_DEFAULT_CONTENT, ...content }
  const { product, options, prices } = labels
  const colors = { ...CATEGORY_THREE_COLORS, ...colorsProp }
  const shapes = options.shapes ?? (["round", "panto", "square"] as CategoryThreeShape[])
  const firstLens = options.lenses[0]
  const [lens, setLens] = useState(defaultSelection?.lens ?? firstLens?.id ?? "")
  const [shape, setShape] = useState<CategoryThreeShape>(
    defaultSelection?.shape ?? shapes[0] ?? "round",
  )
  const [bridge, setBridge] = useState(
    defaultSelection?.bridge ?? options.bridges[options.bridges.length - 1] ?? 21,
  )
  const [bag, setBag] = useState(0)
  const [flash, setFlash] = useState(false)
  const [message, setMessage] = useState("")
  const [email, setEmail] = useState("")
  const [emailError, setEmailError] = useState(false)
  const [fallback, setFallback] = useState(false)
  const [, setTick] = useState(0)
  const reduced = usePrefersReducedMotion()
  const uid = useId()

  const sectionRef = useRef<HTMLElement>(null)
  const artRef = useRef<HTMLDivElement>(null)
  // The sea and the lenses (WebGL) are built the first time the section nears the viewport.
  const { ready: seen } = useLazyGraphics(sectionRef)
  const copyRef = useRef<HTMLDivElement>(null)
  const pairRef = useRef<HTMLDivElement>(null)
  const shadeRef = useRef<HTMLDivElement>(null)
  const fbLensRef = useRef<HTMLDivElement>(null)
  const active = useActive(sectionRef)
  const pointer = useEffectPointer(sectionRef, {
    path: (s) => [0.5 + 0.36 * Math.sin(0.45 * s), 0.25 + 0.16 * Math.sin(0.7 * s + 0.4)],
  })

  const current = options.lenses.find((l) => l.id === lens) ?? firstLens
  const sold = options.soldOut
  const isSold = !!sold && sold.lens === lens && sold.shape === shape && sold.bridge === bridge
  const price = prices[lens] ?? 0
  const money = new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  })
  const priceText = money.format(price)
  const selection: CategoryThreeSelection = { lens, shape, bridge }

  // ---- per-frame state (no renders)
  const sim = useRef({
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    ax: 0,
    rot: 0,
    rotV: 0,
    yaw: 0,
    yawV: 0,
    tag: 0,
    tagV: 0,
    sway: 0,
    swayV: 0,
    lastScroll: 0,
    placed: false,
    hover: [0, 0, 0],
    dirty: true,
    lastArms: "",
    lastShape: "",
  })
  const geo = useRef({
    w: 1,
    h: 1,
    r: 60,
    horizon: 0.5,
    imgO: [0, 0] as [number, number],
    imgS: [1, 1] as [number, number],
    rest: [0, 0] as [number, number],
    box: [0, 0, 0, 0] as [number, number, number, number],
    artOff: [0, 0] as [number, number],
    secW: 1,
    secH: 1,
    narrow: false,
  })
  const shapeTw = useRef<Tween<ShapeParams>>({
    from: SHAPES[shape],
    to: SHAPES[shape],
    t0: 0,
    dur: 0,
  })
  const lensLab = (id: string) =>
    colorToOklab(options.lenses.find((l) => l.id === id)?.color ?? "#777")
  const lensExp = (id: string) =>
    0.42 + 2.2 * (options.lenses.find((l) => l.id === id)?.transmission ?? 0.15)
  const tintTw = useRef<Tween<{ lab: Oklab; exp: number }>>({
    from: { lab: lensLab(lens), exp: lensExp(lens) },
    to: { lab: lensLab(lens), exp: lensExp(lens) },
    t0: 0,
    dur: 0,
  })
  const clock = useRef(0)
  const engine = useRef<Engine | null>(null)
  const live = useStableRef({
    variant,
    reduced,
    colors,
    lenses: options.lenses,
    lens,
    imageHorizon,
    imageAspect,
  })

  // Shape and tint tweens start from wherever the current ones are.
  useEffect(() => {
    const tw = shapeTw.current
    const k = tw.dur ? ease(clamp((clock.current - tw.t0) / tw.dur, 0, 1)) : 1
    shapeTw.current = {
      from: mixShape(tw.from, tw.to, k),
      to: SHAPES[shape],
      t0: clock.current,
      dur: reduced ? 0 : SHAPE_SECONDS,
    }
    sim.current.dirty = true
  }, [shape, reduced])
  useEffect(() => {
    const tw = tintTw.current
    const k = tw.dur ? clamp((clock.current - tw.t0) / tw.dur, 0, 1) : 1
    const lab: Oklab = [0, 1, 2].map((i) =>
      lerp(tw.from.lab[i] ?? 0, tw.to.lab[i] ?? 0, k),
    ) as Oklab
    tintTw.current = {
      from: { lab, exp: lerp(tw.from.exp, tw.to.exp, k) },
      to: { lab: lensLab(lens), exp: lensExp(lens) },
      t0: clock.current,
      dur: TINT_SECONDS,
    }
    sim.current.dirty = true
  }, [lens])

  // ---- measuring
  useEffect(() => {
    const section = sectionRef.current
    const art = artRef.current
    const copy = copyRef.current
    if (!section || !art || !copy) return
    const measure = () => {
      const { variant: v, imageHorizon: hz, imageAspect: asp } = live.current
      const sr = section.getBoundingClientRect()
      const ar = art.getBoundingClientRect()
      const cr = copy.getBoundingClientRect()
      const g = geo.current
      const w = Math.max(1, ar.width)
      const h = Math.max(1, ar.height)
      g.w = w
      g.h = h
      g.narrow = w < 700
      g.secW = sr.width
      g.secH = sr.height
      g.artOff = [ar.left - sr.left, ar.top - sr.top]
      // Phones: the sea runs behind the whole column; the pair has a stage at the top of it.
      const stageEl = copy.querySelector("[data-c3-stage]")?.getBoundingClientRect()
      const stage = stageEl && stageEl.height > 0 && v !== "strip" ? stageEl : null
      // Desktop: the horizon runs through the lens blanks, so it never moves when the copy grows.
      const anchor = copy.querySelector("[data-c3-horizon]")?.getBoundingClientRect()
      g.horizon =
        v === "strip"
          ? 0.4
          : stage
            ? (stage.top + stage.height * 0.56 - ar.top) / h
            : anchor
              ? clamp((anchor.top + anchor.height / 2 - ar.top) / h, 0.3, 0.7)
              : 0.47
      // Cover the art with the photograph, its horizon on ours (the sea is folded below the photo).
      const hy = g.horizon * h
      const ph = Math.max(hy / hz, w / asp)
      const pw = ph * asp
      g.imgS = [pw, ph]
      g.imgO = [(w - pw) / 2, hy - hz * ph]
      if (v === "strip") {
        g.r = Math.min(h * 0.27, w * (g.narrow ? 0.105 : 0.055))
      } else {
        const safe = stage ? 0 : cr.right - ar.left + 28
        const room = w - safe - 24
        g.r = stage
          ? Math.min(
              (w - 20) / (EXTENT.left + EXTENT.right),
              stage.height / (EXTENT.top + EXTENT.bottom + 1.4),
            )
          : clamp(room / (EXTENT.left + EXTENT.right + 0.9), 56, Math.min(124, h / 6.2))
        const r = g.r
        const x0 = safe + EXTENT.left * r + (stage ? 8 : 0)
        const x1 = w - (stage ? 8 : 16) - EXTENT.right * r
        // The lenses keep the horizon in them, or sink into the sea; a sky-only view is flat.
        const sTop = stage ? stage.top - ar.top : 0
        const sBot = stage ? stage.bottom - ar.top : h
        const y0 = Math.max(sTop + 16 + EXTENT.top * r, hy - (stage ? 0.4 : 0.55) * r)
        const y1 = Math.min(sBot - 16 - EXTENT.bottom * r, hy + (stage ? 0.35 : 1.9) * r)
        g.box = [x0, Math.max(x0, x1), y0, Math.max(y0, y1)]
        g.rest = [
          x0 <= x1 ? (x0 + x1) / 2 + (stage ? 0 : 0.1 * (x1 - x0)) : x0,
          clamp(hy, y0, Math.max(y0, y1)),
        ]
        if (!sim.current.placed) {
          sim.current.x = g.rest[0]
          sim.current.y = g.rest[1]
          sim.current.placed = true
        }
      }
      sim.current.dirty = true
      setTick((n) => n + 1)
      sim.current.lastArms = ""
      sim.current.lastShape = ""
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(section)
    ro.observe(copy)
    return () => ro.disconnect()
  }, [variant, live])

  // ---- engine (own canvas per mount: StrictMode safe)
  useEffect(() => {
    const art = artRef.current
    if (!art || !seen) return
    const { colors: c } = live.current
    const e = createEngine(art, image, colorToOklab(c.sky), colorToOklab(c.glare), () => {
      sim.current.dirty = true
    })
    if (!e) setFallback(true)
    engine.current = e
    return () => {
      e?.dispose()
      engine.current = null
    }
  }, [seen, image, live])

  // ---- the frame
  useFrame(active, (t, dt) => {
    clock.current = t
    const s = sim.current
    const g = geo.current
    const L = live.current
    const r = g.r
    const strip = L.variant === "strip"
    const still = L.reduced || L.variant === "resting"

    // Tweens.
    const stw = shapeTw.current
    const sk = stw.dur ? ease(clamp((t - stw.t0) / stw.dur, 0, 1)) : 1
    const sh = mixShape(stw.from, stw.to, sk)
    const ttw = tintTw.current
    const tk = ttw.dur ? clamp((t - ttw.t0) / ttw.dur, 0, 1) : 1
    const tintLab: Oklab = [0, 1, 2].map((i) =>
      lerp(ttw.from.lab[i] ?? 0, ttw.to.lab[i] ?? 0, tk),
    ) as Oklab
    const exp = lerp(ttw.from.exp, ttw.to.exp, tk)
    if (sk < 1 || tk < 1) s.dirty = true

    if (!strip) {
      // Target: the hand on the bridge, kept to the pair's own side of the copy.
      const p = pointer.current
      let tx = g.rest[0]
      let ty = g.rest[1]
      if (!still && p.inside) {
        const px = p.x * g.secW - g.artOff[0]
        const py = p.y * g.secH - g.artOff[1]
        const inArt = py > -40 && py < g.h + 40
        if (inArt) {
          tx = clamp(px, g.box[0], g.box[1])
          ty = clamp(py, g.box[2], g.box[3])
        }
      }
      // Phones: the pair sways a few px with the scroll and settles.
      const sc = typeof window === "undefined" ? 0 : window.scrollY
      const sv = dt > 0 ? (sc - s.lastScroll) / dt : 0
      s.lastScroll = sc
      const swayT = g.narrow && !still ? clamp(-sv * 0.012, -6, 6) : 0
      if (still) {
        s.x = tx
        s.y = ty
        s.vx = s.vy = s.ax = 0
        s.rot = s.rotV = s.yaw = s.yawV = 0
        s.tag = s.tagV = 0
      } else {
        const k = SPRING_W * SPRING_W
        const c = 2 * SPRING_Z * SPRING_W
        const n = Math.max(1, Math.ceil(dt / (1 / 120)))
        const h = dt / n
        for (let i = 0; i < n; i++) {
          const ax = k * (tx - s.x) - c * s.vx
          const ay = k * (ty - s.y) - c * s.vy
          s.vx += ax * h
          s.vy += ay * h
          s.x += s.vx * h
          s.y += s.vy * h
          s.ax = ax
          const rollT = clamp(s.vx * ROLL_PER_SPEED, -ROLL_MAX, ROLL_MAX)
          s.rotV += (180 * (rollT - s.rot) - 18 * s.rotV) * h
          s.rot += s.rotV * h
          const yawT = clamp(-s.vx * 0.00022, -YAW_MAX, YAW_MAX)
          s.yawV += (120 * (yawT - s.yaw) - 16 * s.yawV) * h
          s.yaw += s.yawV * h
          const len = (STRING + TAG_H * 0.5) * r
          s.tagV +=
            (-(2600 / len) * Math.sin(s.tag) - 2.4 * s.tagV - (ax / len) * Math.cos(s.tag)) * h
          s.tag = clamp(s.tag + s.tagV * h, -0.8, 0.8)
          s.swayV += (140 * (swayT - s.sway) - 14 * s.swayV) * h
          s.sway += s.swayV * h
        }
      }
      const moving =
        Math.abs(s.vx) + Math.abs(s.vy) > 0.5 ||
        Math.abs(s.tagV) > 0.002 ||
        Math.abs(s.x - tx) + Math.abs(s.y - ty) > 0.3 ||
        Math.abs(s.swayV) > 0.05
      if (moving) s.dirty = true
    } else {
      // Strip: the blank under the hand rises a little.
      const p = pointer.current
      const xs = g.narrow ? STRIP_X.narrow : STRIP_X.wide
      const hy = g.horizon * g.h
      for (let i = 0; i < 3; i++) {
        const cx = (xs[i] ?? 0.5) * g.w
        const px = p.x * g.secW - g.artOff[0]
        const py = p.y * g.secH - g.artOff[1]
        const over = !L.reduced && p.inside && Math.hypot(px - cx, py - hy) < r * 1.5 ? 1 : 0
        const cur = s.hover[i] ?? 0
        const next = cur + (over - cur) * (1 - Math.exp(-10 * dt))
        if (Math.abs(next - cur) > 0.0005) s.dirty = true
        s.hover[i] = next
      }
    }
    if (!s.dirty) return
    s.dirty = false

    const tintRgb = oklabToRgb(tintLab)
    const pairEl = pairRef.current
    const shadeEl = shadeRef.current
    let centres: number[] = []
    let tints: number[] = []
    let exps: number[] = []
    let n = 2
    let rot = 0
    let shapeOut = sh
    if (!strip) {
      const geoP = pairGeometry(sh, r, s.yaw, L.variant === "resting")
      const y = s.y + s.sway
      shapeOut = { ...sh, a: sh.a * geoP.fx }
      rot = s.rot
      const c = Math.cos(rot)
      const sn = Math.sin(rot)
      centres = [s.x - geoP.cx * c, y - geoP.cx * sn, s.x + geoP.cx * c, y + geoP.cx * sn, 0, 0]
      tints = [...tintLab, ...tintLab, 0, 0, 0]
      exps = [exp, exp, 1]
      const key = `${sh.a.toFixed(4)}${sh.nt.toFixed(3)}${sh.bb.toFixed(4)}|${r.toFixed(1)}`
      const armsKey = s.yaw.toFixed(3)
      if (pairEl && shadeEl) {
        const setD = (root: HTMLElement, sel: string, d: string) =>
          root.querySelector(sel)?.setAttribute("d", d)
        if (key !== s.lastShape || armsKey !== s.lastArms) {
          for (const root of [pairEl, shadeEl]) {
            setD(root, "[data-p=rims]", geoP.rims)
            setD(root, "[data-p=bridge]", geoP.bridge)
            setD(root, "[data-p=ends]", geoP.ends)
            setD(root, "[data-p=arms]", geoP.arms)
          }
          setD(pairEl, "[data-p=lensedge]", geoP.lenses)
          setD(pairEl, "[data-p=far]", geoP.far)
          const rv = pairEl.querySelectorAll("[data-p=rivet]")
          geoP.rivets.forEach(([x, yy], i) => {
            rv[i]?.setAttribute("cx", x.toFixed(1))
            rv[i]?.setAttribute("cy", yy.toFixed(1))
            rv[i]?.setAttribute("r", (0.03 * r).toFixed(2))
          })
          for (const root of [pairEl, shadeEl]) {
            root.querySelectorAll<SVGGElement>("[data-p=tie]").forEach((el) => {
              el.setAttribute(
                "transform",
                `translate(${geoP.tie[0].toFixed(1)} ${geoP.tie[1].toFixed(1)})`,
              )
            })
          }
          s.lastShape = key
          s.lastArms = armsKey
        }
        const deg = (rot * 180) / Math.PI
        pairEl.style.transform = `translate(${s.x.toFixed(2)}px,${y.toFixed(2)}px) rotate(${deg.toFixed(3)}deg)`
        const lift = clamp(Math.hypot(s.vx, s.vy) / 1600, 0, 1)
        const resting = L.variant === "resting"
        const ox = (resting ? 0.04 : 0.09 + 0.05 * lift) * r
        const oy = (resting ? 0.07 : 0.17 + 0.08 * lift) * r
        shadeEl.style.transform = `translate(${(s.x + ox).toFixed(2)}px,${(y + oy).toFixed(2)}px) rotate(${deg.toFixed(3)}deg)`
        shadeEl.style.setProperty(
          "--c3-blur",
          `${((resting ? 0.03 : 0.05 + 0.03 * lift) * r).toFixed(1)}px`,
        )
        const tagDeg = ((s.tag - rot) * 180) / Math.PI
        for (const root of [pairEl, shadeEl]) {
          root
            .querySelector("[data-p=swing]")
            ?.setAttribute("transform", `rotate(${tagDeg.toFixed(2)})`)
        }
        // The far (or folded) temples are seen through the lens: acetate darkened by the tint.
        const fold = pairEl.querySelector("[data-p=far]")
        if (fold) {
          const al = colorToOklab(L.colors.acetate)
          const fl = oklabToRgb([
            al[0] * exp * 0.62,
            (al[1] + tintLab[1]) * 0.5,
            (al[2] + tintLab[2]) * 0.5,
          ])
          fold.setAttribute("stroke", `rgb(${fl.map((v) => Math.round(v * 255)).join(",")})`)
        }
      }
      // CSS fallback: a clipped copy of the photo with the tint multiplied.
      const fb = fbLensRef.current
      if (fb) {
        const inner = (x: number, yy: number) =>
          superPath(0, 0, shapeOut.a * r, sh.bt * r, sh.bb * r, sh.nt, sh.nb, rot, x, yy, 48)
        fb.style.clipPath = `path('${inner(centres[0] ?? 0, centres[1] ?? 0)}${inner(centres[2] ?? 0, centres[3] ?? 0)}')`
        fb.style.filter = `brightness(${exp.toFixed(3)})`
        const tintEl = fb.firstElementChild as HTMLElement | null
        if (tintEl)
          tintEl.style.backgroundColor = `rgb(${tintRgb.map((v) => Math.round(v * 255)).join(",")})`
      }
    } else {
      n = 3
      const xs = g.narrow ? STRIP_X.narrow : STRIP_X.wide
      const hy = g.horizon * g.h
      for (let i = 0; i < 3; i++) {
        const l = L.lenses[i]
        const cx = (xs[i] ?? 0.5) * g.w
        const cy = hy - 6 * (s.hover[i] ?? 0)
        centres.push(cx, cy)
        const sel = l?.id === L.lens
        tints.push(...(sel ? tintLab : colorToOklab(l?.color ?? "#777")))
        exps.push(sel ? exp : 0.42 + 2.2 * (l?.transmission ?? 0.15))
        const art = artRef.current
        const rimEl = art?.querySelector(`[data-strip-rim="${i}"]`)
        const edgeEl = art?.querySelector(`[data-strip-edge="${i}"]`)
        const shEl = art?.querySelector(`[data-strip-shade="${i}"]`)
        const rim = RIM * r
        const outerD = superPath(
          cx,
          cy,
          sh.a * r + rim,
          sh.bt * r + RIM_TOP * r,
          sh.bb * r + RIM_BOT * r,
          sh.nt,
          sh.nb,
        )
        const innerD = superPath(cx, cy, sh.a * r, sh.bt * r, sh.bb * r, sh.nt, sh.nb)
        rimEl?.setAttribute("d", outerD + innerD)
        rimEl?.setAttribute("opacity", sel ? "1" : "0")
        edgeEl?.setAttribute("d", innerD)
        shEl?.setAttribute("d", outerD + innerD)
        shEl?.setAttribute("opacity", sel ? "0.24" : "0")
        shEl?.setAttribute(
          "transform",
          `translate(${(0.08 * r).toFixed(1)} ${(0.16 * r + 4 * (s.hover[i] ?? 0)).toFixed(1)})`,
        )
      }
    }
    engine.current?.draw({
      w: g.w,
      h: g.h,
      imgO: g.imgO,
      imgS: g.imgS,
      centres,
      tints,
      exps,
      n,
      rot,
      r,
      shape: shapeOut,
    })
  })

  // ---- actions
  const describe = () =>
    `${product.name}, ${labels.shapes[shape].toLowerCase()}, ${current?.short ?? lens}, bridge ${bridge} ${labels.bridgeUnit}`
  const flashTimer = useRef(0)
  useEffect(() => () => window.clearTimeout(flashTimer.current), [])
  const add = () => {
    if (isSold) return
    const next = bag + 1
    setBag(next)
    setFlash(true)
    window.clearTimeout(flashTimer.current)
    flashTimer.current = window.setTimeout(() => setFlash(false), 2600)
    setMessage(labels.added(describe(), next))
    onAdd?.(selection, next)
    onBagChange?.(next)
  }
  const submitNotify = (e: FormEvent) => {
    e.preventDefault()
    const ok = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
    setEmailError(!ok)
    if (ok && sold) setMessage(labels.notified(email.trim(), sold.until))
  }
  const otherBridge = options.bridges.find((b) => b !== bridge)

  const vars = {
    "--c3-sky": colors.sky,
    "--c3-ink": colors.ink,
    "--c3-acetate": colors.acetate,
    "--c3-case": colors.case,
    "--c3-lining": colors.lining,
    "--c3-rule": colors.rule,
    "--c3-pencil": colors.pencil,
    "--c3-card": colors.card,
    "--c3-shadow": colors.shadow,
  } as CSSProperties

  const pairSvg = (shade: boolean) => (
    <svg width="1" height="1" overflow="visible" aria-hidden="true" focusable="false">
      {shade ? (
        <g fill={colors.shadow} stroke={colors.shadow}>
          <path
            data-p="arms"
            fill="none"
            strokeWidth={0.11 * geo.current.r}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path data-p="rims" fillRule="evenodd" stroke="none" />
          <path data-p="bridge" stroke="none" />
          <path data-p="ends" stroke="none" />
          <g data-p="tie">
            <g data-p="swing">
              <TagShape r={geo.current.r} fill={colors.shadow} />
            </g>
          </g>
        </g>
      ) : (
        <g>
          <path
            data-p="arms"
            fill="none"
            stroke={`color-mix(in oklch, ${colors.acetate} 82%, black)`}
            strokeWidth={0.11 * geo.current.r}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            data-p="far"
            fill="none"
            strokeWidth={0.1 * geo.current.r}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path data-p="ends" fill={`color-mix(in oklch, ${colors.acetate} 90%, black)`} />
          <path
            data-p="rims"
            fillRule="evenodd"
            fill={colors.acetate}
            stroke={`color-mix(in oklch, ${colors.acetate} 62%, black)`}
            strokeWidth={0.9}
          />
          <path
            data-p="lensedge"
            fill="none"
            stroke={`color-mix(in oklch, ${colors.acetate} 55%, black)`}
            strokeWidth={1.4}
            opacity={0.55}
          />
          <path
            data-p="bridge"
            fill={colors.acetate}
            stroke={`color-mix(in oklch, ${colors.acetate} 62%, black)`}
            strokeWidth={0.9}
          />
          {[0, 1, 2, 3].map((i) => (
            <circle
              key={i}
              data-p="rivet"
              fill="oklch(0.66 0.02 85)"
              stroke="oklch(0.42 0.02 85)"
              strokeWidth={0.6}
            />
          ))}
          <g data-p="tie">
            <g data-p="swing">
              <TagShape
                r={geo.current.r}
                fill={colors.card}
                ink={colors.ink}
                price={priceText}
                mark={product.mark ?? product.name}
              />
            </g>
          </g>
        </g>
      )}
    </svg>
  )

  const lensPicker =
    variant === "strip" ? null : (
      <div className="c3-group">
        <div className="c3-legend" id={`${uid}-lens`}>
          {labels.lens} <b>{current?.name}</b>
        </div>
        <RadioGroup.Root
          className="c3-blanks"
          data-c3-horizon=""
          value={lens}
          onValueChange={setLens}
          orientation="horizontal"
          loop
          aria-labelledby={`${uid}-lens`}
        >
          {options.lenses.map((l) => (
            <RadioGroup.Item
              key={l.id}
              value={l.id}
              className="c3-blank"
              aria-label={`${l.name}, ${l.material}, ${Math.round(l.transmission * 100)}% transmission, ${money.format(prices[l.id] ?? 0)}`}
            >
              <LensBlank color={l.color} ink={colors.ink} sky={colors.sky} />
              <span className="c3-blank-text" aria-hidden="true">
                <span className="c3-blank-name">{l.name}</span>
                <span className="c3-blank-t">
                  {Math.round(l.transmission * 100)}% · {money.format(prices[l.id] ?? 0)}
                </span>
              </span>
            </RadioGroup.Item>
          ))}
        </RadioGroup.Root>
      </div>
    )

  const fit = (
    <div className="c3-fit">
      <div className="c3-fit-group">
        <span className="c3-legend" id={`${uid}-shape`}>
          {labels.shape}
        </span>
        <RadioGroup.Root
          className="c3-fit-items"
          value={shape}
          onValueChange={(v) => setShape(v as CategoryThreeShape)}
          orientation="horizontal"
          loop
          aria-labelledby={`${uid}-shape`}
        >
          {shapes.map((sId) => (
            <RadioGroup.Item
              key={sId}
              value={sId}
              className="c3-cut"
              aria-label={labels.shapes[sId]}
              title={labels.shapes[sId]}
            >
              <ShapeCut shape={sId} />
            </RadioGroup.Item>
          ))}
        </RadioGroup.Root>
      </div>
      <div className="c3-fit-group">
        <span className="c3-legend" id={`${uid}-bridge`}>
          {labels.bridge}
        </span>
        <RadioGroup.Root
          className="c3-fit-items"
          value={String(bridge)}
          onValueChange={(v) => setBridge(Number(v))}
          orientation="horizontal"
          loop
          aria-labelledby={`${uid}-bridge`}
        >
          {options.bridges.map((b) => (
            <RadioGroup.Item
              key={b}
              value={String(b)}
              className="c3-mm"
              aria-label={`${b} ${labels.bridgeUnit}`}
            >
              <span aria-hidden="true">{b}</span>
            </RadioGroup.Item>
          ))}
        </RadioGroup.Root>
        <span className="c3-fit-unit" aria-hidden="true">
          {labels.bridgeUnit}
        </span>
      </div>
      <p className="c3-fit-now" aria-hidden="true">
        {labels.shapes[shape]}, {bridge} {labels.bridgeUnit}
      </p>
    </div>
  )

  const buy = (
    <div className="c3-group" style={{ gap: 12 }}>
      <div className="c3-buy">
        <span className="c3-price">
          <span className="c3-sr">{labels.priceLabel} </span>
          {priceText}
        </span>
        <button type="button" className="c3-case" onClick={add} disabled={isSold}>
          <span className="c3-case-label">
            {isSold ? labels.unavailable : flash ? labels.inBag(bag) : labels.add}
          </span>
        </button>
      </div>
      {isSold && sold ? (
        <div className="c3-group" style={{ gap: 8 }}>
          <p className="c3-pencil">
            {labels.soldNote({
              shape: labels.shapes[shape],
              lens: current?.short ?? lens,
              bridge,
              until: sold.until,
            })}
          </p>
          {otherBridge !== undefined && (
            <button
              type="button"
              className="c3-link"
              onClick={() => setBridge(otherBridge)}
              style={{ alignSelf: "flex-start" }}
            >
              {labels.takeOther(otherBridge)}
            </button>
          )}
          <form className="c3-notify" onSubmit={submitNotify} noValidate>
            <label>
              {labels.email}
              <input
                type="email"
                inputMode="email"
                autoComplete="email"
                value={email}
                placeholder={labels.emailPlaceholder}
                aria-invalid={emailError}
                aria-describedby={emailError ? `${uid}-err` : undefined}
                onChange={(e) => {
                  setEmail(e.target.value)
                  if (emailError) setEmailError(false)
                }}
              />
            </label>
            <button type="submit" className="c3-link">
              {labels.notify}
            </button>
            {emailError && (
              <span
                id={`${uid}-err`}
                className="c3-small"
                style={{ flexBasis: "100%", color: colors.rule }}
              >
                {labels.emailInvalid}
              </span>
            )}
          </form>
        </div>
      ) : (
        <p className="c3-small">{labels.reassurance}</p>
      )}
    </div>
  )

  const heading = (
    <>
      {product.eyebrow && <div className="c3-eyebrow">{product.eyebrow}</div>}
      <h2 className="c3-title">
        <span className="c3-name">{product.name}.</span>
        <span className="c3-line">{product.line}</span>
      </h2>
      <p className="c3-lede">{current?.lede}</p>
    </>
  )

  const strip = variant === "strip"
  const xs = geo.current.narrow ? STRIP_X.narrow : STRIP_X.wide

  return (
    <section
      ref={sectionRef}
      className={cn("c3", className)}
      data-variant={variant}
      style={{ ...vars, ...style }}
      aria-label={`${product.name}, product`}
    >
      <style>{CSS}</style>
      <div ref={artRef} className="c3-art">
        {fallback && (
          <>
            <div
              className="c3-fallback is-washed"
              style={{
                backgroundImage: `url(${image})`,
                backgroundSize: `${geo.current.imgS[0]}px ${geo.current.imgS[1]}px`,
                backgroundPosition: `${geo.current.imgO[0]}px ${geo.current.imgO[1]}px`,
              }}
            />
            {!strip && (
              <div
                ref={fbLensRef}
                className="c3-fallback"
                style={{
                  backgroundImage: `url(${image})`,
                  backgroundSize: `${geo.current.imgS[0]}px ${geo.current.imgS[1]}px`,
                  backgroundPosition: `${geo.current.imgO[0]}px ${geo.current.imgO[1]}px`,
                }}
              >
                <div className="c3-fallback-tint" />
              </div>
            )}
          </>
        )}
        {!strip && (
          <>
            <div ref={shadeRef} className="c3-shade">
              {pairSvg(true)}
            </div>
            <div ref={pairRef} className="c3-pair">
              {pairSvg(false)}
            </div>
          </>
        )}
        {strip && (
          <>
            <svg className="c3-canvas" aria-hidden="true" focusable="false" style={{ zIndex: 1 }}>
              {[0, 1, 2].map((i) => (
                <g key={i}>
                  <path
                    data-strip-shade={i}
                    fill={colors.shadow}
                    fillRule="evenodd"
                    style={{ filter: "blur(4px)" }}
                  />
                  <path
                    data-strip-edge={i}
                    fill="none"
                    stroke={colors.ink}
                    strokeOpacity={0.45}
                    strokeWidth={1.2}
                  />
                  <path
                    data-strip-rim={i}
                    fillRule="evenodd"
                    fill={colors.acetate}
                    stroke={`color-mix(in oklch, ${colors.acetate} 62%, black)`}
                    strokeWidth={0.9}
                    style={{ transition: "opacity .25s" }}
                  />
                </g>
              ))}
            </svg>
            <RadioGroup.Root
              className="c3-band-labels"
              value={lens}
              onValueChange={setLens}
              orientation="horizontal"
              loop
              aria-label={labels.lens}
              style={{ zIndex: 2 }}
            >
              {options.lenses.slice(0, 3).map((l, i) => {
                const g = geo.current
                const cx = (xs[i] ?? 0.5) * 100
                const top = g.horizon * g.h
                const rr = g.r * 1.25
                return (
                  <div key={l.id}>
                    <RadioGroup.Item
                      value={l.id}
                      className="c3-strip-lens"
                      aria-label={`${l.name}, ${l.material}, ${Math.round(l.transmission * 100)}% transmission, ${money.format(prices[l.id] ?? 0)}`}
                      style={{
                        left: `calc(${cx}% - ${rr}px)`,
                        top: top - rr,
                        width: rr * 2,
                        height: rr * 2,
                      }}
                    />
                    <span
                      className="c3-strip-cap"
                      style={{ left: `${cx}%`, top: top + g.r * 1.12 + 12 }}
                      aria-hidden="true"
                    >
                      {l.name}
                      <small>
                        {Math.round(l.transmission * 100)}% · {money.format(prices[l.id] ?? 0)}
                      </small>
                    </span>
                  </div>
                )
              })}
            </RadioGroup.Root>
          </>
        )}
      </div>
      <div ref={copyRef} className="c3-copy">
        <div className="c3-stage" data-c3-stage="" aria-hidden="true" />
        <div className="c3-col">
          {heading}
          {!strip && lensPicker}
        </div>
        <div className="c3-col">
          {fit}
          {buy}
        </div>
      </div>
      <div className="c3-sr" role="status" aria-live="polite">
        {message}
      </div>
    </section>
  )
}

// ---------------------------------------------------------------------------------------------
// Drawn parts

function TagShape({
  r,
  fill,
  ink,
  price,
  mark,
}: {
  r: number
  fill: string
  ink?: string
  price?: string
  mark?: string
}) {
  const w = TAG_W * r
  const h = TAG_H * r
  const s = STRING * r
  const c = 0.12 * r
  const d = `M${-w / 2 + c} ${s}L${w / 2 - c} ${s}L${w / 2} ${s + c}L${w / 2} ${s + h}L${-w / 2} ${s + h}L${-w / 2} ${s + c}Z`
  return (
    <>
      <line
        x1={0}
        y1={0}
        x2={0}
        y2={s + 0.09 * r}
        stroke={ink ? "oklch(0.45 0.03 70)" : fill}
        strokeWidth={1}
      />
      <path d={d} fill={fill} stroke={ink ? "oklch(0.55 0.03 80)" : "none"} strokeWidth={0.7} />
      {ink && (
        <>
          <circle
            cx={0}
            cy={s + 0.09 * r}
            r={0.035 * r}
            fill="none"
            stroke={ink}
            strokeWidth={0.8}
          />
          <text
            x={0}
            y={s + 0.37 * r}
            textAnchor="middle"
            fill={ink}
            style={{
              font: `${Math.max(14, 0.24 * r).toFixed(1)}px var(--c3-serif, Georgia, serif)`,
            }}
          >
            {price}
          </text>
          <text
            x={0}
            y={s + 0.49 * r}
            textAnchor="middle"
            fill={ink}
            style={{
              font: `${Math.max(7.5, 0.075 * r).toFixed(1)}px var(--c3-mono, monospace)`,
              letterSpacing: "0.04em",
            }}
          >
            {r >= 70 ? mark?.toUpperCase() : ""}
          </text>
        </>
      )}
    </>
  )
}

/** An uncut lens blank: the tint, a ground bevel, the two axis dots; clamp jaws when chosen. */
function LensBlank({ color, ink, sky }: { color: string; ink: string; sky: string }) {
  const [r, g, b] = colorToRgb(color)
  const rgb = `rgb(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)})`
  return (
    <svg width="52" height="52" viewBox="0 0 52 52" aria-hidden="true" focusable="false">
      <circle cx="26" cy="26" r="20" fill={rgb} />
      <circle
        cx="26"
        cy="26"
        r="18.6"
        fill="none"
        stroke={`color-mix(in oklch, ${rgb} 70%, black)`}
        strokeWidth="1.6"
        opacity=".7"
      />
      <circle cx="13.5" cy="26" r="1.5" fill={sky} />
      <circle cx="38.5" cy="26" r="1.5" fill={sky} />
      <g className="jaw" fill={ink}>
        {[-90, 30, 150].map((a) => (
          <path key={a} d="M23.5 1.5h5l-1 4.5h-3z" transform={`rotate(${a + 90} 26 26)`} />
        ))}
      </g>
    </svg>
  )
}

/** The pair's outline as it is cut out of an optician's template. */
function ShapeCut({ shape }: { shape: CategoryThreeShape }) {
  const sh = SHAPES[shape]
  const r = 9.6
  const cx = sh.a * r + 1.5 + 2.2
  const lens = (x: number) =>
    superPath(x, 0, sh.a * r + 1.5, sh.bt * r + 2, sh.bb * r + 1.2, sh.nt, sh.nb, 0, 0, 0, 48)
  return (
    <svg width="54" height="24" viewBox="-32 -14 64 28" aria-hidden="true" focusable="false">
      <path className="hole" d={lens(-cx) + lens(cx) + `M-2.6 -5h5.2v2.2h-5.2z`} />
    </svg>
  )
}
