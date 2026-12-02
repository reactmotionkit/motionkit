"use client"

import { DataTable, type DataTableColumnDef, useDataTable } from "@/components/ui/data-table"

interface AuditEvent {
  id: string
  event: string
  role: "Owner" | "Admin" | "Member"
  resource: string
  time: string
}

const events: AuditEvent[] = [
  ["Signed in", "Member", "Workspace", "09:02"],
  ["Invited a member", "Admin", "Team settings", "09:14"],
  ["Changed plan", "Owner", "Billing", "09:31"],
  ["Exported invoices", "Admin", "Invoices", "10:05"],
  ["Rotated API key", "Owner", "API keys", "10:22"],
  ["Deleted a draft", "Member", "Project A", "10:48"],
  ["Updated webhook", "Admin", "Integrations", "11:03"],
  ["Signed out", "Member", "Workspace", "11:40"],
].map(([event, role, resource, time], i) => ({
  id: `evt-${String(i + 1)}`,
  event: event ?? "",
  role: (role ?? "Member") as AuditEvent["role"],
  resource: resource ?? "",
  time: time ?? "",
}))

const columns: DataTableColumnDef<AuditEvent>[] = [
  { accessorKey: "event", header: "Event" },
  { accessorKey: "role", header: "Actor role", meta: { hideBelow: 520 } },
  { accessorKey: "resource", header: "Resource" },
  { accessorKey: "time", header: "Time", meta: { align: "end" } },
]

/** A dense audit log, newest first. */
export default function DataTableDenseAuditLogDemo() {
  const table = useDataTable({
    data: events,
    columns,
    getRowId: (event) => event.id,
    initialState: { sorting: [{ id: "time", desc: true }] },
  })
  return (
    <DataTable.Root table={table} preset="dense" className="w-full max-w-2xl">
      <DataTable.Toolbar>
        <h3 className="text-sm font-semibold">Audit log</h3>
        <span className="ml-auto text-xs text-muted-foreground">Today</span>
      </DataTable.Toolbar>
      <DataTable.Content label="Audit log" />
    </DataTable.Root>
  )
}
