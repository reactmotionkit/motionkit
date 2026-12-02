import { VelvetField } from "@/components/effects/velvet-field"
import { definePlayground } from "@/demos/playground"

export default definePlayground({
  component: "VelvetField",
  presets: {
    burgundy: {
      colors: [
        "oklch(0.33 0.13 15)",
        "oklch(0.78 0.12 50)",
        "oklch(0.20 0.07 340)",
        "oklch(0.60 0.10 250)",
        "oklch(0.96 0.02 85)",
      ],
      intensity: 0.6,
    },
    forest: {
      colors: [
        "oklch(0.30 0.08 155)",
        "oklch(0.76 0.10 120)",
        "oklch(0.17 0.05 170)",
        "oklch(0.60 0.08 220)",
        "oklch(0.95 0.03 100)",
      ],
      intensity: 0.42,
    },
    midnight: {
      colors: [
        "oklch(0.26 0.09 265)",
        "oklch(0.74 0.11 230)",
        "oklch(0.15 0.06 280)",
        "oklch(0.62 0.12 320)",
        "oklch(0.96 0.02 240)",
      ],
      intensity: 0.84,
    },
  },
  controls: {
    temperament: { type: "select", options: ["calm", "lively", "playful"], default: "lively" },
    colors: {
      type: "colors",
      roles: ["base", "sheen", "shadow", "cool rim", "cream"],
      default: [
        "oklch(0.33 0.13 15)",
        "oklch(0.78 0.12 50)",
        "oklch(0.20 0.07 340)",
        "oklch(0.60 0.10 250)",
        "oklch(0.96 0.02 85)",
      ],
    },
    intensity: { type: "number", min: 0, max: 1.2, step: 0.05, default: 0.6 },
    density: { type: "number", min: 0, max: 2, step: 0.05, default: 1 },
    speed: { type: "number", min: 0.25, max: 2.5, step: 0.05, default: 1 },
  },
  render: (props) => <VelvetField className="h-full w-full" {...props} />,
})
