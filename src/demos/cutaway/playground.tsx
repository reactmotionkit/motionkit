import { Cutaway } from "@/components/effects/cutaway"
import { definePlayground } from "@/demos/playground"

export default definePlayground({
  component: "Cutaway",
  presets: {
    dusk: {
      colors: [
        "oklch(0.95 0.03 85)",
        "oklch(0.20 0.04 50)",
        "oklch(0.80 0.14 55)",
        "oklch(0.55 0.16 20)",
        "oklch(0.30 0.10 290)",
        "oklch(0.90 0.16 80)",
        "oklch(0.72 0.17 52)",
      ],
      intensity: 1,
    },
    atlantic: {
      colors: [
        "oklch(0.96 0.015 230)",
        "oklch(0.22 0.05 255)",
        "oklch(0.78 0.10 220)",
        "oklch(0.52 0.12 240)",
        "oklch(0.28 0.09 270)",
        "oklch(0.90 0.11 190)",
        "oklch(0.66 0.14 235)",
      ],
      intensity: 0.7,
    },
    mono: {
      colors: [
        "oklch(0.95 0.005 90)",
        "oklch(0.18 0.005 90)",
        "oklch(0.75 0.01 90)",
        "oklch(0.48 0.01 90)",
        "oklch(0.28 0.01 90)",
        "oklch(0.92 0.01 90)",
        "oklch(0.60 0.01 90)",
      ],
      intensity: 0.85,
    },
  },
  controls: {
    temperament: { type: "select", options: ["calm", "lively", "playful"], default: "lively" },
    colors: {
      type: "colors",
      roles: ["paper", "ink", "sky", "lit sand", "shadow", "rim", "edge"],
      default: [
        "oklch(0.95 0.03 85)",
        "oklch(0.20 0.04 50)",
        "oklch(0.80 0.14 55)",
        "oklch(0.55 0.16 20)",
        "oklch(0.30 0.10 290)",
        "oklch(0.90 0.16 80)",
        "oklch(0.72 0.17 52)",
      ],
    },
    intensity: { type: "number", min: 0, max: 2, step: 0.05, default: 1 },
    speed: { type: "number", min: 0.25, max: 2.5, step: 0.05, default: 1 },
  },
  render: (props) => (
    <Cutaway className="h-full w-full" image="/effects/dunes.webp" {...props}>
      <div className="p-6 text-2xl font-semibold">Your page content</div>
    </Cutaway>
  ),
})
