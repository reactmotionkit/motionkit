"use client"

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type Ref,
} from "react"

import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion"
import { colorToHex } from "@/lib/fx-color"
import {
  cappedDpr,
  createSmoothedPointer,
  useActive,
  useEffectPointer,
  useFrame,
} from "@/lib/fx-runtime"
import { useLazyGraphics } from "@/lib/section-runtime"
import { cn } from "@/lib/utils"

import {
  FIGURES,
  SIGHTS,
  STARS,
  altitude,
  cloud,
  faintStars,
  horizon,
  julian,
  milkyWay,
  siderealDeg,
  starByKey,
  sunMoon,
} from "@/components/sections/planisphere-sky"

/**
 * Planisphere: book a night at an observatory on the star wheel itself. A printed star disc turns
 * on a brass rivet under a card sleeve with an oval window cut to the horizon of the station's
 * latitude. The disc IS the date picker: the date on its rim meets the session hour printed on the
 * sleeve, and the window shows the sky you are booking, with the Moon at its true phase. The form
 * is printed on the sleeve, where no star reaches it. The finger joins the stars it points at; the
 * thumb notch turns the disc with the friction and coast of card on card.
 */

export type PlanisphereVariant = "sleeve" | "day-print" | "slot"

export interface PlanisphereSession {
  id: string
  label: string
  /** Local clock time, e.g. "22:30". */
  time: string
}

export interface PlanisphereColors {
  /** Card of the sleeve (all form copy sits on it). */
  sleeve?: string
  /** Second warm ink: Moon-night marks, rim months. */
  ochre?: string
  /** Index arrow, chosen session hole, rubber stamp. */
  index?: string
  /** Night of the star disc. */
  night?: string
  /** Milky Way stipple and grid, printed as a tint of the night. */
  milky?: string
  /** Copy on the sleeve. */
  ink?: string
  /** Paper of the stars (the stars are paper, never light). */
  paper?: string
  /** Red pencil of the margin notes (keep AA on the sleeve). */
  pencil?: string
  /** Brass of the rivet. */
  brass?: string
}

export interface PlanisphereBooking {
  date: string
  session: string
  guests: number
  name: string
  email: string
  note: string
  price: number
}

export interface PlanisphereLabels {
  night?: string
  session?: string
  guests?: string
  name?: string
  email?: string
  note?: string
  notePlaceholder?: string
  upTonight?: string
  darkNight?: string
  moonNight?: string
  perGuest?: string
  /** Receives places left and capacity. */
  placesLeft?: (left: number, capacity: number) => string
  closed?: (weekday: string) => string
  fullMoon?: string
  soldOut?: string
  outOfRange?: string
  nameShort?: string
  emailBad?: string
  tooMany?: (left: number) => string
  stamp?: string
  pending?: string
  failed?: string
  reassurance?: string
  /** Success line: session label, guests, reference, temperature at midnight. */
  held?: (session: string, guests: number, reference: string, low: number) => string
  undo?: string
  prev?: string
  next?: string
  /** Printed on the sleeve round the window. */
  makersLine?: string
  /** Printed round the window, right of north. */
  makersLineRight?: string
}

/** Every text of the section. Missing keys fall back to `PLANISPHERE_DEFAULT_CONTENT`. */
export interface PlanisphereContent extends Required<PlanisphereLabels> {
  /** Station name, printed on the sleeve under the window. */
  brand: string
  /** One printed line under the brand. */
  brandLine: ReactNode
  title: ReactNode
  lede: ReactNode
  /** The observing sessions of a night. */
  sessions: PlanisphereSession[]
  /** Reference prefix, e.g. "KN". */
  referencePrefix: string
  /** Accessible name of the wheel after the night label. */
  turnWheel: string
  /** Small print on the step buttons. */
  earlier: string
  later: string
}

export interface PlanisphereProps {
  variant?: PlanisphereVariant
  /** Texts, labels and sessions; each key replaces the default copy. */
  content?: Partial<PlanisphereContent>
  /** Latitude in degrees (south negative). The window is cut for it. */
  latitude?: number
  /** Longitude in degrees east, for sidereal time. */
  longitude?: number
  /** Hours from UTC of the local clock. */
  utcOffset?: number
  /** First bookable day, ISO `YYYY-MM-DD` (defaults to the real today). */
  today?: string
  /** Night shown first, ISO. */
  defaultDate?: string
  /** How many nights ahead can be booked. */
  bookableDays?: number
  /** Weekdays the station is closed (0 Sunday). */
  closedWeekdays?: number[]
  /** Guests a night. */
  capacity?: number
  /** Places still free on a night (before this visitor's booking). */
  placesLeft?: (isoDate: string) => number
  /** Largest party. */
  maxGuests?: number
  defaultSession?: string
  /** Price per guest on a dark night and on a Moon night. */
  prices?: { dark: number; moon: number }
  /** Nights within this many days of full Moon are Moon nights; the full night itself is shut. */
  moonDays?: number
  /** Price formatter. */
  formatPrice?: (amount: number) => string
  /** Temperature at midnight by month (0 January). */
  midnightTemps?: number[]
  colors?: PlanisphereColors
  /**
   * Sends the booking. A string it resolves with is the reference (otherwise one is made from
   * `content.referencePrefix` and the date); a rejection shows the failure line.
   */
  onSubmit?: (booking: PlanisphereBooking) => Promise<unknown>
  className?: string
  ref?: Ref<HTMLElement>
}

export const DEFAULT_COLORS: Required<PlanisphereColors> = {
  sleeve: "oklch(0.93 0.035 85)",
  ochre: "oklch(0.74 0.13 70)",
  index: "oklch(0.60 0.19 32)",
  night: "oklch(0.27 0.08 268)",
  milky: "oklch(0.45 0.07 255)",
  ink: "oklch(0.22 0.03 268)",
  paper: "oklch(0.95 0.03 88)",
  pencil: "oklch(0.49 0.17 30)",
  brass: "oklch(0.72 0.11 80)",
}

const DEFAULT_SESSIONS: PlanisphereSession[] = [
  { id: "dusk", label: "Dusk", time: "20:30" },
  { id: "late", label: "Late", time: "22:30" },
]

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
const MONTHS_LONG = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
]

const DEFAULT_LABELS: Required<PlanisphereLabels> = {
  night: "Night",
  session: "Session",
  guests: "Seats at the eyepiece",
  name: "Name in the log",
  email: "Email",
  note: "A note",
  notePlaceholder: "A birthday, a long lens, a cold sleeper",
  upTonight: "up",
  darkNight: "Dark night",
  moonNight: "Moon night",
  perGuest: "a guest",
  placesLeft: (left, cap) => (left > 0 ? `${left} of ${cap} places left` : `No places left`),
  closed: (day) => `We sleep on ${day}s`,
  fullMoon: "Full Moon: the sky is too bright to book",
  soldOut: "Every place is taken that night",
  outOfRange: "We take bookings seventeen weeks ahead",
  nameShort: "Who should we write in the log?",
  emailBad: "We can't write to that address",
  tooMany: (left) => `Only ${left} ${left === 1 ? "place" : "places"} left that night`,
  stamp: "Hold",
  pending: "Inking…",
  failed: "The stamp didn't take. Try once more.",
  reassurance: "No card now. Clouded out, you choose another night.",
  held: (session, guests, ref, low) =>
    `Held. ${session} session, ${guests} ${guests === 1 ? "guest" : "guests"}, ref ${ref}. Bring a jacket: ${low} °C by midnight.`,
  undo: "Release the night",
  prev: "Previous night",
  next: "Next night",
  makersLine: "Sutherland · Face south, hold it overhead",
  makersLineRight: "For latitude 32° 24′ S · Klipnag",
}

export const PLANISPHERE_DEFAULT_CONTENT: PlanisphereContent = {
  ...DEFAULT_LABELS,
  brand: "Klipnag Sky Station",
  brandLine: "Star wheel for latitude 32° 24′ S",
  title: (
    <>
      Pick a night. <em>We&rsquo;ll hold the sky still.</em>
    </>
  ),
  lede: "Eight guests, two telescopes, no moon if we can help it. Turn the chart to your date and see what will be up.",
  sessions: DEFAULT_SESSIONS,
  referencePrefix: "KN",
  turnWheel: "turn the star wheel",
  earlier: "Earlier",
  later: "Later",
}

// ------------------------------------------------------------------ calendar

const DAY_MS = 86_400_000
const isoOf = (ms: number) => new Date(ms).toISOString().slice(0, 10)
const msOf = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number)
  return Date.UTC(y ?? 2026, (m ?? 1) - 1, d ?? 1)
}
const hoursOf = (time: string) => {
  const [h, m] = time.split(":").map(Number)
  return (h ?? 0) + (m ?? 0) / 60
}
/** Degrees the sky turns in one clock hour, and between the same hour of two days. */
const HOUR_DEG = 15.041069
const DAY_DEG = 0.985647

function defaultPlaces(iso: string) {
  let h = 2166136261
  for (const c of iso) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  const wd = new Date(msOf(iso)).getUTCDay()
  const busy = wd === 5 || wd === 6 ? 3 : 0
  return Math.max(0, 8 - (((h >>> 0) % 6) + busy))
}

const defaultFormat = (n: number) => `R ${n.toLocaleString("en-ZA").replace(/,/g, " ")}`

// ------------------------------------------------------------------ geometry

interface Geo {
  W: number
  H: number
  /** px per degree of declination */
  k: number
  cx: number
  cy: number
  /** Radius of the disc (edge), and of the printed star field. */
  Rd: number
  rimW: number
  stacked: boolean
  slot: boolean
  windowD: string
  maskD: string
  /** Where the thumb turns the disc: the rim slot and the notch. */
  gripD: string
  /** Printed ‹ › day arrows (top-left of a 40 px button). */
  arrows: { prev: readonly [number, number]; next: readonly [number, number] }
  textD: string
  /** Screen angle (clockwise from up) of the index for 21:30, the middle of the hour scale. */
  midHour: number
  windowBox: { x0: number; x1: number; y0: number; y1: number }
}

const RAD = Math.PI / 180
const polar = (cx: number, cy: number, r: number, psiDeg: number) =>
  [cx + r * Math.sin(psiDeg * RAD), cy - r * Math.cos(psiDeg * RAD)] as const

function buildGeo(W: number, viewportH: number, lat: number, variant: PlanisphereVariant): Geo {
  const stacked = W < 560 || variant === "slot"
  const slot = variant === "slot"
  const hz = horizon(lat)
  const colat = 90 - Math.abs(lat)
  if (slot) {
    // a horizontal slot across the window, north of the pole; the rivet shows below it on the sleeve
    const narrow = W < 560
    const slotH = narrow ? 128 : 168
    const k = narrow ? (W - 24) / 205 : Math.min(5.2, (W - 80) / 205)
    const band = (slotH / 2 + 86) / k // band centre, degrees above the pole
    const cx = W / 2
    const y0 = 24
    const y1 = y0 + slotH
    const cy = y0 + slotH / 2 + band * k
    // half width of the horizon (degrees) at a height uy above the pole
    const unit = hz.map(
      ([ha, dec]) => [(90 + dec) * Math.sin(ha * RAD), (90 + dec) * Math.cos(ha * RAD)] as const,
    )
    const hwAt = (uy: number) => {
      let w = Infinity
      for (let i = 1; i < unit.length; i++) {
        const [ax, ay] = unit[i - 1]!
        const [bx, by] = unit[i]!
        if ((ay - uy) * (by - uy) > 0 || ay === by) continue
        const x = ax + ((uy - ay) / (by - ay)) * (bx - ax)
        w = Math.min(w, Math.abs(x))
      }
      return w === Infinity ? 0 : w
    }
    const half = Math.min(
      Math.min(hwAt(band + slotH / 2 / k), hwAt(band - slotH / 2 / k)) * k - 4,
      W / 2 - 12,
    )
    const x0 = cx - half
    const x1 = cx + half
    // die-cut slot with rounded ends, as a polygon (it doubles as a CSS clip path)
    const rr = Math.min(22, slotH / 3)
    const pts: [number, number][] = []
    const corner = (ox: number, oy: number, from: number) => {
      for (let i = 0; i <= 6; i++) {
        const t = (from + (i / 6) * 90) * RAD
        pts.push([ox + rr * Math.cos(t), oy + rr * Math.sin(t)])
      }
    }
    corner(x1 - rr, y0 + rr, -90)
    corner(x1 - rr, y1 - rr, 0)
    corner(x0 + rr, y1 - rr, 90)
    corner(x0 + rr, y0 + rr, 180)
    const windowD = `M${pts.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join("L")}Z`
    const r = Math.hypot(half, cy - y0)
    return {
      W,
      H: Math.round(cy + (narrow ? 34 : 40)),
      k,
      cx,
      cy,
      Rd: r + 6,
      rimW: 0,
      stacked,
      slot,
      windowD,
      maskD: windowD,
      gripD: "",
      arrows: {
        prev: [cx - (narrow ? 150 : 190), y1 + 10],
        next: [cx + (narrow ? 110 : 150), y1 + 10],
      },
      textD: "",
      midHour: 180,
      windowBox: { x0, x1, y0, y1 },
    }
  }
  const rimW = stacked ? 26 : 34
  const top = stacked ? 40 : 46
  const pad = stacked ? 18 : 40
  const hMax = Math.max(660, Math.min(980, viewportH - 40))
  const reach = 90 + colat + 150 // window top (north horizon) to disc edge, in degrees
  const k = stacked ? (W - pad) / 228 : Math.min((W - pad) / 228, (hMax - top - rimW - 12) / reach)
  const Rd = 150 * k + rimW
  const H = Math.round(top + (90 + colat) * k + Rd + 12)
  const cx = W / 2
  const cy = H - 12 - Rd
  const pts = hz.map(([ha, dec]) => polar(cx, cy, (90 + dec) * k, ha))
  const windowD = `M${pts.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join("L")}Z`
  // rim slot: an annular sector round the bottom, and the thumb notch cut from the card's edge
  const r0 = Rd - rimW + 1
  const r1 = Rd - 2
  const span = stacked ? Math.min(44, Math.asin(Math.min(1, (W / 2 - 34) / Rd)) / RAD) : 44
  const a0 = 180 - span
  const a1 = 180 + span
  const [p0x, p0y] = polar(cx, cy, r1, a0)
  const [p1x, p1y] = polar(cx, cy, r1, a1)
  const [q1x, q1y] = polar(cx, cy, r0, a1)
  const [q0x, q0y] = polar(cx, cy, r0, a0)
  const slotD = `M${p0x},${p0y}A${r1},${r1} 0 0 1 ${p1x},${p1y}L${q1x},${q1y}A${r0},${r0} 0 0 0 ${q0x},${q0y}Z`
  const nw = stacked ? 52 : 64
  const nh = rimW * 0.55 + 12
  const notchD = `M${cx - nw},${H}A${nw},${nh} 0 0 1 ${cx + nw},${H}Z`
  // maker's line rides the window, offset outward from its centre
  const ocy = cy - colat * k
  const upper = horizon(lat, 2).filter((_, i, a) => {
    const A = (i / (a.length - 1)) * 360
    return A >= 292 || A <= 68
  })
  const ordered = [
    ...upper.filter((_, i) => i >= upper.length / 2),
    ...upper.filter((_, i) => i < upper.length / 2),
  ]
  const offset = stacked ? 12 : 16
  const textPts = ordered.map(([ha, dec]) => {
    const [x, y] = polar(cx, cy, (90 + dec) * k, ha)
    const dx = x - cx
    const dy = y - ocy
    const d = Math.hypot(dx, dy) || 1
    return [cx + dx * (1 + offset / d), ocy + dy * (1 + offset / d)] as const
  })
  textPts.sort((a, b) => a[0] - b[0])
  const textD = `M${textPts.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join("L")}`
  const xs = pts.map((p) => p[0])
  const ys = pts.map((p) => p[1])
  return {
    W,
    H,
    k,
    cx,
    cy,
    Rd,
    rimW,
    stacked,
    slot,
    windowD,
    maskD: `${windowD} ${slotD} ${notchD}`,
    gripD: `${slotD} ${notchD}`,
    arrows: (() => {
      const a = span + (stacked ? 3 : 6)
      const r = Rd - rimW / 2
      const dx = r * Math.sin(a * RAD)
      const y = cy + r * Math.cos(a * RAD) - (stacked ? 74 : 46)
      return {
        prev: [Math.max(8, cx - dx - 20), y] as const,
        next: [Math.min(W - 48, cx + dx - 20), y] as const,
      }
    })(),
    textD,
    midHour: 180,
    windowBox: {
      x0: Math.min(...xs),
      x1: Math.max(...xs),
      y0: Math.min(...ys),
      y1: Math.max(...ys),
    },
  }
}

// ------------------------------------------------------------------ the disc, printed once

interface Ink {
  disc: string
  star: string
  tint: string
  rim: string
  rimInk: string
  ochre: string
}

interface DiscSpec {
  geo: Geo
  ink: Ink
  dpr: number
  fonts: { mono: string; sans: string; display: string }
  /** Disc-frame angle of each day's tick: tick(i) = tick0 - i * DAY_DEG. */
  tick0: number
  todayMs: number
  bookable: number
  status: (i: number) => "open" | "closed" | "full" | "sold" | "out"
}

const MILKY = typeof window === "undefined" ? [] : milkyWay(9000)
const LMC = typeof window === "undefined" ? [] : cloud(5.39, -69.75, 3.0, 2.1, 900, 11)
const SMC = typeof window === "undefined" ? [] : cloud(0.877, -72.8, 1.4, 0.9, 380, 12)
const FAINT = typeof window === "undefined" ? [] : faintStars(380)

function paintDisc(canvas: HTMLCanvasElement, spec: DiscSpec) {
  const { geo, ink, dpr, fonts } = spec
  const { Rd, k, rimW } = geo
  const size = Math.ceil(Rd * 2 * dpr)
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext("2d")
  if (!ctx) return
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.translate(Rd, Rd)
  ctx.save()
  ctx.beginPath()
  ctx.arc(0, 0, Rd, 0, Math.PI * 2)
  ctx.clip()
  ctx.fillStyle = ink.disc
  ctx.fillRect(-Rd, -Rd, Rd * 2, Rd * 2)

  // disc frame: RA h at angle -15·RA (clockwise from up), radius (90 + dec)·k
  const field = geo.slot ? Rd : Rd - rimW
  const at = (ra: number, dec: number) => {
    const r = (90 + dec) * k
    const a = -ra * 15 * RAD
    return [r * Math.sin(a), -r * Math.cos(a), r] as const
  }
  const scale = Math.max(0.62, Math.min(1.5, k / 2.5))

  // Milky Way: a halftone stipple in the tint, registered 0.6 px off the stars
  ctx.fillStyle = ink.tint
  for (const [ra, dec, w] of MILKY) {
    const [x, y, r] = at(ra, dec)
    if (r > field - 2) continue
    ctx.globalAlpha = 0.28 + 0.6 * w
    const s = (0.55 + 0.75 * w) * scale
    ctx.fillRect(x + 0.6, y + 0.4, s, s)
  }
  for (const [list, a] of [
    [LMC, 0.85],
    [SMC, 0.8],
  ] as const) {
    for (const [ra, dec] of list) {
      const [x, y] = at(ra, dec)
      ctx.globalAlpha = a
      ctx.beginPath()
      ctx.arc(x + 0.6, y + 0.4, 0.75 * scale, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  ctx.globalAlpha = 1

  // grid: declination circles and hour spokes, hairline tint
  ctx.strokeStyle = ink.tint
  ctx.lineWidth = 0.7
  ctx.globalAlpha = 0.75
  for (const dec of [-60, -30, 0, 30]) {
    ctx.setLineDash(dec === 0 ? [] : [2, 4])
    ctx.beginPath()
    ctx.arc(0, 0, (90 + dec) * k, 0, Math.PI * 2)
    ctx.stroke()
  }
  ctx.setLineDash([1, 3])
  for (let h = 0; h < 24; h++) {
    const a = -h * 15 * RAD
    ctx.beginPath()
    ctx.moveTo(Math.sin(a) * 12 * k, -Math.cos(a) * 12 * k)
    ctx.lineTo(Math.sin(a) * (field - 4), -Math.cos(a) * (field - 4))
    ctx.stroke()
  }
  // ecliptic, dashed
  ctx.setLineDash([5, 4])
  ctx.beginPath()
  for (let l = 0; l <= 360; l += 3) {
    const e = 23.44 * RAD
    const L = l * RAD
    const ra = ((Math.atan2(Math.sin(L) * Math.cos(e), Math.cos(L)) / RAD + 360) % 360) / 15
    const dec = Math.asin(Math.sin(e) * Math.sin(L)) / RAD
    const [x, y] = at(ra, dec)
    if (l === 0) ctx.moveTo(x, y)
    else ctx.lineTo(x, y)
  }
  ctx.stroke()
  ctx.setLineDash([])
  ctx.globalAlpha = 1

  // stars: paper dots, a tint plate slightly out of register underneath
  const dot = (x: number, y: number, mag: number) => {
    const r = Math.max(0.55, (4.9 - mag) * 0.62) * scale
    ctx.fillStyle = ink.tint
    ctx.beginPath()
    ctx.arc(x + 0.7, y + 0.5, r + 0.3, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = ink.star
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
  }
  for (const [ra, dec, mag] of FAINT) {
    const [x, y, r] = at(ra, dec)
    if (r < field - 3) dot(x, y, mag)
  }
  for (const [, ra, dec, mag] of STARS) {
    const [x, y, r] = at(ra, dec)
    if (r < field - 3) dot(x, y, mag)
  }
  // printed names of the first-magnitude stars
  ctx.fillStyle = ink.star
  ctx.globalAlpha = 0.78
  ctx.font = `italic ${Math.round(Math.max(10, 11 * scale))}px ${fonts.display}`
  ctx.textBaseline = "middle"
  for (const [, ra, dec, mag, name] of STARS) {
    if (!name) continue
    const [x, y, r] = at(ra, dec)
    if (r > field - 30) continue
    ctx.fillText(name, x + (4.9 - mag) * 0.62 * scale + 4, y + 1)
  }
  ctx.globalAlpha = 1
  ctx.restore()

  if (geo.slot) return

  // rim: the date ring
  ctx.save()
  ctx.fillStyle = ink.rim
  ctx.beginPath()
  ctx.arc(0, 0, Rd, 0, Math.PI * 2)
  ctx.arc(0, 0, Rd - rimW, 0, Math.PI * 2, true)
  ctx.fill()
  ctx.strokeStyle = ink.rimInk
  ctx.lineWidth = 0.8
  ctx.beginPath()
  ctx.arc(0, 0, Rd - rimW + 0.5, 0, Math.PI * 2)
  ctx.stroke()
  // knurl on the edge: the grip
  ctx.globalAlpha = 0.55
  for (let a = 0; a < 360; a += 1.2) {
    const [x0, y0] = polar(0, 0, Rd - 0.5, a)
    const [x1, y1] = polar(0, 0, Rd - 4, a)
    ctx.beginPath()
    ctx.moveTo(x0, y0)
    ctx.lineTo(x1, y1)
    ctx.stroke()
  }
  ctx.globalAlpha = 1
  const startMs = spec.todayMs - 182 * DAY_MS
  const inner = Rd - rimW
  const numFont = `${Math.max(8, Math.round(rimW * 0.29))}px ${fonts.mono}`
  const monFont = `500 ${Math.max(8, Math.round(rimW * 0.27))}px ${fonts.sans}`
  for (let n = 0; n < 366; n++) {
    const ms = startMs + n * DAY_MS
    const i = Math.round((ms - spec.todayMs) / DAY_MS)
    const d = new Date(ms)
    const day = d.getUTCDate()
    const ang = spec.tick0 - i * DAY_DEG
    const len = day === 1 ? rimW * 0.5 : day % 5 === 0 ? rimW * 0.32 : rimW * 0.2
    const st = i >= 0 && i < spec.bookable ? spec.status(i) : "open"
    const [x0, y0] = polar(0, 0, inner + 1, ang)
    const [x1, y1] = polar(0, 0, inner + 1 + len, ang)
    ctx.strokeStyle = ink.rimInk
    ctx.lineWidth = day === 1 ? 1.4 : 0.9
    if (st === "closed") {
      // hollow tick
      ctx.save()
      ctx.translate((x0 + x1) / 2, (y0 + y1) / 2)
      ctx.rotate(ang * RAD)
      ctx.lineWidth = 0.8
      ctx.strokeRect(-1.3, -len / 2, 2.6, len)
      ctx.restore()
    } else if (st === "full") {
      ctx.save()
      ctx.translate(...polar(0, 0, inner + 1 + rimW * 0.18, ang))
      ctx.rotate(ang * RAD)
      ctx.strokeStyle = ink.ochre
      ctx.lineWidth = 0.8
      const w = DAY_DEG * RAD * inner * 0.9
      ctx.strokeRect(-w / 2, -rimW * 0.18, w, rimW * 0.36)
      for (let h = -3; h <= 3; h++) {
        ctx.beginPath()
        ctx.moveTo(-w / 2 + h * 2.2, rimW * 0.18)
        ctx.lineTo(-w / 2 + h * 2.2 + rimW * 0.36, -rimW * 0.18)
        ctx.stroke()
      }
      ctx.restore()
    } else {
      ctx.globalAlpha = st === "sold" ? 0.35 : 1
      ctx.beginPath()
      ctx.moveTo(x0, y0)
      ctx.lineTo(x1, y1)
      ctx.stroke()
      ctx.globalAlpha = 1
    }
    if (day % 5 === 0 && day < 31 && day !== 15) {
      ctx.save()
      ctx.translate(...polar(0, 0, inner + rimW * 0.66, ang))
      ctx.rotate((ang + 180) * RAD)
      ctx.fillStyle = ink.rimInk
      ctx.font = numFont
      ctx.textAlign = "center"
      ctx.textBaseline = "middle"
      ctx.fillText(String(day), 0, 0)
      ctx.restore()
    }
    if (day === 1 || day === 15) {
      if (day === 15) {
        // the month is named on its 15th
        ctx.save()
        ctx.translate(...polar(0, 0, inner + rimW * 0.66, ang))
        ctx.rotate((ang + 180) * RAD)
        ctx.fillStyle = ink.ochre
        ctx.font = monFont
        ctx.textAlign = "center"
        ctx.textBaseline = "middle"
        ctx.fillText((MONTHS[d.getUTCMonth()] ?? "").toUpperCase(), 0, 0)
        ctx.restore()
      }
    }
  }
  ctx.restore()
}

// ------------------------------------------------------------------ small parts

function MoonGlyph({
  elongation,
  size = 22,
  lit,
  dark,
}: {
  elongation: number
  size?: number
  lit: string
  dark: string
}) {
  // southern sky: a waxing Moon is lit on the left
  const R = size / 2 - 1
  const waxing = elongation < 180
  const c = Math.cos(elongation * RAD)
  const side = waxing ? -1 : 1
  const rx = Math.abs(R * c)
  // limb half on the lit side, terminator ellipse back
  const sweepLimb = side < 0 ? 0 : 1
  const termBulgesToLit = c > 0
  const sweepTerm = termBulgesToLit ? (side < 0 ? 1 : 0) : side < 0 ? 0 : 1
  const d = `M0,${-R} A${R},${R} 0 0 ${sweepLimb} 0,${R} A${rx.toFixed(2)},${R} 0 0 ${sweepTerm} 0,${-R}Z`
  return (
    <svg
      width={size}
      height={size}
      viewBox={`${-size / 2} ${-size / 2} ${size} ${size}`}
      aria-hidden="true"
    >
      <circle r={R} fill={dark} stroke={lit} strokeWidth="1" />
      <path d={d} fill={lit} />
    </svg>
  )
}

function SeatMark({ state, faint }: { state: "taken" | "free" | "yours"; faint?: boolean }) {
  // an eyepiece seen from above: the barrel ring and its lens
  return (
    <svg
      viewBox="-12 -12 24 24"
      width="24"
      height="24"
      aria-hidden="true"
      opacity={faint ? 0.45 : 1}
    >
      {state === "taken" ? (
        <>
          <circle r="9.5" fill="currentColor" />
          <circle r="3.4" fill="var(--ps-sleeve)" opacity=".5" />
        </>
      ) : state === "yours" ? (
        <>
          <circle r="9.5" fill="var(--ps-index)" />
          <circle r="3.6" fill="var(--ps-sleeve)" />
        </>
      ) : (
        <>
          <circle r="9" fill="none" stroke="currentColor" strokeWidth="1.2" />
          <circle r="3.6" fill="none" stroke="currentColor" strokeWidth="1" />
        </>
      )}
    </svg>
  )
}

export function StarMark({ state }: { state: "on" | "off" | "none" }) {
  return (
    <svg viewBox="-12 -12 24 24" width="24" height="24" aria-hidden="true">
      <path
        d="M0,-10 L2.6,-3.4 L9.6,-3.1 L4.2,1.4 L6,8.4 L0,4.4 L-6,8.4 L-4.2,1.4 L-9.6,-3.1 L-2.6,-3.4Z"
        fill={state === "on" ? "currentColor" : "none"}
        stroke="currentColor"
        strokeWidth={state === "none" ? 0.8 : 1.2}
        strokeDasharray={state === "none" ? "1.6 2" : undefined}
        strokeLinejoin="round"
      />
    </svg>
  )
}

// ------------------------------------------------------------------ component

export function Planisphere({
  variant = "sleeve",
  content,
  latitude = -32.4,
  longitude = 20.81,
  utcOffset = 2,
  today,
  defaultDate,
  bookableDays = 119,
  closedWeekdays = [0, 1],
  capacity = 8,
  placesLeft = defaultPlaces,
  maxGuests = 6,
  defaultSession,
  prices = { dark: 520, moon: 380 },
  moonDays = 2,
  formatPrice = defaultFormat,
  midnightTemps = [12, 12, 10, 6, 3, 0, -1, 0, 3, 6, 8, 11],
  colors: colorsIn,
  onSubmit,
  className,
  ref,
}: PlanisphereProps) {
  const L = { ...PLANISPHERE_DEFAULT_CONTENT, ...content }
  const { brand, brandLine, title, lede, referencePrefix } = L
  const sessions = content?.sessions ?? DEFAULT_SESSIONS
  const C = { ...DEFAULT_COLORS, ...colorsIn }
  const reduced = usePrefersReducedMotion()
  const uid = useId().replace(/:/g, "")
  const dayPrint = variant === "day-print"

  // the two print runs: sleeve ink on buff over an indigo chart, or the day print reversed
  const role = dayPrint
    ? {
        sleeve: C.night,
        sleeveInk: C.paper,
        disc: C.paper,
        star: C.night,
        tint: `color-mix(in oklab, ${C.milky} 30%, ${C.paper})`,
        pencil: `color-mix(in oklab, ${C.ochre} 70%, ${C.paper})`,
        stampInk: C.ochre,
        ticketInk: C.night,
      }
    : {
        sleeve: C.sleeve,
        sleeveInk: C.ink,
        disc: C.night,
        star: C.paper,
        tint: C.milky,
        pencil: C.pencil,
        stampInk: `color-mix(in oklab, ${C.index} 82%, ${C.ink})`,
        ticketInk: C.paper,
      }

  // ---------------------------------------------------------------- calendar state
  const [todayMs, setTodayMs] = useState(() => msOf(today ?? "2026-11-11"))
  useEffect(() => {
    if (today) return
    const now = new Date()
    setTodayMs(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()))
  }, [today])

  const sessionHours = useMemo(() => sessions.map((s) => hoursOf(s.time)), [sessions])
  const [sessionIx, setSessionIx] = useState(() => {
    const i = sessions.findIndex((s) => s.id === defaultSession)
    return i >= 0 ? i : sessions.length - 1
  })
  const sessionIxSafe = Math.min(sessionIx, sessions.length - 1)
  const session = sessions[sessionIxSafe] ?? DEFAULT_SESSIONS[1]!
  const sessionH = sessionHours[sessionIxSafe] ?? 22.5

  const initialDay = defaultDate ? Math.round((msOf(defaultDate) - todayMs) / DAY_MS) : 3
  const [day, setDay] = useState(() => Math.max(0, Math.min(bookableDays - 1, initialDay)))
  useEffect(() => {
    if (defaultDate)
      setDay(
        Math.max(0, Math.min(bookableDays - 1, Math.round((msOf(defaultDate) - todayMs) / DAY_MS))),
      )
  }, [defaultDate, todayMs, bookableDays])

  /** Sky at day i, hour h (local clock). */
  const skyAt = useCallback(
    (i: number, h: number) => {
      const jd = julian(todayMs + i * DAY_MS + (h - utcOffset) * 3_600_000)
      return { jd, lst: siderealDeg(jd, longitude), ...sunMoon(jd) }
    },
    [todayMs, utcOffset, longitude],
  )
  /** Disc rotation (deg) that sets day i under hour h; continuous in i and h. */
  const theta0 = useMemo(() => skyAt(0, 0).lst, [skyAt])
  const thetaOf = useCallback(
    (i: number, h: number) => theta0 + i * DAY_DEG + h * HOUR_DEG,
    [theta0],
  )

  const nightInfo = useCallback(
    (i: number) => {
      const ms = todayMs + i * DAY_MS
      const iso = isoOf(ms)
      const wd = new Date(ms).getUTCDay()
      const s = sunMoon(julian(ms + (21.5 - utcOffset) * 3_600_000))
      const fromFull = Math.abs(s.elongation - 180) / 12.19 // days
      const full = fromFull < 0.5
      const moon = !full && fromFull <= moonDays + 0.5
      const places = Math.max(0, Math.min(capacity, placesLeft(iso)))
      let status: "open" | "closed" | "full" | "sold" | "out" = "open"
      if (i < 0 || i >= bookableDays) status = "out"
      else if (closedWeekdays.includes(wd)) status = "closed"
      else if (full) status = "full"
      else if (places === 0) status = "sold"
      return {
        ms,
        iso,
        wd,
        elongation: s.elongation,
        illumination: s.illumination,
        moon,
        full,
        places,
        status,
        price: moon ? prices.moon : prices.dark,
      }
    },
    [
      todayMs,
      utcOffset,
      moonDays,
      capacity,
      placesLeft,
      bookableDays,
      closedWeekdays,
      prices.moon,
      prices.dark,
    ],
  )

  // ---------------------------------------------------------------- form state
  const [guests, setGuests] = useState(2)
  const [values, setValues] = useState({ name: "", email: "", note: "" })
  const [touched, setTouched] = useState({ name: false, email: false })
  const [tried, setTried] = useState(false)
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState(false)
  const [held, setHeld] = useState<null | {
    ref: string
    day: number
    session: string
    guests: number
    low: number
  }>(null)
  const [stampKey, setStampKey] = useState(0)

  const info = nightInfo(day)
  const heldHere = held && held.day === day ? held.guests : 0
  const left = Math.max(0, info.places - heldHere)
  const maxPick = Math.min(maxGuests, left)
  const errName = values.name.trim().length < 2 ? L.nameShort : ""
  const errEmail = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)*\.[a-z]{2,}$/i.test(values.email.trim())
    ? ""
    : L.emailBad
  const errGuests = info.status === "open" && guests > left ? L.tooMany(left) : ""
  const nightReason =
    info.status === "closed"
      ? L.closed(WEEKDAYS[info.wd] ?? "")
      : info.status === "full"
        ? L.fullMoon
        : info.status === "sold"
          ? L.soldOut
          : info.status === "out"
            ? L.outOfRange
            : ""
  const showName = (touched.name || tried) && errName
  const showEmail = (touched.email || tried) && errEmail

  const date = new Date(info.ms)
  const shortDate = `${(WEEKDAYS[info.wd] ?? "").slice(0, 3)} ${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]}`
  const longDate = `${WEEKDAYS[info.wd]} ${date.getUTCDate()} ${MONTHS_LONG[date.getUTCMonth()]} ${date.getUTCFullYear()}`

  // up tonight: what stands above 12° in the window at the session hour
  const upTonight = useMemo(() => {
    const sky = skyAt(day, sessionH)
    const alt = (ra: number, dec: number) => altitude(dec, sky.lst - ra * 15, latitude)
    const up = SIGHTS.filter((s) => alt(s.at[0], s.at[1]) > 12)
    const names = up.map((s) => s.name)
    const both =
      names.includes("Large Magellanic Cloud") && names.includes("Small Magellanic Cloud")
    const list = both
      ? ["both Magellanic Clouds", ...names.filter((n) => !n.includes("Magellanic"))]
      : names.map((n) => (n.includes("Magellanic") ? `the ${n}` : n))
    return { list: list.slice(0, 3), ids: up.map((s) => s.id) }
  }, [day, sessionH, skyAt, latitude])
  const upLine = `${shortDate} · ${session.time} · ${L.upTonight}: ${upTonight.list.join(", ")}`

  // clamp the party to what the night can take
  useEffect(() => {
    if (maxPick > 0 && guests > maxPick) setGuests(maxPick)
  }, [maxPick, guests])

  // ---------------------------------------------------------------- refs and geometry
  const rootRef = useRef<HTMLElement | null>(null)
  // The star disc is painted the first time the section nears the viewport; until then the chart
  // shows the flat night of the disc.
  const { ready: seen } = useLazyGraphics(rootRef)
  const chartRef = useRef<HTMLDivElement>(null)
  const discRef = useRef<HTMLCanvasElement>(null)
  const overlayRef = useRef<HTMLCanvasElement>(null)
  const spinRef = useRef<HTMLDivElement>(null)
  const nameRef = useRef<HTMLInputElement>(null)
  const emailRef = useRef<HTMLInputElement>(null)
  const submitRef = useRef<HTMLButtonElement>(null)
  const heldRef = useRef<HTMLParagraphElement>(null)
  const [geo, setGeo] = useState<Geo | null>(null)
  const geoRef = useRef<Geo | null>(null)
  geoRef.current = geo
  const [fontsReady, setFontsReady] = useState(0)
  const [focusSpin, setFocusSpin] = useState(false)
  const fontsRef = useRef({ mono: "monospace", sans: "sans-serif", display: "Georgia, serif" })

  useLayoutEffect(() => {
    const el = chartRef.current
    if (!el) return
    const measure = () => {
      const w = el.getBoundingClientRect().width
      if (w > 0) setGeo(buildGeo(w, window.innerHeight, latitude, variant))
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [latitude, variant])

  useEffect(() => {
    let alive = true
    void document.fonts?.ready.then(() => alive && setFontsReady((n) => n + 1))
    const onLoad = () => alive && setFontsReady((n) => n + 1)
    document.fonts?.addEventListener?.("loadingdone", onLoad)
    return () => {
      alive = false
      document.fonts?.removeEventListener?.("loadingdone", onLoad)
    }
  }, [])

  const ink: Ink = useMemo(
    () =>
      typeof document === "undefined"
        ? { disc: "#000", star: "#fff", tint: "#888", rim: "#000", rimInk: "#fff", ochre: "#c90" }
        : {
            disc: colorToHex(role.disc),
            star: colorToHex(role.star),
            tint: colorToHex(role.tint),
            rim: colorToHex(role.disc),
            rimInk: colorToHex(role.star),
            ochre: colorToHex(C.ochre),
          },

    [role.disc, role.star, role.tint, C.ochre],
  )

  // the tick of day 0 in the disc frame, so that day i sits under hour h when the disc is at thetaOf(i, h)
  const tick0 = 180 - theta0 - 21.5 * HOUR_DEG
  const hourAngle = useCallback((h: number) => 180 + (h - 21.5) * HOUR_DEG, [])

  useEffect(() => {
    const canvas = discRef.current
    if (!canvas || !geo || !seen) return
    const cs = getComputedStyle(canvas)
    const mono = cs.getPropertyValue("--ps-mono").trim() || "ui-monospace, monospace"
    const sans = cs.getPropertyValue("--ps-sans").trim() || "ui-sans-serif, sans-serif"
    const display = cs.getPropertyValue("--ps-display").trim() || "Georgia, serif"
    const dpr = Math.min(cappedDpr(2), 2400 / (geo.Rd * 2))
    fontsRef.current = { mono, sans, display }
    paintDisc(canvas, {
      geo,
      ink,
      dpr,
      fonts: { mono, sans, display },
      tick0,
      todayMs,
      bookable: bookableDays,
      status: (i) => nightInfo(i).status,
    })
  }, [geo, ink, tick0, todayMs, bookableDays, nightInfo, fontsReady, seen])

  // ---------------------------------------------------------------- physics of the wheel
  const target = thetaOf(day, sessionH)
  const phys = useRef({
    theta: target - 34,
    v: 0,
    mode: "spring",
    goal: target,
    grab: 0,
    lastA: 0,
    entered: false,
    dirty: true,
  })
  const dayRef = useRef(day)
  dayRef.current = day
  const sessionHRef = useRef(sessionH)
  sessionHRef.current = sessionH

  useEffect(() => {
    const p = phys.current
    if (p.mode === "drag" || p.mode === "coast") return
    p.goal = target
    if (reduced) {
      p.theta = target
      p.v = 0
      p.mode = "rest"
      p.dirty = true
    } else if (p.entered) p.mode = "spring"
  }, [target, reduced])

  const active = useActive(chartRef)
  useEffect(() => {
    if (active && !phys.current.entered) {
      phys.current.entered = true
      if (reduced) phys.current.theta = phys.current.goal
      phys.current.mode = reduced ? "rest" : "spring"
      phys.current.dirty = true
    }
  }, [active, reduced])

  const dayFromTheta = (theta: number) =>
    (theta - theta0 - sessionHRef.current * HOUR_DEG) / DAY_DEG

  const pointerRef = useEffectPointer(chartRef, {
    mobile: "ghost",
    path: (s) => {
      const g = geoRef.current
      if (!g) return [0.5, 0.4]
      const { x0, x1, y0, y1 } = g.windowBox
      const mx = (x0 + x1) / 2
      const my = (y0 + y1) / 2 + (g.slot ? 0 : (y1 - y0) * 0.05)
      return [
        (mx + (x1 - x0) * 0.3 * Math.sin(s * 0.42)) / g.W,
        (my + (y1 - y0) * 0.26 * Math.sin(s * 0.67 + 1.1)) / g.H,
      ]
    },
  })
  const smooth = useRef(createSmoothedPointer(7)).current
  const joins = useRef(new Map<string, number>())

  // overlay: joined figures and the Moon, redrawn when the wheel or the hand moves
  const drawOverlay = useCallback(
    (theta: number) => {
      const canvas = overlayRef.current
      const g = geoRef.current
      if (!canvas || !g) return
      const dpr = cappedDpr(2)
      const w = Math.round(g.W * dpr)
      const h = Math.round(g.H * dpr)
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w
        canvas.height = h
      }
      const ctx = canvas.getContext("2d")
      if (!ctx) return
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, g.W, g.H)
      const scr = (ra: number, dec: number) => polar(g.cx, g.cy, (90 + dec) * g.k, theta - ra * 15)
      const scale = Math.max(0.62, Math.min(1.5, g.k / 2.5))
      const display = fontsRef.current.display

      // Moon at its place and phase for the fractional day under the index
      const f = dayFromTheta(theta)
      const sky = skyAt(f, sessionHRef.current)
      const [mx, my] = scr(sky.moon.ra, sky.moon.dec)
      const [sx, sy] = scr(sky.sun.ra, sky.sun.dec)
      const R = 9 * scale
      const toSun = Math.atan2(sy - my, sx - mx)
      ctx.save()
      ctx.translate(mx, my)
      ctx.rotate(toSun)
      ctx.fillStyle = ink.disc
      ctx.strokeStyle = ink.star
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.arc(0, 0, R, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
      const c = Math.cos(sky.elongation * RAD)
      ctx.fillStyle = ink.star
      ctx.beginPath()
      ctx.arc(0, 0, R, -Math.PI / 2, Math.PI / 2, false)
      if (c >= 0) ctx.ellipse(0, 0, R * c, R, 0, Math.PI / 2, -Math.PI / 2, true)
      else ctx.ellipse(0, 0, -R * c, R, 0, Math.PI / 2, (3 * Math.PI) / 2, false)
      ctx.fill()
      ctx.restore()

      // figures: joined where the finger points, fading over 1.5 s
      for (const fig of FIGURES) {
        const o = joins.current.get(fig.id) ?? 0
        if (o < 0.01) continue
        const keys = fig.stars ?? [...new Set(fig.lines.flat())]
        const pts = new Map<string, readonly [number, number]>()
        for (const key of keys) {
          const s = starByKey.get(key)
          if (s) pts.set(key, scr(s[1], s[2]))
        }
        ctx.globalAlpha = o
        ctx.strokeStyle = ink.star
        ctx.lineWidth = 1
        for (const [a, b] of fig.lines) {
          const pa = pts.get(a)
          const pb = pts.get(b)
          if (!pa || !pb) continue
          const dx = pb[0] - pa[0]
          const dy = pb[1] - pa[1]
          const d = Math.hypot(dx, dy)
          const gap = 5 * scale
          if (d < gap * 2.4) continue
          // the line is drawn as the hand passes: its length follows the opacity
          const t = Math.min(1, o * 1.25)
          ctx.beginPath()
          ctx.moveTo(pa[0] + (dx / d) * gap, pa[1] + (dy / d) * gap)
          ctx.lineTo(
            pa[0] + (dx / d) * (gap + (d - 2 * gap) * t),
            pa[1] + (dy / d) * (gap + (d - 2 * gap) * t),
          )
          ctx.stroke()
        }
        let cx = 0
        let cy = 0
        let maxY = -Infinity
        let n = 0
        for (const p of pts.values()) {
          cx += p[0]
          cy += p[1]
          maxY = Math.max(maxY, p[1])
          n++
        }
        let ringR = 0
        if (fig.patch) {
          const [pxp, pyp] = scr(fig.patch[0], fig.patch[1])
          cx = pxp
          cy = pyp
          n = 1
          ringR = fig.patch[2] * g.k
          maxY = cy + ringR
        } else if (n) {
          cx /= n
          cy /= n
          if (!fig.lines.length) {
            ringR = 9 * scale
            for (const p of pts.values())
              ringR = Math.max(ringR, Math.hypot(p[0] - cx, p[1] - cy) + 7 * scale)
            maxY = cy + ringR
          }
        }
        if (!n) continue
        if (ringR) {
          ctx.setLineDash([2, 3])
          ctx.beginPath()
          ctx.arc(cx, cy, ringR, 0, Math.PI * 2)
          ctx.stroke()
          ctx.setLineDash([])
        }
        const printed =
          !fig.lines.length && fig.stars?.length === 1 && starByKey.get(fig.stars[0] ?? "")?.[4]
        if (printed) continue
        const size = Math.round(Math.max(13, 15 * scale))
        ctx.font = `italic ${size}px ${display}`
        const tw = ctx.measureText(fig.name).width
        let ly = Math.min(maxY + size * 1.2, g.H - 8)
        // never print a name across the rivet: lift it above the figure instead
        if (Math.abs(ly - g.cy) < size + 6 && Math.abs(cx - g.cx) < tw / 2 + 14)
          ly = cy - (maxY - cy) - size * 0.9
        ctx.globalAlpha = o
        ctx.fillStyle = ink.disc
        ctx.fillRect(cx - tw / 2 - 5, ly - size * 0.75, tw + 10, size * 1.35)
        ctx.fillStyle = ink.star
        ctx.textAlign = "center"
        ctx.textBaseline = "middle"
        ctx.fillText(fig.name, cx, ly)
        ctx.globalAlpha = 1
      }
    },

    [ink, skyAt, theta0],
  )

  const reducedJoins = reduced
  useEffect(() => {
    if (!reducedJoins) return
    joins.current.clear()
    const want = new Set(upTonight.ids.map((id) => (id === "sirius" ? "cma" : id)))
    let count = 0
    for (const fig of FIGURES) {
      if (want.has(fig.id) && count < 3) {
        joins.current.set(fig.id, 0.9)
        count++
      }
    }
    phys.current.dirty = true
  }, [reducedJoins, upTonight.ids])

  const frame = useCallback(
    (_t: number, dt: number) => {
      const p = phys.current
      const g = geoRef.current
      if (!g) return
      const before = p.theta
      if (p.mode === "drag") {
        const k = 1 - Math.exp(-26 * dt)
        const next = p.theta + (p.grab - p.theta) * k
        const vNow = dt > 0 ? (next - p.theta) / dt : 0
        p.v += (vNow - p.v) * Math.min(1, 14 * dt)
        p.theta = next
      } else if (p.mode === "coast") {
        p.theta += p.v * dt
        const f = dayFromTheta(p.theta)
        const out = f < -0.4 || f > bookableDays - 0.6
        p.v *= Math.exp(-(out ? 14 : 4.2) * dt)
        if (Math.abs(p.v) < 2.5) {
          p.mode = "spring"
          const i = Math.max(0, Math.min(bookableDays - 1, Math.round(dayFromTheta(p.theta))))
          p.goal = thetaOf(i, sessionHRef.current)
          if (i !== dayRef.current) setDay(i)
        }
      } else if (p.mode === "spring") {
        const w = 8.5
        p.v += (w * w * (p.goal - p.theta) - 2 * w * p.v) * dt
        p.theta += p.v * dt
        if (Math.abs(p.goal - p.theta) < 0.004 && Math.abs(p.v) < 0.02) {
          p.theta = p.goal
          p.v = 0
          p.mode = "rest"
        }
      }
      if (p.mode === "drag" || p.mode === "coast") {
        const i = Math.max(0, Math.min(bookableDays - 1, Math.round(dayFromTheta(p.theta))))
        if (i !== dayRef.current) {
          dayRef.current = i
          setDay(i)
        }
      }
      // the finger: joins figures within reach, inside the window
      const ptr = pointerRef.current
      if (!reduced) {
        smooth.target.x = ptr.x
        smooth.target.y = ptr.y
        smooth.target.inside = ptr.inside ? 1 : 0
        smooth.step(dt)
        const x = smooth.value.x * g.W
        const y = smooth.value.y * g.H
        // inside the window = above the horizon at that point of the sky
        const dx = x - g.cx
        const dy = y - g.cy
        const r = Math.hypot(dx, dy) / g.k
        const dec = r - 90
        const ha = Math.atan2(dx, -dy) / RAD
        const inWindow =
          ptr.inside &&
          altitude(dec, ha, latitude) > -1 &&
          (!g.slot || (y > g.windowBox.y0 && y < g.windowBox.y1))
        const reach = 120
        let changed = false
        // only the figure nearest the finger joins: one constellation at a time, like tracing it
        let best = ""
        let bestD = Infinity
        for (const fig of FIGURES) {
          let near = Infinity
          if (inWindow) {
            if (fig.patch) {
              const [qx, qy] = polar(
                g.cx,
                g.cy,
                (90 + fig.patch[1]) * g.k,
                p.theta - fig.patch[0] * 15,
              )
              near = Math.max(0, Math.hypot(qx - x, qy - y) - fig.patch[2] * g.k)
            } else {
              for (const key of fig.stars ?? fig.lines.flat()) {
                const s = starByKey.get(key)
                if (!s) continue
                const [qx, qy] = polar(g.cx, g.cy, (90 + s[2]) * g.k, p.theta - s[1] * 15)
                near = Math.min(near, Math.hypot(qx - x, qy - y))
              }
            }
          }
          const d = near / (fig.lines.length ? 1 : 0.6)
          if (d < reach && d < bestD) {
            bestD = d
            best = fig.id
          }
        }
        for (const fig of FIGURES) {
          const want = fig.id === best ? 1 : 0
          const o = joins.current.get(fig.id) ?? 0
          const rate = want > o ? 1 / 0.45 : 1 / 1.5
          const next = want > o ? Math.min(want, o + rate * dt) : Math.max(want, o - rate * dt)
          if (next !== o) {
            joins.current.set(fig.id, next)
            changed = true
          }
        }
        if (changed) p.dirty = true
      }
      if (p.theta !== before) p.dirty = true
      if (p.dirty) {
        p.dirty = false
        const disc = discRef.current
        if (disc)
          disc.style.transform = `translate(${g.cx - g.Rd}px, ${g.cy - g.Rd}px) rotate(${p.theta}deg)`
        drawOverlay(p.theta)
      }
    },

    [bookableDays, thetaOf, drawOverlay, reduced, latitude],
  )
  useFrame(active, frame)

  // static frame (reduced motion, SSR hydration, off-screen geometry changes)
  useEffect(() => {
    const g = geo
    const disc = discRef.current
    if (!g || !disc) return
    const p = phys.current
    if (reduced || !active) {
      if (reduced) p.theta = p.goal
      disc.style.transform = `translate(${g.cx - g.Rd}px, ${g.cy - g.Rd}px) rotate(${p.theta}deg)`
      drawOverlay(p.theta)
    } else p.dirty = true
  }, [geo, reduced, active, drawOverlay, target, fontsReady, upTonight.ids])

  // ---------------------------------------------------------------- input on the wheel
  const angleAt = (e: ReactPointerEvent) => {
    const g = geoRef.current
    const el = chartRef.current
    if (!g || !el) return 0
    const r = el.getBoundingClientRect()
    return Math.atan2(e.clientX - r.left - g.cx, -(e.clientY - r.top - g.cy)) / RAD
  }
  const onGripDown = (e: ReactPointerEvent) => {
    if (e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const p = phys.current
    p.mode = "drag"
    p.grab = p.theta
    p.lastA = angleAt(e)
    p.v = 0
    spinRef.current?.focus({ preventScroll: true })
  }
  const onGripMove = (e: ReactPointerEvent) => {
    const p = phys.current
    if (p.mode !== "drag") return
    const a = angleAt(e)
    let d = a - p.lastA
    if (d > 180) d -= 360
    if (d < -180) d += 360
    p.lastA = a
    // beyond the bookable nights the card drags: half the travel
    const f = dayFromTheta(p.grab)
    const out = f < -0.4 || f > bookableDays - 0.6
    p.grab += out ? d * 0.4 : d
    if (reduced) {
      p.theta = p.grab
      p.dirty = true
    }
  }
  const onGripUp = () => {
    const p = phys.current
    if (p.mode !== "drag") return
    if (reduced) {
      const i = Math.max(0, Math.min(bookableDays - 1, Math.round(dayFromTheta(p.theta))))
      setDay(i)
      p.mode = "rest"
      p.theta = thetaOf(i, sessionHRef.current)
      p.goal = p.theta
      p.dirty = true
      return
    }
    p.mode = "coast"
    p.v = Math.max(-260, Math.min(260, p.v))
  }

  const step = (n: number) => {
    const p = phys.current
    if (p.mode === "drag" || p.mode === "coast") p.mode = "spring"
    setDay((d) => Math.max(0, Math.min(bookableDays - 1, d + n)))
  }
  const onSpinKey = (e: ReactKeyboardEvent) => {
    const map: Record<string, number> = {
      ArrowRight: 1,
      ArrowUp: 1,
      ArrowLeft: -1,
      ArrowDown: -1,
      PageUp: 7,
      PageDown: -7,
    }
    if (e.key in map) {
      e.preventDefault()
      step(map[e.key] ?? 0)
    } else if (e.key === "Home") {
      e.preventDefault()
      step(-day)
    } else if (e.key === "End") {
      e.preventDefault()
      step(bookableDays - 1 - day)
    }
  }

  // ---------------------------------------------------------------- submit
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setTried(true)
    setFailed(false)
    if (nightReason) {
      spinRef.current?.focus()
      return
    }
    if (errName) return nameRef.current?.focus()
    if (errEmail) return emailRef.current?.focus()
    if (errGuests) return
    setPending(true)
    const booking: PlanisphereBooking = {
      date: info.iso,
      session: session.id,
      guests,
      name: values.name.trim(),
      email: values.email.trim(),
      note: values.note.trim(),
      price: info.price * guests,
    }
    try {
      const sent = await (onSubmit
        ? onSubmit(booking)
        : new Promise<string>((r) => setTimeout(() => r(""), 450)))
      const ref =
        (typeof sent === "string" && sent) ||
        `${referencePrefix}-${String(date.getUTCMonth() + 1).padStart(2, "0")}${String(date.getUTCDate()).padStart(2, "0")}`
      setHeld({
        ref,
        day,
        session: session.label,
        guests,
        low: midnightTemps[date.getUTCMonth()] ?? 6,
      })
      setStampKey((n) => n + 1)
    } catch {
      setFailed(true)
    } finally {
      setPending(false)
    }
  }
  useEffect(() => {
    if (held) heldRef.current?.focus()
  }, [held])
  const undo = () => {
    setHeld(null)
    setTried(false)
    requestAnimationFrame(() => submitRef.current?.focus())
  }

  // ---------------------------------------------------------------- render
  const style = {
    "--ps-sleeve": role.sleeve,
    "--ps-ink": role.sleeveInk,
    "--ps-index": C.index,
    "--ps-ochre": C.ochre,
    "--ps-night": C.night,
    "--ps-disc": role.disc,
    "--ps-star": role.star,
    "--ps-pencil": role.pencil,
    "--ps-stamp": role.stampInk,
    "--ps-ticket-ink": role.ticketInk,
    "--ps-brass": C.brass,
    "--ps-rule": `color-mix(in oklab, ${role.sleeveInk} 55%, transparent)`,
    "--ps-soft": `color-mix(in oklab, ${role.sleeveInk} 84%, ${role.sleeve})`,
  } as CSSProperties

  const valueText = `${longDate}, ${session.label} ${session.time}. ${
    nightReason ||
    `${info.moon ? L.moonNight : L.darkNight}, ${formatPrice(info.price)} ${L.perGuest}, ${L.placesLeft(left, capacity)}`
  }`
  const total = info.price * guests
  const g = geo

  const hourMarks = useMemo(() => {
    if (!g || g.slot) return []
    const out: { h: number; a: number; label: string; major: boolean }[] = []
    for (let h = 19; h <= 24; h += 0.5)
      out.push({ h, a: hourAngle(h), label: String(h % 24).padStart(2, "0"), major: h % 1 === 0 })
    return out
  }, [g, hourAngle])

  const sessionPicker = (
    <fieldset className="ps-field ps-session">
      <legend className="ps-label">{L.session}</legend>
      <div className="ps-session-row">
        {sessions.map((s, i) => (
          <label key={s.id} className="ps-hole-opt" data-on={i === sessionIxSafe || undefined}>
            <input
              type="radio"
              name={`${uid}-session`}
              value={s.id}
              checked={i === sessionIxSafe}
              onChange={() => {
                const p = phys.current
                if (p.mode === "drag" || p.mode === "coast") p.mode = "spring"
                setSessionIx(i)
              }}
              className="ps-sr"
            />
            <span className="ps-hole" aria-hidden="true" />
            <span className="ps-hole-name">{s.label}</span>
            <span className="ps-mono">{s.time}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )

  return (
    <section
      ref={(el) => {
        rootRef.current = el
        if (typeof ref === "function") ref(el)
        else if (ref) ref.current = el
      }}
      className={cn("ps", `ps--${variant}`, geo?.stacked && !geo.slot && "ps--narrow", className)}
      style={style}
      aria-labelledby={`${uid}-title`}
    >
      <style>{CSS}</style>
      <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true">
        <filter id={`${uid}-tooth`} x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7" />
          <feColorMatrix values="0 0 0 0 0.3  0 0 0 0 0.22  0 0 0 0 0.1  0 0 0 -0.7 0.36" />
        </filter>
        <filter id={`${uid}-ink`} x="-10%" y="-20%" width="120%" height="140%">
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.85"
            numOctaves="2"
            seed="3"
            result="n"
          />
          <feColorMatrix
            in="n"
            type="matrix"
            values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -2.4 1.9"
            result="m"
          />
          <feComposite in="SourceGraphic" in2="m" operator="in" result="speck" />
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.035"
            numOctaves="1"
            seed="9"
            result="w"
          />
          <feDisplacementMap in="speck" in2="w" scale="2.2" />
        </filter>
      </svg>

      <div className="ps-card">
        <div className="ps-chart" ref={chartRef} style={g ? { height: g.H } : undefined}>
          <canvas
            ref={discRef}
            className="ps-disc"
            data-painted={seen || undefined}
            aria-hidden="true"
            style={g ? { width: g.Rd * 2, height: g.Rd * 2 } : undefined}
          />
          <canvas ref={overlayRef} className="ps-overlay" aria-hidden="true" />
          {g && (
            <svg
              className="ps-sleeve"
              width={g.W}
              height={g.H}
              viewBox={`0 0 ${g.W} ${g.H}`}
              aria-hidden="true"
            >
              <defs>
                <mask
                  id={`${uid}-cut`}
                  maskUnits="userSpaceOnUse"
                  x={-30}
                  y={-30}
                  width={g.W + 60}
                  height={g.H + 60}
                >
                  <rect x={-30} y={-30} width={g.W + 60} height={g.H + 30} fill="#fff" />
                  <path d={g.maskD} fill="#000" />
                </mask>
                <filter id={`${uid}-lift`} x="-5%" y="-5%" width="110%" height="110%">
                  <feDropShadow
                    dx="0"
                    dy="2.5"
                    stdDeviation="2.6"
                    floodColor={C.night}
                    floodOpacity={dayPrint ? 0.5 : 0.55}
                  />
                </filter>
                <path id={`${uid}-maker`} d={g.textD} />
              </defs>
              <g filter={`url(#${uid}-lift)`}>
                <rect
                  x={-30}
                  y={-30}
                  width={g.W + 60}
                  height={g.H + 30}
                  fill="var(--ps-sleeve)"
                  mask={`url(#${uid}-cut)`}
                />
              </g>
              {/* keyline round the cut, printed a hair out of register */}
              <path
                d={g.windowD}
                fill="none"
                stroke="var(--ps-ink)"
                strokeOpacity="0.55"
                strokeWidth="0.8"
                transform={`translate(0.7 -0.5) translate(${g.cx} ${g.cy}) scale(${1 + 7 / Math.max(80, g.windowBox.x1 - g.windowBox.x0)}) translate(${-g.cx} ${-g.cy})`}
              />
              <path
                d={g.windowD}
                fill="none"
                stroke={focusSpin ? "var(--ps-index)" : "none"}
                strokeWidth="2.5"
              />
              {!g.slot && (
                <>
                  {!g.stacked && (
                    <>
                      <text className="ps-svg-maker">
                        <textPath href={`#${uid}-maker`} startOffset="46.5%" textAnchor="end">
                          {L.makersLine}
                        </textPath>
                      </text>
                      <text className="ps-svg-maker">
                        <textPath href={`#${uid}-maker`} startOffset="53.5%" textAnchor="start">
                          {L.makersLineRight}
                        </textPath>
                      </text>
                    </>
                  )}
                  {(() => {
                    const pts = horizon(latitude, 90)
                    const names = ["N", "E", "S", "W"]
                    return pts.slice(0, 4).map(([ha, dec], i) => {
                      const r = (90 + dec) * g.k
                      const [x, y] = polar(g.cx, g.cy, r + (i === 0 ? 28 : i === 2 ? 22 : 20), ha)
                      return (
                        <text
                          key={names[i]}
                          x={x}
                          y={y}
                          className="ps-svg-cardinal"
                          textAnchor="middle"
                          dominantBaseline="middle"
                        >
                          {names[i]}
                        </text>
                      )
                    })
                  })()}
                  {hourMarks.map((m) => {
                    const r = g.Rd - g.rimW - 2
                    const [x0, y0] = polar(g.cx, g.cy, r, m.a)
                    const [x1, y1] = polar(g.cx, g.cy, r - (m.major ? 9 : 5), m.a)
                    const [tx, ty] = polar(g.cx, g.cy, r - 19, m.a)
                    return (
                      <g key={m.h}>
                        <line
                          x1={x0}
                          y1={y0}
                          x2={x1}
                          y2={y1}
                          stroke="var(--ps-ink)"
                          strokeWidth={m.major ? 1.1 : 0.8}
                        />
                        {m.major && (
                          <text
                            x={tx}
                            y={ty}
                            className="ps-svg-hour"
                            textAnchor="middle"
                            dominantBaseline="middle"
                          >
                            {m.label}
                          </text>
                        )}
                      </g>
                    )
                  })}
                  {sessions.map((s, i) => {
                    const a = hourAngle(sessionHours[i] ?? 22)
                    const r = g.Rd - g.rimW - (g.stacked ? 34 : 40)
                    const [x, y] = polar(g.cx, g.cy, r, a)
                    const [lx, ly] = polar(g.cx, g.cy, r - (g.stacked ? 14 : 17), a)
                    const on = i === sessionIxSafe
                    return (
                      <g key={s.id} className="ps-svg-hole" onClick={() => setSessionIx(i)}>
                        <circle
                          cx={x}
                          cy={y}
                          r={g.stacked ? 4.2 : 5}
                          fill={on ? "var(--ps-index)" : "var(--ps-disc)"}
                          stroke="var(--ps-ink)"
                          strokeWidth="0.9"
                        />
                        <text
                          x={lx}
                          y={ly}
                          className="ps-svg-sess"
                          textAnchor="middle"
                          dominantBaseline="middle"
                        >
                          {s.label}
                        </text>
                      </g>
                    )
                  })}
                  {(() => {
                    const a = hourAngle(sessionH)
                    const r = g.Rd - g.rimW - 1
                    const [tx, ty] = polar(g.cx, g.cy, r + 3, a)
                    const [bx0, by0] = polar(g.cx, g.cy, r - 12, a - 1.6)
                    const [bx1, by1] = polar(g.cx, g.cy, r - 12, a + 1.6)
                    return (
                      <path
                        className="ps-svg-index"
                        d={`M${tx},${ty}L${bx0},${by0}L${bx1},${by1}Z`}
                        fill="var(--ps-index)"
                      />
                    )
                  })()}
                </>
              )}
              {g.slot && (
                <path d={`M${g.cx},${g.windowBox.y0 - 3}l-6,-11h12z`} fill="var(--ps-index)" />
              )}
            </svg>
          )}
          {g && <span className="ps-rivet" style={{ left: g.cx, top: g.cy }} aria-hidden="true" />}

          {/* the window is the date picker */}
          {g && (
            <div
              ref={spinRef}
              className="ps-spin"
              role="spinbutton"
              tabIndex={0}
              aria-label={`${L.night}: ${L.turnWheel}`}
              aria-valuemin={0}
              aria-valuemax={bookableDays - 1}
              aria-valuenow={day}
              aria-valuetext={valueText}
              aria-describedby={`${uid}-up`}
              onKeyDown={onSpinKey}
              onFocus={(e) => setFocusSpin(e.currentTarget.matches(":focus-visible"))}
              onBlur={() => setFocusSpin(false)}
              style={{
                left: g.windowBox.x0,
                top: g.windowBox.y0,
                width: g.windowBox.x1 - g.windowBox.x0,
                height: g.windowBox.y1 - g.windowBox.y0,
                clipPath: `path("${g.windowD.replace(/-?\d+(\.\d+)?,-?\d+(\.\d+)?/g, (m) => {
                  const [x, y] = m.split(",").map(Number)
                  return `${((x ?? 0) - g.windowBox.x0).toFixed(1)},${((y ?? 0) - g.windowBox.y0).toFixed(1)}`
                })}")`,
              }}
              {...(g.slot
                ? {
                    onPointerDown: onGripDown,
                    onPointerMove: onGripMove,
                    onPointerUp: onGripUp,
                    onPointerCancel: onGripUp,
                  }
                : {})}
            />
          )}
          {g && !g.slot && (
            <svg className="ps-hit" width={g.W} height={g.H} aria-hidden="true">
              <path
                d={g.gripD}
                className="ps-grip"
                onPointerDown={onGripDown}
                onPointerMove={onGripMove}
                onPointerUp={onGripUp}
                onPointerCancel={onGripUp}
              />
            </svg>
          )}
          {g && (
            <>
              <button
                type="button"
                className="ps-step ps-step--prev"
                aria-label={L.prev}
                onClick={() => step(-1)}
                style={{ left: g.arrows.prev[0], top: g.arrows.prev[1] }}
              >
                <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                  <circle
                    cx="12"
                    cy="12"
                    r="11"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1"
                  />
                  <path
                    d="M15 6l-6 6 6 6"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                <small aria-hidden="true">{L.earlier}</small>
              </button>
              <button
                type="button"
                className="ps-step ps-step--next"
                aria-label={L.next}
                onClick={() => step(1)}
                style={{ left: g.arrows.next[0], top: g.arrows.next[1] }}
              >
                <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                  <circle
                    cx="12"
                    cy="12"
                    r="11"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1"
                  />
                  <path
                    d="M9 6l6 6-6 6"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                <small aria-hidden="true">{L.later}</small>
              </button>
            </>
          )}
          {g && !g.slot && (
            <div
              className="ps-imprint"
              style={{
                top: g.cy + Math.abs(latitude) * g.k + (g.stacked ? 34 : 46),
                width: Math.min(g.W - 40, (g.Rd - g.rimW) * 1.2),
              }}
            >
              <p className="ps-brand">{brand}</p>
              <p className="ps-brandline">{brandLine}</p>
            </div>
          )}
          {g && g.slot && (
            <div className="ps-slotdate" style={{ top: g.windowBox.y1 + 12 }} aria-hidden="true">
              <span className="ps-mono">{shortDate}</span> ·{" "}
              <span className="ps-mono">{session.time}</span>
            </div>
          )}
        </div>

        <div className="ps-form-col">
          <h2 id={`${uid}-title`} className="ps-title">
            {title}
          </h2>
          <p className="ps-lede">{lede}</p>

          <div className="ps-night">
            <MoonGlyph elongation={info.elongation} lit={role.sleeveInk} dark={role.sleeve} />
            <span className="ps-date" aria-hidden="true">
              {shortDate}
            </span>
            <span className="ps-daybtns">
              <button
                type="button"
                className="ps-daybtn"
                aria-label={L.prev}
                onClick={() => step(-1)}
              >
                <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">
                  <circle
                    cx="12"
                    cy="12"
                    r="11"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1"
                  />
                  <path
                    d="M14 7l-5 5 5 5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.4"
                    strokeLinecap="round"
                  />
                </svg>
              </button>
              <button
                type="button"
                className="ps-daybtn"
                aria-label={L.next}
                onClick={() => step(1)}
              >
                <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">
                  <circle
                    cx="12"
                    cy="12"
                    r="11"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1"
                  />
                  <path
                    d="M10 7l5 5-5 5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.4"
                    strokeLinecap="round"
                  />
                </svg>
              </button>
            </span>
            <span
              className="ps-mono ps-night-kind"
              aria-hidden="true"
              data-moon={info.moon || undefined}
            >
              {nightReason
                ? ""
                : `${info.moon ? L.moonNight : L.darkNight} · ${formatPrice(info.price)}`}
            </span>
            <span className="ps-places" aria-hidden="true">
              {nightReason ? (
                <em className="ps-reason">{nightReason}</em>
              ) : (
                L.placesLeft(left, capacity)
              )}
            </span>
          </div>
          <p id={`${uid}-up`} className="ps-up ps-mono" aria-live="polite">
            {upLine}
          </p>

          {held ? (
            <div className="ps-held">
              <div key={stampKey} className="ps-impression" aria-hidden="true">
                <svg viewBox="0 0 320 112" filter={`url(#${uid}-ink)`}>
                  <ellipse
                    cx="160"
                    cy="56"
                    rx="154"
                    ry="50"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="3.4"
                  />
                  <ellipse
                    cx="160"
                    cy="56"
                    rx="144"
                    ry="41"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.4"
                  />
                  <text x="160" y="50" textAnchor="middle" className="ps-imp-big">
                    HELD · {date.getUTCDate()} {(MONTHS[date.getUTCMonth()] ?? "").toUpperCase()}{" "}
                    {date.getUTCFullYear()}
                  </text>
                  <text x="160" y="76" textAnchor="middle" className="ps-imp-small">
                    {held.session.toUpperCase()} · {held.guests}{" "}
                    {held.guests === 1 ? "GUEST" : "GUESTS"} · {held.ref}
                  </text>
                </svg>
              </div>
              <p ref={heldRef} tabIndex={-1} className="ps-held-line" role="status">
                {L.held(held.session, held.guests, held.ref, held.low)}
              </p>
              <button type="button" className="ps-undo" onClick={undo}>
                {L.undo}
              </button>
            </div>
          ) : (
            <form className="ps-form" onSubmit={submit} noValidate>
              <div className="ps-row">
                {sessionPicker}
                <fieldset className="ps-field ps-guests">
                  <legend className="ps-label">{L.guests}</legend>
                  <div
                    className="ps-seats"
                    role="radiogroup"
                    aria-label={`${L.guests}: ${L.placesLeft(left, capacity)}`}
                  >
                    {Array.from({ length: capacity }, (_, i) => {
                      const taken = capacity - left
                      if (i < taken || info.status !== "open")
                        return (
                          <span key={i} className="ps-seat" data-taken aria-hidden="true">
                            <SeatMark state="taken" />
                          </span>
                        )
                      const n = i - taken + 1
                      if (n > maxGuests)
                        return (
                          <span key={i} className="ps-seat" aria-hidden="true">
                            <SeatMark state="free" faint />
                          </span>
                        )
                      return (
                        <label key={i} className="ps-seat" data-can>
                          <input
                            type="radio"
                            className="ps-sr"
                            name={`${uid}-guests`}
                            value={n}
                            checked={guests === n}
                            onChange={() => setGuests(n)}
                            aria-label={`${n} ${n === 1 ? "guest" : "guests"}`}
                          />
                          <SeatMark state={n <= guests ? "yours" : "free"} />
                        </label>
                      )
                    })}
                  </div>
                  <p className="ps-seatcap" aria-hidden="true">
                    {info.status === "open" ? (
                      <>
                        <b>{guests}</b> {guests === 1 ? "guest" : "guests"} ·{" "}
                        {L.placesLeft(left, capacity)}
                      </>
                    ) : (
                      "No seats that night"
                    )}
                  </p>
                  {errGuests && <p className="ps-note">{errGuests}</p>}
                </fieldset>
              </div>

              <div className="ps-row ps-row--log">
                <div className="ps-line">
                  <label htmlFor={`${uid}-name`} className="ps-inl">
                    {L.name}
                  </label>
                  <input
                    ref={nameRef}
                    id={`${uid}-name`}
                    name="name"
                    autoComplete="name"
                    value={values.name}
                    onChange={(e) => setValues((v) => ({ ...v, name: e.target.value }))}
                    onBlur={() => setTouched((t) => ({ ...t, name: true }))}
                    aria-invalid={showName ? true : undefined}
                    aria-describedby={showName ? `${uid}-name-err` : undefined}
                  />
                  {showName && (
                    <p id={`${uid}-name-err`} className="ps-note">
                      {errName}
                    </p>
                  )}
                </div>
                <div className="ps-line">
                  <label htmlFor={`${uid}-email`} className="ps-inl">
                    {L.email}
                  </label>
                  <input
                    ref={emailRef}
                    id={`${uid}-email`}
                    name="email"
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    value={values.email}
                    onChange={(e) => setValues((v) => ({ ...v, email: e.target.value }))}
                    onBlur={() => setTouched((t) => ({ ...t, email: true }))}
                    aria-invalid={showEmail ? true : undefined}
                    aria-describedby={showEmail ? `${uid}-email-err` : undefined}
                  />
                  {showEmail && (
                    <p id={`${uid}-email-err`} className="ps-note">
                      {errEmail}
                    </p>
                  )}
                </div>
              </div>
              <div className="ps-line ps-line--note">
                <label htmlFor={`${uid}-note`} className="ps-inl">
                  {L.note}
                </label>
                <input
                  id={`${uid}-note`}
                  name="note"
                  value={values.note}
                  placeholder={L.notePlaceholder}
                  onChange={(e) => setValues((v) => ({ ...v, note: e.target.value }))}
                />
              </div>

              <div className="ps-submit-row">
                <button
                  ref={submitRef}
                  type="submit"
                  className="ps-ticket"
                  aria-disabled={nightReason ? true : undefined}
                  aria-describedby={`${uid}-why ${uid}-total`}
                  disabled={pending}
                >
                  <span className="ps-ticket-main">
                    <span className="ps-ticket-big">
                      {pending ? L.pending : `${L.stamp} ${shortDate}`}
                    </span>
                    <span className="ps-ticket-small">
                      {session.label} {session.time} · {guests} {guests === 1 ? "guest" : "guests"}
                    </span>
                  </span>
                  <span className="ps-ticket-stub" aria-hidden="true">
                    {nightReason ? "—" : formatPrice(total)}
                  </span>
                </button>
                <div className="ps-submit-side">
                  {nightReason ? (
                    <p id={`${uid}-why`} className="ps-note ps-why">
                      {nightReason}
                    </p>
                  ) : (
                    <p id={`${uid}-total`} className="ps-mono ps-total">
                      {guests} × {formatPrice(info.price)} = {formatPrice(total)}
                    </p>
                  )}
                  {!nightReason && <span id={`${uid}-why`} hidden />}
                  {nightReason && <span id={`${uid}-total`} hidden />}
                  <p className="ps-reassure">{L.reassurance}</p>
                </div>
              </div>
              {failed && (
                <p className="ps-note" role="alert">
                  {L.failed}
                </p>
              )}
            </form>
          )}
        </div>
        <div className="ps-tooth" style={{ filter: `url(#${uid}-tooth)` }} aria-hidden="true" />
      </div>
    </section>
  )
}

// ------------------------------------------------------------------ styles

const CSS = `
.ps{--ps-display:"EB Garamond",Georgia,serif;--ps-sans:"Jost",ui-sans-serif,system-ui,sans-serif;
  --ps-mono:"IBM Plex Mono",ui-monospace,monospace;color:var(--ps-ink);font-family:var(--ps-sans);
  width:100%;padding:clamp(8px,1.4vw,20px);box-sizing:border-box}
.ps *,.ps *::before,.ps *::after{box-sizing:border-box}
.ps-card{position:relative;display:grid;grid-template-columns:minmax(0,7fr) minmax(0,5fr);border-radius:6px;overflow:hidden;
  box-shadow:0 1px 0 color-mix(in oklab,var(--ps-sleeve) 40%,transparent) inset,0 30px 60px -28px color-mix(in oklab,var(--ps-night) 80%,black),0 4px 14px -6px color-mix(in oklab,var(--ps-night) 70%,black)}
.ps-chart{position:relative;overflow:hidden;min-height:200px;isolation:isolate}
.ps-disc:not([data-painted]){background:var(--ps-disc);border-radius:50%}
.ps-disc{position:absolute;left:0;top:0;transform-origin:50% 50%;will-change:transform}
.ps-overlay{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
.ps-sleeve{position:absolute;left:0;top:0;pointer-events:none}
.ps-svg-hole{pointer-events:auto;cursor:pointer}
.ps-svg-maker{font-family:var(--ps-sans);font-size:10.5px;letter-spacing:.2em;text-transform:uppercase;fill:var(--ps-ink);opacity:.82}
.ps-svg-cardinal{font-family:var(--ps-display);font-size:17px;font-style:italic;fill:var(--ps-ink)}
.ps-svg-hour{font-family:var(--ps-mono);font-size:10.5px;fill:var(--ps-ink)}
.ps-svg-sess{font-family:var(--ps-sans);font-size:9.5px;letter-spacing:.16em;text-transform:uppercase;fill:var(--ps-ink)}
.ps-rivet{position:absolute;width:16px;height:16px;margin:-8px 0 0 -8px;border-radius:50%;pointer-events:none;
  background:radial-gradient(circle at 36% 32%,color-mix(in oklab,var(--ps-brass) 55%,white) 0 18%,var(--ps-brass) 45%,color-mix(in oklab,var(--ps-brass) 62%,black) 100%);
  box-shadow:0 0 0 1.5px color-mix(in oklab,var(--ps-brass) 55%,black),0 2px 3px color-mix(in oklab,var(--ps-night) 70%,black)}
.ps-rivet::after{content:"";position:absolute;inset:5px;border-radius:50%;box-shadow:inset 0 1px 1px color-mix(in oklab,var(--ps-brass) 50%,black)}
.ps-spin{position:absolute;outline:none;cursor:crosshair}
.ps--slot .ps-spin{cursor:grab;touch-action:pan-y}
.ps-hit{position:absolute;left:0;top:0;pointer-events:none;touch-action:pan-y}
.ps-grip{pointer-events:fill;fill:transparent;cursor:grab;touch-action:pan-y}
.ps-grip:active,.ps--slot .ps-spin:active{cursor:grabbing}
.ps-step{position:absolute;width:40px;height:44px;border:0;background:none;color:var(--ps-ink);padding:0;
  cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;border-radius:4px}
.ps-step small{font:500 8.5px/1 var(--ps-sans);letter-spacing:.16em;text-transform:uppercase}
.ps-step svg{transition:transform .2s}
.ps-step--prev:hover svg{transform:translateX(-2px)}
.ps-step--next:hover svg{transform:translateX(2px)}
.ps-step:hover{color:var(--ps-index)}
.ps-step:focus-visible{outline:2px solid var(--ps-index);outline-offset:-4px}
.ps-imprint{position:absolute;left:50%;transform:translateX(-50%);text-align:center;pointer-events:none}
.ps-brand{margin:0;font-family:var(--ps-display);font-size:clamp(22px,2.3vw,32px);line-height:1.05;letter-spacing:-.005em}
.ps-brandline{margin:6px 0 0;font-family:var(--ps-sans);font-size:11px;letter-spacing:.2em;text-transform:uppercase;color:var(--ps-soft)}
.ps-slotdate{position:absolute;left:50%;transform:translateX(-50%);font-size:14px;white-space:nowrap;line-height:40px}
.ps-form-col{position:relative;background:var(--ps-sleeve);padding:clamp(28px,3.2vw,52px) clamp(22px,3vw,52px) clamp(26px,2.6vw,40px) clamp(18px,1.6vw,28px);
  display:flex;flex-direction:column;gap:14px;min-width:0}
.ps-title{margin:0;font-family:var(--ps-display);font-weight:400;font-size:clamp(34px,3.5vw,52px);line-height:1.02;letter-spacing:-.015em;text-wrap:balance}
.ps-title em{font-style:italic;color:var(--ps-index)}
.ps--day-print .ps-title em{color:var(--ps-ochre)}
.ps-lede{margin:0;font-size:16px;line-height:1.5;max-width:40ch;color:var(--ps-soft)}
.ps-mono{font-family:var(--ps-mono);font-size:12.5px;letter-spacing:.02em}
.ps-night{display:grid;grid-template-columns:auto 1fr auto;align-items:center;gap:2px 12px;padding:14px 0 10px;border-top:1px solid var(--ps-rule);margin-top:6px}
.ps-night svg{grid-row:span 2}
.ps-date{font-family:var(--ps-mono);font-size:22px;letter-spacing:.01em}
.ps-night-kind{grid-column:2;justify-self:start}
.ps-night-kind[data-moon]{box-shadow:inset 0 -.45em 0 color-mix(in oklab,var(--ps-ochre) 45%,transparent)}
.ps-places{grid-column:1/-1;font-size:13px;color:var(--ps-soft);margin-top:4px}
.ps-reason,.ps-note{font-family:var(--ps-display);font-style:italic;color:var(--ps-pencil);font-size:16px}
.ps-up{margin:0;font-size:12px;line-height:1.5;color:var(--ps-soft);min-height:3em}
.ps-form{display:flex;flex-direction:column;gap:16px}
.ps-row{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:18px 26px}
.ps-field{border:0;margin:0;padding:0;min-width:0}
.ps-label{display:block;font-family:var(--ps-sans);font-size:10.5px;font-weight:500;letter-spacing:.18em;text-transform:uppercase;color:var(--ps-soft);padding:0;margin:0 0 6px}
.ps-count{letter-spacing:0;margin-left:4px;color:var(--ps-ink)}
.ps-session-row{display:flex;gap:16px}
.ps-hole-opt{display:grid;grid-template-columns:auto auto;align-items:center;gap:0 8px;cursor:pointer}
.ps-hole-opt .ps-mono{grid-column:2;font-size:12px;color:var(--ps-soft)}
.ps-hole{grid-row:span 2;width:13px;height:13px;border-radius:50%;background:var(--ps-disc);box-shadow:0 0 0 1px var(--ps-ink),inset 0 1.5px 1.5px color-mix(in oklab,black 50%,transparent);transition:background .2s}
.ps-hole-opt[data-on] .ps-hole{background:var(--ps-index)}
.ps-hole-name{font-family:var(--ps-display);font-size:19px;line-height:1}
.ps-hole-opt:has(:focus-visible){outline:2px solid var(--ps-index);outline-offset:4px;border-radius:3px}
.ps-seats{display:flex;gap:3px;margin-left:-2px;flex-wrap:wrap}
.ps-seat[data-can]::before{content:"";position:absolute;left:-1.5px;right:-1.5px;top:50%;height:44px;transform:translateY(-50%)}
.ps-seat{position:relative;display:grid;place-items:center;width:27px;height:27px;color:var(--ps-ink);border-radius:50%}
.ps-seat[data-taken]{opacity:.82}
.ps-seat[data-can]{cursor:pointer}
.ps-seat[data-can] svg{transition:transform .25s cubic-bezier(.3,1.6,.5,1)}
.ps-seat[data-can]:hover svg{transform:scale(1.12)}
.ps-seat:has(:focus-visible){outline:2px solid var(--ps-index);outline-offset:1px}
.ps-seatcap{margin:6px 0 0;font-family:var(--ps-display);font-style:italic;font-size:16px}
.ps-seatcap b{font-style:normal;font-family:var(--ps-mono);font-weight:600;font-size:14px}
.ps-stars{display:flex;gap:2px;margin-left:-3px}
.ps-star{display:grid;place-items:center;width:30px;height:30px;color:var(--ps-ink);cursor:default;opacity:.5;border-radius:3px}
.ps-star[data-can]{opacity:1;cursor:pointer}
.ps-star[data-can]:hover svg{transform:scale(1.12) rotate(-6deg)}
.ps-star svg{transition:transform .25s cubic-bezier(.3,1.6,.5,1)}
.ps-star:has(:focus-visible){outline:2px solid var(--ps-index)}
.ps-line{position:relative;min-width:0;display:flex;align-items:baseline;gap:10px;flex-wrap:wrap;
  background:radial-gradient(circle,var(--ps-ink) .9px,transparent 1.2px) 0 100%/5px 3px repeat-x;padding-bottom:3px}
.ps-line:focus-within{background-image:radial-gradient(circle,var(--ps-index) 1.1px,transparent 1.4px)}
.ps-inl{flex:none;font-family:var(--ps-display);font-style:italic;font-size:17px;color:var(--ps-ink);white-space:nowrap}
.ps-line input{display:block;flex:1;min-width:0;width:auto;border:0;background:transparent;color:var(--ps-ink);
  font-family:var(--ps-display);font-size:21px;line-height:1.2;padding:6px 0 2px;margin:0;border-radius:0;outline:none}
.ps-line input::placeholder{color:var(--ps-soft);opacity:.75}
.ps-line input[aria-invalid]{text-decoration:underline wavy var(--ps-pencil) 1px;text-underline-offset:5px}
.ps-line input::placeholder{font-style:italic}
.ps-line .ps-label{margin:0}
.ps-line .ps-note{position:absolute;right:0;bottom:-2px;margin:0;font-size:15px;line-height:1;transform:rotate(-1.2deg);transform-origin:right;white-space:nowrap}
.ps-row--log .ps-line .ps-note{position:absolute;left:0;top:100%;margin:5px 0 0;white-space:nowrap;transform:rotate(-.8deg);transform-origin:left}
.ps-row--log{margin-bottom:8px}
.ps-note{margin:4px 0 0}
.ps-submit-row{display:flex;align-items:center;gap:20px;margin-top:4px}
.ps-ticket{position:relative;flex:none;display:flex;align-items:stretch;min-height:66px;border:0;padding:0;cursor:pointer;
  background:var(--ps-stamp);color:var(--ps-ticket-ink);text-align:left;
  -webkit-mask:radial-gradient(circle 9px at 0 50%,#0000 98%,#000) left/51% 100% no-repeat,radial-gradient(circle 9px at 100% 50%,#0000 98%,#000) right/51% 100% no-repeat;
  mask:radial-gradient(circle 9px at 0 50%,#0000 98%,#000) left/51% 100% no-repeat,radial-gradient(circle 9px at 100% 50%,#0000 98%,#000) right/51% 100% no-repeat;
  box-shadow:inset 0 0 0 2px color-mix(in oklab,var(--ps-stamp) 70%,black);transition:transform .16s cubic-bezier(.3,1.5,.5,1),filter .16s}
.ps-ticket-main{display:flex;flex-direction:column;justify-content:center;gap:3px;padding:10px 18px 10px 24px}
.ps-ticket-big{font-family:var(--ps-display);font-size:23px;line-height:1}
.ps-ticket-small{font-family:var(--ps-mono);font-size:11.5px;letter-spacing:.06em}
.ps-ticket-stub{display:grid;place-items:center;padding:0 22px 0 16px;font-family:var(--ps-mono);font-weight:600;font-size:15px;
  background:linear-gradient(var(--ps-ticket-ink) 50%,transparent 0) left/1.2px 7px repeat-y}
.ps-ticket:hover{transform:translateY(-1px)}
.ps-ticket:active{transform:translateY(1.5px);filter:brightness(.94)}
.ps-ticket:focus-visible{outline:2px solid var(--ps-ink);outline-offset:4px}
.ps-ticket[aria-disabled]{background:transparent;color:var(--ps-ink);box-shadow:inset 0 0 0 1.5px var(--ps-ink);cursor:not-allowed;
  background-image:repeating-linear-gradient(-45deg,color-mix(in oklab,var(--ps-ink) 14%,transparent) 0 1px,transparent 1px 7px)}
.ps-ticket[aria-disabled] .ps-ticket-stub{background-image:linear-gradient(var(--ps-ink) 50%,transparent 0)}
.ps-daybtns{display:none;grid-column:3;grid-row:1/span 2;gap:6px}
.ps-daybtn{border:0;background:none;padding:9px;color:var(--ps-ink);cursor:pointer;border-radius:50%}
.ps-daybtn:focus-visible{outline:2px solid var(--ps-index)}
.ps--narrow .ps-daybtns{display:flex;align-items:center}
.ps--narrow .ps-step{display:none}

.ps-form{gap:24px}
.ps-form .ps-submit-row{padding-top:6px}
.ps-stamp{position:relative;flex:none;width:236px;height:74px;border:0;background:none;padding:0;color:var(--ps-stamp);cursor:pointer;
  display:grid;place-items:center;transform:rotate(-2deg);transition:transform .18s cubic-bezier(.3,1.5,.5,1)}
.ps-stamp svg{position:absolute;inset:0;width:100%;height:100%}
.ps-stamp span{position:relative;font-family:var(--ps-mono);font-size:13.5px;font-weight:600;letter-spacing:.16em;text-transform:uppercase}
.ps-stamp:hover{transform:rotate(-3deg) translateY(-1px)}
.ps-stamp:active{transform:rotate(-2deg) translateY(1.5px) scale(.97)}
.ps-stamp[aria-disabled]{opacity:.42;cursor:not-allowed}
.ps-stamp:focus-visible{outline:2px solid var(--ps-index);outline-offset:3px;border-radius:40px}
.ps-submit-side{display:flex;flex-direction:column;gap:4px;min-width:0}
.ps-total{margin:0;font-size:13px}
.ps-total b{font-weight:600;font-size:15px}
.ps-why{margin:0}
.ps-reassure{margin:0;font-size:13px;line-height:1.4;color:var(--ps-soft)}
.ps-held{display:flex;flex-direction:column;align-items:flex-start;gap:14px;padding-top:8px}
.ps-impression{width:min(100%,330px);color:var(--ps-stamp);transform:rotate(-2deg);animation:ps-stamp .42s cubic-bezier(.2,1.4,.4,1) both}
.ps-impression svg{display:block;width:100%;height:auto;overflow:visible}
.ps-imp-big{font-family:var(--ps-mono);font-weight:600;font-size:21px;letter-spacing:.12em;fill:currentColor}
.ps-imp-small{font-family:var(--ps-mono);font-size:12px;letter-spacing:.16em;fill:currentColor}
@keyframes ps-stamp{0%{opacity:0;transform:rotate(-2deg) scale(1.14)}55%{opacity:1;transform:rotate(-2deg) scale(.985)}100%{opacity:1;transform:rotate(-2deg) scale(1)}}
.ps-held-line{margin:0;font-family:var(--ps-display);font-size:21px;line-height:1.35;max-width:32ch;outline:none}
.ps-undo{border:0;background:none;padding:2px 0;font:500 12px/1.4 var(--ps-sans);letter-spacing:.18em;text-transform:uppercase;color:var(--ps-ink);
  border-bottom:1px solid currentColor;cursor:pointer}
.ps-undo:hover{color:var(--ps-index)}
.ps-undo:focus-visible{outline:2px solid var(--ps-index);outline-offset:3px}
.ps-sr{position:absolute;width:1px;height:1px;margin:-1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0;padding:0;opacity:0}
.ps-tooth{position:absolute;inset:0;pointer-events:none;mix-blend-mode:multiply;opacity:.45}
.ps--day-print .ps-tooth{opacity:.22}
.ps--slot .ps-card{grid-template-columns:minmax(0,1fr)}
.ps--slot .ps-card{background:var(--ps-sleeve)}
.ps--slot .ps-form-col{padding-top:8px;max-width:760px;width:100%;justify-self:center}
.ps--slot .ps-title{order:-2}
@media (max-width:860px){
  .ps-card{grid-template-columns:minmax(0,1fr)}
  .ps-form-col{padding:22px 20px 28px}
  .ps-row{grid-template-columns:minmax(0,1fr)}
  .ps-line input{font-size:19px}
  .ps-submit-row{flex-direction:column;align-items:flex-start;gap:12px}
}
@media (max-width:420px){
  .ps-title{font-size:32px}
  .ps-stamp{width:220px;height:70px}
  .ps-stamp span{font-size:12.5px}
}
@media (prefers-reduced-motion:reduce){
  .ps-impression{animation:ps-fade .3s both}
  .ps-stamp,.ps-star svg,.ps-hole{transition:none}
}
@keyframes ps-fade{from{opacity:0}to{opacity:1}}
`
