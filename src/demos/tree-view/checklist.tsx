"use client"

import { useState } from "react"

import { type TreeNode, TreeView } from "@/components/ui/tree-view"

const FOLDERS: TreeNode[] = [
  {
    id: "finance",
    label: "Finance",
    children: [
      { id: "invoices", label: "Invoices" },
      { id: "payroll", label: "Payroll", disabled: true },
      { id: "reports", label: "Reports" },
    ],
  },
  {
    id: "marketing",
    label: "Marketing",
    children: [
      { id: "brand", label: "Brand kit" },
      { id: "campaigns", label: "Campaigns" },
    ],
  },
  {
    id: "product",
    label: "Product",
    children: [
      { id: "specs", label: "Specs" },
      { id: "research", label: "Research" },
    ],
  },
  { id: "handbook", label: "Team handbook" },
]

/** Role editor: which folders the "Analyst" role can open. Checking a folder checks its branch. */
export default function TreeViewChecklistDemo() {
  const [checked, setChecked] = useState<string[]>(["invoices", "reports", "brand"])

  return (
    <div className="flex w-full max-w-[420px] flex-col gap-3 rounded-[12px] bg-background p-4 shadow-[0_0_0_1px_var(--border)]">
      <header className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-medium">Folder access</h3>
          <p className="text-xs text-muted-foreground">Role: Analyst · {checked.length} folders</p>
        </div>
        <button
          type="button"
          className="h-9 shrink-0 rounded-[8px] bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90"
        >
          Save
        </button>
      </header>
      <TreeView
        aria-label="Folder access"
        preset="checklist"
        items={FOLDERS}
        defaultExpanded={["finance", "marketing"]}
        defaultSelected="finance"
        checked={checked}
        onCheckedChange={setChecked}
      />
      <p className="text-xs text-muted-foreground">Payroll is managed by the Finance admin role.</p>
    </div>
  )
}
