"use client"

import { useEffect, useRef, type CSSProperties, type ReactNode } from "react"
import { Mesh, Program, Renderer, Texture, Triangle } from "ogl"
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion"
import { useActive, useEffectPointer, type EffectPath } from "@/lib/fx-runtime"
import { colorToRgb } from "@/lib/fx-color"
import { GLSL_GRAIN } from "@/lib/fx-glsl"
import { resolveFx, type FxPreset } from "@/lib/fx-preset"
import { type Temperament } from "@/lib/motion"

const PRESETS: Record<NonNullable<LittlePlanetProps["preset"]>, FxPreset> = {
  cobalt: {
    colors: ["oklch(0.42 0.14 255)", "oklch(0.33 0.13 258)", "oklch(0.97 0.01 90)"],
    intensity: 1,
  },
  terracotta: {
    colors: ["oklch(0.50 0.13 40)", "oklch(0.39 0.11 35)", "oklch(0.95 0.02 80)"],
    intensity: 0.8,
  },
  olive: {
    colors: ["oklch(0.42 0.08 125)", "oklch(0.32 0.07 130)", "oklch(0.96 0.02 100)"],
    intensity: 1.2,
  },
}

/**
 * Little planet: one nadir (straight-down) photograph folded live into a round planet.
 * The photo plane is wrapped onto a sphere by an inverse stereographic projection and the sphere
 * is seen head-on. A single fold parameter goes from the flat photograph (curvature 0, the photo
 * fills the stage) to the planet; the edges curl in first because they leave the sphere first.
 * Pointer: the point the hand indicates eases toward the pole (the planet rolls under the hand);
 * the hand far from the planet relaxes the fold a little. Click: flat <-> planet.
 */
export interface LittlePlanetProps {
  /** Strength of the effect: 1 is as designed, 0 is off. Wins over the preset. */
  intensity?: number
  /** Playback speed: 1 is as designed. Wins over the temperament. */
  speed?: number
  /** Motion character: scales speed and strength of the effect. Wins over `MotionKitProvider`. */
  temperament?: Temperament
  /** Named combination of colors and intensity. */
  preset?: "cobalt" | "terracotta" | "olive"
  /** Nadir photograph URL. A power-of-two square (e.g. 2048) gives mirrored, seamless edges. */
  src: string
  /** [ground, shadow, rim] as CSS colors. */
  colors?: string[]
  /** Photo point (0..1, y down) at the planet's pole. */
  pole?: [number, number]
  /** Planet centre as a fraction of the stage (x, y down). */
  center?: [number, number]
  /** Planet radius as a fraction of the stage height. */
  radius?: number
  /** Photo distance (0..1 of its width) from the pole to the limb. */
  span?: number
  /** Fraction of the stage width, from the left, that is dimmed toward the ground when flat. */
  scrim?: number
  onFoldChange?: (planet: boolean) => void
  className?: string
  style?: CSSProperties
  children?: ReactNode
}

const DEFAULT_COLORS = ["oklch(0.42 0.14 255)", "oklch(0.33 0.13 258)", "oklch(0.97 0.01 90)"]

// Touch: the hand circles the planet (which stands in the upper part on phones) and rolls it.
const AROUND_THE_PLANET: EffectPath = (s) => [
  0.5 + 0.3 * Math.sin(0.7 * s),
  0.38 + 0.18 * Math.sin(1.1 * s + 0.6),
]

const VERT = /* glsl */ `
attribute vec2 position;
void main(){ gl_Position = vec4(position, 0., 1.); }
`

const FRAG = /* glsl */ `
precision highp float;
uniform vec2 uRes;      // css px
uniform float uDpr;
uniform sampler2D tPhoto;
uniform vec2 uC;        // sphere centre, css px, y up
uniform float uK;       // curvature 1/R (1/css px); 0 = flat
uniform float uS;       // photo units per css px at the pole
uniform vec2 uPole;     // photo uv (y up)
uniform float uSpin;
uniform float uFold;    // 0..1 for the dressing (limb, shadow, scrim)
uniform float uScrim;
uniform vec3 uGround;
uniform vec3 uShadow;
uniform vec3 uRim;
uniform float uSeed;
${GLSL_GRAIN}

vec3 photoAt(vec2 p){
  // p: css px from the sphere centre (y up)
  float r = length(p);
  float kr = min(uK * r, 1.0);
  float th = asin(kr);                       // polar angle on the sphere (front hemisphere)
  float d = r < 1e-4 ? 0.0 : (uK < 1e-6 ? uS * r : 2.0 * uS * tan(th * 0.5) / uK);
  vec2 dir = r < 1e-4 ? vec2(1.0, 0.0) : p / r;
  float c = cos(uSpin), s = sin(uSpin);
  dir = mat2(c, s, -s, c) * dir;
  return texture2D(tPhoto, uPole + dir * d).rgb;
}

void main(){
  vec2 px = gl_FragCoord.xy / uDpr;
  vec2 p = px - uC;
  float r = length(p);
  float R = uK > 1e-6 ? 1.0 / uK : 1e9;

  // ground: flat cobalt, a hard offset shadow of the cut-out (noon sun from the upper left)
  vec3 col = uGround;
  vec2 sp = p - vec2(0.05, -0.07) * R;
  float sh = 1.0 - smoothstep(R * 0.985, R * 1.015, length(sp));
  col = mix(col, uShadow, sh * smoothstep(0.55, 0.95, uFold));

  // the planet, 1 css px anti-aliased limb
  float inside = clamp(R - r + 0.5, 0.0, 1.0);
  if (inside > 0.0) {
    vec3 ph = photoAt(p);
    // the faintest limb so the disc reads round, nothing more
    float mu = sqrt(max(0.0, 1.0 - min(uK * r, 1.0) * min(uK * r, 1.0)));
    ph *= mix(1.0, 0.86 + 0.14 * smoothstep(0.0, 0.55, mu), uFold);
    // a chalk hairline just inside the limb, like a cut edge
    float rim = smoothstep(R - 3.0, R - 1.2, r) * (1.0 - smoothstep(R - 1.0, R, r));
    ph = mix(ph, uRim, rim * 0.55 * uFold);
    col = mix(col, ph, inside);
  }

  // flat state: dim the left of the photograph toward the ground so the copy stays readable
  float left = 1.0 - smoothstep(uRes.x * uScrim * 0.55, uRes.x * uScrim, px.x);
  float top = 1.0 - smoothstep(min(60.0, uRes.y * 0.067), min(150.0, uRes.y * 0.167), uRes.y - px.y);       // the nav row
  float bottom = 1.0 - smoothstep(min(90.0, uRes.y * 0.1), min(190.0, uRes.y * 0.21), px.y);             // the facts row and caption
  float scr = max(left, max(top * 0.85, bottom * 0.9)) * (1.0 - uFold);
  col = mix(col, uGround * 0.92, scr * 0.78);

  col += grain(gl_FragCoord.xy, uSeed, 0.018);
  gl_FragColor = vec4(col, 1.0);
}
`

const easeInOut = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2)
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

export function LittlePlanet({
  src,
  colors: colorsProp,
  pole = [0.52, 0.5],
  center = [0.66, 0.53],
  radius = 0.34,
  span = 0.36,
  scrim = 0.6,
  onFoldChange,
  className,
  style,
  children,
  temperament,
  preset = "cobalt",
  intensity: intensityProp,
  speed: speedProp,
}: LittlePlanetProps) {
  const fx = resolveFx(PRESETS, preset, temperament, {
    colors: colorsProp,
    intensity: intensityProp,
    speed: speedProp,
  })
  const colors = fx.colors
  const hostRef = useRef<HTMLDivElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const reduced = usePrefersReducedMotion()
  const active = useActive(hostRef)
  const effectPointer = useEffectPointer(hostRef, { path: AROUND_THE_PLANET, speed: fx.speed })
  const live = useRef({
    active: false,
    reduced: false,
    speed: 1,
    intensity: 1,
    pointer: { x: 0, y: 0, inside: false },
    target: 1, // fold target after the intro (1 planet, 0 flat)
    tweenFrom: 0,
    tweenT: 1,
    dirty: true,
  })
  live.current.active = active
  live.current.reduced = reduced
  live.current.speed = fx.speed
  live.current.intensity = fx.intensity
  const foldCb = useRef(onFoldChange)
  foldCb.current = onFoldChange

  const ground = colors[0] ?? DEFAULT_COLORS[0]!
  const shadow = colors[1] ?? DEFAULT_COLORS[1]!
  const rim = colors[2] ?? DEFAULT_COLORS[2]!

  useEffect(() => {
    const host = hostRef.current
    const stage = stageRef.current
    if (!host || !stage) return
    const L = live.current
    let raf = 0
    let disposed = false
    let renderer: Renderer | null = null
    let canvas: HTMLCanvasElement | null = null
    let cleanupGl = () => {}

    // state used by the loop, declared before the first resize/frame
    let w = 1
    let h = 1
    let loaded = false
    let introT = 0
    let fold = 0 // animated fold (intro / click), 0..1
    let fold2 = 1 // pointer relaxation, multiplies fold
    let spin = 0.35
    const off = { x: 0, y: 0 }
    let last = performance.now()
    let first = true

    const start = () => {
      if (disposed) return
      canvas = document.createElement("canvas")
      canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block"
      stage.appendChild(canvas)
      try {
        renderer = new Renderer({
          canvas,
          dpr: Math.min(window.devicePixelRatio || 1, 2),
          alpha: false,
          depth: false,
          antialias: false,
        })
      } catch {
        canvas.remove()
        canvas = null
        return
      }
      const gl = renderer.gl
      const tex = new Texture(gl, {
        generateMipmaps: true,
        minFilter: gl.LINEAR_MIPMAP_LINEAR,
        magFilter: gl.LINEAR,
        wrapS: gl.MIRRORED_REPEAT,
        wrapT: gl.MIRRORED_REPEAT,
        anisotropy: 8,
      })
      const img = new Image()
      img.decoding = "async"
      img.onload = () => {
        if (disposed) return
        tex.image = img
        loaded = true
        L.dirty = true
      }
      img.src = src

      const program = new Program(gl, {
        vertex: VERT,
        fragment: FRAG,
        uniforms: {
          tPhoto: { value: tex },
          uRes: { value: [1, 1] },
          uDpr: { value: 1 },
          uC: { value: [0, 0] },
          uK: { value: 0 },
          uS: { value: 0.001 },
          uPole: { value: [pole[0], 1 - pole[1]] },
          uSpin: { value: 0 },
          uFold: { value: 0 },
          uScrim: { value: scrim },
          uGround: { value: colorToRgb(ground) },
          uShadow: { value: colorToRgb(shadow) },
          uRim: { value: colorToRgb(rim) },
          uSeed: { value: 0 },
        },
      })
      const mesh = new Mesh(gl, { geometry: new Triangle(gl), program })
      const u = program.uniforms as Record<string, { value: unknown }>

      const resize = () => {
        if (!renderer) return
        w = Math.max(1, host.clientWidth)
        h = Math.max(1, host.clientHeight)
        renderer.dpr = Math.min(window.devicePixelRatio || 1, 2)
        renderer.setSize(w, h)
        u.uRes!.value = [w, h]
        u.uDpr!.value = renderer.dpr
        L.dirty = true
      }
      const ro = new ResizeObserver(resize)
      ro.observe(host)
      resize()

      const frame = (now: number) => {
        raf = requestAnimationFrame(frame)
        const dt = Math.min((now - last) / 1000, 1 / 20)
        last = now
        if (!loaded) return
        if (!L.active && !first) return
        const still = L.reduced
        const narrow = w < 720 && h > w * 0.75

        // geometry of the planet state
        const Rp = Math.min(h * radius, w * (narrow ? 0.4 : 0.36))
        const cp = narrow ? [w * 0.5, h * 0.36] : [w * center[0], h * (1 - center[1])]
        const sPlanet = span / Rp
        const sFlat = 1 / Math.max(w, h) / 1.02

        if (still) {
          fold = 1
          fold2 = 1
          off.x = 0
          off.y = 0
          if (!L.dirty && !first) return
        } else {
          // intro: hold the flat aerial, then fold in 1.6 s; afterwards clicks tween over 1.2 s
          if (introT < 2.1) {
            introT += dt
            fold = easeInOut(Math.min(1, Math.max(0, (introT - 0.45) / 1.6)))
            if (introT >= 2.1) {
              L.tweenFrom = 1
              L.tweenT = 1
            }
          } else {
            L.tweenT = Math.min(1, L.tweenT + dt / 1.2)
            fold = L.tweenFrom + (L.target - L.tweenFrom) * easeInOut(L.tweenT)
          }
          spin += dt * L.speed * ((Math.PI * 2) / 140)

          // pointer: the indicated photo point eases toward the pole; far hand relaxes the fold
          const P = L.pointer
          const pointer = effectPointer.current
          P.inside = pointer.inside
          if (pointer.inside) {
            P.x = pointer.x * w
            P.y = pointer.y * h
          }
          let tx = 0
          let ty = 0
          let relax = 1
          if (P.inside) {
            const R = Rp / Math.max(0.02, fold)
            const cx = cp[0]! + (w * 0.5 - cp[0]!) * (1 - smooth(0, 1, fold))
            const cy = cp[1]! + (h * 0.5 - cp[1]!) * (1 - smooth(0, 1, fold))
            const dx = P.x - cx
            const dy = cy - P.y // y up
            const rr = Math.hypot(dx, dy)
            const kr = Math.min(rr / R, 0.999)
            const s = sPlanet + (sFlat - sPlanet) * (1 - fold)
            const d = 2 * s * Math.tan(Math.asin(kr) * 0.5) * R
            const k = rr > 1e-3 ? (Math.min(d, 0.55) * 0.42 * L.intensity) / rr : 0
            const c = Math.cos(spin)
            const sn = Math.sin(spin)
            tx = (c * dx - sn * dy) * k
            ty = (sn * dx + c * dy) * k
            relax = 1 - 0.07 * smooth(1.05, 2.4, rr / Rp) * fold
          }
          const ke = 1 - Math.exp(-dt * 3.4) // ~0.06 per frame at 60 fps
          off.x += (tx - off.x) * ke
          off.y += (ty - off.y) * ke
          fold2 += (relax - fold2) * (1 - Math.exp(-dt * 2.6))
        }

        const f = Math.min(1, Math.max(0, fold * fold2))
        const fe = smooth(0, 1, f)
        const fc = smooth(0, 1, fold)
        const cx = cp[0]! + (w * 0.5 - cp[0]!) * (1 - fc)
        const cy = cp[1]! + (h * 0.5 - cp[1]!) * (1 - fc)
        // curvature grows with the fold; the scale goes from "cover" to the planet's span
        const kappa = Math.pow(f, 1.6) / Rp
        const s = sFlat + (sPlanet - sFlat) * fe

        first = false
        L.dirty = false
        u.uC!.value = [cx, h - cy]
        u.uK!.value = kappa
        u.uS!.value = s
        u.uPole!.value = [pole[0] + off.x, 1 - pole[1] + off.y]
        u.uSpin!.value = still ? 0.35 : spin
        u.uFold!.value = f
        u.uSeed!.value = still ? 1 : Math.floor(now / 42) % 97
        renderer!.render({ scene: mesh })
        canvas!.style.opacity = "1"
      }
      canvas.style.opacity = "0"
      canvas.style.transition = "opacity .25s"
      raf = requestAnimationFrame(frame)
      cleanupGl = () => {
        ro.disconnect()
        img.onload = null
      }
    }

    // start after a frame so StrictMode's instant mount/unmount never creates a context
    const boot = requestAnimationFrame(() => start())
    return () => {
      disposed = true
      cancelAnimationFrame(boot)
      cancelAnimationFrame(raf)
      raf = 0
      cleanupGl()
      if (renderer) renderer.gl.getExtension("WEBGL_lose_context")?.loseContext()
      canvas?.remove()
      canvas = null
      renderer = null
    }
  }, [src, ground, shadow, rim, pole[0], pole[1], center[0], center[1], radius, span, scrim])

  useEffect(() => {
    live.current.dirty = true
  }, [reduced, active])

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const onClick = (e: MouseEvent) => {
      if ((e.target as HTMLElement).closest("a,button,input,select,textarea,label")) return
      const L = live.current
      if (L.reduced) return
      const now = L.tweenFrom + (L.target - L.tweenFrom) * easeInOut(L.tweenT)
      L.tweenFrom = now
      L.target = L.target > 0.5 ? 0 : 1
      L.tweenT = 0
      foldCb.current?.(L.target > 0.5)
    }
    host.addEventListener("click", onClick)
    return () => {
      host.removeEventListener("click", onClick)
    }
  }, [])

  return (
    <div
      ref={hostRef}
      className={className}
      style={{
        position: "relative",
        width: "100%",
        height: "100%",
        overflow: "hidden",
        containerType: "size",
        ...style,
      }}
    >
      <div ref={stageRef} aria-hidden style={{ position: "absolute", inset: 0 }} />
      {children}
    </div>
  )
}
