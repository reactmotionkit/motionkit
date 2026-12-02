"use client"

import { useRef } from "react"

import { Skeleton, type SkeletonColumn } from "@/components/ui/skeleton"
import { StatusBadge, type StatusBadgeTone } from "@/components/ui/status-badge"

import { RefreshIcon, secondaryButton, useSimulatedFetch } from "./_fetch"

const columns: SkeletonColumn[] = [
  { width: "minmax(0,1.1fr)", header: "Invoice" },
  { width: "minmax(0,1fr)", header: "Status" },
  { width: "minmax(0,1fr)", header: "Due" },
  { width: "minmax(0,1fr)", header: "Amount", align: "end" },
]

const tone: Record<string, StatusBadgeTone> = {
  Paid: "success",
  Pending: "neutral",
  Overdue: "destructive",
}

const invoices = [
  { id: "#2041", status: "Paid", due: "Oct 2", amount: "€1,240.00" },
  { id: "#2042", status: "Pending", due: "Oct 9", amount: "€380.00" },
  { id: "#2043", status: "Overdue", due: "Sep 28", amount: "€2,015.50" },
  { id: "#2044", status: "Paid", due: "Oct 11", amount: "€96.00" },
]

export default function SkeletonTableDemo() {
  const card = useRef<HTMLDivElement>(null)
  const { loading, refresh } = useSimulatedFetch(card)

  return (
    <div
      ref={card}
      className="w-full max-w-2xl rounded-2xl border bg-card text-card-foreground shadow-[0_1px_2px_0_rgb(0_0_0/0.05),0_12px_32px_-16px_rgb(0_0_0/0.25)]"
    >
      <div className="flex items-center justify-between gap-3 border-b py-2 ps-4 pe-2">
        <h3 className="text-sm font-semibold">Invoices</h3>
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
      {/* Under 448 px the table scrolls sideways, as product tables do, instead of truncating. */}
      <div
        role="region"
        aria-label="Invoices"
        // A scroll box must be reachable from the keyboard (axe scrollable-region-focusable).
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- a scroll region must take focus
        tabIndex={0}
        className="overflow-x-auto rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        <Skeleton.Root
          loading={loading}
          preset="table"
          rows={invoices.length}
          columns={columns}
          label="Loading invoices"
          className="min-w-[28rem] px-1 pb-1"
        >
          {invoices.map((invoice) => (
            <Skeleton.TableRow
              key={invoice.id}
              cells={[
                <span key="id" className="font-medium">
                  {invoice.id}
                </span>,
                <StatusBadge key="status" size="sm" tone={tone[invoice.status] ?? "neutral"}>
                  {invoice.status}
                </StatusBadge>,
                <span key="due" className="text-muted-foreground">
                  {invoice.due}
                </span>,
                invoice.amount,
              ]}
            />
          ))}
        </Skeleton.Root>
      </div>
    </div>
  )
}
