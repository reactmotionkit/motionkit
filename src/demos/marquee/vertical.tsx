import { Marquee } from "@/components/ui/marquee"

const orders = [
  { id: "#4821", items: "2 items", total: "€84.00", status: "Paid" },
  { id: "#4822", items: "1 item", total: "€19.50", status: "Paid" },
  { id: "#4823", items: "4 items", total: "€212.40", status: "Refund requested" },
  { id: "#4824", items: "3 items", total: "€61.90", status: "Paid" },
]

export default function MarqueeVerticalDemo() {
  return (
    <div className="w-full max-w-xs rounded-2xl border bg-card text-card-foreground shadow-[0_1px_2px_oklch(0_0_0/0.04),0_12px_32px_-16px_oklch(0.3_0.05_260/0.25)]">
      <div className="flex items-baseline justify-between gap-3 px-4 pt-4">
        <h3 className="text-sm font-semibold">Incoming orders</h3>
        <p className="text-xs text-muted-foreground tabular-nums">38 today</p>
      </div>
      <Marquee
        aria-label="Incoming orders"
        direction="up"
        speed={18}
        gap="0.5rem"
        className="mt-3 mb-3 h-64 px-3"
      >
        {orders.map((order) => (
          <div
            key={order.id}
            className="flex items-center justify-between gap-3 rounded-xl border bg-background px-3 py-2.5"
          >
            <div className="min-w-0">
              <p className="text-sm font-medium tabular-nums">{order.id}</p>
              <p className="text-xs text-muted-foreground">{order.items}</p>
            </div>
            <div className="text-right">
              <p className="text-sm font-medium tabular-nums">{order.total}</p>
              <p className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                {order.status !== "Paid" && (
                  <span aria-hidden className="size-1.5 rounded-full bg-warning" />
                )}
                {order.status}
              </p>
            </div>
          </div>
        ))}
      </Marquee>
    </div>
  )
}
