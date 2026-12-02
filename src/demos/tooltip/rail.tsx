"use client"

import { useState } from "react"

import { Tooltip } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"

import { iconButton, icons } from "./_icons"

const NAV = [
  { id: "dashboard", label: "Dashboard", icon: icons.dashboard },
  { id: "inbox", label: "Inbox", icon: icons.inbox },
  { id: "orders", label: "Orders", icon: icons.orders },
  { id: "settings", label: "Settings", icon: icons.settings },
] as const

export default function TooltipRailDemo() {
  const [current, setCurrent] = useState<string>("orders")
  const page = NAV.find((item) => item.id === current)?.label ?? ""
  return (
    <Tooltip.Provider>
      <div className="flex h-[300px] w-full max-w-[520px] overflow-hidden rounded-[12px] bg-card text-card-foreground shadow-[0_0_0_1px_var(--border),0_8px_24px_-16px_rgb(0_0_0/0.25)]">
        <nav aria-label="Main" className="border-r border-border p-2">
          <Tooltip.Group orientation="vertical" className="flex flex-col gap-1">
            {NAV.map((item) => (
              <Tooltip key={item.id}>
                <Tooltip.Trigger>
                  <button
                    type="button"
                    aria-label={item.label}
                    aria-current={item.id === current ? "page" : undefined}
                    onClick={() => {
                      setCurrent(item.id)
                    }}
                    className={cn(
                      iconButton,
                      "size-8",
                      item.id === current && "bg-accent text-foreground",
                    )}
                  >
                    {item.icon}
                  </button>
                </Tooltip.Trigger>
                <Tooltip.Content side="right">{item.label}</Tooltip.Content>
              </Tooltip>
            ))}
          </Tooltip.Group>
        </nav>
        <div className="flex-1 space-y-3 p-5">
          <h3 className="text-base font-semibold">{page}</h3>
          <div className="h-3 w-3/4 rounded-full bg-muted" />
          <div className="h-3 w-1/2 rounded-full bg-muted" />
          <div className="h-3 w-2/3 rounded-full bg-muted" />
        </div>
      </div>
    </Tooltip.Provider>
  )
}
