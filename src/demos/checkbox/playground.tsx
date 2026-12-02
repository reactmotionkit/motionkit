import { Checkbox } from "@/components/ui/checkbox"
import { definePlayground } from "@/demos/playground"

export default definePlayground({
  component: "Checkbox",
  controls: {
    temperament: { type: "select", options: ["calm", "lively", "playful"], default: "lively" },
    size: { type: "select", options: ["sm", "md"], default: "md" },
    defaultChecked: { type: "boolean", default: false },
    invalid: { type: "boolean", default: false },
    disabled: { type: "boolean", default: false },
  },
  render: ({ defaultChecked, ...props }) => (
    <Checkbox
      key={String(defaultChecked)}
      aria-label="Include archived invoices"
      defaultChecked={defaultChecked}
      {...props}
    />
  ),
})
