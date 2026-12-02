import { Marquee } from "@/components/ui/marquee"
import { definePlayground } from "@/demos/playground"

const events = [
  { service: "api-gateway", text: "Deployed v2.14.0" },
  { service: "checkout", text: "p95 latency 412 ms" },
  { service: "worker-pool", text: "Scaled 6 → 9 nodes" },
  { service: "search", text: "Resolved INC-208" },
]

export default definePlayground({
  component: "Marquee",
  controls: {
    direction: { type: "select", options: ["left", "right"], default: "left" },
    speed: { type: "number", min: 10, max: 160, step: 5, default: 28 },
    pauseOnHover: { type: "boolean", default: true },
    paused: { type: "boolean", default: false },
    fade: { type: "boolean", default: true },
    temperament: { type: "select", options: ["calm", "lively", "playful"], default: "lively" },
  },
  render: (props) => (
    <Marquee
      aria-label="Production events"
      gap="0.5rem"
      className="w-full max-w-2xl rounded-2xl border bg-card py-2.5"
      {...props}
    >
      {events.map((event) => (
        <button
          key={event.service}
          type="button"
          className="inline-flex h-8 items-center gap-2 rounded-full px-3 text-xs whitespace-nowrap hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <span className="font-medium">{event.service}</span>
          <span className="text-muted-foreground">{event.text}</span>
        </button>
      ))}
    </Marquee>
  ),
  children: "{events}",
})
