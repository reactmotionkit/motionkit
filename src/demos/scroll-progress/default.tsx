"use client"

import { useEffect, useRef } from "react"

import { ScrollProgress } from "@/components/ui/scroll-progress"

const sections = [
  {
    heading: "What you can expense",
    body: [
      "Travel booked through the company account, client meals up to the daily limit, and software the team lead approved in writing.",
      "Home office equipment is covered once a year, up to the amount listed in your contract.",
    ],
  },
  {
    heading: "Receipts",
    body: [
      "Upload the receipt the day you pay: a photo is enough as long as the total, the date and the vendor are readable.",
      "Lost a receipt? Add a short note to the line instead. Two missing receipts in a quarter send the report to manual review.",
    ],
  },
  {
    heading: "Approval",
    body: [
      "Your team lead approves reports under the monthly threshold. Larger ones also go to finance, which answers within two working days.",
      "Rejected lines come back with a reason, and you can edit and resubmit them from the same report.",
    ],
  },
  {
    heading: "Reimbursement",
    body: [
      "Approved reports are paid with the next payroll. The payslip lists them as a separate line, so they are never taxed as salary.",
    ],
  },
]

/** A policy page in a back-office tool: ticks for its sections, the time left in the corner. */
export default function ScrollProgressDemo() {
  const scroller = useRef<HTMLDivElement>(null)

  // Start partway through: the bar glides to the reading position and the read sections light up.
  useEffect(() => {
    const node = scroller.current
    if (node) node.scrollTop = (node.scrollHeight - node.clientHeight) * 0.42
  }, [])

  return (
    <div className="w-full max-w-md overflow-hidden rounded-2xl border bg-card text-card-foreground shadow-[0_1px_2px_0_rgb(0_0_0/0.04),0_16px_40px_-20px_rgb(0_0_0/0.25)] dark:shadow-[0_16px_40px_-20px_rgb(0_0_0/0.7),inset_0_1px_0_0_rgb(255_255_255/0.05)]">
      <div className="flex items-center justify-between gap-3 border-b px-5 py-3">
        <div className="min-w-0">
          <p className="text-xs text-muted-foreground">Handbook · Finance</p>
          <p className="text-sm font-medium">Expense policy</p>
        </div>
        <span className="shrink-0 rounded-full border bg-muted/60 px-2 py-0.5 text-xs text-muted-foreground">
          Updated in March
        </span>
      </div>
      <div className="relative">
        <ScrollProgress container={scroller} color="brand" sections="h4" readout="time" />
        <div
          ref={scroller}
          // A scroll region must be reachable with the keyboard.
          // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
          tabIndex={0}
          role="region"
          aria-label="Expense policy, scroll to read"
          data-demo-scroller
          className="h-64 overflow-y-auto overscroll-contain px-5 pt-10 pb-8 [scrollbar-width:thin] focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset"
        >
          <p className="text-sm leading-relaxed text-muted-foreground">
            How to spend company money, how to report it, and when it comes back to you.
          </p>
          {sections.map((section) => (
            <section key={section.heading} className="mt-6">
              <h4 className="scroll-mt-10 text-sm font-semibold">{section.heading}</h4>
              {section.body.map((text) => (
                <p key={text} className="mt-2 text-sm leading-relaxed text-muted-foreground">
                  {text}
                </p>
              ))}
            </section>
          ))}
          <p className="mt-6 text-sm font-medium">Questions go to the finance channel.</p>
        </div>
      </div>
    </div>
  )
}
