"use client"

import { useState } from "react"

import { PlungerButton, type PlungerButtonState } from "@/components/ui/plunger-button"

/* Placeholder campaign of a fictional product newsletter. */
const SEND_MS = 1800

const wait = (ms: number) =>
  new Promise<void>((resolve) => {
    window.setTimeout(resolve, ms)
  })

/** A campaign review screen: sending to every subscriber takes the heavy plunger (1.5 s hold). */
export default function PlungerButtonNewsletter() {
  const [state, setState] = useState<PlungerButtonState>("idle")

  return (
    <section className="w-full max-w-lg min-w-0 rounded-2xl border-2 border-foreground bg-card text-card-foreground">
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 px-4 py-4 text-sm sm:px-6">
        <dt className="text-muted-foreground">Subject</dt>
        <dd className="truncate font-medium">October product notes</dd>
        <dt className="text-muted-foreground">Audience</dt>
        <dd>All subscribers · 4,210</dd>
        <dt className="text-muted-foreground">Sender</dt>
        <dd className="truncate">updates@example.com</dd>
      </dl>
      <footer className="flex flex-col gap-3 border-t-2 border-border px-4 pt-4 pb-5 sm:px-6">
        <PlungerButton
          data-action="send"
          preset="heavy"
          state={state}
          onStateChange={setState}
          hint="Hold for a second and a half to send to 4,210 subscribers, or activate twice. Release early to cancel."
          announcements={{
            running: "Sending",
            done: "Sent to 4,210 subscribers",
            error: "Sending failed. Hold again to retry.",
          }}
          onCommit={() => wait(SEND_MS)}
        >
          Send to all
        </PlungerButton>
        <p className="text-xs text-muted-foreground">
          {state === "idle" && "Sent emails cannot be recalled."}
          {state === "running" && "Sending…"}
          {state === "done" && "Sent to 4,210 subscribers."}
          {state === "error" && "Sending failed. Hold again to retry."}
        </p>
      </footer>
    </section>
  )
}
