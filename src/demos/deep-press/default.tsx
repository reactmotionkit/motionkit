"use client"

import { useState } from "react"

import { DeepPress } from "@/components/effects/deep-press"

// Placeholder release: a fictional product, branch and checks.
const CHECKS = [
  { name: "Build", detail: "2 m 14 s" },
  { name: "Tests", detail: "412 passed" },
  { name: "Migrations", detail: "2 pending" },
]

export default function DeepPressDemo() {
  const [deploys, setDeploys] = useState(0)

  return (
    <div className="grid min-h-svh place-items-center bg-muted/40 p-4 text-foreground">
      <section className="w-full max-w-[420px] rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-6">
        <p className="text-xs font-medium text-muted-foreground">Fattura Nord · Releases</p>
        <h2 className="mt-1 text-lg font-semibold">Deploy main to production</h2>
        <ul className="mt-4 divide-y divide-border border-y border-border">
          {CHECKS.map((check) => (
            <li key={check.name} className="flex items-center justify-between gap-3 py-2.5 text-sm">
              <span>{check.name}</span>
              <span className="text-xs text-muted-foreground tabular-nums">{check.detail}</span>
            </li>
          ))}
        </ul>
        <div className="mt-6 pb-8">
          <DeepPress
            className="w-full"
            confirmLabel="Deploying"
            onConfirm={() => {
              setDeploys((n) => n + 1)
            }}
          >
            Hold to deploy
          </DeepPress>
        </div>
        <p className="text-xs text-muted-foreground" aria-live="polite">
          {deploys === 0 ? "Last deploy 3 days ago" : `${String(deploys)} deploy started just now`}
        </p>
      </section>
    </div>
  )
}
