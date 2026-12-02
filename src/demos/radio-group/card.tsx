"use client"

import { AnimatePresence, motion } from "motion/react"
import { type SubmitEvent, useId, useState } from "react"

import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { cascade } from "@/lib/beats"
import { useMotionKit } from "@/lib/motion-kit"

const plans = [
  { value: "starter", name: "Starter", price: "0", seats: "Up to 3 seats · 1 project" },
  { value: "team", name: "Team", price: "12", seats: "Up to 25 seats · Unlimited projects" },
  {
    value: "scale",
    name: "Scale",
    price: "29",
    seats: "Unlimited seats · Available on annual billing",
    disabled: true,
  },
]

export default function RadioGroupCardDemo() {
  const id = useId()
  const motionKit = useMotionKit()
  const [plan, setPlan] = useState("")
  const [submitted, setSubmitted] = useState(false)
  const [saved, setSaved] = useState<string | null>(null)
  const invalid = submitted && plan === ""
  const message = cascade(motionKit, 0)

  const onSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSubmitted(true)
    if (plan !== "") setSaved(plans.find((option) => option.value === plan)?.name ?? null)
  }

  return (
    <form
      noValidate
      onSubmit={onSubmit}
      className="w-full max-w-md rounded-2xl border bg-card p-5 text-card-foreground shadow-[0_1px_2px_0_rgb(0_0_0/0.05),0_12px_32px_-16px_rgb(0_0_0/0.25)]"
    >
      <h2 id={`${id}-title`} className="text-sm font-semibold tracking-tight">
        Plan
      </h2>
      <p className="mt-0.5 text-xs text-muted-foreground">
        Pick a plan for the new workspace. Prices per seat, per month.
      </p>
      <RadioGroup
        variant="card"
        name="plan"
        required
        aria-labelledby={`${id}-title`}
        aria-invalid={invalid || undefined}
        aria-describedby={invalid ? `${id}-error` : undefined}
        value={plan}
        onValueChange={(next) => {
          setPlan(next)
          setSaved(null)
        }}
        className="mt-4"
      >
        {plans.map((option) => (
          <RadioGroupItem
            key={option.value}
            value={option.value}
            disabled={option.disabled}
            description={option.seats}
          >
            <span className="flex items-baseline justify-between gap-3">
              <span>{option.name}</span>
              <span className="text-muted-foreground tabular-nums">{option.price} / seat</span>
            </span>
          </RadioGroupItem>
        ))}
      </RadioGroup>
      <div aria-live="polite" className="min-h-6">
        <AnimatePresence initial={false}>
          {invalid ? (
            <motion.p
              key="error"
              id={`${id}-error`}
              initial={message.initial}
              animate={message.animate}
              exit={message.exit}
              // Errors never bounce: the cascade's timing on the calm spring.
              transition={{ ...motionKit.springCalm, delay: message.transition.delay }}
              className="flex items-start gap-1.5 pt-1.5 text-xs text-destructive"
            >
              <AlertIcon className="mt-px size-4 shrink-0" />
              <span className="min-w-0">Choose a plan to continue.</span>
            </motion.p>
          ) : saved ? (
            <motion.p
              key="saved"
              initial={message.initial}
              animate={message.animate}
              exit={message.exit}
              transition={{ ...motionKit.springCalm, delay: message.transition.delay }}
              className="pt-1.5 text-xs text-muted-foreground"
            >
              {saved} selected for the workspace.
            </motion.p>
          ) : null}
        </AnimatePresence>
      </div>
      <div className="mt-3 flex justify-end">
        <button
          type="submit"
          className="inline-flex h-9 items-center rounded-[8px] bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors outline-none hover:bg-primary/90 focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          Continue
        </button>
      </div>
    </form>
  )
}

function AlertIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className={className}
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M12 8v4.5M12 16h.01" />
    </svg>
  )
}
