"use client"

import { useEffect, useRef, type CSSProperties, type ReactNode } from "react"
import { Mesh, Program, Renderer, Texture, Triangle } from "ogl"
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion"
import { colorToOklab } from "@/lib/fx-color"
import { cappedDpr, useActive, useEffectPointer, useFrame, type EffectPath } from "@/lib/fx-runtime"
import { GLSL_OKLAB } from "@/lib/fx-glsl"
import { resolveFx, type FxPreset } from "@/lib/fx-preset"
import { type Temperament } from "@/lib/motion"

const PRESETS: Record<NonNullable<PressedTypeProps["preset"]>, FxPreset> = {
  clay: {
    colors: [
      "oklch(0.64 0.135 45)",
      "oklch(0.90 0.13 85)",
      "oklch(0.35 0.08 265)",
      "oklch(0.25 0.06 30)",
    ],
    intensity: 1,
  },
  sage: {
    colors: [
      "oklch(0.68 0.08 145)",
      "oklch(0.92 0.09 100)",
      "oklch(0.32 0.07 200)",
      "oklch(0.24 0.05 150)",
    ],
    intensity: 0.8,
  },
  ultramarine: {
    colors: [
      "oklch(0.50 0.15 265)",
      "oklch(0.85 0.10 220)",
      "oklch(0.22 0.09 285)",
      "oklch(0.18 0.07 270)",
    ],
    intensity: 1,
  },
}

/** Plate, key light, shadow/fill, ink. */
const DEFAULT_COLORS = [
  "oklch(0.64 0.135 45)",
  "oklch(0.90 0.13 85)",
  "oklch(0.35 0.08 265)",
  "oklch(0.25 0.06 30)",
]

// Height-map channels (data for the shader, never on screen).
const MASK = "#f00"
const WALL = "#0f0"
const BOWL = "#00f"

// Touch: the light rakes across the headline from side to side, above it.
const LIGHT_SWEEP: EffectPath = (s) => [
  0.5 + 0.42 * Math.sin(0.7 * s),
  0.28 + 0.1 * Math.sin(1.1 * s),
]

const DEFAULT_FONT =
  '800 100px "Helvetica Neue", "Inter", "Arial Nimbus", "Liberation Sans", Arial, system-ui, sans-serif'

export interface PressedTypeProps {
  /** Playback speed: 1 is as designed. Wins over the temperament. */
  speed?: number
  /** Motion character: scales speed and strength of the effect. Wins over `MotionKitProvider`. */
  temperament?: Temperament
  /** Named combination of colors and intensity. */
  preset?: "clay" | "sage" | "ultramarine"
  /** Text pressed into the plate. */
  text?: string
  /** Canvas font shorthand; the size is ignored (the glyphs are fitted to 38% of the root height). */
  font?: string
  /** CSS colors: plate, key light, shadow, ink. */
  colors?: string[]
  /** Seed for the paper tooth and the grain. */
  seed?: number
  /** 0..1, amplitude of the light orbit and of the pointer response. */
  intensity?: number
  className?: string
  style?: CSSProperties
  /** Flat content printed on the plate. `--pt-left`, `--pt-top`, `--pt-bottom` (px) give the glyph box. */
  children?: ReactNode
}

function mulberry(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const VERT = /* glsl */ `#version 300 es
in vec2 position;
void main(){ gl_Position = vec4(position, 0., 1.); }
`

const FRAG = /* glsl */ `#version 300 es
precision highp float;
out vec4 outColor;
uniform sampler2D tHeight;
uniform sampler2D tTooth;
uniform vec2 uRes;
uniform float uDpr;
uniform float uDepth;      // glyph depth in device px
uniform float uBMax;
uniform vec3 uKey;         // key light direction (to light)
uniform vec3 uFill;
uniform float uSeed;
uniform float uGrainSeed;
uniform vec3 cPlate; uniform vec3 cOchre; uniform vec3 cIndigo; uniform vec3 cInk;
${GLSL_OKLAB}
float hash(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}

// x: normalised depth 0 (surface) .. 1 (floor); y: raised shoulder just outside the edge
vec2 reliefAt(vec2 px){
  vec3 t = texture(tHeight, px / uRes).rgb;
  // wall lives INSIDE the glyph edge only: nothing bleeds onto the plate
  float wall = smoothstep(.5, .97, t.g);
  float bowl = clamp(t.b / uBMax, 0., 1.);
  float d = wall * (.9 + .1 * bowl);
  // the stock is pushed up a hair where it bends into the impression
  float lip = smoothstep(.1, .38, t.g) * (1. - smoothstep(.38, .52, t.g));
  return vec2(d, lip);
}
float heightAt(vec2 px){ vec2 r = reliefAt(px); return -r.x + .09 * r.y; }
float depthOnly(vec2 px){ return reliefAt(px).x; }
float toothAt(vec2 px){ return texture(tTooth, (px / uDpr + uSeed * 37.) / 384.).r; }

void main(){
  vec2 px = gl_FragCoord.xy;
  vec2 rl = reliefAt(px);
  float d = rl.x;
  // macro relief: central differences, 1.5 device px (crisp walls)
  float e = 1.5 * max(uDpr, 1.);
  vec2 g = vec2(heightAt(px + vec2(e, 0.)) - heightAt(px - vec2(e, 0.)),
                heightAt(px + vec2(0., e)) - heightAt(px - vec2(0., e))) / (2. * e) * uDepth;
  // paper tooth: micro height, lit not overlaid; the pressed floor is burnished smoother
  float te = uDpr;
  float t0 = toothAt(px);
  vec2 tg = vec2(toothAt(px + vec2(te, 0.)) - t0, toothAt(px + vec2(0., te)) - t0) / te;
  g += tg * uDepth * .055 * (1. - .7 * d);
  vec3 n = normalize(vec3(-g, 1.));

  // hard cast shadow from the rim onto the floor: march toward the key light
  float shadow = 1.;
  float slope = uKey.z / max(length(uKey.xy), 1e-3);
  if (d > .001) {
    vec2 dir = normalize(uKey.xy + 1e-5);
    float h0 = -d * uDepth;
    float reach = uDepth * 1.15 / slope;
    for (int i = 1; i <= 14; i++) {
      float s = reach * float(i) / 14.;
      float hq = -depthOnly(px + dir * s) * uDepth;
      float ray = h0 + s * slope;
      // tiny penumbra that widens with distance from the occluder (contact-hardening)
      shadow = min(shadow, clamp(.5 + (ray - hq) / (uDepth * (.02 + .05 * s / reach)), 0., 1.));
    }
  }

  float ndl = max(dot(n, uKey), 0.);
  float lit = ndl / uKey.z;              // 1 on the flat plate
  float fill = max(dot(n, uFill), 0.) / uFill.z;
  float wallness = clamp(length(g) / 1.2, 0., 1.);   // steep parts of the relief

  vec3 c = cPlate;
  // pressed floor: same stock, compressed: a little deeper and richer, a whisper of ink
  vec3 floorC = mix(cPlate, cInk, .2);
  floorC.x -= .035;
  floorC.yz *= 1.18;
  c = mix(c, floorC, smoothstep(.6, 1., d));
  // AO in the inner corners
  c.x -= .07 * d * (1. - smoothstep(.85, 1., d)) ;

  // key light: ochre where it rakes (lit wall, shoulder), on the flat plate nothing changes
  float rake = clamp((lit - 1.) * .55, 0., 1.);
  c = mix(c, cOchre, rake * .9);
  // fine bright lip where the far rim turns toward the light
  c = mix(c, vec3(.95, cOchre.yz * .7), rl.y * clamp((lit - 1.) * .9, 0., .7));
  // turning away from the key: a clean deep wall, indigo never black
  vec3 deep = vec3(min(cIndigo.x, .33), cIndigo.yz * .9 + cPlate.yz * .12);
  float away = clamp(1. - lit, 0., 1.);
  // only inside the impression: the outer shoulder never turns into an indigo band
  c = mix(c, deep, away * mix(.55, .92, wallness) * smoothstep(.0, .08, d));
  c.x -= .06 * away * rl.y;
  // cast shadow on the floor: crisp, cool, not a halo
  vec3 shade = mix(floorC, deep, .78);
  c = mix(c, shade, (1. - shadow) * smoothstep(.2, .7, d));
  // cool fill from the opposite side lifts the deep wall just enough to keep its form
  vec3 lifted = vec3(cIndigo.x + .14, cIndigo.yz * 1.1);
  c = mix(c, lifted, .3 * clamp(fill - 1., 0., 1.) * away);

  // broad raking falloff across the plate (gentle, copy stays AA)
  vec2 uv = (px - .5 * uRes) / uRes.y;
  c.x += .028 * dot(uv, normalize(uKey.xy + 1e-5));
  // specular glint (Blinn-Phong, n=48) travels along the lit rim and shoulder
  vec3 hv = normalize(uKey + vec3(0., 0., 1.));
  float spec = pow(max(dot(n, hv), 0.), 48.) * shadow;
  vec3 glint = vec3(.98, cOchre.yz * .55);
  c = mix(c, glint, clamp(spec * .7, 0., .75));

  // family grain: 4.5% luminance, stronger in the shadows, a touch of chroma
  float gn = hash(vec3(px, uGrainSeed)) + hash(vec3(px + 17., uGrainSeed * 1.3)) - 1.;
  float gc = hash(vec3(px + 41., uGrainSeed * .7)) - .5;
  c.x += gn * .045 * (1.15 - .6 * c.x);
  c.yz *= 1. + gc * .03;

  outColor = vec4(mk_toSrgb(mk_oklabToLin(c)), 1.);
}
`

type Layout = { left: number; top: number; bottom: number; capH: number }

function drawHeight(
  canvas: HTMLCanvasElement,
  W: number,
  H: number,
  dpr: number,
  text: string,
  font: string,
): Layout & { bMax: number } {
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!
  ctx.fillStyle = "#000"
  ctx.fillRect(0, 0, W, H)
  const family = font.replace(/^\s*(\d{3}|bold|normal)?\s*[\d.]+px\s*/i, "")
  const weight = /^\s*(\d{3}|bold|normal)/i.exec(font)?.[1] ?? "800"
  const set = (size: number) => {
    ctx.font = `${weight} ${size}px ${family}`
    try {
      ;(ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing =
        `${-0.035 * size}px`
    } catch {
      /* older engines: default tracking */
    }
  }
  set(100)
  let m = ctx.measureText(text)
  const asc0 = m.actualBoundingBoxAscent || 72
  const w0 = m.actualBoundingBoxLeft + m.actualBoundingBoxRight || m.width
  const narrow = W / dpr < 640
  const scale = Math.min((0.38 * H) / asc0, ((narrow ? 0.9 : 0.84) * W) / w0)
  const size = 100 * scale
  set(size)
  m = ctx.measureText(text)
  const capH = m.actualBoundingBoxAscent
  const width = m.actualBoundingBoxLeft + m.actualBoundingBoxRight
  const cy = (narrow ? 0.36 : 0.42) * H
  const baseline = cy + capH / 2
  const x = W / 2 - width / 2 + m.actualBoundingBoxLeft
  ctx.textBaseline = "alphabetic"
  ctx.globalCompositeOperation = "lighter"
  // R: sharp mask
  ctx.fillStyle = MASK
  ctx.fillText(text, x, baseline)
  // G: small blur (the wall chamfer), B: wide blur (the bowl). Shadow trick works everywhere.
  const off = W + 4 * capH
  const blur = (color: string, radius: number) => {
    ctx.save()
    ctx.shadowColor = color
    ctx.shadowBlur = radius
    ctx.shadowOffsetX = off
    ctx.fillStyle = color
    ctx.fillText(text, x - off, baseline)
    ctx.restore()
  }
  blur(WALL, capH * 0.026)
  blur(BOWL, capH * 0.16)
  ctx.globalCompositeOperation = "source-over"
  // normalise the bowl
  let bMax = 0.01
  const data = ctx.getImageData(0, 0, W, H).data
  for (let i = 2; i < data.length; i += 4 * 7) if (data[i]! > bMax * 255) bMax = data[i]! / 255
  return {
    left: (W / 2 - width / 2) / dpr,
    top: (baseline - capH) / dpr,
    bottom: baseline / dpr,
    capH: capH / dpr,
    bMax,
  }
}

function drawTooth(seed: number): HTMLCanvasElement {
  const N = 384
  const c = document.createElement("canvas")
  c.width = N
  c.height = N
  const ctx = c.getContext("2d")!
  const img = ctx.createImageData(N, N)
  const rnd = mulberry(seed * 9973 + 1)
  // two scales of value noise, wrapped, so the tooth reads as fibre not as static
  const raw = new Float32Array(N * N)
  for (let i = 0; i < raw.length; i++) raw[i] = rnd()
  const coarse = new Float32Array((N / 8) * (N / 8))
  for (let i = 0; i < coarse.length; i++) coarse[i] = rnd()
  const cN = N / 8
  const cs = (x: number, y: number) => {
    const fx = x / 8
    const fy = y / 8
    const x0 = Math.floor(fx)
    const y0 = Math.floor(fy)
    const tx = fx - x0
    const ty = fy - y0
    const s = (a: number, b: number) => coarse[((b + cN) % cN) * cN + ((a + cN) % cN)]!
    const sx = tx * tx * (3 - 2 * tx)
    const sy = ty * ty * (3 - 2 * ty)
    return (
      (s(x0, y0) * (1 - sx) + s(x0 + 1, y0) * sx) * (1 - sy) +
      (s(x0, y0 + 1) * (1 - sx) + s(x0 + 1, y0 + 1) * sx) * sy
    )
  }
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      // light 3-tap blur of the fine noise: ~1 cycle per 2-3 px
      const at = (a: number, b: number) => raw[((b + N) % N) * N + ((a + N) % N)]!
      const fine = (at(x, y) * 2 + at(x + 1, y) + at(x - 1, y) + at(x, y + 1) + at(x, y - 1)) / 6
      const v = fine * 0.45 + cs(x, y) * 0.55
      const o = (y * N + x) * 4
      const b = Math.round(v * 255)
      img.data[o] = b
      img.data[o + 1] = b
      img.data[o + 2] = b
      img.data[o + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)
  return c
}

const deg = Math.PI / 180
// Upper-left key: the eye reads an inner shadow under a top light as a deboss (a lower light flips it to emboss).
const STILL_AZ = 140 * deg
const STILL_EL = 24 * deg
const dir = (az: number, el: number): [number, number, number] => [
  Math.cos(el) * Math.cos(az),
  Math.cos(el) * Math.sin(az),
  Math.sin(el),
]

/** A plate of coloured stock with the text pressed into it, lit by a slow raking light. */
export function PressedType({
  text = "404",
  font = DEFAULT_FONT,
  colors: colorsProp,
  seed = 7,
  intensity: intensityProp,
  className,
  style,
  children,
  temperament,
  preset = "clay",
  speed: speedProp,
}: PressedTypeProps) {
  const fx = resolveFx(PRESETS, preset, temperament, { colors: colorsProp, speed: speedProp })
  const colors = fx.colors
  const intensity = intensityProp ?? 1 * fx.intensity
  const rootRef = useRef<HTMLDivElement>(null)
  const canvasHostRef = useRef<HTMLDivElement>(null)
  const active = useActive(rootRef)
  const hand = useEffectPointer(rootRef, { path: LIGHT_SWEEP, speed: fx.speed })
  const reduced = usePrefersReducedMotion()
  const glRef = useRef<{
    render: (az: number, el: number, grainSeed: number) => void
    center: () => [number, number]
  } | null>(null)
  const light = useRef({ az: -165 * deg, el: 22 * deg })
  const pointer = useRef({ x: 0, y: 0, inside: 0, has: false })
  const colorKey = colors.join("|")

  useEffect(() => {
    const host = canvasHostRef.current
    const root = rootRef.current
    if (!host || !root) return
    let renderer: Renderer
    try {
      renderer = new Renderer({ dpr: cappedDpr(2), alpha: false, antialias: false, webgl: 2 })
    } catch {
      return
    }
    const gl = renderer.gl
    const canvas = gl.canvas
    canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block"
    host.appendChild(canvas)

    const heightCanvas = document.createElement("canvas")
    const heightTex = new Texture(gl, {
      generateMipmaps: false,
      minFilter: gl.LINEAR,
      magFilter: gl.LINEAR,
      wrapS: gl.CLAMP_TO_EDGE,
      wrapT: gl.CLAMP_TO_EDGE,
    })
    const toothTex = new Texture(gl, {
      image: drawTooth(seed),
      generateMipmaps: false,
      minFilter: gl.LINEAR,
      magFilter: gl.LINEAR,
      wrapS: gl.REPEAT,
      wrapT: gl.REPEAT,
    })
    const pal = colors.map(colorToOklab)
    const fallback = DEFAULT_COLORS.map(colorToOklab)
    const pick = (i: number) => pal[i] ?? fallback[i]!
    const program = new Program(gl, {
      vertex: VERT,
      fragment: FRAG,
      uniforms: {
        tHeight: { value: heightTex },
        tTooth: { value: toothTex },
        uRes: { value: [1, 1] },
        uDpr: { value: 1 },
        uDepth: { value: 20 },
        uBMax: { value: 1 },
        uKey: { value: dir(STILL_AZ, STILL_EL) },
        uFill: { value: dir(15 * deg, 60 * deg) },
        uSeed: { value: seed },
        uGrainSeed: { value: seed },
        cPlate: { value: pick(0) },
        cOchre: { value: pick(1) },
        cIndigo: { value: pick(2) },
        cInk: { value: pick(3) },
      },
    })
    const mesh = new Mesh(gl, { geometry: new Triangle(gl), program })
    let center: [number, number] = [0.5, 0.42]

    const layout = () => {
      const w = Math.max(1, root.clientWidth)
      const h = Math.max(1, root.clientHeight)
      const dpr = cappedDpr(2)
      renderer.dpr = dpr
      renderer.setSize(w, h)
      const W = gl.drawingBufferWidth
      const H = gl.drawingBufferHeight
      const box = drawHeight(heightCanvas, W, H, dpr, text, font)
      heightTex.image = heightCanvas
      heightTex.needsUpdate = true
      program.uniforms.uRes!.value = [W, H]
      program.uniforms.uDpr!.value = dpr
      program.uniforms.uDepth!.value = box.capH * dpr * 0.055
      program.uniforms.uBMax!.value = box.bMax
      root.style.setProperty("--pt-left", `${box.left}px`)
      root.style.setProperty("--pt-top", `${box.top}px`)
      root.style.setProperty("--pt-bottom", `${box.bottom}px`)
      center = [0.5, 1 - (box.top + box.capH / 2) / h]
    }

    const render = (az: number, el: number, grainSeed: number) => {
      program.uniforms.uKey!.value = dir(az, el)
      program.uniforms.uFill!.value = dir(az + Math.PI, 60 * deg)
      program.uniforms.uGrainSeed!.value = grainSeed
      renderer.render({ scene: mesh })
    }
    layout()
    glRef.current = { render, center: () => center }
    render(light.current.az, light.current.el, seed)
    root.dataset.ready = "1"

    const ro = new ResizeObserver(() => {
      layout()
      render(light.current.az, light.current.el, seed)
    })
    ro.observe(root)
    let alive = true
    void document.fonts?.ready.then(() => {
      if (!alive) return
      layout()
      render(light.current.az, light.current.el, seed)
    })

    return () => {
      alive = false
      ro.disconnect()
      glRef.current = null
      gl.deleteTexture(heightTex.texture)
      gl.deleteTexture(toothTex.texture)
      program.remove()
      mesh.geometry.remove()
      gl.getExtension("WEBGL_lose_context")?.loseContext()
      canvas.remove()
    }
  }, [text, font, seed, colorKey])

  // reduced motion: the still frame, once
  useEffect(() => {
    if (!reduced) return
    light.current = { az: -165 * deg, el: 22 * deg }
    glRef.current?.render(light.current.az, light.current.el, seed)
  }, [reduced, seed])

  const blend = useRef(0)
  useFrame(
    active && !reduced,
    (t, dt) => {
      const gl = glRef.current
      if (!gl) return
      const k = Math.min(intensity, 1)
      // slow orbit: -150deg -> -210deg -> -150deg over 12 s (never through the camera axis)
      // slow sweep over 8 s: from high upper-left (100deg) to low left (170deg) and back
      const orbitAz = (135 - 35 * k * Math.cos((2 * Math.PI * t) / 8)) * deg
      const orbitEl = (24 + 4 * k * Math.sin((2 * Math.PI * t) / 8)) * deg
      // pointer: light direction eases toward headline centre -> pointer
      const p = pointer.current
      const h = hand.current
      p.inside = h.inside ? 1 : 0
      if (h.inside) {
        p.x = h.x
        p.y = 1 - h.y
        p.has = true
      }
      blend.current += (p.inside * k - blend.current) * (1 - Math.exp(-1.2 * dt))
      let tAz = orbitAz
      let tEl = orbitEl
      if (p.has && blend.current > 0.001) {
        const [cx, cy] = gl.center()
        const vx = p.x - cx
        const vy = (p.y - cy) * 0.62
        // the light stays above the horizon so the impression never flips to a relief
        const pAz = Math.min(Math.max(Math.atan2(Math.abs(vy) + 0.08, vx), 35 * deg), 145 * deg)
        const dist = Math.min(Math.hypot(vx, vy) / 0.55, 1)
        const pEl = (35 - 20 * dist) * deg
        let dAz = pAz - orbitAz
        dAz = Math.atan2(Math.sin(dAz), Math.cos(dAz))
        tAz = orbitAz + dAz * blend.current
        tEl = orbitEl + (pEl - orbitEl) * blend.current
      }
      const L = light.current
      const ease = 1 - Math.pow(1 - 0.04, dt * 60)
      let d = tAz - L.az
      d = Math.atan2(Math.sin(d), Math.cos(d))
      L.az += d * ease
      L.el += (tEl - L.el) * ease
      gl.render(L.az, L.el, seed + Math.floor(t * 12))
    },
    fx.speed,
  )

  return (
    <div
      ref={rootRef}
      className={className}
      style={{
        position: "relative",
        overflow: "hidden",
        isolation: "isolate",
        background: colors[0] ?? DEFAULT_COLORS[0],
        ...style,
      }}
    >
      <div
        ref={canvasHostRef}
        aria-hidden="true"
        style={{ position: "absolute", inset: 0, zIndex: 0 }}
      />
      <div style={{ position: "relative", zIndex: 1, height: "100%" }}>{children}</div>
    </div>
  )
}

export default PressedType
