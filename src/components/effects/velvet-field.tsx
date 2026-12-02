"use client"

import { Geometry, Mesh, Program, Renderer, RenderTarget, Texture, Triangle } from "ogl"
import { useEffect, useRef, useState, type ReactNode } from "react"
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion"
import {
  cappedDpr,
  useActive,
  useEffectPointer,
  useFrame,
  type EffectPointer,
} from "@/lib/fx-runtime"
import { colorToRgb } from "@/lib/fx-color"
import { GLSL_GRAIN, GLSL_NOISE, GLSL_OKLAB } from "@/lib/fx-glsl"
import { resolveFx, type FxPreset } from "@/lib/fx-preset"
import { type Temperament } from "@/lib/motion"

const PRESETS: Record<NonNullable<VelvetFieldProps["preset"]>, FxPreset> = {
  burgundy: {
    colors: [
      "oklch(0.33 0.13 15)",
      "oklch(0.78 0.12 50)",
      "oklch(0.20 0.07 340)",
      "oklch(0.60 0.10 250)",
      "oklch(0.96 0.02 85)",
    ],
    intensity: 1,
  },
  forest: {
    colors: [
      "oklch(0.30 0.08 155)",
      "oklch(0.76 0.10 120)",
      "oklch(0.17 0.05 170)",
      "oklch(0.60 0.08 220)",
      "oklch(0.95 0.03 100)",
    ],
    intensity: 0.7,
  },
  midnight: {
    colors: [
      "oklch(0.26 0.09 265)",
      "oklch(0.74 0.11 230)",
      "oklch(0.15 0.06 280)",
      "oklch(0.62 0.12 320)",
      "oklch(0.96 0.02 240)",
    ],
    intensity: 1.4,
  },
}

/**
 * VelvetField: a viewport of fine strokes leaning like the nap of velvet. A warm key light
 * follows the pointer; moving the pointer brushes the nap toward the direction of travel and
 * the trail slowly recovers. Mark one child with `data-velvet-flat` to brush the nap flat
 * behind it (a calm, uniform region for a form or a block of text).
 */
export interface VelvetFieldProps {
  /** Playback speed: 1 is as designed. Wins over the temperament. */
  speed?: number
  /** Motion character: scales speed and strength of the effect. Wins over `MotionKitProvider`. */
  temperament?: Temperament
  /** Named combination of colors and intensity. */
  preset?: "burgundy" | "forest" | "midnight"
  /**
   * CSS colors: [base, sheen, shadow, cool rim, cream]. Theme-independent.
   * Defaults to burgundy, rose-gold, aubergine, cool blue, cream.
   */
  colors?: string[]
  /** Seeds the flow field and the stroke layout. */
  seed?: number
  /** Motion amplitude, 0..1: how far the nap currents swing and how fast they drift. */
  intensity?: number
  /** Stroke density multiplier (1 = about 70k strokes at 1440 x 900). Halve on low-end GPUs. */
  density?: number
  className?: string
  children?: ReactNode
}

export const VELVET_DEFAULT_COLORS = [
  "oklch(0.33 0.13 15)",
  "oklch(0.78 0.12 50)",
  "oklch(0.20 0.07 340)",
  "oklch(0.60 0.10 250)",
  "oklch(0.96 0.02 85)",
]

const BRUSH_W = 64
const BRUSH_H = 36
const BRUSH_RADIUS = 180 // css px
const BRUSH_DECAY = 0.985 // per 60 Hz frame: about 3 s to recover
const LIGHT_LERP = 0.05 // per 60 Hz frame
const DEFAULT_LIGHT: [number, number] = [0.25, 0.15]
const PANEL_PAD = 44 // css px around the flat element
const BASE_COUNT = 70000
const BASE_AREA = 1440 * 900

// Field shared by the low-res underlayer and the strokes: nap direction (curl of two simplex
// octaves), brush memory, the flat panel and the velvet lighting.
const FIELD = /* glsl */ `
uniform vec2 uRes;
uniform float uTime;
uniform float uAmp;
uniform vec2 uLight;
uniform float uH;
uniform vec4 uPanel;
uniform float uPanelOn;
uniform vec2 uSeedOff;
uniform vec3 uBase;
uniform vec3 uSheen;
uniform vec3 uShadow;
uniform vec3 uCool;
uniform vec3 uCream;
uniform sampler2D tBrush;

const float PI = 3.14159265;

float psi(vec2 q){
  float z = uTime * 0.05;
  return snoise(vec3(q * 1.15 + uSeedOff, z))
    + 0.42 * snoise(vec3(q * 2.7 - uSeedOff.yx + vec2(0.0, z * 0.6), z * 1.4 + 3.1));
}

vec2 napDir(vec2 px){
  vec2 q = px / 1000.0 + vec2(uTime * 0.006, -uTime * 0.003);
  float e = 0.004;
  float dx = psi(q + vec2(e, 0.0)) - psi(q - vec2(e, 0.0));
  float dy = psi(q + vec2(0.0, e)) - psi(q - vec2(0.0, e));
  vec2 curl = vec2(dy, -dx) / (2.0 * e);
  // Lean ~70 degrees off the key light so the currents swing strokes into and out of the sheen.
  vec2 base = normalize(vec2(0.36, -0.93));
  return normalize(base + curl * 0.2 * uAmp);
}

vec2 turnToward(vec2 d, vec2 target, float k){
  float a0 = atan(d.y, d.x);
  float a1 = atan(target.y, target.x);
  float da = mod(a1 - a0 + PI, 2.0 * PI) - PI;
  float a = a0 + da * k;
  return vec2(cos(a), sin(a));
}

vec2 applyBrush(vec2 d, vec2 uv){
  vec2 b = texture2D(tBrush, uv).xy * 2.0 - 1.0;
  float s = length(b);
  if (s < 0.03) return d;
  return turnToward(d, b / s, smoothstep(0.03, 0.3, s));
}

// Soft, irregular zone (rounded rect, wide feather, edge warped by noise): never a card.
float brushPress(vec2 uv){
  vec2 b = texture2D(tBrush, uv).xy * 2.0 - 1.0;
  return smoothstep(0.03, 0.4, length(b));
}

float panelMask(vec2 px, float jit){
  if (uPanelOn < 0.5) return 0.0;
  vec2 c = (uPanel.xy + uPanel.zw) * 0.5;
  float rad = 140.0;
  vec2 h = (uPanel.zw - uPanel.xy) * 0.5 - rad;
  vec2 d = abs(px - c) - h;
  float sd = length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - rad;
  float warp = snoise(vec3(px / 260.0 + uSeedOff, 7.0)) * 70.0;
  return 1.0 - smoothstep(-150.0, 40.0, sd + warp + jit * 50.0);
}

// t: -1 shadow .. 0 base .. 1 sheen. sp: specular.
vec3 velvet(vec2 px, vec2 dir, float m, float jitL, float press){
  vec2 asp = vec2(uRes.x / uRes.y, 1.0);
  vec2 p = px / uRes * asp;
  vec2 l = uLight * asp;
  vec2 d = l - p;
  float r = length(d);
  float fall = uH * uH / (r * r + uH * uH);
  vec2 toL = d / max(r, 1e-3);
  float facing = dot(dir, toL) * mix(0.35, 1.0, smoothstep(0.0, 0.22, r));
  float t = facing * (0.5 + 0.95 * fall) + 0.2 * fall - 0.14;
  // Crushed-velvet glints: only fibres that face the lamp almost exactly catch it.
  float sp = pow(max(facing, 0.0), 28.0) * (0.25 + 1.1 * fall);
  // Brushed pile is pressed: its sheen and its shadow both deepen, so the swath reads.
  t *= 1.0 + 0.9 * press;
  t = mix(t, 0.24, m);
  sp *= 1.0 - m;
  vec3 c = t < 0.0
    ? mixOklab(uBase, uShadow, clamp(-t * 1.7, 0.0, 1.0))
    : mixOklab(uBase, uSheen, clamp(t, 0.0, 1.0));
  c = mixOklab(c, uCream, clamp(sp, 0.0, 0.85));
  float up = max(-dir.y, 0.0);
  float rim = pow(up, 6.0) * smoothstep(0.38, 1.0, px.x / uRes.x) * (1.0 - 0.6 * px.y / uRes.y);
  c = mixOklab(c, uCool, rim * 0.4 * (1.0 - 0.75 * m));
  return c * (1.0 + jitL);
}
`

const STROKE_VERT = /* glsl */ `
precision highp float;
attribute vec2 position;
attribute vec3 aInst;
uniform vec2 uLen;
uniform vec2 uWid;
${GLSL_NOISE}
${GLSL_OKLAB}
${FIELD}
varying vec3 vCol;
varying vec2 vP;
varying vec2 vHalf;
void main(){
  vec2 px = aInst.xy * uRes;
  float s = aInst.z;
  float h1 = fract(s * 43.17);
  float h2 = fract(s * 91.73);
  float h3 = fract(s * 17.31);
  float h4 = fract(s * 7.13);
  float h5 = fract(s * 131.9);
  vec2 dir = applyBrush(napDir(px), aInst.xy);
  float m = panelMask(px, h3 - 0.5);
  // Per-fibre scatter (crushed pile): neighbours catch the light differently.
  float aj = (h4 - 0.5) * 0.95 * (1.0 - 0.9 * m);
  dir = vec2(dir.x * cos(aj) - dir.y * sin(aj), dir.x * sin(aj) + dir.y * cos(aj));
  dir = turnToward(dir, normalize(vec2(-0.46, -0.89)), m);
  vec3 col = velvet(px, dir, m, (h5 - 0.5) * mix(0.2, 0.06, m), brushPress(aInst.xy));
  vHalf = vec2(mix(uLen.x, uLen.y, h1), mix(uWid.x, uWid.y, h2)) * 0.5;
  vec2 local = position * (vHalf + 1.0);
  vP = local;
  vCol = col;
  vec2 nrm = vec2(-dir.y, dir.x);
  vec2 w = px + dir * local.x + nrm * local.y;
  gl_Position = vec4(w.x / uRes.x * 2.0 - 1.0, 1.0 - w.y / uRes.y * 2.0, 0.0, 1.0);
}
`

const STROKE_FRAG = /* glsl */ `
precision highp float;
uniform float uDpr;
varying vec3 vCol;
varying vec2 vP;
varying vec2 vHalf;
void main(){
  float r = vHalf.y;
  float d = length(vec2(max(abs(vP.x) - (vHalf.x - r), 0.0), vP.y)) - r;
  float a = clamp(0.5 - d * uDpr, 0.0, 1.0);
  float u = vP.x / vHalf.x; // -1 root .. 1 tip
  a *= smoothstep(-1.05, -0.35, u);
  if (a <= 0.0) discard;
  float across = vP.y / max(r, 1e-3);
  float shade = (0.62 + 0.55 * (u * 0.5 + 0.5)) * (1.0 - 0.3 * across * across);
  gl_FragColor = vec4(vCol * shade, a);
}
`

const FS_VERT = /* glsl */ `
attribute vec2 position;
attribute vec2 uv;
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = vec4(position, 0.0, 1.0); }
`

const UNDER_FRAG = /* glsl */ `
precision highp float;
${GLSL_NOISE}
${GLSL_OKLAB}
${FIELD}
varying vec2 vUv;
void main(){
  vec2 uvTop = vec2(vUv.x, 1.0 - vUv.y);
  vec2 px = uvTop * uRes;
  vec2 dir = applyBrush(napDir(px), uvTop);
  float m = panelMask(px, 0.0);
  dir = turnToward(dir, normalize(vec2(-0.46, -0.89)), m);
  vec3 c = velvet(px, dir, m, 0.0, brushPress(uvTop));
  // Deep shadow between fibres: the gaps must read as pile depth, not as a blurred copy.
  c = mixOklab(c, uShadow, mix(0.72, 0.45, m)) * mix(0.55, 0.75, m);
  gl_FragColor = vec4(c, 1.0);
}
`

const COPY_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tMap;
varying vec2 vUv;
void main(){ gl_FragColor = vec4(texture2D(tMap, vUv).rgb, 1.0); }
`

const FINAL_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tScene;
uniform float uGrainSeed;
uniform vec3 uShadow;
${GLSL_GRAIN}
varying vec2 vUv;
void main(){
  vec3 c = texture2D(tScene, vUv).rgb;
  vec2 q = vUv - 0.5;
  float vig = smoothstep(0.25, 0.95, length(q * vec2(1.1, 1.25)));
  c = mix(c, uShadow * 0.7, vig * 0.42);
  float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
  vec2 px = gl_FragCoord.xy;
  float strength = 0.05 * (1.2 - 0.6 * lum);
  c += grain(px, uGrainSeed, strength);
  vec3 ch = vec3(
    mk_hash(vec3(px + 3.0, uGrainSeed + 1.0)),
    mk_hash(vec3(px + 7.0, uGrainSeed + 2.0)),
    mk_hash(vec3(px + 11.0, uGrainSeed + 3.0))
  ) - 0.5;
  c += (ch - dot(ch, vec3(0.3333))) * 0.03;
  gl_FragColor = vec4(c, 1.0);
}
`

function mulberry32(a: number) {
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Stratified, shuffled stroke roots in 0..1 plus a per-stroke seed. */
function makeInstances(w: number, h: number, count: number, seed: number) {
  const rnd = mulberry32(Math.floor(seed * 9973) + 17)
  const cols = Math.max(1, Math.round(Math.sqrt((count * w) / h)))
  const rows = Math.max(1, Math.round(count / cols))
  const n = cols * rows
  const data = new Float32Array(n * 3)
  let k = 0
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      data[k++] = (i + 0.5 + (rnd() - 0.5) * 1.6) / cols
      data[k++] = (j + 0.5 + (rnd() - 0.5) * 1.6) / rows
      data[k++] = rnd() * 7.3 + 0.1
    }
  }
  for (let i = n - 1; i > 0; i--) {
    const r = Math.floor(rnd() * (i + 1))
    for (let c = 0; c < 3; c++) {
      const a = data[i * 3 + c]!
      data[i * 3 + c] = data[r * 3 + c]!
      data[r * 3 + c] = a
    }
  }
  return data
}

interface Engine {
  frame: (t: number, dt: number) => void
  still: () => void
  setColors: (colors: string[]) => void
  setParams: (seed: number, intensity: number, density: number) => void
  dispose: () => void
}

function createEngine(
  container: HTMLDivElement,
  reducedRef: { current: boolean },
  input: EffectPointer,
): Engine {
  const dpr = cappedDpr(2)
  const renderer = new Renderer({ dpr, alpha: false, antialias: false, depth: false })
  const gl = renderer.gl
  renderer.autoClear = false
  const canvas = gl.canvas
  canvas.setAttribute("aria-hidden", "true")
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block"
  container.prepend(canvas)

  let W = Math.max(1, container.clientWidth)
  let H = Math.max(1, container.clientHeight)
  let seed = 1
  let intensity = 0.6
  let density = 1

  const brush = new Float32Array(BRUSH_W * BRUSH_H * 2)
  const brushBytes = new Uint8Array(BRUSH_W * BRUSH_H * 4).fill(128)
  const brushTex = new Texture(gl, {
    image: brushBytes,
    width: BRUSH_W,
    height: BRUSH_H,
    generateMipmaps: false,
    flipY: false,
    minFilter: gl.LINEAR,
    magFilter: gl.LINEAR,
    wrapS: gl.CLAMP_TO_EDGE,
    wrapT: gl.CLAMP_TO_EDGE,
  })
  let brushLive = false

  const light = { x: DEFAULT_LIGHT[0], y: DEFAULT_LIGHT[1] }
  const pointer = { x: 0, y: 0, inside: false, lastX: 0, lastY: 0, has: false }

  const shared = {
    uRes: { value: [W, H] },
    uTime: { value: 0 },
    uAmp: { value: 1 },
    uLight: { value: [light.x, light.y] },
    uH: { value: 0.6 },
    uPanel: { value: [0, 0, 0, 0] },
    uPanelOn: { value: 0 },
    uSeedOff: { value: [0, 0] },
    uBase: { value: [0, 0, 0] },
    uSheen: { value: [0, 0, 0] },
    uShadow: { value: [0, 0, 0] },
    uCool: { value: [0, 0, 0] },
    uCream: { value: [1, 1, 1] },
    tBrush: { value: brushTex },
  }

  const rtUnder = new RenderTarget(gl, { width: 8, height: 8, depth: false })
  const rtScene = new RenderTarget(gl, { width: 8, height: 8, depth: false })
  const tri = new Triangle(gl)

  const underProg = new Program(gl, {
    vertex: FS_VERT,
    fragment: UNDER_FRAG,
    uniforms: shared,
    depthTest: false,
    depthWrite: false,
  })
  const copyProg = new Program(gl, {
    vertex: FS_VERT,
    fragment: COPY_FRAG,
    uniforms: { tMap: { value: rtUnder.texture } },
    depthTest: false,
    depthWrite: false,
  })
  const strokeProg = new Program(gl, {
    vertex: STROKE_VERT,
    fragment: STROKE_FRAG,
    uniforms: {
      ...shared,
      uLen: { value: [8, 15] },
      uWid: { value: [1.25, 1.85] },
      uDpr: { value: dpr },
    },
    transparent: true,
    depthTest: false,
    depthWrite: false,
    cullFace: false,
  })
  const finalProg = new Program(gl, {
    vertex: FS_VERT,
    fragment: FINAL_FRAG,
    uniforms: {
      tScene: { value: rtScene.texture },
      uGrainSeed: { value: 1 },
      uShadow: shared.uShadow,
    },
    depthTest: false,
    depthWrite: false,
  })
  const underMesh = new Mesh(gl, { geometry: tri, program: underProg })
  const copyMesh = new Mesh(gl, { geometry: tri, program: copyProg })
  const finalMesh = new Mesh(gl, { geometry: tri, program: finalProg })

  // OGL stores the WebGL buffer on the attribute object itself, so every Geometry must get
  // fresh attribute objects: sharing them across rebuilds reuses buffers that remove() deleted.
  const quad = () => ({
    position: { size: 2, data: new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]) },
    index: { data: new Uint16Array([0, 1, 2, 0, 2, 3]) },
  })
  let strokeGeo: Geometry | null = null
  let strokeMesh: Mesh | null = null
  const buildStrokes = () => {
    const count = Math.round(
      Math.min(160000, Math.max(4000, BASE_COUNT * ((W * H) / BASE_AREA) * density)),
    )
    const geo = new Geometry(gl, {
      ...quad(),
      aInst: { instanced: 1, size: 3, data: makeInstances(W, H, count, seed) },
    })
    if (strokeMesh) {
      strokeGeo?.remove()
      strokeMesh.geometry = geo
    } else {
      strokeMesh = new Mesh(gl, { geometry: geo, program: strokeProg })
    }
    strokeGeo = geo
  }

  const measurePanel = () => {
    const el = container.querySelector<HTMLElement>("[data-velvet-flat]")
    if (!el) {
      shared.uPanelOn.value = 0
      return
    }
    const c = container.getBoundingClientRect()
    const r = el.getBoundingClientRect()
    shared.uPanel.value = [
      r.left - c.left - PANEL_PAD,
      r.top - c.top - PANEL_PAD,
      r.right - c.left + PANEL_PAD,
      r.bottom - c.top + PANEL_PAD,
    ]
    shared.uPanelOn.value = 1
  }

  const resize = () => {
    W = Math.max(1, container.clientWidth)
    H = Math.max(1, container.clientHeight)
    renderer.setSize(W, H)
    rtScene.setSize(Math.round(W * dpr), Math.round(H * dpr))
    rtUnder.setSize(Math.max(2, Math.ceil(W / 6)), Math.max(2, Math.ceil(H / 6)))
    shared.uRes.value = [W, H]
    measurePanel()
  }

  const uploadBrush = () => {
    let max = 0
    for (let i = 0; i < BRUSH_W * BRUSH_H; i++) {
      const vx = brush[i * 2]!
      const vy = brush[i * 2 + 1]!
      max = Math.max(max, Math.abs(vx), Math.abs(vy))
      brushBytes[i * 4] = Math.round((vx * 0.5 + 0.5) * 255)
      brushBytes[i * 4 + 1] = Math.round((vy * 0.5 + 0.5) * 255)
    }
    brushTex.image = brushBytes
    brushTex.needsUpdate = true
    brushLive = max > 0.004
  }

  const stamp = (x: number, y: number, dx: number, dy: number, strength: number) => {
    const cw = W / BRUSH_W
    const ch = H / BRUSH_H
    const i0 = Math.max(0, Math.floor((x - BRUSH_RADIUS) / cw))
    const i1 = Math.min(BRUSH_W - 1, Math.ceil((x + BRUSH_RADIUS) / cw))
    const j0 = Math.max(0, Math.floor((y - BRUSH_RADIUS) / ch))
    const j1 = Math.min(BRUSH_H - 1, Math.ceil((y + BRUSH_RADIUS) / ch))
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const cx = (i + 0.5) * cw
        const cy = (j + 0.5) * ch
        const dist = Math.hypot(cx - x, cy - y)
        if (dist >= BRUSH_RADIUS) continue
        let f = 1 - dist / BRUSH_RADIUS
        f = f * f * (3 - 2 * f)
        const w = f * strength
        const k = (j * BRUSH_W + i) * 2
        brush[k] = brush[k]! + (dx - brush[k]!) * w
        brush[k + 1] = brush[k + 1]! + (dy - brush[k + 1]!) * w
      }
    }
  }

  const stepBrush = (dt: number) => {
    let dirty = brushLive
    if (brushLive) {
      const decay = Math.pow(BRUSH_DECAY, dt * 60)
      for (let i = 0; i < brush.length; i++) brush[i] = brush[i]! * decay
    }
    if (pointer.has && pointer.inside) {
      const mx = pointer.x - pointer.lastX
      const my = pointer.y - pointer.lastY
      const len = Math.hypot(mx, my)
      if (len > 0.4) {
        const dx = mx / len
        const dy = my / len
        const strength = Math.min(1, len / 10) * 0.85
        const steps = Math.max(1, Math.ceil(len / 30))
        for (let s = 1; s <= steps; s++) {
          const f = s / steps
          stamp(pointer.lastX + mx * f, pointer.lastY + my * f, dx, dy, strength / Math.sqrt(steps))
        }
        dirty = true
      }
    }
    pointer.lastX = pointer.x
    pointer.lastY = pointer.y
    if (dirty) uploadBrush()
  }

  const draw = (t: number, grainSeed: number) => {
    shared.uTime.value = t
    shared.uLight.value = [light.x, light.y]
    finalProg.uniforms.uGrainSeed!.value = grainSeed
    renderer.render({ scene: underMesh, target: rtUnder, clear: false })
    renderer.render({ scene: copyMesh, target: rtScene, clear: false })
    if (strokeMesh) renderer.render({ scene: strokeMesh, target: rtScene, clear: false })
    renderer.render({ scene: finalMesh, clear: false })
  }

  const clearBrush = () => {
    brush.fill(0)
    uploadBrush()
  }

  const readInput = () => {
    pointer.inside = input.inside
    if (!input.inside) {
      pointer.has = false
      return
    }
    pointer.x = input.x * W
    pointer.y = input.y * H
    if (!pointer.has) {
      pointer.lastX = pointer.x
      pointer.lastY = pointer.y
      pointer.has = true
    }
  }

  const still = () => {
    light.x = DEFAULT_LIGHT[0]
    light.y = DEFAULT_LIGHT[1]
    clearBrush()
    draw(0, 7)
  }

  let rebuildTimer = 0
  const ro = new ResizeObserver(() => {
    resize()
    window.clearTimeout(rebuildTimer)
    rebuildTimer = window.setTimeout(() => {
      buildStrokes()
      if (reducedRef.current) still()
    }, 140)
    if (reducedRef.current) still()
  })
  ro.observe(container)
  const flat = container.querySelector("[data-velvet-flat]")
  if (flat) ro.observe(flat)

  resize()
  buildStrokes()

  return {
    frame(t, dt) {
      readInput()
      const k = 1 - Math.pow(1 - LIGHT_LERP, dt * 60)
      const tx = pointer.inside ? pointer.x / W : DEFAULT_LIGHT[0]
      const ty = pointer.inside ? pointer.y / H : DEFAULT_LIGHT[1]
      light.x += (tx - light.x) * k
      light.y += (ty - light.y) * k
      stepBrush(dt)
      draw(t * (0.45 + 0.9 * intensity), Math.floor(t * 12))
    },
    still,
    setColors(colors) {
      const c = (i: number) => colorToRgb(colors[i] ?? VELVET_DEFAULT_COLORS[i]!)
      shared.uBase.value = c(0)
      shared.uSheen.value = c(1)
      shared.uShadow.value = c(2)
      shared.uCool.value = c(3)
      shared.uCream.value = c(4)
    },
    setParams(s, i, d) {
      const changed = s !== seed || d !== density
      seed = s
      intensity = Math.min(1, Math.max(0, i))
      density = d
      shared.uAmp.value = 0.6 + 0.8 * intensity
      const r = mulberry32(Math.floor(s * 7919) + 3)
      shared.uSeedOff.value = [r() * 40, r() * 40]
      if (changed) buildStrokes()
    },
    dispose() {
      window.clearTimeout(rebuildTimer)
      ro.disconnect()
      strokeGeo?.remove()
      tri.remove()
      underProg.remove()
      copyProg.remove()
      strokeProg.remove()
      finalProg.remove()
      for (const rt of [rtUnder, rtScene]) {
        gl.deleteFramebuffer(rt.buffer)
        for (const tex of rt.textures) gl.deleteTexture(tex.texture)
      }
      gl.deleteTexture(brushTex.texture)
      gl.getExtension("WEBGL_lose_context")?.loseContext()
      canvas.remove()
    },
  }
}

const ssrBackground = (colors: string[]) => {
  const [base, sheen, shadow] = [0, 1, 2].map((i) => colors[i] ?? VELVET_DEFAULT_COLORS[i]!)
  return `radial-gradient(ellipse 70% 60% at 30% 22%, color-mix(in oklch, ${sheen} 45%, ${base}) 0%, ${base} 45%, ${shadow} 100%)`
}

export function VelvetField({
  colors: colorsProp,
  seed = 1,
  intensity: intensityProp,
  density = 1,
  className,
  children,
  temperament,
  preset = "burgundy",
  speed: speedProp,
}: VelvetFieldProps) {
  const fx = resolveFx(PRESETS, preset, temperament, { colors: colorsProp, speed: speedProp })
  const colors = fx.colors
  const intensity = intensityProp ?? 0.6 * fx.intensity
  const ref = useRef<HTMLDivElement>(null)
  const engineRef = useRef<Engine | null>(null)
  const reduced = usePrefersReducedMotion()
  const reducedRef = useRef(reduced)
  reducedRef.current = reduced
  const active = useActive(ref)
  const pointer = useEffectPointer(ref, { speed: fx.speed })
  const [ready, setReady] = useState(false)
  const colorKey = colors.join("|")

  useEffect(() => {
    const el = ref.current
    if (!el) return
    let engine: Engine
    try {
      engine = createEngine(el, reducedRef, pointer.current)
    } catch {
      return
    }
    engineRef.current = engine
    setReady(true)
    return () => {
      engine.dispose()
      engineRef.current = null
      setReady(false)
    }
  }, [])

  useEffect(() => {
    engineRef.current?.setColors(colorKey.split("|"))
  }, [colorKey, ready])

  useEffect(() => {
    engineRef.current?.setParams(seed, intensity, density)
  }, [seed, intensity, density, ready])

  useEffect(() => {
    if (ready && reduced) engineRef.current?.still()
  }, [ready, reduced, colorKey, seed, density])

  useFrame(ready && active && !reduced, (t, dt) => engineRef.current?.frame(t, dt), fx.speed)

  return (
    <div
      ref={ref}
      className={className}
      style={{
        position: "relative",
        overflow: "hidden",
        isolation: "isolate",
        background: ssrBackground(colors),
      }}
    >
      <div style={{ position: "relative", zIndex: 1, height: "100%" }}>{children}</div>
    </div>
  )
}

export default VelvetField
