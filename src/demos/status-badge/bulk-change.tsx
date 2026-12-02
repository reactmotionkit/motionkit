"use client"

import { useState } from "react"

import { StatusBadge } from "@/components/ui/status-badge"

const invoices = [1042, 1043, 1044, 1045, 1046, 1047]

export default function StatusBadgeBulkChange() {
  const [paid, setPaid] = useState(false)
  return (
    <div className="w-full max-w-md rounded-2xl border bg-card text-card-foreground">
      <div className="flex items-center justify-between gap-3 border-b px-4 py-3 sm:px-5">
        <h3 className="text-sm font-semibold">Invoices</h3>
        <button
          type="button"
          onClick={() => {
            setPaid((value) => !value)
          }}
          className="h-9 w-36 rounded-[8px] bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          {paid ? "Undo" : "Mark all as paid"}
        </button>
      </div>
      <table className="w-full text-sm">
        <caption className="sr-only">Invoices and their status</caption>
        <thead>
          <tr className="text-left text-xs text-muted-foreground">
            <th className="px-4 py-2 font-medium sm:px-5">Invoice</th>
            <th className="px-4 py-2 text-right font-medium sm:px-5">Status</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {invoices.map((invoice, index) => (
            <tr key={invoice}>
              <td className="px-4 py-2.5 tabular-nums sm:px-5">Invoice #{invoice}</td>
              <td className="px-4 py-2.5 text-right sm:px-5">
                <StatusBadge
                  dense
                  temperament="calm"
                  index={index}
                  tone={paid ? "success" : "warning"}
                >
                  {paid ? "Paid" : "Due"}
                </StatusBadge>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p role="status" className="sr-only">
        {paid ? "Six invoices marked as paid" : ""}
      </p>
    </div>
  )
}
