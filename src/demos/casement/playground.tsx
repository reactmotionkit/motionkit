import { Casement } from "@/components/effects/casement"
import { definePlayground } from "@/demos/playground"

export default definePlayground({
  component: "Casement",
  presets: {
    straw: {
      colors: [
        "oklch(93% 0.04 100)",
        "oklch(45% 0.2 265)",
        "oklch(62% 0.21 30)",
        "oklch(36% 0.08 290)",
        "oklch(85% 0.12 160)",
        "oklch(82% 0.12 60)",
      ],
      intensity: 1,
    },
    terrazzo: {
      colors: [
        "oklch(91% 0.03 60)",
        "oklch(40% 0.14 150)",
        "oklch(60% 0.19 40)",
        "oklch(32% 0.07 240)",
        "oklch(84% 0.13 95)",
        "oklch(80% 0.12 20)",
      ],
      intensity: 0.85,
    },
    "night-shift": {
      colors: [
        "oklch(30% 0.05 260)",
        "oklch(84% 0.13 90)",
        "oklch(72% 0.17 35)",
        "oklch(90% 0.05 210)",
        "oklch(40% 0.16 280)",
        "oklch(45% 0.14 200)",
      ],
      intensity: 1.2,
    },
  },
  controls: {
    temperament: { type: "select", options: ["calm", "lively", "playful"], default: "lively" },
    colors: {
      type: "colors",
      roles: [
        "day wall",
        "first ink",
        "second ink",
        "dusk wall",
        "first dusk ink",
        "second dusk ink",
      ],
      default: [
        "oklch(93% 0.04 100)",
        "oklch(45% 0.2 265)",
        "oklch(62% 0.21 30)",
        "oklch(36% 0.08 290)",
        "oklch(85% 0.12 160)",
        "oklch(82% 0.12 60)",
      ],
    },
    intensity: { type: "number", min: 0, max: 2, step: 0.05, default: 1 },
    speed: { type: "number", min: 0.25, max: 2.5, step: 0.05, default: 1 },
  },
  render: (props) => <Casement className="h-full w-full" {...props} />,
})
