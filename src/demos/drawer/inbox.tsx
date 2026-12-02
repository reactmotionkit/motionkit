"use client"

import { useInView } from "motion/react"
import { useRef, useState } from "react"

import { Drawer } from "@/components/ui/drawer"
import { cn } from "@/lib/utils"

import { primaryButton, type Ticket, TicketStatusBadge, tickets } from "./_parts"

/** The third conversation is the one open when the drawer arrives. */
const DEFAULT_TICKET: Ticket = tickets[2]

/**
 * Support inbox: a ticket's details open in a side drawer next to the list. Free components only
 * (the reply box is a plain textarea), so it ships in the open source repository.
 */
export default function DrawerInboxDemo() {
  const [frame, setFrame] = useState<HTMLDivElement | null>(null)
  const frameRef = useRef<HTMLDivElement>(null)
  const inView = useInView(frameRef, { once: true, amount: 0.5 })
  // Opens once when it scrolls into view; after that the person decides.
  const [choice, setChoice] = useState<boolean | null>(null)
  const open = choice ?? inView
  const setOpen = setChoice
  const [selected, setSelected] = useState<Ticket>(DEFAULT_TICKET)
  // Opened by the page, not by the person: focus stays where they are.
  const auto = useRef(true)

  return (
    <div
      ref={(node) => {
        frameRef.current = node
        setFrame(node)
      }}
      data-slot="inbox-frame"
      className="relative h-[30rem] w-full max-w-[880px] overflow-clip rounded-2xl border bg-card text-card-foreground shadow-[0_1px_2px_0_rgb(0_0_0/0.05),0_12px_32px_-16px_rgb(0_0_0/0.25)]"
    >
      <div className="flex items-center justify-between border-b px-4 py-3">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold">Support inbox</h3>
          <p className="text-xs text-muted-foreground">5 conversations · 3 open</p>
        </div>
      </div>
      <ul className="divide-y" aria-label="Tickets">
        {tickets.map((ticket) => {
          const active = open && ticket.id === selected.id
          return (
            <li key={ticket.id}>
              <button
                type="button"
                data-ticket={ticket.id}
                aria-current={active || undefined}
                className={cn(
                  "flex w-full items-center gap-3 px-4 py-3 text-left transition-colors outline-none hover:bg-accent focus-visible:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset",
                  active && "bg-muted",
                )}
                onClick={() => {
                  auto.current = false
                  setSelected(ticket)
                  setOpen(true)
                }}
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{ticket.subject}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {ticket.requester} · {ticket.updated}
                  </span>
                </span>
                <TicketStatusBadge status={ticket.status} />
              </button>
            </li>
          )
        })}
      </ul>

      <Drawer.Root open={open} onOpenChange={setOpen} preset="side" modal={false}>
        <Drawer.Portal container={frame}>
          <Drawer.Content
            aria-describedby={undefined}
            onOpenAutoFocus={(event) => {
              if (auto.current) event.preventDefault()
            }}
            onPointerDownOutside={(event) => {
              // Another row swaps the details instead of closing the drawer.
              if ((event.target as Element | null)?.closest("[data-ticket]")) event.preventDefault()
            }}
          >
            <Drawer.Handle />
            <Drawer.Header>
              <div className="min-w-0 flex-1">
                <div className="flex min-w-0 items-center gap-2">
                  <Drawer.Title>{selected.title}</Drawer.Title>
                  <TicketStatusBadge status={selected.status} />
                </div>
                <p className="truncate text-sm text-muted-foreground">{selected.requester}</p>
              </div>
              <Drawer.Close />
            </Drawer.Header>
            <Drawer.Body>
              {selected.thread.map((message) => (
                <article key={message.text} className="rounded-xl bg-muted/60 p-3">
                  <p className="flex items-baseline justify-between gap-2 text-xs text-muted-foreground">
                    <span className="font-medium text-foreground">{message.from}</span>
                    <span>{message.time}</span>
                  </p>
                  <p className="mt-1 text-sm leading-relaxed">{message.text}</p>
                </article>
              ))}
              <form
                className="flex flex-col gap-2 pt-1"
                onSubmit={(event) => {
                  event.preventDefault()
                }}
              >
                <label className="flex flex-col gap-1.5 text-sm font-medium">
                  Reply
                  <textarea
                    name="reply"
                    rows={3}
                    className="min-h-20 resize-none rounded-[8px] border bg-background px-3 py-2 text-sm font-normal outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
                  />
                </label>
                <button type="submit" className={cn(primaryButton, "self-stretch sm:self-end")}>
                  Send
                </button>
              </form>
            </Drawer.Body>
          </Drawer.Content>
        </Drawer.Portal>
      </Drawer.Root>
    </div>
  )
}
