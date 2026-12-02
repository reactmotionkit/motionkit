import { PlungerButton } from "@/components/ui/plunger-button"
import { definePlayground } from "@/demos/playground"

const wait = () =>
  new Promise<void>((resolve) => {
    window.setTimeout(resolve, 1400)
  })

export default definePlayground({
  component: "PlungerButton",
  controls: {
    preset: { type: "select", options: ["plunger", "quick", "heavy"], default: "plunger" },
    temperament: { type: "select", options: ["calm", "lively", "playful"], default: "lively" },
    resetAfter: { type: "number", min: 1000, max: 5000, step: 500, default: 2500 },
    disabled: { type: "boolean", default: false },
  },
  render: (props) => (
    <div className="grid min-h-56 w-full place-items-center p-12">
      <PlungerButton {...props} onCommit={wait}>
        Deploy to prod
      </PlungerButton>
    </div>
  ),
  children: "Deploy to prod",
})
