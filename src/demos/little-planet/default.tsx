"use client"

import { useState } from "react"
import { LittlePlanet } from "@/components/effects/little-planet"

const chora = "/effects/chora-nadir.webp"

// Kyma: an invented morning ferry between the small Cyclades. The hero is one drone photograph
// of a chora, folded into a planet that turns under the hand.
const COBALT = "oklch(0.42 0.14 255)"
const DEEP = "oklch(0.33 0.13 258)"
const CHALK = "oklch(0.96 0.01 90)"
const TERRA = "oklch(0.68 0.13 45)"
const SANS = `"Helvetica Neue","Neue Haas Grotesk Display",Helvetica,Arial,ui-sans-serif,sans-serif`
const MONO = `ui-monospace,"SF Mono",Menlo,Consolas,monospace`

const CSS = `
.ky{position:relative;width:100%;height:100cqh;background:${COBALT};color:${CHALK};font-family:${SANS}}
.ky *{box-sizing:border-box}
.ky-ui{position:absolute;inset:0;display:flex;flex-direction:column;padding:clamp(18px,2.6cqw,36px) clamp(16px,4cqw,64px);pointer-events:none}
.ky-ui a,.ky-ui button{pointer-events:auto}
.ky-top{display:flex;align-items:center;justify-content:space-between;gap:20px}
.ky-mark{display:flex;align-items:center;gap:10px;color:${CHALK};text-decoration:none;font:700 22px/1 ${SANS};letter-spacing:-.04em}
.ky-mark i{position:relative;width:20px;height:20px;border-radius:50%;background:${CHALK};overflow:hidden}
.ky-mark i::after{content:"";position:absolute;left:-3px;right:-3px;bottom:-2px;height:9px;border-radius:50% 50% 0 0;background:${COBALT}}
.ky-nav{display:flex;gap:clamp(18px,2.6cqw,40px);font:500 12px/1 ${MONO};letter-spacing:.12em;text-transform:uppercase}
.ky-nav a,.ky-lang{color:${CHALK};text-decoration:none;padding-bottom:3px;background:linear-gradient(${CHALK},${CHALK}) 0 100%/0 1.5px no-repeat;transition:background-size .4s cubic-bezier(.2,.8,.2,1)}
.ky-nav a:hover,.ky-lang:hover{background-size:100% 1.5px}
.ky-lang{font:500 12px/1 ${MONO};letter-spacing:.12em}
.ky-hero{margin-top:auto;margin-bottom:auto;max-width:min(46cqw,640px)}
.ky-kicker{display:flex;align-items:center;gap:14px;margin:0 0 26px;font:500 12px/1 ${MONO};letter-spacing:.14em;text-transform:uppercase}
.ky-kicker b{width:8px;height:8px;border-radius:50%;background:${TERRA}}
.ky-h1{margin:0;font-weight:700;font-size:clamp(22px,7cqw,124px);line-height:.9;letter-spacing:-.05em;text-wrap:balance}
.ky-h1 span{display:block}
.ky-sub{margin:30px 0 0;max-width:30ch;font-size:clamp(16px,1.25cqw,19px);line-height:1.45;letter-spacing:-.005em;color:color-mix(in oklab,${CHALK} 88%,${COBALT})}
.ky-cta{display:flex;align-items:center;gap:26px;margin-top:34px}
.ky-btn{display:inline-flex;align-items:center;gap:14px;height:52px;padding:0 8px 0 26px;border-radius:999px;border:0;cursor:pointer;
  background:${CHALK};color:${COBALT};font:650 15px/1 ${SANS};letter-spacing:-.005em;text-decoration:none;transition:transform .3s cubic-bezier(.3,1.5,.5,1)}
.ky-btn:hover{transform:translateY(-2px)}
.ky-btn em{display:inline-flex;align-items:center;justify-content:center;width:36px;height:36px;border-radius:50%;background:${COBALT};color:${CHALK};font-style:normal;font-size:16px}
.ky-link{color:${CHALK};font:500 15px/1 ${SANS};text-decoration:underline;text-decoration-thickness:1.5px;text-underline-offset:6px;text-decoration-color:color-mix(in oklab,${CHALK} 45%,transparent);transition:text-decoration-color .3s}
.ky-link:hover{text-decoration-color:${TERRA}}
.ky-btn:focus-visible,.ky-link:focus-visible,.ky-nav a:focus-visible,.ky-mark:focus-visible,.ky-lang:focus-visible{outline:2px solid ${CHALK};outline-offset:4px}
.ky-foot{display:grid;grid-template-columns:repeat(3,minmax(0,1fr)) auto;gap:16px 40px;align-items:end;padding-top:18px;border-top:1px solid color-mix(in oklab,${CHALK} 28%,transparent);max-width:min(52cqw,760px)}
.ky-foot div{font:500 11px/1.5 ${MONO};letter-spacing:.1em;text-transform:uppercase;color:color-mix(in oklab,${CHALK} 70%,${COBALT})}
.ky-foot strong{display:block;margin-top:6px;font:600 16px/1.2 ${SANS};letter-spacing:-.01em;text-transform:none;color:${CHALK}}
.ky-tag{position:absolute;right:clamp(16px,4cqw,64px);bottom:clamp(18px,2.6cqw,36px);text-align:right;font:500 11px/1.6 ${MONO};letter-spacing:.12em;text-transform:uppercase;color:color-mix(in oklab,${CHALK} 72%,${COBALT})}
.ky-tag b{font-weight:500;color:${CHALK}}
.ky-touch{display:none}
@media (hover:none){.ky-fine{display:none}.ky-touch{display:inline}}
@container (max-width:720px){
  .ky-nav,.ky-foot,.ky-tag{display:none}
  .ky-hero{max-width:none;margin-top:auto;margin-bottom:8px}
  .ky-h1{font-size:clamp(24px,12cqw,64px)}
  .ky-sub{margin-top:18px}
}
@container (max-height:480px){
  .ky-sub,.ky-foot,.ky-tag{display:none}
  .ky-hero{max-width:56%}
  .ky-kicker{margin-bottom:10px}
  .ky-cta{margin-top:14px}
}
@container (max-width:720px) and (max-height:520px){
  .ky-kicker,.ky-link{display:none}
  .ky-hero{max-width:none}
  .ky-h1{font-size:9.5cqw}
  .ky-cta{margin-top:12px}
  .ky-btn{height:44px}
}
@container (max-height:300px){
  .ky-kicker,.ky-link,.ky-nav{display:none}
  .ky-h1{font-size:clamp(18px,7cqw,30px)}
  .ky-btn{height:44px}
}
`

export default function Demo() {
  const [planet, setPlanet] = useState(true)
  return (
    <div className="ky">
      <style>{CSS}</style>
      <LittlePlanet
        src={chora}
        colors={[COBALT, DEEP]}
        pole={[0.5, 0.52]}
        center={[0.71, 0.5]}
        onFoldChange={setPlanet}
      >
        <div className="ky-ui">
          <header className="ky-top">
            <a className="ky-mark" href="#/little-planet">
              <i aria-hidden />
              Kyma
            </a>
            <nav className="ky-nav" aria-label="Main">
              <a href="#/little-planet">Routes</a>
              <a href="#/little-planet">Timetable</a>
              <a href="#/little-planet">Island pass</a>
              <a href="#/little-planet">On board</a>
            </nav>
            <a className="ky-lang" href="#/little-planet">
              EN / ΕΛ
            </a>
          </header>

          <section className="ky-hero">
            <p className="ky-kicker">
              <b aria-hidden />
              Season 2027 · 1 June to 15 October
            </p>
            <h2 className="ky-h1">
              <span>Nine islands.</span>
              <span>One ticket.</span>
            </h2>
            <p className="ky-sub">
              Kyma sails every morning from June to October. Buy once, hop as you like, come back
              when you want.
            </p>
            <div className="ky-cta">
              <a className="ky-btn" href="#/little-planet">
                Timetable
                <em aria-hidden>→</em>
              </a>
              <a className="ky-link" href="#/little-planet">
                Island pass from €148
              </a>
            </div>
          </section>

          <footer className="ky-foot">
            <div>
              First sailing
              <strong>07:10 Naxos</strong>
            </div>
            <div>
              Last arrival
              <strong>19:45 Amorgos</strong>
            </div>
            <div>
              Pass valid
              <strong>14 days</strong>
            </div>
          </footer>
        </div>
        <p className="ky-tag" aria-live="polite">
          <b>Chora, from 120 m</b>
          <br />
          <span className="ky-fine">
            {planet ? "Move to turn it · click to unfold" : "Click to fold it back"}
          </span>
          <span className="ky-touch">
            {planet ? "Drag to turn it · tap to unfold" : "Tap to fold it back"}
          </span>
        </p>
      </LittlePlanet>
    </div>
  )
}
