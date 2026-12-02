// The one colour conversion of the Effects collection. Colour props take any CSS colour; shaders
// and canvas paint read these numbers. No React, no DOM at import time.

export type Rgb = [number, number, number]
export type Oklab = [number, number, number]

const clamp01 = (x: number) => Math.min(1, Math.max(0, x))
const srgbEncode = (x: number) => {
  const c = clamp01(x)
  return c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055
}
const srgbDecode = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)

/** OKLab to sRGB in 0..1, clamped to the gamut. */
export function oklabToRgb([L, a, b]: Oklab): Rgb {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  return [
    srgbEncode(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    srgbEncode(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    srgbEncode(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ]
}

function rgbToOklab([red, green, blue]: Rgb): Oklab {
  const r = srgbDecode(red)
  const g = srgbDecode(green)
  const b = srgbDecode(blue)
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ]
}

/** Numbers of a CSS function, `none` as 0, each with whether it was a percentage. */
function args(body: string) {
  return (body.split("/")[0] ?? "")
    .split(/[\s,]+/)
    .filter(Boolean)
    .map((token) => ({
      value: token === "none" ? 0 : Number.parseFloat(token),
      percent: token.endsWith("%"),
    }))
}

/**
 * CIE Lab (D50) to sRGB: browsers resolve `var()` of shadcn tokens compiled by Tailwind v4 to
 * `lab()`. `xr, yr, zr` are relative to the D50 white; the matrix is CSS Color 4's Bradford
 * D50→D65 times XYZ→linear sRGB, already scaled by the D50 white point.
 */
function labToRgb(L: number, a: number, b: number): Rgb {
  const fy = (L + 16) / 116
  const f = (t: number) => (t ** 3 > 216 / 24389 ? t ** 3 : (116 * t - 16) / (24389 / 27))
  const x = f(fy + a / 500)
  const y = L > 8 ? fy ** 3 : L / (24389 / 27) // 8 = κ·ε of CIE Lab
  const z = f(fy - b / 200)
  return [
    srgbEncode(3.022234 * x - 1.617386 * y - 0.404848 * z),
    srgbEncode(-0.943848 * x + 1.916254 * y + 0.027594 * z),
    srgbEncode(0.069386 * x - 0.228977 * y + 1.15959 * z),
  ]
}

function hslToRgb(h: number, s: number, l: number): Rgb {
  const f = (n: number) => {
    const k = (n + h / 30) % 12
    return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))
  }
  return [f(0), f(8), f(4)]
}

type Parsed = { rgb: Rgb } | { lab: Oklab }

function parse(input: string): Parsed | null {
  const text = input.trim().toLowerCase()
  const hex = /^#([0-9a-f]{3,8})$/.exec(text)?.[1]
  if (hex) {
    if (hex.length === 3 || hex.length === 4) {
      const at = (i: number) => Number.parseInt(hex.charAt(i).repeat(2), 16) / 255
      return { rgb: [at(0), at(1), at(2)] }
    }
    if (hex.length === 6 || hex.length === 8) {
      const at = (i: number) => Number.parseInt(hex.slice(i, i + 2), 16) / 255
      return { rgb: [at(0), at(2), at(4)] }
    }
    return null
  }
  const fn = /^([a-z]+)\((.*)\)$/.exec(text)
  if (!fn?.[1] || fn[2] === undefined) return null
  const name = fn[1]
  if (name === "color") {
    const [space, ...rest] = fn[2].trim().split(/\s+/)
    if (space !== "srgb") return null
    const [r, g, b] = args(rest.join(" "))
    if (!r || !g || !b) return null
    return { rgb: [clamp01(r.value), clamp01(g.value), clamp01(b.value)] }
  }
  const [x, y, z] = args(fn[2])
  if (!x || !y || !z || [x, y, z].some((v) => Number.isNaN(v.value))) return null
  if (name === "rgb" || name === "rgba") {
    const channel = (v: typeof x) => clamp01(v.value / (v.percent ? 100 : 255))
    return { rgb: [channel(x), channel(y), channel(z)] }
  }
  if (name === "hsl" || name === "hsla") {
    const hue = ((x.value % 360) + 360) % 360
    return { rgb: hslToRgb(hue, clamp01(y.value / 100), clamp01(z.value / 100)) }
  }
  if (name === "lab")
    return {
      rgb: labToRgb(x.value, y.value * (y.percent ? 1.25 : 1), z.value * (z.percent ? 1.25 : 1)),
    }
  if (name === "lch") {
    const C = y.value * (y.percent ? 1.5 : 1)
    const h = (z.value * Math.PI) / 180
    return { rgb: labToRgb(x.value, C * Math.cos(h), C * Math.sin(h)) }
  }
  if (name === "oklch" || name === "oklab") {
    const L = x.value / (x.percent ? 100 : 1)
    if (name === "oklab") return { lab: [L, y.value, z.value] }
    const C = y.percent ? (y.value / 100) * 0.4 : y.value
    const h = (z.value * Math.PI) / 180
    return { lab: [L, C * Math.cos(h), C * Math.sin(h)] }
  }
  return null
}

/** Names, `var(--x)`, `color-mix()`: what only the browser can resolve. Null on the server. */
function resolveInDom(input: string): Parsed | null {
  if (typeof document === "undefined") return null
  const probe = document.createElement("span")
  probe.style.color = input
  if (!probe.style.color) return null
  probe.style.display = "none"
  document.body.append(probe)
  const computed = getComputedStyle(probe).color
  probe.remove()
  return computed && computed !== input ? parse(computed) : null
}

const FALLBACK: Parsed = { rgb: [0.5, 0.5, 0.5] }

function read(input: string): Parsed {
  return parse(input) ?? resolveInDom(input) ?? FALLBACK
}

/** Any CSS colour (hex, rgb, hsl, lab, lch, oklch, names, `var()`) as sRGB in 0..1. Alpha is ignored. */
export function colorToRgb(input: string): Rgb {
  const parsed = read(input)
  return "rgb" in parsed ? [...parsed.rgb] : oklabToRgb(parsed.lab)
}

/** Any CSS colour as OKLab `[L, a, b]`, for mixing in shaders and canvas paint. */
export function colorToOklab(input: string): Oklab {
  const parsed = read(input)
  return "lab" in parsed ? [...parsed.lab] : rgbToOklab(parsed.rgb)
}

/** `#rrggbb` of an sRGB triplet. */
export function rgbToHex(rgb: Rgb): string {
  return `#${rgb
    .map((c) =>
      Math.round(clamp01(c) * 255)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`
}

/** `#rrggbb` of any CSS colour: what `<input type="color">` needs. */
export const colorToHex = (input: string) => rgbToHex(colorToRgb(input))
