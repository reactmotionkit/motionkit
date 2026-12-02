export interface Invoice {
  id: string
  plan: "Starter" | "Team" | "Scale"
  status: "Paid" | "Pending" | "Overdue"
  due: string
  /** Due date as a sortable ISO day. */
  dueIso: string
  amount: number
}

const plans = ["Starter", "Team", "Scale"] as const
const statuses = ["Paid", "Pending", "Overdue", "Paid", "Pending"] as const

/** Placeholder invoices: numbered, no customer names. */
export const invoices: Invoice[] = Array.from({ length: 42 }, (_, i) => {
  const day = (i % 28) + 1
  return {
    id: `#${String(2041 + i)}`,
    // Spread so neighbouring rows differ: no visible period in plans, statuses or amounts.
    plan: plans[(i * 7 + Math.floor(i / 4)) % plans.length] ?? "Team",
    status: statuses[(i * 3 + Math.floor(i / 5)) % statuses.length] ?? "Paid",
    due: `Oct ${String(day)}`,
    dueIso: `2026-10-${String(day).padStart(2, "0")}`,
    amount: 120 + ((i * 2971 + 437) % 4800) - (((i * 2971 + 437) % 4800) % 5),
  }
})

const euro = new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR" })

export function formatAmount(value: number) {
  return euro.format(value)
}
