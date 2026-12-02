import { StatusBadge, type StatusBadgeTone } from "@/components/ui/status-badge"

/** The suite's demo buttons (8 px tile, 36 px). */
export const primaryButton =
  "inline-flex h-9 shrink-0 items-center justify-center rounded-[8px] bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90 focus-visible:ring-[3px] focus-visible:ring-ring/50 outline-none"
export const secondaryButton =
  "inline-flex h-9 shrink-0 items-center justify-center rounded-[8px] px-4 text-sm font-medium text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 outline-none"

export type TicketStatus = "Open" | "Waiting" | "Solved"

export interface Ticket {
  id: string
  /** Short title for the details header. */
  title: string
  subject: string
  requester: string
  updated: string
  status: TicketStatus
  thread: readonly { from: string; time: string; text: string }[]
}

const tone: Record<TicketStatus, StatusBadgeTone> = {
  Open: "info",
  Waiting: "warning",
  Solved: "success",
}

export function TicketStatusBadge({ status }: { status: TicketStatus }) {
  return (
    <StatusBadge size="sm" tone={tone[status]}>
      {status}
    </StatusBadge>
  )
}

export const tickets = [
  {
    id: "5183",
    title: "Order #5183",
    subject: "Refund request · Order #5183",
    requester: "Customer · Orders",
    updated: "9 min",
    status: "Open",
    thread: [
      {
        from: "Customer",
        time: "09:12",
        text: "The order arrived twice. Can you refund the second one?",
      },
      {
        from: "You",
        time: "09:20",
        text: "Sorry about that. I have started the refund for the duplicate.",
      },
    ],
  },
  {
    id: "5190",
    title: "Sign-in after reset",
    subject: "Can't sign in after password reset",
    requester: "Member · Workspace",
    updated: "24 min",
    status: "Waiting",
    thread: [
      {
        from: "Member",
        time: "08:41",
        text: "The reset link works but the new password is rejected.",
      },
      {
        from: "You",
        time: "08:55",
        text: "Could you try once more in a private window and tell me the error?",
      },
    ],
  },
  {
    id: "2041",
    title: "Invoice #2041",
    subject: "Question about Invoice #2041",
    requester: "Customer · Billing",
    updated: "1 h",
    status: "Open",
    thread: [
      {
        from: "Customer",
        time: "Yesterday",
        text: "Invoice #2041 lists two seats, but we removed one on the 3rd. Is the total right?",
      },
      {
        from: "You",
        time: "Yesterday",
        text: "The change applies from the next cycle. I can credit the difference for this month.",
      },
    ],
  },
  {
    id: "5201",
    title: "Empty CSV export",
    subject: "Export to CSV is empty",
    requester: "Member · Reports",
    updated: "3 h",
    status: "Open",
    thread: [
      {
        from: "Member",
        time: "07:02",
        text: "The export finishes but the file has only the header row.",
      },
      { from: "You", time: "07:30", text: "Thanks. Which date range did you pick in the report?" },
    ],
  },
  {
    id: "5207",
    title: "Second admin",
    subject: "Add a second admin",
    requester: "Owner · Workspace",
    updated: "Yesterday",
    status: "Solved",
    thread: [
      { from: "Owner", time: "Mon", text: "How do I give a teammate admin rights?" },
      {
        from: "You",
        time: "Mon",
        text: "Settings, Members, then the role menu next to their name.",
      },
    ],
  },
] as const satisfies readonly Ticket[]
