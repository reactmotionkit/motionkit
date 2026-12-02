import { BluePeter } from "@/components/sections/blue-peter"
import { definePlayground } from "@/demos/playground"

const COLORS: Record<string, string | readonly string[]> = {
  field: "oklch(0.42 0.16 262)",
  panel: "oklch(0.96 0.02 95)",
  rope: "oklch(0.78 0.07 80)",
  brass: "oklch(0.76 0.12 85)",
  signal: "oklch(0.60 0.22 30)",
  ink: "oklch(0.22 0.05 265)",
}

export default definePlayground({
  component: "BluePeter",
  controls: {
    variant: { type: "select", options: ["frame", "halves", "swallowtail"], default: "frame" },
    color_field: { type: "color", default: "oklch(0.42 0.16 262)", code: false },
    color_panel: { type: "color", default: "oklch(0.96 0.02 95)", code: false },
    color_rope: { type: "color", default: "oklch(0.78 0.07 80)", code: false },
    color_brass: { type: "color", default: "oklch(0.76 0.12 85)", code: false },
    color_signal: { type: "color", default: "oklch(0.60 0.22 30)", code: false },
    color_ink: { type: "color", default: "oklch(0.22 0.05 265)", code: false },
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
    return `<BluePeter ${[...props, ...colors].join(" ")} />`
  },
  render: (v) => (
    <BluePeter
      variant={v.variant}
      colors={{
        field: v.color_field,
        panel: v.color_panel,
        rope: v.color_rope,
        brass: v.color_brass,
        signal: v.color_signal,
        ink: v.color_ink,
      }}
    />
  ),
})
