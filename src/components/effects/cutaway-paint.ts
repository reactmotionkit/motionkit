"use client"

// Static bitmaps for `cutaway`: the paper field and the painted dusk dunes.
// Both are painted once per size (CPU, ImageData), with every colour mix done in OKLab.

export type Lab = [number, number, number]

export { colorToOklab as parseOklch } from "@/lib/fx-color"

const mixLab = (a: Lab, b: Lab, t: number): Lab => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
]

// linear -> 8-bit sRGB lookup (4096 steps is visually exact)
const LUT_N = 4096
const LUT = new Uint8ClampedArray(LUT_N + 1)
for (let i = 0; i <= LUT_N; i++) {
  const c = i / LUT_N
  const s = c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055
  LUT[i] = Math.round(s * 255)
}
const enc = (x: number) => LUT[x <= 0 ? 0 : x >= 1 ? LUT_N : (x * LUT_N) | 0]!

function writeLab(d: Uint8ClampedArray, o: number, L: number, A: number, B: number) {
  let l = L + 0.3963377774 * A + 0.2158037573 * B
  let m = L - 0.1055613458 * A - 0.0638541728 * B
  let s = L - 0.0894841775 * A - 1.291485548 * B
  l = l * l * l
  m = m * m * m
  s = s * s * s
  d[o] = enc(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s)
  d[o + 1] = enc(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s)
  d[o + 2] = enc(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s)
  d[o + 3] = 255
}

/** Small seeded PRNG (mulberry32). */
function rng(seed: number) {
  let a = seed >>> 0 || 1
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function noiseTable(seed: number) {
  const r = rng(seed)
  const t = new Float32Array(512)
  for (let i = 0; i < 512; i++) t[i] = r() * 2 - 1
  return t
}

const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10)

function vnoise1(t: Float32Array, x: number) {
  const i = Math.floor(x)
  const f = fade(x - i)
  const a = t[i & 511]!
  const b = t[(i + 1) & 511]!
  return a + (b - a) * f
}

function vnoise2(t: Float32Array, x: number, y: number) {
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const fx = fade(x - ix)
  const fy = fade(y - iy)
  const h = (X: number, Y: number) => t[(X * 73 + Y * 151 + ((Y * 31) ^ X)) & 511]!
  const a = h(ix, iy)
  const b = h(ix + 1, iy)
  const c = h(ix, iy + 1)
  const e = h(ix + 1, iy + 1)
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + e) * fx * fy
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** Paper: flat cream, a 12 % warm wash on the right third, 4 % grain, 1.5 % fibre. */
export function paintPaper(
  cv: HTMLCanvasElement,
  w: number,
  h: number,
  dpr: number,
  paper: Lab,
  rim: Lab,
  seed: number,
) {
  const W = Math.max(1, Math.round(w * dpr))
  const H = Math.max(1, Math.round(h * dpr))
  cv.width = W
  cv.height = H
  const ctx = cv.getContext("2d")
  if (!ctx) return
  const img = ctx.createImageData(W, H)
  const d = img.data
  const r = rng(seed * 7919 + 3)
  const tab = noiseTable(seed + 11)
  for (let y = 0; y < H; y++) {
    const cy = y / dpr
    for (let x = 0; x < W; x++) {
      const u = x / W
      const wash = 0.12 * smooth(0.6, 1.02, u) * (0.85 + 0.15 * (1 - y / H))
      const c = mixLab(paper, rim, wash)
      const cx = x / dpr
      // fibre: long horizontal-ish strands, two octaves
      const fib = vnoise2(tab, cx * 0.09, cy * 0.9) * 0.6 + vnoise2(tab, cx * 0.33, cy * 2.7) * 0.4
      const g = r() + r() - 1
      writeLab(d, (y * W + x) * 4, c[0] + g * 0.02 + fib * 0.0075, c[1], c[2])
    }
  }
  ctx.putImageData(img, 0, 0)
}

export interface DunePalette {
  apricot: Lab
  rose: Lab
  indigo: Lab
  rim: Lab
}

/** Dusk over dunes: apricot sky, six ridged silhouettes, rose lit faces, indigo shadows, hot rims. */
export function paintDunes(
  cv: HTMLCanvasElement,
  w: number,
  h: number,
  dpr: number,
  pal: DunePalette,
  seed: number,
) {
  const W = Math.max(1, Math.round(w * dpr))
  const H = Math.max(1, Math.round(h * dpr))
  cv.width = W
  cv.height = H
  const ctx = cv.getContext("2d")
  if (!ctx) return
  const img = ctx.createImageData(W, H)
  const d = img.data
  const tab = noiseTable(seed * 31 + 5)
  const r = rng(seed * 104729 + 17)

  // ridges, back (0) to front (5): valley line, crest height, frequency (per 1000 css px)
  const N = 6
  const base = [0.4, 0.47, 0.56, 0.67, 0.8, 0.98]
  const amp = [0.05, 0.075, 0.1, 0.13, 0.16, 0.21]
  const freq = [5.2, 4.1, 3.3, 2.6, 2.0, 1.5]
  const tops: Float32Array[] = []
  const slopes: Float32Array[] = []
  const rimMask: Float32Array[] = []
  const unit = Math.max(w, h * 1.3) / 1000
  for (let i = 0; i < N; i++) {
    const top = new Float32Array(W)
    const off = i * 37.3 + seed * 3.1
    for (let x = 0; x < W; x++) {
      const u = (x / dpr / unit / 1000) * freq[i]!
      // asymmetric ridged fbm: sharp crests, broad valleys
      const n =
        vnoise1(tab, u + off) * 0.62 +
        vnoise1(tab, u * 2.1 + off * 1.7) * 0.28 +
        vnoise1(tab, u * 4.3 + off * 2.3) * 0.1
      const crest = (1 - Math.min(1, Math.abs(n) * 1.6)) ** 1.6
      top[x] = (base[i]! - amp[i]! * crest) * H
    }
    tops.push(top)
    const sl = new Float32Array(W)
    for (let x = 0; x < W; x++) {
      const a = top[Math.max(0, x - 1)]!
      const b = top[Math.min(W - 1, x + 1)]!
      sl[x] = (b - a) / 2
    }
    slopes.push(sl)
    const rm = new Float32Array(W)
    for (let x = 0; x < W; x++) {
      rm[x] = smooth(-0.15, 0.25, vnoise1(tab, (x / dpr) * 0.006 + i * 13.7 + 200))
    }
    rimMask.push(rm)
  }

  const skyTop = mixLab(pal.apricot, pal.rose, 0.45)
  skyTop[0] -= 0.04
  const haze = mixLab(pal.apricot, pal.rose, 0.25)
  const sunX = 0.86 * W
  const sunY = 0.37 * H
  const sunR = 0.42 * Math.max(W, H)
  const rimW = 2.2 * dpr

  for (let x = 0; x < W; x++) {
    const ux = x / W
    for (let y = 0; y < H; y++) {
      // front-most ridge covering this pixel
      let ri = -1
      for (let i = N - 1; i >= 0; i--) {
        if (y >= tops[i]![x]!) {
          ri = i
          break
        }
      }
      let L: number
      let A: number
      let B: number
      let shadowW = 0
      const dx = (x - sunX) / sunR
      const dy = (y - sunY) / (sunR * 0.55)
      const glow = Math.exp(-(dx * dx + dy * dy) * 2.2)
      if (ri < 0) {
        const t = smooth(0, 1, y / (0.4 * H))
        let c = mixLab(skyTop, pal.apricot, t)
        c = mixLab(c, pal.rim, 0.75 * glow + 0.18 * t * ux)
        L = c[0]
        A = c[1]
        B = c[2]
      } else {
        const top = tops[ri]!
        const depth = y - top[x]!
        const ampPx = amp[ri]! * H
        // the lit / shadow boundary leans as it runs down the face
        const sx = Math.min(W - 1, Math.max(0, Math.round(x - depth * 0.32)))
        const slope = slopes[ri]![sx]! / dpr
        let shade = 0.5 + 0.5 * Math.tanh(slope * 8)
        shade = Math.min(1, shade * (0.88 + 0.22 * ux))
        let c = mixLab(pal.indigo, pal.rose, shade)
        const dt = Math.min(1, depth / (ampPx * 1.3 + 1))
        c = mixLab(c, pal.indigo, 0.28 * dt)
        c[0] *= 1 - 0.1 * dt
        // wind ripples: fine bands that follow the crest line, strongest mid-face
        const rip = Math.sin((depth / dpr) * 0.55 + vnoise1(tab, (x / dpr) * 0.02 + ri * 9.1) * 6)
        c[0] += rip * 0.016 * Math.min(1, depth / (14 * dpr)) * (0.4 + 0.6 * shade) * (ri / (N - 1))
        // sunlit warmth toward the sun side on the lit faces
        c = mixLab(c, pal.rim, 0.22 * glow * shade)
        // atmospheric perspective: far ridges dissolve into the sky
        const far = (1 - ri / (N - 1)) ** 1.4
        c = mixLab(c, haze, 0.58 * far)
        if (ri === N - 1) c[0] *= 0.9
        // crest rim: 2 px of hot light on the lit side, plus a soft bloom just under it
        const lit = smooth(0.45, 0.85, shade) * rimMask[ri]![x]!
        if (depth < rimW) c = mixLab(c, pal.rim, 0.85 * lit * (1 - depth / rimW))
        c = mixLab(c, pal.rim, 0.22 * lit * Math.exp(-depth / (7 * dpr)))
        L = c[0]
        A = c[1]
        B = c[2]
        shadowW = 1 - shade
      }
      const g = r() + r() - 1
      const gs = 0.035 * (1 + 0.6 * shadowW)
      writeLab(d, (y * W + x) * 4, L + g * gs, A + (r() - 0.5) * 0.006, B + (r() - 0.5) * 0.006)
    }
  }
  ctx.putImageData(img, 0, 0)
}

/** Grain over an image drawn into the canvas (for the `image` slot). */
export function grainOver(cv: HTMLCanvasElement, seed: number, amount = 0.06) {
  const ctx = cv.getContext("2d")
  if (!ctx) return
  try {
    const img = ctx.getImageData(0, 0, cv.width, cv.height)
    const d = img.data
    const r = rng(seed + 99)
    for (let i = 0; i < d.length; i += 4) {
      const g = (r() + r() - 1) * amount * 255
      d[i] = d[i]! + g
      d[i + 1] = d[i + 1]! + g
      d[i + 2] = d[i + 2]! + g
    }
    ctx.putImageData(img, 0, 0)
  } catch {
    // cross-origin image without CORS: keep it without grain
  }
}
