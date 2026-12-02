import { TangramWord } from "@/components/ui/tangram-word"
import { definePlayground } from "@/demos/playground"

export default definePlayground({
  component: "TangramWord",
  controls: {
    status: {
      type: "select",
      options: ["none", "live", "building", "failed", "paused"],
      default: "live",
    },
    text: { type: "text", default: "SHIP" },
    preset: { type: "select", options: ["fold", "mosaic", "seams"], default: "fold" },
    temperament: { type: "select", options: ["calm", "lively", "playful"], default: "lively" },
    size: { type: "number", min: 32, max: 240, step: 8, default: 120 },
    gap: { type: "number", min: 0, max: 8, step: 1, default: 3 },
    intro: { type: "boolean", default: true },
    interactive: { type: "boolean", default: true },
  },
  render: ({ status, text, ...props }) => (
    <div className="flex min-h-64 w-full items-center justify-center rounded-2xl border bg-card p-6">
      <TangramWord {...props} status={status === "none" ? undefined : status}>
        {text}
      </TangramWord>
    </div>
  ),
})
