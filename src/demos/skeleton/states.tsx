"use client"

import { useInView } from "motion/react"
import { useEffect, useRef, useState } from "react"

import { Skeleton, type SkeletonColumn } from "@/components/ui/skeleton"
import { StatusBadge } from "@/components/ui/status-badge"

/* The demos' stand-in for a network request: quick on first load, slower on a switch. */
const FIRST_MS = 600
const SWITCH_MS = 1200

const columns: SkeletonColumn[] = [
  { width: "minmax(0,1.1fr)", header: "Invoice" },
  { width: "minmax(0,1fr)", header: "Status" },
  { width: "minmax(0,1fr)", header: "Due" },
  { width: "minmax(0,1fr)", header: "Amount", align: "end" },
]

const VIEWS = [
  { id: "open", label: "Open" },
  { id: "drafts", label: "Drafts" },
  { id: "archived", label: "Archived" },
] as const
type View = (typeof VIEWS)[number]["id"]

interface Invoice {
  id: string
  status: string
  due: string
  amount: string
}

const open: Invoice[] = [
  { id: "#2042", status: "Pending", due: "Oct 9", amount: "€380.00" },
  { id: "#2045", status: "Pending", due: "Oct 14", amount: "€740.00" },
  { id: "#2047", status: "Pending", due: "Oct 21", amount: "€215.00" },
]

const archived: Invoice[] = [
  { id: "#1987", status: "Paid", due: "Jun 3", amount: "€1,020.00" },
  { id: "#1990", status: "Paid", due: "Jun 12", amount: "€64.00" },
]

/*
 * What each request returns: drafts are empty, the archive fails on the first try and
 * answers on the retry. A product's own fetch decides this; the root only shows it.
 */
function respond(view: View, attempt: number) {
  if (view === "drafts") return { failed: false, rows: [] }
  if (view === "archived") return { failed: attempt === 0, rows: attempt === 0 ? [] : archived }
  return { failed: false, rows: open }
}

const tab =
  "h-8 rounded-full px-3 text-sm font-medium text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none aria-pressed:bg-muted aria-pressed:text-foreground"

export default function SkeletonStatesDemo() {
  const card = useRef<HTMLDivElement>(null)
  const inView = useInView(card, { once: true, amount: 0.4 })
  const [view, setView] = useState<View>("open")
  const [attempt, setAttempt] = useState(0)
  const [request, setRequest] = useState(0)
  const [done, setDone] = useState(-1)
  const loading = done !== request

  useEffect(() => {
    if (!inView) return
    const timer = window.setTimeout(
      () => {
        setDone(request)
      },
      request === 0 ? FIRST_MS : SWITCH_MS,
    )
    return () => {
      window.clearTimeout(timer)
    }
  }, [inView, request])

  const load = (next: View, nextAttempt: number) => {
    setView(next)
    setAttempt(nextAttempt)
    setRequest((n) => n + 1)
  }

  const { failed, rows } = respond(view, attempt)

  return (
    <div
      ref={card}
      className="w-full max-w-2xl overflow-hidden rounded-2xl border bg-card text-card-foreground shadow-[0_1px_2px_0_rgb(0_0_0/0.05),0_12px_32px_-16px_rgb(0_0_0/0.25)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b py-2 ps-4 pe-2">
        <h3 className="text-sm font-semibold">Invoices</h3>
        <div className="flex items-center gap-1" role="group" aria-label="Invoice view">
          {VIEWS.map((option) => (
            <button
              key={option.id}
              type="button"
              data-view={option.id}
              aria-pressed={view === option.id}
              disabled={loading}
              onClick={() => {
                load(option.id, 0)
              }}
              className={tab}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>
      {/*
        Under 448 px the table scrolls sideways, as product tables do, instead of truncating;
        the empty note and the alert stay pinned to the visible width.
      */}
      <div
        role="region"
        aria-label="Invoices"
        // A scroll box must be reachable from the keyboard (axe scrollable-region-focusable).
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- a scroll region must take focus
        tabIndex={0}
        className="@container overflow-x-auto rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        <Skeleton.Root
          loading={loading}
          preset="table"
          rows={3}
          columns={columns}
          label="Loading invoices"
          empty="No drafts. Invoices you save without sending wait here."
          error={failed && "The archive did not answer in time."}
          onRetry={() => {
            load("archived", attempt + 1)
          }}
          className="min-w-[28rem] px-1 pb-1 [&_[data-slot=skeleton-outcome]]:sticky [&_[data-slot=skeleton-outcome]]:start-0 [&_[data-slot=skeleton-outcome]]:w-[calc(100cqw-0.5rem)]"
        >
          {rows.map((invoice) => (
            <Skeleton.TableRow
              key={invoice.id}
              cells={[
                <span key="id" className="font-medium">
                  {invoice.id}
                </span>,
                <StatusBadge
                  key="status"
                  size="sm"
                  tone={invoice.status === "Paid" ? "success" : "neutral"}
                >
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
