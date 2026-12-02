"use client"

/**
 * The sky of the planisphere: a small catalogue of the bright stars a southern observer names, the
 * asterism figures, the Milky Way and the Magellanic Clouds, plus the astronomy that sets the disc
 * (sidereal time) and the Moon (phase and position). Positions are J2000, good to a fraction of a
 * degree, which is what a printed star wheel is.
 */

const RAD = Math.PI / 180

/** [key, right ascension in hours, declination in degrees, visual magnitude, printed name?] */
export type Star = readonly [string, number, number, number, string?]

export const STARS: readonly Star[] = [
  // Crux and the Pointers
  ["acrux", 12.443, -63.1, 0.77],
  ["mimosa", 12.795, -59.69, 1.25],
  ["gacrux", 12.519, -57.11, 1.63],
  ["imai", 12.252, -58.75, 2.79],
  ["epsCru", 12.356, -60.4, 3.59],
  ["rigil", 14.66, -60.83, -0.27, "α Cen"],
  ["hadar", 14.064, -60.37, 0.61, "β Cen"],
  ["menkent", 14.111, -36.37, 2.06],
  ["gamCen", 12.692, -48.96, 2.17],
  ["epsCen", 13.665, -53.47, 2.3],
  ["etaCen", 14.592, -42.16, 2.33],
  ["zetCen", 13.926, -47.29, 2.55],
  ["delCen", 12.139, -50.72, 2.6],
  ["alpMus", 12.62, -69.14, 2.69],
  ["alpLup", 14.699, -47.39, 2.3],
  // Triangulum Australe, Ara, Pavo
  ["atria", 16.811, -69.03, 1.91],
  ["betTrA", 15.919, -63.43, 2.85],
  ["gamTrA", 15.315, -68.68, 2.89],
  ["betAra", 17.422, -55.53, 2.85],
  ["alpAra", 17.531, -49.88, 2.95],
  ["peacock", 20.427, -56.74, 1.94],
  // Scorpius
  ["acrab", 16.091, -19.81, 2.6],
  ["dschubba", 16.006, -22.62, 2.29],
  ["piSco", 15.981, -26.11, 2.89],
  ["sigSco", 16.353, -25.59, 2.89],
  ["antares", 16.49, -26.43, 1.06, "Antares"],
  ["tauSco", 16.598, -28.22, 2.82],
  ["epsSco", 16.836, -34.29, 2.29],
  ["muSco", 16.864, -38.05, 3.0],
  ["zetSco", 16.9, -42.36, 3.6],
  ["etaSco", 17.203, -43.24, 3.33],
  ["sargas", 17.622, -43.0, 1.86],
  ["iotSco", 17.793, -40.13, 3.0],
  ["kapSco", 17.708, -39.03, 2.39],
  ["shaula", 17.56, -37.1, 1.62],
  // Sagittarius, the Teapot
  ["gamSgr", 18.097, -30.42, 2.99],
  ["delSgr", 18.35, -29.83, 2.7],
  ["kaus", 18.403, -34.38, 1.85],
  ["lamSgr", 18.466, -25.42, 2.81],
  ["phiSgr", 18.761, -26.99, 3.17],
  ["nunki", 18.921, -26.3, 2.05],
  ["tauSgr", 19.116, -27.67, 3.32],
  ["zetSgr", 19.043, -29.88, 2.6],
  // Grus, Tucana, Phoenix, Hydrus, Eridanus, Piscis Austrinus
  ["alnair", 22.137, -46.96, 1.74],
  ["betGru", 22.711, -46.88, 2.1],
  ["gamGru", 21.899, -37.36, 3.0],
  ["alpTuc", 22.308, -60.26, 2.86],
  ["ankaa", 0.438, -42.31, 2.38],
  ["betHyi", 0.429, -77.25, 2.8],
  ["alpHyi", 1.98, -61.57, 2.86],
  ["gamHyi", 3.787, -74.24, 3.24],
  ["achernar", 1.629, -57.24, 0.46, "Achernar"],
  ["acamar", 2.971, -40.3, 2.9],
  ["fomalhaut", 22.961, -29.62, 1.16, "Fomalhaut"],
  ["diphda", 0.727, -17.99, 2.04],
  // Carina, Vela, Puppis, the False Cross
  ["canopus", 6.399, -52.7, -0.74, "Canopus"],
  ["miaplacidus", 9.22, -69.72, 1.67],
  ["avior", 8.375, -59.51, 1.86],
  ["aspidiske", 9.285, -59.28, 2.21],
  ["thetaCar", 10.716, -64.39, 2.76],
  ["upsCar", 9.785, -65.07, 2.97],
  ["regor", 8.159, -47.34, 1.83],
  ["delVel", 8.745, -54.71, 1.96],
  ["kapVel", 9.368, -55.01, 2.47],
  ["suhail", 9.133, -43.43, 2.21],
  ["muVel", 10.779, -49.42, 2.69],
  ["naos", 8.06, -40.0, 2.25],
  ["piPup", 7.286, -37.1, 2.7],
  ["rhoPup", 8.126, -24.3, 2.81],
  // Canis Major, Columba, Lepus
  ["sirius", 6.752, -16.72, -1.46, "Sirius"],
  ["mirzam", 6.378, -17.96, 1.98],
  ["adhara", 6.977, -28.97, 1.5],
  ["wezen", 7.14, -26.39, 1.83],
  ["aludra", 7.402, -29.3, 2.45],
  ["phact", 5.661, -34.07, 2.6],
  ["arneb", 5.546, -17.82, 2.58],
  // Orion, Taurus, the Pleiades
  ["betelgeuse", 5.919, 7.41, 0.5],
  ["bellatrix", 5.419, 6.35, 1.64],
  ["alnilam", 5.604, -1.2, 1.69],
  ["alnitak", 5.679, -1.94, 1.77],
  ["mintaka", 5.533, -0.3, 2.23],
  ["saiph", 5.796, -9.67, 2.06],
  ["rigel", 5.242, -8.2, 0.13, "Rigel"],
  ["aldebaran", 4.599, 16.51, 0.85, "Aldebaran"],
  ["alcyone", 3.791, 24.1, 2.87],
  ["atlas", 3.819, 24.05, 3.62],
  ["electra", 3.747, 24.11, 3.7],
  ["maia", 3.763, 24.37, 3.87],
  ["merope", 3.772, 23.95, 4.18],
  ["taygeta", 3.754, 24.47, 4.3],
  ["cursa", 5.131, -5.09, 2.79],
  // the northern stars a Karoo night still shows
  ["procyon", 7.655, 5.22, 0.34],
  ["pollux", 7.755, 28.03, 1.14],
  ["castor", 7.577, 31.89, 1.58],
  ["capella", 5.278, 46.0, 0.08],
  ["alphard", 9.46, -8.66, 1.98],
  ["regulus", 10.14, 11.97, 1.36],
  ["spica", 13.42, -11.16, 0.97, "Spica"],
  ["gienah", 12.263, -17.54, 2.59],
  ["kraz", 12.573, -23.4, 2.65],
  ["algorab", 12.498, -16.52, 2.95],
  ["epsCrv", 12.169, -22.62, 3.0],
  ["arcturus", 14.261, 19.18, -0.05],
  ["vega", 18.616, 38.78, 0.03],
  ["altair", 19.846, 8.87, 0.76],
  ["deneb", 20.69, 45.28, 1.25],
  ["enif", 21.736, 9.87, 2.38],
  ["markab", 23.079, 15.21, 2.48],
  ["scheat", 23.063, 28.08, 2.42],
  ["algenib", 0.221, 15.18, 2.83],
  ["alpheratz", 0.14, 29.09, 2.06],
  ["hamal", 2.12, 23.46, 2.0],
  ["menkar", 3.038, 4.09, 2.54],
]

export interface Figure {
  id: string
  /** Name printed when the figure joins. */
  name: string
  /** Pairs of star keys, or none for a single object (a finder ring instead). */
  lines: readonly (readonly [string, string])[]
  /** Members for proximity and the finder ring (defaults to the line ends). */
  stars?: readonly string[]
  /** Deep-sky patch instead of stars: [RA h, Dec °, radius °]. */
  patch?: readonly [number, number, number]
}

export const FIGURES: readonly Figure[] = [
  {
    id: "crux",
    name: "Crux, the Southern Cross",
    lines: [
      ["acrux", "gacrux"],
      ["mimosa", "imai"],
    ],
  },
  { id: "pointers", name: "The Pointers", lines: [["rigil", "hadar"]] },
  {
    id: "centaurus",
    name: "Centaurus",
    lines: [
      ["hadar", "epsCen"],
      ["epsCen", "gamCen"],
      ["gamCen", "delCen"],
      ["epsCen", "zetCen"],
      ["zetCen", "etaCen"],
      ["zetCen", "menkent"],
    ],
  },
  {
    id: "scorpius",
    name: "Scorpius",
    lines: [
      ["acrab", "dschubba"],
      ["dschubba", "piSco"],
      ["dschubba", "sigSco"],
      ["sigSco", "antares"],
      ["antares", "tauSco"],
      ["tauSco", "epsSco"],
      ["epsSco", "muSco"],
      ["muSco", "zetSco"],
      ["zetSco", "etaSco"],
      ["etaSco", "sargas"],
      ["sargas", "iotSco"],
      ["iotSco", "kapSco"],
      ["kapSco", "shaula"],
    ],
  },
  {
    id: "teapot",
    name: "Sagittarius, the Teapot",
    lines: [
      ["gamSgr", "delSgr"],
      ["delSgr", "kaus"],
      ["kaus", "gamSgr"],
      ["delSgr", "lamSgr"],
      ["lamSgr", "phiSgr"],
      ["phiSgr", "delSgr"],
      ["phiSgr", "nunki"],
      ["nunki", "tauSgr"],
      ["tauSgr", "zetSgr"],
      ["zetSgr", "phiSgr"],
      ["zetSgr", "kaus"],
    ],
  },
  {
    id: "orion",
    name: "Orion, the Pot",
    lines: [
      ["betelgeuse", "bellatrix"],
      ["betelgeuse", "alnitak"],
      ["bellatrix", "mintaka"],
      ["mintaka", "alnilam"],
      ["alnilam", "alnitak"],
      ["alnitak", "saiph"],
      ["mintaka", "rigel"],
    ],
  },
  {
    id: "cma",
    name: "Canis Major",
    lines: [
      ["sirius", "mirzam"],
      ["sirius", "wezen"],
      ["wezen", "adhara"],
      ["wezen", "aludra"],
    ],
  },
  {
    id: "falsecross",
    name: "The False Cross",
    lines: [
      ["avior", "kapVel"],
      ["delVel", "aspidiske"],
    ],
  },
  {
    id: "grus",
    name: "Grus",
    lines: [
      ["gamGru", "alnair"],
      ["alnair", "betGru"],
    ],
  },
  {
    id: "tra",
    name: "Triangulum Australe",
    lines: [
      ["atria", "betTrA"],
      ["betTrA", "gamTrA"],
      ["gamTrA", "atria"],
    ],
  },
  {
    id: "pleiades",
    name: "The Pleiades",
    lines: [],
    stars: ["alcyone", "atlas", "electra", "maia", "merope", "taygeta"],
  },
  { id: "canopus", name: "Canopus", lines: [], stars: ["canopus"] },
  { id: "achernar", name: "Achernar", lines: [], stars: ["achernar"] },
  { id: "fomalhaut", name: "Fomalhaut", lines: [], stars: ["fomalhaut"] },
  { id: "lmc", name: "Large Magellanic Cloud", lines: [], patch: [5.39, -69.75, 4.2] },
  { id: "smc", name: "Small Magellanic Cloud", lines: [], patch: [0.877, -72.8, 2.4] },
]

/** What the "up tonight" line may name, in order of interest for the Karoo. */
export const SIGHTS: readonly { id: string; name: string; at: readonly [number, number] }[] = [
  { id: "lmc", name: "Large Magellanic Cloud", at: [5.39, -69.75] },
  { id: "smc", name: "Small Magellanic Cloud", at: [0.877, -72.8] },
  { id: "crux", name: "the Southern Cross", at: [12.45, -60.0] },
  { id: "pointers", name: "the Pointers", at: [14.36, -60.6] },
  { id: "teapot", name: "the Teapot", at: [18.6, -28.5] },
  { id: "scorpius", name: "Scorpius", at: [16.8, -34] },
  { id: "achernar", name: "Achernar", at: [1.629, -57.24] },
  { id: "canopus", name: "Canopus", at: [6.399, -52.7] },
  { id: "fomalhaut", name: "Fomalhaut", at: [22.961, -29.62] },
  { id: "orion", name: "Orion", at: [5.6, -1.2] },
  { id: "sirius", name: "Sirius", at: [6.752, -16.72] },
  { id: "pleiades", name: "the Pleiades", at: [3.79, 24.1] },
]

export const starByKey = new Map(STARS.map((s) => [s[0], s]))

// ---------------------------------------------------------------- astronomy

const wrap360 = (a: number) => ((a % 360) + 360) % 360

/** Julian date of a JS timestamp (ms, UTC). */
export const julian = (ms: number) => ms / 86_400_000 + 2_440_587.5

/** Local sidereal time in degrees (0..360). */
export function siderealDeg(jd: number, longitude: number) {
  return wrap360((18.697374558 + 24.06570982441908 * (jd - 2_451_545)) * 15 + longitude)
}

/** Altitude in degrees of (RA h, Dec °) for an hour angle in degrees, at latitude `lat`. */
export function altitude(decDeg: number, haDeg: number, lat: number) {
  const s =
    Math.sin(lat * RAD) * Math.sin(decDeg * RAD) +
    Math.cos(lat * RAD) * Math.cos(decDeg * RAD) * Math.cos(haDeg * RAD)
  return Math.asin(Math.max(-1, Math.min(1, s))) / RAD
}

function eclipticToEquatorial(lonDeg: number, latDeg: number) {
  const e = 23.4393 * RAD
  const l = lonDeg * RAD
  const b = latDeg * RAD
  const ra = Math.atan2(Math.sin(l) * Math.cos(e) - Math.tan(b) * Math.sin(e), Math.cos(l))
  const dec = Math.asin(Math.sin(b) * Math.cos(e) + Math.cos(b) * Math.sin(e) * Math.sin(l))
  return { ra: wrap360(ra / RAD) / 15, dec: dec / RAD }
}

/** Sun and Moon for a Julian date (low precision: ~0.3° for the Moon, plenty for a card). */
export function sunMoon(jd: number) {
  const d = jd - 2_451_545
  const g = (357.528 + 0.9856003 * d) * RAD
  const sunLon = wrap360(280.46 + 0.9856474 * d + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g))
  const Lm = 218.316 + 13.176396 * d
  const Mm = (134.963 + 13.064993 * d) * RAD
  const F = (93.272 + 13.22935 * d) * RAD
  const D = (297.85 + 12.190749 * d) * RAD
  const moonLon = wrap360(
    Lm +
      6.289 * Math.sin(Mm) +
      1.274 * Math.sin(2 * D - Mm) +
      0.658 * Math.sin(2 * D) -
      0.186 * Math.sin(g),
  )
  const moonLat = 5.128 * Math.sin(F)
  /** 0 new, 180 full; under 180 the Moon is waxing. */
  const elongation = wrap360(moonLon - sunLon)
  return {
    sun: eclipticToEquatorial(sunLon, 0),
    moon: eclipticToEquatorial(moonLon, moonLat),
    elongation,
    illumination: (1 - Math.cos(elongation * RAD)) / 2,
  }
}

/** Points of the horizon for latitude `lat`: [hourAngle°, declination°] by azimuth. */
export function horizon(lat: number, step = 2) {
  const out: [number, number][] = []
  const sp = Math.sin(lat * RAD)
  const cp = Math.cos(lat * RAD)
  for (let A = 0; A <= 360; A += step) {
    const a = A * RAD
    const sd = cp * Math.cos(a)
    const dec = Math.asin(sd)
    const cd = Math.cos(dec)
    const ha = Math.atan2(-Math.sin(a) / cd, (-sp * sd) / (cp * cd))
    out.push([ha / RAD, dec / RAD])
  }
  return out
}

// ---------------------------------------------------------------- printed field

/** Small deterministic RNG. */
function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296
  }
}

function galacticToEquatorial(l: number, b: number) {
  const aG = 192.85948 * RAD
  const dG = 27.12825 * RAD
  const lN = 122.93192 * RAD
  const L = l * RAD
  const B = b * RAD
  const sd = Math.sin(B) * Math.sin(dG) + Math.cos(B) * Math.cos(dG) * Math.cos(lN - L)
  const ra =
    aG +
    Math.atan2(
      Math.cos(B) * Math.sin(lN - L),
      Math.sin(B) * Math.cos(dG) - Math.cos(B) * Math.sin(dG) * Math.cos(lN - L),
    )
  return { ra: wrap360(ra / RAD) / 15, dec: Math.asin(sd) / RAD }
}

const gauss = (r: () => number) =>
  Math.sqrt(-2 * Math.log(r() + 1e-9)) * Math.cos(2 * Math.PI * r())

/** Stipple of the Milky Way: [RA h, Dec °, weight 0..1]. Densest toward Sagittarius, dark at the Coalsack. */
export function milkyWay(count = 9000): [number, number, number][] {
  const r = rng(32_400)
  const out: [number, number, number][] = []
  let guard = 0
  while (out.length < count && guard++ < count * 6) {
    const l = r() * 360
    const fromCentre = Math.min(l, 360 - l)
    const core = Math.exp(-((fromCentre / 55) ** 2))
    const b = gauss(r) * (3.2 + 4.5 * core)
    if (r() > 0.32 + 0.68 * core) continue
    // the Great Rift: a dark lane splits the band from Cygnus to the centre
    if ((l < 40 || l > 330) && Math.abs(b - 1.2) < 1.3 && r() < 0.75) continue
    const { ra, dec } = galacticToEquatorial(l, b)
    if (dec > 62) continue
    // the Coalsack beside the Cross
    if (Math.hypot((ra - 12.85) * 15 * Math.cos(62.5 * RAD), dec + 62.5) < 3.2 && r() < 0.85)
      continue
    out.push([ra, dec, 0.35 + 0.65 * core * r()])
  }
  return out
}

/** A cloud of dots for a Magellanic Cloud. */
export function cloud(
  ra: number,
  dec: number,
  sx: number,
  sy: number,
  n: number,
  seed: number,
): [number, number][] {
  const r = rng(seed)
  const out: [number, number][] = []
  for (let i = 0; i < n; i++) {
    const dx = gauss(r) * sx
    const dy = gauss(r) * sy
    out.push([ra + dx / 15 / Math.cos(dec * RAD), dec + dy])
  }
  return out
}

/** Faint background stars, seeded: [RA h, Dec °, mag]. */
export function faintStars(n = 380): [number, number, number][] {
  const r = rng(9_114)
  const out: [number, number, number][] = []
  const top = Math.sin(62 * RAD)
  for (let i = 0; i < n; i++) {
    const dec = Math.asin(-1 + r() * (top + 1)) / RAD
    out.push([r() * 24, dec, 3.4 + Math.sqrt(r()) * 1.9])
  }
  return out
}
