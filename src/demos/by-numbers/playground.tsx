import { ByNumbers } from "@/components/effects/by-numbers"
import { definePlayground } from "@/demos/playground"

export default definePlayground({
  component: "ByNumbers",
  presets: {
    linen: { colors: ["oklch(0.95 0.02 85)", "oklch(0.45 0.03 250)"], intensity: 1 },
    newsprint: { colors: ["oklch(0.9 0.015 90)", "oklch(0.32 0.02 260)"], intensity: 0.85 },
    blueprint: { colors: ["oklch(0.93 0.03 230)", "oklch(0.4 0.09 255)"], intensity: 1.2 },
  },
  controls: {
    temperament: { type: "select", options: ["calm", "lively", "playful"], default: "lively" },
    colors: {
      type: "colors",
      roles: ["canvas", "printed outlines and numbers"],
      default: ["oklch(0.95 0.02 85)", "oklch(0.45 0.03 250)"],
    },
    intensity: { type: "number", min: 0, max: 2, step: 0.05, default: 1 },
    speed: { type: "number", min: 0.25, max: 2.5, step: 0.05, default: 1 },
  },
  render: (props) => (
    <ByNumbers
      regions="/effects/by-numbers-regions.png"
      lines="/effects/by-numbers-lines.webp"
      photo="/effects/platform.webp"
      style={{ height: 384 }}
      {...props}
    />
  ),
})
