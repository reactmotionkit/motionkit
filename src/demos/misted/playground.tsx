import { MISTED_DEFAULT_COLORS as C, Misted } from "@/components/sections/misted"
import { definePlayground } from "@/demos/playground"

const KEYS = Object.keys(C) as (keyof typeof C)[]

export default definePlayground({
  component: "Misted",
  controls: {
    variant: { type: "select", options: ["pane", "triptych", "porthole"], default: "pane" },
    color_amber: { type: "color", default: C.amber, code: false },
    color_cedar: { type: "color", default: C.cedar, code: false },
    color_cobalt: { type: "color", default: C.cobalt, code: false },
    color_mist: { type: "color", default: C.mist, code: false },
    color_ink: { type: "color", default: C.ink, code: false },
    color_mercury: { type: "color", default: C.mercury, code: false },
  },
  // The colour pickers fill one `colors` prop; the code shows only the colours that changed.
  code: ({ values, props }) => {
    const changed = KEYS.filter((key) => values[`color_${key}`] !== C[key])
    const colors = changed.length
      ? [
          `colors={{ ${changed.map((key) => `${key}: ${JSON.stringify(values[`color_${key}`])}`).join(", ")} }}`,
        ]
      : []
    return `<Misted image="/city.webp" ${[...props, ...colors].join(" ")} />`
  },
  render: (v) => (
    <Misted
      image="/sections/city.webp"
      variant={v.variant}
      colors={{
        amber: v.color_amber,
        cedar: v.color_cedar,
        cobalt: v.color_cobalt,
        mist: v.color_mist,
        ink: v.color_ink,
        mercury: v.color_mercury,
      }}
    />
  ),
})
