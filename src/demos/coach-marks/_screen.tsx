"use client"

import type { ReactNode, Ref } from "react"

import type { CoachMarksStep } from "@/components/ui/coach-marks"
import { StatusBadge, type StatusBadgeTone } from "@/components/ui/status-badge"
import { cn } from "@/lib/utils"

type Status = "Paid" | "Pending" | "Overdue"

const ROWS: { number: string; customer: string; status: Status; amount: string }[] = [
  { number: "#2041", customer: "Juniper Labs", status: "Overdue", amount: "€1,840" },
  { number: "#2042", customer: "Harbor & Pine", status: "Pending", amount: "€920" },
  { number: "#2043", customer: "Blue Fern Studio", status: "Paid", amount: "€2,310" },
  { number: "#2044", customer: "Oakline Freight", status: "Pending", amount: "€640" },
]

const TONE: Record<Status, StatusBadgeTone> = {
  Paid: "success",
  Pending: "neutral",
  Overdue: "destructive",
}

export const secondaryButton =
  "inline-flex h-9 cursor-pointer items-center gap-2 rounded-[8px] px-3 text-sm font-medium text-muted-foreground shadow-[inset_0_0_0_1px_var(--border)] hover:bg-accent hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 outline-none"
export const primaryButton =
  "inline-flex h-9 cursor-pointer items-center gap-2 rounded-[8px] bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90 focus-visible:ring-[3px] focus-visible:ring-ring/50 outline-none"

/** Finds a part of the screen by its `data-tour` name, inside `root` only (all of its pieces). */
export function part(root: HTMLElement | null, name: string) {
  return () => Array.from(root?.querySelectorAll(`[data-tour="${name}"]`) ?? [])
}

/** The four steps of the Invoices tour. */
export function invoiceSteps(root: HTMLElement | null): CoachMarksStep[] {
  return [
    {
      id: "search",
      target: part(root, "search"),
      title: "Search everything",
      body: "Find an invoice by number, customer or amount. Press / from anywhere.",
    },
    {
      id: "filters",
      target: part(root, "filters"),
      title: "Filters",
      body: "Narrow the list by status, due date or owner. Filters stay as you left them.",
    },
    {
      id: "new",
      target: part(root, "new"),
      title: "New invoice",
      body: "Start from a customer or a past invoice; line items and tax are filled in.",
    },
    {
      id: "status",
      target: part(root, "status"),
      title: "Status column",
      body: "Overdue invoices rise to the top. Click a status to send a reminder.",
    },
  ]
}

function SearchIcon() {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      className="size-4"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    >
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  )
}

function FilterIcon() {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      className="size-4"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    >
      <path d="M4 6h16M7 12h10M10 18h4" />
    </svg>
  )
}

function PlusIcon() {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      className="size-4"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    >
      <path d="M12 5v14M5 12h14" />
    </svg>
  )
}

interface InvoicesScreenProps {
  ref?: Ref<HTMLDivElement>
  /** Above the screen's top-right corner, outside the tour's layer (Replay). */
  corner?: ReactNode
  /** The coach marks, rendered over the screen. */
  children?: ReactNode
  className?: string
}

/** Billing → Invoices: toolbar, KPI tile and a four-row table. */
export function InvoicesScreen({ ref, corner, children, className }: InvoicesScreenProps) {
  return (
    <div className="flex w-full max-w-[40rem] flex-col gap-2">
      {corner ? <div className="flex justify-end">{corner}</div> : null}
      <div
        ref={ref}
        className={cn(
          "relative isolate w-full overflow-hidden rounded-2xl border bg-card text-card-foreground shadow-[0_1px_2px_0_rgb(0_0_0/0.05),0_12px_32px_-16px_rgb(0_0_0/0.25)]",
          className,
        )}
      >
        <div className="flex items-start justify-between gap-3 px-4 pt-4">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold">Invoices</h3>
            <p className="mt-0.5 text-xs text-muted-foreground">Billing · October</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 px-4 pt-3">
          <label
            data-tour="search"
            className="flex h-9 w-full items-center gap-2 rounded-[10px] bg-background px-3 text-sm text-muted-foreground shadow-[0_0_0_1px_var(--input),0_1px_2px_0_rgb(0_0_0/0.05)] sm:w-44"
          >
            <SearchIcon />
            <span className="sr-only">Search invoices</span>
            <input
              placeholder="Search"
              className="min-w-0 flex-1 bg-transparent text-foreground outline-none placeholder:text-muted-foreground"
            />
          </label>
          <button type="button" data-tour="filters" className={secondaryButton}>
            <FilterIcon />
            Filters
          </button>
          <button type="button" data-tour="new" className={cn(primaryButton, "ml-auto")}>
            <PlusIcon />
            New invoice
          </button>
        </div>
        <div className="mx-4 mt-3 flex items-center justify-between rounded-[10px] bg-muted/60 px-3 py-2 shadow-[inset_0_0_0_1px_var(--border)]">
          <span className="text-xs text-muted-foreground">Outstanding</span>
          <span className="text-sm font-semibold tabular-nums">€3,400</span>
        </div>
        <table className="mt-2 w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-muted-foreground">
              <th className="px-4 py-2 font-medium">Invoice</th>
              <th className="hidden py-2 font-medium sm:table-cell">Customer</th>
              <th className="py-2 font-medium">
                <span data-tour="status" className="-mx-1 inline-flex rounded-[6px] px-1">
                  Status
                </span>
              </th>
              <th className="px-4 py-2 text-right font-medium">Amount</th>
            </tr>
          </thead>
          <tbody>
            {ROWS.map((row) => (
              <tr key={row.number} className="border-t">
                <td className="px-4 py-2.5 font-medium tabular-nums">{row.number}</td>
                <td className="hidden py-2.5 text-muted-foreground sm:table-cell">
                  {row.customer}
                </td>
                <td className="py-2.5">
                  <StatusBadge data-tour="status" size="sm" tone={TONE[row.status]}>
                    {row.status}
                  </StatusBadge>
                </td>
                <td className="px-4 py-2.5 text-right tabular-nums">{row.amount}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {children}
      </div>
    </div>
  )
}
