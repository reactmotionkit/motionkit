"use client"

import { useEffect, useRef, useState } from "react"

import { SpotlightCard, SpotlightCardGroup } from "@/components/ui/spotlight-card"
import { StatusBadge } from "@/components/ui/status-badge"

import { CameraIcon, LedgerIcon, ShieldIcon } from "./_icons"

type Status = "idle" | "pending" | "active"

const sections = ["General", "Integrations", "Billing"] as const

const integrations = [
  {
    id: "ledger",
    title: "Accounting sync",
    body: "Push approved expenses to your ledger every night, mapped to your own categories.",
    icon: <LedgerIcon />,
  },
  {
    id: "receipts",
    title: "Receipt capture",
    body: "Forward a photo or a PDF and the amount, date and vendor fill themselves in.",
    icon: <CameraIcon />,
  },
  {
    id: "policy",
    title: "Policy checks",
    body: "Flag spend above a limit or outside a category before it reaches a reviewer.",
    icon: <ShieldIcon />,
  },
] as const

/** How long the placeholder handshake takes, in ms. */
const HANDSHAKE = 1400

const action =
  "h-9 rounded-[10px] px-3 text-sm font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"

export default function SpotlightCardDemo() {
  const [status, setStatus] = useState<Record<string, Status>>({ ledger: "active" })
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>())
  useEffect(() => {
    const pending = timers.current
    return () => {
      for (const t of pending) clearTimeout(t)
    }
  }, [])

  const connect = (id: string) => {
    setStatus((s) => ({ ...s, [id]: "pending" }))
    const t = setTimeout(() => {
      timers.current.delete(t)
      setStatus((s) => ({ ...s, [id]: "active" }))
    }, HANDSHAKE)
    timers.current.add(t)
  }

  return (
    <div className="w-full max-w-4xl">
      <header className="flex flex-col gap-4">
        <h2 className="text-xl font-semibold tracking-tight text-foreground">Settings</h2>
        <nav
          aria-label="Settings sections"
          className="flex gap-5 shadow-[inset_0_-1px_0_var(--border)]"
        >
          {sections.map((section) => {
            const current = section === "Integrations"
            return (
              <a
                key={section}
                href={`#${section.toLowerCase()}`}
                aria-current={current ? "page" : undefined}
                className={
                  current
                    ? "relative pb-2.5 text-sm font-medium text-foreground outline-none after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:rounded-[1px] after:bg-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
                    : "pb-2.5 text-sm font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
                }
              >
                {section}
              </a>
            )
          })}
        </nav>
        <p className="text-sm text-muted-foreground">Connect the tools your team already uses.</p>
      </header>
      <SpotlightCardGroup columns={3} className="mt-6">
        {integrations.map((item) => {
          const s = status[item.id] ?? "idle"
          return (
            <SpotlightCard key={item.id} icon={item.icon} status={s} data-integration={item.id}>
              <SpotlightCard.Title>{item.title}</SpotlightCard.Title>
              <SpotlightCard.Description>{item.body}</SpotlightCard.Description>
              <SpotlightCard.Footer className="min-h-9 justify-between">
                {s === "active" ? (
                  <>
                    <StatusBadge size="sm" tone="success" announce>
                      Connected
                    </StatusBadge>
                    <button
                      type="button"
                      className={`${action} -mr-3 text-muted-foreground hover:bg-accent hover:text-foreground`}
                      onClick={() => {
                        setStatus((st) => ({ ...st, [item.id]: "idle" }))
                      }}
                    >
                      Disconnect
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    aria-disabled={s === "pending" || undefined}
                    className={`${action} bg-primary text-primary-foreground hover:bg-primary/90 aria-disabled:cursor-wait aria-disabled:bg-muted aria-disabled:text-muted-foreground`}
                    onClick={() => {
                      if (s === "idle") connect(item.id)
                    }}
                  >
                    {s === "pending" ? "Connecting…" : "Connect"}
                  </button>
                )}
              </SpotlightCard.Footer>
            </SpotlightCard>
          )
        })}
      </SpotlightCardGroup>
    </div>
  )
}
