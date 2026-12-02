"use client"

import { useEffect, useRef, type CSSProperties, type ReactNode } from "react"
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion"
import { colorToRgb } from "@/lib/fx-color"
import { cappedDpr, useActive, useEffectPointer } from "@/lib/fx-runtime"
import { GLSL_GRAIN } from "@/lib/fx-glsl"
import { resolveFx, type FxPreset } from "@/lib/fx-preset"
import { type Temperament } from "@/lib/motion"

const PRESETS: Record<NonNullable<ColdFrontProps["preset"]>, FxPreset> = {
  alpine: {
    colors: ["oklch(0.97 0.005 90)", "oklch(0.86 0.015 240)"],
    intensity: 1,
  },
  dusk: {
    colors: ["oklch(0.91 0.05 30)", "oklch(0.72 0.07 320)"],
    intensity: 0.85,
  },
  glacier: {
    colors: ["oklch(0.93 0.035 225)", "oklch(0.74 0.06 245)"],
    intensity: 1.15,
  },
}

/**
 * Cold Front: two pixel-aligned photographs of the same place, late summer over deep winter.
 * The boundary is a snowline, an altitude contour that comes down the mountain as you scroll:
 * peak first, then the spruce line, the meadow, and last the roof of the hotel. Under the line
 * the winter frame lands as scattered flat flecks that densify to full snow (no particles, no
 * blur: aligned pixels behind a blue-noise threshold). Scrolling up melts it bottom-up.
 *
 * The hand is cold: on hover the snow pools under the pointer with the same fleck front and melts
 * back over 1.5 s when it leaves. Click: full winter or full summer in 1.4 s. The sky clouds over
 * from the top as the front arrives. Reduced motion: a still frame with the trees snowed and the
 * roof still bare.
 */
export interface ColdFrontProps {
  /** Strength of the effect: 1 is as designed, 0 is off. Wins over the preset. */
  intensity?: number
  /** Playback speed: 1 is as designed. Wins over the temperament. */
  speed?: number
  /** Motion character: scales speed and strength of the effect. Wins over `MotionKitProvider`. */
  temperament?: Temperament
  /** Named combination of colors and intensity. */
  preset?: "alpine" | "dusk" | "glacier"
  /** Image 1 (summer) and image 2 (winter, same framing). */
  summerImage: string
  winterImage: string
  /** CSS height of the stage. The page scrolls past it: it is never pinned. */
  stageHeight?: string
  /** Sky mask of the summer frame (white = sky). Without it the sky is estimated from the photo. */
  skyMask?: string
  /** [snow tint, overcast tint]: multiplied over the winter photo where it lands. */
  colors?: string[]
  /** Horizontal focus of the cover crop on narrow screens (0..1 of the image width). */
  focusX?: number
  /** Called every frame with the visible progress 0..1 (0 snow on the peak, 1 hotel snowed in). */
  onProgress?: (p: number) => void
  className?: string
  style?: CSSProperties
  /** Overlay content, laid over the image. */
  children?: ReactNode
}

const IMG_ASPECT = 1536 / 1024
const LINE0 = 0.07 // above the summit: no snow
const LINE_START = 0.27 // scroll 0: snow on the peak
const LINE_END = 1.22 // scroll end: everything
const REDUCED_P = 0.3
const BAND = 84 // css px of fleck front
const HAND_SIGMA = 175 // css px, width of the snow tongue pulled toward the hand
const MELT = 0.45 // s, tongue decay time constant (gone in ~1.5 s)
const COLS = 256 // columns of the hand's dip

const VERT = /* glsl */ `#version 300 es
in vec2 aPos;
out vec2 vS;
void main(){ vS = vec2(aPos.x * .5 + .5, .5 - aPos.y * .5); gl_Position = vec4(aPos, 0., 1.); }
`

const FRAG = /* glsl */ `#version 300 es
precision highp float;
in vec2 vS;
out vec4 o;
uniform sampler2D uS, uW, uD, uM;
uniform vec2 uScale, uOff;
uniform vec2 uCss;      // stage size, css px
uniform float uImgH;    // image height on screen, css px
uniform float uLine;    // snowline altitude (image-y units, grows downward)
uniform float uSky;     // overcast 0..1
uniform float uSeed;
uniform float uHasMask;
uniform vec3 uSnow, uCast;
${GLSL_GRAIN}
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p){
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
}
float vn1(float x){ float i = floor(x); float f = fract(x); f = f * f * (3. - 2. * f); return mix(h21(vec2(i, 7.)), h21(vec2(i + 1., 7.)), f); }

// altitude proxy in image-y units: the meadow rises to the right, a slow 1D wobble (3 cycles,
// 6 %) and a ragged edge at two scales.
float altitude(vec2 uv){
  float a = uv.y - .16 * (uv.x - .5);
  a += .06 * (vn1(uv.x * 3. + 1.7) - .5) * 2.;
  a += .016 * (vn(uv * vec2(30., 20.)) - .5) + .007 * (vn(uv * vec2(110., 80.)) - .5);
  return a;
}

// one layer of flat round flecks on a jittered grid of cs px
float layer(vec2 px, float d, float cs, float seed){
  vec2 g = px / cs; vec2 id = floor(g) + seed; vec2 f = fract(g) - .5;
  vec2 c = (vec2(h21(id + 3.1), h21(id + 7.3)) - .5) * .7;
  float r = .12 + .2 * h21(id + 19.7) + .16 * d;
  float aa = 1.3 / cs;
  float disc = 1. - smoothstep(r - aa, r + aa, length(f - c));
  return disc * step(h21(id), d);
}
// snow settling: two rotated layers so no grid shows, clumped by a slower noise
float flecks(vec2 px, float dens){
  float clump = vn(px / 26.) * .7 + vn(px / 9.) * .3 - .5;
  float d = clamp(dens + clump * .7 * (1. - dens) * dens * 2., 0., 1.);
  vec2 q = mat2(.8, -.6, .6, .8) * px;
  float a = max(layer(px, d, 3.3, 0.), layer(q + 11.3, d * .9, 5.2, 41.));
  return max(a, smoothstep(.86, 1., d));
}

void main(){
  vec2 uv = vS * uScale + uOff;
  vec3 s = texture(uS, uv).rgb;
  vec3 w = texture(uW, uv).rgb;
  // without a baked mask the sky is estimated: bluer than red, bright, high in the frame
  float sky = uHasMask > .5 ? texture(uM, uv).r : smoothstep(.03, .16, s.b - s.r) * smoothstep(.3, .6, dot(s, vec3(.3, .59, .11))) * (1. - smoothstep(.22, .6, uv.y));
  vec2 px = vS * uCss;

  // the hand pulls the snowline down toward it: a per-column dip, melting back up
  float e = 4. / uCss.x;
  float dip = texture(uD, vec2(vS.x, .5)).r;
  float slope = (texture(uD, vec2(vS.x + e, .5)).r - texture(uD, vec2(vS.x - e, .5)).r) / 8. * uImgH;
  float depth = (uLine + dip - altitude(uv)) * uImgH;    // css px past the snowline
  depth /= sqrt(1. + slope * slope);                    // even front on the tongue's flanks
  float dens = clamp(1. + depth / ${BAND.toFixed(1)}, 0., 1.);
  float snow = depth >= 0. ? 1. : flecks(px, pow(dens, 1.7));
  vec3 col = mix(s, w * uSnow, snow);

  // the overcast lowers from the top of the sky
  float ov = smoothstep(0., 1., clamp(uSky * 1.7 - uv.y * 1.6, 0., 1.));
  col = mix(col, mix(s, w * uCast, ov), sky);

  col += grain(gl_FragCoord.xy, uSeed, .022);
  o = vec4(col, 1.);
}
`

export function ColdFront({
  summerImage: summer,
  winterImage: winter,
  stageHeight = "100cqh",
  skyMask,
  colors: colorsProp,
  focusX = 0.6,
  onProgress,
  className,
  style,
  children,
  temperament,
  preset = "alpine",
  intensity: intensityProp,
  speed: speedProp,
}: ColdFrontProps) {
  const fx = resolveFx(PRESETS, preset, temperament, {
    colors: colorsProp,
    intensity: intensityProp,
    speed: speedProp,
  })
  const colors = fx.colors
  const rootRef = useRef<HTMLElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const active = useActive(stageRef)
  const reduced = usePrefersReducedMotion()
  const activeRef = useRef(active)
  const progressCb = useRef(onProgress)
  // Touch: the snowline comes down by itself from the moment the stage is on screen; a horizontal
  // drag moves it. Mouse: raw position for the cold hand.
  const pointer = useEffectPointer(stageRef, {
    mobile: "enter",
    speed: fx.speed,
    progress: { duration: 6 },
  })
  const tune = useRef({
    speed: 1,
    intensity: 1,
    snow: [1, 1, 1] as number[],
    cast: [1, 1, 1] as number[],
  })
  const kickRef = useRef<() => void>(() => undefined)
  useEffect(() => {
    activeRef.current = active
    progressCb.current = onProgress
    if (active) kickRef.current()
  })
  const colorKey = colors.join("|")
  useEffect(() => {
    const [snow = "", cast = ""] = colorKey.split("|")
    // tints are relative to the first preset, so its photographs stay exactly as shot
    const ratio = (color: string, base: string) => {
      const from = colorToRgb(base)
      return colorToRgb(color).map((v, i) => Math.min(1.6, v / Math.max(0.05, from[i] ?? 1)))
    }
    tune.current = {
      speed: fx.speed,
      intensity: fx.intensity,
      snow: ratio(snow, PRESETS.alpine.colors[0] ?? snow),
      cast: ratio(cast, PRESETS.alpine.colors[1] ?? cast),
    }
  }, [colorKey, fx.speed, fx.intensity])

  useEffect(() => {
    const root = rootRef.current
    const stage = stageRef.current
    if (!root || !stage) return
    const canvas = document.createElement("canvas")
    canvas.setAttribute("aria-hidden", "true")
    canvas.style.cssText =
      "position:absolute;inset:0;width:100%;height:100%;display:block;opacity:0;transition:opacity .5s"
    stage.prepend(canvas)
    const gl = canvas.getContext("webgl2", { antialias: false, premultipliedAlpha: false })
    if (!gl) {
      canvas.remove()
      return
    }

    // ---- state used by the loop (declared before any resize/kick) ----
    let raf = 0
    let disposed = false
    let W = 1
    let H = 1
    let dpr = 1
    let started = -1
    let last = performance.now()
    let shown = 0
    let target = 0
    let forced: number | null = null
    let force = 0
    const ptr = { x: 0.5, y: 0.5, tx: 0.5, ty: 0.5, inside: false, hov: 0 }
    const dip = new Float32Array(COLS)
    const fit = { sx: 1, sy: 1, ox: 0, oy: 0 }

    const compile = (type: number, src: string) => {
      const sh = gl.createShader(type)!
      gl.shaderSource(sh, src)
      gl.compileShader(sh)
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(sh))
      return sh
    }
    const prog = gl.createProgram()
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT))
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG))
    gl.linkProgram(prog)
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) console.error(gl.getProgramInfoLog(prog))
    gl.useProgram(prog)
    const buf = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, buf)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    const loc = gl.getAttribLocation(prog, "aPos")
    gl.enableVertexAttribArray(loc)
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0)
    const U = (n: string) => gl.getUniformLocation(prog, n)
    const u = {
      scale: U("uScale"),
      off: U("uOff"),
      css: U("uCss"),
      imgH: U("uImgH"),
      line: U("uLine"),
      sky: U("uSky"),
      seed: U("uSeed"),
      snow: U("uSnow"),
      cast: U("uCast"),
    }
    ;["uS", "uW", "uD", "uM"].forEach((n, i) => gl.uniform1i(U(n), i))
    gl.uniform1f(U("uHasMask"), skyMask ? 1 : 0)

    const makeTex = (unit: number) => {
      const t = gl.createTexture()
      gl.activeTexture(gl.TEXTURE0 + unit)
      gl.bindTexture(gl.TEXTURE_2D, t)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        1,
        1,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        new Uint8Array(4),
      )
      return t
    }
    const texs = [makeTex(0), makeTex(1), makeTex(2), makeTex(3)]
    let loaded = 0
    const textures = skyMask ? 3 : 2
    const load = (src: string, unit: number) => {
      const img = new Image()
      img.decoding = "async"
      img.onload = () => {
        if (disposed) return
        gl.activeTexture(gl.TEXTURE0 + unit)
        gl.bindTexture(gl.TEXTURE_2D, texs[unit]!)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img)
        loaded++
        kick()
      }
      img.src = src
    }

    const resize = () => {
      const r = stage.getBoundingClientRect()
      W = Math.max(1, r.width)
      H = Math.max(1, r.height)
      dpr = cappedDpr(2)
      canvas.width = Math.round(W * dpr)
      canvas.height = Math.round(H * dpr)
      gl.viewport(0, 0, canvas.width, canvas.height)
      // cover fit
      const A = W / H
      let sx = 1
      let sy = 1
      if (A > IMG_ASPECT) sy = IMG_ASPECT / A
      else sx = A / IMG_ASPECT
      const cx = Math.min(1 - sx / 2, Math.max(sx / 2, focusX))
      const cy = 0.5
      gl.uniform2f(u.scale, sx, sy)
      gl.uniform2f(u.off, cx - sx / 2, cy - sy / 2)
      Object.assign(fit, { sx, sy, ox: cx - sx / 2, oy: cy - sy / 2 })
      gl.uniform2f(u.css, W, H)
      gl.uniform1f(u.imgH, H / sy)
      kick()
    }

    // Native scroll, read once per frame and never pinned: 0 where the stage first shows (the top
    // of the page, or the bottom of the viewport further down), 1 when most of it has left.
    const scrollTarget = () => {
      const r = stage.getBoundingClientRect()
      const start = Math.min(r.top + window.scrollY, document.documentElement.clientHeight)
      const range = Math.max(1, start + r.height * 0.7)
      return Math.min(1, Math.max(0, (start - r.top) / range))
    }
    const onClick = (e: MouseEvent) => {
      if ((e.target as Element).closest("a,button,input,label")) return
      const now = shownP()
      forceFrom = now
      forced = now > 0.5 ? 0 : 1
      force = 0
      kick()
    }

    const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)
    let forceFrom = 0
    const shownP = () => (forced === null ? shown : forceFrom + (forced - forceFrom) * ease(force))

    const frame = (now: number) => {
      raf = 0
      if (disposed) return
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      if (loaded < textures) return
      if (started < 0) {
        started = now
        canvas.style.opacity = "1"
      }
      const t = (now - started) / 1000

      // progress: scroll eased (desktop) or the pointer's clock (touch), or a click forcing a season
      const hand = pointer.current
      const onTouch = hand.touch && !reduced
      const next = onTouch ? hand.progress : scrollTarget()
      // the wheel takes back over from a forced season once it moves
      if (!onTouch && forced !== null && force > 0.99 && Math.abs(next - target) > 1e-4)
        forced = null
      target = next
      shown += (target - shown) * (1 - Math.exp(-dt * 5))
      if (forced !== null) {
        force = Math.min(1, force + (dt * tune.current.speed) / 1.4)
      }
      let p = shownP()
      if (forced !== null && force >= 1) {
        // hold the forced season until the wheel moves; on touch the clock runs on from there
        shown = forced
        p = forced
        if (onTouch) {
          hand.progress = forced
          target = forced
          forced = null
        }
      } else if (onTouch && forced !== null) {
        hand.progress = p
        target = p
      }
      if (reduced) p = REDUCED_P

      const intro = reduced ? 1 : ease(Math.min(1, (t * tune.current.speed) / 1.6))
      const lineP = LINE_START + (LINE_END - LINE_START) * p
      const line = LINE0 + (lineP - LINE0) * intro
      const sky = Math.min(1, Math.max(0, (p - 0.08) / 0.55))

      // the cold hand: the snowline dips toward the pointer, then melts back up
      if (hand.inside) {
        ptr.tx = hand.x
        ptr.ty = hand.y
        if (!ptr.inside) {
          ptr.x = ptr.tx
          ptr.y = ptr.ty
        }
      }
      ptr.inside = hand.inside
      const k = 1 - Math.exp(-dt * 6)
      ptr.x += (ptr.tx - ptr.x) * k
      ptr.y += (ptr.ty - ptr.y) * k
      ptr.hov += ((ptr.inside && !reduced ? 1 : 0) - ptr.hov) * (1 - Math.exp(-dt * 5))
      const ix = ptr.x * fit.sx + fit.ox
      const iy = ptr.y * fit.sy + fit.oy
      const reach =
        Math.max(0, iy - 0.16 * (ix - 0.5) + 0.085 - line) * ptr.hov * tune.current.intensity
      const grow = 1 - Math.exp(-dt * 5)
      const melt = Math.exp(-dt / MELT)
      for (let i = 0; i < COLS; i++) {
        const dx = (((i + 0.5) / COLS - ptr.x) * W) / HAND_SIGMA
        const want = reach * Math.exp(-0.5 * dx * dx)
        const cur = dip[i]!
        dip[i] = want > cur ? cur + (want - cur) * grow : Math.max(want, cur * melt)
      }
      gl.activeTexture(gl.TEXTURE2)
      gl.bindTexture(gl.TEXTURE_2D, texs[2]!)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, COLS, 1, 0, gl.RED, gl.FLOAT, dip)
      gl.uniform1f(u.line, line)
      gl.uniform1f(u.sky, sky * intro)
      gl.uniform3fv(u.snow, tune.current.snow)
      gl.uniform3fv(u.cast, tune.current.cast)
      gl.uniform1f(u.seed, reduced ? 1 : Math.floor(t * 24) % 97)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      progressCb.current?.(intro < 1 ? p * intro : p)
      root.style.setProperty("--cf-p", p.toFixed(4))

      const settling =
        Math.abs(target - shown) > 1e-4 ||
        (forced !== null && force < 1) ||
        ptr.hov > 0.01 ||
        dip.some((v) => v > 1e-4) ||
        t < 1.8
      // keep the grain alive while visible; idle frames are cheap but stop when reduced
      if (activeRef.current && (!reduced || settling)) raf = requestAnimationFrame(frame)
    }
    function kick() {
      if (!raf && !disposed && activeRef.current) {
        last = performance.now()
        raf = requestAnimationFrame(frame)
      }
    }

    resize()
    target = pointer.current.touch ? 0 : scrollTarget()
    shown = target
    load(summer, 0)
    load(winter, 1)
    if (skyMask) load(skyMask, 3)
    const ro = new ResizeObserver(resize)
    ro.observe(stage)
    stage.addEventListener("click", onClick)
    kickRef.current = kick // resumes the loop when the stage re-enters the viewport
    return () => {
      disposed = true
      if (raf) cancelAnimationFrame(raf)
      raf = 0
      kickRef.current = () => undefined
      ro.disconnect()
      stage.removeEventListener("click", onClick)
      texs.forEach((t) => gl.deleteTexture(t))
      gl.deleteProgram(prog)
      gl.deleteBuffer(buf)
      canvas.remove()
    }
  }, [summer, winter, focusX, reduced, skyMask, pointer])

  return (
    <section ref={rootRef} className={className} style={{ position: "relative", ...style }}>
      <div
        ref={stageRef}
        style={{
          position: "relative",
          containerType: "size",
          height: stageHeight,
          width: "100%",
          overflow: "hidden",
          backgroundImage: `url(${summer})`,
          backgroundSize: "cover",
          backgroundPosition: `${focusX * 100}% 50%`,
        }}
      >
        <div style={{ position: "absolute", inset: 0 }}>{children}</div>
      </div>
    </section>
  )
}
