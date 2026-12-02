"use client"

import { useRef } from "react"

import { Skeleton } from "@/components/ui/skeleton"

import { RefreshIcon, secondaryButton, useSimulatedFetch } from "./_fetch"

/* Neutral covers from the theme's own tokens: no logos, no photos. */
const covers = [
  "bg-[radial-gradient(120%_90%_at_15%_10%,color-mix(in_oklch,var(--primary)_28%,transparent),transparent_60%),linear-gradient(135deg,var(--muted),color-mix(in_oklch,var(--muted-foreground)_25%,var(--muted)))]",
  "bg-[radial-gradient(110%_90%_at_85%_20%,color-mix(in_oklch,var(--primary)_20%,transparent),transparent_55%),linear-gradient(200deg,var(--muted),color-mix(in_oklch,var(--muted-foreground)_30%,var(--muted)))]",
  "bg-[radial-gradient(100%_80%_at_50%_100%,color-mix(in_oklch,var(--primary)_24%,transparent),transparent_60%),linear-gradient(160deg,color-mix(in_oklch,var(--muted-foreground)_20%,var(--muted)),var(--muted))]",
]

const projects = [
  {
    name: "Checkout redesign",
    about: "New address step and saved payment methods, behind a flag.",
    owner: "AN",
    updated: "Updated 2 h ago",
  },
  {
    name: "Seat-based billing",
    about: "Invoices per seat and a proration preview before upgrades.",
    owner: "BE",
    updated: "Updated yesterday",
  },
  {
    name: "First-run onboarding",
    about: "A three-step checklist and the empty states it points to.",
    owner: "CL",
    updated: "Updated 3 days ago",
  },
]

export default function SkeletonCardsDemo() {
  const frame = useRef<HTMLDivElement>(null)
  const { loading, refresh } = useSimulatedFetch(frame)

  return (
    <div ref={frame} className="flex w-full max-w-3xl flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold">Projects</h3>
          <p className="text-xs text-muted-foreground">3 active in this workspace</p>
        </div>
        <button
          type="button"
          data-action="refresh"
          disabled={loading}
          onClick={refresh}
          className={secondaryButton}
        >
          <RefreshIcon spinning={loading} />
          Refresh
        </button>
      </div>
      <Skeleton.Root loading={loading} preset="card" count={3} label="Loading projects">
        {projects.map((project, i) => (
          <Skeleton.CardItem
            key={project.name}
            media={<div className={`aspect-video w-full rounded-[8px] ${covers[i] ?? ""}`} />}
            title={project.name}
            description={project.about}
            footer={
              <span className="flex size-6 items-center justify-center rounded-[12px] bg-muted text-[10px] font-medium">
                {project.owner}
              </span>
            }
            footerLabel={project.updated}
          />
        ))}
      </Skeleton.Root>
    </div>
  )
}
