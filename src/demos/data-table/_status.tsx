import { StatusBadge, type StatusBadgeTone } from "@/components/ui/status-badge"

import type { Invoice } from "./invoices"

const tone: Record<Invoice["status"], StatusBadgeTone> = {
  Paid: "success",
  Pending: "neutral",
  Overdue: "destructive",
}

/** The suite's status pill, small, as the data table demos show it. */
export function StatusPill({ status }: { status: Invoice["status"] }) {
  return (
    <StatusBadge size="sm" tone={tone[status]}>
      {status}
    </StatusBadge>
  )
}
