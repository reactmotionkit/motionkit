"use client"

import { useState } from "react"

import { ShimmerButton } from "@/components/ui/shimmer-button"

const PLANS = [
  { id: "starter", name: "Starter", note: "3 projects, community support", seat: 0 },
  { id: "team", name: "Team", note: "Unlimited projects and roles", seat: 12 },
  { id: "business", name: "Business", note: "SSO, audit log, priority support", seat: 24 },
] as const

type PlanId = (typeof PLANS)[number]["id"]

const MIN_SEATS = 1
const MAX_SEATS = 20

const CARD =
  "w-full max-w-sm rounded-2xl border bg-card text-card-foreground shadow-[0_1px_2px_0_rgb(0_0_0/0.05),0_16px_40px_-20px_rgb(0_0_0/0.3),inset_0_1px_0_0_rgb(255_255_255/0.6)] dark:shadow-[0_1px_2px_0_rgb(0_0_0/0.3),0_16px_40px_-20px_rgb(0_0_0/0.6),inset_0_1px_0_0_rgb(255_255_255/0.06)]"

const STEP =
  "inline-flex size-8 items-center justify-center rounded-lg border bg-background text-sm font-medium transition-colors outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50"

const indexOf = (id: PlanId) => PLANS.findIndex((p) => p.id === id)

export default function ShimmerButtonDemo() {
  const [current, setCurrent] = useState<{ plan: PlanId; seats: number }>({
    plan: "starter",
    seats: 5,
  })
  const [plan, setPlan] = useState<PlanId>("team")
  const [seats, setSeats] = useState(5)
  const [message, setMessage] = useState("Billed monthly, cancel any time")

  const selected = PLANS[indexOf(plan)] ?? PLANS[0]
  const total = selected.seat * seats
  const unchanged = plan === current.plan && seats === current.seats
  const downgrade = indexOf(plan) < indexOf(current.plan)
  const verb = plan === current.plan ? "Update" : downgrade ? "Switch" : "Upgrade"

  return (
    <div className={CARD}>
      <div className="p-4 sm:p-5">
        <p className="text-xs text-muted-foreground">Billing · Workspace plan</p>
        <p className="mt-0.5 text-sm font-semibold">Choose a plan</p>

        <fieldset className="mt-3 space-y-2">
          <legend className="sr-only">Plan</legend>
          {PLANS.map((p) => (
            <label
              key={p.id}
              className="flex cursor-pointer items-center gap-3 rounded-xl border bg-background px-3 py-2.5 transition-[border-color,box-shadow] duration-200 has-checked:border-brand/60 has-checked:shadow-[0_0_0_1px_color-mix(in_oklch,var(--brand)_45%,transparent),0_6px_18px_-10px_color-mix(in_oklch,var(--brand)_60%,transparent)] has-focus-visible:ring-[3px] has-focus-visible:ring-ring/50"
            >
              <input
                type="radio"
                name="shimmer-demo-plan"
                value={p.id}
                checked={plan === p.id}
                onChange={() => {
                  setPlan(p.id)
                }}
                className="size-4 shrink-0 accent-(--brand) outline-none"
              />
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-x-2 text-sm font-medium">
                  {p.name}
                  {p.id === current.plan ? (
                    <span className="rounded-full bg-muted px-1.5 py-px text-[11px] font-medium text-muted-foreground">
                      Current
                    </span>
                  ) : null}
                </span>
                <span className="block text-xs text-muted-foreground">{p.note}</span>
              </span>
              <span className="shrink-0 text-right text-sm font-medium tabular-nums">
                {p.seat === 0 ? "Free" : `€${p.seat}`}
                {p.seat === 0 ? null : (
                  <span className="block text-[11px] font-normal text-muted-foreground">
                    per seat
                  </span>
                )}
              </span>
            </label>
          ))}
        </fieldset>

        <div className="mt-4 flex items-center justify-between gap-3">
          <span id="shimmer-demo-seats" className="text-sm">
            Seats
          </span>
          <div
            className="flex items-center gap-2"
            role="group"
            aria-labelledby="shimmer-demo-seats"
          >
            <button
              type="button"
              aria-label="Remove a seat"
              className={STEP}
              disabled={seats <= MIN_SEATS}
              onClick={() => {
                setSeats((s) => Math.max(MIN_SEATS, s - 1))
              }}
            >
              <span aria-hidden>−</span>
            </button>
            <output aria-live="polite" className="w-6 text-center text-sm font-medium tabular-nums">
              {seats}
            </output>
            <button
              type="button"
              aria-label="Add a seat"
              className={STEP}
              disabled={seats >= MAX_SEATS}
              onClick={() => {
                setSeats((s) => Math.min(MAX_SEATS, s + 1))
              }}
            >
              <span aria-hidden>+</span>
            </button>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t bg-muted/40 px-4 py-3 sm:px-5">
        <p role="status" className="min-w-0 text-xs text-muted-foreground">
          {message}
        </p>
        <ShimmerButton
          className="ml-auto"
          // The monthly total is the cue: more seats or a bigger plan sweeps the light forward,
          // fewer sweeps it back. The button says what the change costs before you commit.
          cue={total}
          disabled={unchanged}
          variant={downgrade ? "neutral" : "brand"}
          onClick={() => {
            setCurrent({ plan, seats })
            setMessage(
              total === 0
                ? `${selected.name} from the next cycle`
                : `${selected.name} active · next invoice €${total}`,
            )
          }}
        >
          {unchanged ? (
            "Current plan"
          ) : (
            <span className="tabular-nums">
              {verb} · {total === 0 ? "Free" : `€${total}/mo`}
            </span>
          )}
        </ShimmerButton>
      </div>
    </div>
  )
}
