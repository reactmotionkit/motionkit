"use client"

import { useEffect, useRef, useState } from "react"

import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxGroup,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox"

const TEAMS = [
  {
    team: "Billing",
    people: [
      { name: "Nora L.", role: "Billing specialist" },
      { name: "Omar H.", role: "Billing specialist" },
    ],
  },
  {
    team: "Support",
    people: [
      { name: "Ivy M.", role: "Support lead" },
      { name: "Theo G.", role: "Support agent" },
      { name: "Ana S.", role: "Support agent" },
    ],
  },
  {
    team: "Engineering",
    people: [
      { name: "Kai B.", role: "On-call engineer" },
      { name: "Ruth A.", role: "Payments engineer" },
    ],
  },
]

const ORDERS = [
  { id: "ORD-10482", meta: "€86.00 · 12 Oct" },
  { id: "ORD-10477", meta: "€24.50 · 11 Oct" },
  { id: "ORD-10431", meta: "€132.00 · 6 Oct" },
  { id: "ORD-10398", meta: "€58.90 · 2 Oct" },
]

/* The demo's stand-in for a server search: long enough to see the placeholder rows. */
const SEARCH_MS = 700

export default function ComboboxRichDemo() {
  const [order, setOrder] = useState<string | null>(null)
  const [searching, setSearching] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current)
    },
    [],
  )

  function search() {
    if (timer.current) clearTimeout(timer.current)
    setSearching(true)
    timer.current = setTimeout(() => {
      setSearching(false)
    }, SEARCH_MS)
  }

  return (
    <aside className="w-full max-w-xs self-start rounded-2xl border bg-card text-card-foreground shadow-[0_1px_2px_0_rgb(0_0_0/0.05),0_12px_32px_-16px_rgb(0_0_0/0.25)]">
      <div className="border-b px-4 py-3">
        <p className="font-mono text-xs text-muted-foreground">Ticket #8812</p>
        <h3 className="text-sm font-semibold">Refund not received</h3>
      </div>
      <div className="grid gap-4 px-4 py-4">
        <div className="grid gap-1.5">
          <label htmlFor="ticket-assignee" className="text-xs font-medium text-muted-foreground">
            Assign to
          </label>
          <Combobox preset="rich" defaultValue="Ivy M." placeholder="Search teammates…" clearable>
            <ComboboxInput id="ticket-assignee" />
            <ComboboxContent>
              <ComboboxList label="Teammates">
                <ComboboxEmpty />
                {TEAMS.map(({ team, people }) => (
                  <ComboboxGroup key={team} heading={team}>
                    {people.map((person) => (
                      <ComboboxItem
                        key={person.name}
                        value={person.name}
                        keywords={[person.role, team]}
                        description={person.role}
                      >
                        {person.name}
                      </ComboboxItem>
                    ))}
                  </ComboboxGroup>
                ))}
              </ComboboxList>
            </ComboboxContent>
          </Combobox>
        </div>
        <div className="grid gap-1.5">
          <label htmlFor="ticket-team" className="text-xs font-medium text-muted-foreground">
            Team
          </label>
          <Combobox defaultValue="Support" disabled>
            <ComboboxInput id="ticket-team" />
            <ComboboxContent>
              <ComboboxList label="Teams">
                {TEAMS.map(({ team }) => (
                  <ComboboxItem key={team} value={team}>
                    {team}
                  </ComboboxItem>
                ))}
              </ComboboxList>
            </ComboboxContent>
          </Combobox>
        </div>
        <div className="grid gap-1.5">
          <label htmlFor="ticket-order" className="text-xs font-medium text-muted-foreground">
            Linked order
          </label>
          <Combobox
            value={order}
            onValueChange={setOrder}
            onInputValueChange={search}
            loading={searching}
            placeholder="Search orders…"
            error={order ? undefined : "Link an order to issue the refund"}
          >
            <ComboboxInput id="ticket-order" />
            <ComboboxContent>
              <ComboboxList label="Orders">
                <ComboboxEmpty />
                {ORDERS.map((item) => (
                  <ComboboxItem key={item.id} value={item.id} keywords={[item.meta]}>
                    {item.id}
                  </ComboboxItem>
                ))}
              </ComboboxList>
            </ComboboxContent>
          </Combobox>
        </div>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
          <dt className="text-muted-foreground">Priority</dt>
          <dd>High</dd>
          <dt className="text-muted-foreground">Channel</dt>
          <dd>Email</dd>
        </dl>
      </div>
    </aside>
  )
}
