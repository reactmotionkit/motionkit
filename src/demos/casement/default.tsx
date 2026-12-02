"use client"

import { useRef } from "react"
import { Casement, type WindowInfo } from "@/components/effects/casement"

// Lintel: an invented studio that draws plans for small builders, at launch. The page is a cut in
// a wall; the lintel (top bar) and the sill (bottom bar) are the wall in front, flat plaster.
const PLASTER = "oklch(96.5% 0.028 98)"
const INK = "oklch(38% 0.17 265)"
const ULTRA = "oklch(45% 0.2 265)"
const TOMATO = "oklch(62% 0.21 30)"
const COND = `"Avenir Next Condensed","Futura","Helvetica Neue","Arial Narrow",sans-serif`
const SANS = `"Avenir Next","Helvetica Neue",ui-sans-serif,-apple-system,Arial,sans-serif`
const MONO = `ui-monospace,"SF Mono",Menlo,Consolas,monospace`

const CSS = `
.cst{color:${INK};font-family:${SANS}}
.cst *{box-sizing:border-box}
.cst-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.cst-wall{position:absolute;left:0;right:0;z-index:2;background:${PLASTER};padding-inline:clamp(16px,3cqw,44px)}
.cst-top{top:0;height:64px;display:flex;align-items:center;justify-content:space-between;gap:20px;
  border-bottom:1.5px solid color-mix(in oklab, ${INK} 22%, transparent)}
.cst-mark{display:flex;align-items:center;gap:10px;font:800 25px/1 ${COND};letter-spacing:.01em;color:${ULTRA};text-decoration:none}
.cst-mark i{display:block;width:22px;height:14px;border:3px solid ${TOMATO};border-bottom:0;border-radius:2px 2px 0 0}
.cst-nav{display:flex;align-items:center;gap:clamp(16px,2.4cqw,36px)}
.cst-nav a{color:${INK};text-decoration:none;font:500 15px/1 ${SANS};padding-block:6px;
  background:linear-gradient(${TOMATO},${TOMATO}) 0 100%/0 2px no-repeat;transition:background-size .35s cubic-bezier(.2,.8,.2,1)}
.cst-nav a:hover{background-size:100% 2px}
.cst-nav a.cst-in{border:1.5px solid ${INK};border-radius:999px;padding:9px 16px;background:none}
.cst-nav a.cst-in:hover{background:color-mix(in oklab, ${INK} 8%, transparent)}
.cst-bot{bottom:0;padding-block:22px 24px;display:grid;grid-template-columns:minmax(0,1.25fr) auto minmax(0,.9fr);
  gap:20px clamp(24px,4cqw,64px);align-items:center;border-top:1.5px solid color-mix(in oklab, ${INK} 22%, transparent)}
.cst-eyebrow{margin:0 0 8px;font:600 12px/1.3 ${MONO};letter-spacing:.09em;text-transform:uppercase;color:${TOMATO}}
.cst-eyebrow b{color:${INK};font-weight:600}
.cst-lede{margin:0;max-width:44ch;font:500 clamp(17px,1.35cqw,20px)/1.4 ${SANS};letter-spacing:-.005em;text-wrap:pretty}
.cst-cta{display:flex;align-items:center;gap:22px;flex-wrap:wrap}
.cst-btn{display:inline-flex;align-items:center;gap:10px;height:52px;padding:0 26px;border-radius:999px;border:0;
  background:${ULTRA};color:${PLASTER};font:600 16px/1 ${SANS};text-decoration:none;white-space:nowrap;cursor:pointer;
  box-shadow:0 1px 0 color-mix(in oklab, white 30%, transparent) inset,0 10px 24px -12px ${ULTRA};transition:transform .2s cubic-bezier(.2,.8,.2,1),background .2s}
.cst-btn:hover{transform:translateY(-1px);background:oklch(40% 0.2 265)}
.cst-btn:active{transform:translateY(1px)}
.cst-btn span{display:inline-block;transition:transform .25s cubic-bezier(.2,.8,.2,1)}
.cst-btn:hover span{transform:translateX(3px)}
.cst-link{color:${INK};font:500 16px/1 ${SANS};text-decoration:underline;text-decoration-thickness:1.5px;text-underline-offset:6px;text-decoration-color:${TOMATO}}
.cst a:focus-visible,.cst-btn:focus-visible{outline:2px solid ${TOMATO};outline-offset:4px}
.cst-desk{justify-self:end;display:flex;align-items:center;gap:16px}
.cst-map{position:relative;width:132px;flex:none;border:1.5px solid ${INK};border-radius:4px;overflow:hidden;
  background:repeating-linear-gradient(90deg,transparent 0 10px,color-mix(in oklab, ${INK} 9%, transparent) 10px 11px),
  repeating-linear-gradient(0deg,transparent 0 10px,color-mix(in oklab, ${INK} 9%, transparent) 10px 11px)}
.cst-win{position:absolute;left:0;top:0;border:2px solid ${TOMATO};border-radius:2px;background:color-mix(in oklab, ${TOMATO} 16%, transparent);will-change:transform}
.cst-desk p{margin:0;font:500 11.5px/1.5 ${MONO};letter-spacing:.06em;text-transform:uppercase;white-space:nowrap}
.cst-desk p span{display:block;color:${TOMATO}}
@container (max-width:1100px){
  .cst-bot{grid-template-columns:minmax(0,1fr) auto}
  .cst-desk{display:none}
}
@container (max-width:720px){
  .cst-nav a:not(.cst-in){display:none}
  .cst-bot{grid-template-columns:1fr;padding-block:18px 20px;gap:14px}
  .cst-lede{font-size:16px}
  .cst-btn{height:48px;padding:0 22px}
}
.cst-touch{display:none}
@media (hover:none){
  .cst-fine{display:none}
  .cst-touch{display:inline}
}
@container (max-width:760px) and (max-aspect-ratio:9/10){
  .cst-top{height:56px}
  .cst-bot{padding-block:14px 16px;gap:10px}
  .cst-eyebrow{margin-bottom:6px;font-size:11px}
  .cst-lede{font-size:clamp(14px,4cqw,16px);line-height:1.35}
  .cst-cta{gap:10px 16px}
  .cst-btn{height:44px;padding:0 18px;font-size:14px}
  .cst-link{font-size:14px}
}
@container (max-height:520px){
  .cst-eyebrow{display:none}
  .cst-top{height:48px}
  .cst-bot{padding-block:10px 12px;gap:8px}
}
@container (max-height:300px){
  .cst-lede,.cst-link{display:none}
}
`

export default function Demo() {
  const mapRef = useRef<HTMLDivElement>(null)
  const winRef = useRef<HTMLDivElement>(null)
  const posRef = useRef<HTMLSpanElement>(null)
  const last = useRef("")

  const onWindow = (i: WindowInfo) => {
    const map = mapRef.current
    const win = winRef.current
    if (!map || !win) return
    const s = 132 / i.mw
    const key = `${i.mw}x${i.mh}`
    if (key !== last.current) {
      last.current = key
      map.style.height = `${Math.round(i.mh * s)}px`
      win.style.width = `${i.w * s}px`
      win.style.height = `${i.h * s}px`
    }
    win.style.transform = `translate(${(i.x * s).toFixed(1)}px,${(i.y * s).toFixed(1)}px)`
    if (posRef.current) {
      const t = `${Math.round(i.x)}, ${Math.round(i.y)}`
      if (posRef.current.textContent !== t) posRef.current.textContent = t
    }
  }

  return (
    <Casement className="cst" onWindow={onWindow}>
      <style>{CSS}</style>
      <header className="cst-wall cst-top" data-wall="top">
        <a className="cst-mark" href="#top" aria-label="Lintel, home">
          <i aria-hidden="true" />
          Lintel
        </a>
        <nav className="cst-nav" aria-label="Main">
          <a href="#sheets">Sample sheets</a>
          <a href="#pricing">Pricing</a>
          <a href="#builders">For builders</a>
          <a className="cst-in" href="#signin">
            Sign in
          </a>
        </nav>
      </header>

      <main>
        <h2 className="cst-sr">Bigger than the window.</h2>
        <section className="cst-wall cst-bot" data-wall="bottom" aria-label="Launch">
          <div>
            <p className="cst-eyebrow">
              <b>Lintel</b> · plans for small builders · now open
            </p>
            <p className="cst-lede">
              Drawings at 1:50 that keep their scale on any screen.{" "}
              <span className="cst-fine">Drag this window across your desk.</span>
              <span className="cst-touch">Tap the wall to see it at dusk.</span>
            </p>
          </div>
          <div className="cst-cta">
            <a className="cst-btn" href="#start">
              Start a drawing <span aria-hidden="true">→</span>
            </a>
            <a className="cst-link" href="#sheets">
              See a sample sheet
            </a>
          </div>
          <div className="cst-desk" aria-hidden="true">
            <p>
              Your desk
              <span>
                Window at <span ref={posRef} style={{ display: "inline" }} />
              </span>
            </p>
            <div className="cst-map" ref={mapRef} style={{ height: 80 }}>
              <div className="cst-win" ref={winRef} />
            </div>
          </div>
        </section>
      </main>
    </Casement>
  )
}
