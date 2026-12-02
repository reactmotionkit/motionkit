import { ShimmerButton } from "@/components/ui/shimmer-button"
import { definePlayground } from "@/demos/playground"

export default definePlayground({
  component: "ShimmerButton",
  controls: {
    variant: { type: "select", options: ["brand", "neutral"], default: "brand" },
    size: { type: "select", options: ["sm", "md", "lg"], default: "md" },
    trigger: { type: "select", options: ["hover", "loop"], default: "hover" },
    temperament: { type: "select", options: ["calm", "lively", "playful"], default: "lively" },
    interval: { type: "number", min: 0.5, max: 6, step: 0.1, default: 2.4 },
    cue: { type: "number", min: 0, max: 10, step: 1, default: 0 },
    disabled: { type: "boolean", default: false },
  },
  render: (props) => <ShimmerButton {...props}>Upgrade plan</ShimmerButton>,
  children: "Upgrade plan",
})
