"use client"

import { useRef } from "react"

import { Skeleton } from "@/components/ui/skeleton"

import { RefreshIcon, secondaryButton, useSimulatedFetch } from "./_fetch"

const orders = [
  { id: "5181", items: 3, who: "AN", status: "Paid · 2 h ago", amount: "€129.00" },
  { id: "5180", items: 1, who: "BE", status: "Paid · 3 h ago", amount: "€42.50" },
  { id: "5179", items: 6, who: "CL", status: "Refunded · 5 h ago", amount: "€310.00" },
  { id: "5178", items: 2, who: "DA", status: "Paid · yesterday", amount: "€88.90" },
]

export default function SkeletonDemo() {
  const card = useRef<HTMLDivElement>(null)
  const { loading, refresh } = useSimulatedFetch(card)

  return (
    <div
      ref={card}
      className="w-full max-w-[560px] rounded-2xl border bg-card text-card-foreground shadow-[0_1px_2px_0_rgb(0_0_0/0.05),0_12px_32px_-16px_rgb(0_0_0/0.25)]"
    >
      <div className="flex items-start justify-between gap-3 border-b py-3 ps-4 pe-2 sm:ps-5">
        <Skeleton.Root loading={loading} label="" className="min-w-0">
          <p className="text-xs text-muted-foreground">Revenue today</p>
          {/* The total is a slot of its own: the pill becomes the figure, which counts up. The
            orders list below announces the load, so this root stays silent. */}
          <Skeleton.Slot size="base" width="6rem" className="mt-0.5">
            <span className="block text-xl leading-6 font-semibold tracking-tight">
              <Skeleton.Count>€570.40</Skeleton.Count>
            </span>
          </Skeleton.Slot>
        </Skeleton.Root>
        <button
          type="button"
          data-action="refresh"
          disabled={loading}
          onClick={refresh}
          className={secondaryButton}
        >
          <RefreshIcon spinning={loading} />
          Refresh
        </button>
      </div>
      <Skeleton.Root
        loading={loading}
        preset="list"
        count={orders.length}
        label="Loading orders"
        doneLabel="Orders loaded"
        className="px-4 sm:px-5"
      >
        {orders.map((order) => (
          <Skeleton.ListItem
            key={order.id}
            avatar={order.who}
            title={`Order #${order.id} · ${String(order.items)} ${order.items === 1 ? "item" : "items"}`}
            meta={order.status}
            trailing={order.amount}
          />
        ))}
      </Skeleton.Root>
    </div>
  )
}
