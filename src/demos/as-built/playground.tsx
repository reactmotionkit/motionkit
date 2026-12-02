import { AsBuilt } from "@/components/effects/as-built"
import { definePlayground } from "@/demos/playground"

export default definePlayground({
  component: "AsBuilt",
  presets: {
    cobalt: {
      colors: [
        "oklch(0.32 0.12 262)",
        "oklch(0.96 0.01 90)",
        "oklch(0.82 0.14 70)",
        "oklch(0.19 0.07 262)",
      ],
      intensity: 1,
    },
    sepia: {
      colors: [
        "oklch(0.34 0.07 60)",
        "oklch(0.95 0.02 85)",
        "oklch(0.8 0.13 75)",
        "oklch(0.2 0.05 50)",
      ],
      intensity: 0.8,
    },
    verdigris: {
      colors: [
        "oklch(0.34 0.08 175)",
        "oklch(0.95 0.015 150)",
        "oklch(0.82 0.14 80)",
        "oklch(0.2 0.05 180)",
      ],
      intensity: 1.2,
    },
  },
  controls: {
    temperament: { type: "select", options: ["calm", "lively", "playful"], default: "lively" },
    colors: {
      type: "colors",
      roles: ["paper", "chalk lines", "warm lights", "deep shadow"],
      default: [
        "oklch(0.32 0.12 262)",
        "oklch(0.96 0.01 90)",
        "oklch(0.82 0.14 70)",
        "oklch(0.19 0.07 262)",
      ],
    },
    intensity: { type: "number", min: 0, max: 2, step: 0.05, default: 1 },
    speed: { type: "number", min: 0.25, max: 2.5, step: 0.05, default: 1 },
  },
  render: (props) => (
    <AsBuilt className="relative h-full w-full" image="/effects/future-city.webp" {...props} />
  ),
})
