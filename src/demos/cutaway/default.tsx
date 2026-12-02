"use client"

import { Cutaway } from "@/components/effects/cutaway"

const dunes = "/effects/dunes.webp"

const grotesk = '"Helvetica Neue", Helvetica, "Arial Nova", Arial, system-ui, sans-serif'

const css = `
.cw-page{height:100cqh;width:100%;font-family:${grotesk}}
.cw-frame{position:relative;height:100%;display:flex;flex-direction:column;padding:clamp(20px,3.2cqw,48px) clamp(20px,5cqw,80px)}
.cw-bar{display:flex;justify-content:space-between;align-items:baseline;font-size:13px;letter-spacing:.01em}
.cw-bar b{font-weight:600}
.cw-bar span{opacity:1}
.cw-rule{height:1px;background:currentColor;margin-top:14px;opacity:.9}
.cw-h1{margin:0;margin-top:clamp(10px,calc(19.7cqh - 60px),150px);font-weight:700;font-size:clamp(52px,11cqw,232px);line-height:.86;letter-spacing:-.05em}
.cw-h1 span{display:block}
.cw-h1 span:last-child{padding-left:.06em}
.cw-foot{margin-top:auto;display:flex;justify-content:space-between;align-items:flex-end;gap:32px}
.cw-meta{font-size:13px;line-height:1.5;font-variant-numeric:tabular-nums}
.cw-meta div{display:flex;gap:12px}
.cw-meta dt{width:72px}
.cw-meta dd{margin:0;font-weight:600}
.cw-cta{max-width:360px}
.cw-cta p{margin:0 0 20px;font-size:clamp(16px,1.25cqw,19px);line-height:1.4;letter-spacing:-.005em}
.cw-btn{display:inline-flex;align-items:center;gap:14px;height:48px;padding:0 10px 0 22px;border:0;border-radius:999px;background:currentColor;font:600 15px/1 ${grotesk};cursor:pointer}
.cw-btn span{color:var(--cutaway-surface)}
.cw-btn i{display:grid;place-items:center;width:30px;height:30px;border-radius:50%;background:var(--cutaway-surface);color:var(--cutaway-text);font-style:normal;transition:transform .35s cubic-bezier(.3,1.4,.5,1)}
.cw-btn:hover i{transform:translateX(3px) rotate(-45deg)}
.cw-btn:focus-visible{outline:2px solid currentColor;outline-offset:3px}
@container (max-width:640px){
  .cw-h1{font-size:clamp(52px,16.4cqw,88px);margin-top:clamp(20px,4.5cqh,44px)}
  .cw-foot{flex-direction:column-reverse;align-items:stretch;gap:28px}
  .cw-meta{display:none}
  .cw-cta{max-width:none}
}
`

export default function Demo() {
  return (
    <>
      <style>{css}</style>
      <Cutaway className="cw-page" image={dunes} focus={[0.66, 0.42]}>
        <main className="cw-frame">
          <header>
            <div className="cw-bar">
              <b>Release notes</b>
              <span>2.0.0 · General availability</span>
            </div>
            <div className="cw-rule" />
          </header>
          <h2 className="cw-h1">
            <span>Version two</span>
            <span>ships today.</span>
          </h2>
          <div className="cw-foot">
            <dl className="cw-meta">
              <div>
                <dt>Sync</dt>
                <dd>Faster</dd>
              </div>
              <div>
                <dt>Offline</dt>
                <dd>Edit anywhere</dd>
              </div>
              <div>
                <dt>Search</dt>
                <dd>Rebuilt</dd>
              </div>
            </dl>
            <div className="cw-cta">
              <p>
                Faster sync, offline edits and a new search. Free for everyone on the current plan.
              </p>
              <button type="button" className="cw-btn">
                <span>See what changed</span>
                <i aria-hidden>→</i>
              </button>
            </div>
          </div>
        </main>
      </Cutaway>
    </>
  )
}
