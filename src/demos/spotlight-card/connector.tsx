"use client"

import { useEffect, useRef, useState } from "react"

import { SpotlightCard, SpotlightCardGroup } from "@/components/ui/spotlight-card"
import { StatusBadge } from "@/components/ui/status-badge"

import { CalendarIcon, InboxIcon, LedgerIcon } from "./_icons"

type Status = "idle" | "pending" | "active"

const connectors = [
  { id: "ledger", name: "Ledger export", icon: <LedgerIcon /> },
  { id: "inbox", name: "Receipts inbox", icon: <InboxIcon /> },
  { id: "calendar", name: "Travel calendar", icon: <CalendarIcon /> },
] as const

/** How long the placeholder handshake takes, in ms. */
const HANDSHAKE = 1200

const labels = { idle: "Not connected", pending: "Connecting", active: "Connected" } as const
const tones = { idle: "neutral", pending: "neutral", active: "success" } as const

export default function SpotlightCardConnectorDemo() {
  const [status, setStatus] = useState<Record<string, Status>>({ ledger: "active" })
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>())
  useEffect(() => {
    const pending = timers.current
    return () => {
      for (const t of pending) clearTimeout(t)
    }
  }, [])

  const toggle = (id: string, s: Status) => {
    if (s === "pending") return
    if (s === "active") {
      setStatus((st) => ({ ...st, [id]: "idle" }))
      return
    }
    setStatus((st) => ({ ...st, [id]: "pending" }))
    const t = setTimeout(() => {
      timers.current.delete(t)
      setStatus((st) => ({ ...st, [id]: "active" }))
    }, HANDSHAKE)
    timers.current.add(t)
  }

  return (
    <div className="w-full max-w-md">
      <div className="flex flex-col gap-1">
        <h2 className="text-base font-semibold tracking-tight text-foreground">Connections</h2>
        <p className="text-sm text-muted-foreground">Press a source to connect or disconnect it.</p>
      </div>
      <SpotlightCardGroup columns={1} className="mt-5 gap-3">
        {connectors.map((c) => {
          const s = status[c.id] ?? "idle"
          return (
            <SpotlightCard
              key={c.id}
              layout="connector"
              interactive
              icon={c.icon}
              status={s}
              aria-pressed={s === "active"}
              data-connector={c.id}
              onClick={() => {
                toggle(c.id, s)
              }}
            >
              <SpotlightCard.Title>{c.name}</SpotlightCard.Title>
              <SpotlightCard.Footer>
                <StatusBadge size="sm" tone={tones[s]} announce>
                  {labels[s]}
                </StatusBadge>
              </SpotlightCard.Footer>
            </SpotlightCard>
          )
        })}
      </SpotlightCardGroup>
    </div>
  )
}
