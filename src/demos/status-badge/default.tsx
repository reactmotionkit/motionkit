"use client"

import { type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from "react"

import { StatusBadge, type StatusBadgeTone } from "@/components/ui/status-badge"

interface Status {
  tone: StatusBadgeTone
  label: string
  detail: string
  since?: number
}

/* The demo's stand-in for the network: how long the retry takes. */
const RETRY_MS = 1600
/* The sync failed a couple of minutes before the page opened. */
const FAILED_AGO_MS = 2 * 60_000

/* When the page opened, read on the client only (never during prerender). */
let openedAt: number | undefined
const noSubscription = () => () => undefined
function useOpenedAt() {
  return useSyncExternalStore(
    noSubscription,
    () => (openedAt ??= Date.now()),
    () => undefined,
  )
}

function Row({
  name,
  description,
  status,
  action,
}: {
  name: string
  description: string
  status: Status
  action?: ReactNode
}) {
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-0.5 px-4 py-3 sm:px-5">
      <p className="text-sm font-medium">{name}</p>
      {/* The action sits 10 px before the badge, on its centre line. */}
      <div className="flex items-center justify-end gap-2.5 sm:row-span-2">
        {action}
        <StatusBadge tone={status.tone} detail={status.detail} since={status.since} announce>
          {status.label}
        </StatusBadge>
      </div>
      <p className="col-span-2 text-xs text-muted-foreground sm:col-span-1">{description}</p>
    </li>
  )
}

export default function StatusBadgeDemo() {
  const opened = useOpenedAt()
  const [billing, setBilling] = useState<Status | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current)
    },
    [],
  )

  const shown: Status = billing ?? {
    tone: "destructive",
    label: "Failed",
    detail: "The ledger answered 502. Three invoice changes are waiting.",
    since: opened === undefined ? undefined : opened - FAILED_AGO_MS,
  }
  const syncing = shown.tone === "live"

  function retry() {
    setBilling({
      tone: "live",
      label: shown.tone === "destructive" ? "Retrying" : "Syncing",
      detail: "Sending three invoice changes.",
      since: Date.now(),
    })
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      setBilling({
        tone: "success",
        label: "Healthy",
        detail: "Every invoice matches the ledger.",
        since: Date.now(),
      })
    }, RETRY_MS)
  }

  return (
    <div className="w-full max-w-lg rounded-2xl border bg-card text-card-foreground shadow-[0_1px_2px_0_rgb(0_0_0/0.05),0_12px_32px_-16px_rgb(0_0_0/0.25)]">
      <div className="border-b px-4 py-3 sm:px-5">
        <h3 className="text-sm font-semibold">Integrations</h3>
        <p className="text-xs text-muted-foreground">
          Connections that move data in and out of this workspace.
        </p>
      </div>
      <ul className="divide-y">
        <Row
          name="Webhook endpoint"
          description="Sends events to your server as they happen."
          status={{ tone: "live", label: "Live", detail: "1,204 events delivered today." }}
        />
        <Row
          name="Billing sync"
          description="Keeps invoices in step with the ledger."
          status={shown}
          action={
            // The button keeps its slot through the whole retry: the row never changes height.
            <button
              type="button"
              onClick={retry}
              disabled={syncing}
              className="h-8 w-16 rounded-[8px] border bg-background text-sm font-medium whitespace-nowrap shadow-[0_1px_2px_0_rgb(0_0_0/0.05)] transition-colors hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none disabled:cursor-default disabled:text-muted-foreground disabled:hover:bg-background"
            >
              {shown.tone === "success" ? "Sync" : "Retry"}
            </button>
          }
        />
        <Row
          name="Audit stream"
          description="Mirrors sign-ins and permission changes."
          status={{ tone: "success", label: "Healthy", detail: "Mirrored to the security log." }}
        />
      </ul>
    </div>
  )
}
