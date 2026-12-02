import { Switch } from "@/components/ui/switch"
import { definePlayground } from "@/demos/playground"

export default definePlayground({
  component: "Switch",
  controls: {
    temperament: { type: "select", options: ["calm", "lively", "playful"], default: "lively" },
    size: { type: "select", options: ["sm", "md", "lg"], default: "md" },
    defaultChecked: { type: "boolean", default: false },
    disabled: { type: "boolean", default: false },
  },
  render: ({ defaultChecked, ...props }) => (
    <Switch
      key={String(defaultChecked)}
      aria-label="Airplane mode"
      defaultChecked={defaultChecked}
      {...props}
    />
  ),
})
