"use client"

import { useState } from "react"
import { ByNumbers, type KitProgress } from "@/components/effects/by-numbers"
import { KIT } from "@/components/effects/by-numbers-kit"

const photo = "/effects/platform.webp"

// Tela 14: a Milan studio that turns your photo into a paint-by-numbers canvas. The whole hero is
// kit nº 14, still in its numbers; the visitor's hand is the brush.
const regions = "/effects/by-numbers-regions.png"
const lines = "/effects/by-numbers-lines.webp"
const CREAM = "oklch(0.95 0.02 85)"
const SLATE = "oklch(0.45 0.03 250)"
const INK = "oklch(0.33 0.035 250)"
const ORANGE = "oklch(0.68 0.18 45)"
const SANS = `"Avenir Next","Helvetica Neue",Helvetica,Arial,sans-serif`
const MONO = `ui-monospace,"SF Mono",Menlo,Consolas,monospace`

// intro brush (plate px): the coat, the red stripe, the rest of the figure, then the train
const INTRO: [number, number][][] = [
  [
    [1208, 266],
    [1064, 358],
    [1157, 409],
    [1259, 378],
    [1085, 604],
    [1146, 716],
    [1280, 716],
    [1177, 808],
  ],
  [
    [1331, 512],
    [1700, 573],
    [1990, 611],
  ],
  [
    [1167, 130],
    [990, 768],
    [1093, 778],
    [1184, 893],
    [1075, 908],
  ],
  [
    [1351, 133],
    [1331, 286],
    [1464, 215],
    [1464, 153],
    [1454, 296],
    [1617, 450],
    [1454, 609],
    [1699, 307],
    [1699, 163],
    [1689, 61],
    [1812, 92],
    [1628, 785],
    [1986, 296],
    [1966, 138],
    [2022, 40],
  ],
]

const CSS = `
.t14{position:relative;width:100%;height:100cqh;background:${CREAM};color:${INK};font-family:${SANS};
  --m:clamp(16px,3.6cqw,52px)}
.t14 *{box-sizing:border-box}
.t14 a,.t14 button{cursor:pointer}
.t14-mono{font:500 11px/1.4 ${MONO};letter-spacing:.14em;text-transform:uppercase}
.t14-top{position:absolute;z-index:3;left:var(--m);right:var(--m);top:clamp(16px,2.8cqh,26px);display:flex;align-items:center;justify-content:space-between;gap:24px}
.t14 .t14-mark{display:flex;align-items:center;gap:12px;color:${INK};text-decoration:none}
.t14-mark b{font:700 21px/1 ${SANS};letter-spacing:-.02em}
.t14-mark i{display:grid;place-items:center;width:26px;height:26px;border-radius:50%;border:1.5px solid ${SLATE};font:600 11px/1 ${SANS};font-style:normal}
.t14-nav{display:flex;gap:clamp(18px,2.4cqw,36px);align-items:center}
.t14 .t14-nav a{color:${INK};text-decoration:none;padding-bottom:3px;
  background:linear-gradient(currentColor,currentColor) 0 100%/0 1.5px no-repeat;transition:background-size .4s cubic-bezier(.2,.8,.2,1)}
.t14 .t14-nav a:hover{background-size:100% 1.5px}
.t14 .t14-bag{color:${INK};text-decoration:none;display:inline-flex;align-items:center;gap:8px;height:34px;padding:0 14px;border-radius:999px;border:1.5px solid ${SLATE}}

.t14-hero{position:absolute;z-index:3;left:var(--m);top:clamp(56px,15cqh,150px);width:min(46cqw,680px);pointer-events:none}
.t14-hero>*{pointer-events:auto}
.t14-kick{display:flex;gap:12px;align-items:center}
.t14-kick span{display:inline-grid;place-items:center;min-width:22px;height:22px;padding:0 6px;border-radius:999px;background:${INK};color:${CREAM};letter-spacing:.04em}
.t14-h1{margin:18px 0 0;font:600 clamp(26px,min(7cqw,13cqh),124px)/.9 ${SANS};letter-spacing:-.045em;text-wrap:balance;
  text-shadow:0 0 1px ${CREAM},0 0 14px color-mix(in oklab, ${CREAM} 70%, transparent)}
.t14-label{margin-top:26px;width:fit-content;max-width:100%;padding:16px 18px 18px;border-radius:14px;
  background:color-mix(in oklab, ${CREAM} 95%, transparent);box-shadow:0 0 0 1.5px ${SLATE},0 14px 30px -18px oklch(0.3 0.04 250 / .5)}
.t14-sub{margin:0;max-width:31ch;font:500 clamp(16px,1.25cqw,18px)/1.45 ${SANS}}
.t14-cta{display:flex;align-items:center;gap:22px;margin-top:16px;flex-wrap:wrap}
.t14 .t14-btn{display:inline-flex;align-items:center;gap:12px;height:52px;padding:0 24px 0 26px;border-radius:999px;background:${INK};color:${CREAM};
  font:600 16px/1 ${SANS};text-decoration:none;box-shadow:0 10px 24px -12px oklch(0.3 0.04 250 / .6);transition:transform .3s cubic-bezier(.3,1.5,.5,1)}
.t14 .t14-btn:hover{transform:translateY(-2px)}
.t14-btn em{font-style:normal;display:inline-grid;place-items:center;width:26px;height:26px;border-radius:50%;background:${ORANGE};color:${INK};font-size:14px}
.t14 .t14-link{color:${INK};font:600 15px/1 ${SANS};text-decoration:underline;text-decoration-thickness:1.5px;text-underline-offset:6px}
.t14 a:focus-visible{outline:2px solid ${ORANGE};outline-offset:4px;border-radius:999px}

.t14-kit{position:absolute;z-index:3;left:var(--m);bottom:clamp(16px,3.4cqh,32px);padding:14px 16px 12px;border-radius:14px;
  background:color-mix(in oklab, ${CREAM} 94%, transparent);box-shadow:0 0 0 1.5px ${SLATE},0 14px 30px -18px oklch(0.3 0.04 250 / .5);
  backdrop-filter:blur(2px)}
.t14-kit header{display:flex;justify-content:space-between;align-items:baseline;gap:24px}
.t14-kit header b{font:600 13px/1 ${SANS};letter-spacing:-.005em}
.t14-pots{display:grid;grid-template-columns:repeat(18,22px);gap:4px 5px;margin-top:11px}
.t14-pot{display:flex;flex-direction:column;align-items:center;gap:4px}
.t14-pot i{width:18px;height:18px;border-radius:50%;box-shadow:inset 0 0 0 1px oklch(0.3 0.03 250 / .35),inset -2px -3px 4px oklch(0 0 0 / .14);
  transition:transform .35s cubic-bezier(.3,1.6,.5,1)}
.t14-pot small{font:600 9.5px/1 ${MONO};color:${SLATE};position:relative}
.t14-pot.on i{transform:scale(1.32)}
.t14-pot.done small::after{content:"";position:absolute;left:-2px;right:-2px;bottom:-4px;height:1.5px;border-radius:1px;background:${INK}}
.t14-hint{position:absolute;z-index:3;right:var(--m);bottom:clamp(16px,3.4cqh,32px);display:flex;gap:10px;align-items:center;
  padding:9px 14px;border-radius:999px;background:color-mix(in oklab, ${CREAM} 90%, transparent);box-shadow:0 0 0 1.5px ${SLATE}}
.t14-hint i{width:8px;height:8px;border-radius:50%;background:${ORANGE}}

.t14 .t14-touch{display:none}
@media (hover:none){.t14 .t14-fine{display:none}.t14 .t14-touch{display:inline}}
@container (max-width:900px){
  .t14-nav{display:none}
  .t14-pots{grid-template-columns:repeat(9,22px)}
  .t14-hint{display:none}
}
@container (max-height:520px){.t14-sub,.t14-kit{display:none}}
@container (max-height:360px){.t14-hero,.t14-hint{display:none}}
@container (max-aspect-ratio:20/23){
  .t14-hero{left:var(--m);right:var(--m);top:clamp(50px,7.4cqh,64px);width:auto}
  .t14-kick{display:none}
  .t14-h1{margin:0;font-size:clamp(26px,min(10cqw,5.2cqh),56px);text-shadow:none}
  .t14-label{margin-top:8px;padding:0;width:auto;background:none;box-shadow:none}
  .t14-sub{font-size:14px;line-height:1.35;max-width:none}
  .t14-cta{margin-top:8px;gap:14px}
  .t14 .t14-btn{height:44px;font-size:15px}
  .t14 .t14-link{display:none}
  .t14-kit{display:block;left:var(--m);right:var(--m);bottom:clamp(8px,1.4cqh,14px);padding:8px 10px 6px}
  .t14-kit header b{font-size:12px}
  .t14-pots{grid-template-columns:repeat(9,1fr);gap:2px;margin-top:4px}
  .t14-pot{min-height:44px;justify-content:center}
  .t14-pot i{width:26px;height:26px}
  .t14-hint{display:none}
}
@container (max-aspect-ratio:20/23) and (max-height:720px){.t14-cta{display:none}}
@container (max-aspect-ratio:20/23) and (max-height:620px){
  .t14-label{display:none}
  .t14-kit header{display:none}
  .t14-pots{margin-top:0}
  .t14-pot:nth-child(n+10){display:none}
}
`

export default function Demo() {
  const [p, setP] = useState<KitProgress>({ painted: 0, total: 0, done: [], brush: -1 })

  const pct = p.total ? Math.round((p.painted / p.total) * 100) : 0
  return (
    <ByNumbers
      kit={KIT}
      regions={regions}
      lines={lines}
      photo={photo}
      colors={[CREAM, SLATE]}
      intro={INTRO}
      focusX={0.5}
      tallInset={[0.28, 0.2]}
      onProgress={setP}
      className="t14"
    >
      <style>{CSS}</style>
      <div
        role="img"
        aria-label="A paint-by-numbers canvas of a woman in an orange coat with a suitcase on a seaside railway platform, beside a cream train with a red stripe"
        style={{ position: "absolute", inset: 0 }}
      />
      <header className="t14-top">
        <a className="t14-mark" href="#top" aria-label="Tela 14, home">
          <i aria-hidden="true">14</i>
          <b>Tela 14</b>
          <span className="t14-mono">Milano</span>
        </a>
        <nav className="t14-nav t14-mono" aria-label="Main">
          <a href="#kits">Kits</a>
          <a href="#how">How it works</a>
          <a href="#paints">Paints and brushes</a>
          <a href="#gift">Gift a kit</a>
        </nav>
        <a className="t14-bag t14-mono" href="#bag">
          Bag 0
        </a>
      </header>

      <section className="t14-hero">
        <p className="t14-kick t14-mono" style={{ margin: 0 }}>
          <span>14</span>Kit nº 14 · Platform, Ligurian coast
        </p>
        <h2 className="t14-h1">Paint the trip you took.</h2>
        <div className="t14-label">
          <p className="t14-sub">
            Your photo on 50 × 70 canvas, 18 numbered colours, brushes included. Four evenings.
          </p>
          <div className="t14-cta">
            <a className="t14-btn" href="#send">
              Send a photo, 49 € <em aria-hidden="true">→</em>
            </a>
            <a className="t14-link" href="#finished">
              See finished kits
            </a>
          </div>
        </div>
      </section>

      <aside className="t14-kit" aria-label="Paints in this kit">
        <header>
          <b className="t14-fine">18 acrylics, numbered</b>
          <b className="t14-touch">Drag to paint · tap to finish</b>
          <span className="t14-mono">
            {p.painted}/{p.total || 76} areas · {pct}%
          </span>
        </header>
        <div className="t14-pots">
          {KIT.palette.map((c, i) => (
            <span
              key={i}
              className={["t14-pot", p.brush === i && "on", p.done[i] && "done"]
                .filter(Boolean)
                .join(" ")}
            >
              <i style={{ background: `rgb(${c.map((v) => Math.round(v * 255)).join(",")})` }} />
              <small>{i + 1}</small>
            </span>
          ))}
        </div>
      </aside>

      <p className="t14-hint t14-mono" aria-hidden="true" style={{ margin: 0 }}>
        <i />
        <span className="t14-fine">Move to paint · click to finish the kit</span>
        <span className="t14-touch">Drag to paint · tap to finish the kit</span>
      </p>
    </ByNumbers>
  )
}
