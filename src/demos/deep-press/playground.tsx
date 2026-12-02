import { DeepPress } from "@/components/effects/deep-press"
import { definePlayground } from "@/demos/playground"

export default definePlayground({
  component: "DeepPress",
  presets: {
    keycap: { holdMs: 900 },
    pedal: { holdMs: 900 },
    arcade: { holdMs: 900 },
  },
  controls: {
    size: { type: "select", options: ["sm", "md", "lg"], default: "md" },
    color: { type: "color", default: "var(--primary)" },
    wallColor: { type: "color", default: "#120a75" },
    confirmColor: { type: "color", default: "#16a34a" },
    textColor: { type: "color", default: "var(--primary-foreground)" },
    confirmTextColor: { type: "color", default: "#ffffff" },
    holdMs: { type: "number", min: 400, max: 2000, step: 50, default: 900 },
    resetMs: { type: "number", min: 600, max: 4000, step: 100, default: 1800 },
  },
  render: (props) => (
    <div className="grid h-full w-full place-items-center p-6 pb-14">
      <DeepPress confirmLabel="Done" {...props}>
        Hold to deploy
      </DeepPress>
    </div>
  ),
  children: "Hold to deploy",
})
