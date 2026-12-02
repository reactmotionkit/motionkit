"use client"

import { useState } from "react"
import { AsBuilt } from "@/components/effects/as-built"

const city = "/effects/future-city.webp"

// Atelier Nord: an invented civic architecture studio. The hero photograph turns back into
// its own drawing where the hand passes.
const CHALK = "oklch(0.96 0.01 90)"

const DEEP = "oklch(0.19 0.07 262)"
const AMBER = "oklch(0.82 0.14 70)"
const SANS = `"Helvetica Neue",Helvetica,Arial,ui-sans-serif,sans-serif`
const MONO = `ui-monospace,"SF Mono",Menlo,Consolas,monospace`

const CSS = `
.an{width:100%;height:100cqh;color:${CHALK};font-family:${SANS};-webkit-font-smoothing:antialiased;cursor:crosshair}
.an *{box-sizing:border-box}
.an-page{position:relative;z-index:1;height:100%;display:grid;grid-template-rows:auto 1fr auto;
  padding:clamp(18px,2.4cqw,34px) clamp(16px,4.4cqw,64px) clamp(18px,2.6cqw,34px);pointer-events:none}
.an-page a,.an-page button{pointer-events:auto}
.an-mono{font:500 11px/1.4 ${MONO};letter-spacing:.12em;text-transform:uppercase}
.an-top{display:flex;align-items:center;justify-content:space-between;gap:24px}
.an .an-mark{display:flex;align-items:center;gap:12px;color:${CHALK};text-decoration:none;font:500 17px/1 ${SANS};letter-spacing:-.01em}
.an-mark svg{display:block}
.an-nav{display:flex;gap:clamp(18px,2.6cqw,40px)}
.an .an-nav a{color:${CHALK};text-decoration:none;padding-bottom:4px;
  background:linear-gradient(currentColor,currentColor) 0 100%/0 1px no-repeat;transition:background-size .45s cubic-bezier(.2,.8,.2,1)}
.an .an-nav a:hover{background-size:100% 1px}
.an-hero{align-self:end;padding-bottom:clamp(14px,2.2cqh,26px)}
.an-kicker{margin:0 0 clamp(14px,2.4cqh,24px);display:flex;gap:14px;align-items:center}
.an-kicker i{display:block;width:28px;height:1px;background:currentColor}
.an-h1{margin:0;font:400 clamp(30px,7cqw,128px)/.9 ${SANS};letter-spacing:-.048em;max-width:8.2em;
  text-shadow:0 2px 40px oklch(0.19 0.07 262 / .45)}
.an-foot{display:grid;grid-template-columns:minmax(0,1fr) auto auto;gap:24px clamp(24px,4cqw,64px);align-items:end;
  padding-top:clamp(16px,2.6cqh,28px)}
.an-sub{margin:0;max-width:44ch;font-size:clamp(15px,1.12cqw,17px);line-height:1.45}
.an .an-btn{display:inline-flex;align-items:center;gap:14px;height:48px;padding:0 22px;border-radius:999px;
  background:${CHALK};color:${DEEP};font:500 15px/1 ${SANS};letter-spacing:-.005em;text-decoration:none;white-space:nowrap;
  transition:background-color .25s, transform .25s cubic-bezier(.2,.8,.2,1)}
.an .an-btn:hover{background:oklch(1 0 0)}
.an .an-btn:active{transform:translateY(1px)}
.an-btn svg{transition:transform .35s cubic-bezier(.2,.8,.2,1)}
.an-btn:hover svg{transform:translateX(4px)}
.an a:focus-visible{outline:2px solid ${AMBER};outline-offset:4px;border-radius:4px}
.an .an-btn:focus-visible{border-radius:999px}
.an-block{display:grid;grid-template-columns:auto auto;border:1px solid oklch(0.96 0.01 90 / .7);min-width:300px;
  background:oklch(0.19 0.07 262 / .35);backdrop-filter:blur(2px)}
.an-block>div{padding:7px 10px;border-left:1px solid oklch(0.96 0.01 90 / .7)}
.an-block>div:nth-child(odd){border-left:0}
.an-block>div:nth-child(n+3){border-top:1px solid oklch(0.96 0.01 90 / .7)}
.an-block span{display:block;font-size:9px;opacity:.78;letter-spacing:.14em}
.an-block b{font-weight:500}
.an-state{grid-column:1/-1;display:flex;justify-content:space-between;gap:12px}
.an-state b{color:${AMBER}}
@container (max-width:900px){
  .an-nav{display:none}
  .an-foot{grid-template-columns:1fr}
  .an-block{display:none}
  .an-page::before{content:"";position:absolute;z-index:-1;left:0;right:0;bottom:0;height:58%;pointer-events:none;
    background:linear-gradient(to top,${DEEP} 58%,color-mix(in oklab,${DEEP} 70%,transparent) 82%,transparent)}
  .an-h1{max-width:none}
}
@container (min-width:560px) and (max-width:900px){
  .an .an-btn{justify-self:start}
}
@container (max-height:560px){
  .an-block,.an-kicker,.an-sub{display:none}
  .an-foot{padding-top:10px}
}
@container (max-height:400px){
  .an-top span{display:none}
  .an-h1{font-size:clamp(24px,5cqw,40px)}
}
@media (hover:none){.an-state{display:none}}
`

export default function Demo() {
  const [held, setHeld] = useState(false)
  return (
    <AsBuilt image={city} className="an" onHoldChange={setHeld}>
      <style>{CSS}</style>
      <div className="an-page">
        <header className="an-top">
          <a className="an-mark" href="#/as-built" aria-label="Atelier Nord, home">
            <svg width="26" height="26" viewBox="0 0 26 26" fill="none" aria-hidden="true">
              <circle cx="13" cy="13" r="12" stroke="currentColor" />
              <path d="M1 13h24M13 1v24" stroke="currentColor" strokeWidth=".75" />
              <path d="M13 1 25 13" stroke="currentColor" />
            </svg>
            Atelier Nord
          </a>
          <nav className="an-nav an-mono" aria-label="Main">
            <a href="#/as-built">Work</a>
            <a href="#/as-built">Practice</a>
            <a href="#/as-built">Competitions</a>
            <a href="#/as-built">Contact</a>
          </nav>
          <span className="an-mono">Oslo · Turin</span>
        </header>

        <section className="an-hero" aria-labelledby="an-h1">
          <p className="an-kicker an-mono">
            <i aria-hidden="true" />
            Civic architecture, since 2009
          </p>
          <h2 id="an-h1" className="an-h1">
            Drawn before it is built.
          </h2>
        </section>

        <footer className="an-foot">
          <p className="an-sub">
            Atelier Nord designs transit halls, libraries and the streets between them. Every
            project starts as one line.
          </p>
          <a className="an-btn" href="#/as-built">
            Selected work
            <svg width="16" height="10" viewBox="0 0 16 10" fill="none" aria-hidden="true">
              <path d="M0 5h14M10 1l4 4-4 4" stroke="currentColor" strokeWidth="1.4" />
            </svg>
          </a>
          <div className="an-block an-mono" aria-live="polite">
            <div>
              <span>Project</span>
              <b>North terrace</b>
            </div>
            <div>
              <span>Sheet</span>
              <b>A-01 · Rev C</b>
            </div>
            <div>
              <span>View</span>
              <b>Elevation</b>
            </div>
            <div>
              <span>Scale</span>
              <b>1 : 500</b>
            </div>
            <div className="an-state">
              <b>{held ? "Held" : "Drawing"}</b>
              <span style={{ fontSize: 10 }}>
                {held ? "Click to release" : "Hold still · click to keep"}
              </span>
            </div>
          </div>
        </footer>
      </div>
    </AsBuilt>
  )
}
