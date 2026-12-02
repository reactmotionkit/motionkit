import { Skeleton } from "@/components/ui/skeleton"
import { definePlayground } from "@/demos/playground"

const rows = [
  { who: "AN", title: "Order #5181 · 3 items", meta: "Paid · 2 h ago", amount: "€129.00" },
  { who: "BE", title: "Order #5180 · 1 item", meta: "Paid · 3 h ago", amount: "€42.50" },
  { who: "CL", title: "Order #5179 · 6 items", meta: "Refunded · 5 h ago", amount: "€310.00" },
  { who: "DA", title: "Order #5178 · 2 items", meta: "Paid · yesterday", amount: "€88.90" },
]

export default definePlayground({
  component: "Skeleton.Root",
  controls: {
    preset: { type: "select", options: ["list", "card", "table"], default: "list" },
    loading: { type: "boolean", default: true },
    sweep: { type: "boolean", default: true },
    roll: { type: "boolean", default: true },
    error: { type: "text", default: "" },
    temperament: { type: "select", options: ["calm", "lively", "playful"], default: "lively" },
  },
  render: ({ preset, ...props }) => (
    <div className="w-full max-w-xl rounded-2xl border bg-card p-4 text-card-foreground">
      <Skeleton.Root {...props} preset={preset} count={preset === "card" ? 2 : 4} rows={4}>
        {rows
          .slice(0, preset === "card" ? 2 : 4)
          .map((row) =>
            preset === "list" ? (
              <Skeleton.ListItem
                key={row.title}
                avatar={row.who}
                title={row.title}
                meta={row.meta}
                trailing={row.amount}
              />
            ) : preset === "card" ? (
              <Skeleton.CardItem
                key={row.title}
                media={<div className="aspect-video w-full rounded-[8px] bg-muted" />}
                title={row.title}
                description={row.meta}
                footerLabel={row.amount}
              />
            ) : (
              <Skeleton.TableRow
                key={row.title}
                cells={[row.title, row.meta, row.who, row.amount]}
              />
            ),
          )}
      </Skeleton.Root>
    </div>
  ),
  children: "{rows}",
})
