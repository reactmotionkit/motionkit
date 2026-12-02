import { ThinAir } from "@/components/effects/thin-air"
import { definePlayground } from "@/demos/playground"

export default definePlayground({
  component: "ThinAir",
  presets: {
    lemon: { colors: ["oklch(93% 0.17 100)", "oklch(20% 0.05 280)"], intensity: 1 },
    paper: { colors: ["oklch(96% 0.01 90)", "oklch(22% 0.02 260)"], intensity: 0.8 },
    dusk: { colors: ["oklch(28% 0.06 290)", "oklch(95% 0.03 95)"], intensity: 1.25 },
  },
  controls: {
    temperament: { type: "select", options: ["calm", "lively", "playful"], default: "lively" },
    colors: {
      type: "colors",
      roles: ["sheet", "ink"],
      default: ["oklch(93% 0.17 100)", "oklch(20% 0.05 280)"],
    },
    intensity: { type: "number", min: 0, max: 2, step: 0.05, default: 1 },
    speed: { type: "number", min: 0.25, max: 2.5, step: 0.05, default: 1 },
  },
  render: (props) => (
    <ThinAir src="/effects/cosmos-noon.webp" className="h-full w-full" {...props} />
  ),
})
