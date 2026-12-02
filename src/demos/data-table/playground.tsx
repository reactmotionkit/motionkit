"use client"

import {
  DataTable,
  type DataTableColumnDef,
  type DataTablePreset,
  selectionColumn,
  useDataTable,
} from "@/components/ui/data-table"
import type { Temperament } from "@/lib/motion"
import { definePlayground } from "@/demos/playground"

import { formatAmount, type Invoice, invoices } from "./invoices"
import { StatusPill } from "./_status"

const columns: DataTableColumnDef<Invoice>[] = [
  selectionColumn<Invoice>(),
  { accessorKey: "id", header: "Invoice" },
  { accessorKey: "plan", header: "Plan", meta: { hideBelow: 480 } },
  {
    accessorKey: "status",
    header: "Status",
    cell: ({ row }) => <StatusPill status={row.original.status} />,
  },
  {
    accessorKey: "amount",
    header: "Amount",
    cell: ({ row }) => formatAmount(row.original.amount),
    meta: { align: "end" },
  },
]

function PlaygroundTable({
  preset,
  temperament,
  loading,
  disabled,
}: {
  preset: DataTablePreset
  temperament: Temperament
  loading: boolean
  disabled: boolean
}) {
  const table = useDataTable({
    data: invoices,
    columns,
    getRowId: (invoice) => invoice.id,
    initialState: {
      sorting: [{ id: "amount", desc: true }],
      pagination: { pageIndex: 0, pageSize: 6 },
    },
  })
  return (
    <DataTable.Root
      table={table}
      preset={preset}
      temperament={temperament}
      loading={loading}
      disabled={disabled}
      className="w-full max-w-3xl"
    >
      <DataTable.Content label="Invoices" />
      <DataTable.Footer>
        <DataTable.Pagination />
      </DataTable.Footer>
    </DataTable.Root>
  )
}

export default definePlayground({
  component: "DataTable",
  controls: {
    preset: {
      type: "select",
      options: ["comfortable", "dense", "cards"],
      default: "comfortable",
    },
    temperament: { type: "select", options: ["calm", "lively", "playful"], default: "lively" },
    loading: { type: "boolean", default: false },
    disabled: { type: "boolean", default: false },
  },
  render: (props) => <PlaygroundTable {...props} />,
})
