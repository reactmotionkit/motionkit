"use client"

import { useState } from "react"

import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  ComboboxTrigger,
} from "@/components/ui/combobox"

const OWNERS = ["Alex R.", "Sam O.", "Mia C.", "Jonas B.", "Priya N.", "Lena V."]
const STATUSES = ["Open", "Paid", "Overdue", "Draft", "Void"]

const INVOICES = [
  {
    id: "INV-2041",
    client: "Northwind Studio",
    owner: "Mia C.",
    status: "Open",
    total: "€1,240",
  },
  {
    id: "INV-2040",
    client: "Harbor & Pine",
    owner: "Sam O.",
    status: "Overdue",
    total: "€860",
  },
  {
    id: "INV-2039",
    client: "Blue Fern Labs",
    owner: "Alex R.",
    status: "Paid",
    total: "€3,100",
  },
  { id: "INV-2038", client: "Quarry Lane Co.", owner: "Mia C.", status: "Open", total: "€420" },
]

export default function ComboboxToolbarDemo() {
  const [owner, setOwner] = useState<string | null>(null)
  const [status, setStatus] = useState<string | null>("Open")
  const rows = INVOICES.filter(
    (row) => (owner === null || row.owner === owner) && (status === null || row.status === status),
  )

  return (
    <div className="w-full max-w-2xl self-start rounded-2xl border bg-card text-card-foreground shadow-[0_1px_2px_0_rgb(0_0_0/0.05),0_12px_32px_-16px_rgb(0_0_0/0.25)]">
      <div className="flex flex-wrap items-center gap-2 border-b px-4 py-3">
        <h3 className="me-auto text-sm font-semibold">Invoices</h3>
        <Combobox
          preset="toolbar"
          size="sm"
          value={owner}
          onValueChange={setOwner}
          placeholder="Search people…"
        >
          <ComboboxTrigger label="Owner" />
          <ComboboxContent>
            <ComboboxList label="Owners">
              <ComboboxEmpty />
              {OWNERS.map((name) => (
                <ComboboxItem key={name} value={name}>
                  {name}
                </ComboboxItem>
              ))}
            </ComboboxList>
          </ComboboxContent>
        </Combobox>
        <Combobox
          preset="toolbar"
          size="sm"
          value={status}
          onValueChange={setStatus}
          placeholder="Filter status…"
        >
          <ComboboxTrigger label="Status" />
          <ComboboxContent>
            <ComboboxList label="Statuses">
              <ComboboxEmpty />
              {STATUSES.map((name) => (
                <ComboboxItem key={name} value={name}>
                  {name}
                </ComboboxItem>
              ))}
            </ComboboxList>
          </ComboboxContent>
        </Combobox>
      </div>
      <ul className="divide-y text-sm">
        {rows.length === 0 ? (
          <li className="px-4 py-6 text-center text-muted-foreground">
            No invoices match these filters
          </li>
        ) : (
          rows.map((row) => (
            <li key={row.id} className="flex items-center gap-3 px-4 py-2.5">
              <span className="w-20 shrink-0 font-mono text-xs text-muted-foreground">
                {row.id}
              </span>
              <span className="min-w-0 flex-1 truncate">{row.client}</span>
              <span className="hidden w-24 shrink-0 truncate text-muted-foreground sm:block">
                {row.owner}
              </span>
              <span className="w-16 shrink-0 text-right tabular-nums">{row.total}</span>
            </li>
          ))
        )}
      </ul>
    </div>
  )
}
