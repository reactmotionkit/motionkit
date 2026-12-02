import { Parasol } from "@/components/sections/parasol"
import { definePlayground } from "@/demos/playground"

const COLORS: Record<string, string | readonly string[]> = {
  canopy: "oklch(0.90 0.15 100)",
  stripe: "oklch(0.97 0.02 95)",
  paving: "oklch(0.84 0.07 45)",
  shade: "oklch(0.50 0.09 350)",
  pole: "oklch(0.62 0.21 30)",
  ink: "oklch(0.24 0.04 300)",
}

export default definePlayground({
  component: "Parasol",
  controls: {
    variant: { type: "select", options: ["striped", "plain", "scalloped"], default: "striped" },
    color_canopy: { type: "color", default: "oklch(0.90 0.15 100)", code: false },
    color_stripe: { type: "color", default: "oklch(0.97 0.02 95)", code: false },
    color_paving: { type: "color", default: "oklch(0.84 0.07 45)", code: false },
    color_shade: { type: "color", default: "oklch(0.50 0.09 350)", code: false },
    color_pole: { type: "color", default: "oklch(0.62 0.21 30)", code: false },
    color_ink: { type: "color", default: "oklch(0.24 0.04 300)", code: false },
  },
  // The colour pickers fill one `colors` prop; the code shows only the colours that changed.
  code: ({ values, props }) => {
    const changed = Object.keys(COLORS).filter(
      (key) => JSON.stringify(values[`color_${key}`]) !== JSON.stringify(COLORS[key]),
    )
    const colors = changed.length
      ? [
          `colors={{ ${changed.map((key) => `${key}: ${JSON.stringify(values[`color_${key}`])}`).join(", ")} }}`,
        ]
      : []
    return `<Parasol ${[...props, ...colors].join(" ")} />`
  },
  render: (v) => (
    <Parasol
      variant={v.variant}
      colors={{
        canopy: v.color_canopy,
        stripe: v.color_stripe,
        paving: v.color_paving,
        shade: v.color_shade,
        pole: v.color_pole,
        ink: v.color_ink,
      }}
    />
  ),
})
