import { CopyButton } from "@/components/ui/copy-button"
import { definePlayground } from "@/demos/playground"

export default definePlayground({
  component: "CopyButton",
  controls: {
    value: { type: "text", default: "pnpm dlx shadcn@latest add @motionkit/copy-button" },
    variant: { type: "select", options: ["outline", "ghost"], default: "outline" },
    size: { type: "select", options: ["sm", "md", "lg"], default: "md" },
    showLabel: { type: "boolean", default: false },
    temperament: { type: "select", options: ["calm", "lively", "playful"], default: "lively" },
    resetAfter: { type: "number", min: 0.5, max: 6, step: 0.5, default: 2 },
    clearAfter: { type: "number", min: 0, max: 60, step: 5, default: 0 },
  },
  render: (props) => <CopyButton {...props} />,
})
