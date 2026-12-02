import { PressedType } from "@/components/effects/pressed-type"
import { definePlayground } from "@/demos/playground"

export default definePlayground({
  component: "PressedType",
  presets: {
    clay: {
      colors: [
        "oklch(0.64 0.135 45)",
        "oklch(0.90 0.13 85)",
        "oklch(0.35 0.08 265)",
        "oklch(0.25 0.06 30)",
      ],
      intensity: 1,
    },
    sage: {
      colors: [
        "oklch(0.68 0.08 145)",
        "oklch(0.92 0.09 100)",
        "oklch(0.32 0.07 200)",
        "oklch(0.24 0.05 150)",
      ],
      intensity: 0.8,
    },
    ultramarine: {
      colors: [
        "oklch(0.50 0.15 265)",
        "oklch(0.85 0.10 220)",
        "oklch(0.22 0.09 285)",
        "oklch(0.18 0.07 270)",
      ],
      intensity: 1,
    },
  },
  controls: {
    temperament: { type: "select", options: ["calm", "lively", "playful"], default: "lively" },
    colors: {
      type: "colors",
      roles: ["plate", "key light", "shadow", "ink"],
      default: [
        "oklch(0.64 0.135 45)",
        "oklch(0.90 0.13 85)",
        "oklch(0.35 0.08 265)",
        "oklch(0.25 0.06 30)",
      ],
    },
    intensity: { type: "number", min: 0, max: 2, step: 0.05, default: 1 },
    speed: { type: "number", min: 0.25, max: 2.5, step: 0.05, default: 1 },
  },
  render: (props) => <PressedType className="h-full w-full" {...props} />,
})
