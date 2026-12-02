"use client"

import { useState } from "react"

import { CheckboxField } from "@/components/ui/checkbox"

export default function CheckboxTermsDemo() {
  const [accepted, setAccepted] = useState(false)
  // Preselected: the person already tried to continue once without accepting.
  const [attempts, setAttempts] = useState(1)
  const [done, setDone] = useState(false)
  const invalid = attempts > 0 && !accepted

  return (
    <form
      noValidate
      className="w-full max-w-sm rounded-2xl border bg-card p-5 text-card-foreground shadow-[0_1px_2px_0_rgb(0_0_0/0.05),0_12px_32px_-16px_rgb(0_0_0/0.25)]"
      onSubmit={(event) => {
        event.preventDefault()
        if (accepted) setDone(true)
        else setAttempts((n) => n + 1)
      }}
    >
      <p className="text-xs font-medium text-muted-foreground">Step 3 of 3</p>
      <h2 className="mt-1 text-sm font-semibold tracking-tight">Confirm your plan</h2>
      <dl className="mt-4 flex items-center justify-between rounded-xl bg-muted/60 px-3 py-2.5 text-sm">
        <dt className="text-muted-foreground">Team plan, billed yearly</dt>
        <dd className="font-medium tabular-nums">€348.00</dd>
      </dl>
      <div className="-mx-3 mt-3">
        <CheckboxField
          name="terms"
          required
          label="I accept the billing terms"
          description="Renews every year. Cancel any time from Billing."
          error={invalid ? "Accept the terms to continue." : undefined}
          refuseKey={attempts}
          checked={accepted}
          onCheckedChange={(next) => {
            setAccepted(next === true)
            setDone(false)
          }}
        />
        <CheckboxField
          disabled
          defaultChecked
          label="Email receipts to the workspace owner"
          description="Set by your workspace admin."
        />
      </div>
      <button
        type="submit"
        className="mt-4 h-10 w-full rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground outline-none hover:bg-primary/90 focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        {done ? "Subscription started" : "Start subscription"}
      </button>
      <p aria-live="polite" className="sr-only">
        {done ? "Subscription started" : ""}
      </p>
    </form>
  )
}
