import { Snowfall } from "@/components/effects/snowfall"
import { definePlayground } from "@/demos/playground"

const COLORS = ["oklch(0.99 0.006 240)", "oklch(0.6 0.05 250)", "oklch(1 0.02 220)"]

export default definePlayground({
  component: "Snowfall",
  presets: {
    steady: { preset: "steady", density: 22, drift: 8 },
    flurry: { preset: "flurry", density: 9, drift: 2 },
    "close-up": {
      preset: "close-up",
      density: 8,
      drift: 5,
      shape: "hexagon",
      colors: ["oklch(0.99 0.008 230)", "oklch(0.56 0.07 245)", "oklch(1 0.03 210)"],
    },
  },
  controls: {
    preset: { type: "select", options: ["flurry", "steady", "close-up"], default: "steady" },
    temperament: { type: "select", options: ["calm", "lively", "playful"], default: "lively" },
    active: { type: "boolean", default: true },
    layer: { type: "select", options: ["under", "over"], default: "under" },
    shape: { type: "select", options: ["disc", "hexagon"], default: "disc" },
    density: { type: "range", min: 0, max: 40, step: 1, default: 22 },
    drift: { type: "range", min: -30, max: 30, step: 1, unit: "°", default: 8 },
    colors: { type: "colors", roles: ["core", "shade", "rim"], default: COLORS },
  },
  render: (props) => (
    <Snowfall className="grid h-full w-full place-items-center bg-background" {...props}>
      <div className="rounded-2xl border border-border bg-card px-6 py-5 text-card-foreground shadow-sm">
        <p className="text-sm text-muted-foreground">Order #2041</p>
        <p className="mt-1 text-lg font-semibold">Ships before 22 December</p>
      </div>
    </Snowfall>
  ),
})
