"use client"

import { useState } from "react"

import { PlungerButton, type PlungerButtonState } from "@/components/ui/plunger-button"

/* Placeholder flags of a fictional app. The last one fails, to show the error state. */
const FLAGS = [
  { key: "new-checkout", rollout: "25 %", fails: false },
  { key: "search-v2", rollout: "50 %", fails: false },
  { key: "bulk-export", rollout: "10 %", fails: true },
]
const SHIP_MS = 900

const ship = (fails: boolean) =>
  new Promise<void>((resolve, reject) => {
    window.setTimeout(() => {
      if (fails) reject(new Error("Rollout blocked by a failing check"))
      else resolve()
    }, SHIP_MS)
  })

/** A feature flags table: shipping a flag to 100 % takes the quick plunger (600 ms hold). */
export default function PlungerButtonFeatureFlags() {
  const [states, setStates] = useState<Record<string, PlungerButtonState>>({})

  return (
    <section className="w-full max-w-xl min-w-0 rounded-2xl border-2 border-foreground bg-card text-card-foreground">
      <header className="border-b-2 border-border px-4 py-3 sm:px-5">
        <h2 className="text-base font-semibold">Feature flags</h2>
        <p className="text-sm text-muted-foreground">Hold Ship to roll a flag out to everyone.</p>
      </header>
      <ul>
        {FLAGS.map((flag, index) => {
          const state = states[flag.key] ?? "idle"
          return (
            <li
              key={flag.key}
              className={
                index > 0
                  ? "flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-border px-4 py-3 sm:px-5"
                  : "flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3 sm:px-5"
              }
            >
              <div className="min-w-0">
                <p className="font-mono text-sm font-medium">{flag.key}</p>
                <p className="text-xs text-muted-foreground">
                  {state === "done"
                    ? "100 % of users"
                    : state === "error"
                      ? "Blocked: a check is failing"
                      : `${flag.rollout} of users`}
                </p>
              </div>
              <PlungerButton
                data-action={`ship-${flag.key}`}
                preset="quick"
                state={state}
                onStateChange={(next) => {
                  setStates((all) => ({ ...all, [flag.key]: next }))
                }}
                hint={`Hold to ship ${flag.key} to all users, or activate twice. Release early to cancel.`}
                announcements={{
                  running: `Shipping ${flag.key}`,
                  done: `${flag.key} is on for all users`,
                  error: `${flag.key} blocked: a check is failing`,
                }}
                onCommit={() => ship(flag.fails)}
              >
                Ship
              </PlungerButton>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
