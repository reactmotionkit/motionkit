"use client"

import { useState } from "react"

import { SpotlightCard, SpotlightCardGroup } from "@/components/ui/spotlight-card"
import { StatusBadge } from "@/components/ui/status-badge"

const plans = [
  {
    id: "starter",
    name: "Starter",
    price: "€12",
    lines: ["3 workspaces", "Email support", "30-day history"],
  },
  {
    id: "team",
    name: "Team",
    price: "€29",
    lines: ["Unlimited workspaces", "Approval flows", "1-year history"],
  },
  {
    id: "scale",
    name: "Scale",
    price: "€64",
    lines: ["SAML single sign-on", "Audit log export", "Unlimited history"],
  },
] as const

function Check() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" className="size-4 shrink-0 text-foreground">
      <path
        d="m4 8.5 2.5 2.5L12 5.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export default function SpotlightCardPlanDemo() {
  const [plan, setPlan] = useState<string>("team")
  return (
    <div className="w-full max-w-4xl">
      <div className="flex flex-col gap-1">
        <h2 className="text-base font-semibold tracking-tight text-foreground">Billing</h2>
        <p className="text-sm text-muted-foreground">
          Price per member, billed monthly. Change it any time.
        </p>
      </div>
      <SpotlightCardGroup columns={3} className="mt-5">
        {plans.map((p) => {
          const current = p.id === plan
          return (
            <SpotlightCard
              key={p.id}
              layout="plan"
              data-plan={p.id}
              aria-pressed={current}
              onClick={() => {
                setPlan(p.id)
              }}
            >
              <span className="flex items-center justify-between gap-2">
                <SpotlightCard.Title>{p.name}</SpotlightCard.Title>
                {current && (
                  <StatusBadge size="sm" tone="success">
                    Current
                  </StatusBadge>
                )}
              </span>
              <span className="flex items-baseline gap-1">
                <span className="text-3xl font-semibold tracking-tight text-foreground tabular-nums">
                  {p.price}
                </span>
                <span className="text-sm text-muted-foreground">/ member</span>
              </span>
              <span className="mt-2 flex flex-col gap-2">
                {p.lines.map((line) => (
                  <span
                    key={line}
                    className="flex items-center gap-2 text-sm text-muted-foreground"
                  >
                    <Check />
                    {line}
                  </span>
                ))}
              </span>
            </SpotlightCard>
          )
        })}
      </SpotlightCardGroup>
    </div>
  )
}
