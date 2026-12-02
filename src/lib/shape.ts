/**
 * The shape language as data. Every scenic component that draws "a big flat shape" takes a
 * `Shape`: one of the four built-in pieces, or any SVG path with its viewBox. The built-ins are
 * paths of the same format (`SHAPE_PATHS`), so a custom piece goes down the same road: fitted to
 * its box (the viewBox's larger side is the piece's `size`), filled and rimmed from the tokens.
 *
 * Geometry for physics is read once per path and cached: `shapeOutline` samples the outline with
 * `getPointAtLength` (client only) and `shapeRadius` gives the circle around the bounding box, so
 * a custom shape costs nothing extra per frame.
 */

export type ShapeName = "ball" | "pill" | "tile" | "triangle"

/** Any SVG path, in the coordinates of its `viewBox` ("minX minY width height"). */
export interface CustomShape {
  d: string
  viewBox: string
}

export type Shape = ShapeName | CustomShape

interface Vec {
  x: number
  y: number
}

/** The four built-in pieces as paths: ball, capsule (40% as tall), rounded tile and triangle. */
export const SHAPE_PATHS: Record<ShapeName, CustomShape> = {
  ball: { d: "M50 0A50 50 0 1 1 50 100A50 50 0 1 1 50 0Z", viewBox: "0 0 100 100" },
  pill: { d: "M20 0H80A20 20 0 0 1 80 40H20A20 20 0 0 1 20 0Z", viewBox: "0 0 100 40" },
  tile: {
    d: "M20 0H80A20 20 0 0 1 100 20V80A20 20 0 0 1 80 100H20A20 20 0 0 1 0 80V20A20 20 0 0 1 20 0Z",
    viewBox: "0 0 100 100",
  },
  triangle: {
    d: "M43.5 7.5Q50 -2 56.5 7.5L96.5 76Q101 86 90 86H10Q-1 86 3.5 76Z",
    viewBox: "0 0 100 88",
  },
}

export const isShapeName = (shape: Shape): shape is ShapeName => typeof shape === "string"

/** The path of any shape: built-ins resolve to their `SHAPE_PATHS` entry. */
export const resolveShape = (shape: Shape): CustomShape =>
  isShapeName(shape) ? SHAPE_PATHS[shape] : shape

/** `data-kind` value and cache key: the built-in's name, or `custom`. */
export const shapeName = (shape: Shape): ShapeName | "custom" =>
  isShapeName(shape) ? shape : "custom"

/** Stable string for memo keys. */
export const shapeKey = (shape: Shape) =>
  isShapeName(shape) ? shape : `${shape.viewBox}|${shape.d}`

/** The viewBox as numbers; a malformed one falls back to 0 0 100 100. */
export function parseViewBox(viewBox: string) {
  const n = viewBox
    .trim()
    .split(/[\s,]+/)
    .map(Number)
  const [x = 0, y = 0, w = 100, h = 100] = n
  if (n.length !== 4 || n.some((v) => !Number.isFinite(v)) || w <= 0 || h <= 0) {
    return { x: 0, y: 0, w: 100, h: 100 }
  }
  return { x, y, w, h }
}

/** Width and height of a shape whose larger side is `size`. */
export function shapeBox(shape: Shape, size: number) {
  const vb = parseViewBox(resolveShape(shape).viewBox)
  const m = Math.max(vb.w, vb.h)
  return { w: (size * vb.w) / m, h: (size * vb.h) / m }
}

/** Radius of the circle around the shape's bounding box (collisions and reach). */
export function shapeRadius(shape: Shape, size: number) {
  const { w, h } = shapeBox(shape, size)
  return Math.hypot(w, h) / 2
}

/**
 * SVG transform that draws the path in a `w` x `h` box centred on the origin (rotated by `rotate`
 * degrees). Pair it with `vector-effect: non-scaling-stroke` so the rim keeps its width.
 */
export function shapeTransform(shape: Shape, w: number, h: number, rotate = 0) {
  const vb = parseViewBox(resolveShape(shape).viewBox)
  const f = (v: number) => Number(v.toFixed(4))
  const turn = rotate ? `rotate(${f(rotate)}) ` : ""
  return `${turn}translate(${f(-w / 2)} ${f(-h / 2)}) scale(${f(w / vb.w)} ${f(h / vb.h)}) translate(${f(-vb.x)} ${f(-vb.y)})`
}

/** The shape as a CSS mask (a data URI), for pieces drawn as boxes with a background. */
export function shapeMask(shape: Shape) {
  const { d, viewBox } = resolveShape(shape)
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" preserveAspectRatio="xMidYMid meet"><path d="${d}"/></svg>`
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") center / contain no-repeat`
}

/* -------------------------------------------------------------------------------------------------
 * Outline: sampled once per path, cached
 * -----------------------------------------------------------------------------------------------*/

/** Points read along the outline: enough for a five-point star's tips at hero sizes. */
const SAMPLES = 120
/** Rows of the width profile (float-line's waterline crossing). */
export const PROFILE_ROWS = 48

export interface ShapeOutline {
  /** Outline points in a box whose larger side is 1, centred on the origin (y down). */
  points: Vec[]
  /** Box size in the same units (the larger side is 1). */
  w: number
  h: number
  /** Half width at PROFILE_ROWS + 1 evenly spaced rows, top to bottom (0 where the row misses). */
  halfWidths: number[]
  /** True when the points come from the real path (false: the bounding box, before hydration). */
  sampled: boolean
}

const outlines = new Map<string, ShapeOutline>()

function profile(points: Vec[], h: number) {
  return Array.from({ length: PROFILE_ROWS + 1 }, (_, i) => {
    const y = -h / 2 + (h * i) / PROFILE_ROWS
    let lo = Infinity
    let hi = -Infinity
    points.forEach((a, j) => {
      const b = points[(j + 1) % points.length] ?? a
      if ((a.y - y) * (b.y - y) > 0 || a.y === b.y) return
      const x = a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x)
      lo = Math.min(lo, x)
      hi = Math.max(hi, x)
    })
    return hi > lo ? (hi - lo) / 2 : 0
  })
}

function boxOutline(w: number, h: number): ShapeOutline {
  const points = [
    { x: -w / 2, y: -h / 2 },
    { x: w / 2, y: -h / 2 },
    { x: w / 2, y: h / 2 },
    { x: -w / 2, y: h / 2 },
  ]
  return { points, w, h, halfWidths: profile(points, h), sampled: false }
}

/**
 * The outline of a shape, normalised (larger side 1, centred). Read once with `getPointAtLength`
 * and cached; on the server or where SVG geometry is missing (jsdom) it is the bounding box.
 */
export function shapeOutline(shape: Shape): ShapeOutline {
  const key = shapeKey(shape)
  const hit = outlines.get(key)
  if (hit) return hit
  const { d, viewBox } = resolveShape(shape)
  const vb = parseViewBox(viewBox)
  const m = Math.max(vb.w, vb.h)
  const w = vb.w / m
  const h = vb.h / m
  if (typeof document === "undefined") return boxOutline(w, h)
  let out = boxOutline(w, h)
  const ns = "http://www.w3.org/2000/svg"
  const svg = document.createElementNS(ns, "svg")
  try {
    const path = document.createElementNS(ns, "path")
    path.setAttribute("d", d)
    svg.setAttribute("aria-hidden", "true")
    svg.style.cssText = "position:absolute;width:0;height:0;overflow:hidden;visibility:hidden"
    svg.appendChild(path)
    document.body.appendChild(svg)
    const len = typeof path.getTotalLength === "function" ? path.getTotalLength() : 0
    if (len > 0) {
      const points = Array.from({ length: SAMPLES }, (_, i) => {
        const p = path.getPointAtLength((len * i) / SAMPLES)
        return { x: (p.x - vb.x) / m - w / 2, y: (p.y - vb.y) / m - h / 2 }
      })
      out = { points, w, h, halfWidths: profile(points, h), sampled: true }
    }
  } catch {
    // No SVG geometry here: the bounding box stands in.
  } finally {
    svg.remove()
  }
  outlines.set(key, out)
  return out
}

/** Half width of a sampled outline at `dy` from its centre (same units as `h`), or null outside. */
export function halfWidthAt(outline: ShapeOutline, h: number, dy: number) {
  const t = (dy / h + 0.5) * PROFILE_ROWS
  if (t < 0 || t > PROFILE_ROWS) return null
  const i = Math.min(PROFILE_ROWS - 1, Math.floor(t))
  const a = outline.halfWidths[i] ?? 0
  const b = outline.halfWidths[i + 1] ?? 0
  const v = (a + (b - a) * (t - i)) * (h / outline.h)
  return v > 0 ? v : null
}
