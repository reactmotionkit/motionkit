"use client"

import { useEffect, useState } from "react"

import {
  DataTable,
  type DataTableColumnDef,
  selectionColumn,
  useDataTable,
} from "@/components/ui/data-table"
import { cn } from "@/lib/utils"

import { formatAmount, type Invoice, invoices } from "./invoices"
import { StatusPill } from "./_status"

/* The demo's stand-in for a network request: long enough to see the skeleton. */
const FETCH_MS = 1400

const columns: DataTableColumnDef<Invoice>[] = [
  selectionColumn<Invoice>(),
  { accessorKey: "id", header: "Order", meta: { skeletonWidth: "4rem" } },
  {
    accessorKey: "status",
    header: "Status",
    cell: ({ row }) => <StatusPill status={row.original.status} />,
    meta: { skeletonWidth: "3.5rem" },
  },
  {
    accessorKey: "amount",
    header: "Total",
    cell: ({ row }) => formatAmount(row.original.amount),
    meta: { align: "end", skeletonWidth: "4.5rem" },
  },
]

/*
 * Four placeholder projects, one per state of the table: orders (A), no orders yet (B),
 * a request that fails until retried (C) and an archived, read-only project.
 */
const projects = ["Project A", "Project B", "Project C", "Archive"] as const
type Project = (typeof projects)[number]

const orders: Record<Project, Invoice[]> = {
  "Project A": invoices.slice(0, 6),
  "Project B": [],
  "Project C": invoices.slice(10, 15),
  Archive: invoices.slice(20, 25),
}

/** Orders per project: skeleton on load, refetch bar on Refresh, empty, error, read-only. */
export default function DataTableLoadingDemo() {
  const [project, setProject] = useState<Project>("Project A")
  const [data, setData] = useState<Invoice[]>([])
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [retried, setRetried] = useState(false)

  useEffect(() => {
    if (!loading) return
    const timer = setTimeout(() => {
      if (project === "Project C" && !retried) {
        setFailed(true)
      } else {
        setData(orders[project])
      }
      setLoading(false)
    }, FETCH_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [loading, project, retried])

  const open = (next: Project) => {
    setProject(next)
    setData([])
    setFailed(false)
    setRetried(false)
    setLoading(true)
  }

  const table = useDataTable({ data, columns, getRowId: (order) => order.id })

  return (
    <DataTable.Root
      table={table}
      loading={loading}
      disabled={project === "Archive"}
      className="w-full max-w-xl"
    >
      <DataTable.Toolbar>
        <h3 className="text-sm font-semibold">Orders</h3>
        <button
          type="button"
          disabled={loading}
          onClick={() => {
            setLoading(true)
          }}
          className="ml-auto h-9 rounded-[8px] px-4 text-sm font-medium text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Refresh
        </button>
        <div role="group" aria-label="Project" className="flex w-full flex-wrap gap-1">
          {projects.map((name) => (
            <button
              key={name}
              type="button"
              aria-pressed={project === name}
              data-project={name}
              onClick={() => {
                open(name)
              }}
              className={cn(
                "h-8 rounded-[8px] px-3 text-sm font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
                project === name
                  ? "bg-primary text-primary-foreground hover:bg-primary/90"
                  : "text-muted-foreground hover:bg-accent hover:text-foreground",
              )}
            >
              {name}
            </button>
          ))}
        </div>
      </DataTable.Toolbar>
      <DataTable.Content
        label={`Orders, ${project}`}
        // As many placeholders as rows will arrive (5 when none will), so the footer stays put.
        loadingRows={orders[project].length || 5}
        error={failed}
        onRetry={() => {
          setFailed(false)
          setRetried(true)
          setLoading(true)
        }}
        empty={
          <div className="flex flex-col items-center gap-1 py-10 text-center">
            <p className="text-sm font-medium">No orders yet</p>
            <p className="text-sm text-muted-foreground">
              Orders placed in this project will appear here.
            </p>
          </div>
        }
      />
      <DataTable.Footer />
    </DataTable.Root>
  )
}
