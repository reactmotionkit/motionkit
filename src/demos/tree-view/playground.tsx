import { TreeView } from "@/components/ui/tree-view"
import { definePlayground } from "@/demos/playground"

import { DRIVE } from "./_drive"

export default definePlayground({
  component: "TreeView",
  controls: {
    preset: { type: "select", options: ["files", "outline", "checklist"], default: "files" },
    temperament: { type: "select", options: ["calm", "lively", "playful"], default: "lively" },
    size: { type: "select", options: ["sm", "md"], default: "md" },
    indent: { type: "number", min: 16, max: 32, step: 2, default: 20 },
    multiple: { type: "boolean", default: false },
    disabled: { type: "boolean", default: false },
  },
  render: (props) => (
    <div className="w-full max-w-[340px] rounded-[12px] bg-background p-3 shadow-[0_0_0_1px_var(--border)]">
      <TreeView
        aria-label="Shared drive"
        items={DRIVE}
        defaultExpanded={["finance", "2026"]}
        defaultSelected="q3-reports"
        {...props}
      />
    </div>
  ),
})
