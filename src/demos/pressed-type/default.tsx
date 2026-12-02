"use client"

import { PressedType } from "@/components/effects/pressed-type"

// Flat print on the stock: deep ink (about 5:1 on the plate, AA) and a cream on ink action.
const ink = "oklch(0.2 0.045 30)"
const cream = "oklch(0.96 0.02 85)"
const sans =
  'ui-sans-serif, system-ui, -apple-system, "Segoe UI", "Helvetica Neue", Arial, sans-serif'
const mono = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace'

export default function Demo() {
  return (
    <PressedType
      style={{
        position: "relative",
        width: "100%",
        height: "100cqh",
        color: ink,
        fontFamily: sans,
      }}
    >
      <style>
        {
          "@container (max-height:440px){.pt-foot{display:none!important}}@container (max-width:640px) and (max-height:600px){.pt-foot{display:none!important}}"
        }
      </style>
      <h2 style={srOnly}>404: page not found</h2>
      <header style={bar}>
        <span style={kicker}>Error 404 · Not found</span>
        <nav style={{ display: "flex", gap: 22 }}>
          <a href="#/" style={navLink}>
            Docs
          </a>
          <a href="#/" style={navLink}>
            Status
          </a>
        </nav>
      </header>
      <main
        style={{
          position: "absolute",
          left: "max(24px, var(--pt-left, 8cqw))",
          right: 24,
          top: "calc(var(--pt-bottom, 61cqh) + clamp(28px, 5cqh, 56px))",
          maxWidth: 440,
        }}
      >
        <p style={copy}>
          This page moved or never existed. The address bar is usually right about the first half.
        </p>
        <a href="#/" style={action}>
          Back to the start
          <span aria-hidden="true" style={{ display: "inline-block", marginLeft: 10 }}>
            →
          </span>
        </a>
      </main>
      <footer className="pt-foot" style={foot}>
        <span>HTTP 404</span>
        <span>The requested address did not match a route</span>
      </footer>
    </PressedType>
  )
}

const srOnly: React.CSSProperties = {
  position: "absolute",
  width: 1,
  height: 1,
  overflow: "hidden",
  clip: "rect(0 0 0 0)",
  whiteSpace: "nowrap",
}
const bar: React.CSSProperties = {
  position: "absolute",
  top: 0,
  left: 0,
  right: 0,
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  padding: "clamp(18px, 3cqw, 32px) clamp(20px, 4cqw, 48px)",
}
const kicker: React.CSSProperties = {
  fontFamily: mono,
  fontSize: 12,
  letterSpacing: "0.14em",
  textTransform: "uppercase",
}
const navLink: React.CSSProperties = {
  fontSize: 14,
  fontWeight: 500,
  textDecoration: "none",
}
const copy: React.CSSProperties = {
  margin: 0,
  fontSize: "clamp(17px, 1.35cqw, 20px)",
  lineHeight: 1.45,
  fontWeight: 500,
  letterSpacing: "-0.01em",
  textWrap: "pretty",
}
const action: React.CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  marginTop: 22,
  padding: "12px 20px",
  borderRadius: 999,
  background: ink,
  color: cream,
  fontSize: 15,
  fontWeight: 600,
  textDecoration: "none",
  boxShadow: "0 1px 0 oklch(1 0 0 / 0.12) inset, 0 10px 24px -12px oklch(0.25 0.06 30 / 0.8)",
}
const foot: React.CSSProperties = {
  position: "absolute",
  left: 0,
  right: 0,
  bottom: 0,
  display: "flex",
  flexWrap: "wrap",
  gap: "6px 24px",
  justifyContent: "space-between",
  padding: "clamp(18px, 3cqw, 28px) clamp(20px, 4cqw, 48px)",
  fontFamily: mono,
  fontSize: 11,
  letterSpacing: "0.12em",
  textTransform: "uppercase",
}
