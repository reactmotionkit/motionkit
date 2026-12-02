import { Progress } from "@/components/ui/progress"
import { definePlayground } from "@/demos/playground"

export default definePlayground({
  component: "Progress",
  controls: {
    temperament: { type: "select", options: ["calm", "lively", "playful"], default: "lively" },
    variant: { type: "select", options: ["bar", "meter", "ring"], default: "bar" },
    size: { type: "select", options: ["sm", "md"], default: "md" },
    tone: {
      type: "select",
      options: ["default", "success", "warning", "destructive", "neutral"],
      default: "default",
    },
    value: { type: "number", min: 0, max: 100, step: 1, default: 64 },
    indeterminate: { type: "boolean", default: false },
  },
  render: ({ value, indeterminate, ...props }) => (
    <div className="w-full max-w-sm">
      <Progress label="Import" value={indeterminate ? null : value} {...props} />
    </div>
  ),
})
