import { LittlePlanet } from "@/components/effects/little-planet"
import { definePlayground } from "@/demos/playground"

export default definePlayground({
  component: "LittlePlanet",
  presets: {
    cobalt: {
      colors: ["oklch(0.42 0.14 255)", "oklch(0.33 0.13 258)", "oklch(0.97 0.01 90)"],
      intensity: 1,
    },
    terracotta: {
      colors: ["oklch(0.50 0.13 40)", "oklch(0.39 0.11 35)", "oklch(0.95 0.02 80)"],
      intensity: 0.8,
    },
    olive: {
      colors: ["oklch(0.42 0.08 125)", "oklch(0.32 0.07 130)", "oklch(0.96 0.02 100)"],
      intensity: 1.2,
    },
  },
  controls: {
    temperament: { type: "select", options: ["calm", "lively", "playful"], default: "lively" },
    colors: {
      type: "colors",
      roles: ["ground", "shadow", "rim"],
      default: ["oklch(0.42 0.14 255)", "oklch(0.33 0.13 258)", "oklch(0.97 0.01 90)"],
    },
    radius: { type: "number", min: 0, max: 1, step: 0.05, default: 0.34 },
    intensity: { type: "number", min: 0, max: 2, step: 0.05, default: 1 },
    speed: { type: "number", min: 0.25, max: 2.5, step: 0.05, default: 1 },
    span: { type: "number", min: 0.1, max: 0.6, step: 0.01, default: 0.36 },
    scrim: { type: "number", min: 0, max: 1, step: 0.05, default: 0.6 },
  },
  render: (props) => (
    <LittlePlanet src="/effects/chora-nadir.webp" style={{ height: 384 }} {...props} />
  ),
})
