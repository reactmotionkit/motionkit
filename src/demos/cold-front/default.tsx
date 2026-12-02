"use client"

import { useEffect, useRef, useState } from "react"
import { ColdFront } from "@/components/effects/cold-front"

const summer = "/effects/cold-front-summer.webp"
const winter = "/effects/cold-front-winter.webp"

// Hotel Sattel: an invented twenty-room hotel at 1 900 m in the Engadin. The snowline comes down
// the mountain as the hero passes; a card reads the snowline and the date as you scroll. On touch
// it comes down by itself: a tap forces a season, a horizontal drag moves it.
const LARCH = "oklch(0.72 0.12 75)"
const SNOW = "oklch(0.97 0.005 90)"
const SPRUCE = "oklch(0.25 0.04 170)"
const SERIF = `"Iowan Old Style","Palatino Linotype",Palatino,"Book Antiqua",Georgia,serif`
const SANS = `ui-sans-serif,-apple-system,"Helvetica Neue",Arial,sans-serif`
const MONO = `ui-monospace,"SF Mono",Menlo,Consolas,monospace`

const CSS = `
.hs{color:${SPRUCE};font-family:${SANS};background:${SNOW}}
.hs *{box-sizing:border-box}
.hs-pad{padding-inline:clamp(16px,4.4cqw,72px)}
.hs-mono{font:500 11.5px/1.4 ${MONO};letter-spacing:.12em;text-transform:uppercase}
.hs-hero{position:absolute;inset:0;display:flex;flex-direction:column;padding-block:clamp(18px,2.6cqw,34px)}
.hs-top{display:flex;align-items:center;justify-content:space-between;gap:20px}
.hs .hs-mark{font:600 21px/1 ${SERIF};letter-spacing:-.01em;text-decoration:none;color:${SPRUCE};display:flex;align-items:baseline;gap:10px}
.hs-mark small{font:500 11px/1 ${MONO};letter-spacing:.12em}
.hs-nav{display:flex;gap:clamp(18px,2.6cqw,40px)}
.hs .hs-nav a{color:${SPRUCE};text-decoration:none;padding-bottom:3px;background:linear-gradient(currentColor,currentColor) 0 100%/0 1.5px no-repeat;transition:background-size .4s cubic-bezier(.2,.8,.2,1)}
.hs .hs-nav a:hover{background-size:100% 1.5px}
.hs .hs-btn{display:inline-flex;align-items:center;justify-content:center;height:48px;padding:0 24px;border-radius:999px;background:${SPRUCE};color:${SNOW};font:600 15px/1 ${SANS};letter-spacing:.01em;text-decoration:none;white-space:nowrap;transition:transform .3s cubic-bezier(.2,.8,.2,1),background .3s}
.hs .hs-btn:hover{transform:translateY(-1px);background:oklch(0.31 0.05 170)}
.hs .hs-btn.sm{height:38px;padding:0 18px;font-size:13px}
.hs a:focus-visible{outline:2px solid ${LARCH};outline-offset:4px;border-radius:6px}
.hs .hs-btn:focus-visible{border-radius:999px}
.hs-h1{text-shadow:0 0 30px oklch(0.97 0.005 90 / .35);margin:clamp(30px,7.5cqh,84px) 0 0;font:500 clamp(30px,min(7cqw,13cqh),124px)/.9 ${SERIF};letter-spacing:-.035em;max-width:7.4em}
.hs-h1 em{font-style:italic;font-weight:400}
.hs-sub{text-shadow:0 0 14px oklch(0.97 0.005 90 / .9),0 0 4px oklch(0.97 0.005 90 / .7);margin:clamp(20px,3.2cqh,34px) 0 0;max-width:30ch;font-size:clamp(16px,1.25cqw,18.5px);line-height:1.45;font-weight:500;text-wrap:pretty}
.hs-cta{display:flex;align-items:center;gap:22px;margin-top:22px}
.hs .hs-link{color:${SPRUCE};font:600 15px/1 ${SANS};text-decoration:underline;text-decoration-thickness:1.5px;text-underline-offset:6px}
.hs-card{position:absolute;right:clamp(16px,4.4cqw,72px);bottom:clamp(18px,4cqh,40px);width:min(300px,calc(100% - 32px));
  background:${SPRUCE};color:${SNOW};border-radius:14px;padding:18px 20px 16px;box-shadow:0 18px 50px -18px oklch(0.2 0.04 170 / .55)}
.hs-card .row{display:flex;justify-content:space-between;align-items:baseline;gap:12px}
.hs-card .lbl{opacity:.78}
.hs-alt{font:500 44px/1 ${SERIF};letter-spacing:-.02em;color:${LARCH};font-variant-numeric:tabular-nums;margin:10px 0 12px}
.hs-alt small{font-size:20px;margin-left:4px;color:${SNOW};opacity:.8}
.hs-gauge{position:relative;height:4px;border-radius:2px;background:oklch(0.97 0.005 90 / .16);overflow:hidden;margin-bottom:12px}
.hs-gauge i{position:absolute;inset:0;transform-origin:0 50%;background:${SNOW};transform:scaleX(var(--cf-p,0))}
.hs-hint{font:500 13px/1.35 ${SANS};opacity:.86}

.hs-seasons{padding-block:clamp(64px,9cqw,128px) clamp(40px,5cqw,72px);display:grid;grid-template-columns:minmax(0,1.05fr) minmax(0,1fr) minmax(0,1fr);gap:40px clamp(28px,4cqw,64px)}
.hs-h2{margin:14px 0 0;font:500 clamp(36px,4.2cqw,68px)/.95 ${SERIF};letter-spacing:-.03em;text-wrap:balance}
.hs-col h3{margin:0 0 18px;display:flex;justify-content:space-between;align-items:baseline;padding-bottom:14px;border-bottom:1.5px solid ${SPRUCE};font:600 22px/1.1 ${SERIF};letter-spacing:-.01em}
.hs-col h3 span{color:oklch(0.5 0.1 70)}
.hs-col ul{list-style:none;margin:0;padding:0}
.hs-col li{display:grid;grid-template-columns:28px 1fr;padding:12px 0;font-size:16px;line-height:1.45}
.hs-col li+li{border-top:1px solid oklch(0.25 0.04 170 / .14)}
.hs-col li b{font:500 12px/1.9 ${MONO};color:oklch(0.5 0.1 70)}
.hs-foot{display:flex;flex-wrap:wrap;gap:12px 32px;justify-content:space-between;padding-block:28px 40px;border-top:1px solid oklch(0.25 0.04 170 / .18)}

@container (min-width:861px){
  .hs .hs-link{padding:7px 12px;margin-left:-12px;border-radius:999px;background:oklch(0.97 0.005 90 / .78);text-underline-offset:4px}
}
@container (max-width:360px){
  .hs-mark small{display:none}
}
@container (max-width:860px){
  .hs-nav{display:none}
  .hs-seasons{grid-template-columns:1fr}
  .hs-card{width:auto;left:16px;right:16px}
  .hs-hero{background:linear-gradient(oklch(0.97 0.005 90 / .86),oklch(0.97 0.005 90 / .66) 48%,oklch(0.97 0.005 90 / 0) 74%)}
  .hs-h1{font-size:clamp(34px,10.4cqw,46px);margin-top:clamp(14px,4cqh,30px)}
  .hs-sub{font-size:15px;margin-top:12px}
  .hs-cta{gap:18px}
  .hs .hs-link{display:inline-flex;align-items:center;min-height:44px}
}
@container (max-height:560px){
  .hs-sub,.hs-link,.hs-hint{display:none}
  .hs-h1{margin-top:clamp(10px,4cqh,30px)}
  .hs-alt{font-size:32px;margin:6px 0 8px}
  .hs-gauge{margin-bottom:0}
}
@container (max-height:380px){
  .hs-card{display:none}
  .hs-cta{margin-top:12px}
}
`

const MONTHS = ["Sep", "Oct", "Nov", "Dec", "Jan"]

// The ridge mask of the two photographs in this demo. Customers pass their own or leave it out.
const SKY_MASK =
  "data:image/png;base64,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"

function useNoHover() {
  const [noHover, setNoHover] = useState(false)
  useEffect(() => {
    const mq = window.matchMedia("(hover: none)")
    const on = () => {
      setNoHover(mq.matches)
    }
    on()
    mq.addEventListener("change", on)
    return () => {
      mq.removeEventListener("change", on)
    }
  }, [])
  return noHover
}

export default function Demo() {
  const noHover = useNoHover()
  const altRef = useRef<HTMLSpanElement>(null)
  const dateRef = useRef<HTMLSpanElement>(null)
  const hintRef = useRef<HTMLSpanElement>(null)
  const lastRef = useRef("")
  const onProgress = (p: number) => {
    const m = Math.round((2960 - p * 1060) / 10) * 10
    // 24 Sep to 12 Jan, roughly 110 days
    const day = Math.round(p * 110)
    const d = new Date(2026, 8, 24 + day)
    const date = `${d.getDate()} ${MONTHS[(d.getMonth() + 4) % 12] ?? ""}`
    const hint =
      p > 0.97
        ? "Snowed in. Ski room open."
        : p > 0.55
          ? noHover
            ? "The meadow is under. Tap for summer."
            : "The meadow is under. Keep going."
          : noHover
            ? "Tap to bring the winter down."
            : "Scroll to bring the winter down."
    const key = `${m}|${date}|${hint}`
    if (key === lastRef.current) return
    lastRef.current = key
    if (altRef.current) altRef.current.textContent = m.toLocaleString("en-US").replace(",", " ")
    if (dateRef.current) dateRef.current.textContent = date
    if (hintRef.current) hintRef.current.textContent = hint
  }
  return (
    <div className="hs">
      <style>{CSS}</style>
      <ColdFront
        summerImage={summer}
        winterImage={winter}
        skyMask={SKY_MASK}
        onProgress={onProgress}
      >
        <div className="hs-hero hs-pad">
          <header className="hs-top">
            <a className="hs-mark" href="#top">
              Hotel Sattel <small>1 900 m</small>
            </a>
            <nav className="hs-nav hs-mono" aria-label="Main">
              <a href="#rooms">Rooms</a>
              <a href="#kitchen">Kitchen</a>
              <a href="#seasons">Seasons</a>
              <a href="#arrive">Getting here</a>
            </nav>
            <a className="hs-btn sm" href="#dates">
              Check dates
            </a>
          </header>
          <h2 className="hs-h1">
            Open in <em>both</em> seasons.
          </h2>
          <p className="hs-sub">
            Larch gold in October, two metres of snow by January. Twenty rooms, one kitchen,
            breakfast until eleven.
          </p>
          <div className="hs-cta">
            <a className="hs-btn" href="#dates">
              Check dates
            </a>
            <a className="hs-link" href="#rooms">
              See the rooms
            </a>
          </div>
        </div>
        <aside className="hs-card" aria-live="off">
          <div className="row hs-mono">
            <span className="lbl">Snowline</span>
            <span ref={dateRef}>24 Sep</span>
          </div>
          <p className="hs-alt">
            <span ref={altRef}>2 960</span>
            <small>m</small>
          </p>
          <div className="hs-gauge" aria-hidden="true">
            <i />
          </div>
          <span className="hs-hint" ref={hintRef}>
            Scroll to bring the winter down.
          </span>
        </aside>
      </ColdFront>

      <section className="hs-seasons hs-pad" id="seasons">
        <div>
          <p className="hs-mono">Two seasons, one house</p>
          <h2 className="hs-h2">We close twice a year, for the mud.</h2>
        </div>
        <div className="hs-col">
          <h3>
            Summer <span className="hs-mono">20 Jun – 18 Oct</span>
          </h3>
          <ul>
            <li>
              <b>01</b>Larch trails from the door, the lake in two hours.
            </li>
            <li>
              <b>02</b>Breakfast on the terrace until eleven.
            </li>
            <li>
              <b>03</b>Rooms from CHF 240, half board.
            </li>
          </ul>
        </div>
        <div className="hs-col">
          <h3>
            Winter <span className="hs-mono">18 Dec – 12 Apr</span>
          </h3>
          <ul>
            <li>
              <b>01</b>Skis on at the door, the cross-country track below.
            </li>
            <li>
              <b>02</b>A sauna in the old hayloft.
            </li>
            <li>
              <b>03</b>Rooms from CHF 310, half board.
            </li>
          </ul>
        </div>
      </section>
      <footer className="hs-foot hs-pad hs-mono">
        <span>Hotel Sattel · Engadin · 1 900 m</span>
        <span>Twenty rooms · one kitchen</span>
        <a href="#top" style={{ color: SPRUCE }}>
          Back to the top
        </a>
      </footer>
    </div>
  )
}
