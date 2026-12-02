import { Planisphere } from "@/components/sections/planisphere"
import { definePlayground } from "@/demos/playground"

const COLORS: Record<string, string | readonly string[]> = {
  sleeve: "oklch(0.93 0.035 85)",
  ochre: "oklch(0.74 0.13 70)",
  index: "oklch(0.60 0.19 32)",
  night: "oklch(0.27 0.08 268)",
  milky: "oklch(0.45 0.07 255)",
  ink: "oklch(0.22 0.03 268)",
  paper: "oklch(0.95 0.03 88)",
  pencil: "oklch(0.49 0.17 30)",
  brass: "oklch(0.72 0.11 80)",
}

export default definePlayground({
  component: "Planisphere",
  controls: {
    variant: { type: "select", options: ["sleeve", "day-print", "slot"], default: "sleeve" },
    color_sleeve: { type: "color", default: "oklch(0.93 0.035 85)", code: false },
    color_ochre: { type: "color", default: "oklch(0.74 0.13 70)", code: false },
    color_index: { type: "color", default: "oklch(0.60 0.19 32)", code: false },
    color_night: { type: "color", default: "oklch(0.27 0.08 268)", code: false },
    color_milky: { type: "color", default: "oklch(0.45 0.07 255)", code: false },
    color_ink: { type: "color", default: "oklch(0.22 0.03 268)", code: false },
    color_paper: { type: "color", default: "oklch(0.95 0.03 88)", code: false },
    color_pencil: { type: "color", default: "oklch(0.49 0.17 30)", code: false },
    color_brass: { type: "color", default: "oklch(0.72 0.11 80)", code: false },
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
    return `<Planisphere ${[...props, ...colors].join(" ")} />`
  },
  render: (v) => (
    <Planisphere
      variant={v.variant}
      colors={{
        sleeve: v.color_sleeve,
        ochre: v.color_ochre,
        index: v.color_index,
        night: v.color_night,
        milky: v.color_milky,
        ink: v.color_ink,
        paper: v.color_paper,
        pencil: v.color_pencil,
        brass: v.color_brass,
      }}
    />
  ),
})
