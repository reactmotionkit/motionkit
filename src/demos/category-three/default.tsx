"use client"

import { useState } from "react"

import { CategoryThree, type CategoryThreeVariant } from "@/components/sections/category-three"

const sea = "/sections/sea-level-noon.webp"

const FONTS =
  "https://fonts.googleapis.com/css2?family=Azeret+Mono:wght@400;500&family=Instrument+Serif:ital@0;1&family=Onest:wght@400;500;600&display=swap"

const SKY = "oklch(0.97 0.03 90)"
const INK = "oklch(0.22 0.03 262)"

const CSS = `
.pm-root{min-height:100vh;min-height:100dvh;background:${SKY};color:${INK};
  --c3-serif:"Instrument Serif",Georgia,serif;--c3-sans:"Onest",ui-sans-serif,system-ui,sans-serif;
  --c3-mono:"Azeret Mono",ui-monospace,monospace;font-family:var(--c3-sans)}
.pm-nav{position:relative;z-index:2;height:64px;display:flex;align-items:center;justify-content:space-between;gap:20px;
  padding:0 clamp(20px,5vw,72px);font-size:14px}
.pm-mark{display:flex;align-items:center;gap:10px;color:inherit;text-decoration:none}
.pm-mark svg{display:block}
.pm-word{font-family:var(--c3-serif);font-size:24px;letter-spacing:-.005em;line-height:1}
.pm-word i{font-style:italic}
.pm-links{display:flex;gap:30px;list-style:none;margin:0;padding:0}
.pm-links a{color:inherit;text-decoration:none;padding:6px 0;border-bottom:1px solid transparent}
.pm-links a:hover,.pm-links a[aria-current]{border-bottom-color:currentColor}
.pm-bag{display:flex;align-items:center;gap:9px;color:inherit;text-decoration:none}
.pm-bag span{display:grid;place-items:center;min-width:30px;height:18px;padding:0 8px;border-radius:9px;
  background:oklch(0.38 0.15 262);color:oklch(0.95 0.03 88);font-family:var(--c3-mono);font-size:11px;
  box-shadow:inset 0 0 0 2px oklch(0.38 0.15 262),inset 0 0 0 3px oklch(0.95 0.03 88 / .8)}
.pm-nav a:focus-visible{outline:1.5px dashed currentColor;outline-offset:4px}
@media (max-width:860px){.pm-links{display:none}.pm-word{font-size:21px}}
`

// Plein Midi, an optician in Marseille (the default content); the photograph is the demo's.
export const IMAGE = sea

export default function CategoryThreeDemo({ variant }: { variant?: string }) {
  const v = (variant ??
    new URLSearchParams(typeof location === "undefined" ? "" : location.search).get("variant") ??
    "held") as CategoryThreeVariant
  const [bag, setBag] = useState(0)
  return (
    <div className="pm-root">
      <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
      <link rel="stylesheet" href={FONTS} />
      <style>{CSS}</style>
      <header className="pm-nav">
        <a className="pm-mark" href="#home" aria-label="Plein Midi, home">
          <svg width="22" height="26" viewBox="0 0 22 26" aria-hidden="true">
            <circle cx="11" cy="7" r="5.2" fill="currentColor" />
            <path d="M1 21.5h20" stroke="currentColor" strokeWidth="1.4" />
            <path d="M5 24.8h12" stroke="currentColor" strokeWidth="1" opacity=".55" />
          </svg>
          <span className="pm-word">
            Plein <i>Midi</i>
          </span>
        </a>
        <nav aria-label="Main">
          <ul className="pm-links">
            <li>
              <a href="#sun" aria-current="page">
                Sunglasses
              </a>
            </li>
            <li>
              <a href="#optical">Optical</a>
            </li>
            <li>
              <a href="#workshop">Rue Sainte</a>
            </li>
            <li>
              <a href="#repairs">Repairs</a>
            </li>
          </ul>
        </nav>
        <a className="pm-bag" href="#bag" aria-label={`Bag, ${bag} items`}>
          Bag <span>{bag}</span>
        </a>
      </header>
      <CategoryThree
        variant={v}
        image={IMAGE}
        defaultSelection={{ lens: "vert", shape: "panto", bridge: 21 }}
        onBagChange={setBag}
      />
    </div>
  )
}
