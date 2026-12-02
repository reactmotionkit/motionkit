"use client"

import { useEffect, useRef, type CSSProperties, type ReactNode } from "react"
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion"
import { cappedDpr, useActive, useEffectPointer, useFrame } from "@/lib/fx-runtime"
import { colorToRgb } from "@/lib/fx-color"
import { GLSL_NOISE } from "@/lib/fx-glsl"
import { resolveFx, type FxPreset } from "@/lib/fx-preset"
import { type Temperament } from "@/lib/motion"

const PRESETS: Record<NonNullable<AsBuiltProps["preset"]>, FxPreset> = {
  cobalt: {
    colors: [
      "oklch(0.32 0.12 262)",
      "oklch(0.96 0.01 90)",
      "oklch(0.82 0.14 70)",
      "oklch(0.19 0.07 262)",
    ],
    intensity: 1,
  },
  sepia: {
    colors: [
      "oklch(0.34 0.07 60)",
      "oklch(0.95 0.02 85)",
      "oklch(0.8 0.13 75)",
      "oklch(0.2 0.05 50)",
    ],
    intensity: 0.8,
  },
  verdigris: {
    colors: [
      "oklch(0.34 0.08 175)",
      "oklch(0.95 0.015 150)",
      "oklch(0.82 0.14 80)",
      "oklch(0.2 0.05 180)",
    ],
    intensity: 1.2,
  },
}

/** cobalt paper, chalk, amber (the photo's lights), deep cobalt (scrim and cyanotype shadows). */
const AS_BUILT_COLORS = [
  "oklch(0.32 0.12 262)",
  "oklch(0.96 0.01 90)",
  "oklch(0.82 0.14 70)",
  "oklch(0.19 0.07 262)",
]

export interface AsBuiltProps {
  /** Strength of the effect: 1 is as designed, 0 is off. Wins over the preset. */
  intensity?: number
  /** Playback speed: 1 is as designed. Wins over the temperament. */
  speed?: number
  /** Motion character: scales speed and strength of the effect. Wins over `MotionKitProvider`. */
  temperament?: Temperament
  /** Named combination of colors and intensity. */
  preset?: "cobalt" | "sepia" | "verdigris"
  /** The photograph. Its blueprint is derived live from its own edges, so alignment is exact. */
  image: string
  /** Four CSS colors: paper, chalk, amber, deep cobalt. */
  colors?: string[]
  /** Horizontal focal point (0..1) kept in view by the cover crop on narrow screens. */
  focusX?: number
  /** Called when a click holds or releases the drawing. */
  onHoldChange?: (held: boolean) => void
  className?: string
  style?: CSSProperties
  children?: ReactNode
}

const VS = `#version 300 es
in vec2 p;
void main(){gl_Position=vec4(p,0.,1.);}`

// Image uv from bottom-origin screen uv. uCover: iuv = vec2(x, 1-y) * scale + offset.
const COVER = `
uniform vec4 uCover;
vec2 imgUv(vec2 sp){return vec2(sp.x,1.-sp.y)*uCover.xy+uCover.zw;}`

// Once per resize: chalk lines (thin Sobel + non-maximum suppression, gated by a coarse
// Sobel so texture noise without structure stays faint), conductance (coarse edge strength,
// the paths the ink runs along) and the warm lights.
const EDGE_FS = `#version 300 es
precision highp float;
uniform sampler2D uImg;
uniform vec2 uRes;
${COVER}
out vec4 o;
float lum(vec2 sp){vec3 c=texture(uImg,imgUv(sp)).rgb;return sqrt(dot(c,vec3(.2126,.7152,.0722)));}
vec2 sob(vec2 sp,float k){
  vec2 d=k/uRes;
  float a=lum(sp+vec2(-d.x,d.y)),b=lum(sp+vec2(0.,d.y)),c=lum(sp+d);
  float e=lum(sp-vec2(d.x,0.)),f=lum(sp+vec2(d.x,0.));
  float g=lum(sp-d),h=lum(sp-vec2(0.,d.y)),i=lum(sp+vec2(d.x,-d.y));
  return vec2((c+2.*f+i)-(a+2.*e+g),(a+2.*b+c)-(g+2.*h+i));
}
void main(){
  vec2 sp=gl_FragCoord.xy/uRes;
  vec2 g=sob(sp,1.);
  float m=length(g);
  vec2 dir=m>1e-4?g/m:vec2(1.,0.);
  float m1=length(sob(sp+dir/uRes,1.));
  float m2=length(sob(sp-dir/uRes,1.));
  float nms=step(m1,m+1e-4)*step(m2,m+1e-4);
  float cm=length(sob(sp,3.));
  float gate=smoothstep(.25,.6,cm);
  float line=smoothstep(.15,.45,m)*nms*(.18+.82*gate);
  vec3 c=texture(uImg,imgUv(sp)).rgb;
  // lights only: warm, bright and brighter than a 5 px ring around them (no sunset clouds)
  vec2 r5=5./uRes;
  float ring=(lum(sp+vec2(r5.x,0.))+lum(sp-vec2(r5.x,0.))+lum(sp+vec2(0.,r5.y))+lum(sp-vec2(0.,r5.y)))*.25;
  float warm=smoothstep(.45,.8,max(c.r,c.g))*smoothstep(.08,.24,c.r-c.b)*smoothstep(.06,.16,lum(sp)-ring);
  o=vec4(line,smoothstep(.15,.6,cm),warm,1.);
}`

// Per frame (3 iterations): F = how drawn (a geodesic falloff from the hand, cheap along
// edges, expensive across flat areas), D = F lagged by ~300 ms (the photo drains on D).
const SIM_FS = `#version 300 es
precision highp float;
uniform sampler2D uPrev;
uniform sampler2D uEdge;
uniform vec2 uSimRes;
uniform float uCell;
uniform vec4 uSeg;
uniform float uBrushR;
uniform float uBrushV;
uniform float uCost;
uniform float uDecay;
uniform float uLag;
out vec4 o;
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vnoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+1.),f.x),f.y);}
void main(){
  vec2 sp=gl_FragCoord.xy/uSimRes;
  vec2 px=gl_FragCoord.xy*uCell;
  vec4 pr=texture(uPrev,sp);
  float f=pr.r-uDecay;
  float cond=texture(uEdge,sp).g;
  float n=vnoise(px/38.)*.7+h21(gl_FragCoord.xy)*.3;
  float c=uCost*uCell*(1.-.74*cond)*(.6+.8*n);
  vec2 t=1./uSimRes;
  f=max(f,texture(uPrev,sp+vec2(t.x,0.)).r-c);
  f=max(f,texture(uPrev,sp-vec2(t.x,0.)).r-c);
  f=max(f,texture(uPrev,sp+vec2(0.,t.y)).r-c);
  f=max(f,texture(uPrev,sp-vec2(0.,t.y)).r-c);
  f=max(f,texture(uPrev,sp+t).r-c*1.414);
  f=max(f,texture(uPrev,sp-t).r-c*1.414);
  f=max(f,texture(uPrev,sp+vec2(t.x,-t.y)).r-c*1.414);
  f=max(f,texture(uPrev,sp+vec2(-t.x,t.y)).r-c*1.414);
  vec2 a=uSeg.xy,b=uSeg.zw,ab=b-a;
  float k=clamp(dot(px-a,ab)/max(dot(ab,ab),1e-3),0.,1.);
  float d=length(px-a-ab*k);
  f=max(f,uBrushV*(1.-smoothstep(uBrushR*.35,uBrushR,d)));
  f=clamp(f,0.,1.);
  o=vec4(f,pr.g+(f-pr.g)*uLag,0.,1.);
}`

const VIEW_FS = `#version 300 es
precision highp float;
uniform sampler2D uImg;
uniform sampler2D uEdge;
uniform sampler2D uSim;
uniform vec2 uRes;
uniform float uDpr;
uniform float uIntro;
uniform float uTime;
uniform vec3 uPaper;
uniform vec3 uChalk;
uniform vec3 uAmber;
uniform vec3 uDeep;
${COVER}
${GLSL_NOISE}
out vec4 o;
float h31(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
float gridLine(vec2 px,float s){vec2 g=abs(fract(px/s+.5)-.5)*s;return 1.-smoothstep(0.,1.,min(g.x,g.y));}
void main(){
  vec2 sp=gl_FragCoord.xy/uRes;
  vec2 px=gl_FragCoord.xy/uDpr;
  vec2 tuv=vec2(sp.x,1.-sp.y);
  vec2 iuv=imgUv(sp);
  vec3 photo=texture(uImg,iuv).rgb;
  // legibility: the lower-left (headline) and the floor sink toward deep cobalt
  float scrim=smoothstep(.66,.0,tuv.x)*smoothstep(.36,.78,tuv.y)*.62+smoothstep(.8,1.,tuv.y)*.3
    +smoothstep(.14,0.,tuv.y)*.25;
  photo=mix(photo,uDeep,clamp(scrim,0.,.75));
  vec4 e=texture(uEdge,sp);
  vec4 sim=texture(uSim,sp);
  float nz=snoise(vec3(px*.006,.3))*.6+snoise(vec3(px*.035,1.7))*.4;
  float f=sim.r+.07*nz;
  float d=sim.g+.07*nz;
  // intro: one chalk line along the terrace edge, drawn left to right, then it stays
  float vc=.835-.12*(iuv.x-.5)*(iuv.x-.5);
  float band=1.-smoothstep(.026,.042,abs(iuv.y-vc));
  float xe=mix(.03,.86,uIntro);
  float intro=band*smoothstep(xe,xe-.035,sp.x)*smoothstep(.02,.05,sp.x)*step(.001,uIntro);
  float drawn=max(smoothstep(.16,.26,f),intro);
  float s1=smoothstep(.4,.52,d);
  float s2=smoothstep(.5,.58,d);
  float l=dot(photo,vec3(.2126,.7152,.0722));
  vec3 cyan=mix(uDeep,mix(uPaper,uChalk,.42),smoothstep(.02,.7,l));
  float gr=h31(vec3(px,floor(uTime*18.)))-.5;
  vec3 paper=uPaper*(1.+.05*nz)+(l-.25)*.07+gr*.025;
  float grid=max(gridLine(px,64.)*.07,gridLine(px,16.)*.025);
  paper=mix(paper,uChalk,grid);
  vec3 col=mix(photo,cyan,s1*.75);
  col=mix(col,paper,s2);
  // chalk: broken like a pencil, brighter and warmer on the wet front
  float pencil=smoothstep(-.5,.1,snoise(vec3(px*.09,4.1)));
  float L=e.r*pencil*(.72+.28*h31(vec3(floor(px),2.)));
  float front=smoothstep(.16,.26,f)*(1.-smoothstep(.3,.5,f));
  vec3 chalk=mix(uChalk,uAmber,front*.55);
  col=mix(col,chalk,clamp(L*drawn*mix(.9,1.,s2)*(1.2+.8*intro*(1.-s2)),0.,1.));
  // the city's lights survive on the paper as the only warm note
  col=mix(col,uAmber,e.b*s2*.8);
  o=vec4(col+gr*.02,1.);
}`

type GL = WebGL2RenderingContext

function compile(gl: GL, fs: string): WebGLProgram | null {
  const mk = (type: number, src: string) => {
    const s = gl.createShader(type)!
    gl.shaderSource(s, src)
    gl.compileShader(s)
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(s))
    return s
  }
  const p = gl.createProgram()
  gl.attachShader(p, mk(gl.VERTEX_SHADER, VS))
  gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs))
  gl.bindAttribLocation(p, 0, "p")
  gl.linkProgram(p)
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    console.error(gl.getProgramInfoLog(p))
    return null
  }
  return p
}

interface Target {
  tex: WebGLTexture
  fb: WebGLFramebuffer
  w: number
  h: number
}

function target(gl: GL, w: number, h: number, float: boolean): Target {
  const tex = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, tex)
  if (float) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null)
  else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  const fb = gl.createFramebuffer()
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb)
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0)
  gl.clearColor(0, 0, 0, 1)
  gl.clear(gl.COLOR_BUFFER_BIT)
  return { tex, fb, w, h }
}

const CELL = 3 // css px per simulation cell
const ITERS = 3 // propagation steps per frame (front speed ~ CELL * ITERS * 60 px/s)
const COST = 0.0021 // F lost per css px across flat areas
const DECAY = 0.7 // F lost per second everywhere (the photo comes back from the outside in)
const LAG = 0.3 // seconds the drain trails the line front
const REVEAL_SECONDS = 9 // touch: time for the drawing to reach the whole picture

export function AsBuilt({
  image,
  colors: colorsProp,
  focusX = 0.5,
  onHoldChange,
  className,
  style,
  children,
  temperament,
  preset = "cobalt",
  intensity: intensityProp,
  speed: speedProp,
}: AsBuiltProps) {
  const fx = resolveFx(PRESETS, preset, temperament, {
    colors: colorsProp,
    intensity: intensityProp,
    speed: speedProp,
  })
  const colors = fx.colors
  const rootRef = useRef<HTMLDivElement>(null)
  const reduced = usePrefersReducedMotion()
  const active = useActive(rootRef)
  const imageReady = useRef(false)
  const effectPointer = useEffectPointer(rootRef, {
    mobile: "enter",
    speed: fx.speed,
    // touch: the reveal waits for the photo, then advances by itself; a horizontal drag scrubs it
    progress: { duration: REVEAL_SECONDS, limit: () => (imageReady.current ? 1 : 0) },
  })
  const strength = useRef(fx.intensity)
  useEffect(() => {
    strength.current = fx.intensity
  })
  const colorKey = colors.join("|")
  const holdRef = useRef(onHoldChange)
  holdRef.current = onHoldChange

  // Everything the frame loop touches lives here; the GL effect fills `step`.
  const api = useRef<{ step: (t: number, dt: number) => void } | null>(null)

  useEffect(() => {
    const root = rootRef.current
    if (!root) return
    const canvas = document.createElement("canvas")
    canvas.setAttribute("aria-hidden", "true")
    Object.assign(canvas.style, {
      position: "absolute",
      inset: "0",
      width: "100%",
      height: "100%",
      display: "block",
      opacity: "0",
      transition: "opacity .5s",
    })
    root.prepend(canvas)
    const gl = canvas.getContext("webgl2", {
      antialias: false,
      alpha: false,
      premultipliedAlpha: false,
    })
    const floatOk = Boolean(gl?.getExtension("EXT_color_buffer_float"))
    if (!gl || !floatOk) {
      canvas.remove()
      return
    }
    const edgeP = compile(gl, EDGE_FS)
    const simP = compile(gl, SIM_FS)
    const viewP = compile(gl, VIEW_FS)
    if (!edgeP || !simP || !viewP) {
      canvas.remove()
      return
    }
    const vbo = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)

    const loc = (p: WebGLProgram) => {
      const cache = new Map<string, WebGLUniformLocation | null>()
      return (n: string) => {
        if (!cache.has(n)) cache.set(n, gl.getUniformLocation(p, n))
        return cache.get(n) ?? null
      }
    }
    const uE = loc(edgeP)
    const uS = loc(simP)
    const uV = loc(viewP)
    const pal = [0, 1, 2, 3].map((i) => colorToRgb(colors[i] ?? AS_BUILT_COLORS[i]!))

    // ---- state (declared before the first resize) ----
    const s = {
      w: 0,
      h: 0,
      dpr: 1,
      cover: [1, 1, 0, 0] as [number, number, number, number],
      ready: false,
      started: false,
      inside: false,
      held: false,
      tx: 0,
      ty: 0,
      x: 0,
      y: 0,
      px: 0,
      py: 0,
      speed: 0,
      still: 0,
      reach: 1,
      intro: 0,
      t: 0,
      clear: false,
      lastP: 0,
    }
    let img: HTMLImageElement | null = null
    let imgTex: WebGLTexture | null = null
    let edge: Target | null = null
    let simA: Target | null = null
    let simB: Target | null = null

    const draw = (prog: WebGLProgram, fb: WebGLFramebuffer | null, w: number, h: number) => {
      gl.useProgram(prog)
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb)
      gl.viewport(0, 0, w, h)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    }
    const bind = (unit: number, tex: WebGLTexture, u: WebGLUniformLocation | null) => {
      gl.activeTexture(gl.TEXTURE0 + unit)
      gl.bindTexture(gl.TEXTURE_2D, tex)
      gl.uniform1i(u, unit)
    }

    const computeCover = () => {
      const iw = img?.naturalWidth || 1536
      const ih = img?.naturalHeight || 1024
      const A = s.w / s.h
      const I = iw / ih
      if (A > I) {
        const k = I / A
        s.cover = [1, k, 0, 0.5 - 0.5 * k]
      } else {
        const k = A / I
        const ox = Math.min(1 - k, Math.max(0, focusX - 0.5 * k))
        s.cover = [k, 1, ox, 0]
      }
    }

    const buildEdges = () => {
      if (!imgTex || !edge) return
      gl.useProgram(edgeP)
      bind(0, imgTex, uE("uImg"))
      gl.uniform2f(uE("uRes"), edge.w, edge.h)
      gl.uniform4fv(uE("uCover"), s.cover)
      draw(edgeP, edge.fb, edge.w, edge.h)
    }

    const simStep = (
      bx0: number,
      by0: number,
      bx1: number,
      by1: number,
      r: number,
      v: number,
      cost: number,
      decay: number,
      lag: number,
    ) => {
      if (!simA || !simB || !edge) return
      gl.useProgram(simP)
      bind(0, simA.tex, uS("uPrev"))
      bind(1, edge.tex, uS("uEdge"))
      gl.uniform2f(uS("uSimRes"), simA.w, simA.h)
      gl.uniform1f(uS("uCell"), s.w / simA.w)
      gl.uniform4f(uS("uSeg"), bx0, by0, bx1, by1)
      gl.uniform1f(uS("uBrushR"), r)
      gl.uniform1f(uS("uBrushV"), v)
      gl.uniform1f(uS("uCost"), cost)
      gl.uniform1f(uS("uDecay"), decay)
      gl.uniform1f(uS("uLag"), lag)
      draw(simP, simB.fb, simB.w, simB.h)
      const tmp = simA
      simA = simB
      simB = tmp
    }

    const render = () => {
      if (!s.ready || !imgTex || !edge || !simA) return
      gl.useProgram(viewP)
      bind(0, imgTex, uV("uImg"))
      bind(1, edge.tex, uV("uEdge"))
      bind(2, simA.tex, uV("uSim"))
      gl.uniform2f(uV("uRes"), canvas.width, canvas.height)
      gl.uniform1f(uV("uDpr"), s.dpr)
      gl.uniform1f(uV("uIntro"), s.intro)
      gl.uniform1f(uV("uTime"), s.t)
      gl.uniform4fv(uV("uCover"), s.cover)
      gl.uniform3fv(uV("uPaper"), pal[0]!)
      gl.uniform3fv(uV("uChalk"), pal[1]!)
      gl.uniform3fv(uV("uAmber"), pal[2]!)
      gl.uniform3fv(uV("uDeep"), pal[3]!)
      draw(viewP, null, canvas.width, canvas.height)
    }

    // Reduced motion: one still, a third of the city already drawn from the right-hand towers.
    const still = () => {
      const bx = s.w * 0.7
      const by = s.h * 0.56
      for (let i = 0; i < 260; i++) simStep(bx, by, bx, by, 90, 1, COST * 0.55, 0, 1)
      s.intro = 1
      render()
    }

    const resize = () => {
      const w = root.clientWidth
      const h = root.clientHeight
      if (w === 0 || h === 0) return
      s.w = w
      s.h = h
      s.dpr = cappedDpr(2)
      canvas.width = Math.round(w * s.dpr)
      canvas.height = Math.round(h * s.dpr)
      computeCover()
      for (const t of [edge, simA, simB]) {
        if (t) {
          gl.deleteTexture(t.tex)
          gl.deleteFramebuffer(t.fb)
        }
      }
      const ek = Math.min(1, 2560 / w)
      edge = target(gl, Math.round(w * ek), Math.round(h * ek), false)
      const sw = Math.max(2, Math.round(w / CELL))
      const sh = Math.max(2, Math.round(h / CELL))
      simA = target(gl, sw, sh, true)
      simB = target(gl, sw, sh, true)
      buildEdges()
      if (reduced) still()
      else render()
    }

    api.current = {
      step(t, dt) {
        s.t = t
        if (!s.ready) return
        // intro line: 0.35 s in, drawn over 1.5 s, ease-out
        const p = Math.min(1, Math.max(0, (t - 0.35) / 1.5))
        s.intro = 1 - (1 - p) ** 3
        const input = effectPointer.current
        // Touch: the hand follows the progress across the towers, the drawing spreads wider as it
        // advances until the whole picture is drawn, and dragging back drains it again.
        const backing = input.touch && input.progress < s.lastP - 1e-4
        if (input.touch) {
          const p = input.progress
          s.lastP = p
          s.tx = s.w * (0.12 + 0.76 * p)
          s.ty = s.h * (0.42 + 0.14 * Math.sin(p * Math.PI * 2.2))
          s.inside = true
          if (!s.started) {
            s.started = true
            s.x = s.px = s.tx
            s.y = s.py = s.ty
          }
        } else if (input.inside) {
          s.tx = input.x * s.w
          s.ty = input.y * s.h
          s.inside = true
          if (!s.started) {
            s.started = true
            s.x = s.px = s.tx
            s.y = s.py = s.ty
          }
        } else if (s.inside) {
          s.inside = false
          s.still = 0
        }
        if (s.clear) {
          s.clear = false
          simStep(0, 0, 0, 0, 1, 0, 2, 1, 1)
        }
        if (!s.held) {
          const f = dt * 60
          if (s.started) {
            s.px = s.x
            s.py = s.y
            const k = 1 - (1 - 0.08) ** f
            s.x += (s.tx - s.x) * k
            s.y += (s.ty - s.y) * k
            const v = dt > 0 ? Math.hypot(s.x - s.px, s.y - s.py) / dt : 0
            s.speed += (v - s.speed) * (1 - 0.85 ** f)
            if (s.inside && s.speed < 25) s.still += dt
            else if (s.speed > 70) s.still = 0
            // holding still lets the drawing keep growing until the whole city is drawn
            const reachT = input.touch
              ? 1 / (1 + 11 * input.progress ** 2)
              : 1 / (1 + 0.9 * Math.max(0, s.still - 1) ** 1.4)
            s.reach += (reachT - s.reach) * (1 - 0.9 ** f)
          }
          const r = (36 + Math.min(150, s.speed * 0.11)) * Math.max(0.2, strength.current)
          const v = s.started && s.inside ? Math.min(1, strength.current) : 0
          const decay = input.touch ? (backing ? DECAY * 3 : 0) : s.started ? DECAY : 0
          for (let i = 0; i < ITERS; i++) {
            const a = i / ITERS
            const b = (i + 1) / ITERS
            simStep(
              s.px + (s.x - s.px) * a,
              s.h - (s.py + (s.y - s.py) * a),
              s.px + (s.x - s.px) * b,
              s.h - (s.py + (s.y - s.py) * b),
              r,
              v,
              COST * s.reach,
              (decay * dt) / ITERS,
              1 - Math.exp(-dt / ITERS / LAG),
            )
          }
        }
        render()
      },
    }

    const onClick = (e: MouseEvent) => {
      if ((e.target as Element).closest("a,button,input,label,select,textarea")) return
      if (effectPointer.current.touch) {
        // touch: a tap wipes the drawing and plays the reveal again
        effectPointer.current.progress = 0
        s.lastP = 0
        s.reach = 1
        s.clear = true
        return
      }
      s.held = !s.held
      holdRef.current?.(s.held)
    }
    root.addEventListener("click", onClick)

    let cancelled = false
    img = new Image()
    img.decoding = "async"
    img.onload = () => {
      if (cancelled || !img) return
      imgTex = gl.createTexture()
      gl.bindTexture(gl.TEXTURE_2D, imgTex)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img)
      gl.generateMipmap(gl.TEXTURE_2D)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
      s.ready = true
      imageReady.current = true
      resize()
      canvas.style.opacity = "1"
    }
    img.src = image

    let timer = 0
    const ro = new ResizeObserver(() => {
      window.clearTimeout(timer)
      timer = window.setTimeout(resize, 100)
    })
    ro.observe(root)
    resize()

    return () => {
      cancelled = true
      window.clearTimeout(timer)
      ro.disconnect()
      root.removeEventListener("click", onClick)
      api.current = null
      imageReady.current = false
      gl.getExtension("WEBGL_lose_context")?.loseContext()
      canvas.remove()
    }
    // colors are keyed by value
  }, [image, colorKey, focusX, reduced, effectPointer])

  useFrame(active && !reduced, (t, dt) => api.current?.step(t, dt), fx.speed)

  return (
    <div
      ref={rootRef}
      className={className}
      style={{
        position: "relative",
        overflow: "hidden",
        containerType: "size",
        ...(className ? {} : { width: "100%", height: "100cqh" }),
        backgroundImage: `url(${image})`,
        backgroundSize: "cover",
        backgroundPosition: "center",
        backgroundColor: colors[3] ?? AS_BUILT_COLORS[3],
        ...style,
      }}
    >
      {children}
    </div>
  )
}
