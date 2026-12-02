import {
  CATEGORY_THREE_COLORS as C,
  CategoryThree,
  type CategoryThreeColors,
} from "@/components/sections/category-three"
import { IMAGE } from "@/demos/category-three/default"
import { definePlayground } from "@/demos/playground"

const KEYS = Object.keys(C) as (keyof CategoryThreeColors)[]

// Only the picked colours are passed; the code shows only those.
const changed = (values: Record<string, unknown>) =>
  KEYS.filter((key) => values[`color_${key}`] !== C[key])

export default definePlayground({
  component: "CategoryThree",
  controls: {
    variant: { type: "select", options: ["held", "resting", "strip"], default: "held" },
    color_sky: { type: "color", default: C.sky, code: false },
    color_glare: { type: "color", default: C.glare, code: false },
    color_ink: { type: "color", default: C.ink, code: false },
    color_acetate: { type: "color", default: C.acetate, code: false },
    color_case: { type: "color", default: C.case, code: false },
    color_lining: { type: "color", default: C.lining, code: false },
    color_rule: { type: "color", default: C.rule, code: false },
    color_pencil: { type: "color", default: C.pencil, code: false },
    color_card: { type: "color", default: C.card, code: false },
    color_shadow: { type: "color", default: C.shadow, code: false },
  },
  code: ({ values, props }) => {
    const keys = changed(values)
    const colors = keys.length
      ? [
          `colors={{ ${keys.map((key) => `${key}: ${JSON.stringify(values[`color_${key}`])}`).join(", ")} }}`,
        ]
      : []
    return `<CategoryThree image="/sea.webp" ${[...props, ...colors].join(" ")} />`
  },
  render: (v) => (
    <CategoryThree
      image={IMAGE}
      variant={v.variant}
      colors={
        Object.fromEntries(
          changed(v).map((key) => [key, v[`color_${key}`]]),
        ) as Partial<CategoryThreeColors>
      }
    />
  ),
})
