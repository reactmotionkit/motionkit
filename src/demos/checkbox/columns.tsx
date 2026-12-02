"use client"

import { useId, useState } from "react"

import { CheckboxField, type CheckboxCheckedState } from "@/components/ui/checkbox"

const columns = ["Invoice number", "Issue date", "Due date", "Amount", "Status"] as const
type Column = (typeof columns)[number]

/* Preselected from the first frame; their ticks draw once on mount, one step apart. */
const preselected: Column[] = ["Invoice number", "Issue date", "Amount"]

/** Cascade order of the boxes a parent change just checked (the others keep no index). */
function cascadeOrder(before: Set<Column>, after: Set<Column>) {
  const order = new Map<Column, number>()
  for (const column of columns) {
    if (after.has(column) && !before.has(column)) order.set(column, order.size)
  }
  return order
}

export default function CheckboxColumnsDemo() {
  const id = useId()
  const [selected, setSelected] = useState<Set<Column>>(() => new Set(preselected))
  const [order, setOrder] = useState<Map<Column, number>>(() =>
    cascadeOrder(new Set(), new Set(preselected)),
  )

  const count = selected.size
  const all: CheckboxCheckedState =
    count === columns.length ? true : count > 0 ? "indeterminate" : false

  function selectAll(next: CheckboxCheckedState) {
    const after = next === true ? new Set<Column>(columns) : new Set<Column>()
    setOrder(cascadeOrder(selected, after))
    setSelected(after)
  }

  function toggle(column: Column, next: CheckboxCheckedState) {
    setSelected((current) => {
      const after = new Set(current)
      if (next === true) after.add(column)
      else after.delete(column)
      return after
    })
  }

  return (
    <div className="w-full max-w-sm rounded-2xl border bg-card p-1.5 text-card-foreground shadow-[0_1px_2px_0_rgb(0_0_0/0.05),0_12px_32px_-16px_rgb(0_0_0/0.25)]">
      <div className="px-4 pt-3.5 pb-3">
        <h2 className="text-sm font-semibold tracking-tight">Export invoices</h2>
        <p className="mt-0.5 text-xs text-muted-foreground">Columns included in the CSV file.</p>
      </div>
      <div className="rounded-xl border bg-background py-1">
        <div className="border-b px-1 pb-1">
          <CheckboxField
            id={`${id}-all`}
            label="Select all columns"
            checked={all}
            ratio={count / columns.length}
            onCheckedChange={selectAll}
          />
        </div>
        <ul className="px-1 pt-1">
          {columns.map((column, index) => (
            <li key={column}>
              <CheckboxField
                id={`${id}-${String(index)}`}
                label={column}
                name="columns"
                value={column}
                appear
                checked={selected.has(column)}
                cascadeIndex={order.get(column)}
                onCheckedChange={(next) => {
                  toggle(column, next)
                }}
              />
            </li>
          ))}
        </ul>
      </div>
      <div className="flex items-center justify-between gap-2 px-3 pt-3 pb-1.5">
        <p
          aria-live="polite"
          className="min-w-0 truncate text-xs text-muted-foreground tabular-nums"
        >
          {count} of {columns.length} selected
        </p>
        <button
          type="button"
          disabled={count === 0}
          className="h-9 shrink-0 rounded-[8px] bg-primary px-4 text-sm font-medium whitespace-nowrap text-primary-foreground outline-none hover:bg-primary/90 focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-50"
        >
          Export CSV
        </button>
      </div>
    </div>
  )
}
