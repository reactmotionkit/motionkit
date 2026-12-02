import type { TreeNode } from "@/components/ui/tree-view"

/** A shared drive of a fictional company: placeholder folders and files only. */
export const DRIVE: TreeNode[] = [
  {
    id: "finance",
    label: "Finance",
    meta: "3 folders",
    children: [
      {
        id: "2026",
        label: "2026",
        meta: "4 items",
        children: [
          {
            id: "q3-reports",
            label: "Q3 reports",
            meta: "12 files",
            children: [
              { id: "q3-summary", label: "Q3 summary.pdf", meta: "1.2 MB" },
              { id: "q3-cashflow", label: "Cash flow.xlsx", meta: "340 KB" },
            ],
          },
          {
            id: "invoices",
            label: "Invoices",
            meta: "48 files",
            children: [
              { id: "inv-0712", label: "INV-0712.pdf", meta: "88 KB" },
              { id: "inv-0713", label: "INV-0713.pdf", meta: "91 KB" },
            ],
          },
          {
            id: "payroll",
            label: "Payroll",
            meta: "Restricted",
            children: [{ id: "payroll-sept", label: "September.csv", meta: "24 KB" }],
          },
          { id: "budget", label: "Budget 2026.xlsx", meta: "512 KB" },
        ],
      },
      {
        id: "2025",
        label: "2025",
        meta: "Archived",
        children: [{ id: "2025-close", label: "Year-end close.pdf", meta: "2.4 MB" }],
      },
      { id: "policies", label: "Expense policy.pdf", meta: "180 KB" },
    ],
  },
  {
    id: "marketing",
    label: "Marketing",
    meta: "2 folders",
    children: [
      { id: "brand", label: "Brand kit", meta: "16 files", children: [] },
      { id: "campaigns", label: "Campaigns", meta: "9 files", children: [] },
    ],
  },
  {
    id: "product",
    label: "Product",
    meta: "1 folder",
    children: [{ id: "specs", label: "Specs", meta: "21 files", children: [] }],
  },
  { id: "handbook", label: "Team handbook.pdf", meta: "3.1 MB" },
]
