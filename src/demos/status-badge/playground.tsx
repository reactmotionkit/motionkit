import { StatusBadge } from "@/components/ui/status-badge"
import { definePlayground } from "@/demos/playground"

export default definePlayground({
  component: "StatusBadge",
  controls: {
    temperament: { type: "select", options: ["calm", "lively", "playful"], default: "lively" },
    tone: {
      type: "select",
      options: ["neutral", "info", "success", "warning", "destructive", "live"],
      default: "live",
    },
    label: { type: "text", default: "Running" },
    detail: { type: "text", default: "Started by the nightly schedule." },
    size: { type: "select", options: ["sm", "md"], default: "md" },
    marker: { type: "select", options: ["dot", "none"], default: "dot" },
    labelHidden: { type: "boolean", default: false },
    announce: { type: "boolean", default: false },
  },
  render: ({ label, detail, ...props }) => (
    <StatusBadge {...props} detail={detail || undefined}>
      {label || "Status"}
    </StatusBadge>
  ),
})
