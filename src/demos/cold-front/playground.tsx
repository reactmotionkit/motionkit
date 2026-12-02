import { ColdFront } from "@/components/effects/cold-front"
import { definePlayground } from "@/demos/playground"

export default definePlayground({
  component: "ColdFront",
  presets: {
    alpine: { intensity: 1, colors: ["oklch(0.97 0.005 90)", "oklch(0.86 0.015 240)"] },
    dusk: { intensity: 0.85, colors: ["oklch(0.91 0.05 30)", "oklch(0.72 0.07 320)"] },
    glacier: { intensity: 1.15, colors: ["oklch(0.93 0.035 225)", "oklch(0.74 0.06 245)"] },
  },
  controls: {
    temperament: { type: "select", options: ["calm", "lively", "playful"], default: "lively" },
    intensity: { type: "number", min: 0, max: 2, step: 0.05, default: 1 },
    speed: { type: "number", min: 0.25, max: 2.5, step: 0.05, default: 1 },
    colors: {
      type: "colors",
      roles: ["snow tint", "overcast tint"],
      default: ["oklch(0.97 0.005 90)", "oklch(0.86 0.015 240)"],
    },
  },
  render: (props) => (
    <ColdFront
      summerImage="/effects/cold-front-summer.webp"
      winterImage="/effects/cold-front-winter.webp"
      className="w-full"
      stageHeight="24rem"
      {...props}
    />
  ),
})
