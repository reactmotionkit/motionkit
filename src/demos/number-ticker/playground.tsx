import { NumberTicker } from "@/components/ui/number-ticker"
import { definePlayground } from "@/demos/playground"

export default definePlayground({
  component: "NumberTicker",
  controls: {
    value: { type: "number", min: 0, max: 100000, step: 100, default: 12480 },
    from: { type: "number", min: 0, max: 100000, step: 100, default: 0 },
    duration: { type: "number", min: 0.2, max: 4, step: 0.1, default: 1.8 },
    trend: { type: "boolean", default: true },
    temperament: { type: "select", options: ["calm", "lively", "playful"], default: "lively" },
  },
  render: ({ value, ...props }) => (
    // Remount when anything but the value changes; a new value rolls and marks what moved.
    <NumberTicker
      key={JSON.stringify(props)}
      value={value}
      className="text-6xl font-semibold tracking-tight"
      {...props}
    />
  ),
})
