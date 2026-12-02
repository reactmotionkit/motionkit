import { Breadcrumb } from "@/components/ui/breadcrumb"
import { definePlayground } from "@/demos/playground"

const PATH = [
  { id: "workspace", label: "Workspace", href: "#workspace" },
  { id: "projects", label: "Projects", href: "#projects" },
  { id: "finance", label: "Finance", href: "#finance" },
  { id: "reports", label: "Reports", href: "#reports" },
  { id: "q3", label: "Q3", href: "#q3" },
  {
    id: "budget-review",
    label: "Budget review",
    siblings: [
      { id: "budget-review", label: "Budget review", href: "#budget-review" },
      { id: "forecast", label: "Forecast", href: "#forecast" },
      { id: "payroll", label: "Payroll", href: "#payroll" },
    ],
  },
]

export default definePlayground({
  component: "Breadcrumb",
  controls: {
    temperament: { type: "select", options: ["calm", "lively", "playful"], default: "lively" },
    separator: { type: "select", options: ["ball", "chevron"], default: "ball" },
    size: { type: "select", options: ["sm", "md"], default: "md" },
    maxItems: { type: "number", min: 2, max: 6, step: 1, default: 4 },
    itemsAfterCollapse: { type: "number", min: 1, max: 4, step: 1, default: 2 },
  },
  render: (props) => (
    <div className="w-full max-w-xl">
      <Breadcrumb items={PATH} {...props} />
    </div>
  ),
})
