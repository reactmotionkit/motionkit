"use client"

import {
  type ComponentProps,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react"

import { useShouldAnimate } from "@/hooks/use-should-animate"
import { composeRefs } from "@/lib/compose-refs"
import { type MotionTokens, scaleSpring, springParams, type Temperament } from "@/lib/motion"
import { useMotionKit } from "@/lib/motion-kit"
import { cn } from "@/lib/utils"

/*
 * Tangram Word. Every letter is a bold geometric capital cut into seven flat pieces. Hover, focus or
 * a tap parts the pieces along their cuts and lifts them (charge); letter by letter they fly into
 * the canonical tangram square, each one turning (never past 180°) and reshaping into its role
 * (action); the fold spring's overshoot is drawn as a squash of the letter on its floor (settle).
 * Leaving, the squares fold back into the word the same way. A new word or `status` folds the old
 * word into its squares, shrinks the extra ones away (or grows the missing ones in) and unfolds the
 * squares as the new word: the new letters land on the old letters' square orientations, so the hand-
 * over in the squares is seamless. One rAF loop, only while moving.
 */

type Pt = [number, number]

/*
 * The 36 compositions: `char:width:square variant:pieces`, pieces in tangram role order (large,
 * large, medium, small, small, square, parallelogram), each a convex polygon in a 10-unit cap.
 * Designed as a geometric face (stroke 2, 45° chamfers), cut with 45° cuts; roles and the square's
 * orientation (one of its 8 symmetries) chosen to keep turning and reshaping small.
 */
const TABLE = `A:7:3:2 6.5 2 10 0 10 0 4.5|2 0 5 0 7 2 2 2|7 7 7 10 5 10 5 5|2 5 5 5 5 7 2 7|0 2 2 0 2 4|2 4 2 6.5 0 4.5 0 2|5 2 7 2 7 7 5 5
B:7:0:0 0 2 0 2 6 0 4|2 6 2 10 0 10 0 4|2 8 7 8 5 10 2 10|4 2 6 2 6 4 4 4|5 6 7 6 7 8 5 8|2 0 4 0 6 2 2 2|2 4 5 4 7 6 2 6
C:7:6:2 6 2 10 0 8 0 4|2 8 7 8 5 10 2 10|5 0 7 2 3 2|5 7 7 7 7 8 5 8|0 2 2 0 2 6 0 4|5 2 7 2 7 3 5 3|2 0 5 0 3 2 2 2
D:7:3:2 6 2 10 0 10 0 4|2 0 5 0 7 2 2 2|2 3.5 2 6 0 4 0 1.5|2 8 7 8 5 10 2 10|0 0 2 0 2 3.5 0 1.5|5 2 7 2 7 6 5 4|7 6 7 8 5 8 5 4
E:6:7:2 3.5 2 6 0 4 0 1.5|0 0 2 0 2 3.5 0 1.5|2 8 6 8 6 10 2 10|2 8.5 2 10 0 10 0 6.5|2 4 5 4 5 6 2 6|2 6 2 8.5 0 6.5 0 4|2 0 6 0 6 2 2 2
F:6:1:0 0 2 0 2 3.5 0 1.5|2 8.5 2 10 0 10 0 6.5|2 6 2 8.5 0 6.5 0 4|3 0 6 0 6 2 5 2|2 0 3 0 5 2 2 2|2 4 5 4 5 6 2 6|2 3.5 2 6 0 4 0 1.5
G:7:0:0 2 2 0 2 6 0 4|2 0 5 0 7 2 2 2|2 8 7 8 5 10 2 10|5 2 7 2 7 3 5 3|3.5 5 5 5 5 7 3.5 7|5 5 7 5 7 8 5 8|2 6 2 10 0 8 0 4
H:7:1:7 4 7 10 5 10 5 6|5 0 7 0 7 4 5 6|2 6 2 8.5 0 6.5 0 4|0 0 2 0 2 3.5 0 1.5|2 8.5 2 10 0 10 0 6.5|2 4 5 4 5 6 2 6|2 3.5 2 6 0 4 0 1.5
I:2:2:0 8 2 10 0 10|0 7 2 5 2 7.5 0 7.5|0 1.5 2 1.5 2 4 0 2|0 7.5 2 7.5 2 10 0 8|0 2 2 4 2 4.5 0 4.5|0 4.5 2 4.5 2 5 0 7|0 0 2 0 2 1.5 0 1.5
J:6:1:6 3.5 6 8 4 6 4 5.5|6 3.5 4 5.5 4 1.5|6 8 4 10 4 6|0 6 2 6 2 8.5 0 6.5|2 8.5 2 10 0 8 0 6.5|2 8 4 8 4 10 2 10|4 0 6 0 6 3.5 4 1.5
K:7:3:2 6 2 10 0 10 0 4|3 1 4 0 7 0 4.5 2.5|2 3.5 2 6 0 4 0 1.5|2 5 4.5 7.5 3 9 2 8|0 0 2 0 2 3.5 0 1.5|4.5 7.5 7 10 4 10 3 9|2 2 3 1 4.5 2.5 2 5
L:6:1:2 8 3 8 5 10 2 10|0 0 2 0 2 3.5 0 1.5|0 10 2 8 2 10|3 8 6 8 6 10 5 10|0 5.5 2 5.5 2 7 0 7|0 7 2 7 2 8 0 10|0 1.5 2 3.5 2 5.5 0 5.5
M:10:0:8 0 10 0 10 6 8 4|10 6 10 10 8 10 8 4|8 0 8 3 5 6 5 3|0 0 2 0 2 3.5 0 1.5|2 3.5 2 6 0 4 0 1.5|2 0 5 3 5 6 2 3|2 6 2 10 0 10 0 4
N:7:1:7 4 7 10 5 10 5 6|5 0 7 0 7 4 5 6|2 0 5 7 5 10 2 3|0 0 2 0 2 3.5 0 1.5|2 8.5 2 10 0 10 0 6.5|2 6 2 8.5 0 6.5 0 4|2 3.5 2 6 0 4 0 1.5
O:7:7:0 8 5 8 5 10 2 10|5 2 7 2 7 6.5 5 4.5|7 6.5 7 8 5 10 5 4.5|5 0 7 2 3 2|2 0 5 0 3 2 2 2|0 2 2 0 2 3.5 0 5.5|2 3.5 2 8 0 8 0 5.5
P:7:6:2 0 5 0 7 2 2 2|2 8.5 2 10 0 10 0 6.5|5 2 7 2 7 4 5 6|0 0 2 0 2 3.5 0 1.5|2 6 2 8.5 0 6.5 0 4|2 4 5 4 5 6 2 6|2 3.5 2 6 0 4 0 1.5
Q:9:5:5 4 7 6 7 8 5 6|3 6 5 6 9 10 7 10|0 2 2 0 2 3.5 0 5.5|5 2 7 2 7 6 5 4|0 8 5 8 7 10 2 10|2 0 5 0 7 2 2 2|2 3.5 2 8 0 8 0 5.5
R:7:5:0 0 2 0 2 6 0 4|2 6 2 10 0 10 0 4|2 0 5 0 7 2 2 2|6.25 7.25 7 8 7 10 5 10 4.5 9|3 6 5 6 6.25 7.25 4.5 9|2 4 5 4 5 6 2 6|5 2 7 2 7 4 5 6
S:7:5:2 4 5 4 7 6 2 6|2 0 3 0 5 2 0 2|0 2 2 2 2 6 0 4|3 0 7 0 7 2 5 2|3.5 8 5 8 5 10 1.5 10|5 6 7 6 7 8 5 10|0 8 3.5 8 1.5 10 0 10
T:7:6:0 0 2.5 0 4.5 2 0 2|2.5 9 2.5 5 4.5 7|2.5 2 4.5 2 4.5 3 2.5 5|4.5 3 4.5 7 2.5 5|6.5 0 7 0 7 2 4.5 2|4.5 7 4.5 10 2.5 10 2.5 9|2.5 0 6.5 0 4.5 2
U:7:6:2 5.5 2 10 0 8 0 3.5|5 0 7 0 7 3.5 5 5.5|7 7.5 7 8 5 10 5 5.5|7 3.5 7 7.5 5 5.5|2 1.5 2 5.5 0 3.5|2 8 5 8 5 10 2 10|0 0 2 0 2 1.5 0 3.5
V:7:5:6.33 2.67 4.5 10 3.5 10 3.5 5.5|1.8 7.2 0.67 2.67 3.5 5.5|4.5 0 7 0 6.33 2.67 6 3 4.2 1.2|2.8 1.2 3.5 4 3.5 5.5 1 3|6 3 3.5 5.5 3.5 4 4.2 1.2|0 0 2.5 0 2.8 1.2 1 3 0.67 2.67|3.5 5.5 3.5 10 2.5 10 1.8 7.2
W:10:0:8 0 10 0 10 6 8 4|10 6 10 10 8 10 8 4|2 10 2 7 5 4 5 7|0 0 2 0 2 3.5 0 1.5|2 3.5 2 6 0 4 0 1.5|8 10 5 7 5 4 8 7|2 6 2 10 0 10 0 4
X:7:1:3.5 2.22 4.5 0 7 0 4.75 5|2.25 5 3.5 7.78 2.5 10 0 10|7 10 4.5 10 3.5 7.78 3.9 6.9|4.75 5 7 10 3.9 6.9|3.1 3.1 2.25 5 0 0|3.5 2.22 4.75 5 3.5 7.78 2.25 5|0 0 2.5 0 3.5 2.22 3.1 3.1
Y:7:2:0 0 2.5 0 3.5 2.22 3.1 3.1|7 0 4.75 5 3.9 3.1|3.5 2.22 4.5 0 7 0 3.9 3.1|3.1 3.1 2.25 5 0 0|3.5 2.22 4.75 5 2.25 5|4.75 8.75 4.75 10 2.25 10 2.25 6.25|2.25 5 4.75 5 4.75 8.75 2.25 6.25
Z:7:7:4.21 5.71 2.5 8 0 8 2.79 4.29|2.5 0 7 0 7 2 4.5 2|2.5 8 7 8 7 10 4.5 10|4.5 2 7 2 5.29 4.29 3.86 2.86|5.29 4.29 4.21 5.71 2.79 4.29 3.86 2.86|0 8 2.5 8 4.5 10 0 10|0 0 2.5 0 4.5 2 0 2
0:5:5:5 4.5 5 8 3 10 3 6.5|2 7.5 2 8 0 8 0 5.5|0 2 2 0 2 3.5 0 5.5|2 0 3 0 5 2 2 2|0 8 3 8 3 10 2 10|3 2 5 2 5 4.5 3 6.5|2 3.5 2 7.5 0 5.5
1:4:7:2 0 4 0 4 1.5 2 3.5|2 9.5 2 6.5 3.5 8|4 1.5 4 4 2 6 2 3.5|4 7 4 8.5 2 6.5 2 6 2.5 5.5|4 4 4 7 2.5 5.5|4 8.5 4 10 2 10 2 9.5 3.5 8|0 2 2 0 2 2 0 4
2:7:5:5 4 7 4 2 8 0 8|0 8 2.5 8 4.5 10 0 10|0 2 2 0 2.5 0 4.5 2|5 2 7 2 7 4 5 4|0 2 2 2 2 3.5 0 3.5|2.5 0 5 0 7 2 4.5 2|2.5 8 7 8 7 10 4.5 10
3:7:5:5 2 7 2 7 6 5 4|4 8 7 8 5 10 2 10|0 0 2 0 4 2 0 2|2 0 5 0 7 2 4 2|7 6 7 8 5 8 5 4|2 4 5 4 5 6 2 6|0 8 4 8 2 10 0 10
4:7:0:2.5 6 7 6 7 8 4.5 8|2 4 2 6 0 6 0 2|6 4 6 6 4 6 4 2|0 0 2 0 2 4 0 2|4 8 6 8 6 10 4 10|0 6 2.5 6 4.5 8 0 8|4 0 6 0 6 4 4 2
5:7:5:0 8 5 8 5 10 0 10|0 0 2.5 0 4.5 2 0 2|0 4 2 4 4 6 0 6|2.5 0 7 0 7 2 4.5 2|0 2 2 2 2 4 0 4|2 4 5 4 7 6 4 6|5 6 7 6 7 8 5 10
6:7:5:0 2 2 0 2 6 0 4|2 6 2 10 0 8 0 4|2 4 5 4 7 6 2 6|3.5 0 7 0 7 2 5.5 2|2 0 3.5 0 5.5 2 2 2|2 8 5 8 5 10 2 10|5 6 7 6 7 8 5 10
7:7:6:0 0 2.5 0 4.5 2 0 2|5.75 4.75 2.9 7.6 4.45 3.45|4.55 8.55 4 10 2 10 2.9 7.6 3.25 7.25|6.1 4.4 4.55 8.55 3.25 7.25|6.5 0 7 0 7 2 4.5 2|5 2 7 2 6.1 4.4 5.75 4.75 4.45 3.45|2.5 0 6.5 0 4.5 2
8:7:0:0 4 7 4 7 6 0 6|0 8 7 8 5 10 2 10|5 6 7 6 7 8 5 8|5 2 7 2 7 4 5 4|0 6 2 6 2 8 0 8|0 2 2 2 2 4 0 4|0 2 2 0 5 0 7 2
9:7:4:5 6 2 6 0 4 5 4|7 8 5 10 5 6 7 4|2 4 0 4 0 2 2 0|5 6 5 0 7 2 7 4|5 10 1.5 10 3.5 8 5 8|5 2 2 2 2 0 5 0|1.5 10 0 10 0 8 3.5 8`

/** The tangram, side 1, in role order. */
const CANON: Pt[][] = [
  [
    [0, 0],
    [1, 0],
    [0.5, 0.5],
  ],
  [
    [0, 0],
    [0.5, 0.5],
    [0, 1],
  ],
  [
    [1, 0.5],
    [1, 1],
    [0.5, 1],
  ],
  [
    [1, 0],
    [1, 0.5],
    [0.75, 0.25],
  ],
  [
    [0.5, 0.5],
    [0.75, 0.75],
    [0.25, 0.75],
  ],
  [
    [0.5, 0.5],
    [0.75, 0.25],
    [1, 0.5],
    [0.75, 0.75],
  ],
  [
    [0, 1],
    [0.25, 0.75],
    [0.75, 0.75],
    [0.5, 1],
  ],
]
/** Role of the square piece: the one handed over on click. */
const SQUARE_PIECE = 5

/* -------------------------------------------------------------------------------------------------
 * Geometry (units: the cap height is 10)
 * -----------------------------------------------------------------------------------------------*/

const CAP = 10
/** Space after a letter, width of a space, side of the tangram square and room between squares. */
const TRACK = 1.5
const SPACE = 4
const SIDE = 7
const SIDE_GAP = 1.5
/** Top of the squares: centred on the cap. */
const SIDE_TOP = (CAP - SIDE) / 2
/** Room around the word inside the SVG (the shadow plate and the squash bulge). */
const PAD = 0.6

export type TangramWordPreset = "fold" | "mosaic" | "seams"
export type TangramWordIntensity = "square" | "seams"

/** Configurations: what the hover does and how the pieces are coloured. One look. */
const presets = {
  fold: { intensity: "square", pieceColors: false },
  mosaic: { intensity: "square", pieceColors: true },
  seams: { intensity: "seams", pieceColors: false },
} as const satisfies Record<
  TangramWordPreset,
  { intensity: TangramWordIntensity; pieceColors: boolean }
>

/** The default status set: the word each `status` draws. Pass `statuses` for your own. */
const statuses = {
  live: "LIVE",
  building: "BUILD",
  failed: "FAILED",
  paused: "PAUSED",
} as const satisfies Record<string, string>

/* -------------------------------------------------------------------------------------------------
 * Constants (every speed comes from the temperament)
 * -----------------------------------------------------------------------------------------------*/

/** The cuts at rest: a hairline, px (reduced motion shows them a little wider). */
const REST_SEAM = 1
const REDUCED_SEAM = 1.5
/*
 * The charge lasts the temperament's anticipation or CHARGE_SHARE of its duration, whichever is
 * longer (70 ms is too short to see seven pieces part). The letters draw in by the squash times
 * CHARGE_DRAW (4% at lively), capped, and lift CHARGE_LIFT units on their plate.
 */
const CHARGE_SHARE = 0.4
const CHARGE_DRAW = 0.8
const CHARGE_DRAW_MAX = 0.08
const CHARGE_LIFT = 0.25
/** Mid-flight the plate falls this much further (units): the pieces are in the air. */
const FLIGHT_LIFT = 0.8
/*
 * Mid-flight each piece turns on its own centroid, so a letter's pieces spread past its square (M:
 * 2.05x the square's box at half way) and run into the next letter. The letter gathers around its
 * centre by FLIGHT_GATHER x sin(pi p): at half way every letter fits 1.25x its square's box (M, the
 * widest) and stays clear of the next letter's pieces; at both ends the poses are untouched.
 */
const FLIGHT_GATHER = 0.22
/*
 * The fold: the temperament's duration times FOLD_SPAN (a piece travels about a letter's width),
 * with its bounce times FOLD_BOUNCE (lively 0.54: about 20% past the target). Letters leave
 * LETTER_STAGGER stagger steps apart, so the fold reads one letter at a time.
 */
const FOLD_SPAN = 1.4
const FOLD_BOUNCE = 1.8
const FOLD_BOUNCE_MAX = 0.7
const LETTER_STAGGER = 2.5
/*
 * The overshoot is not drawn as travel: it squashes the letter (or square) on its floor, origin on
 * the baseline, SQUASH_GAIN times the overflow (about 24% at lively), with BULGE of it across.
 */
const SQUASH_GAIN = 1.25
const MAX_SQUASH = 0.35
const BULGE = 0.6
/** The rebound stretches at most this share of MAX_SQUASH. */
const STRETCH_SHARE = 0.5
/** Seams intensity: the pieces spread this far from their letter's centre (units). */
const SPREAD = 0.55
/*
 * The hand-off: each square piece arcs to the next square over the duration times HOP_SPAN, stays
 * HOP_HOLD s and comes back. Arc height: HOP_ARC of the distance, at most HOP_ARC_MAX units.
 */
const HOP_SPAN = 1.6
const HOP_HOLD = 0.35
const HOP_ARC = 0.35
const HOP_ARC_MAX = 4
/** Intro: the squares wait this long once in view, then assemble into the word (s). */
const INTRO_DELAY = 0.35
/** Integration: largest step, largest frame (a tab coming back), rest threshold. */
const MAX_STEP = 1 / 240
const MAX_DT = 1 / 30
const REST = 0.0005
/*
 * Tints. Hue: the customer's `--primary` when it has color (chroma above NEUTRAL_CHROMA, fully from
 * NEUTRAL_CHROMA + 0.01), else MotionKit's `--brand`: shadcn's neutral primaries are the text gray
 * and seven grays read as disabled. Pure CSS: the primary is mixed over the brand
 * with an alpha computed from its own chroma, then made opaque, so the server render is right too.
 * Lightness: five fixed OKLCH levels per theme (light, then dark), chroma capped per level to stay in
 * gamut. Levels are ~1.3:1 apart in luminance, so neighbours in the square (TINT_LEVEL colours the
 * square's adjacency graph) differ by ≥ 1.25:1; the palest light level and the darkest dark level
 * stay ≥ 3:1 on `background` and `muted` (site, zinc, rose, slate); dark tops out at L 0.85. The
 * darkest dark level keeps c 0.08 so it reads as the hue, not a disabled gray: at L 0.56 it is
 * ≥ 3.07:1 on the darkest `muted` measured (zinc-rose) and 1.29:1 from level 3.
 */
const NEUTRAL_CHROMA = 0.05
const LEVEL_L = [0.3, 0.385, 0.46, 0.535, 0.605]
const LEVEL_C = [0.12, 0.14, 0.15, 0.13, 0.1]
const LEVEL_L_DARK = [0.85, 0.77, 0.695, 0.625, 0.56]
const LEVEL_C_DARK = [0.075, 0.1, 0.12, 0.11, 0.08]
/** Level of each role (0 the strongest): the large triangles strongest, no two neighbours equal. */
const TINT_LEVEL = [0, 2, 2, 4, 3, 1, 4]
const DEFAULT_TINT = `oklch(from color-mix(in oklab, oklch(from var(--primary) l c h / clamp(0, (c - ${String(NEUTRAL_CHROMA)}) * 100, 1)) 99%, var(--brand)) l c h / 1)`

/*
 * Colors. Ink: the foreground (the word is text). Shadow plate: flat; in dark a black shadow
 * vanishes (about 1.1:1), so it is 30% foreground on the background. `--tgw-dark` switches the
 * tint levels.
 */
const ROOT_VARS = [
  "[--tgw-shadow:color-mix(in_oklab,var(--foreground)_16%,var(--background))] [--tgw-dark:0]",
  "dark:[--tgw-shadow:color-mix(in_oklab,var(--foreground)_30%,var(--background))] dark:[--tgw-dark:1]",
].join(" ")
const mixDark = (light: number, dark: number) =>
  `calc(${String(light)} + ${String(+(dark - light).toFixed(3))} * var(--tgw-dark))`
const TINT_VARS = Object.fromEntries(
  TINT_LEVEL.map((level, i) => [
    `--tgw-t${String(i)}`,
    `oklch(from var(--tgw-tint) ${mixDark(LEVEL_L[level] ?? 0, LEVEL_L_DARK[level] ?? 0)} min(c, ${mixDark(LEVEL_C[level] ?? 0, LEVEL_C_DARK[level] ?? 0)}) h)`,
  ]),
)

const get = <T,>(list: readonly T[], i: number) =>
  list[((i % list.length) + list.length) % list.length] as T
const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi)
const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)

function areaOf(p: Pt[]) {
  let a = 0
  p.forEach(([x, y], i) => {
    const [u, v] = get(p, i + 1)
    a += x * v - u * y
  })
  return a / 2
}

function centroidOf(p: Pt[]): Pt {
  const a = areaOf(p)
  let cx = 0
  let cy = 0
  p.forEach(([x, y], i) => {
    const [u, v] = get(p, i + 1)
    const c = x * v - u * y
    cx += (x + u) * c
    cy += (y + v) * c
  })
  return [cx / (6 * a), cy / (6 * a)]
}

/* -------------------------------------------------------------------------------------------------
 * Glyphs: letter pose, square pose and the vertex correspondence between them
 * -----------------------------------------------------------------------------------------------*/

interface Part {
  /** Centroids in the letter and in the square (square relative to its own left edge). */
  ca: Pt
  cb: Pt
  /** Vertices around the centroid: letter pose, square pose turned back by `th`. Same count. */
  a: Pt[]
  b: Pt[]
  /** Turn from the letter to the square, radians, |th| ≤ π. */
  th: number
}

interface Glyph {
  w: number
  /** Orientation of the square (one of its 8 symmetries). */
  v: number
  parts: Part[]
}

/** Every way to reach n vertices by repeating some (a triangle becoming a quad grows a corner). */
function pads(p: Pt[], n: number): Pt[][] {
  if (p.length >= n) return [p]
  return p.flatMap((v, i) => pads([...p.slice(0, i + 1), v, ...p.slice(i + 1)], n))
}

/** The pairing of A's and B's vertices (and the turn) that reshapes A into B the least. */
function pair(A: Pt[], B: Pt[]) {
  const n = Math.max(A.length, B.length)
  let best = { cost: Number.POSITIVE_INFINITY, a: A, b: B, th: 0 }
  for (const pa of pads(A, n)) {
    for (const pb of pads(B, n)) {
      for (let s = 0; s < n; s++) {
        const q = [...pb.slice(s), ...pb.slice(0, s)]
        let dot = 0
        let cr = 0
        pa.forEach(([x, y], i) => {
          const [u, v] = get(q, i)
          dot += x * u + y * v
          cr += x * v - y * u
        })
        const th = Math.atan2(cr, dot)
        const c = Math.cos(th)
        const si = Math.sin(th)
        let cost = 0
        pa.forEach(([x, y], i) => {
          const [u, v] = get(q, i)
          cost += (c * x - si * y - u) ** 2 + (si * x + c * y - v) ** 2
        })
        if (cost < best.cost) best = { cost, a: pa, b: q, th }
      }
    }
  }
  return best
}

let table: Map<string, string> | null = null
const glyphs = new Map<string, Glyph | null>()

/*
 * A letter's pieces and the square they fold into. `turn` forces the square's orientation: a status
 * change lands the new letter on the old letter's square, so the swap in between is invisible.
 */
function glyphOf(ch: string, turn?: number): Glyph | null {
  const key = `${ch}${String(turn ?? "")}`
  const hit = glyphs.get(key)
  if (hit !== undefined) return hit
  table ??= new Map(TABLE.split("\n").map((line) => [line.slice(0, 1), line.slice(2)]))
  const row = table.get(ch)
  if (!row) {
    glyphs.set(key, null)
    return null
  }
  const [w = "7", k = "0", body = ""] = row.split(":")
  const variant = turn ?? Number(k)
  const parts = body.split("|").map((poly, role): Part => {
    const nums = poly.split(" ").map(Number)
    const A: Pt[] = []
    for (let i = 0; i + 1 < nums.length; i += 2) A.push([get(nums, i), get(nums, i + 1)])
    // The role's piece in the square: mirrored for variants 4-7, turned a quarter k times.
    let B = get(CANON, role).map(([x0, y0]): Pt => {
      let x = x0 - 0.5
      let y = y0 - 0.5
      if (variant >= 4) x = -x
      for (let r = 0; r < variant % 4; r++) [x, y] = [-y, x]
      return [(x + 0.5) * SIDE, (y + 0.5) * SIDE + SIDE_TOP]
    })
    if (areaOf(B) < 0) B = B.reverse()
    const ca = centroidOf(A)
    const cb = centroidOf(B)
    const { a, b, th } = pair(
      A.map(([x, y]): Pt => [x - ca[0], y - ca[1]]),
      B.map(([x, y]): Pt => [x - cb[0], y - cb[1]]),
    )
    const c = Math.cos(-th)
    const s = Math.sin(-th)
    return { ca, cb, a, b: b.map(([x, y]): Pt => [c * x - s * y, s * x + c * y]), th }
  })
  const g = { w: Number(w), v: variant, parts }
  glyphs.set(key, g)
  return g
}

interface Slot {
  g: Glyph
  /** Left edge of the letter and of its square, units. */
  lx: number
  sx: number
}

function layoutOf(word: string, turns: readonly number[] = []) {
  const slots: Slot[] = []
  let x = 0
  let s = 0
  for (const ch of word.toUpperCase()) {
    const g = glyphOf(ch, turns[slots.length])
    if (!g) {
      x += SPACE
      s += SPACE / 2
      continue
    }
    slots.push({ g, lx: x, sx: s })
    x += g.w + TRACK
    s += SIDE + SIDE_GAP
  }
  const lw = Math.max(0, x - TRACK)
  const sw = Math.max(0, s - SIDE_GAP)
  // Word and squares both start at the left edge (aligned with a label above); the wider sets the width.
  return { slots, w: Math.max(lw, sw) }
}

/** The polygon pulled in by d on every side (a seam of 2d between neighbours). */
function inset(p: Pt[], d: number): Pt[] {
  const q = p.filter((v, i) => Math.hypot(v[0] - get(p, i + 1)[0], v[1] - get(p, i + 1)[1]) > 1e-4)
  if (q.length < 3 || d <= 0) return q
  const a = areaOf(q)
  const perimeter = q.reduce(
    (sum, v, i) => sum + Math.hypot(get(q, i + 1)[0] - v[0], get(q, i + 1)[1] - v[1]),
    0,
  )
  // Never past 45% of the inradius: a small piece shrinks, it never turns inside out.
  const k = Math.min(d, (0.45 * 2 * Math.abs(a)) / perimeter)
  const sign = a > 0 ? 1 : -1
  const normal = (u: Pt, v: Pt): Pt => {
    const l = Math.hypot(v[0] - u[0], v[1] - u[1])
    return [(-(v[1] - u[1]) / l) * sign, ((v[0] - u[0]) / l) * sign]
  }
  return q.map((v, i) => {
    const n1 = normal(get(q, i - 1), v)
    const n2 = normal(v, get(q, i + 1))
    const m = 1 + n1[0] * n2[0] + n1[1] * n2[1]
    if (m < 1e-3) return v
    return [v[0] + (k * (n1[0] + n2[0])) / m, v[1] + (k * (n1[1] + n2[1])) / m]
  })
}

const pathOf = (p: Pt[], dx = 0, dy = 0) =>
  p.length < 3
    ? ""
    : `M${p.map(([x, y]) => `${(x + dx).toFixed(3)} ${(y + dy).toFixed(3)}`).join("L")}Z`

/* -------------------------------------------------------------------------------------------------
 * Springs
 * -----------------------------------------------------------------------------------------------*/

interface Spring {
  x: number
  v: number
  t: number
}

type Params = MotionTokens["springParams"]

function step(s: Spring, p: Params, dt: number) {
  s.v += ((-p.stiffness * (s.x - s.t) - p.damping * s.v) / p.mass) * dt
  s.x += s.v * dt
}

const atRest = (s: Spring) => Math.abs(s.x - s.t) < REST && Math.abs(s.v) < REST

/* -------------------------------------------------------------------------------------------------
 * Component
 * -----------------------------------------------------------------------------------------------*/

export interface TangramWordProps extends Omit<ComponentProps<"span">, "children"> {
  /**
   * The word: A-Z, 0-9 and spaces (other characters become spaces). Six characters read best. A new
   * word folds the old one into squares and unfolds them as the new one.
   */
  children?: string
  /**
   * A status key (`live`, `building`, `failed`, `paused` by default). Draws its word from `statuses`
   * and announces every change politely to screen readers. Wins over `children`.
   */
  status?: string
  /** Words for each `status` key. Defaults to LIVE, BUILD, FAILED and PAUSED. */
  statuses?: Record<string, string>
  /**
   * Words to reserve width for, so a change never moves the layout. Defaults to every word of
   * `statuses` when `status` is set.
   */
  reserve?: readonly string[]
  /** Motion intensity (how much it moves): calm, lively or playful. Wins over `MotionKitProvider`. */
  temperament?: Temperament
  /**
   * Configuration: `fold` (an ink word that folds into tangram squares), `mosaic` (the pieces keep
   * their tints at rest) or `seams` (the pieces only part and lift, the word never folds).
   */
  preset?: TangramWordPreset
  /** Cap height in px (32 to 240). The word scales down to fit a narrower container. */
  size?: number
  /** Color of the word. Defaults to `var(--foreground)`. */
  ink?: string
  /**
   * Color the squares take their hue from (five fixed lightness levels per theme). Defaults to the
   * theme's `--primary` when it has color, `--brand` when it is a neutral gray.
   */
  tint?: string
  /** Keep the seven tints on the word at rest too. Overrides the preset's. */
  pieceColors?: boolean
  /** How far the hover goes: into the tangram `square`, or only the `seams`. Overrides the preset's. */
  intensity?: TangramWordIntensity
  /** How far the cuts open on the charge, px (0 to 8). */
  gap?: number
  /** Controlled: `true` shows the squares (a build running, a puzzle open); hover then does nothing. */
  active?: boolean
  /** The first time the word comes into view, the squares assemble into it once. */
  intro?: boolean
  /** `false` keeps the word still: no hover, tap or click (the intro and `active` still play). */
  interactive?: boolean
}

/**
 * A short word drawn in tangram pieces: on hover, focus or tap every letter folds into the tangram
 * square, one letter after the other, and lands back as the word when the person leaves. Driven by
 * `status`, it is a status word whose tiles rearrange from one state to the next. The real text
 * stays in the DOM for screen readers (a polite live region with `status`); the drawing is
 * `aria-hidden`.
 */
export function TangramWord({
  children,
  status,
  statuses: statusWords = statuses,
  reserve,
  temperament,
  preset = "fold",
  size = 96,
  ink = "var(--foreground)",
  tint = DEFAULT_TINT,
  pieceColors,
  intensity,
  gap = 3,
  active,
  intro = true,
  interactive = true,
  className,
  style,
  ref,
  onPointerEnter,
  onPointerLeave,
  onPointerDown,
  onClick,
  ...props
}: TangramWordProps) {
  const m = useMotionKit(temperament)
  const tokens = useRef<MotionTokens>(m)
  const rootRef = useRef<HTMLSpanElement>(null)
  const svgRef = useRef<SVGSVGElement>(null)
  const word =
    status !== undefined
      ? (statusWords[status] ?? status)
      : typeof children === "string"
        ? children
        : ""
  // The word on screen: it trails `word` while a change folds out, then swaps in the squares.
  const [drawn, setDrawn] = useState<{ word: string; turns: number[] }>({ word, turns: [] })
  const reserved = reserve ?? (status !== undefined ? Object.values(statusWords) : [])
  const reservedKey = reserved.join("\n")
  const { slots, w } = useMemo(() => {
    const out = layoutOf(drawn.word, drawn.turns)
    for (const r of reservedKey.split("\n")) out.w = Math.max(out.w, layoutOf(r).w)
    return out
  }, [drawn, reservedKey])
  const def = presets[preset]
  const mode = intensity ?? def.intensity
  const tinted = pieceColors ?? def.pieceColors
  const seamGap = clamp(gap, 0, 8)
  const cap = clamp(size, 32, 240)

  const config = useRef({ slots, mode, tinted, seamGap, cap })
  const folds = useRef<Spring[]>([])
  /** Presence of each square: a status change grows new squares in and shrinks the extra ones away. */
  const grow = useRef<Spring[]>([])
  /** The word a status change is folding toward, and whether the unfold still runs as squares. */
  const morph = useRef<string | null>(null)
  const forced = useRef(false)
  const swapped = useRef(false)
  const due = useRef<(number | null)[]>([])
  /** The letter's spring has reached its target once: from then on its swing is squash, not travel. */
  const landed = useRef<boolean[]>([])
  const pending = useRef<number[]>([])
  const charge = useRef({ x: 0, t: 0 })
  const hop = useRef<number | null>(null)
  const els = useRef<{ piece: (SVGPathElement | null)[]; shadow: (SVGPathElement | null)[] }>({
    piece: [],
    shadow: [],
  })
  const fills = useRef<string[]>([])
  const ppu = useRef(cap / CAP)
  const raf = useRef(0)
  const last = useRef(0)
  const state = useRef({ hover: false, focus: false, tap: false, shown: false })
  const lastPointer = useRef("mouse")
  const entered = useRef(false)
  const { inView, pageVisible } = useShouldAnimate(rootRef)
  const running = inView && pageVisible
  const live = useRef(false)

  useLayoutEffect(() => {
    config.current = { slots, mode, tinted, seamGap, cap }
  }, [slots, mode, tinted, seamGap, cap])

  const chargeSeconds = () => {
    const v = tokens.current.values
    return tokens.current.seconds(Math.max(v.anticipation, v.duration * CHARGE_SHARE))
  }

  /** Draws every piece of every letter from the springs (no other state: one timeline). */
  const paint = (now = performance.now()) => {
    const t = tokens.current
    const cfg = config.current
    const reduced = t.reduced
    const c = reduced ? 0 : charge.current.x
    const draw = Math.min(CHARGE_DRAW_MAX, t.values.squash * CHARGE_DRAW)
    const unit = Math.max(1e-3, ppu.current)
    // Hand-off progress: out, hold, back.
    let h = 0
    if (hop.current !== null && !reduced) {
      const go = t.seconds(t.values.duration * HOP_SPAN) * 1000
      const hold = t.seconds(HOP_HOLD) * 1000
      const e = now - hop.current
      h =
        e < go
          ? easeInOut(e / go)
          : e < go + hold
            ? 1
            : e < 2 * go + hold
              ? 1 - easeInOut((e - go - hold) / go)
              : 0
    }
    const n = cfg.slots.length
    const squareCentre = (slot: Slot): Pt => {
      const part = get(slot.g.parts, SQUARE_PIECE)
      return [slot.sx + part.cb[0], part.cb[1]]
    }
    cfg.slots.forEach((slot, k) => {
      const f = folds.current[k]?.x ?? 0
      const target = folds.current[k]?.t ?? 0
      // Landed: the pose stays on the target and the swing around it squashes (past the target)
      // and stretches (the rebound) the letter on its floor, the Switch's wall law.
      const home = landed.current[k] ?? true
      const pose = home ? target : clamp(f, 0, 1)
      // A status change folds through the squares even in the seams intensity.
      const p = cfg.mode === "square" || forced.current ? pose : 0
      const spread = cfg.mode === "seams" && !forced.current ? pose : 0
      const presence = clamp(grow.current[k]?.x ?? 1, 0, 1)
      const swing = home ? (target >= 1 ? f - 1 : -f) : 0
      const sq = reduced ? 0 : clamp(swing * SQUASH_GAIN, -MAX_SQUASH * STRETCH_SHARE, MAX_SQUASH)
      const open = reduced ? 0 : Math.max(c, p, spread)
      const seam = ((reduced ? REDUCED_SEAM : REST_SEAM) + cfg.seamGap * open) / unit
      const lift = reduced ? 0 : c * CHARGE_LIFT + Math.sin(Math.PI * (p || spread)) * FLIGHT_LIFT
      const cx = lerp(slot.lx + slot.g.w / 2, slot.sx + SIDE / 2, p)
      const cy = lerp(CAP / 2, SIDE_TOP + SIDE / 2, p)
      const floor = lerp(CAP, SIDE_TOP + SIDE, p)
      const shrink = 1 - c * draw
      const gather = 1 - FLIGHT_GATHER * Math.sin(Math.PI * p)
      // The charge draws the letter in toward its left edge, and the wider cuts are paid for on the
      // inside: the left ink edge stays on the label's line, at rest and folded.
      const edge = lerp(slot.lx, slot.sx, p)
      const keep = (seam - (reduced ? REDUCED_SEAM : REST_SEAM) / unit) / 2
      // The square piece's way to the next square (the last one goes back to the first).
      const next = get(cfg.slots, k + 1)
      const from = squareCentre(slot)
      const to = n > 1 ? squareCentre(next) : from
      const dist = Math.hypot(to[0] - from[0], to[1] - from[1])
      const arc = n > 1 ? Math.min(HOP_ARC_MAX, dist * HOP_ARC) : HOP_ARC_MAX / 2
      slot.g.parts.forEach((part, i) => {
        const th = part.th * p
        const cs = Math.cos(th)
        const sn = Math.sin(th)
        let px = lerp(slot.lx + part.ca[0], slot.sx + part.cb[0], p)
        let py = lerp(part.ca[1], part.cb[1], p)
        if (spread > 0) {
          const dx = px - cx
          const dy = py - cy
          const l = Math.hypot(dx, dy) || 1
          px += (dx / l) * SPREAD * spread
          py += (dy / l) * SPREAD * spread
        }
        if (i === SQUARE_PIECE && h > 0) {
          const carry = cfg.mode === "square" || forced.current ? p : 0
          px += (to[0] - from[0]) * h * carry
          py += (to[1] - from[1]) * h * carry - Math.sin(Math.PI * h) * arc
        }
        const poly = part.a.map(([ax, ay], j): Pt => {
          const [bx, by] = get(part.b, j)
          const lx = lerp(ax, bx, p)
          const ly = lerp(ay, by, p)
          let x = cx + (px + cs * lx - sn * ly - cx) * gather
          let y = cy + (py + sn * lx + cs * ly - cy) * gather
          // Charge: drawn in toward the left edge. Overshoot: squashed on the floor.
          x = edge + (x - edge) * shrink - keep
          x = cx + (x - cx) * (1 + sq * BULGE)
          y = cy + (y - cy) * shrink
          y = floor + (y - floor) * (1 - sq)
          return [cx + (x - cx) * presence, cy + (y - cy) * presence]
        })
        const cut = presence > 0.02 ? inset(poly, (seam / 2) * presence) : []
        const id = k * 7 + i
        els.current.piece[id]?.setAttribute("d", pathOf(cut))
        els.current.shadow[id]?.setAttribute("d", lift > 0.001 ? pathOf(cut, lift, lift) : "")
        const mix = Math.round(p * 100)
        const fill =
          cfg.tinted || mix >= 100
            ? `var(--tgw-t${String(i)})`
            : mix <= 0
              ? "var(--tgw-ink)"
              : `color-mix(in oklab,var(--tgw-t${String(i)}) ${String(mix)}%,var(--tgw-ink))`
        if (fills.current[id] !== fill) {
          fills.current[id] = fill
          els.current.piece[id]?.setAttribute("fill", fill)
        }
      })
    })
  }

  const springOf = () => {
    const t = tokens.current
    const v = t.values
    return scaleSpring(
      springParams(v.duration * FOLD_SPAN, Math.min(FOLD_BOUNCE_MAX, v.bounce * FOLD_BOUNCE)),
      t.timeScale,
    )
  }

  const frame = (now: number) => {
    const t = tokens.current
    const dt = Math.min(MAX_DT, Math.max(0, (now - last.current) / 1000))
    last.current = now
    const ch = charge.current
    const cs = Math.max(1e-3, chargeSeconds())
    ch.x = ch.t > ch.x ? Math.min(ch.t, ch.x + dt / cs) : Math.max(ch.t, ch.x - dt / cs)
    folds.current.forEach((s, k) => {
      const d = due.current[k]
      if (d != null && now >= d) {
        s.t = pending.current[k] ?? 0
        landed.current[k] = false
        due.current[k] = null
      }
    })
    const p = springOf()
    const subs = Math.max(1, Math.ceil(dt / MAX_STEP))
    const springs = [...folds.current, ...grow.current]
    for (let i = 0; i < subs; i++) for (const s of springs) step(s, p, dt / subs)
    folds.current.forEach((s, k) => {
      if (s.t >= 1 ? s.x >= 1 : s.x <= 0) landed.current[k] = true
    })
    // A status change: every letter has landed in its square, the extra squares shrink away, then
    // the new word takes the squares over and unfolds from them.
    const target = morph.current
    const folded =
      target !== null &&
      due.current.every((d) => d == null) &&
      folds.current.every((s, k) => s.t === 1 && landed.current[k])
    if (folded) {
      const n = layoutOf(target).slots.length
      grow.current.forEach((g, k) => {
        if (k >= n) g.t = 0
      })
      if (grow.current.every((g, k) => k < n || g.x < 0.02)) swap(target)
    }
    if (forced.current && !morph.current && folds.current.every((s) => s.t === 0 && atRest(s))) {
      forced.current = false
    }
    if (hop.current !== null) {
      const go = t.seconds(t.values.duration * HOP_SPAN) * 1000
      if (now - hop.current > 2 * go + t.seconds(HOP_HOLD) * 1000) hop.current = null
    }
    const moving =
      ch.x !== ch.t ||
      hop.current !== null ||
      morph.current !== null ||
      due.current.some((d) => d != null) ||
      springs.some((s) => !atRest(s))
    if (!moving) for (const s of springs) Object.assign(s, { x: s.t, v: 0 })
    paint(now)
    raf.current = moving ? requestAnimationFrame(frame) : 0
  }

  /** Puts everything at its target (off screen, reduced motion, a new word). */
  const settle = () => {
    cancelAnimationFrame(raf.current)
    raf.current = 0
    hop.current = null
    charge.current.x = charge.current.t
    folds.current.forEach((s, k) => {
      const d = due.current[k]
      if (d != null) s.t = pending.current[k] ?? s.t
      due.current[k] = null
      Object.assign(s, { x: s.t, v: 0 })
    })
    for (const g of grow.current) Object.assign(g, { x: 1, v: 0, t: 1 })
    if (morph.current !== null) swap(morph.current, true)
    forced.current = false
    paint()
  }

  /** The new word takes the squares over, on the old letters' square orientations. */
  const swap = (next: string, still = false) => {
    morph.current = null
    swapped.current = true
    const turns = config.current.slots.map((slot) => slot.g.v)
    setDrawn({ word: next, turns: still ? [] : turns })
  }

  const wake = () => {
    if (!live.current || tokens.current.reduced) {
      settle()
      return
    }
    if (raf.current !== 0) return
    last.current = performance.now()
    raf.current = requestAnimationFrame(frame)
  }

  /** Folds (true) or unfolds the word, letter by letter; folding waits for the charge. */
  const show = (on: boolean) => {
    state.current.shown = on
    const t = tokens.current
    charge.current.t = on ? 1 : 0
    const now = performance.now()
    const wait = on && charge.current.x < 1 ? chargeSeconds() * 1000 * (1 - charge.current.x) : 0
    folds.current.forEach((_, k) => {
      due.current[k] = now + wait + t.seconds(k * t.values.stagger * LETTER_STAGGER) * 1000
      pending.current[k] = on ? 1 : 0
    })
    wake()
  }

  /** Straight to a state, no motion (reduced motion). */
  const jumpTo = (on: boolean) => {
    const v = on ? 1 : 0
    state.current.shown = on
    charge.current = { x: v, t: v }
    hop.current = null
    folds.current.forEach((s, k) => {
      due.current[k] = null
      pending.current[k] = v
      Object.assign(s, { x: v, v: 0, t: v })
    })
    paint()
  }

  const sync = () => {
    const s = state.current
    // A status change keeps the squares until the new word has taken them over.
    if (morph.current !== null) return
    if (tokens.current.reduced) {
      // Hover, focus and taps do not animate; a controlled state switches in place.
      if ((active ?? false) !== s.shown) jumpTo(active ?? false)
      return
    }
    const want = active ?? (interactive && (s.hover || s.focus || s.tap))
    if (want !== s.shown) show(want)
  }

  // The word changed: one spring per letter, at the current state. After a status change the new
  // squares grow in where the old word had none, and the word unfolds unless it is held folded.
  useLayoutEffect(() => {
    const on = state.current.shown ? 1 : 0
    const morphed = swapped.current
    swapped.current = false
    folds.current = slots.map((_, k) => folds.current[k] ?? { x: on, v: 0, t: on })
    grow.current = slots.map((_, k) => {
      const g = grow.current[k]
      return g?.t === 1 ? g : { x: morphed ? 0 : 1, v: 0, t: 1 }
    })
    due.current = slots.map(() => null)
    pending.current = slots.map(() => on)
    landed.current = slots.map((_, k) => landed.current[k] ?? true)
    fills.current = []
    paint()
    if (morphed) {
      sync()
      wake()
    }
    // `sync` and `wake` only touch refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slots, mode, tinted, seamGap])

  // A new word or status: fold the old word into its squares; the frame loop swaps the words there.
  useEffect(() => {
    if (word === drawn.word) {
      if (morph.current !== null) {
        morph.current = null
        sync()
      }
      return
    }
    if (!live.current || tokens.current.reduced) {
      morph.current = word
      settle()
      return
    }
    morph.current = word
    forced.current = true
    const t = tokens.current
    const wait = charge.current.x < 1 ? chargeSeconds() * 1000 * (1 - charge.current.x) : 0
    charge.current.t = 1
    state.current.shown = true
    const now = performance.now()
    folds.current.forEach((s, k) => {
      if (s.t === 1 && due.current[k] == null) return
      due.current[k] = now + wait + t.seconds(k * t.values.stagger * LETTER_STAGGER) * 1000
      pending.current[k] = 1
    })
    wake()
    // Runs on a new word only; the rest are refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [word])

  // First paint: the squares if the intro will assemble them, else the word.
  useLayoutEffect(() => {
    const svg = svgRef.current
    if (!svg) return
    const startFolded = active ?? (intro && !m.reduced && mode === "square")
    if (startFolded) {
      state.current.shown = true
      charge.current = { x: 1, t: 1 }
      for (const s of folds.current) Object.assign(s, { x: 1, v: 0, t: 1 })
    }
    paint()
    svg.dataset.ready = ""
    // Once, on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    tokens.current = m
    if (m.reduced) jumpTo(active ?? false)
    // `settle` only touches refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m])

  useEffect(() => {
    live.current = running
    if (!running) settle()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running])

  // Entrance, once in view: the squares hold a moment, then assemble into the word.
  useEffect(() => {
    if (!running || entered.current) return
    entered.current = true
    if (!state.current.shown || active !== undefined) return
    let fired = false
    const id = window.setTimeout(
      () => {
        fired = true
        sync()
      },
      m.seconds(INTRO_DELAY) * 1000,
    )
    return () => {
      window.clearTimeout(id)
      // Scrolled away before the intro: it plays the next time the word comes into view.
      if (!fired) entered.current = false
    }
    // Refs only; once per mount, when the word first comes into view.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running])

  // Controlled `active` and `interactive` changes.
  useEffect(() => {
    if (entered.current || active !== undefined) sync()
    // `sync` only touches refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, interactive])

  // Keyboard: focus on the link or button around the word folds it.
  useEffect(() => {
    const host = rootRef.current?.parentElement?.closest<HTMLElement>(
      "a,button,summary,label,[tabindex]",
    )
    if (!host) return
    const on = () => {
      state.current.focus = true
      sync()
    }
    const off = () => {
      state.current.focus = false
      sync()
    }
    host.addEventListener("focusin", on)
    host.addEventListener("focusout", off)
    return () => {
      host.removeEventListener("focusin", on)
      host.removeEventListener("focusout", off)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, interactive])

  // Pixels per unit, so the seams stay in px whatever the scale.
  useEffect(() => {
    const svg = svgRef.current
    if (!svg || typeof ResizeObserver === "undefined") return
    const ro = new ResizeObserver(() => {
      const width = svg.getBoundingClientRect().width
      if (width > 0) ppu.current = width / (w + PAD * 2)
      if (raf.current === 0) paint()
    })
    ro.observe(svg)
    return () => {
      ro.disconnect()
    }
  }, [w])

  useEffect(
    () => () => {
      cancelAnimationFrame(raf.current)
    },
    [],
  )

  const handOff = () => {
    if (tokens.current.reduced || !interactive) return
    hop.current = performance.now()
    wake()
  }

  const composed = useMemo(() => composeRefs(rootRef, ref), [ref])
  const vw = w + PAD * 2
  const vh = CAP + PAD * 2
  // Server render: the word at rest (the client repaints from the springs).
  const rest = useMemo(
    () =>
      slots.flatMap((slot) =>
        slot.g.parts.map((part) =>
          pathOf(
            inset(
              part.a.map(([x, y]): Pt => [slot.lx + part.ca[0] + x, part.ca[1] + y]),
              REST_SEAM / (cap / CAP) / 2,
            ),
          ),
        ),
      ),
    [slots, cap],
  )

  return (
    // The click is a decorative flourish (the hand-off) on top of the hover; keyboard users fold the
    // word by focusing the link or button around it, and the text is read from the sr-only copy.
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
    <span
      ref={composed}
      data-slot="tangram-word"
      data-preset={preset}
      data-status={status}
      className={cn("relative inline-block max-w-full align-middle", ROOT_VARS, className)}
      style={
        {
          "--tgw-ink": ink,
          "--tgw-tint": tint,
          ...TINT_VARS,
          ...style,
        } as CSSProperties
      }
      onPointerEnter={(e: ReactPointerEvent<HTMLSpanElement>) => {
        lastPointer.current = e.pointerType
        if (e.pointerType === "mouse") {
          state.current.hover = true
          sync()
        }
        onPointerEnter?.(e)
      }}
      onPointerLeave={(e: ReactPointerEvent<HTMLSpanElement>) => {
        if (e.pointerType === "mouse") {
          state.current.hover = false
          sync()
        }
        onPointerLeave?.(e)
      }}
      onPointerDown={(e: ReactPointerEvent<HTMLSpanElement>) => {
        lastPointer.current = e.pointerType
        if (e.pointerType !== "mouse" && interactive) {
          state.current.tap = !state.current.tap
          sync()
        }
        onPointerDown?.(e)
      }}
      onClick={(e) => {
        if (lastPointer.current === "mouse") handOff()
        onClick?.(e)
      }}
      {...props}
    >
      {/* A status is announced politely when it changes; the drawing follows a beat later. */}
      <span className="sr-only" role={status !== undefined ? "status" : undefined}>
        {word}
      </span>
      <svg
        ref={svgRef}
        aria-hidden
        focusable="false"
        viewBox={`${String(-PAD)} ${String(-PAD)} ${vw.toFixed(3)} ${vh.toFixed(3)}`}
        data-slot="tangram-word-art"
        className={cn(
          "block h-auto max-w-full overflow-visible select-none",
          intro && "opacity-0 data-ready:opacity-100",
        )}
        style={{ width: `${((vw * cap) / CAP).toFixed(1)}px` }}
      >
        <g fill="var(--tgw-shadow)">
          {rest.map((_, i) => (
            <path
              key={`s${String(i)}`}
              ref={(el) => {
                els.current.shadow[i] = el
              }}
            />
          ))}
        </g>
        <g fill="var(--tgw-ink)">
          {rest.map((d, i) => (
            <path
              key={`p${String(i)}`}
              d={d}
              ref={(el) => {
                els.current.piece[i] = el
              }}
            />
          ))}
        </g>
      </svg>
    </span>
  )
}

export { presets as tangramWordPresets, statuses as tangramWordStatuses }
