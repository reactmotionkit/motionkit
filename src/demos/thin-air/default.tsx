"use client"

import { useEffect, useRef, useState, type ChangeEvent } from "react"
import { ThinAir } from "@/components/effects/thin-air"

const cosmos = "/effects/cosmos-noon.webp"
const sCosmos = "/effects/cosmos-noon-s.webp"
const sPier = "/effects/pier-cobalt-noon-s.webp"
const sBeach = "/effects/beach-umbrella-noon-s.webp"

// Tern, a photo library, on its first day: the library is empty. The headline is the empty
// state; the call to action sits lower left; the whole page is a drop target.
const SHEET = "oklch(93% 0.17 100)"
const INK = "oklch(20% 0.05 280)"
const FUCHSIA = "oklch(62% 0.26 345)"
const SANS = `"Geist","Helvetica Neue",Arial,sans-serif`
const MONO = `"Geist Mono",ui-monospace,"SF Mono",Menlo,monospace`

const GRAIN = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='220' height='220'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 .55 0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E")`

const CSS = `
.tn-zone{display:contents}
.tn{height:100cqh;width:100%;font-family:${SANS};-webkit-font-smoothing:antialiased}
.tn *{box-sizing:border-box}
.tn-grain{position:absolute;inset:0;pointer-events:none;background-image:${GRAIN};opacity:.16;mix-blend-mode:multiply}
.tn-ui{position:absolute;inset:0;display:flex;flex-direction:column;justify-content:space-between;padding:clamp(18px,2.4cqw,36px) clamp(16px,5cqw,80px) clamp(22px,3.4cqw,52px)}
.tn-mono{font:500 12px/1.4 ${MONO};letter-spacing:.06em;text-transform:uppercase}
.tn-top{display:flex;justify-content:space-between;align-items:center;gap:20px}
.tn-lib{display:flex;align-items:center;gap:18px}
.tn-mark{display:flex;align-items:center;gap:9px;font:700 19px/1 ${SANS};letter-spacing:-.03em}
.tn-mark svg{display:block}
.tn-crumb{display:flex;align-items:baseline;gap:10px;padding-left:18px;border-left:1px solid color-mix(in oklab,${INK} 28%,transparent)}
.tn-crumb b{font:500 15px/1 ${SANS};letter-spacing:-.01em}
.tn-count{font-variant-numeric:tabular-nums}
.tn-nav{display:flex;align-items:center;gap:clamp(14px,2.2cqw,32px)}
.tn-nav span[aria-current]{text-decoration:underline;text-decoration-thickness:1px;text-underline-offset:5px}
.tn-me{display:grid;place-items:center;width:30px;height:30px;border-radius:50%;background:${INK};color:${SHEET};font:600 11px/1 ${SANS};letter-spacing:.02em}
.tn-foot{display:flex;justify-content:space-between;align-items:flex-end;gap:32px}
.tn-cta p{margin:0 0 18px;max-width:24ch;font:500 clamp(18px,1.45cqw,22px)/1.25 ${SANS};letter-spacing:-.015em;text-wrap:balance}
.tn-row{display:flex;align-items:center;gap:18px;flex-wrap:wrap}
.tn .tn-btn{display:inline-flex;align-items:center;gap:12px;height:52px;padding:0 24px 0 8px;border:0;border-radius:999px;
  background:${INK};color:${SHEET};font:600 16px/1 ${SANS};letter-spacing:-.005em;cursor:pointer;
  transition:transform .35s cubic-bezier(.3,1.5,.5,1)}
.tn .tn-btn i{position:relative;display:grid;place-items:center;width:36px;height:36px;border-radius:50%;background:${FUCHSIA};color:${SHEET};font-style:normal;
  transition:transform .45s cubic-bezier(.3,1.5,.5,1)}
.tn .tn-btn:hover i{transform:rotate(90deg) scale(1.08)}
.tn .tn-btn:active{transform:scale(.97)}
.tn .tn-btn:focus-visible{outline:2px solid ${INK};outline-offset:4px}
.tn-or{font:400 15px/1.3 ${SANS};letter-spacing:-.005em}
.tn .tn-undo{border:0;background:none;padding:0;color:${INK};font:inherit;text-decoration:underline;text-underline-offset:4px;cursor:pointer}
.tn-spec{list-style:none;margin:0;padding:0;text-align:right;display:grid;gap:7px}
.tn-spec li span{opacity:1}
.tn-drop{position:absolute;inset:12px;border-radius:28px;border:1.5px dashed ${INK};pointer-events:none;opacity:0;transform:scale(1.012);
  transition:opacity .25s,transform .45s cubic-bezier(.3,1.4,.5,1)}
.tn-drop[data-on]{opacity:1;transform:none}
.tn-store{display:flex;align-items:center;gap:10px;font-variant-numeric:tabular-nums}
.tn-store i{position:relative;display:block;width:56px;height:4px;border-radius:2px;background:color-mix(in oklab,${INK} 16%,transparent);overflow:hidden}
.tn-store i b{position:absolute;inset:0;background:${INK};transform-origin:left;transform:scaleX(var(--p,0));transition:transform .9s cubic-bezier(.2,.9,.2,1)}
.tn-recent{display:grid;gap:10px;align-self:flex-end}
.tn-slots{display:flex;gap:10px}
.tn-slot{position:relative;width:clamp(72px,7.4cqw,112px);aspect-ratio:3/2;border-radius:10px;border:1.5px dashed color-mix(in oklab,${INK} 55%,transparent);overflow:hidden}
.tn-slot img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:0;transform:translateY(40%) scale(.9);
  transition:opacity .3s,transform .6s cubic-bezier(.3,1.45,.5,1);transition-delay:var(--d,0s)}
.tn-slot[data-on]{border-style:solid;border-color:${INK}}
.tn-slot[data-on] img{opacity:1;transform:none}
.tn .tn-try{border:0;background:none;padding:0;color:${INK};font:600 15px/1.3 ${SANS};text-decoration:underline;text-decoration-thickness:1.5px;text-underline-offset:4px;cursor:pointer}
.tn .tn-try:focus-visible{outline:2px solid ${INK};outline-offset:3px;border-radius:2px}
@container (max-width:1000px){.tn-recent{display:none}}
.tn-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
@container (max-width:720px){
  .tn-nav span:not(.tn-me){display:none}
  .tn-spec{display:none}
  .tn-crumb b{display:none}
}
@container (max-height:420px){.tn-cta p,.tn-spec,.tn-recent{display:none}.tn .tn-btn{height:44px}}
@container (max-height:520px){.tn-cta p{display:none}}
@media (hover:none){.tn-dropcopy{display:none}}
`

export default function Demo() {
  const [files, setFiles] = useState<string[]>([])
  const [dragging, setDragging] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const depth = useRef(0)
  const zone = useRef<HTMLDivElement>(null)

  const take = (list: FileList | null | undefined) => {
    const imgs = [...(list ?? [])].filter((f) => f.type.startsWith("image/"))
    if (!imgs.length) return
    setFiles((prev) => [...prev, ...imgs.map((f) => URL.createObjectURL(f))])
  }

  // the whole effect is the drop target
  useEffect(() => {
    const el = zone.current
    if (!el) return
    const enter = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes("Files")) return
      e.preventDefault()
      depth.current += 1
      setDragging(true)
    }
    const over = (e: DragEvent) => {
      e.preventDefault()
    }
    const leave = () => {
      depth.current = Math.max(0, depth.current - 1)
      if (!depth.current) setDragging(false)
    }
    const drop = (e: DragEvent) => {
      e.preventDefault()
      depth.current = 0
      setDragging(false)
      take(e.dataTransfer?.files)
    }
    el.addEventListener("dragenter", enter)
    el.addEventListener("dragover", over)
    el.addEventListener("dragleave", leave)
    el.addEventListener("drop", drop)
    return () => {
      el.removeEventListener("dragenter", enter)
      el.removeEventListener("dragover", over)
      el.removeEventListener("dragleave", leave)
      el.removeEventListener("drop", drop)
    }
  }, [])

  const n = files.length
  const reset = () => {
    for (const u of files) if (u.startsWith("blob:")) URL.revokeObjectURL(u)
    setFiles([])
  }
  // the first picture goes into the letters (the samples use the full-size cosmos)
  const letterSrc = files[0] === sCosmos ? cosmos : (files[0] ?? cosmos)
  const used = n ? Math.min(1, 0.02 + n * 0.018) : 0

  return (
    <div ref={zone} className="tn-zone">
      <link
        rel="stylesheet"
        href="https://fonts.googleapis.com/css2?family=Geist:wght@100..900&family=Geist+Mono:wght@400;500&display=swap"
        precedence="default"
      />
      <style>{CSS}</style>
      <ThinAir
        className="tn"
        src={letterSrc}
        full={n > 0}
        lift={dragging ? 0.55 : 0}
        colors={[SHEET, INK]}
      >
        <div className="tn-grain" aria-hidden="true" />
        <div className="tn-drop" data-on={dragging || undefined} aria-hidden="true" />
        <div className="tn-ui">
          <header className="tn-top">
            <div className="tn-lib">
              <span className="tn-mark">
                <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">
                  <circle cx="11" cy="11" r="11" fill={INK} />
                  <path
                    d="M3 13.5 11 6l8 7.5"
                    fill="none"
                    stroke={SHEET}
                    strokeWidth="2.2"
                    strokeLinejoin="round"
                  />
                </svg>
                Tern
              </span>
              <span className="tn-crumb">
                <b>Library</b>
                <span className="tn-mono tn-count" aria-live="polite">
                  {n} {n === 1 ? "photo" : "photos"}
                </span>
              </span>
            </div>
            <nav className="tn-nav tn-mono" aria-label="Library">
              <span aria-current="page">All</span>
              <span>Albums</span>
              <span>Shared</span>
              <span
                className="tn-store"
                aria-label={`Storage: ${n ? `${n * 14} MB` : "0 B"} of 2 TB used`}
              >
                <i aria-hidden="true">
                  <b style={{ ["--p" as string]: used }} />
                </i>
                {n ? `${n * 14} MB` : "0 B"} / 2 TB
              </span>
              <span className="tn-me" aria-label="Your account">
                AL
              </span>
            </nav>
          </header>

          <h2 className="tn-sr">
            {n ? `${n} ${n === 1 ? "photo" : "photos"} in your library` : "Nothing here yet."}
          </h2>

          <footer className="tn-foot">
            <div className="tn-cta">
              <p>
                {n
                  ? `${n === 1 ? "One photo" : `${n} photos`}. This much colour.`
                  : "Add photos. They will have this much colour."}
              </p>
              <div className="tn-row">
                <button type="button" className="tn-btn" onClick={() => input.current?.click()}>
                  <i aria-hidden="true">
                    <svg width="14" height="14" viewBox="0 0 14 14">
                      <path
                        d="M7 1v12M1 7h12"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                      />
                    </svg>
                  </i>
                  {n ? "Add more" : "Add photos"}
                </button>
                {n ? (
                  <button type="button" className="tn-undo tn-or" onClick={reset}>
                    Start over
                  </button>
                ) : (
                  <span className="tn-or">
                    <span className="tn-dropcopy">or drop them anywhere, or </span>
                    <button
                      type="button"
                      className="tn-try"
                      onClick={() => {
                        setFiles([sCosmos, sPier, sBeach])
                      }}
                    >
                      use three samples
                    </button>
                  </span>
                )}
              </div>
              <input
                ref={input}
                type="file"
                accept="image/*"
                multiple
                hidden
                onChange={(e: ChangeEvent<HTMLInputElement>) => {
                  take(e.target.files)
                  e.target.value = ""
                }}
              />
            </div>
            <div className="tn-recent" aria-hidden="true">
              <span className="tn-mono">{n ? `Recent · ${n}` : "Recent · empty"}</span>
              <div className="tn-slots">
                {[0, 1, 2].map((k) => (
                  <span
                    key={k}
                    className="tn-slot"
                    data-on={files[k] ? true : undefined}
                    style={{ ["--d" as string]: `${0.25 + k * 0.12}s` }}
                  >
                    {files[k] && <img src={files[k]} alt="" />}
                  </span>
                ))}
              </div>
            </div>
            <ul className="tn-spec tn-mono">
              <li>JPEG · HEIC · PNG · RAW</li>
              <li>Up to 200 MB each</li>
              <li>Originals kept as shot</li>
            </ul>
          </footer>
        </div>
      </ThinAir>
    </div>
  )
}
