"use client"

import { AnimatePresence, motion } from "motion/react"
import { type ComponentProps, useEffect, useRef, useState } from "react"

import { Checkbox, type CheckboxCheckedState } from "@/components/ui/checkbox"
import { cascade } from "@/lib/beats"
import { useMotionKit } from "@/lib/motion-kit"

interface Invoice {
  id: string
  client: string
  due: string
  cents: number
}

const invoices: Invoice[] = [
  { id: "INV-1042", client: "Client A", due: "Mar 4", cents: 128000 },
  { id: "INV-1043", client: "Client B", due: "Mar 6", cents: 64000 },
  { id: "INV-1044", client: "Client C", due: "Mar 9", cents: 215000 },
  { id: "INV-1045", client: "Client D", due: "Mar 11", cents: 39500 },
  { id: "INV-1046", client: "Client E", due: "Mar 14", cents: 98000 },
  { id: "INV-1047", client: "Client F", due: "Mar 18", cents: 172500 },
]

/* Two rows ticked on the first frame: the header's pill and the bulk bar are visible at once. */
const preselected = ["INV-1043", "INV-1045"]

/* The "Exported" confirmation stays this long on the button. */
const NOTICE_MS = 1800

const money = new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR" })
const format = (cents: number) => money.format(cents / 100)

/* Moves focus into the bar's next state when the button that was pressed goes away. */
function focusIf(flag: { current: boolean }) {
  return (node: HTMLButtonElement | null) => {
    if (node && flag.current) {
      flag.current = false
      node.focus()
    }
  }
}

export default function CheckboxDemo() {
  const m = useMotionKit()
  const [rows, setRows] = useState(invoices)
  const [selected, setSelected] = useState<Set<string>>(() => new Set(preselected))
  const [order, setOrder] = useState<Map<string, number>>(() => new Map())
  const [deleted, setDeleted] = useState<Invoice[] | null>(null)
  const [exported, setExported] = useState(false)
  const focusNext = useRef(false)

  useEffect(() => {
    if (!exported) return
    const timer = setTimeout(() => {
      setExported(false)
    }, NOTICE_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [exported])

  const picked = rows.filter((row) => selected.has(row.id))
  const count = picked.length
  const all: CheckboxCheckedState =
    count > 0 && count === rows.length ? true : count > 0 ? "indeterminate" : false
  const outstanding = rows.reduce((sum, row) => sum + row.cents, 0)

  function toggle(id: string, next: boolean) {
    setDeleted(null)
    setExported(false)
    setSelected((current) => {
      const after = new Set(current)
      if (next) after.add(id)
      else after.delete(id)
      return after
    })
  }

  function selectAll(next: CheckboxCheckedState) {
    setDeleted(null)
    setExported(false)
    const after = new Set(next === true ? rows.map((row) => row.id) : [])
    const nextOrder = new Map<string, number>()
    for (const row of rows) {
      if (after.has(row.id) && !selected.has(row.id)) nextOrder.set(row.id, nextOrder.size)
    }
    setOrder(nextOrder)
    setSelected(after)
  }

  function remove() {
    focusNext.current = true
    setDeleted(picked)
    setExported(false)
    setRows((current) => current.filter((row) => !selected.has(row.id)))
    setSelected(new Set())
  }

  function undo() {
    if (!deleted) return
    // Back in their places and still selected, so the person can change their mind.
    focusNext.current = true
    setRows(invoices.filter((row) => rows.includes(row) || deleted.includes(row)))
    setSelected(new Set(deleted.map((row) => row.id)))
    setOrder(new Map())
    setDeleted(null)
  }

  const view = deleted ? "deleted" : count > 0 ? "selection" : "summary"
  const status = deleted
    ? `${String(deleted.length)} invoices deleted`
    : exported
      ? `${String(count)} invoices exported`
      : count > 0
        ? `${String(count)} of ${String(rows.length)} invoices selected`
        : ""
  const rise = cascade(m, 0, { after: 0 })

  return (
    <div className="w-full max-w-xl overflow-hidden rounded-2xl border bg-card text-card-foreground shadow-[0_1px_2px_0_rgb(0_0_0/0.05),0_12px_32px_-16px_rgb(0_0_0/0.25)]">
      <div className="flex items-center justify-between gap-3 px-4 pt-3.5 pb-3">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold tracking-tight">Unpaid invoices</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">Due this month</p>
        </div>
        <span className="inline-flex h-6 shrink-0 items-center rounded-full bg-muted px-2.5 text-xs font-medium tabular-nums shadow-[inset_0_0_0_1px_var(--border)]">
          {rows.length} open
        </span>
      </div>
      <table className="w-full border-t text-sm">
        <thead>
          <tr className="border-b text-left text-xs text-muted-foreground">
            <th scope="col" className="w-11 py-2.5 pl-4 font-normal">
              <Checkbox
                size="sm"
                aria-label="Select all invoices"
                checked={all}
                ratio={rows.length > 0 ? count / rows.length : 0}
                disabled={rows.length === 0}
                onCheckedChange={selectAll}
                className="align-middle"
              />
            </th>
            <th scope="col" className="py-2.5 font-medium">
              Invoice
            </th>
            <th scope="col" className="hidden py-2.5 font-medium min-[420px]:table-cell">
              Client
            </th>
            <th scope="col" className="hidden py-2.5 font-medium sm:table-cell">
              Due
            </th>
            <th scope="col" className="py-2.5 pr-4 text-right font-medium">
              Amount
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const isSelected = selected.has(row.id)
            return (
              <tr
                key={row.id}
                data-checkbox-row
                data-selected={isSelected || undefined}
                onClick={(event) => {
                  // The row is a mouse shortcut; the checkbox stays the keyboard target.
                  if ((event.target as Element).closest("button")) return
                  toggle(row.id, !isSelected)
                }}
                className="cursor-pointer border-b transition-colors last:border-0 hover:bg-muted/50 data-selected:bg-primary/[0.06]"
              >
                <td className="w-11 py-2.5 pl-4">
                  <Checkbox
                    size="sm"
                    appear
                    aria-label={`Select ${row.id}`}
                    checked={isSelected}
                    cascadeIndex={order.get(row.id)}
                    onCheckedChange={(next) => {
                      toggle(row.id, next === true)
                    }}
                    className="align-middle"
                  />
                </td>
                <td className="py-2.5 font-medium tabular-nums">{row.id}</td>
                <td className="hidden py-2.5 text-muted-foreground min-[420px]:table-cell">
                  {row.client}
                </td>
                <td className="hidden py-2.5 text-muted-foreground tabular-nums sm:table-cell">
                  {row.due}
                </td>
                <td className="py-2.5 pr-4 text-right tabular-nums">{format(row.cents)}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      {/* Reserved footer: the summary and the bulk bar swap in place, nothing below moves. */}
      <div className="sticky bottom-0 border-t bg-card p-2">
        <p aria-live="polite" className="sr-only">
          {status}
        </p>
        <div className="relative h-11">
          <AnimatePresence initial={false}>
            <motion.div
              key={view}
              initial={rise.initial}
              animate={rise.animate}
              exit={{ ...rise.exit, transition: m.fade }}
              transition={rise.transition}
              className="absolute inset-0"
            >
              {view === "summary" ? (
                <div className="flex h-full items-center justify-between gap-3 px-2 text-xs text-muted-foreground">
                  <span>Tick invoices to export or delete them.</span>
                  <span className="shrink-0 font-medium text-foreground tabular-nums">
                    {format(outstanding)}
                  </span>
                </div>
              ) : (
                <div className="flex h-full items-center gap-2 rounded-xl bg-foreground pr-1.5 pl-3.5 text-background shadow-[0_8px_20px_-8px_color-mix(in_oklch,var(--foreground)_45%,transparent),inset_0_1px_0_rgb(255_255_255/0.12)]">
                  {view === "selection" ? (
                    <>
                      <span className="min-w-0 truncate text-sm font-medium tabular-nums">
                        {count} selected
                        <span className="hidden opacity-80 min-[420px]:inline">
                          {" · "}
                          {format(picked.reduce((sum, row) => sum + row.cents, 0))}
                        </span>
                      </span>
                      <span className="ml-auto flex shrink-0 gap-1">
                        <BarButton
                          onClick={() => {
                            setExported(true)
                          }}
                        >
                          {/* Both labels share one cell: the button keeps its width. */}
                          <span className="grid">
                            <span
                              className={
                                exported
                                  ? "invisible col-start-1 row-start-1"
                                  : "col-start-1 row-start-1"
                              }
                            >
                              Export
                            </span>
                            <span
                              aria-hidden={!exported}
                              className={
                                exported
                                  ? "col-start-1 row-start-1"
                                  : "invisible col-start-1 row-start-1"
                              }
                            >
                              Exported
                            </span>
                          </span>
                        </BarButton>
                        <BarButton danger ref={focusIf(focusNext)} onClick={remove}>
                          Delete
                        </BarButton>
                      </span>
                    </>
                  ) : (
                    <>
                      <TrashIcon />
                      <span className="min-w-0 truncate text-sm font-medium">
                        {deleted?.length} {deleted?.length === 1 ? "invoice" : "invoices"} deleted
                      </span>
                      <span className="ml-auto shrink-0">
                        <BarButton ref={focusIf(focusNext)} onClick={undo}>
                          Undo
                        </BarButton>
                      </span>
                    </>
                  )}
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </div>
  )
}

function BarButton({ danger = false, ...props }: { danger?: boolean } & ComponentProps<"button">) {
  return (
    <button
      type="button"
      className={
        danger
          ? "h-8 rounded-lg bg-destructive px-3 text-sm font-medium text-white outline-none hover:bg-destructive/90 focus-visible:ring-[3px] focus-visible:ring-background/50"
          : "h-8 rounded-lg px-3 text-sm font-medium outline-none hover:bg-background/15 focus-visible:ring-[3px] focus-visible:ring-background/50"
      }
      {...props}
    />
  )
}

function TrashIcon() {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className="size-4 shrink-0 opacity-80"
    >
      <path d="M2.75 4.5h10.5M6.25 4.5V3h3.5v1.5M4.25 4.5l.6 8.5h6.3l.6-8.5" />
    </svg>
  )
}
